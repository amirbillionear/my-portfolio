import { forwardRef, useEffect, useState } from 'react';
import type { RouteId } from '../data/projects';

interface DockProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
}

const TABS: ReadonlyArray<{ id: RouteId; label: string; num: string }> = [
  { id: 'gallery', label: 'گالری', num: '۱' },
  { id: 'projects', label: 'پروژه‌ها', num: '۲' },
  { id: 'about', label: 'درباره', num: '۳' },
];

const MENU_ROWS: ReadonlyArray<{ id: RouteId; label: string; num: string }> = [
  { id: 'about', label: 'استودیو', num: '۰۳' },
  { id: 'projects', label: 'فهرست', num: '۰۲' },
  { id: 'gallery', label: 'کره', num: '۰۱' },
];

export const Dock = forwardRef<HTMLElement, DockProps>(function Dock(
  { activeRoute, onNavigate },
  ref,
) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('.kr-dock') || target.closest('.kr-menu-panel'))) {
        return;
      }
      setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleNav = (route: RouteId) => {
    setMenuOpen(false);
    onNavigate(route);
  };

  return (
    <>
      <div
        className={`kr-menu-panel${menuOpen ? ' is-open' : ''}`}
        role="menu"
        aria-hidden={!menuOpen}
      >
        <p className="kr-menu-note">برای پروژه‌های منتخب از دی‌ماه در دسترس هستم.</p>
        {MENU_ROWS.map((row) => (
          <button
            key={row.id}
            type="button"
            className="kr-menu-row"
            role="menuitem"
            onClick={() => handleNav(row.id)}
            tabIndex={menuOpen ? 0 : -1}
          >
            <span>{row.label}</span>
            <span className="kr-menu-row-num">{row.num}</span>
          </button>
        ))}
      </div>

      <nav ref={ref} className="kr-dock" aria-label="منوی اصلی">
        <button
          type="button"
          className="kr-dock-brand"
          onClick={() => handleNav('gallery')}
          aria-label="گالری کای‌رن"
        >
          کای‌رن
        </button>

        <span className="kr-dock-divider" aria-hidden="true" />

        <div className="kr-dock-tabs">
          {TABS.map((tab) => {
            const active = activeRoute === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`kr-dock-tab${active ? ' is-active' : ''}`}
                onClick={() => handleNav(tab.id)}
                aria-current={active ? 'page' : undefined}
                aria-label={`${tab.label} ${tab.num}`}
              >
                <span className="kr-dock-tab-label">{tab.label}</span>
                <span className="kr-dock-tab-num">{tab.num}</span>
              </button>
            );
          })}
        </div>

        <span className="kr-dock-divider" aria-hidden="true" />

        <button
          type="button"
          className={`kr-dock-menu-btn${menuOpen ? ' is-open' : ''}`}
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label="باز و بسته کردن منو"
        >
          <span className="kr-dock-dot" aria-hidden="true" />
        </button>
      </nav>
    </>
  );
});
