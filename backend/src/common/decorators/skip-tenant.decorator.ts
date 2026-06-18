import { SetMetadata } from '@nestjs/common';

export const SKIP_TENANT_KEY = 'skipTenant';
/**
 * Skips tenant resolution. Reserved for platform-level routes (tenant
 * registry, plan management, onboarding) that operate on the admin schema.
 */
export const SkipTenant = () => SetMetadata(SKIP_TENANT_KEY, true);
