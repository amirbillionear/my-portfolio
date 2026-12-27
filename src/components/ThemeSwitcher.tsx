import type { ThemeMode } from '../data/theme';

interface ThemeSwitcherProps {
  theme: ThemeMode;
  visible: boolean;
  switching: boolean;
  onChange: (next: ThemeMode) => void;
}

/**
 * Icon-only luxury theme switcher (Star for dark galaxy, Sun for white blue-photon light mode).
 * Positioned beside the FA / EN language switcher with zero visible text.
 */
export function ThemeSwitcher({ theme, visible, switching, onChange }: ThemeSwitcherProps) {
  return (
    <div
      className={`amir-theme-switcher${visible ? ' is-visible' : ''}${switching ? ' is-switching' : ''}`}
      role="group"
      aria-label="Theme switcher / تغییر تم"
      dir="ltr"
    >
      <span
        className={`amir-theme-thumb${theme === 'light' ? ' is-light' : ' is-dark'}`}
        aria-hidden="true"
      />
      <button
        type="button"
        className={`amir-theme-btn${theme === 'dark' ? ' is-active' : ''}`}
        onClick={() => onChange('dark')}
        aria-pressed={theme === 'dark'}
        aria-label="Dark galaxy mode"
        title="Dark"
      >
        <svg
          className="amir-theme-icon amir-icon-star"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 2.4c.55 4.4 2.45 6.3 6.85 6.85-4.4.55-6.3 2.45-6.85 6.85-.55-4.4-2.45-6.3-6.85-6.85C9.55 8.7 11.45 6.8 12 2.4Z"
            fill="currentColor"
          />
          <circle cx="18.2" cy="17.8" r="1.45" fill="currentColor" />
          <circle cx="6.2" cy="17.1" r="0.95" fill="currentColor" opacity="0.7" />
        </svg>
      </button>
      <button
        type="button"
        className={`amir-theme-btn${theme === 'light' ? ' is-active' : ''}`}
        onClick={() => onChange('light')}
        aria-pressed={theme === 'light'}
        aria-label="Light photon mode"
        title="Light"
      >
        <svg
          className="amir-theme-icon amir-icon-sun"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4.1" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
            <line x1="12" y1="2.6" x2="12" y2="5.1" />
            <line x1="12" y1="18.9" x2="12" y2="21.4" />
            <line x1="2.6" y1="12" x2="5.1" y2="12" />
            <line x1="18.9" y1="12" x2="21.4" y2="12" />
            <line x1="5.35" y1="5.35" x2="7.12" y2="7.12" />
            <line x1="16.88" y1="16.88" x2="18.65" y2="18.65" />
            <line x1="18.65" y1="5.35" x2="16.88" y2="7.12" />
            <line x1="7.12" y1="16.88" x2="5.35" y2="18.65" />
          </g>
        </svg>
      </button>
    </div>
  );
}
