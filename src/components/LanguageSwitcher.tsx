import type { Locale } from '../data/i18n';

interface LanguageSwitcherProps {
  locale: Locale;
  visible: boolean;
  switching: boolean;
  onChange: (next: Locale) => void;
}

export function LanguageSwitcher({locale,visible,switching,onChange}: LanguageSwitcherProps) {
  const next=locale==='fa'?'en':'fa';
  return <button id="language" type="button" className="studio-language" lang={next}
    aria-label={next==='fa'?'فارسی':'English'} disabled={switching || !visible}
    onClick={()=>onChange(next)}>{next==='fa'?'فارسی':'EN'}</button>;
}
