import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectItem } from '../data/projects';
import { type Locale, UI_COPY } from '../data/i18n';

function SwapIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13 5H3m0 0 2.5-2.5M3 5l2.5 2.5" />
      <path d="M3 11h10m0 0-2.5-2.5M13 11l-2.5 2.5" />
    </svg>
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

function syncVideosLoop(
  getPrimary: () => HTMLVideoElement | null,
  getSecondary: () => HTMLVideoElement | null,
): () => void {
  let rafId = 0;
  let lastCheck = 0;
  let lastPrimaryTime = 0;

  const tick = (now: number) => {
    rafId = requestAnimationFrame(tick);
    if (now - lastCheck < 220) return;
    lastCheck = now;

    const a = getPrimary();
    const b = getSecondary();
    if (!a || !b) return;

    // Keep play/pause state aligned
    if (a.paused && !b.paused) {
      b.pause();
    } else if (!a.paused && b.paused && b.readyState >= 2) {
      void b.play().catch(() => undefined);
    }

    if (a.readyState < 2 || b.readyState < 2) return;

    // Detect loop wrap or seek jump on primary video
    const jumpedBack = lastPrimaryTime > 0.6 && a.currentTime < lastPrimaryTime - 0.5;
    lastPrimaryTime = a.currentTime;

    const maxB = Number.isFinite(b.duration) && b.duration > 0 ? Math.max(0, b.duration - 0.05) : a.currentTime;
    const targetB = Math.min(a.currentTime, maxB);
    const drift = Math.abs(b.currentTime - targetB);

    if (jumpedBack || drift > 0.22) {
      try {
        b.currentTime = targetB;
      } catch {
        // Ignore seek errors while browser buffers range request
      }
    }
  };

  rafId = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(rafId);
}

function setVideoSrcAtTime(video: HTMLVideoElement, src: string, targetTime: number, shouldPlay: boolean): void {
  const applyTime = () => {
    const safeMax = Number.isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.05) : targetTime;
    const t = Math.min(Math.max(0, targetTime), safeMax);
    if (t > 0.02) {
      try {
        video.currentTime = t;
      } catch {
        // Wait for readyState if needed
      }
    }
    if (shouldPlay) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  };

  video.src = src;
  video.load();
  if (video.readyState >= 1) {
    applyTime();
  } else {
    video.addEventListener('loadedmetadata', applyTime, { once: true });
  }
}

interface Offset {
  x: number;
  y: number;
}

function usePipDrag(
  stageRef: React.RefObject<HTMLElement | null> | null,
  pipRef: React.RefObject<HTMLDivElement | null>,
  defaultToViewport = false,
) {
  const [offset, setOffset] = useState<Offset | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      const pip = pipRef.current;
      if (!pip) return;

      const pipRect = pip.getBoundingClientRect();
      const stageRect =
        !defaultToViewport && stageRef?.current
          ? stageRef.current.getBoundingClientRect()
          : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };

      dragState.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origLeft: pipRect.left - stageRect.left,
        origTop: pipRect.top - stageRect.top,
        moved: false,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
    },
    [defaultToViewport, pipRef, stageRef],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const ds = dragState.current;
      const pip = pipRef.current;
      if (!ds || ds.pointerId !== e.pointerId || !pip) return;

      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 5) {
        ds.moved = true;
      }
      if (!ds.moved) return;

      const pipRect = pip.getBoundingClientRect();
      const boundsW = !defaultToViewport && stageRef?.current ? stageRef.current.clientWidth : window.innerWidth;
      const boundsH = !defaultToViewport && stageRef?.current ? stageRef.current.clientHeight : window.innerHeight;
      const pad = defaultToViewport ? 14 : 10;
      const bottomGuard = defaultToViewport ? 74 : pad;

      const nextX = clamp(ds.origLeft + dx, pad, Math.max(pad, boundsW - pipRect.width - pad));
      const nextY = clamp(ds.origTop + dy, pad, Math.max(pad, boundsH - pipRect.height - bottomGuard));
      setOffset({ x: nextX, y: nextY });
    },
    [defaultToViewport, pipRef, stageRef],
  );

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragState.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    suppressClickRef.current = ds.moved;
    dragState.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    if (ds.moved) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
  }, []);

  const resetOffset = useCallback(() => {
    setOffset(null);
  }, []);

  const inlinePos: React.CSSProperties | undefined = offset
    ? {
        left: `${offset.x}px`,
        top: `${offset.y}px`,
        right: 'auto',
        bottom: 'auto',
      }
    : undefined;

  return {
    isDragging,
    inlinePos,
    suppressClickRef,
    resetOffset,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
    },
  };
}

interface SyncedLightboxPlayerProps {
  item: ProjectItem;
  locale: Locale;
  closing?: boolean;
}

/**
 * Projects Lightbox dual-stream player:
 * Renders both Main and Blender streams permanently and swaps them via CSS layout
 * with zero rebuffering, synchronized playback, clear role badges, and drag-to-move corner PiP.
 */
