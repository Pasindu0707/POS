import { SetMetadata } from '@nestjs/common';
import { FeatureKey } from '../features/feature-keys';

export const FEATURE_KEY = 'requiredFeature';

/**
 * Restricts a route/controller to tenants whose subscription plan enables the
 * given premium feature, e.g. @RequiresFeature('multi-branch'). Enforced by
 * FeatureGuard. Routes without this decorator are available on every plan.
 */
export const RequiresFeature = (feature: FeatureKey) => SetMetadata(FEATURE_KEY, feature);
