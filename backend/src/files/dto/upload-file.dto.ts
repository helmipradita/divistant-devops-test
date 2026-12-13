import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class UploadFileDto {
  @ApiPropertyOptional({ description: 'Optional note ID to link the uploaded attachment to' })
  @IsOptional()
  @IsString()
  noteId?: string;
}
