import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { NoteCategory } from '../../generated/prisma/client';

export class QueryNotesDto {
  @ApiPropertyOptional({ description: 'Search query matching title or Markdown body' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: NoteCategory, description: 'Filter by category' })
  @IsOptional()
  @IsEnum(NoteCategory)
  category?: NoteCategory;
}
