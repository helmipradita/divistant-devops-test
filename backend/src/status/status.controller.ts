import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { RequestWithContext } from '../common/types/request.types';
import { StatusService } from './status.service';

@ApiTags('status')
@Controller()
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  @Get('health/live')
  @ApiOperation({ summary: 'Liveness probe endpoint' })
  live() {
    return this.statusService.getLive();
  }

  @Get('health/ready')
  @ApiOperation({ summary: 'Readiness probe checking PostgreSQL latency and /app/uploads writability' })
  ready() {
    return this.statusService.getReady();
  }

  @Post('status/drill-500')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('devnotes_session')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Trigger a controlled HTTP 500 error trace for Winston/Loki diagnostics' })
  drill500(@Req() req: RequestWithContext) {
    return this.statusService.triggerDrill500(req.requestId || 'req_drill');
  }

  @Get('status/environment')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('devnotes_session')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return non-secret runtime environment metadata' })
  environment() {
    return this.statusService.getEnvironment();
  }
}
