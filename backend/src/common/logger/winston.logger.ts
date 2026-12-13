import { Injectable, LoggerService } from '@nestjs/common';
import * as winston from 'winston';

@Injectable()
export class AppLoggerService implements LoggerService {
  private readonly logger: winston.Logger;

  constructor() {
    const level = process.env.LOG_LEVEL?.trim() || 'info';
    this.logger = winston.createLogger({
      level,
      defaultMeta: { service: 'devnotes-api' },
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
      ),
      transports: [
        new winston.transports.Console({
          silent: process.env.NODE_ENV === 'test' && process.env.LOG_SILENT_TEST !== 'false',
        }),
      ],
    });
  }

  logStructured(
    level: 'info' | 'warn' | 'error' | 'debug',
    payload: Record<string, unknown>,
  ): void {
    const { message, ...meta } = payload;
    this.logger.log({
      level,
      message: typeof message === 'string' ? message : 'event',
      ...meta,
    });
  }

  log(message: unknown, context?: string): void {
    this.logger.info(typeof message === 'string' ? message : JSON.stringify(message), {
      context,
    });
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.logger.error(typeof message === 'string' ? message : JSON.stringify(message), {
      trace,
      context,
    });
  }

  warn(message: unknown, context?: string): void {
    this.logger.warn(typeof message === 'string' ? message : JSON.stringify(message), {
      context,
    });
  }

  debug(message: unknown, context?: string): void {
    this.logger.debug(typeof message === 'string' ? message : JSON.stringify(message), {
      context,
    });
  }

  verbose(message: unknown, context?: string): void {
    this.logger.verbose(typeof message === 'string' ? message : JSON.stringify(message), {
      context,
    });
  }
}
