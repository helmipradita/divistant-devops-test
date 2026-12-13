import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { getUploadsDir } from '../common/secrets';
import { NoteCategory, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { QueryNotesDto } from './dto/query-notes.dto';
import { UpdateNoteDto } from './dto/update-note.dto';

function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'note'}-${suffix}`;
}

function makeExcerpt(body: string): string {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 140 ? `${plain.slice(0, 137)}...` : plain;
}

@Injectable()
export class NotesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryNotesDto) {
    const search = query.q?.trim();
    const baseWhere: Prisma.NoteWhereInput = {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { body: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const filteredWhere: Prisma.NoteWhereInput = {
      ...baseWhere,
      ...(query.category ? { category: query.category } : {}),
    };

    const [notes, grouped] = await Promise.all([
      this.prisma.note.findMany({
        where: filteredWhere,
        orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
        include: {
          _count: { select: { attachments: true } },
        },
      }),
      this.prisma.note.groupBy({
        by: ['category'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
    ]);

    const counts: Record<'all' | NoteCategory, number> = {
      all: 0,
      RUNBOOK: 0,
      ARCHITECTURE: 0,
      INCIDENT: 0,
      GENERAL: 0,
    };

    for (const row of grouped) {
      counts[row.category] = row._count._all;
      counts.all += row._count._all;
    }

    const items = notes.map((note) => ({
      id: note.id,
      slug: note.slug,
      title: note.title,
      category: note.category,
      pinned: note.pinned,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      attachmentCount: note._count.attachments,
      excerpt: makeExcerpt(note.body),
    }));

    return {
      items,
      total: items.length,
      counts,
    };
  }

  async findOne(id: string) {
    const note = await this.prisma.note.findUnique({
      where: { id },
      include: {
        attachments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!note || note.deletedAt !== null) {
      throw new NotFoundException({
        code: 'NOTE_NOT_FOUND',
        message: 'Note not found',
      });
    }

    return note;
  }

  async create(authorId: string, dto: CreateNoteDto) {
    const note = await this.prisma.note.create({
      data: {
        slug: makeSlug(dto.title),
        title: dto.title.trim(),
        body: dto.body,
        category: dto.category ?? NoteCategory.GENERAL,
        pinned: dto.pinned ?? false,
        authorId,
      },
      include: {
        attachments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    return note;
  }

  async update(id: string, dto: UpdateNoteDto) {
    const existing = await this.prisma.note.findUnique({
      where: { id },
      select: { id: true, deletedAt: true },
    });

    if (!existing || existing.deletedAt !== null) {
      throw new NotFoundException({
        code: 'NOTE_NOT_FOUND',
        message: 'Note not found',
      });
    }

    return this.prisma.note.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.body !== undefined ? { body: dto.body } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.pinned !== undefined ? { pinned: dto.pinned } : {}),
      },
      include: {
        attachments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  async remove(id: string, permanent: boolean) {
    const existing = await this.prisma.note.findUnique({
      where: { id },
      include: { attachments: true },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOTE_NOT_FOUND',
        message: 'Note not found',
      });
    }

    if (!permanent) {
      if (existing.deletedAt !== null) {
        throw new NotFoundException({
          code: 'NOTE_NOT_FOUND',
          message: 'Note not found',
        });
      }

      const deletedAt = new Date();
      await this.prisma.note.update({
        where: { id },
        data: { deletedAt },
      });

      return {
        id: existing.id,
        title: existing.title,
        deletedAt,
        permanent: false,
      };
    }

    const uploadsDir = getUploadsDir();
    let removedFiles = 0;

    for (const attachment of existing.attachments) {
      const candidate = path.resolve(uploadsDir, path.basename(attachment.storedName));
      if (candidate.startsWith(`${uploadsDir}${path.sep}`)) {
        try {
          await fs.unlink(candidate);
          removedFiles += 1;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw err;
          }
        }
      }
    }

    await this.prisma.note.delete({ where: { id } });

    return {
      id: existing.id,
      title: existing.title,
      permanent: true,
      removedFiles,
    };
  }

  async restore(id: string) {
    const existing = await this.prisma.note.findUnique({
      where: { id },
      select: { id: true, deletedAt: true },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOTE_NOT_FOUND',
        message: 'Note not found',
      });
    }

    return this.prisma.note.update({
      where: { id },
      data: { deletedAt: null },
      include: {
        attachments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }
}
