import {
  BadRequestException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { getUploadsDir } from '../common/secrets';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QueryFilesDto } from './dto/query-files.dto';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([
  '.log',
  '.txt',
  '.md',
  '.sh',
  '.yml',
  '.yaml',
  '.river',
  '.alloy',
  '.conf',
  '.sql',
  '.json',
  '.csv',
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
]);

const BLOCKED_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/x-msdownload',
  'application/x-dosexec',
]);

const ALLOWED_EXACT_MIMES = new Set([
  'application/json',
  'application/pdf',
  'application/x-sh',
  'application/x-yaml',
  'application/yaml',
  'application/sql',
  'application/csv',
  'application/octet-stream',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function sanitizeOriginalFilename(rawName: string): string {
  const base = path
    .basename(rawName || 'upload.txt')
    .replace(/[\x00-\x1f\x7f"\\/;:*?<>|]/g, '_')
    .trim();
  if (!base || base === '.' || base === '..') {
    return 'upload.txt';
  }
  return base.slice(0, 180);
}

function isAllowedFile(originalName: string, mimeType: string): boolean {
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return false;
  }

  const normalizedMime = mimeType.split(';')[0].trim().toLowerCase();
  if (BLOCKED_MIME_TYPES.has(normalizedMime)) {
    return false;
  }

  if (normalizedMime.startsWith('text/')) {
    return true;
  }

  return ALLOWED_EXACT_MIMES.has(normalizedMime);
}

function buildTypeFilter(type?: string): Prisma.AttachmentWhereInput {
  switch (type) {
    case 'text':
      return {
        OR: [
          { mimeType: { startsWith: 'text/' } },
          { mimeType: 'application/json' },
          { mimeType: 'application/x-yaml' },
          { mimeType: 'application/yaml' },
          { mimeType: 'application/x-sh' },
          { mimeType: 'application/sql' },
          { mimeType: 'application/octet-stream' },
        ],
      };
    case 'image':
      return { mimeType: { startsWith: 'image/' } };
    case 'pdf':
      return { mimeType: 'application/pdf' };
    default:
      return {};
  }
}

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryFilesDto) {
    const uploadsDir = getUploadsDir();
    const search = query.q?.trim();
    const noteId = query.noteId?.trim();

    const where: Prisma.AttachmentWhereInput = {
      ...buildTypeFilter(query.type),
      ...(noteId ? { noteId } : {}),
      ...(search
        ? {
            OR: [
              { originalName: { contains: search, mode: 'insensitive' } },
              { note: { title: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [items, aggregate] = await Promise.all([
      this.prisma.attachment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          note: {
            select: { id: true, title: true },
          },
        },
      }),
      this.prisma.attachment.aggregate({
        _count: { _all: true },
        _sum: { sizeBytes: true },
      }),
    ]);

    return {
      items,
      summary: {
        totalFiles: aggregate._count._all,
        totalBytes: aggregate._sum.sizeBytes ?? 0,
        mountPath: uploadsDir,
      },
    };
  }

  async upload(file: Express.Multer.File | undefined, noteId?: string) {
    if (!file || !file.buffer) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Multipart file field "file" is required',
      });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded file exceeds the 10 MB maximum limit',
      });
    }

    const originalName = sanitizeOriginalFilename(file.originalname);
    const mimeType = (file.mimetype || 'application/octet-stream').toLowerCase();

    if (!isAllowedFile(originalName, mimeType)) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_FILE_TYPE',
        message: 'Unsupported or unsafe file extension or MIME type',
      });
    }

    const cleanNoteId = noteId?.trim() || undefined;
    if (cleanNoteId) {
      const note = await this.prisma.note.findUnique({
        where: { id: cleanNoteId },
        select: { id: true, deletedAt: true },
      });
      if (!note || note.deletedAt !== null) {
        throw new NotFoundException({
          code: 'NOTE_NOT_FOUND',
          message: 'Target note not found',
        });
      }
    }

    const uploadsDir = getUploadsDir();
    await fsp.mkdir(uploadsDir, { recursive: true });

    const safeTail = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeTail}`;
    const targetPath = path.resolve(uploadsDir, storedName);

    if (!targetPath.startsWith(`${uploadsDir}${path.sep}`)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_PATH',
        message: 'Resolved upload path escapes storage directory',
      });
    }

    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    await fsp.writeFile(targetPath, file.buffer);

    try {
      return await this.prisma.attachment.create({
        data: {
          noteId: cleanNoteId ?? null,
          originalName,
          storedName,
          mimeType,
          sizeBytes: file.size,
          sha256,
        },
        include: {
          note: {
            select: { id: true, title: true },
          },
        },
      });
    } catch (err) {
      await fsp.unlink(targetPath).catch(() => undefined);
      throw err;
    }
  }

  async getDownloadStream(id: string): Promise<{
    stream: StreamableFile;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
  }> {
    const attachment = await this.prisma.attachment.findUnique({
      where: { id },
    });

    if (!attachment) {
      throw new NotFoundException({
        code: 'FILE_NOT_FOUND',
        message: 'Attachment not found',
      });
    }

    const uploadsDir = getUploadsDir();
    const targetPath = path.resolve(uploadsDir, path.basename(attachment.storedName));
    if (!targetPath.startsWith(`${uploadsDir}${path.sep}`)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_PATH',
        message: 'Invalid stored file path',
      });
    }

    let stat: fs.Stats;
    try {
      stat = await fsp.stat(targetPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException({
          code: 'FILE_MISSING_ON_DISK',
          message: 'Attachment metadata exists but file is missing from /app/uploads',
        });
      }
      throw err;
    }

    const stream = new StreamableFile(fs.createReadStream(targetPath));
    return {
      stream,
      originalName: sanitizeOriginalFilename(attachment.originalName),
      mimeType: attachment.mimeType,
      sizeBytes: stat.size,
    };
  }

  async remove(id: string) {
    const attachment = await this.prisma.attachment.findUnique({
      where: { id },
    });

    if (!attachment) {
      throw new NotFoundException({
        code: 'FILE_NOT_FOUND',
        message: 'Attachment not found',
      });
    }

    const uploadsDir = getUploadsDir();
    const targetPath = path.resolve(uploadsDir, path.basename(attachment.storedName));
    if (targetPath.startsWith(`${uploadsDir}${path.sep}`)) {
      try {
        await fsp.unlink(targetPath);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw err;
        }
      }
    }

    await this.prisma.attachment.delete({ where: { id } });

    return {
      id: attachment.id,
      originalName: attachment.originalName,
      deleted: true,
    };
  }
}
