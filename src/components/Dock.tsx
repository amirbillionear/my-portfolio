import { forwardRef, useEffect, useState } from 'react';
import type { RouteId } from '../data/projects';
import { type Locale, UI_COPY } from '../data/i18n';

interface DockProps {
  activeRoute: RouteId;
  locale: Locale;
  onNavigate: (route: RouteId) => void;
  onBrandClick?: () => void;
}

const TAB_ORDER: ReadonlyArray<RouteId> = ['gallery', 'projects', 'about'];

export const Dock = forwardRef<HTMLElement, DockProps>(function Dock(
  { activeRoute, locale, onNavigate, onBrandClick },
  ref,
) {
  const [menuOpen, setMenuOpen] = useState(false);
  const copy = UI_COPY[locale];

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
        <p className="kr-menu-note kr-morph-target">{copy.dock.menuNote}</p>
        {copy.dock.menuRows.map((row) => (
          <button
            key={row.id}
            type="button"
            className="kr-menu-row kr-morph-target"
            role="menuitem"
            onClick={() => handleNav(row.id)}
            tabIndex={menuOpen ? 0 : -1}
          >
            <span>{row.label}</span>
            <span className="kr-menu-row-num">{row.num}</span>
          </button>
        ))}
      </div>

      <nav ref={ref} className="kr-dock" aria-label={copy.dock.navAria}>
        <button
          type="button"
          className="kr-dock-brand"
          onClick={() => {
            setMenuOpen(false);
            if (onBrandClick) onBrandClick();
            else handleNav('gallery');
          }}
          aria-label={copy.brandAria}
        >
          <span className="amir-logo-text is-dock">{copy.brand}</span>
        </button>

        <span className="kr-dock-divider" aria-hidden="true" />

        <div className="kr-dock-tabs">
          {TAB_ORDER.map((tabId) => {
            const tab = copy.dock.tabs[tabId];
            const active = activeRoute === tabId;
            return (
              <button
                key={tabId}
                type="button"
                className={`kr-dock-tab${active ? ' is-active' : ''}`}
                onClick={() => handleNav(tabId)}
                aria-current={active ? 'page' : undefined}
                aria-label={`${tab.label} ${tab.num}`}
              >
                <span className="kr-dock-tab-label kr-morph-target">{tab.label}</span>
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
          aria-label={copy.dock.menuAria}
        >
          <span className="kr-dock-dot" aria-hidden="true" />
        </button>
      </nav>
    </>
  );
});
