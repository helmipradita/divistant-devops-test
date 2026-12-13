import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AppLoggerService } from './common/logger/winston.logger';

async function bootstrap(): Promise<void> {
  const logger = new AppLoggerService();
  const app = await NestFactory.create(AppModule, {
    logger,
    bufferLogs: true,
  });

  configureApp(app, logger);

  const swaggerConfig = new DocumentBuilder()
    .setTitle('DevNotes API')
    .setDescription(
      'Engineering Notes & File Vault REST API. Authenticate via POST /api/auth/login (HttpOnly cookie) or Bearer token.',
    )
    .setVersion(process.env.APP_VERSION?.trim() || '1.0.0')
    .addCookieAuth('devnotes_session')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  app.enableShutdownHooks();

  const port = Number(process.env.PORT || 3000);
  await app.listen(port, '0.0.0.0');
  logger.logStructured('info', {
    message: 'DevNotes API listening',
    port,
  });
}

void bootstrap();
