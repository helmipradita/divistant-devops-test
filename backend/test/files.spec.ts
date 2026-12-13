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

interface MockAttachment {
  id: string;
  noteId: string | null;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: Date;
}

describe('FilesController (/app/uploads vault)', () => {
  let app: INestApplication;
  let uploadsDir: string;
  let cookieHeader: string;
  let attachments: MockAttachment[];

  const mockPrisma = {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    user: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'user-1',
        username: 'ops_tester',
        role: 'Administrator',
      }),
    },
    note: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'note-1',
        title: 'Linked Runbook',
        deletedAt: null,
      }),
    },
    attachment: {
      findMany: vi.fn(async () =>
        attachments.map((a) => ({
          ...a,
          note: a.noteId ? { id: a.noteId, title: 'Linked Runbook' } : null,
        })),
      ),
      aggregate: vi.fn(async () => ({
        _count: { _all: attachments.length },
        _sum: {
          sizeBytes: attachments.reduce((sum, a) => sum + a.sizeBytes, 0),
        },
      })),
      create: vi.fn(async ({ data }: { data: Omit<MockAttachment, 'id' | 'createdAt'> }) => {
        const created: MockAttachment = {
          ...data,
          id: `file-${attachments.length + 1}`,
          createdAt: new Date(),
        };
        attachments.push(created);
        return {
          ...created,
          note: created.noteId ? { id: created.noteId, title: 'Linked Runbook' } : null,
        };
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        attachments.find((a) => a.id === where.id) ?? null,
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        attachments = attachments.filter((a) => a.id !== where.id);
        return { id: where.id };
      }),
    },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.DATABASE_URL = 'postgresql://localhost:5432/devnotes_test';
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devnotes-files-spec-'));
    process.env.UPLOADS_DIR = uploadsDir;
    attachments = [];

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
  });

  it('rejects XSS file types (.html, .svg) and oversized payloads (>10MB)', async () => {
    await request(app.getHttpServer())
      .post('/api/files')
      .set('Cookie', cookieHeader)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'xss.html',
        contentType: 'text/html',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/files')
      .set('Cookie', cookieHeader)
      .attach('file', Buffer.from('<svg onload="alert(1)"/>'), {
        filename: 'icon.svg',
        contentType: 'image/svg+xml',
      })
      .expect(400);

    const oversized = Buffer.alloc(10 * 1024 * 1024 + 64, 0x61);
    await request(app.getHttpServer())
      .post('/api/files')
      .set('Cookie', cookieHeader)
      .attach('file', oversized, {
        filename: 'huge.log',
        contentType: 'text/plain',
      })
      .expect(413);
  });

  it('uploads valid file to disk with SHA-256, downloads with nosniff, and deletes cleanly', async () => {
    const content = Buffer.from('2026-04-12T02:00:14Z pg_restore verified\n');
    const expectedSha = crypto.createHash('sha256').update(content).digest('hex');

    const uploadRes = await request(app.getHttpServer())
      .post('/api/files')
      .set('Cookie', cookieHeader)
      .field('noteId', 'note-1')
      .attach('file', content, {
        filename: '../pg-restore-verify.log',
        contentType: 'text/plain',
      })
      .expect(201);

    expect(uploadRes.body.originalName).toBe('pg-restore-verify.log');
    expect(uploadRes.body.sha256).toBe(expectedSha);

    const storedPath = path.join(uploadsDir, uploadRes.body.storedName as string);
    expect(fs.existsSync(storedPath)).toBe(true);

    const listRes = await request(app.getHttpServer())
      .get('/api/files?type=text')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(listRes.body.summary.totalFiles).toBe(1);
    expect(listRes.body.summary.mountPath).toBe(uploadsDir);

    const dlRes = await request(app.getHttpServer())
      .get(`/api/files/${uploadRes.body.id}/download`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(dlRes.headers['content-disposition']).toContain('pg-restore-verify.log');
    expect(dlRes.text).toBe(content.toString('utf8'));

    await request(app.getHttpServer())
      .delete(`/api/files/${uploadRes.body.id}`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(fs.existsSync(storedPath)).toBe(false);
  });
});
