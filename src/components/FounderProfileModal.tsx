import { useEffect, useState } from 'react';
import type { Locale } from '../data/i18n';
import { prefersReducedMotion } from '../data/projects';

interface FounderProfileModalProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
}

const PHONE_HREF = 'tel:+989115139968';
const WHATSAPP_HREF = 'https://wa.me/989115139968';

const PROFILE_COPY = {
  fa: {
    dialogAria: 'معرفی امیرحسین شربتی',
    close: 'بستن',
    replay: 'پخش دوباره زیرنویس',
    eyebrow: 'بنیان‌گذار و کارگردان',
    name: 'امیرحسین شربتی',
    lead: '۲۶ ساله، متخصص هوش مصنوعی و ایجنت‌های منعطف',
    lines: [
      'از سال ۱۴۰۱ به حوزه وب‌سایت و برنامه‌نویسی ورود کرد',
      'و در سال ۱۴۰۴ در کنار این حوزه، وارد دنیای ساخت فیلم و تکنیک‌های فیلم‌برداری نیز شد',
      'علاقه‌مند به تجربه‌های کاری ناشناخته و جدید',
    ],
    phoneLabel: 'شماره تماس:',
    phoneDisplay: '۰۹۱۱ ۵۱۳ ۹۹۶۸',
    callCta: 'تماس تلفنی',
    whatsappCta: 'واتساپ',
    vcardCta: 'ذخیره در مخاطبین',
    photoAlt: 'امیرحسین شربتی — متخصص هوش مصنوعی و کارگردان فیلم',
  },
  en: {
    dialogAria: 'About Amirhossein Sharbati',
    close: 'Close',
    replay: 'Replay subtitles',
    eyebrow: 'Founder & Director',
    name: 'Amirhossein Sharbati',
    lead: '26 years old, AI & Adaptive Agents Specialist',
    lines: [
      'Entered web design and software development in 2022 (1401)',
      'And in 2025 (1404), stepped into filmmaking and cinematography techniques alongside it',
      'Passionate about unexplored and innovative creative ventures',
    ],
    phoneLabel: 'Phone:',
    phoneDisplay: '0911 513 9968',
    callCta: 'Call',
    whatsappCta: 'WhatsApp',
    vcardCta: 'Save Contact',
    photoAlt: 'Amirhossein Sharbati — AI Specialist and Filmmaker',
  },
} as const;

const SUBTITLE_STEPS = 6; // name, lead, line1, line2, line3, contact

function downloadVCard(): void {
  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'N:Sharbati;Amirhossein;;;',
    'FN:Amirhossein Sharbati (AMIR AI)',
    'ORG:AMIR AI Studio',
    'TITLE:AI & Adaptive Agents Specialist / Filmmaker',
    'TEL;TYPE=CELL,VOICE:+989115139968',
    'EMAIL;TYPE=INTERNET:hello@amir-ai.studio',
    'NOTE:امیرحسین شربتی — متخصص هوش مصنوعی، ایجنت‌های منعطف و فیلم‌سازی',
    'END:VCARD',
  ].join('\r\n');

  const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Amirhossein-Sharbati.vcf';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/**
 * Full-screen luxury founder profile modal revealed when clicking the AMIR AI logo.
 * Displays Amirhossein Sharbati's portrait with sequentially revealed cinematic subtitles,
 * direct phone dialer, WhatsApp chat link, and one-tap vCard contact save.
 */
