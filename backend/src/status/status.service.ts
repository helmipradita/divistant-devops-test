import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { AppLoggerService } from '../common/logger/winston.logger';
import { MetricsService } from '../common/metrics/metrics.service';
import { getBackupsDir, getUploadsDir } from '../common/secrets';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
    private readonly logger: AppLoggerService,
  ) {}

  getLive() {
    return {
      status: 'ok',
      service: 'devnotes-api',
      uptimeSeconds: Math.floor(process.uptime()),
      version: process.env.APP_VERSION?.trim() || '1.0.0',
      commitSha: process.env.GIT_SHA?.trim() || 'local',
      timestamp: new Date().toISOString(),
    };
  }

  async getReady() {
    const version = process.env.APP_VERSION?.trim() || '1.0.0';
    const commitSha = process.env.GIT_SHA?.trim() || 'local';
    const timestamp = new Date().toISOString();
    const uploadsDir = getUploadsDir();

    let dbConnected = false;
    let dbLatencyMs = 0;

    try {
      const startNs = process.hrtime.bigint();
      await this.prisma.$queryRaw`SELECT 1`;
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      dbLatencyMs = Math.max(1, Math.round(elapsedMs));
      dbConnected = true;
      this.metrics.dbReadinessLatencyMs.set(dbLatencyMs);
    } catch {
      dbConnected = false;
    }

    let uploadsWritable = false;
    let uploadsBytes = 0;

    try {
      await fsp.mkdir(uploadsDir, { recursive: true });
      await fsp.access(uploadsDir, fs.constants.R_OK | fs.constants.W_OK);
      const entries = await fsp.readdir(uploadsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile()) {
          const stat = await fsp.stat(path.join(uploadsDir, entry.name));
          uploadsBytes += stat.size;
        }
      }
      uploadsWritable = true;
    } catch {
      uploadsWritable = false;
    }

    if (!dbConnected || !uploadsWritable) {
      throw new ServiceUnavailableException({
        code: 'READINESS_FAILED',
        message: !dbConnected
          ? 'PostgreSQL health check failed'
          : 'Uploads storage directory is not writable',
        status: 'degraded',
        db: dbConnected ? 'connected' : 'disconnected',
        dbLatencyMs,
        uploadsWritable,
        uploadsBytes,
        version,
        commitSha,
        timestamp,
      });
    }

    return {
      status: 'ok',
      db: 'connected',
      dbLatencyMs,
      uploadsWritable: true,
      uploadsBytes,
      version,
      commitSha,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp,
    };
  }

  triggerDrill500(requestId: string): never {
    const timestamp = new Date().toISOString();
    const message = 'Simulated 500 trace for Loki verification';
    const logql = '{service="devnotes-api"} |= "DRILL_500"';

    this.metrics.drill500Total.inc();
    this.logger.logStructured('error', {
      code: 'DRILL_500',
      requestId,
      statusCode: 500,
      path: '/api/status/drill-500',
      message,
      timestamp,
    });

    throw new InternalServerErrorException({
      statusCode: 500,
      code: 'DRILL_500',
      requestId,
      service: 'devnotes-api',
      path: '/api/status/drill-500',
      message,
      logql,
      timestamp,
      logged: true,
    });
  }

  getEnvironment() {
    return {
      nodeVersion: process.version,
      environment: process.env.NODE_ENV?.trim() || 'production',
      region: process.env.AWS_REGION?.trim() || 'ap-southeast-2',
      appDomain: process.env.APP_DOMAIN?.trim() || 'localhost',
      grafanaDomain: process.env.GRAFANA_DOMAIN?.trim() || 'localhost',
      uploadsDir: getUploadsDir(),
      backupsDir: getBackupsDir(),
      s3BackupBucket: process.env.S3_BACKUP_BUCKET?.trim() || 'devnotes-backups',
      databaseEngine: 'PostgreSQL 17',
      tlsMode: "Nginx + Certbot Let's Encrypt",
      secretsMode: 'Docker file-based (*_FILE)',
    };
  }
}
