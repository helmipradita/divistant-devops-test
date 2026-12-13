import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { NoteCategory } from '../../generated/prisma/client';

export class UpdateNoteDto {
  @ApiPropertyOptional({ description: 'Updated note title', maxLength: 200 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ description: 'Updated Markdown body content' })
  @IsOptional()
  @IsString()
  body?: string;

  @ApiPropertyOptional({ enum: NoteCategory })
  @IsOptional()
  @IsEnum(NoteCategory)
  category?: NoteCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}
