import { $t, definePreset } from '@primeng/themes';
import Aura from '@primeng/themes/aura';

/**
 * The app's default primary is "noir" (see LayoutService._config). The theme
 * configurator applies it via `$t()` — but only once the layout mounts. Public
 * routes (login, platform admin) render OUTSIDE the layout, so without this they
 * fall back to PrimeNG's stock Aura primary and look off-brand. Applying the same
 * preset at startup keeps every route on the configured palette.
 *
 * Kept in sync with AppConfigurator.getPresetExt()'s "noir" branch.
 */
export const NOIR_PRESET = {
    semantic: {
        primary: {
            50: '{surface.50}',
            100: '{surface.100}',
            200: '{surface.200}',
            300: '{surface.300}',
            400: '{surface.400}',
            500: '{surface.500}',
            600: '{surface.600}',
            700: '{surface.700}',
            800: '{surface.800}',
            900: '{surface.900}',
            950: '{surface.950}'
        },
        colorScheme: {
            light: {
                primary: {
                    color: '{primary.950}',
                    contrastColor: '#ffffff',
                    hoverColor: '{primary.800}',
                    activeColor: '{primary.700}'
                },
                highlight: {
                    background: '{primary.950}',
                    focusBackground: '{primary.700}',
                    color: '#ffffff',
                    focusColor: '#ffffff'
                }
            },
            dark: {
                primary: {
                    color: '{primary.50}',
                    contrastColor: '{primary.950}',
                    hoverColor: '{primary.200}',
                    activeColor: '{primary.300}'
                },
                highlight: {
                    background: '{primary.50}',
                    focusBackground: '{primary.300}',
                    color: '{primary.950}',
                    focusColor: '{primary.950}'
                }
            }
        }
    }
};

/**
 * The noir palette baked into Aura, ready to hand to `providePrimeNG` so the very
 * first paint is already black/white — no green (stock Aura primary) flash before
 * applyInitialTheme() runs.
 */
export const NoirAuraPreset = definePreset(Aura, NOIR_PRESET);

export function applyInitialTheme(): void {
    $t().preset(Aura).preset(NOIR_PRESET).use({ useDefaultOptions: true });
}
