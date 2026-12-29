import type { ThemeMode } from '../data/theme';

interface ThemeSwitcherProps {
  theme: ThemeMode;
  visible: boolean;
  switching: boolean;
  onChange: (next: ThemeMode) => void;
}

export function ThemeSwitcher({theme,visible,switching,onChange}: ThemeSwitcherProps) {
  return <>{(['light','dark'] as const).map(mode=>(
    <button type="button" key={mode} data-mode={mode} disabled={!visible || switching}
      aria-label={mode==='light'?'تم روشن / Light mode':'تم تاریک / Dark mode'}
      aria-pressed={theme===mode} onClick={()=>onChange(mode)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {mode==='light'?<><circle cx="12" cy="12" r="4"/>
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
          :<path d="M20.7 14.2A9 9 0 0 1 9.8 3.3a9 9 0 1 0 10.9 10.9Z"/>}
      </svg>
    </button>
  ))}</>;
}