export function SyncedLightboxPlayer({ item, locale, closing = false }: SyncedLightboxPlayerProps) {
  const pipCopy = UI_COPY[locale].pip;
  const stageRef = useRef<HTMLDivElement>(null);
  const pipHandleRef = useRef<HTMLDivElement>(null);
  const mainVideoRef = useRef<HTMLVideoElement>(null);
  const blenderVideoRef = useRef<HTMLVideoElement>(null);

  const [swapped, setSwapped] = useState(false);
  const [blenderReady, setBlenderReady] = useState(false);
  const [mainReady, setMainReady] = useState(false);
  const swappedRef = useRef(false);
  swappedRef.current = swapped;

  const hasBlender = Boolean(item.blenderUrl);

  const { isDragging, inlinePos, suppressClickRef, resetOffset, dragHandlers } = usePipDrag(
    stageRef,
    pipHandleRef,
    false,
  );

  // Load streams cleanly on item change and dispose on unmount
  useEffect(() => {
    setSwapped(false);
    setMainReady(false);
    setBlenderReady(false);
    resetOffset();

    const mainEl = mainVideoRef.current;
    const blenderEl = blenderVideoRef.current;

    if (mainEl) {
      mainEl.src = item.url;
      mainEl.load();
      void mainEl.play().catch(() => undefined);
    }

    if (blenderEl && item.blenderUrl) {
      blenderEl.src = item.blenderUrl;
      blenderEl.load();
      void blenderEl.play().catch(() => undefined);
    }

    return () => {
      if (mainEl) {
        mainEl.pause();
        mainEl.removeAttribute('src');
        mainEl.load();
      }
      if (blenderEl) {
        blenderEl.pause();
        blenderEl.removeAttribute('src');
        blenderEl.load();
      }
    };
  }, [item.url, item.blenderUrl, resetOffset]);

  // Pause immediately when closing begins
  useEffect(() => {
    if (!closing) return;
    mainVideoRef.current?.pause();
    blenderVideoRef.current?.pause();
  }, [closing]);

  // Continuous lightweight drift correction
  useEffect(() => {
    if (!hasBlender) return;
    return syncVideosLoop(
      () => (swappedRef.current ? blenderVideoRef.current : mainVideoRef.current),
      () => (swappedRef.current ? mainVideoRef.current : blenderVideoRef.current),
    );
  }, [hasBlender]);

  const handleSwap = useCallback(() => {
    if (!hasBlender) return;
    setSwapped((prev) => !prev);
  }, [hasBlender]);

  const handlePipClick = useCallback(() => {
    if (suppressClickRef.current) return;
    handleSwap();
  }, [handleSwap, suppressClickRef]);

  const mainLabel = swapped ? pipCopy.blenderLabel : pipCopy.mainLabel;
  const pipLabel = swapped ? pipCopy.mainLabel : pipCopy.blenderLabel;

  return (
    <div ref={stageRef} className="kr-pip-stage">
      {/* Main stream video */}
      <div
        className={`kr-pip-slot${!swapped ? ' is-main' : ' is-pip'}${!swapped ? '' : isDragging ? ' is-dragging' : ''}`}
        style={swapped ? inlinePos : undefined}
        ref={swapped ? pipHandleRef : undefined}
        onClick={swapped ? handlePipClick : undefined}
        {...(swapped ? dragHandlers : {})}
        role={swapped ? 'button' : undefined}
        aria-label={swapped ? pipCopy.swapAria(pipCopy.mainLabel, pipCopy.blenderLabel) : undefined}
      >
        <video
          ref={mainVideoRef}
          className={`kr-lightbox-video${mainReady ? ' is-ready' : ''}`}
          crossOrigin="anonymous"
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          onLoadedData={() => setMainReady(true)}
          onCanPlay={() => setMainReady(true)}
        />
        {swapped && (
          <div className="kr-pip-chrome" aria-hidden="true">
            <span className="kr-pip-badge">{pipLabel}</span>
            <span className="kr-pip-swap-hint">
              <SwapIcon />
            </span>
          </div>
        )}
      </div>

      {/* Blender breakdown stream video */}
      {hasBlender && (
        <div
          className={`kr-pip-slot${swapped ? ' is-main' : ' is-pip'}${swapped ? '' : isDragging ? ' is-dragging' : ''}`}
          style={!swapped ? inlinePos : undefined}
          ref={!swapped ? pipHandleRef : undefined}
          onClick={!swapped ? handlePipClick : undefined}
          {...(!swapped ? dragHandlers : {})}
          role={!swapped ? 'button' : undefined}
          aria-label={!swapped ? pipCopy.swapAria(pipCopy.blenderLabel, pipCopy.mainLabel) : undefined}
        >
          <video
            ref={blenderVideoRef}
            className={`kr-lightbox-video${blenderReady ? ' is-ready' : ''}`}
            crossOrigin="anonymous"
            muted
            loop
            playsInline
            autoPlay
            preload="auto"
            onLoadedData={() => setBlenderReady(true)}
            onCanPlay={() => setBlenderReady(true)}
          />
          {!swapped && (
            <div className="kr-pip-chrome" aria-hidden="true">
              <span className="kr-pip-badge">{pipLabel}</span>
              <span className="kr-pip-swap-hint">
                <SwapIcon />
              </span>
            </div>
          )}
        </div>
      )}

      {/* Top status & 1-click swap control when project has a Blender breakdown */}
      {hasBlender && (
        <div className="kr-pip-topbar">
          <span className="kr-pip-main-label">
            <span className={`kr-pip-dot${swapped ? ' is-blender' : ''}`} aria-hidden="true" />
            {mainLabel}
          </span>
          <button
            type="button"
            className="kr-pip-swap-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleSwap();
            }}
            aria-label={pipCopy.swapAria(mainLabel, pipLabel)}
          >
            <SwapIcon />
            <span>{pipCopy.swap}</span>
          </button>
        </div>
      )}
    </div>
  );
}

