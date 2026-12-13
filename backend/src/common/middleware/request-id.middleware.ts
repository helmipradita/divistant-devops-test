import { Injectable, NestMiddleware } from '@nestjs/common';
import * as crypto from 'node:crypto';
import type { NextFunction, Response } from 'express';
import { AppLoggerService } from '../logger/winston.logger';
import { MetricsService } from '../metrics/metrics.service';
import type { RequestWithContext } from '../types/request.types';

function sanitizeRequestId(raw: string | undefined): string {
  if (raw) {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (cleaned.length >= 4 && cleaned.length <= 64) {
      return cleaned;
    }
  }
  return `req_${crypto.randomBytes(4).toString('hex')}`;
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  constructor(
    private readonly logger: AppLoggerService,
    private readonly metrics: MetricsService,
  ) {}

  use(req: RequestWithContext, res: Response, next: NextFunction): void {
    const startNs = process.hrtime.bigint();
    const headerVal = typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id']
      : undefined;
    const requestId = sanitizeRequestId(headerVal);
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const roundedMs = Math.round(durationMs * 100) / 100;
      const routePath =
        req.route && typeof (req.route as { path?: unknown }).path === 'string'
          ? `${req.baseUrl || ''}${(req.route as { path: string }).path}`
          : req.path || req.originalUrl;
      const labels = {
        method: req.method,
        route: routePath,
        status_code: String(res.statusCode),
      };

      this.metrics.httpRequestsTotal.inc(labels);
      this.metrics.httpRequestDurationSeconds.observe(labels, durationMs / 1000);

      if (req.path === '/metrics' || req.originalUrl === '/metrics') {
        return;
      }

      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      this.logger.logStructured(level, {
        message: 'http_request',
        requestId,
        method: req.method,
        path: req.originalUrl || req.path,
        statusCode: res.statusCode,
        durationMs: roundedMs,
      });
    });

    next();
  }
}
