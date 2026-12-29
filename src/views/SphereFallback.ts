import gsap from 'gsap';
import {
  GALLERY_PROJECTS,
  type ProjectItem,
  VideoLoadQueue,
  getPerfProfile,
  isTouchDevice,
  prefersReducedMotion,
} from '../data/projects';
import { type Locale, UI_COPY, getLocalizedProject } from '../data/i18n';

export interface SphereFallbackCallbacks {
  onRevealDock: () => void;
  onHoverChange: (item: ProjectItem | null) => void;
  onOverviewChange: (item: ProjectItem | null, open: boolean) => void;
  onZoomedVideoChange?: (item: ProjectItem | null, mainVideo: HTMLVideoElement | null) => void;
  onCursorLabel: (text: string | null, x: number, y: number) => void;
  onSideLabelsState: (state: 'hidden' | 'in' | 'out') => void;
  onCounterUpdate: (value: number, visible: boolean, exit?: boolean) => void;
  onHintVisible: (visible: boolean) => void;
}

interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface CardNode {
  index: number;
  item: ProjectItem;
  el: HTMLButtonElement;
  video: HTMLVideoElement;
  poster: HTMLCanvasElement;
  hasFrame: boolean;
  loadStarted: boolean;
  aspect: number;
  sphereDir: Vec3;
  sphereTarget: Vec3;
  circleAngle: number;
  stackPos: Vec3;
  introPos: Vec3;
  pos: Vec3;
  sizePx: number;
  opacity: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const OVERVIEW_BAND_PX = 290;
const AUTO_AXIS_SIN = Math.sin((23 * Math.PI) / 180);
const AUTO_AXIS_COS = Math.cos((23 * Math.PI) / 180);

function qFromAxisAngle(ax: number, ay: number, az: number, angle: number): Quat {
  const half = angle * 0.5;
  const s = Math.sin(half);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(half) };
}

