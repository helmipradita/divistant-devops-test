import { Global, Module } from '@nestjs/common';
import { AppLoggerService } from './winston.logger';

@Global()
@Module({
  providers: [AppLoggerService],
  exports: [AppLoggerService],
})
export class LoggerModule {}
