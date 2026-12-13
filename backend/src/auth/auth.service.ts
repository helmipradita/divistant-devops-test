import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { getUploadsDir } from '../common/secrets';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

export interface PublicAuthMeta {
  region: string;
  database: string;
  storage: string;
  edgeTls: string;
  authMode: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const username = dto.username.trim();
    const user = await this.prisma.user.findUnique({
      where: { username },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid username or password',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid username or password',
      });
    }

    const now = new Date();
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
      select: {
        id: true,
        username: true,
        role: true,
        lastLoginAt: true,
      },
    });

    const token = await this.jwtService.signAsync({
      sub: updated.id,
      username: updated.username,
      role: updated.role,
    });

    return {
      token,
      user: updated,
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        role: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Session expired — sign in again to continue.',
      });
    }

    return {
      ...user,
      sessionType: 'JWT HttpOnly Cookie',
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({
        code: 'PASSWORD_UNCHANGED',
        message: 'New password must differ from the current password',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Session expired — sign in again to continue.',
      });
    }

    const matches = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return {
      ok: true,
      message: 'Password updated',
    };
  }

  getPublicMeta(): PublicAuthMeta {
    return {
      region: process.env.AWS_REGION?.trim() || 'ap-southeast-2',
      database: 'PostgreSQL 17',
      storage: getUploadsDir(),
      edgeTls: "Nginx + Certbot Let's Encrypt",
      authMode: 'JWT HttpOnly Cookie',
    };
  }
}
