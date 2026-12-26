import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Dock } from './components/Dock';
import { GalleryBlenderPiP, SyncedLightboxPlayer } from './components/SyncedPiPPlayer';
import {
  type ProjectItem,
  type RouteId,
  prefersReducedMotion,
  toFaDigits,
} from './data/projects';
import { GalleryView } from './views/GalleryView';
import { ProjectsView } from './views/ProjectsView';
import { AboutView } from './views/AboutView';

function parseHashRoute(): RouteId {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'projects') return 'projects';
  if (raw === 'about') return 'about';
  return 'gallery';
}

export default function App() {
  const [activeRoute, setActiveRoute] = useState<RouteId>(() => parseHashRoute());
  const activeRouteRef = useRef<RouteId>(activeRoute);

  // View section & canvas container refs
  const gallerySectionRef = useRef<HTMLElement>(null);
  const projectsSectionRef = useRef<HTMLElement>(null);
  const aboutSectionRef = useRef<HTMLElement>(null);

  const galleryCanvasRef = useRef<HTMLDivElement>(null);
  const projectsCanvasRef = useRef<HTMLDivElement>(null);
  const aboutCanvasRef = useRef<HTMLDivElement>(null);

  // Shared dock ref
  const dockRef = useRef<HTMLElement>(null);
  const dockRevealedRef = useRef(false);

  // Gallery UI refs
  const sideLeftSpanRef = useRef<HTMLSpanElement>(null);
  const sideRightSpanRef = useRef<HTMLSpanElement>(null);
  const counterRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const captionInnerRef = useRef<HTMLDivElement>(null);
  const overviewRef = useRef<HTMLDivElement>(null);
  const cursorLabelRef = useRef<HTMLDivElement>(null);

  // Projects UI refs
  const viewBubbleRef = useRef<HTMLDivElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const lightboxInnerRef = useRef<HTMLDivElement>(null);

  // About UI refs
  const scrollHintRef = useRef<HTMLDivElement>(null);
  const scrollArrowRef = useRef<HTMLSpanElement>(null);

  // QuickTo trackers
  const cursorXTo = useRef<gsap.QuickToFunc | null>(null);
  const cursorYTo = useRef<gsap.QuickToFunc | null>(null);
  const bubbleXTo = useRef<gsap.QuickToFunc | null>(null);
  const bubbleYTo = useRef<gsap.QuickToFunc | null>(null);
  const cursorVisibleRef = useRef(false);
  const bubbleVisibleRef = useRef(false);
  const scrollArrowTweenRef = useRef<gsap.core.Tween | null>(null);

  // View instances
  const galleryInst = useRef<GalleryView | null>(null);
  const projectsInst = useRef<ProjectsView | null>(null);
  const aboutInst = useRef<AboutView | null>(null);

  // React UI state (kept minimal so WebGL views never re-mount)
  const [captionItem, setCaptionItem] = useState<ProjectItem | null>(null);
  const captionItemRef = useRef<ProjectItem | null>(null);
  const [counterText, setCounterText] = useState('۰۰۱');
  const [overviewItem, setOverviewItem] = useState<ProjectItem | null>(null);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [zoomedGalleryInfo, setZoomedGalleryInfo] = useState<{
    item: ProjectItem;
    video: HTMLVideoElement;
  } | null>(null);
  const [cursorLabelText, setCursorLabelText] = useState('بررسی');
  const [lightboxItem, setLightboxItem] = useState<ProjectItem | null>(null);
  const [lightboxClosing, setLightboxClosing] = useState(false);
  const [routeSwitching, setRouteSwitching] = useState(false);

  const revealDock = useCallback(() => {
    if (dockRevealedRef.current || !dockRef.current) return;
    dockRevealedRef.current = true;
    const dock = dockRef.current;
    if (prefersReducedMotion()) {
      gsap.set(dock, { opacity: 1, y: 0, pointerEvents: 'auto' });
      return;
    }
    gsap.fromTo(
      dock,
      { y: 16, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.9,
        ease: 'expo.out',
        onStart: () => {
          dock.style.pointerEvents = 'auto';
        },
      },
    );
  }, []);

  const getSectionEl = (route: RouteId): HTMLElement | null => {
    if (route === 'gallery') return gallerySectionRef.current;
    if (route === 'projects') return projectsSectionRef.current;
    return aboutSectionRef.current;
  };

  const handleHoverCaption = useCallback((item: ProjectItem | null) => {
    const inner = captionInnerRef.current;
    if (!inner) {
      captionItemRef.current = item;
      setCaptionItem(item);
      return;
    }
    if (item === captionItemRef.current) return;

    gsap.killTweensOf(inner);
    if (captionItemRef.current) {
      gsap.to(inner, {
        yPercent: -110,
        opacity: 0,
        duration: 0.25,
        ease: 'power2.in',
        onComplete: () => {
          captionItemRef.current = item;
          setCaptionItem(item);
          if (item) {
            gsap.fromTo(
              inner,
              { yPercent: 110, opacity: 0 },
              { yPercent: 0, opacity: 1, duration: 0.6, ease: 'expo.out' },
            );
          }
        },
      });
    } else {
      captionItemRef.current = item;
      setCaptionItem(item);
      if (item) {
        gsap.fromTo(
          inner,
          { yPercent: 110, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.6, ease: 'expo.out' },
        );
      }
    }
  }, []);

  const handleOverviewChange = useCallback((item: ProjectItem | null, open: boolean) => {
    setOverviewItem(item);
    setOverviewOpen(open);
    const panel = overviewRef.current;
    if (!panel) return;
    gsap.killTweensOf(panel);
    if (open && item) {
      gsap.fromTo(
        panel,
        { y: 16, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.7, delay: 0.12, ease: 'expo.out' },
      );
    } else {
      gsap.to(panel, { y: 10, opacity: 0, duration: 0.35, ease: 'power2.in' });
    }
  }, []);

  const handleCursorLabel = useCallback((text: string | null, x: number, y: number) => {
    const el = cursorLabelRef.current;
    if (!el) return;
    if (!cursorXTo.current) {
      cursorXTo.current = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
      cursorYTo.current = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });
    }
    if (text) {
      setCursorLabelText(text);
      cursorXTo.current(x + 14);
      cursorYTo.current?.(y + 14);
      if (!cursorVisibleRef.current) {
        cursorVisibleRef.current = true;
        gsap.killTweensOf(el, 'opacity,scale');
        gsap.to(el, { opacity: 1, scale: 1, duration: 0.6, ease: 'power4.out' });
      }
    } else if (cursorVisibleRef.current) {
      cursorVisibleRef.current = false;
      gsap.killTweensOf(el, 'opacity,scale');
      gsap.to(el, { opacity: 0, scale: 0.6, duration: 0.35, ease: 'power3.out' });
    }
  }, []);

  const handleViewBubble = useCallback((visible: boolean, x: number, y: number) => {
    const el = viewBubbleRef.current;
    if (!el) return;
    if (!bubbleXTo.current) {
      bubbleXTo.current = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
      bubbleYTo.current = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });
    }
    if (visible) {
      bubbleXTo.current(x);
      bubbleYTo.current?.(y);
      if (!bubbleVisibleRef.current) {
        bubbleVisibleRef.current = true;
        gsap.killTweensOf(el, 'opacity,scale');
        gsap.to(el, { opacity: 1, scale: 1, duration: 0.75, ease: 'power4.out' });
      }
    } else if (bubbleVisibleRef.current) {
      bubbleVisibleRef.current = false;
      gsap.killTweensOf(el, 'opacity,scale');
      gsap.to(el, { opacity: 0, scale: 0.6, duration: 0.6, ease: 'power4.out' });
    }
  }, []);

  const closeLightbox = useCallback(() => {
    const lb = lightboxRef.current;
    const inner = lightboxInnerRef.current;
    setLightboxClosing(true);
    if (!lb) {
      setLightboxItem(null);
      setLightboxClosing(false);
      return;
    }
    gsap.killTweensOf(lb);
    if (inner) gsap.killTweensOf(inner);
    gsap.to(lb, {
      opacity: 0,
      duration: 0.28,
      ease: 'power2.in',
      onComplete: () => {
        setLightboxItem(null);
        setLightboxClosing(false);
      },
    });
  }, []);

  const openLightbox = useCallback((item: ProjectItem) => {
    handleViewBubble(false, 0, 0);
    setLightboxClosing(false);
    setLightboxItem(item);
  }, [handleViewBubble]);

  // Animate lightbox in when item opens
  useEffect(() => {
    if (!lightboxItem) return;
    const lb = lightboxRef.current;
    const inner = lightboxInnerRef.current;
    if (lb) {
      gsap.killTweensOf(lb);
      gsap.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'power2.out' });
    }
    if (inner) {
      gsap.killTweensOf(inner);
      gsap.fromTo(
        inner,
        { scale: 0.94, y: 20, opacity: 0 },
        { scale: 1, y: 0, opacity: 1, duration: 0.9, ease: 'expo.out' },
      );
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxItem, closeLightbox]);

  const handleZoomedVideoChange = useCallback(
    (item: ProjectItem | null, mainVideo: HTMLVideoElement | null) => {
      if (item && mainVideo) {
        setZoomedGalleryInfo({ item, video: mainVideo });
      } else {
        setZoomedGalleryInfo(null);
      }
    },
    [],
  );

  const ensureViewBuilt = useCallback(
    (route: RouteId) => {
      if (route === 'gallery' && !galleryInst.current && galleryCanvasRef.current) {
        galleryInst.current = new GalleryView(galleryCanvasRef.current, {
          onRevealDock: revealDock,
          onHoverChange: handleHoverCaption,
          onOverviewChange: handleOverviewChange,
          onZoomedVideoChange: handleZoomedVideoChange,
          onCursorLabel: handleCursorLabel,
          onSideLabelsState: (state) => {
            const left = sideLeftSpanRef.current;
            const right = sideRightSpanRef.current;
            const els = [left, right].filter(Boolean) as HTMLSpanElement[];
            if (!els.length) return;
            gsap.killTweensOf(els);
            if (prefersReducedMotion()) {
              gsap.set(els, { yPercent: state === 'in' ? 0 : -100 });
              return;
            }
            if (state === 'in') {
              gsap.fromTo(
                els,
                { yPercent: 100 },
                { yPercent: 0, duration: 0.9, ease: 'expo.out', stagger: 0.07, delay: 0.5 },
              );
            } else if (state === 'out') {
              gsap.to(els, {
                yPercent: -100,
                duration: 0.7,
                ease: 'power2.inOut',
                stagger: 0.05,
              });
            }
          },
          onCounterUpdate: (value, visible, exit) => {
            setCounterText(toFaDigits(String(Math.max(1, Math.min(100, value))).padStart(3, '0')));
            const el = counterRef.current;
            if (!el) return;
            if (!visible) {
              gsap.set(el, { opacity: 0, yPercent: 110 });
              return;
            }
            if (exit) {
              gsap.to(el, {
                yPercent: -110,
                opacity: 0,
                duration: 0.55,
                ease: 'power3.in',
              });
            } else if (gsap.getProperty(el, 'opacity') === 0) {
              gsap.fromTo(
                el,
                { yPercent: 110, opacity: 0 },
                { yPercent: 0, opacity: 1, duration: 0.75, delay: 0.5, ease: 'power4.out' },
              );
            }
          },
          onHintVisible: (visible) => {
            const el = hintRef.current;
            if (!el) return;
            gsap.killTweensOf(el);
            gsap.to(el, {
              opacity: visible ? 1 : 0,
              duration: visible ? 0.8 : 0.35,
              ease: 'power2.out',
            });
          },
        });
      } else if (route === 'projects' && !projectsInst.current && projectsCanvasRef.current) {
        projectsInst.current = new ProjectsView(projectsCanvasRef.current, {
          onSelectProject: openLightbox,
          onViewBubble: handleViewBubble,
        });
      } else if (route === 'about' && !aboutInst.current && aboutCanvasRef.current) {
        aboutInst.current = new AboutView(aboutCanvasRef.current, {
          onNavigateProjects: () => navigate('projects'),
          onScrollHintState: (state) => {
            const el = scrollHintRef.current;
            const arrow = scrollArrowRef.current;
            if (!el) return;
            gsap.killTweensOf(el);
            if (state === 'show') {
              gsap.fromTo(
                el,
                { opacity: 0, x: 8 },
                { opacity: 1, x: 0, duration: 0.9, ease: 'expo.out' },
              );
              if (arrow && !prefersReducedMotion()) {
                scrollArrowTweenRef.current?.kill();
                scrollArrowTweenRef.current = gsap.to(arrow, {
                  x: -5,
                  duration: 0.8,
                  ease: 'sine.inOut',
                  yoyo: true,
                  repeat: -1,
                });
              }
            } else if (state === 'fade') {
              gsap.to(el, {
                opacity: 0,
                duration: 0.5,
                ease: 'power2.out',
                onComplete: () => {
                  scrollArrowTweenRef.current?.kill();
                },
              });
            }
          },
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleCursorLabel, handleHoverCaption, handleOverviewChange, handleViewBubble, handleZoomedVideoChange, openLightbox, revealDock],
  );

  const stopView = useCallback((route: RouteId) => {
    if (route === 'gallery') galleryInst.current?.stop();
    if (route === 'projects') projectsInst.current?.stop();
    if (route === 'about') aboutInst.current?.stop();
  }, []);

  const startView = useCallback((route: RouteId) => {
    if (route === 'gallery') galleryInst.current?.start();
    if (route === 'projects') projectsInst.current?.start();
    if (route === 'about') aboutInst.current?.start();
  }, []);

  const navigate = useCallback(
    (next: RouteId, pushHash = true) => {
      if (next === activeRouteRef.current || routeSwitching) return;
      const prev = activeRouteRef.current;

      if (pushHash) {
        const nextHash = `#${next}`;
        if (window.location.hash !== nextHash) {
          window.history.pushState(null, '', nextHash);
        }
      }

      if (lightboxItem) {
        closeLightbox();
      }
      setZoomedGalleryInfo(null);
      handleCursorLabel(null, 0, 0);
      handleViewBubble(false, 0, 0);

      setRouteSwitching(true);
      activeRouteRef.current = next;
      setActiveRoute(next);

      const prevEl = getSectionEl(prev);
      const nextEl = getSectionEl(next);

      const showNext = () => {
        if (prevEl) {
          prevEl.style.visibility = 'hidden';
          prevEl.style.pointerEvents = 'none';
        }
        stopView(prev);
        ensureViewBuilt(next);
        startView(next);
        revealDock();

        if (nextEl) {
          nextEl.style.visibility = 'visible';
          nextEl.style.pointerEvents = 'auto';
          gsap.fromTo(
            nextEl,
            { opacity: 0 },
            {
              opacity: 1,
              duration: prefersReducedMotion() ? 0 : 0.5,
              ease: 'power2.out',
              onComplete: () => setRouteSwitching(false),
            },
          );
        } else {
          setRouteSwitching(false);
        }
      };

      if (prevEl && !prefersReducedMotion()) {
        gsap.to(prevEl, {
          opacity: 0,
          duration: 0.35,
          ease: 'power2.in',
          onComplete: showNext,
        });
      } else {
        showNext();
      }
    },
    [
      closeLightbox,
      ensureViewBuilt,
      handleCursorLabel,
      handleViewBubble,
      lightboxItem,
      revealDock,
      routeSwitching,
      startView,
      stopView,
    ],
  );

  // Initial mount
  useEffect(() => {
    const initial = parseHashRoute();
    activeRouteRef.current = initial;
    setActiveRoute(initial);

    if (!window.location.hash) {
      window.history.replaceState(null, '', '#gallery');
    }

    const section = getSectionEl(initial);
    if (section) {
      section.style.visibility = 'visible';
      section.style.opacity = '1';
      section.style.pointerEvents = 'auto';
    }

    ensureViewBuilt(initial);
    startView(initial);

    if (initial !== 'gallery') {
      revealDock();
    }

    const onHashChange = () => {
      const target = parseHashRoute();
      if (target !== activeRouteRef.current) {
        navigate(target, false);
      }
    };
    window.addEventListener('hashchange', onHashChange);

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopView(activeRouteRef.current);
      } else {
        startView(activeRouteRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('hashchange', onHashChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      scrollArrowTweenRef.current?.kill();
      galleryInst.current?.dispose();
      projectsInst.current?.dispose();
      aboutInst.current?.dispose();
      galleryInst.current = null;
      projectsInst.current = null;
      aboutInst.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {/* View 1 — Gallery Sphere */}
      <section
        ref={gallerySectionRef}
        className="view-section"
        aria-label="کره گالری"
        aria-hidden={activeRoute !== 'gallery'}
      >
        <div ref={galleryCanvasRef} className="view-canvas-host" />

        <div className="kr-gallery-side kr-gallery-side--left" aria-hidden="true">
          <span ref={sideLeftSpanRef}>کای رن</span>
        </div>
        <div className="kr-gallery-side kr-gallery-side--right" aria-hidden="true">
          <span ref={sideRightSpanRef}>طراح موشن و برند</span>
        </div>

        <div className="kr-gallery-counter-wrap" aria-hidden="true">
          <div ref={counterRef} className="kr-gallery-counter" style={{ opacity: 0 }}>
            {counterText}
          </div>
        </div>

        <div className="kr-gallery-caption" aria-live="polite">
          <div ref={captionInnerRef} className="kr-gallery-caption-inner" style={{ opacity: 0 }}>
            {captionItem && (
              <>
                <span className="kr-gallery-caption-title">{captionItem.title}</span>
                <span className="kr-gallery-caption-cat">{captionItem.category}</span>
              </>
            )}
          </div>
        </div>

        <div ref={hintRef} className="kr-gallery-hint" aria-hidden="true">
          برای کاوش بکشید
        </div>

        <div
          ref={overviewRef}
          className={`kr-overview${overviewOpen ? ' is-open' : ''}`}
          role="dialog"
          aria-modal="false"
          aria-label={overviewItem ? `معرفی ${overviewItem.title}` : 'معرفی پروژه'}
          aria-hidden={!overviewOpen}
        >
          {overviewItem && (
            <>
              <div className="kr-overview-head">
                <div className="kr-overview-meta">
                  <h2 className="kr-overview-title">{overviewItem.title}</h2>
                  <span className="kr-overview-cat">
                    {overviewItem.category}، {overviewItem.year}
                  </span>
                </div>
                <button
                  type="button"
                  className="kr-close-btn"
                  onClick={() => galleryInst.current?.collapseZoom()}
                >
                  بستن
                </button>
              </div>
              <p className="kr-overview-desc">{overviewItem.description}</p>
              <div className="kr-overview-tags">
                <span className="kr-overview-tag">ویدیو پیش‌نمایش</span>
                <span className="kr-overview-tag">رندر سه‌بعدی</span>
                {overviewItem.blenderUrl && (
                  <span className="kr-overview-tag">مقایسه هم‌زمان بلندر</span>
                )}
              </div>
            </>
          )}
        </div>

        {activeRoute === 'gallery' && zoomedGalleryInfo && zoomedGalleryInfo.item.blenderUrl && (
          <GalleryBlenderPiP
            key={zoomedGalleryInfo.item.id}
            item={zoomedGalleryInfo.item}
            mainVideo={zoomedGalleryInfo.video}
          />
        )}
      </section>

      {/* View 2 — Projects Index */}
      <section
        ref={projectsSectionRef}
        className="view-section"
        aria-label="فهرست پروژه‌ها"
        aria-hidden={activeRoute !== 'projects'}
      >
        <div ref={projectsCanvasRef} className="view-canvas-host" />
      </section>

      {/* View 3 — About Studio */}
      <section
        ref={aboutSectionRef}
        className="view-section"
        aria-label="درباره کای رن"
        aria-hidden={activeRoute !== 'about'}
      >
        <div ref={aboutCanvasRef} className="view-canvas-host" />
        <div ref={scrollHintRef} className="kr-scroll-hint" aria-hidden="true">
          <span>اسکرول</span>
          <span ref={scrollArrowRef} className="kr-scroll-hint-arrow">
            ←
          </span>
        </div>
      </section>

      {/* Shared Cursor Followers */}
      <div ref={cursorLabelRef} className="kr-cursor-label" aria-hidden="true">
        {cursorLabelText}
      </div>
      <div ref={viewBubbleRef} className="kr-view-bubble" aria-hidden="true">
        نمایش
      </div>

      {/* Projects Lightbox Modal */}
      <div
        ref={lightboxRef}
        className={`kr-lightbox${lightboxItem ? ' is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={lightboxItem ? lightboxItem.title : 'پیش‌نمایش پروژه'}
        aria-hidden={!lightboxItem}
        onClick={(e) => {
          if (e.target === lightboxRef.current) {
            closeLightbox();
          }
        }}
      >
        <div ref={lightboxInnerRef} className="kr-lightbox-inner">
          <div className="kr-lightbox-video-wrap">
            {lightboxItem && (
              <SyncedLightboxPlayer key={lightboxItem.id} item={lightboxItem} closing={lightboxClosing} />
            )}
          </div>
          {lightboxItem && (
            <div className="kr-lightbox-meta">
              <div className="kr-lightbox-copy">
                <div className="kr-lightbox-title-row">
                  <h2 className="kr-lightbox-title">{lightboxItem.title}</h2>
                  <span className="kr-lightbox-cat">
                    {lightboxItem.category}، {lightboxItem.year}
                  </span>
                </div>
                <p className="kr-lightbox-desc">{lightboxItem.description}</p>
              </div>
              <button type="button" className="kr-close-btn" onClick={closeLightbox}>
                بستن
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Floating Dock Navbar */}
      <Dock ref={dockRef} activeRoute={activeRoute} onNavigate={(r) => navigate(r)} />
    </>
  );
}
