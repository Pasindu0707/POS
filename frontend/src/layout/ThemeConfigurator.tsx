import { X } from 'lucide-react';
import { useLayoutStore, type MenuMode, type MenuTheme } from '../theme/layout.store';
import {
  PRIMARY_COLORS,
  PRIMARY_PALETTES,
  SURFACE_COLORS,
  SURFACE_PALETTES,
  PRESETS,
} from '../theme/theme';

const MENU_MODES: { value: MenuMode; label: string }[] = [
  { value: 'static', label: 'Static' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'slim', label: 'Slim' },
  { value: 'slim-plus', label: 'Slim+' },
  { value: 'reveal', label: 'Reveal' },
  { value: 'drawer', label: 'Drawer' },
  { value: 'horizontal', label: 'Horizontal' },
];

const MENU_THEMES: { value: MenuTheme; label: string }[] = [
  { value: 'colorScheme', label: 'Color Scheme' },
  { value: 'primaryColor', label: 'Primary' },
  { value: 'transparent', label: 'Transparent' },
];

const TRANSPARENT_DISALLOWED: MenuMode[] = ['reveal', 'overlay', 'drawer'];

/** Settings slide-over — primary color, surface, preset, scheme, menu mode + theme. */
export function ThemeConfigurator(): React.ReactElement {
  const s = useLayoutStore();
  const close = (): void => s.setConfigSidebar(false);
  const transparentDisabled = TRANSPARENT_DISALLOWED.includes(s.menuMode);

  return (
    <>
      <div
        className={`fixed inset-0 z-[1000] bg-black/40 transition-opacity ${
          s.configSidebarVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={close}
      />
      <aside
        className={`fixed inset-y-0 right-0 z-[1001] flex w-80 max-w-[90vw] flex-col transition-transform duration-300 ${
          s.configSidebarVisible ? 'translate-x-0' : 'translate-x-full'
        }`}
        style={{ backgroundColor: 'var(--surface-card)', borderLeft: '1px solid var(--surface-border)' }}
      >
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--surface-border)' }}>
          <h2 className="text-base font-bold">Appearance</h2>
          <button type="button" className="topbar-menubutton" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Primary */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Primary</h3>
            <div className="flex flex-wrap gap-2">
              {PRIMARY_COLORS.map((name) => (
                <button
                  key={name}
                  type="button"
                  title={name}
                  onClick={() => s.setPrimary(name)}
                  className="size-6 rounded-full outline-offset-2 transition"
                  style={{
                    backgroundColor: PRIMARY_PALETTES[name][500],
                    outline: s.primary === name ? '2px solid var(--primary-color)' : '2px solid transparent',
                  }}
                />
              ))}
            </div>
          </section>

          {/* Surface */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Surface</h3>
            <div className="flex flex-wrap gap-2">
              {SURFACE_COLORS.map((name) => (
                <button
                  key={name}
                  type="button"
                  title={name}
                  onClick={() => s.setSurface(name)}
                  className="size-6 rounded-full outline-offset-2 transition"
                  style={{
                    backgroundColor: SURFACE_PALETTES[name][500],
                    outline: s.surface === name ? '2px solid var(--primary-color)' : '2px solid transparent',
                  }}
                />
              ))}
            </div>
          </section>

          {/* Preset */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Preset</h3>
            <SegmentedGroup
              options={PRESETS.map((p) => ({ value: p, label: p }))}
              value={s.preset}
              onChange={(v) => s.setPreset(v)}
            />
          </section>

          {/* Color scheme */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Color Scheme</h3>
            <SegmentedGroup
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              value={s.darkTheme ? 'dark' : 'light'}
              onChange={(v) => {
                if ((v === 'dark') !== s.darkTheme) s.toggleDarkTheme();
              }}
            />
          </section>

          {/* Menu type */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Menu Type</h3>
            <div className="grid grid-cols-2 gap-2">
              {MENU_MODES.map((m) => (
                <RadioPill
                  key={m.value}
                  label={m.label}
                  active={s.menuMode === m.value}
                  onClick={() => s.setMenuMode(m.value)}
                />
              ))}
            </div>
          </section>

          {/* Menu theme */}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Menu Theme</h3>
            <div className="grid grid-cols-1 gap-2">
              {MENU_THEMES.map((t) => {
                const disabled = t.value === 'transparent' && transparentDisabled;
                return (
                  <RadioPill
                    key={t.value}
                    label={t.label}
                    active={s.menuTheme === t.value}
                    disabled={disabled}
                    onClick={() => !disabled && s.setMenuTheme(t.value)}
                  />
                );
              })}
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}

function SegmentedGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}): React.ReactElement {
  return (
    <div
      className="grid gap-1 rounded-xl p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`, backgroundColor: 'var(--surface-hover)' }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold transition"
          style={
            value === o.value
              ? { backgroundColor: 'var(--primary-color)', color: 'var(--primary-contrast)' }
              : { color: 'var(--text-muted)' }
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function RadioPill({
  label,
  active,
  disabled,
  onClick,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-xl px-3 py-2 text-sm font-semibold transition disabled:opacity-40"
      style={
        active
          ? { backgroundColor: 'var(--primary-subtle)', color: 'var(--primary-color)', border: '1px solid var(--primary-color)' }
          : { border: '1px solid var(--surface-border)', color: 'var(--text-muted)' }
      }
    >
      {label}
    </button>
  );
}
