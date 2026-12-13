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

interface MockNoteRecord {
  id: string;
  slug: string;
  title: string;
  body: string;
  category: 'RUNBOOK' | 'ARCHITECTURE' | 'INCIDENT' | 'GENERAL';
  pinned: boolean;
  deletedAt: Date | null;
  authorId: string;
  createdAt: Date;
  updatedAt: Date;
}

describe('NotesController (CRUD + Undo + Permanent Delete)', () => {
  let app: INestApplication;
  let uploadsDir: string;
  let cookieHeader: string;
  let notesStore: MockNoteRecord[];
  let attachmentStore: Array<{
    id: string;
    noteId: string;
    originalName: string;
    storedName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    createdAt: Date;
  }>;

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
      findMany: vi.fn(async ({ where }: { where: { category?: string; deletedAt?: null; OR?: unknown[] } }) => {
        let rows = notesStore.filter((n) => n.deletedAt === null);
        if (where.category) {
          rows = rows.filter((n) => n.category === where.category);
        }
        if (Array.isArray(where.OR) && where.OR.length > 0) {
          const first = where.OR[0] as { title?: { contains?: string } };
          const q = (first.title?.contains || '').toLowerCase();
          rows = rows.filter(
            (n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q),
          );
        }
        return rows
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.getTime() - a.updatedAt.getTime())
          .map((n) => ({
            ...n,
            _count: {
              attachments: attachmentStore.filter((a) => a.noteId === n.id).length,
            },
          }));
      }),
      groupBy: vi.fn(async () => {
        const counts = new Map<string, number>();
        for (const n of notesStore.filter((row) => row.deletedAt === null)) {
          counts.set(n.category, (counts.get(n.category) ?? 0) + 1);
        }
        return Array.from(counts.entries()).map(([category, count]) => ({
          category,
          _count: { _all: count },
        }));
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const found = notesStore.find((n) => n.id === where.id);
        if (!found) {
          return null;
        }
        return {
          ...found,
          attachments: attachmentStore.filter((a) => a.noteId === found.id),
        };
      }),
      create: vi.fn(async ({ data }: { data: Omit<MockNoteRecord, 'id' | 'deletedAt' | 'createdAt' | 'updatedAt'> }) => {
        const created: MockNoteRecord = {
          ...data,
          id: `note-${notesStore.length + 1}`,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        notesStore.push(created);
        return { ...created, attachments: [] };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockNoteRecord> }) => {
        const target = notesStore.find((n) => n.id === where.id)!;
        Object.assign(target, data, { updatedAt: new Date() });
        return {
          ...target,
          attachments: attachmentStore.filter((a) => a.noteId === target.id),
        };
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        notesStore = notesStore.filter((n) => n.id !== where.id);
        attachmentStore = attachmentStore.filter((a) => a.noteId !== where.id);
        return { id: where.id };
      }),
    },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.DATABASE_URL = 'postgresql://localhost:5432/devnotes_test';
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devnotes-notes-uploads-'));
    process.env.UPLOADS_DIR = uploadsDir;

    notesStore = [
      {
        id: 'note-seed-1',
        slug: 'nginx-tls-1',
        title: 'Nginx TLS Architecture',
        body: '# Nginx + Certbot',
        category: 'ARCHITECTURE',
        pinned: true,
        deletedAt: null,
        authorId: 'user-1',
        createdAt: new Date('2026-04-12T01:00:00Z'),
        updatedAt: new Date('2026-04-12T01:00:00Z'),
      },
    ];
    attachmentStore = [];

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

  it('lists, filters, creates, updates, soft-deletes, restores, and permanently deletes with file cleanup', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/notes?category=ARCHITECTURE')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.counts.ARCHITECTURE).toBe(1);

    const createRes = await request(app.getHttpServer())
      .post('/api/notes')
      .set('Cookie', cookieHeader)
      .send({
        title: 'Postgres Drill Runbook',
        body: '## Verify dump checksum',
        category: 'RUNBOOK',
        pinned: false,
      })
      .expect(201);
    const createdId = createRes.body.id as string;

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/notes/${createdId}`)
      .set('Cookie', cookieHeader)
      .send({ pinned: true })
      .expect(200);
    expect(patchRes.body.pinned).toBe(true);

    const softDeleteRes = await request(app.getHttpServer())
      .delete(`/api/notes/${createdId}`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(softDeleteRes.body.permanent).toBe(false);

    await request(app.getHttpServer())
      .get(`/api/notes/${createdId}`)
      .set('Cookie', cookieHeader)
      .expect(404);

    const restoreRes = await request(app.getHttpServer())
      .post(`/api/notes/${createdId}/restore`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(restoreRes.body.deletedAt).toBeNull();

    const diskFile = path.join(uploadsDir, 'attached-runbook.log');
    fs.writeFileSync(diskFile, 'verify ok', 'utf8');
    attachmentStore.push({
      id: 'att-1',
      noteId: createdId,
      originalName: 'attached-runbook.log',
      storedName: 'attached-runbook.log',
      mimeType: 'text/plain',
      sizeBytes: 9,
      sha256: 'abc',
      createdAt: new Date(),
    });

    const permDeleteRes = await request(app.getHttpServer())
      .delete(`/api/notes/${createdId}?permanent=true`)
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(permDeleteRes.body.permanent).toBe(true);
    expect(permDeleteRes.body.removedFiles).toBe(1);
    expect(fs.existsSync(diskFile)).toBe(false);
  });
});
