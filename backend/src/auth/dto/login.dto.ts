import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ description: 'Operator username' })
  @IsString()
  @IsNotEmpty()
  username: string;

  @ApiProperty({ description: 'Operator password', format: 'password' })
  @IsString()
  @IsNotEmpty()
  password: string;
}
