import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BackupsService } from './backups.service';

@ApiTags('backups')
@ApiCookieAuth('devnotes_session')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('backups')
export class BackupsController {
  constructor(private readonly backupsService: BackupsService) {}

  @Get()
  @ApiOperation({ summary: 'List backup retention policy and PostgreSQL/uploads snapshots' })
  list() {
    return this.backupsService.listBackups();
  }

  @Post(':snapshotId/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify SHA-256 integrity of a backup snapshot' })
  verify(@Param('snapshotId') snapshotId: string) {
    return this.backupsService.verifySnapshot(snapshotId);
  }
}
