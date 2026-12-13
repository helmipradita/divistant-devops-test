import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

export class QueryFilesDto {
  @ApiPropertyOptional({ description: 'Search query matching filename or linked note title' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: ['all', 'text', 'image', 'pdf'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'text', 'image', 'pdf'])
  type?: 'all' | 'text' | 'image' | 'pdf';

  @ApiPropertyOptional({ description: 'Filter files attached to a specific note ID' })
  @IsOptional()
  @IsString()
  noteId?: string;
}
