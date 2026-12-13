import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppLoggerService } from '../logger/winston.logger';
import type { RequestWithContext } from '../types/request.types';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLoggerService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithContext>();
    const res = ctx.getResponse<Response>();

    const requestId = req?.requestId || 'req_unknown';
    const path = req?.originalUrl || req?.url || '/';
    const timestamp = new Date().toISOString();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message: string | string[] = 'Internal server error';
    let alreadyLogged = false;
    let extraFields: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const raw = exception.getResponse();

      if (typeof raw === 'string') {
        message = raw;
        code = statusCode >= 500 ? 'INTERNAL_ERROR' : 'HTTP_ERROR';
      } else if (raw && typeof raw === 'object') {
        const body = raw as Record<string, unknown>;
        const {
          statusCode: _s,
          code: bodyCode,
          message: bodyMsg,
          logged,
          timestamp: _t,
          requestId: _r,
          service: _svc,
          path: _p,
          ...rest
        } = body;

        if (typeof bodyCode === 'string' && bodyCode.trim()) {
          code = bodyCode;
        } else {
          code = statusCode === 401
            ? 'UNAUTHORIZED'
            : statusCode === 404
              ? 'NOT_FOUND'
              : statusCode === 400
                ? 'BAD_REQUEST'
                : statusCode === 503
                  ? 'SERVICE_UNAVAILABLE'
                  : statusCode >= 500
                    ? 'INTERNAL_ERROR'
                    : 'HTTP_ERROR';
        }

        if (typeof bodyMsg === 'string' || Array.isArray(bodyMsg)) {
          message = bodyMsg as string | string[];
        } else {
          message = exception.message;
        }

        alreadyLogged = logged === true;
        extraFields = rest;
      }
    } else if (exception instanceof Error) {
      message = exception.message || 'Internal server error';
    }

    if (statusCode >= 500 && !alreadyLogged) {
      this.logger.logStructured('error', {
        code,
        requestId,
        statusCode,
        path,
        message: Array.isArray(message) ? message.join('; ') : message,
        stack: exception instanceof Error ? exception.stack : undefined,
      });
    }

    res.status(statusCode).json({
      statusCode,
      code,
      message,
      requestId,
      service: 'devnotes-api',
      path,
      timestamp,
      ...extraFields,
    });
  }
}
