import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import gsap from 'gsap';
import { Dock } from './components/Dock';
import { BrandMark } from './components/BrandMark';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import {
  type LiquidTransitionJob,
  LiquidThemeTransition,
} from './components/LiquidThemeTransition';
import { FounderProfileModal } from './components/FounderProfileModal';
import { GalleryBlenderPiP, SyncedLightboxPlayer } from './components/SyncedPiPPlayer';
import {
  type ProjectItem,
  type RouteId,
  prefersReducedMotion,
} from './data/projects';
import {
  type Locale,
  UI_COPY,
  applyDocumentLocale,
  formatDigits,
  getInitialLocale,
  getLocalizedProject,
  saveLocale,
} from './data/i18n';
import {
  type ThemeMode,
  applyDocumentTheme,
  getInitialTheme,
  saveTheme,
} from './data/theme';
import { GalleryView } from './views/GalleryView';
import { ProjectsView } from './views/ProjectsView';
import { AboutView } from './views/AboutView';

function parseHashRoute(): RouteId {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'projects') return 'projects';
  if (raw === 'about') return 'about';
  return 'gallery';
}

  function glitchRows(outgoing: boolean) {
    const rows=document.querySelectorAll<HTMLElement>(
      '.kr-morph-target,.kr-dock-tab-num,.kr-fb-headline,.kr-fb-card-title,.kr-fb-card-cat,.kr-fb-chip,.kr-fb-footer,.kr-fb-about-hero,.kr-fb-stops,.view-section:not([aria-hidden=true]):not(:first-of-type) .view-canvas-host canvas'
    );
    for(const el of rows){
      const rect=el.getBoundingClientRect();
      if(el.closest('[aria-hidden=true].view-section') || !rect.width || rect.bottom<0 || rect.top>innerHeight) continue;
      const delay=Math.round((outgoing?125:220)*Math.max(0,rect.top)/innerHeight);
      const cuts=['0 100','5 21 38 60 77 94','0 35 48 69 83 100','18 44 55 74 79 92','0 22 30 88 93 100','0 100'];
      const frames=cuts.map((cut,i)=>{
        const [a,b,c,d,e,f]=cut.split(' ');
        return {
          clipPath:c?'polygon(0 '+a+'%,100% '+a+'%,100% '+b+'%,0 '+b+'%,0 '+c+'%,100% '+c+'%,100% '+d+'%,0 '+d+'%,0 '+e+'%,100% '+e+'%,100% '+f+'%,0 '+f+'%)':'inset(0)',
          translate:[0,8,-5,4,-2,0][i]+'px 0',
          opacity:i===0?0:Number(getComputedStyle(el).opacity),
          textShadow:i>0&&i<5?'2px 0 #bd784a,-2px 0 #478888':'none'
        };
      });
      const effect=el.animate(frames,{
        duration:outgoing?160:350,delay,easing:'steps(10,end)',
        direction:outgoing?'reverse':'normal',fill:outgoing?'forwards':'backwards'
      });
      if(outgoing) outgoingEffects.push(effect);
    }
  }
  const outgoingEffects: Animation[]=[];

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
  const [locale, setLocale] = useState<Locale>(() => getInitialLocale());
  const localeRef = useRef<Locale>(locale);
  localeRef.current = locale;
  const [isLangSwitching, setIsLangSwitching] = useState(false);
  const langTimerRef = useRef<number | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;
  const [liquidJob, setLiquidJob] = useState<LiquidTransitionJob | null>(null);
  const liquidJobSeqRef = useRef(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(false);

  const [captionItem, setCaptionItem] = useState<ProjectItem | null>(null);
  const captionItemRef = useRef<ProjectItem | null>(null);
  const [counterRaw, setCounterRaw] = useState(1);
  const [overviewItem, setOverviewItem] = useState<ProjectItem | null>(null);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [zoomedGalleryInfo, setZoomedGalleryInfo] = useState<{
    item: ProjectItem;
    video: HTMLVideoElement;
  } | null>(null);
  const [cursorLabelText, setCursorLabelText] = useState<string>(() => UI_COPY[getInitialLocale()].gallery.inspect);
  const [lightboxItem, setLightboxItem] = useState<ProjectItem | null>(null);
  const [lightboxClosing, setLightboxClosing] = useState(false);
  const [routeSwitching, setRouteSwitching] = useState(false);

  const copy = UI_COPY[locale];

  const revealDock = useCallback(() => {
    if (dockRevealedRef.current || !dockRef.current) return;
    dockRevealedRef.current = true;
    setChromeVisible(true);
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

  const handleLanguageChange = useCallback((next: Locale) => {
    if (next === localeRef.current || isLangSwitching) return;
    if (langTimerRef.current !== null) {
      window.clearTimeout(langTimerRef.current);
      langTimerRef.current = null;
    }

    const applySwitch = () => {
      localeRef.current = next;
      setLocale(next);
      saveLocale(next);
      applyDocumentLocale(next);
      setCursorLabelText(UI_COPY[next].gallery.inspect);
      galleryInst.current?.setLocale(next);
      projectsInst.current?.setLocale(next);
      aboutInst.current?.setLocale(next);
    };

    if (prefersReducedMotion()) {
      applySwitch();
      return;
    }

    setIsLangSwitching(true);
    glitchRows(true);

    langTimerRef.current = window.setTimeout(() => {
      outgoingEffects.splice(0).forEach(effect=>effect.cancel());
      flushSync(applySwitch);
      glitchRows(false);
      langTimerRef.current = window.setTimeout(() => {
        outgoingEffects.splice(0).forEach(effect=>effect.cancel());
        setIsLangSwitching(false);
        langTimerRef.current = null;
      }, 590);
    }, 285);
  }, [isLangSwitching]);

  const commitTheme = useCallback((next: ThemeMode) => {
    themeRef.current = next;
    setTheme(next);
    saveTheme(next);
    applyDocumentTheme(next);
    galleryInst.current?.setTheme(next);
    projectsInst.current?.setTheme(next);
    aboutInst.current?.setTheme(next);
  }, []);

  const handleThemeChange = useCallback(
    (next: ThemeMode) => {
      if (next === themeRef.current || liquidJob) return;
      if (prefersReducedMotion()) {
        commitTheme(next);
        return;
      }
      liquidJobSeqRef.current += 1;
      setLiquidJob({ id: liquidJobSeqRef.current, target: next });
    },
    [commitTheme, liquidJob],
  );

  const finishLiquidTransition = useCallback(() => {
    setLiquidJob(null);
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
            setCounterRaw(Math.max(1, Math.min(100, value)));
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
        }, localeRef.current, themeRef.current);
      } else if (route === 'projects' && !projectsInst.current && projectsCanvasRef.current) {
        projectsInst.current = new ProjectsView(projectsCanvasRef.current, {
          onSelectProject: openLightbox,
          onViewBubble: handleViewBubble,
        }, localeRef.current, themeRef.current);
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
                  x: localeRef.current === 'fa' ? -5 : 5,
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
        }, localeRef.current, themeRef.current);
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
    applyDocumentLocale(localeRef.current);
    applyDocumentTheme(themeRef.current);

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
      if (langTimerRef.current !== null) window.clearTimeout(langTimerRef.current);
      outgoingEffects.splice(0).forEach(effect=>effect.cancel());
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

  const captionLoc = captionItem ? getLocalizedProject(captionItem, locale) : null;
  const overviewLoc = overviewItem ? getLocalizedProject(overviewItem, locale) : null;
  const lightboxLoc = lightboxItem ? getLocalizedProject(lightboxItem, locale) : null;
  const listSep = locale === 'fa' ? '، ' : ', ';
  const counterText = formatDigits(String(counterRaw).padStart(3, '0'), locale);

  return (
    <>
      {/* Living Galaxy Starfield (Dark) / Silk White Blue Photons (Light) */}
      <AmbientBackdrop theme={theme} />

      {/* Viscous Liquid Pour Theme Transition Overlay */}
      <LiquidThemeTransition
        job={liquidJob}
        onCommitTheme={commitTheme}
        onDone={finishLiquidTransition}
      />

      {/* Fixed Top-Right Shimmering & Pulsing AMIR AI Brand Mark */}
      <BrandMark
        visible={chromeVisible}
        onClick={() => setProfileOpen(true)}
        ariaLabel={copy.brandAria}
      />

      {/* Fixed Top-Left Controls: Bilingual Switcher + Moon/Sun Theme Switcher */}
      <div className={`amir-top-left-controls${chromeVisible ? " is-visible" : ""}`} dir="ltr">
        <LanguageSwitcher
          locale={locale}
          visible={chromeVisible}
          switching={isLangSwitching || Boolean(liquidJob)}
          onChange={handleLanguageChange}
        />
        <ThemeSwitcher
          theme={theme}
          visible={chromeVisible}
          switching={Boolean(liquidJob) || isLangSwitching}
          onChange={handleThemeChange}
        />
      </div>

      {/* View 1 — Gallery Sphere */}
      <section
        ref={gallerySectionRef}
        className="view-section"
        aria-label={copy.sections.gallery}
        aria-hidden={activeRoute !== 'gallery'}
      >
        <div ref={galleryCanvasRef} className="view-canvas-host" />

        <div className="kr-gallery-side kr-gallery-side--left" aria-hidden="true">
          <span ref={sideLeftSpanRef} className="kr-morph-target">
            {copy.gallery.sideLeft}
          </span>
        </div>
        <div className="kr-gallery-side kr-gallery-side--right" aria-hidden="true">
          <span ref={sideRightSpanRef} className="kr-morph-target">
            {copy.gallery.sideRight}
          </span>
        </div>

        <div className="kr-gallery-counter-wrap" aria-hidden="true">
          <div ref={counterRef} className="kr-gallery-counter" style={{ opacity: 0 }}>
            {counterText}
          </div>
        </div>

        <div className="kr-gallery-caption" aria-live="polite">
          <div ref={captionInnerRef} className="kr-gallery-caption-inner kr-morph-target" style={{ opacity: 0 }}>
            {captionLoc && (
              <>
                <span className="kr-gallery-caption-title">{captionLoc.title}</span>
                <span className="kr-gallery-caption-cat">{captionLoc.category}</span>
              </>
            )}
          </div>
        </div>

        <div ref={hintRef} className="kr-gallery-hint kr-morph-target" aria-hidden="true">
          {copy.gallery.hint}
        </div>

        <div
          ref={overviewRef}
          className={`kr-overview${overviewOpen ? ' is-open' : ''}`}
          role="dialog"
          aria-modal="false"
          aria-label={
            overviewLoc
              ? `${copy.gallery.overviewAriaPrefix} ${overviewLoc.title}`
              : copy.gallery.overviewFallbackAria
          }
          aria-hidden={!overviewOpen}
        >
          {overviewItem && overviewLoc && (
            <>
              <div className="kr-overview-head">
                <div className="kr-overview-meta kr-morph-target">
                  <h2 className="kr-overview-title">{overviewLoc.title}</h2>
                  <span className="kr-overview-cat">
                    {overviewLoc.category}
                    {listSep}
                    {overviewLoc.year}
                  </span>
                </div>
                <button
                  type="button"
                  className="kr-close-btn kr-morph-target"
                  onClick={() => galleryInst.current?.collapseZoom()}
                >
                  {copy.gallery.close}
                </button>
              </div>
              <p className="kr-overview-desc kr-morph-target">{overviewLoc.description}</p>
              <div className="kr-overview-tags kr-morph-target">
                <span className="kr-overview-tag">{copy.gallery.tags.preview}</span>
                <span className="kr-overview-tag">{copy.gallery.tags.render3d}</span>
                {overviewItem.blenderUrl && (
                  <span className="kr-overview-tag">{copy.gallery.tags.blenderSync}</span>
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
            locale={locale}
          />
        )}
      </section>

      {/* View 2 — Projects Index */}
      <section
        ref={projectsSectionRef}
        className="view-section"
        aria-label={copy.sections.projects}
        aria-hidden={activeRoute !== 'projects'}
      >
        <div ref={projectsCanvasRef} className="view-canvas-host" />
      </section>

      {/* View 3 — About Studio */}
      <section
        ref={aboutSectionRef}
        className="view-section"
        aria-label={copy.sections.about}
        aria-hidden={activeRoute !== 'about'}
      >
        <div ref={aboutCanvasRef} className="view-canvas-host" />
        <div ref={scrollHintRef} className="kr-scroll-hint kr-morph-target" aria-hidden="true">
          <span>{copy.about.scrollHint}</span>
          <span ref={scrollArrowRef} className="kr-scroll-hint-arrow">
            {copy.about.arrow}
          </span>
        </div>
      </section>

      {/* Shared Cursor Followers */}
      <div ref={cursorLabelRef} className="kr-cursor-label" aria-hidden="true">
        {cursorLabelText}
      </div>
      <div ref={viewBubbleRef} className="kr-view-bubble" aria-hidden="true">
        {copy.projects.viewBubble}
      </div>

      {/* Projects Lightbox Modal */}
      <div
        ref={lightboxRef}
        className={`kr-lightbox${lightboxItem ? ' is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={lightboxLoc ? lightboxLoc.title : copy.projects.lightboxFallbackAria}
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
              <SyncedLightboxPlayer
                key={lightboxItem.id}
                item={lightboxItem}
                locale={locale}
                closing={lightboxClosing}
              />
            )}
          </div>
          {lightboxItem && lightboxLoc && (
            <div className="kr-lightbox-meta">
              <div className="kr-lightbox-copy kr-morph-target">
                <div className="kr-lightbox-title-row">
                  <h2 className="kr-lightbox-title">{lightboxLoc.title}</h2>
                  <span className="kr-lightbox-cat">
                    {lightboxLoc.category}
                    {listSep}
                    {lightboxLoc.year}
                  </span>
                </div>
                <p className="kr-lightbox-desc">{lightboxLoc.description}</p>
              </div>
              <button type="button" className="kr-close-btn kr-morph-target" onClick={closeLightbox}>
                {copy.gallery.close}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Founder Bio & Contact Overlay (opened by clicking AMIR AI logo) */}
      <FounderProfileModal
        open={profileOpen}
        locale={locale}
        onClose={() => setProfileOpen(false)}
      />

      {/* Floating Dock Navbar */}
      <Dock
        ref={dockRef}
        activeRoute={activeRoute}
        locale={locale}
        onNavigate={(r) => navigate(r)}
        onBrandClick={() => setProfileOpen(true)}
      />
    </>
  );
}
