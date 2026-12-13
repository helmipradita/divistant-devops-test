import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { RequestWithContext } from '../common/types/request.types';
import { CreateNoteDto } from './dto/create-note.dto';
import { QueryNotesDto } from './dto/query-notes.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { NotesService } from './notes.service';

@ApiTags('notes')
@ApiCookieAuth('devnotes_session')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notes')
export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  @Get()
  @ApiOperation({ summary: 'List non-deleted notes with optional search and category filter' })
  findAll(@Query() query: QueryNotesDto) {
    return this.notesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single note details and attached files' })
  findOne(@Param('id') id: string) {
    return this.notesService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new Markdown note' })
  create(@Req() req: RequestWithContext, @Body() dto: CreateNoteDto) {
    return this.notesService.create(req.user!.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update note title, body, category, or pin state' })
  update(@Param('id') id: string, @Body() dto: UpdateNoteDto) {
    return this.notesService.update(id, dto);
  }

  @Delete(':id')
  @ApiQuery({
    name: 'permanent',
    required: false,
    type: Boolean,
    description: 'Set true to permanently delete note and unlink attached files',
  })
  @ApiOperation({ summary: 'Soft-delete a note (supports undo) or permanently delete it' })
  remove(@Param('id') id: string, @Query('permanent') permanent?: string) {
    return this.notesService.remove(id, permanent === 'true');
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore a soft-deleted note within the undo window' })
  restore(@Param('id') id: string) {
    return this.notesService.restore(id);
  }
}
