import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AppLoggerService } from '../src/common/logger/winston.logger';
import { PrismaService } from '../src/prisma/prisma.service';

describe('AuthController & JwtAuthGuard', () => {
  let app: INestApplication;
  let storedHash: string;
  let initialPass: string;
  let operatorUser: string;

  const mockPrisma = {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.DATABASE_URL = 'postgresql://localhost:5432/devnotes_test';

    operatorUser = `op_${crypto.randomBytes(3).toString('hex')}`;
    initialPass = `Init-${crypto.randomBytes(8).toString('hex')}!`;
    storedHash = await bcrypt.hash(initialPass, 4);

    mockPrisma.user.findUnique.mockImplementation(
      async ({ where }: { where: { id?: string; username?: string } }) => {
        if (where.username === operatorUser || where.id === 'user-1') {
          return {
            id: 'user-1',
            username: operatorUser,
            passwordHash: storedHash,
            role: 'Administrator',
            lastLoginAt: new Date('2026-04-12T08:00:00Z'),
            createdAt: new Date('2026-04-10T00:00:00Z'),
          };
        }
        return null;
      },
    );

    mockPrisma.user.update.mockImplementation(
      async ({ data }: { data: { lastLoginAt?: Date; passwordHash?: string } }) => {
        if (data.passwordHash) {
          storedHash = data.passwordHash;
        }
        return {
          id: 'user-1',
          username: operatorUser,
          role: 'Administrator',
          lastLoginAt: data.lastLoginAt ?? new Date(),
        };
      },
    );

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleRef.createNestApplication();
    const logger = moduleRef.get(AppLoggerService);
    configureApp(app, logger);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('exposes non-secret public runtime meta at /api/auth/meta', async () => {
    const res = await request(app.getHttpServer()).get('/api/auth/meta').expect(200);
    expect(res.body).toEqual(
      expect.objectContaining({
        database: 'PostgreSQL 17',
        edgeTls: "Nginx + Certbot Let's Encrypt",
        authMode: 'JWT HttpOnly Cookie',
      }),
    );
  });

  it('rejects unauthenticated /api/auth/me and wrong password on login', async () => {
    const meRes = await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    expect(meRes.body.code).toBe('SESSION_EXPIRED');

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: operatorUser, password: 'wrong-password-123' })
      .expect(401);
  });

  it('logs in via HttpOnly cookie, fetches /me, changes password, and logs out', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: operatorUser, password: initialPass })
      .expect(200);

    expect(loginRes.body.user.username).toBe(operatorUser);
    const setCookie = loginRes.headers['set-cookie'] as unknown as string[];
    expect(setCookie.some((c) => c.startsWith('devnotes_session=') && c.includes('HttpOnly'))).toBe(
      true,
    );

    const cookieHeader = setCookie[0].split(';')[0];

    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(meRes.body.username).toBe(operatorUser);
    expect(meRes.body.sessionType).toBe('JWT HttpOnly Cookie');

    await request(app.getHttpServer())
      .patch('/api/auth/password')
      .set('Cookie', cookieHeader)
      .send({ currentPassword: initialPass, newPassword: 'short' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/auth/password')
      .set('Cookie', cookieHeader)
      .send({ currentPassword: 'wrong-current-pass', newPassword: 'ValidNewPassword123!' })
      .expect(401);

    const updatedPass = `Next-${crypto.randomBytes(8).toString('hex')}!`;
    await request(app.getHttpServer())
      .patch('/api/auth/password')
      .set('Cookie', cookieHeader)
      .send({ currentPassword: initialPass, newPassword: updatedPass })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: operatorUser, password: updatedPass })
      .expect(200);

    const logoutRes = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(logoutRes.body.ok).toBe(true);
  });
});