function qMultiply(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

function qNormalize(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

function applyQuat(v: Vec3, q: Quat): Vec3 {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

/**
 * Pure GPU-composited CSS 3D Fibonacci Sphere matching GalleryView's original look,
 * intro choreography, drag inertia, hover captions, and zoom overview when WebGL is disabled.
 */
export class SphereFallback {
  private container: HTMLElement;
  private cb: SphereFallbackCallbacks;
  private root: HTMLDivElement;
  private wordmarkEl: HTMLDivElement;
  private cards: CardNode[] = [];

  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private radius = 250;
  private planeSize = 104;
  private centerScalePx = 104 * (120 / 82);
  private perspective = 1100;

  private perf = getPerfProfile();
  private loadQueue = new VideoLoadQueue(getPerfProfile().maxConcurrentLoads);
  private locale: Locale = 'fa';
  private isTouch = isTouchDevice();
  private reducedMotion = prefersReducedMotion();
  private active = true;
  private disposed = false;
  private rafId = 0;
  private timers: number[] = [];
  private visibilityTimer = 0;

  private introPhase: 'wordmark' | 'circle' | 'collapse' | 'explode' | 'done' = 'wordmark';
  private loadedCircleCount = 0;
  private introCounterValue = { value: 1 };
  private introMinTimeMet = false;
  private introTimedOut = false;
  private circleReadyToProceed = false;
  private circleAngleOffset = 0;
  private circleSpinMult = { value: 1 };
  private explodeProgress = { value: 0 };

  private quat: Quat = { x: 0, y: 0, z: 0, w: 1 };
  private velX = 0;
  private velY = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private smoothYaw = 0;
  private smoothPitch = 0;
  private prevSmoothYaw = 0;
  private prevSmoothPitch = 0;
  private hasInteracted = false;

  private isDragging = false;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private movePath = 0;
  private pointerX = -999;
  private pointerY = -999;

  private hoveredCard: CardNode | null = null;
  private zoomedCard: CardNode | null = null;
  private overviewOpen = false;
  private expandFactor = { value: 0 };
  private overviewFactor = { value: 0 };
  private zoomStartPos: Vec3 = { x: 0, y: 0, z: 0 };
  private zoomStartW = 104;
  private zoomStartH = 58.5;

  private onResizeBound = () => this.computeLayout();
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);

  constructor(container: HTMLElement, cb: SphereFallbackCallbacks, initialLocale: Locale = 'fa') {
    this.container = container;
    this.cb = cb;
    this.locale = initialLocale;

    this.root = document.createElement('div');
    this.root.className = 'kr-sphere-fb';

    this.wordmarkEl = document.createElement('div');
    this.wordmarkEl.className = 'kr-sphere-fb-wordmark';
    const brandSpan = document.createElement('span');
    brandSpan.className = 'amir-logo-text';
    brandSpan.textContent = 'AMIR AI';
    this.wordmarkEl.appendChild(brandSpan);
    this.root.appendChild(this.wordmarkEl);

    this.buildCards();
    this.computeLayout();
    this.container.appendChild(this.root);
    this.bindEvents();

    if (this.reducedMotion) {
      this.setupReducedMotion();
    } else {
      this.startIntro();
    }

    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  private registerTimer(id: number): void {
    this.timers.push(id);
  }

  private computeLayout(): void {
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;

    let baseRadius = 250;
    let basePlane = 104;

    if (this.vw <= 640) {
      basePlane = 76;
      baseRadius = Math.max(100, this.vw * 0.5 - 24 - basePlane * 0.5);
    } else {
      baseRadius = Math.min(325, this.vh * 0.312, this.vw * 0.36);
      basePlane = baseRadius * 0.436;
    }

    this.radius = baseRadius;
    this.planeSize = basePlane;
    this.centerScalePx = this.planeSize * (120 / 82);

    const N = GALLERY_PROJECTS.length;
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      const y = i * (2 / N) - 1 + 1 / N;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = GOLDEN_ANGLE * i;
      card.sphereDir = { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r };
      card.sphereTarget = {
        x: card.sphereDir.x * this.radius,
        y: card.sphereDir.y * this.radius,
        z: card.sphereDir.z * this.radius,
      };
      if (i < 10) {
        card.circleAngle = -Math.PI / 2 + (i * Math.PI * 2) / 10;
        card.stackPos = { x: 0, y: 0, z: i * 1.5 };
      } else {
        card.stackPos = { x: 0, y: 0, z: 0 };
      }
      if (this.introPhase === 'done' && this.zoomedCard !== card) {
        card.pos = { ...card.sphereTarget };
        card.sizePx = this.planeSize;
      }
    }
  }

  private buildCards(): void {
    const N = GALLERY_PROJECTS.length;
    for (let i = 0; i < N; i++) {
      const item = GALLERY_PROJECTS[i];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'kr-sphere-fb-plane';
      const loc = getLocalizedProject(item, this.locale);
      el.setAttribute('aria-label', loc.title);

      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'metadata';

      const poster = document.createElement('canvas');
      poster.className = 'kr-sphere-fb-poster';
      poster.width = 320;
      poster.height = 180;

      const fallbackTitle = document.createElement('span');
      fallbackTitle.className = 'kr-sphere-fb-fallback-label';
      fallbackTitle.textContent = loc.title;

      el.appendChild(poster);
      el.appendChild(video);
      el.appendChild(fallbackTitle);
      this.root.appendChild(el);

      const card: CardNode = {
        index: i,
        item,
        el,
        video,
        poster,
        hasFrame: false,
        loadStarted: false,
        aspect: 16 / 9,
        sphereDir: { x: 0, y: 0, z: 0 },
        sphereTarget: { x: 0, y: 0, z: 0 },
        circleAngle: -Math.PI / 2 + (i * Math.PI * 2) / 10,
        stackPos: { x: 0, y: 0, z: 0 },
        introPos: { x: 0, y: 0, z: 0 },
        pos: { x: 0, y: 0, z: 0 },
        sizePx: 0.01,
        opacity: 0,
      };

      const still = new Image();
      still.onload = () => {
        if (this.disposed || card.hasFrame) return;
        card.aspect = still.width / still.height;
        poster.getContext('2d')?.drawImage(still,0,0,poster.width,poster.height);
        el.classList.add('has-frame');
        if (card.index < 10 && this.introPhase === 'wordmark') {
          this.loadedCircleCount++;
          const pct = Math.min(99, Math.round((this.loadedCircleCount / 10) * 100));
          gsap.to(this.introCounterValue, {
            value: pct,
            duration: 0.2,
            ease: 'power1.out',
            overwrite: 'auto',
            onUpdate: () => {
              this.cb.onCounterUpdate(Math.min(99, Math.round(this.introCounterValue.value)), true);
            },
          });
          if (this.loadedCircleCount >= 10) {
            this.circleReadyToProceed = true;
            this.maybeStartCircle();
          }
        }
      };
      still.onerror = () => { if (!this.disposed) void this.loadCardVideo(card); };
      still.src = `${import.meta.env.BASE_URL}posters/${item.id}.webp`;
      el.addEventListener('pointerenter', (e) => {
        if (this.isTouch || this.introPhase !== 'done') return;
        this.hoveredCard = card;
        if (this.zoomedCard === card) {
          const gc = UI_COPY[this.locale].gallery;
          this.cb.onCursorLabel(this.overviewOpen ? gc.close : gc.inspect, e.clientX, e.clientY);
        } else if (!this.zoomedCard) {
          this.cb.onHoverChange(card.item);
        }
      });

      el.addEventListener('pointermove', (e) => {
        if (this.isTouch || this.introPhase !== 'done') return;
        if (this.zoomedCard === card) {
          const gc = UI_COPY[this.locale].gallery;
          this.cb.onCursorLabel(this.overviewOpen ? gc.close : gc.inspect, e.clientX, e.clientY);
        }
      });

      el.addEventListener('pointerleave', () => {
        if (this.hoveredCard === card) {
          this.hoveredCard = null;
          if (!this.zoomedCard) {
            this.cb.onHoverChange(null);
          }
          this.cb.onCursorLabel(null, this.pointerX, this.pointerY);
        }
      });

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.introPhase !== 'done' || this.movePath >= 10) return;
        if (!this.zoomedCard) {
          this.openZoom(card);
        } else if (this.zoomedCard === card) {
          this.setOverviewOpen(!this.overviewOpen);
        } else {
          this.collapseZoom();
        }
      });

      this.cards.push(card);
    }
  }

  private captureCardPoster(card: CardNode): void {
    const { video, poster } = card;
    if (video.videoWidth === 0 || video.videoHeight === 0) return;
    const sw = 320;
    const sh = Math.max(1, Math.round(sw * (video.videoHeight / video.videoWidth)));
    poster.width = sw;
    poster.height = sh;
    const ctx = poster.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(video, 0, 0, sw, sh);
    } catch {
      // Ignore transient frame draw failure
    }
  }

  private setCardPlaying(card: CardNode, shouldPlay: boolean): void {
    if (!card.hasFrame) return;
    if (shouldPlay) {
      card.el.classList.add('is-playing');
      if (card.video.paused) {
        void card.video.play().catch(() => undefined);
      }
    } else {
      card.el.classList.remove('is-playing');
      if (!card.video.paused) {
        card.video.pause();
      }
    }
  }

  private loadCardVideo(card: CardNode): Promise<void> {
    if (card.loadStarted || this.disposed) return Promise.resolve();
    card.loadStarted = true;
    const { video } = card;

    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const failTimer = window.setTimeout(done, 7000);

      const markReady = () => {
        window.clearTimeout(failTimer);
        if (this.disposed || card.hasFrame) {
          done();
          return;
        }
        card.hasFrame = true;
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          card.aspect = video.videoWidth / video.videoHeight;
        }
        this.captureCardPoster(card);
        card.el.classList.add('has-frame');

        // Keep videos paused once poster frame is captured; visibility polling plays only front-most cards
        if (this.zoomedCard === card) {
          this.setCardPlaying(card, true);
        } else {
          video.pause();
          video.preload = 'metadata';
          card.el.classList.remove('is-playing');
        }

        done();
      };

      video.addEventListener('loadeddata', () => {
        if (!card.hasFrame) {
          if (video.currentTime < 0.05 && Number.isFinite(video.duration) && video.duration > 0.8) {
            video.addEventListener('seeked', markReady, { once: true });
            try {
              video.currentTime = Math.min(0.8, video.duration * 0.25);
              return;
            } catch {
              // Fall through to markReady
            }
          }
          markReady();
        }
      }, { once: true });
      video.addEventListener('canplay', () => {
        if (!card.hasFrame && video.readyState >= 2) {
          markReady();
        }
      }, { once: true });
      video.addEventListener('error', () => {
        window.clearTimeout(failTimer);
        done();
      }, { once: true });
      video.addEventListener('loadedmetadata', () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          card.aspect = video.videoWidth / video.videoHeight;
        }
      });

      video.preload = 'auto';
      video.src = card.item.url;
      video.load();
    });
  }

  private startVisibilityPolling(): void {
    if (this.visibilityTimer) return;
    this.visibilityTimer = window.setInterval(() => {
      if (!this.active || this.disposed) return;

      if (this.zoomedCard) {
        for (const card of this.cards) {
          if (card === this.zoomedCard) {
            this.setCardPlaying(card, true);
          } else {
            this.setCardPlaying(card, false);
          }
        }
        return;
      }

      // Rank front-facing cards by rotated Z depth and play only the closest budget
      const candidates: Array<{ card: CardNode; nz: number }> = [];
      for (const card of this.cards) {

        const rotated = applyQuat(card.pos, this.quat);
        const len = Math.hypot(rotated.x, rotated.y, rotated.z) || 1;
        candidates.push({ card, nz: rotated.z / len });
      }
      candidates.sort((a, b) => b.nz - a.nz);

      let playingCount = 0;
      for (const { card, nz } of candidates) {
        const isHovered = this.hoveredCard === card;
        const canPlay =
          (isHovered || nz > -0.15) && playingCount < this.perf.maxPlayingSphereVideos;
        if (canPlay) {
          playingCount++;
          if (!card.loadStarted) this.loadQueue.enqueue(() => this.loadCardVideo(card));
          this.setCardPlaying(card, true);
        } else {
          this.setCardPlaying(card, false);
        }
      }
    }, 320);
  }

  private setupReducedMotion(): void {
    this.introPhase = 'done';
    this.hasInteracted = true;
    this.wordmarkEl.style.opacity = '0';
    for (const card of this.cards) {
      card.pos = { ...card.sphereTarget };
      card.sizePx = this.planeSize;
      card.opacity = 1;

    }
    this.cb.onCounterUpdate(100, false);
    this.cb.onSideLabelsState('in');
    this.cb.onHintVisible(true);
    this.cb.onRevealDock();
    this.startVisibilityPolling();
  }

  private startIntro(): void {
    this.introPhase = 'wordmark';
    gsap.fromTo(
      this.wordmarkEl,
      { opacity: 0 },
      { opacity: 1, duration: 0.6, delay: 0.2, ease: 'power2.out' },
    );

    this.cb.onSideLabelsState('in');
    this.cb.onCounterUpdate(1, true);

    // Local stills drive the intro. Only fetch full videos for visible or opened work.
    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        this.introMinTimeMet = true;
        this.maybeStartCircle();
      }, 550),
    );

    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        this.introTimedOut = true;
        this.maybeStartCircle();
      }, this.perf.introTimeoutMs),
    );
  }

  private maybeStartCircle(): void {
    if (this.introPhase !== 'wordmark') return;
    if (!this.introMinTimeMet) return;
    if (!this.circleReadyToProceed && !this.introTimedOut) return;

    this.introPhase = 'circle';
    this.circleSpinMult.value = 1;
    this.circleAngleOffset = 0;

    gsap.to(this.introCounterValue, {
      value: 100,
      duration: 0.35,
      ease: 'power1.out',
      overwrite: 'auto',
      onUpdate: () => {
        this.cb.onCounterUpdate(Math.round(this.introCounterValue.value), true);
      },
      onComplete: () => {
        this.cb.onCounterUpdate(100, true, true);
      },
    });

    for (let i = 0; i < 10; i++) {
      const card = this.cards[i];
      card.sizePx = 0.01;
      card.opacity = 0;
      const delay = i * 0.045;
      gsap.to(card, { opacity: 1, duration: 0.52, delay, ease: 'power3.out' });
      gsap.to(card, { sizePx: 70, duration: 0.52, delay, ease: 'back.out(1.7)' });
    }

    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        gsap.to(this.circleSpinMult, { value: 7.3, duration: 0.52, ease: 'power2.in' });
        this.registerTimer(
          window.setTimeout(() => {
            if (this.disposed) return;
            this.startCollapse();
          }, 370),
        );
      }, 620),
    );
  }

  private startCollapse(): void {
    this.introPhase = 'collapse';
    gsap.to(this.wordmarkEl, { opacity: 0, duration: 0.7, ease: 'power2.inOut' });
    this.cb.onSideLabelsState('out');

    let longestEnd = 0;
    for (let i = 0; i < 10; i++) {
      const card = this.cards[i];
      card.introPos = { ...card.pos };
      const delay = i * 0.023;
      longestEnd = Math.max(longestEnd, delay + 0.59);
      gsap.to(card.pos, {
        x: card.stackPos.x,
        y: card.stackPos.y,
        z: card.stackPos.z,
        duration: 0.59,
        delay,
        ease: 'power2.inOut',
      });
      gsap.to(card, {
        sizePx: this.centerScalePx,
        duration: 0.59,
        delay,
        ease: 'power2.inOut',
      });
    }

    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        this.startExplode();
      }, (longestEnd + 0.08) * 1000),
    );
  }

  private startExplode(): void {
    this.introPhase = 'explode';
    this.explodeProgress.value = 0;

    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      card.introPos = i < 10 ? { ...card.stackPos } : { x: 0, y: 0, z: 0 };
      if (i >= 10) {
        card.opacity = 1;
        card.sizePx = this.planeSize;
      } else {
        gsap.to(card, { sizePx: this.planeSize, duration: 1.0, ease: 'power3.out' });
      }
    }

    gsap.to(this.explodeProgress, {
      value: 1,
      duration: 1.0,
      ease: 'power3.out',
      onComplete: () => {
        this.introPhase = 'done';
        for (const card of this.cards) {
          card.pos = { ...card.sphereTarget };
          card.sizePx = this.planeSize;
          card.opacity = 1;
        }
        this.startVisibilityPolling();
      },
    });

    this.cb.onSideLabelsState('in');
    this.cb.onRevealDock();
    this.cb.onHintVisible(true);
  }

  private openZoom(card: CardNode): void {
    void this.loadCardVideo(card);
    this.zoomedCard = card;
    this.overviewOpen = false;
    this.hasInteracted = true;
    const rotated = applyQuat(card.pos, this.quat);
    this.zoomStartPos = rotated;
    this.zoomStartW = card.sizePx;
    this.zoomStartH = card.sizePx / card.aspect;

    this.cb.onHoverChange(null);
    this.cb.onHintVisible(false);
    this.cb.onOverviewChange(card.item, false);
    this.cb.onZoomedVideoChange?.(card.item, card.video);

    // Pause all background videos so the zoomed render (+ optional Blender PiP) runs smoothly
    for (const other of this.cards) {
      if (other !== card) {
        this.setCardPlaying(other, false);
      }
    }
    card.el.classList.add('is-playing');
    if (card.video.paused) {
      void card.video.play().catch(() => undefined);
    }

    gsap.killTweensOf(this.expandFactor);
    gsap.to(this.expandFactor, { value: 1, duration: 0.8, ease: 'power4.out' });
  }

  public setOverviewOpen(open: boolean): void {
    if (!this.zoomedCard) return;
    this.overviewOpen = open;
    this.cb.onOverviewChange(this.zoomedCard.item, open);
    gsap.killTweensOf(this.overviewFactor);
    gsap.to(this.overviewFactor, { value: open ? 1 : 0, duration: 0.8, ease: 'power4.out' });
  }

  public collapseZoom(): void {
    const card = this.zoomedCard;
    if (!card) {
      this.cb.onOverviewChange(null, false);
      this.cb.onZoomedVideoChange?.(null, null);
      return;
    }
    this.overviewOpen = false;
    this.cb.onOverviewChange(null, false);
    this.cb.onZoomedVideoChange?.(null, null);
    this.cb.onCursorLabel(null, this.pointerX, this.pointerY);

    gsap.killTweensOf(this.overviewFactor);
    gsap.to(this.overviewFactor, { value: 0, duration: 0.45, ease: 'power3.out' });

    gsap.killTweensOf(this.expandFactor);
    gsap.to(this.expandFactor, {
      value: 0,
      duration: 0.65,
      ease: 'power4.out',
      onComplete: () => {
        if (this.disposed) return;
        card.pos = { ...card.sphereTarget };
        this.zoomedCard = null;
        this.cb.onHintVisible(true);
      },
    });
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    this.root.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.root.addEventListener('wheel', this.onWheelBound, { passive: false });
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.active || this.introPhase !== 'done') return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.isDragging = false;
      return;
    }
    this.isDragging = true;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.movePath = 0;
    if (!this.zoomedCard) {
      this.root.style.cursor = 'grabbing';
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.active) return;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.activePointers.size === 2 && !this.zoomedCard) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const delta = dist - this.lastPinchDist;
      this.lastPinchDist = dist;
      this.velX += -delta * 0.0002;
      this.hasInteracted = true;
      return;
    }
    if (this.isDragging) {
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.movePath += Math.hypot(dx, dy);
      if (!this.zoomedCard && this.introPhase === 'done' && this.movePath > 1.5) {
        this.velX += dx * 0.0012;
        this.velY += -dy * 0.0012;
        this.hasInteracted = true;
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.active) return;
    const wasDragging = this.isDragging;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) this.lastPinchDist = 0;
    if (!wasDragging) return;
    this.isDragging = false;

    const disp = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (this.introPhase === 'done' && disp < 6 && this.movePath < 10 && this.zoomedCard) {
      if (e.target === this.root) {
        this.collapseZoom();
      }
    }
    this.root.style.cursor = this.zoomedCard ? 'default' : 'grab';
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.active || this.introPhase !== 'done' || this.zoomedCard) return;
    e.preventDefault();
    this.velX += e.deltaY * 0.00022;
    this.hasInteracted = true;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.zoomedCard) {
      this.collapseZoom();
    }
  }

  private renderFrame = (): void => {
    if (!this.active || this.disposed) return;

    if (this.introPhase === 'circle') {
      this.circleAngleOffset += ((0.5 * Math.PI) / 180) * this.circleSpinMult.value;
      const circleR = 240 * (this.vw <= 640 ? 0.72 : 1);
      for (let i = 0; i < 10; i++) {
        const card = this.cards[i];
        const a = card.circleAngle + this.circleAngleOffset;
        card.pos.x = Math.cos(a) * circleR;
        card.pos.y = Math.sin(a) * circleR;
        card.pos.z = 0;
      }
    } else if (this.introPhase === 'explode') {
      const t = this.explodeProgress.value;
      const over = 1 + 0.1 * Math.sin(Math.PI * t);
      for (const card of this.cards) {
        card.pos.x = (card.introPos.x + (card.sphereTarget.x - card.introPos.x) * t) * over;
        card.pos.y = (card.introPos.y + (card.sphereTarget.y - card.introPos.y) * t) * over;
        card.pos.z = (card.introPos.z + (card.sphereTarget.z - card.introPos.z) * t) * over;
      }
    }

    if (!this.zoomedCard && this.introPhase === 'done') {
      this.targetYaw += this.velX;
      this.targetPitch += this.velY;
      this.velX *= 0.94;
      this.velY *= 0.94;

      this.smoothYaw += (this.targetYaw - this.smoothYaw) * 0.11;
      this.smoothPitch += (this.targetPitch - this.smoothPitch) * 0.11;

      const dYaw = this.smoothYaw - this.prevSmoothYaw;
      const dPitch = this.smoothPitch - this.prevSmoothPitch;
      this.prevSmoothYaw = this.smoothYaw;
      this.prevSmoothPitch = this.smoothPitch;

      if (Math.abs(dYaw) > 1e-7) {
        this.quat = qMultiply(qFromAxisAngle(0, 1, 0, dYaw), this.quat);
      }
      if (Math.abs(dPitch) > 1e-7) {
        this.quat = qMultiply(qFromAxisAngle(1, 0, 0, dPitch), this.quat);
      }
      if (!this.hasInteracted && !this.reducedMotion) {
        this.quat = qMultiply(qFromAxisAngle(AUTO_AXIS_SIN, AUTO_AXIS_COS, 0, 0.0012), this.quat);
      }
      this.quat = qNormalize(this.quat);
    }

    const exp = this.expandFactor.value;
    const ov = this.overviewFactor.value;
    const pushMult = 1 + 0.8 * exp;
    const otherAlpha = 1 - 0.9 * exp;

    for (const card of this.cards) {
      if (card === this.zoomedCard) {
        const bandPx = OVERVIEW_BAND_PX * ov;
        const availH = Math.max(120, this.vh - bandPx);
        let tH = availH * 0.7;
        let tW = tH * card.aspect;
        const maxW = this.vw <= 640 ? this.vw - 16 : this.vw - 64;
        if (tW > maxW) {
          tW = maxW;
          tH = tW / card.aspect;
        }
        const tx = this.zoomStartPos.x * (1 - exp);
        const ty = this.zoomStartPos.y * (1 - exp) + (-bandPx * 0.5) * exp;
        const tz = this.zoomStartPos.z * (1 - exp) + 180 * exp;
        const w = this.zoomStartW + (tW - this.zoomStartW) * exp;
        const h = this.zoomStartH + (tH - this.zoomStartH) * exp;

        card.el.style.width = `${w.toFixed(1)}px`;
        card.el.style.height = `${h.toFixed(1)}px`;
        card.el.style.opacity = '1';
        card.el.style.zIndex = '1000';
        card.el.style.transform = `translate3d(-50%, -50%, 0) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(1)`;
        continue;
      }

      const rotated = this.introPhase === 'circle' ? card.pos : applyQuat(card.pos, this.quat);
      const px = rotated.x * pushMult;
      const py = rotated.y * pushMult;
      const pz = rotated.z * pushMult;

      const persp = this.perspective / Math.max(200, this.perspective - pz);
      const baseW = card.aspect >= 1 ? card.sizePx : card.sizePx * card.aspect;
      const baseH = card.aspect >= 1 ? card.sizePx / card.aspect : card.sizePx;
      const alpha = this.introPhase === 'done' ? otherAlpha : card.opacity;

      // Keep subtle depth feel matching Three.js PerspectiveCamera
      const depthFade = this.introPhase === 'done' && !this.zoomedCard
        ? 0.55 + 0.45 * Math.max(0, Math.min(1, (pz + this.radius) / (this.radius * 2)))
        : 1;

      card.el.style.width = `${Math.max(1, baseW).toFixed(1)}px`;
      card.el.style.height = `${Math.max(1, baseH).toFixed(1)}px`;
      card.el.style.opacity = (alpha * depthFade).toFixed(3);
      card.el.style.zIndex = String(Math.round(500 + pz));
      card.el.style.transform = `translate3d(-50%, -50%, 0) translate3d(${(px * persp).toFixed(1)}px, ${(py * persp).toFixed(1)}px, 0) scale(${persp.toFixed(3)})`;
    }

    this.rafId = requestAnimationFrame(this.renderFrame);
  };

  public setLocale(locale: Locale): void {
    this.locale = locale;
    for (const card of this.cards) {
      const loc = getLocalizedProject(card.item, locale);
      card.el.setAttribute('aria-label', loc.title);
      const labelEl = card.el.querySelector('.kr-sphere-fb-fallback-label');
      if (labelEl) labelEl.textContent = loc.title;
    }
  }

  public start(): void {
    if (this.active || this.disposed) return;
    this.active = true;
    if (this.introPhase === 'done') {
      this.startVisibilityPolling();
    }
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  public stop(): void {
    this.active = false;
    cancelAnimationFrame(this.rafId);
    if (this.visibilityTimer) {
      window.clearInterval(this.visibilityTimer);
      this.visibilityTimer = 0;
    }
    for (const card of this.cards) {
      this.setCardPlaying(card, false);
    }
    this.cb.onCursorLabel(null, this.pointerX, this.pointerY);
    this.cb.onZoomedVideoChange?.(null, null);
  }

  public dispose(): void {
    this.disposed = true;
    this.loadQueue.clear();
    this.stop();
    for (const t of this.timers) window.clearTimeout(t);
    this.timers.length = 0;

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    this.root.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.root.removeEventListener('wheel', this.onWheelBound);

    for (const card of this.cards) {
      card.video.pause();
      card.video.removeAttribute('src');
      card.video.load();
    }
    this.root.remove();
  }
}
