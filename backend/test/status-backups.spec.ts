import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AppLoggerService } from '../src/common/logger/winston.logger';
import { PrismaService } from '../src/prisma/prisma.service';

interface MockBackup {
  id: string;
  snapshotId: string;
  createdAt: Date;
  dbDumpBytes: number;
  uploadsBytes: number;
  sha256: string;
  storeLocation: string;
  status: string;
  verifiedAt: Date | null;
  notes: string | null;
}

describe('Status, Metrics & Backups APIs', () => {
  let app: INestApplication;
  let uploadsDir: string;
  let backupsDir: string;
  let cookieHeader: string;
  let dbHealthy = true;
  let backupStore: MockBackup[];

  const mockPrisma = {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    $queryRaw: vi.fn(async () => {
      if (!dbHealthy) {
        throw new Error('connection refused');
      }
      return [{ '?column?': 1 }];
    }),
    user: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'user-1',
        username: 'ops_tester',
        role: 'Administrator',
      }),
    },
    backupSnapshot: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { snapshotId: string };
          create: Omit<MockBackup, 'id' | 'verifiedAt'>;
          update: Partial<MockBackup>;
        }) => {
          const existing = backupStore.find((b) => b.snapshotId === where.snapshotId);
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created: MockBackup = {
            ...create,
            id: `bkp-${backupStore.length + 1}`,
            verifiedAt: null,
          };
          backupStore.push(created);
          return created;
        },
      ),
      findMany: vi.fn(async () =>
        [...backupStore].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      ),
      findUnique: vi.fn(async ({ where }: { where: { snapshotId: string } }) =>
        backupStore.find((b) => b.snapshotId === where.snapshotId) ?? null,
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockBackup> }) => {
        const target = backupStore.find((b) => b.id === where.id)!;
        Object.assign(target, data);
        return target;
      }),
    },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.DATABASE_URL = 'postgresql://localhost:5432/devnotes_test';
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devnotes-status-uploads-'));
    backupsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devnotes-status-backups-'));
    process.env.UPLOADS_DIR = uploadsDir;
    process.env.BACKUPS_DIR = backupsDir;
    backupStore = [];

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, moduleRef.get(AppLoggerService));
    await app.init();

    const jwt = moduleRef.get(JwtService);
    const token = await jwt.signAsync({
      sub: 'user-1',
      username: 'ops_tester',
      role: 'Administrator',
    });
    cookieHeader = `devnotes_session=${token}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    fs.rmSync(uploadsDir, { recursive: true, force: true });
    fs.rmSync(backupsDir, { recursive: true, force: true });
  });

  it('serves /api/health/live and /api/health/ready (200 healthy and 503 degraded)', async () => {
    dbHealthy = true;
    const liveRes = await request(app.getHttpServer()).get('/api/health/live').expect(200);
    expect(liveRes.body.status).toBe('ok');

    const readyRes = await request(app.getHttpServer()).get('/api/health/ready').expect(200);
    expect(readyRes.body.db).toBe('connected');
    expect(readyRes.body.uploadsWritable).toBe(true);

    dbHealthy = false;
    const failedRes = await request(app.getHttpServer()).get('/api/health/ready').expect(503);
    expect(failedRes.body.code).toBe('READINESS_FAILED');
    dbHealthy = true;
  });

  it('requires auth for /api/status/drill-500, emits DRILL_500 trace, and increments /metrics', async () => {
    await request(app.getHttpServer()).post('/api/status/drill-500').expect(401);

    const drillRes = await request(app.getHttpServer())
      .post('/api/status/drill-500')
      .set('Cookie', cookieHeader)
      .set('X-Request-Id', 'req_drill_test1')
      .expect(500);

    expect(drillRes.body).toEqual(
      expect.objectContaining({
        statusCode: 500,
        code: 'DRILL_500',
        requestId: 'req_drill_test1',
        service: 'devnotes-api',
        logql: '{service="devnotes-api"} |= "DRILL_500"',
      }),
    );

    const metricsRes = await request(app.getHttpServer()).get('/metrics').expect(200);
    expect(metricsRes.text).toContain('devnotes_http_requests_total');
    expect(metricsRes.text).toContain('devnotes_drill_500_total');

    const envRes = await request(app.getHttpServer())
      .get('/api/status/environment')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(envRes.body.databaseEngine).toBe('PostgreSQL 17');
    expect(envRes.body.tlsMode).toBe("Nginx + Certbot Let's Encrypt");
  });

  it('syncs disk manifests in /api/backups and verifies real SHA-256 on disk', async () => {
    const snapshotId = '2026-04-12T0200Z';
    const bundleName = `${snapshotId}.tar.gz`;
    const bundlePath = path.join(backupsDir, bundleName);
    const bundleBytes = Buffer.from('mock-pg-dump-and-uploads-tarball');
    const sha256 = crypto.createHash('sha256').update(bundleBytes).digest('hex');

    fs.writeFileSync(bundlePath, bundleBytes);
    fs.writeFileSync(
      path.join(backupsDir, `${snapshotId}.manifest.json`),
      JSON.stringify({
        snapshotId,
        createdAt: '2026-04-12T02:00:14Z',
        dbDumpBytes: 14200,
        uploadsBytes: 4800,
        sha256,
        storeLocation: 'Local + S3',
        bundleFile: bundleName,
      }),
      'utf8',
    );

    const listRes = await request(app.getHttpServer())
      .get('/api/backups')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(listRes.body.policy.localRetentionDays).toBe(3);
    expect(listRes.body.policy.remoteRetentionDays).toBe(14);
    expect(listRes.body.snapshots).toHaveLength(1);

    const verifyOk = await request(app.getHttpServer())
      .post(`/api/backups/${snapshotId}/verify`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(verifyOk.body.verified).toBe(true);
    expect(verifyOk.body.source).toBe('disk');
    expect(verifyOk.body.status).toBe('VERIFIED');

    fs.writeFileSync(bundlePath, Buffer.from('tampered-bytes'));
    const verifyBad = await request(app.getHttpServer())
      .post(`/api/backups/${snapshotId}/verify`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(verifyBad.body.verified).toBe(false);
    expect(verifyBad.body.status).toBe('CORRUPT');
  });
});
