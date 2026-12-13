import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MetricsController } from './metrics.controller';
import { StatusController } from './status.controller';
import { StatusService } from './status.service';

@Module({
  imports: [AuthModule],
  controllers: [StatusController, MetricsController],
  providers: [StatusService],
  exports: [StatusService],
})
export class StatusModule {}
