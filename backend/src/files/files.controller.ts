import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { QueryFilesDto } from './dto/query-files.dto';
import { UploadFileDto } from './dto/upload-file.dto';
import { FilesService, MAX_UPLOAD_BYTES } from './files.service';

@ApiTags('files')
@ApiCookieAuth('devnotes_session')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Get()
  @ApiOperation({ summary: 'List files stored in persistent /app/uploads vault' })
  findAll(@Query() query: QueryFilesDto) {
    return this.filesService.findAll(query);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        noteId: { type: 'string' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload an attachment (10 MB max) to /app/uploads' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: UploadFileDto,
  ) {
    return this.filesService.upload(file, body.noteId);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download a stored attachment with nosniff security headers' })
  async download(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.filesService.getDownloadStream(id);
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.originalName.replace(/"/g, '_')}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(result.sizeBytes));
    return result.stream;
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete attachment record and remove file from /app/uploads' })
  remove(@Param('id') id: string) {
    return this.filesService.remove(id);
  }
}
