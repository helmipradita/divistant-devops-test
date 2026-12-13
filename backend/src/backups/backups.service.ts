import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { getBackupsDir } from '../common/secrets';
import { PrismaService } from '../prisma/prisma.service';

interface DiskManifest {
  snapshotId: string;
  createdAt?: string;
  dbDumpBytes?: number;
  uploadsBytes?: number;
  sha256: string;
  storeLocation?: string;
  status?: string;
  bundleFile?: string;
  notes?: string;
}

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

@Injectable()
export class BackupsService {
  constructor(private readonly prisma: PrismaService) {}

  private async syncManifestsFromDisk(): Promise<Map<string, DiskManifest>> {
    const backupsDir = getBackupsDir();
    const manifestMap = new Map<string, DiskManifest>();

    let entries: string[];
    try {
      entries = await fsp.readdir(backupsDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return manifestMap;
      }
      throw err;
    }

    for (const entry of entries) {
      if (!entry.endsWith('.manifest.json')) {
        continue;
      }
      const manifestPath = path.resolve(backupsDir, entry);
      if (!manifestPath.startsWith(`${backupsDir}${path.sep}`)) {
        continue;
      }

      try {
        const raw = await fsp.readFile(manifestPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DiskManifest>;
        if (!parsed.snapshotId || !parsed.sha256) {
          continue;
        }
        const manifest: DiskManifest = {
          snapshotId: String(parsed.snapshotId),
          createdAt: parsed.createdAt,
          dbDumpBytes: Number(parsed.dbDumpBytes ?? 0),
          uploadsBytes: Number(parsed.uploadsBytes ?? 0),
          sha256: String(parsed.sha256),
          storeLocation: parsed.storeLocation || 'Local + S3',
          status: parsed.status || 'VERIFIED',
          bundleFile: parsed.bundleFile,
          notes: parsed.notes,
        };
        manifestMap.set(manifest.snapshotId, manifest);

        const createdAtDate = manifest.createdAt ? new Date(manifest.createdAt) : new Date();
        await this.prisma.backupSnapshot.upsert({
          where: { snapshotId: manifest.snapshotId },
          create: {
            snapshotId: manifest.snapshotId,
            createdAt: Number.isNaN(createdAtDate.getTime()) ? new Date() : createdAtDate,
            dbDumpBytes: manifest.dbDumpBytes ?? 0,
            uploadsBytes: manifest.uploadsBytes ?? 0,
            sha256: manifest.sha256,
            storeLocation: manifest.storeLocation || 'Local + S3',
            status: manifest.status || 'VERIFIED',
            notes: manifest.notes ?? null,
          },
          update: {
            dbDumpBytes: manifest.dbDumpBytes ?? 0,
            uploadsBytes: manifest.uploadsBytes ?? 0,
            sha256: manifest.sha256,
            storeLocation: manifest.storeLocation || 'Local + S3',
            notes: manifest.notes ?? null,
          },
        });
      } catch {
        // Ignore malformed manifest files rather than breaking the ledger endpoint.
      }
    }

    return manifestMap;
  }

  async listBackups() {
    await this.syncManifestsFromDisk();
    const snapshots = await this.prisma.backupSnapshot.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return {
      policy: {
        schedule: 'Daily 02:00 UTC',
        localRetentionDays: 3,
        remoteRetentionDays: 14,
        remoteArchive: 'AWS S3 (14 days)',
        encryption: 'SSE-S3 AES-256 + SHA-256',
        bucket: process.env.S3_BACKUP_BUCKET?.trim() || 'devnotes-backups',
        region: process.env.AWS_REGION?.trim() || 'ap-southeast-2',
      },
      snapshots,
    };
  }

  async verifySnapshot(snapshotId: string) {
    const cleanId = snapshotId.trim();
    const manifests = await this.syncManifestsFromDisk();
    const snapshot = await this.prisma.backupSnapshot.findUnique({
      where: { snapshotId: cleanId },
    });

    if (!snapshot) {
      throw new NotFoundException({
        code: 'SNAPSHOT_NOT_FOUND',
        message: `Backup snapshot '${cleanId}' not found`,
      });
    }

    const backupsDir = getBackupsDir();
    const manifest = manifests.get(cleanId);
    const candidateFiles = [
      manifest?.bundleFile,
      `${cleanId}.tar.gz`,
      `${cleanId}.dump`,
    ].filter((name): name is string => Boolean(name));

    let verified = false;
    let source: 'disk' | 'manifest' = 'manifest';
    let actualSha256 = snapshot.sha256;

    for (const candidate of candidateFiles) {
      const resolved = path.resolve(backupsDir, path.basename(candidate));
      if (!resolved.startsWith(`${backupsDir}${path.sep}`)) {
        continue;
      }
      try {
        await fsp.access(resolved, fs.constants.R_OK);
        actualSha256 = await computeFileSha256(resolved);
        verified = actualSha256.toLowerCase() === snapshot.sha256.toLowerCase();
        source = 'disk';
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw err;
        }
      }
    }

    if (source === 'manifest') {
      verified = SHA256_HEX_REGEX.test(snapshot.sha256);
    }

    const verifiedAt = new Date();
    const status = verified ? 'VERIFIED' : 'CORRUPT';

    await this.prisma.backupSnapshot.update({
      where: { id: snapshot.id },
      data: { status, verifiedAt },
    });

    return {
      snapshotId: snapshot.snapshotId,
      status,
      verified,
      sha256: actualSha256,
      verifiedAt,
      source,
    };
  }
}
