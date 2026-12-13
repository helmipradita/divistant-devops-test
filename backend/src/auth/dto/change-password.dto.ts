import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current operator password', format: 'password' })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({
    description: 'New operator password (minimum 12 characters)',
    minLength: 12,
    format: 'password',
  })
  @IsString()
  @MinLength(12)
  newPassword: string;
}