export function FounderProfileModal({ open, locale, onClose }: FounderProfileModalProps) {
  const [step, setStep] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);
  const copy = PROFILE_COPY[locale];

  useEffect(() => {
    if (!open) {
      setStep(0);
      return;
    }

    if (prefersReducedMotion()) {
      setStep(SUBTITLE_STEPS);
      return;
    }

    setStep(0);
    const delays = [180, 740, 1460, 2280, 3160, 3920];
    const timers = delays.map((ms, idx) =>
      window.setTimeout(() => {
        setStep(idx + 1);
      }, ms),
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [open, replayNonce]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const progressPct = Math.round((step / SUBTITLE_STEPS) * 100);

  return (
    <div
      className={`amir-profile-modal${open ? ' is-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={copy.dialogAria}
      aria-hidden={!open}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="amir-profile-card">
        <div className="amir-profile-topbar">
          <div className="amir-profile-brand-tag">
            <span className="amir-pulse-dot" aria-hidden="true" />
            <span className="amir-logo-text is-dock">AMIR AI</span>
          </div>
          <div className="amir-profile-top-actions">
            {step >= SUBTITLE_STEPS && (
              <button
                type="button"
                className="amir-profile-icon-btn"
                onClick={() => setReplayNonce((n) => n + 1)}
                aria-label={copy.replay}
                title={copy.replay}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            )}
            <button
              type="button"
              className="kr-close-btn"
              onClick={onClose}
            >
              {copy.close}
            </button>
          </div>
        </div>

        <div className="amir-profile-body">
          {/* Portrait Column */}
          <div className="amir-profile-portrait-wrap">
            <div className="amir-profile-portrait-glow" aria-hidden="true" />
            <div className="amir-profile-portrait">
              <img
                src={`${import.meta.env.BASE_URL}amir-hossein.jpg`}
                alt={copy.photoAlt}
                loading="eager"
                decoding="async"
              />
            </div>
          </div>

          {/* Cinematic Subtitle Column */}
          <div className="amir-profile-story">
            <div className={`amir-sub-line amir-profile-eyebrow${step >= 1 ? ' is-shown' : ''}`}>
              {copy.eyebrow}
            </div>

            <h2 className={`amir-sub-line amir-profile-name${step >= 1 ? ' is-shown' : ''}`}>
              {copy.name}
            </h2>

            <p className={`amir-sub-line amir-profile-lead${step >= 2 ? ' is-shown' : ''}`}>
              {copy.lead}
            </p>

            <div className="amir-profile-lines">
              {copy.lines.map((line, i) => (
                <p
                  key={i}
                  className={`amir-sub-line amir-profile-text${step >= 3 + i ? ' is-shown' : ''}`}
                >
                  {line}
                </p>
              ))}
            </div>

            {/* Subtitle progress hairline */}
            <div className="amir-profile-progress" aria-hidden="true">
              <span style={{ transform: `scaleX(${progressPct / 100})` }} />
            </div>

            {/* Contact Line (final subtitle reveal) */}
            <div className={`amir-sub-line amir-profile-contact${step >= 6 ? ' is-shown' : ''}`}>
              <div className="amir-profile-phone-row">
                <span className="amir-profile-phone-label">{copy.phoneLabel}</span>
                <a
                  href={PHONE_HREF}
                  className="amir-profile-phone-num"
                  dir="ltr"
                >
                  {copy.phoneDisplay}
                </a>
              </div>

              <div className="amir-profile-actions">
                <a href={PHONE_HREF} className="amir-profile-action is-primary">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                  <span>{copy.callCta}</span>
                </a>

                <a
                  href={WHATSAPP_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="amir-profile-action is-whatsapp"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm5.8 14.21c-.24.68-1.42 1.3-1.95 1.38-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.93-4.37-.14-.19-1.18-1.57-1.18-2.99 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.75 1.24 1.61 2 1.1.98 2.04 1.29 2.33 1.43.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.68.79 1.97.94.29.14.48.21.55.34.07.12.07.7-.17 1.38Z" />
                  </svg>
                  <span>{copy.whatsappCta}</span>
                </a>

                <button
                  type="button"
                  className="amir-profile-action"
                  onClick={downloadVCard}
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <line x1="19" y1="8" x2="19" y2="14" />
                    <line x1="22" y1="11" x2="16" y2="11" />
                  </svg>
                  <span>{copy.vcardCta}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
