import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

/**
 * Protects SaaS back-office routes (tenant registry, subscription plans)
 * with a platform API key supplied via the x-admin-api-key header.
 */
@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.headers['x-admin-api-key'];
    const expected = this.config.getOrThrow<string>('ADMIN_API_KEY');
    if (typeof provided !== 'string' || provided !== expected) {
      throw new UnauthorizedException('Invalid platform admin API key');
    }
    return true;
  }
}
