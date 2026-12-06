import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { IS_PUBLIC_KEY } from '../../common/decorators';
import { UsersService } from '../users/users.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization as string | undefined;
    if (!authHeader?.startsWith('Bearer')) {
      throw new UnauthorizedException('Unauthorized Exception');
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', 'access_token_secret'),
      });
    } catch {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    const user = await this.users.findById(payload.sub);
    if (!user || user.status !== 1) {
      throw new UnauthorizedException('Unauthorized Exception');
    }

    request.user = {
      id: user.id,
      username: user.username,
      name: user.name,
      roles: user.roles ?? [],
      homePath: user.homePath,
    };
    return true;
  }
}
