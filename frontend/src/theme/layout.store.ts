import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { applyTheme, type PrimaryColor, type Preset, type SurfaceColor, type ThemeConfig } from './theme';

/** Apollo's seven menu layouts. */
export type MenuMode = 'static' | 'overlay' | 'slim' | 'slim-plus' | 'reveal' | 'drawer' | 'horizontal';
/** Apollo's three sidebar color treatments. */
export type MenuTheme = 'colorScheme' | 'primaryColor' | 'transparent';

const DESKTOP_BREAKPOINT = 992;
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= DESKTOP_BREAKPOINT;
}

/** Persisted slice — the user's chrome/theme preferences. */
interface LayoutConfig extends ThemeConfig {
  menuMode: MenuMode;
  menuTheme: MenuTheme;
}

/** Ephemeral slice — transient open/active flags, never persisted. */
interface LayoutFlags {
  staticMenuDesktopInactive: boolean;
  overlayMenuActive: boolean;
  staticMenuMobileActive: boolean;
  menuHoverActive: boolean;
  profileSidebarVisible: boolean;
  configSidebarVisible: boolean;
  sidebarActive: boolean;
  anchored: boolean;
}

interface LayoutStore extends LayoutConfig, LayoutFlags {
  setPrimary: (primary: PrimaryColor) => void;
  setSurface: (surface: SurfaceColor) => void;
  setPreset: (preset: Preset) => void;
  setMenuMode: (mode: MenuMode) => void;
  setMenuTheme: (theme: MenuTheme) => void;
  toggleDarkTheme: () => void;
  /** Topbar hamburger: behaves per menu mode + viewport, like Apollo's onMenuToggle. */
  onMenuToggle: () => void;
  setProfileSidebar: (visible: boolean) => void;
  setConfigSidebar: (visible: boolean) => void;
  setFlags: (flags: Partial<LayoutFlags>) => void;
  /** Collapse any transient overlays (on route change / outside click). */
  resetMenu: () => void;
}

const DEFAULT_CONFIG: LayoutConfig = {
  darkTheme: true,
  primary: 'sky',
  surface: 'slate',
  preset: 'Aura',
  menuMode: 'static',
  menuTheme: 'colorScheme',
};

const DEFAULT_FLAGS: LayoutFlags = {
  staticMenuDesktopInactive: false,
  overlayMenuActive: false,
  staticMenuMobileActive: false,
  menuHoverActive: false,
  profileSidebarVisible: false,
  configSidebarVisible: false,
  sidebarActive: false,
  anchored: false,
};

function themeOf(c: LayoutConfig): ThemeConfig {
  return { darkTheme: c.darkTheme, primary: c.primary, surface: c.surface, preset: c.preset };
}

/** Dark-mode swap with the View Transitions API when available (Apollo parity). */
function applyDark(apply: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
  if (typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(apply);
  } else {
    apply();
  }
}

export const useLayoutStore = create<LayoutStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_CONFIG,
      ...DEFAULT_FLAGS,

      setPrimary: (primary) => {
        set({ primary });
        applyTheme(themeOf(get()));
      },
      setSurface: (surface) => {
        set({ surface });
        applyTheme(themeOf(get()));
      },
      setPreset: (preset) => {
        set({ preset });
        applyTheme(themeOf(get()));
      },
      setMenuMode: (mode) => {
        // Transparent menu theme is unsupported in the overlay-style modes.
        const nonTransparent: MenuMode[] = ['reveal', 'drawer', 'overlay'];
        const patch: Partial<LayoutStore> = { menuMode: mode };
        if (nonTransparent.includes(mode) && get().menuTheme === 'transparent') {
          patch.menuTheme = 'colorScheme';
        }
        if (mode === 'static') patch.staticMenuDesktopInactive = false;
        set(patch);
      },
      setMenuTheme: (menuTheme) => set({ menuTheme }),

      toggleDarkTheme: () => {
        applyDark(() => {
          set((s) => ({ darkTheme: !s.darkTheme }));
          applyTheme(themeOf(get()));
        });
      },

      onMenuToggle: () => {
        // On mobile every mode collapses to the same off-canvas drawer.
        if (!isDesktop()) {
          set((s) => ({ staticMenuMobileActive: !s.staticMenuMobileActive }));
          return;
        }
        const { menuMode } = get();
        // Overlay & drawer slide in over the content; others collapse the column.
        if (menuMode === 'overlay' || menuMode === 'drawer') {
          set((s) => ({ overlayMenuActive: !s.overlayMenuActive }));
        } else {
          set((s) => ({ staticMenuDesktopInactive: !s.staticMenuDesktopInactive }));
        }
      },

      setProfileSidebar: (profileSidebarVisible) => set({ profileSidebarVisible }),
      setConfigSidebar: (configSidebarVisible) => set({ configSidebarVisible }),
      setFlags: (flags) => set(flags),

      resetMenu: () =>
        set({
          overlayMenuActive: false,
          staticMenuMobileActive: false,
          menuHoverActive: false,
        }),
    }),
    {
      name: 'pos-layout',
      storage: createJSONStorage(() => localStorage),
      // Persist preferences only; transient flags reset every load.
      partialize: (s): LayoutConfig => ({
        darkTheme: s.darkTheme,
        primary: s.primary,
        surface: s.surface,
        preset: s.preset,
        menuMode: s.menuMode,
        menuTheme: s.menuTheme,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(themeOf(state));
      },
    },
  ),
);

/** Apply the persisted (or default) theme synchronously at module load, before first paint. */
export function initTheme(): void {
  applyTheme(themeOf(useLayoutStore.getState()));
}
