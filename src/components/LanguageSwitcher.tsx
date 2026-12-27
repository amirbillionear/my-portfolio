import type { Locale } from '../data/i18n';

interface LanguageSwitcherProps {
  locale: Locale;
  visible: boolean;
  switching: boolean;
  onChange: (next: Locale) => void;
}

/**
 * Minimal luxury bilingual switcher (فا / EN) balanced opposite the top-right AMIR AI logo.
 */
export function LanguageSwitcher({ locale, visible, switching, onChange }: LanguageSwitcherProps) {
  return (
    <div
      className={`amir-lang-switcher${visible ? ' is-visible' : ''}${switching ? ' is-switching' : ''}`}
      role="group"
      aria-label="Language switcher / تغییر زبان"
      dir="ltr"
    >
      <span
        className={`amir-lang-thumb${locale === 'en' ? ' is-en' : ' is-fa'}`}
        aria-hidden="true"
      />
      <button
        type="button"
        className={`amir-lang-btn${locale === 'fa' ? ' is-active' : ''}`}
        onClick={() => onChange('fa')}
        aria-pressed={locale === 'fa'}
      >
        فا
      </button>
      <button
        type="button"
        className={`amir-lang-btn${locale === 'en' ? ' is-active' : ''}`}
        onClick={() => onChange('en')}
        aria-pressed={locale === 'en'}
      >
        EN
      </button>
    </div>
  );
}
