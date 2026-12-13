import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { RequestWithContext } from '../common/types/request.types';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

export const SESSION_COOKIE_NAME = 'devnotes_session';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate operator and set HttpOnly JWT cookie' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, user } = await this.authService.login(dto);

    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: 24 * 60 * 60 * 1000,
    });

    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear active JWT session cookie' })
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
    });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('devnotes_session')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fetch currently authenticated operator profile' })
  async me(@Req() req: RequestWithContext) {
    return this.authService.me(req.user!.id);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('devnotes_session')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update operator password' })
  async changePassword(
    @Req() req: RequestWithContext,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(req.user!.id, dto);
  }

  @Get('meta')
  @ApiOperation({ summary: 'Get non-secret public runtime specifications for login UI' })
  getMeta() {
    return this.authService.getPublicMeta();
  }
}