interface GalleryBlenderPiPProps {
  item: ProjectItem;
  mainVideo: HTMLVideoElement;
  locale: Locale;
}

/**
 * Floating draggable corner PiP for Gallery zoomed view.
 * Syncs with the zoomed sphere card's HTMLVideoElement, supports 1-click Main ↔ Blender swap
 * while preserving currentTime, and always restores the main video URL on unmount/collapse.
 */
export function GalleryBlenderPiP({ item, mainVideo, locale }: GalleryBlenderPiPProps) {
  const pipCopy = UI_COPY[locale].pip;
  const pipCardRef = useRef<HTMLDivElement>(null);
  const pipVideoRef = useRef<HTMLVideoElement>(null);

  const [swapped, setSwapped] = useState(false);
  const [pipReady, setPipReady] = useState(false);
  const swappedRef = useRef(false);
  swappedRef.current = swapped;

  const { isDragging, inlinePos, suppressClickRef, dragHandlers } = usePipDrag(null, pipCardRef, true);

  // Mount Blender PiP stream synced to zoomed mainVideo; restore main render URL on unmount
  useEffect(() => {
    const pipEl = pipVideoRef.current;
    if (!pipEl || !item.blenderUrl) return;

    setSwapped(false);
    setPipReady(false);

    const startTime = mainVideo.currentTime || 0;
    setVideoSrcAtTime(pipEl, item.blenderUrl, startTime, !mainVideo.paused);

    const stopSync = syncVideosLoop(
      () => mainVideo,
      () => pipVideoRef.current,
    );

    return () => {
      stopSync();
      // If user left swapped state active, restore original main video cleanly
      if (swappedRef.current) {
        const restoreTime = mainVideo.currentTime || 0;
        const wasPlaying = !mainVideo.paused;
        setVideoSrcAtTime(mainVideo, item.url, restoreTime, wasPlaying);
      }
      pipEl.pause();
      pipEl.removeAttribute('src');
      pipEl.load();
    };
  }, [item.url, item.blenderUrl, mainVideo]);

  const handleSwap = useCallback(() => {
    const pipEl = pipVideoRef.current;
    if (!pipEl || !item.blenderUrl) return;

    const currentTime = mainVideo.currentTime || 0;
    const wasPlaying = !mainVideo.paused;
    const nextSwapped = !swappedRef.current;

    swappedRef.current = nextSwapped;
    setSwapped(nextSwapped);

    const nextMainSrc = nextSwapped ? item.blenderUrl : item.url;
    const nextPipSrc = nextSwapped ? item.url : item.blenderUrl;

    setVideoSrcAtTime(mainVideo, nextMainSrc, currentTime, wasPlaying);
    setVideoSrcAtTime(pipEl, nextPipSrc, currentTime, wasPlaying);
  }, [item.blenderUrl, item.url, mainVideo]);

  if (!item.blenderUrl) return null;

  const mainLabel = swapped ? pipCopy.blenderLabel : pipCopy.mainLabel;
  const pipLabel = swapped ? pipCopy.mainLabel : pipCopy.blenderLabel;

  return (
    <div
      ref={pipCardRef}
      className={`kr-gallery-pip${isDragging ? ' is-dragging' : ''}`}
      style={inlinePos}
      onClick={(e) => {
        e.stopPropagation();
        if (suppressClickRef.current) return;
        handleSwap();
      }}
      {...dragHandlers}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleSwap();
        }
      }}
      aria-label={pipCopy.swapAria(mainLabel, pipLabel)}
    >
      <video
        ref={pipVideoRef}
        className={`kr-gallery-pip-video${pipReady ? ' is-ready' : ''}`}
        crossOrigin="anonymous"
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
        onLoadedData={() => setPipReady(true)}
        onCanPlay={() => setPipReady(true)}
      />
      <div className="kr-pip-chrome" aria-hidden="true">
        <span className="kr-pip-badge">{pipLabel}</span>
        <span className="kr-pip-swap-hint">
          <SwapIcon />
        </span>
      </div>
      <div className="kr-gallery-pip-caption">
        <span>
          {pipCopy.showingPrefix} {mainLabel}
        </span>
        <button
          type="button"
          className="kr-pip-swap-btn is-compact"
          onClick={(e) => {
            e.stopPropagation();
            handleSwap();
          }}
        >
          <SwapIcon />
          <span>{pipCopy.swap}</span>
        </button>
      </div>
    </div>
  );
}
