import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role, TenantStatus, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { AccessTokenPayload } from '../../common/guards/jwt-auth.guard';
import { normalizeFeatures } from '../../common/features/feature-keys';
import { AuthResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';

interface RefreshTokenPayload {
  sub: string;
  tenantId: string;
  tokenId: string;
}

export const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly tenantContext: TenantContextService,
  ) {}

  static hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_ROUNDS);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase();

    // The client no longer supplies a tenant. Email is unique only *within* a
    // tenant (@@unique([tenantId, email])), so the same address can exist in
    // several stores — fetch every active match and let the password pick the
    // right one. The tenant is derived from whichever candidate authenticates.
    const candidates = await this.prisma.user.findMany({
      where: { email, isActive: true },
    });

    let authenticated: User | null = null;
    for (const candidate of candidates) {
      if (await bcrypt.compare(dto.password, candidate.passwordHash)) {
        authenticated = candidate;
        break;
      }
    }
    if (!authenticated) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Validate the resolved tenant before issuing tokens (TenantGuard is
    // skipped on login, so we mirror its ACTIVE check here).
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: authenticated.tenantId },
      select: { status: true },
    });
    if (!tenant) {
      throw new UnauthorizedException('Unknown tenant');
    }
    if (tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Tenant subscription is suspended');
    }

    // Publish the resolved tenant into ALS so the tenant-scoped client used by
    // issueTokenPair() reads/writes against the correct store.
    this.tenantContext.setTenant(
      authenticated.tenantId,
      authenticated.id,
      authenticated.role as Role,
    );

    return this.issueTokenPair(authenticated);
  }

  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    const payload = await this.verifyRefreshToken(refreshToken);

    // No tenant header on refresh either: trust the tenant claim inside the
    // signature-verified token and scope the request to it before any
    // tenant-scoped query runs.
    this.tenantContext.setTenant(payload.tenantId, payload.sub);

    const stored = await this.db.refreshToken.findFirst({
      where: {
        id: payload.tokenId,
        userId: payload.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!stored || stored.tokenHash !== this.sha256(refreshToken)) {
      throw new UnauthorizedException('Refresh token is revoked or unknown');
    }

    const user = await this.db.user.findFirst({
      where: { id: payload.sub, isActive: true },
    });
    if (!user) {
      throw new UnauthorizedException('User no longer active');
    }

    // Rotation: revoke the presented token before issuing a fresh pair.
    await this.db.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    // Skip the logo on refresh — the client cached it at login.
    return this.issueTokenPair(user, false);
  }

  async logout(userId: string): Promise<{ revoked: number }> {
    const result = await this.db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: result.count };
  }

  private async issueTokenPair(user: User, includeLogo = true): Promise<AuthResponseDto> {
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role as Role,
      email: user.email,
    };
    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get<string>('JWT_ACCESS_TTL', '15m'),
    });

    const tokenRecord = await this.db.refreshToken.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        tokenHash: 'pending',
        expiresAt: new Date(Date.now() + this.refreshTtlMs()),
      },
    });
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      tenantId: user.tenantId,
      tokenId: tokenRecord.id,
    };
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get<string>('JWT_REFRESH_TTL', '7d'),
    });
    await this.db.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { tokenHash: this.sha256(refreshToken) },
    });

    // Tenant lives in the admin schema (not tenant-scoped) so this read passes
    // through the tenant extension untouched. Branding travels with the token
    // pair so the offline-capable client can format money / show the logo.
    const tenant = await this.db.tenant.findUnique({
      where: { id: user.tenantId },
      select: {
        id: true,
        shopName: true,
        currencyCode: true,
        logo: true,
        plan: {
          select: {
            planName: true,
            features: true,
            maxUsers: true,
            maxProducts: true,
            maxLocations: true,
          },
        },
      },
    });

    const branch = user.locationId
      ? await this.db.location.findFirst({
          where: { id: user.locationId },
          select: { id: true, name: true, type: true },
        })
      : null;

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role as Role,
        tenantId: user.tenantId,
      },
      tenant: {
        id: user.tenantId,
        shopName: tenant?.shopName ?? '',
        currencyCode: tenant?.currencyCode ?? 'USD',
        // The logo travels only on login — refreshes (every ~15 min) skip the
        // heavy base64 payload since the client already cached it.
        logo: includeLogo ? (tenant?.logo ?? null) : null,
      },
      branch: branch ? { id: branch.id, name: branch.name, type: branch.type } : null,
      config: {
        loyaltyRedeemPointsPerCurrency: Number(
          this.config.get('LOYALTY_REDEEM_POINTS_PER_CURRENCY', '100'),
        ),
      },
      // Plan tier: feature flags + quotas drive client-side UI gating. Server
      // routes are independently gated by FeatureGuard, so this is hint-only.
      plan: {
        planName: tenant?.plan?.planName ?? '',
        features: normalizeFeatures(tenant?.plan?.features),
        maxUsers: tenant?.plan?.maxUsers ?? 0,
        maxProducts: tenant?.plan?.maxProducts ?? 0,
        maxLocations: tenant?.plan?.maxLocations ?? 1,
      },
    };
  }

  private async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    try {
      return await this.jwtService.verifyAsync<RefreshTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  private refreshTtlMs(): number {
    const ttl = this.config.get<string>('JWT_REFRESH_TTL', '7d');
    const match = /^(\d+)([smhd])$/.exec(ttl);
    if (!match) return 7 * 24 * 60 * 60 * 1000;
    const value = Number(match[1]);
    const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as 's' | 'm' | 'h' | 'd'];
    return value * unit;
  }

  private sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
