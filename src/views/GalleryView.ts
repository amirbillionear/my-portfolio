import * as THREE from 'three';
import gsap from 'gsap';
import {
  GALLERY_PROJECTS,
  type ProjectItem,
  VideoLoadQueue,
  createPreviewVideo,
  createSafeWebGLRenderer,
  createSmartVideoTexture,
  getPerfProfile,
  isSoftwareGlContext,
  isTouchDevice,
  prefersReducedMotion,
  scheduleAfterDraw,
  waitForFonts,
} from '../data/projects';
import { SphereFallback } from './SphereFallback';
import { type Locale, UI_COPY } from '../data/i18n';
import type { ThemeMode } from '../data/theme';

export interface GalleryCallbacks {
  onRevealDock: () => void;
  onHoverChange: (item: ProjectItem | null) => void;
  onOverviewChange: (item: ProjectItem | null, open: boolean) => void;
  onZoomedVideoChange?: (item: ProjectItem | null, mainVideo: HTMLVideoElement | null) => void;
  onCursorLabel: (text: string | null, x: number, y: number) => void;
  onSideLabelsState: (state: 'hidden' | 'in' | 'out') => void;
  onCounterUpdate: (value: number, visible: boolean, exit?: boolean) => void;
  onHintVisible: (visible: boolean) => void;
}

interface PlaneNode {
  index: number;
  item: ProjectItem;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  video: HTMLVideoElement;
  texture: THREE.VideoTexture | null;
  disposeTex: (() => void) | null;
  hasFrame: boolean;
  loadStarted: boolean;
  aspect: number;
  sphereDir: THREE.Vector3;
  sphereTarget: THREE.Vector3;
  circleStart: THREE.Vector3;
  circleAngle: number;
  stackPos: THREE.Vector3;
  pos: THREE.Vector3;
  opacity: number;
  sizePx: number;
  introPos: THREE.Vector3;
}

const CAMERA_Z = 12;
const CAMERA_FOV = 60;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV * 0.5));
const OVERVIEW_BAND_PX = 290;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const AUTO_SPIN_AXIS = new THREE.Vector3(
  Math.sin(THREE.MathUtils.degToRad(23)),
  Math.cos(THREE.MathUtils.degToRad(23)),
  0,
).normalize();

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisX = new THREE.Vector3(1, 0, 0);
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qAuto = new THREE.Quaternion();
const _qInvGroup = new THREE.Quaternion();
const _pointerNdc = new THREE.Vector2(-10, -10);

export class GalleryView {
  private container: HTMLElement;
  private cb: GalleryCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private sphereFallback: SphereFallback | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sphereGroup = new THREE.Group();
  private wordmarkMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private planes: PlaneNode[] = [];
  private planeMeshes: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private sharedGeo = new THREE.PlaneGeometry(1, 1);

  private perf = getPerfProfile();
  private loadQueue = new VideoLoadQueue(getPerfProfile().maxConcurrentLoads);
  private locale: Locale = 'fa';
  private theme: ThemeMode = 'dark';
  private isSoftwareGl = false;
  private isTouch = isTouchDevice();
  private reducedMotion = prefersReducedMotion();

  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private active = false;
  private disposed = false;
  private rafId = 0;
  private timers: number[] = [];
  private visibilityTimer = 0;
  private contextLost = false;

  // Layout state
  private radiusX = 250;
  private radiusY = 250;
  private radiusZ = 250;
  private planeSize = 104;
  private centerScalePx = 104 * (120 / 82);

  // Intro state
  private introPhase: 'idle' | 'wordmark' | 'circle' | 'collapse' | 'explode' | 'done' = 'idle';
  private introStarted = false;
  private circleAngleOffset = 0;
  private circleSpinMult = { value: 1 };
  private explodeProgress = { value: 0 };
  private loadedCircleCount = 0;
  private introCounterValue = { value: 1 };
  private circleReadyToProceed = false;
  private introMinTimeMet = false;
  private introTimedOut = false;

  // Spin model
  private velX = 0;
  private velY = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private smoothYaw = 0;
  private smoothPitch = 0;
  private prevSmoothYaw = 0;
  private prevSmoothPitch = 0;
  private hasInteracted = false;

  // Pointer & drag tracking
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
  private pointerInside = false;
  private pointerMoved = false;

  // Hover & zoom state
  private hoveredNode: PlaneNode | null = null;
  private zoomedNode: PlaneNode | null = null;
  private expandFactor = { value: 0 };
  private overviewFactor = { value: 0 };
  private overviewOpen = false;
  private zoomStartPos = new THREE.Vector3();
  private zoomStartScaleX = 1;
  private zoomStartScaleY = 1;

  // Bound listeners
  private onResizeBound = () => this.resize();
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerLeaveBound = () => this.handlePointerLeave();
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };
  private onContextRestoredBound = () => {
    this.contextLost = false;
  };

  constructor(
    container: HTMLElement,
    cb: GalleryCallbacks,
    initialLocale: Locale = 'fa',
    initialTheme: ThemeMode = 'dark',
  ) {
    this.container = container;
    this.cb = cb;
    this.locale = initialLocale;
    this.theme = initialTheme;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, this.vw / Math.max(1, this.vh), 0.1, 100);
    this.camera.position.set(0, 0, CAMERA_Z);

    this.renderer = createSafeWebGLRenderer({
      alpha: true,
      antialias: !this.isTouch,
    });
    if (!this.renderer) {
      this.sphereFallback = new SphereFallback(this.container, this.cb, this.locale);
      return;
    }

    const gl = this.renderer.getContext();
    this.isSoftwareGl = isSoftwareGlContext(gl);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x0c0c0d, 0);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.perf.isLowEndDevice ? 1 : 1.6));
    this.renderer.setSize(this.vw, this.vh);
    this.container.appendChild(this.renderer.domElement);

    this.sphereGroup = new THREE.Group();
    this.scene.add(this.sphereGroup);

    this.computeLayout();
    this.buildPlanes();
    this.bindEvents();

    if (this.reducedMotion) {
      this.setupReducedMotionFinalState();
    } else {
      void this.startIntro();
    }
  }

  private px(v: number): number {
    return v * ((2 * CAMERA_Z * TAN_HALF_FOV) / Math.max(1, this.vh));
  }

  private registerTimer(id: number): number {
    this.timers.push(id);
    return id;
  }

  private computeLayout(): void {
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;

    let baseRadius = 250;
    let basePlane = 104;

    if (this.vw <= 640) {
      basePlane = 72;
      baseRadius = Math.max(96, this.vw * 0.5 - 24 - basePlane * 0.5);
    } else {
      baseRadius = Math.min(325, this.vh * 0.312, this.vw * 0.36);
      basePlane = baseRadius * 0.436;
    }

    this.radiusX = baseRadius;
    this.radiusY = baseRadius;
    this.radiusZ = baseRadius;
    this.planeSize = basePlane;
    this.centerScalePx = this.planeSize * (120 / 82);

    const N = GALLERY_PROJECTS.length;
    const circleRadius = 240 * (this.vw <= 640 ? 0.75 : 1);

    for (let i = 0; i < this.planes.length; i++) {
      const node = this.planes[i];
      const y = i * (2 / N) - 1 + 1 / N;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = GOLDEN_ANGLE * i;
      node.sphereDir.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      node.sphereTarget.set(
        this.px(node.sphereDir.x * this.radiusX),
        this.px(node.sphereDir.y * this.radiusY),
        this.px(node.sphereDir.z * this.radiusZ),
      );

      if (i < 10) {
        const ca = -Math.PI / 2 + (i * (Math.PI * 2)) / 10;
        node.circleAngle = ca;
        node.circleStart.set(
          this.px(Math.cos(ca) * circleRadius),
          this.px(Math.sin(ca) * circleRadius),
          0,
        );
        node.stackPos.set(0, 0, this.px(i * 1.5));
      } else {
        node.circleStart.set(0, 0, 0);
        node.stackPos.set(0, 0, 0);
      }

      if (this.introPhase === 'done' && this.zoomedNode !== node) {
        node.pos.copy(node.sphereTarget);
        node.sizePx = this.planeSize;
      }
    }

    if (this.wordmarkMesh) {
      const wWorld = this.px(90);
      const tex = this.wordmarkMesh.material.map;
      const imgAspect =
        tex && tex.image && tex.image.height ? tex.image.width / tex.image.height : 3.2;
      this.wordmarkMesh.scale.set(wWorld, wWorld / imgAspect, 1);
    }
  }

  private buildPlanes(): void {
    const N = GALLERY_PROJECTS.length;
    for (let i = 0; i < N; i++) {
      const item = GALLERY_PROJECTS[i];
      const video = createPreviewVideo('', 'metadata');
      const material = new THREE.MeshBasicMaterial({
        color: 0x1b1b1d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(this.sharedGeo, material);
      mesh.userData.nodeIndex = i;
      mesh.renderOrder = i;
      this.sphereGroup.add(mesh);

      const node: PlaneNode = {
        index: i,
        item,
        mesh,
        video,
        texture: null,
        disposeTex: null,
        hasFrame: false,
        loadStarted: false,
        aspect: 16 / 9,
        sphereDir: new THREE.Vector3(),
        sphereTarget: new THREE.Vector3(),
        circleStart: new THREE.Vector3(),
        circleAngle: -Math.PI / 2 + (i * (Math.PI * 2)) / 10,
        stackPos: new THREE.Vector3(),
        pos: new THREE.Vector3(),
        opacity: 0,
        sizePx: 0.01,
        introPos: new THREE.Vector3(),
      };

      new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}posters/${item.id}.webp`, still => {
        if (this.disposed || node.hasFrame) { still.dispose(); return; }
        still.colorSpace = THREE.SRGBColorSpace;
        material.color.setHex(0xffffff);
        material.map = still;
        material.needsUpdate = true;
        node.aspect = still.image.width / still.image.height;
        node.disposeTex = () => still.dispose();
        if (node.index < 10 && this.introPhase === 'wordmark') {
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
      }, undefined, () => { if (!this.disposed) void this.startVideoLoad(node); });
      this.planes.push(node);
      this.planeMeshes.push(mesh);
    }

    this.computeLayout();
  }

  private buildWordmark(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const canvas = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, this.perf.isLowEndDevice ? 1 : 1.6);
    const fontSize = 52;
    const ctx = canvas.getContext('2d')!;
    ctx.direction = 'ltr';
    ctx.font = `600 ${fontSize}px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif`;
    const text = 'AMIR AI';
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '9px';
    }
    const metrics = ctx.measureText(text);
    const padX = 28;
    const padY = 16;
    const w = Math.ceil(metrics.width + padX * 2);
    const h = Math.ceil(fontSize * 1.35 + padY * 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    ctx.scale(dpr, dpr);
    ctx.direction = 'ltr';
    ctx.font = `600 ${fontSize}px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif`;
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '9px';
    }
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    if (this.theme === 'light') {
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.9)');
      grad.addColorStop(0.5, '#2563eb');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.9)');
    } else {
      grad.addColorStop(0, 'rgba(215, 215, 212, 0.85)');
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(1, 'rgba(215, 215, 212, 0.85)');
    }
    ctx.fillStyle = grad;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w * 0.5, h * 0.5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(this.sharedGeo, mat);
    const wWorld = this.px(96);
    mesh.scale.set(wWorld, wWorld * (h / w), 1);
    mesh.position.set(0, 0, this.px(30));
    mesh.renderOrder = 40;
    this.scene.add(mesh);
    return mesh;
  }

  private setupReducedMotionFinalState(): void {
    this.introPhase = 'done';
    this.introStarted = true;
    this.hasInteracted = true;
    for (const node of this.planes) {
      node.pos.copy(node.sphereTarget);
      node.opacity = 1;
      node.sizePx = this.planeSize;
      node.mesh.material.opacity = 1;

    }
    this.cb.onSideLabelsState('in');
    this.cb.onCounterUpdate(100, false);
    this.cb.onHintVisible(true);
    this.cb.onRevealDock();
    this.startVisibilityPolling();
  }

  private async startIntro(): Promise<void> {
    if (this.introStarted) return;
    this.introStarted = true;
    this.introPhase = 'wordmark';

    await waitForFonts();
    if (this.disposed) return;

    this.wordmarkMesh = this.buildWordmark();
    gsap.to(this.wordmarkMesh.material, {
      opacity: 1,
      duration: 0.6,
      delay: 0.2,
      ease: 'power2.out',
    });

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

    // Adaptive timeout so intro always progresses cleanly on weak internet
    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        this.introTimedOut = true;
        this.maybeStartCircle();
      }, this.perf.introTimeoutMs),
    );
  }

  private startVideoLoad(node: PlaneNode): Promise<void> {
    if (node.loadStarted || this.disposed) return Promise.resolve();
    node.loadStarted = true;
    const { video } = node;

    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const failTimer = window.setTimeout(done, 7000);

      const onFrameReady = () => {
        window.clearTimeout(failTimer);
        if (this.disposed || node.hasFrame) {
          done();
          return;
        }
        node.hasFrame = true;
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          node.aspect = video.videoWidth / video.videoHeight;
        }
        const smart = createSmartVideoTexture(video);
        smart.texture.repeat.set(1, 1);
        smart.texture.offset.set(0, 0);
        node.disposeTex?.();
        node.texture = smart.texture;
        node.disposeTex = smart.dispose;
        node.mesh.material.color.setHex(0xffffff);
        node.mesh.material.map = smart.texture;
        node.mesh.material.needsUpdate = true;

        void video.play().catch(() => undefined);

        done();
      };

      video.addEventListener('loadeddata', onFrameReady, { once: true });
      video.addEventListener('canplay', onFrameReady, { once: true });
      video.addEventListener('error', () => {
        window.clearTimeout(failTimer);
        done();
      }, { once: true });
      video.addEventListener('loadedmetadata', () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          node.aspect = video.videoWidth / video.videoHeight;
        }
      });
      video.preload = 'auto';
      video.src = node.item.url;
      video.load();
    });
  }

  private maybeStartCircle(): void {
    if (this.introPhase !== 'wordmark') return;
    if (!this.introMinTimeMet) return;
    if (!this.circleReadyToProceed && !this.introTimedOut) return;

    this.introPhase = 'circle';
    this.circleSpinMult.value = 1;
    this.circleAngleOffset = 0;

    // Counter to 100 and slide out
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

    // Bring first 10 planes onto circle
    for (let i = 0; i < 10; i++) {
      const node = this.planes[i];
      node.sizePx = 0.01;
      node.opacity = 0;
      node.mesh.material.opacity = 0;
      const delay = i * 0.045;

      gsap.to(node, {
        opacity: 1,
        duration: 0.52,
        delay,
        ease: 'power3.out',
        onUpdate: () => {
          node.mesh.material.opacity = node.opacity;
        },
      });
      gsap.to(node, {
        sizePx: 70,
        duration: 0.52,
        delay,
        ease: 'back.out(1.7)',
      });
    }

    // Accelerate the orbit before folding into the central stack.
    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        gsap.to(this.circleSpinMult, {
          value: 7.3,
          duration: 0.52,
          ease: 'power2.in',
        });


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

    if (this.wordmarkMesh) {
      gsap.to(this.wordmarkMesh.material, {
        opacity: 0,
        duration: 0.75,
        ease: 'power2.inOut',
        onComplete: () => {
          if (this.wordmarkMesh) {
            this.scene.remove(this.wordmarkMesh);
            this.wordmarkMesh.material.map?.dispose();
            this.wordmarkMesh.material.dispose();
            this.wordmarkMesh = null;
          }
        },
      });
    }

    this.cb.onSideLabelsState('out');

    let longestEnd = 0;
    for (let i = 0; i < 10; i++) {
      const node = this.planes[i];
      node.introPos.copy(node.pos);
      const delay = i * 0.023;
      const end = delay + 0.59;
      if (end > longestEnd) longestEnd = end;

      gsap.to(node.pos, {
        x: node.stackPos.x,
        y: node.stackPos.y,
        z: node.stackPos.z,
        duration: 0.59,
        delay,
        ease: 'power2.inOut',
      });
      gsap.to(node, {
        sizePx: this.centerScalePx,
        duration: 0.59,
        delay,
        ease: 'power2.inOut',
      });
    }

    // Expand the stack into the sphere.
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

    for (let i = 0; i < this.planes.length; i++) {
      const node = this.planes[i];
      node.introPos.copy(i < 10 ? node.stackPos : new THREE.Vector3(0, 0, 0));
      if (i >= 10) {
        node.opacity = 1;
        node.mesh.material.opacity = 1;
        node.sizePx = this.planeSize;
      } else {
        gsap.to(node, {
          sizePx: this.planeSize,
          duration: 1.0,
          ease: 'power3.out',
        });
      }
    }

    gsap.to(this.explodeProgress, {
      value: 1,
      duration: 1.0,
      ease: 'power3.out',
      onComplete: () => {
        this.introPhase = 'done';
        for (const node of this.planes) {
          node.pos.copy(node.sphereTarget);
          node.sizePx = this.planeSize;
          node.opacity = 1;
          node.mesh.material.opacity = 1;
        }
        this.startVisibilityPolling();
      },
    });

    this.cb.onSideLabelsState('in');
    this.cb.onRevealDock();
    this.cb.onHintVisible(true);
  }

  private startVisibilityPolling(): void {
    if (this.visibilityTimer) return;
    this.visibilityTimer = window.setInterval(() => {
      if (!this.active || this.disposed) return;
      if (this.zoomedNode) {
        for (const node of this.planes) {
          if (node === this.zoomedNode) {
            if (node.hasFrame && node.video.paused) {
              void node.video.play().catch(() => undefined);
            }
          } else if (!node.video.paused) {
            node.video.pause();
          }
        }
        return;
      }

      // Rank front-facing nodes by depth Z and respect hardware video decoder budget
      let playingCount = 0;
      const candidates: Array<{ node: PlaneNode; nz: number }> = [];
      for (const node of this.planes) {

        _vecA.copy(node.pos).applyQuaternion(this.sphereGroup.quaternion);
        const len = _vecA.length();
        const nz = len > 0.0001 ? _vecA.z / len : 0;
        candidates.push({ node, nz });
      }
      candidates.sort((a, b) => b.nz - a.nz);

      for (const { node, nz } of candidates) {
        const shouldPauseFar = nz < -0.25;
        const canPlay = !shouldPauseFar && playingCount < this.perf.maxPlayingSphereVideos;
        if (canPlay) {
          playingCount++;
          if (!node.loadStarted) this.loadQueue.enqueue(() => this.startVideoLoad(node));
          if (nz > -0.1 && node.hasFrame && node.video.paused) {
            void node.video.play().catch(() => undefined);
          }
        } else if (!node.video.paused) {
          node.video.pause();
        }
      }
    }, 300);
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const el = this.renderer.domElement;
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    el.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    el.addEventListener('pointerleave', this.onPointerLeaveBound);
    el.addEventListener('wheel', this.onWheelBound, { passive: false });
    el.addEventListener('webglcontextlost', this.onContextLostBound);
    el.addEventListener('webglcontextrestored', this.onContextRestoredBound);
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
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerInside = true;
    this.pointerMoved = true;

    if (!this.zoomedNode && this.renderer) {
      this.renderer.domElement.style.cursor = 'grabbing';
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.active) return;

    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerInside = true;
    this.pointerMoved = true;

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (this.activePointers.size === 2 && !this.zoomedNode) {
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

      if (!this.zoomedNode && this.introPhase === 'done' && this.movePath > 1.5) {
        this.velX += dx * 0.001;
        this.velY += dy * 0.001;
        this.hasInteracted = true;
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.active) return;
    const wasDragging = this.isDragging;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = 0;
    }

    if (!wasDragging) return;
    this.isDragging = false;

    const totalDisp = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (this.introPhase === 'done' && totalDisp < 6 && this.movePath < 10) {
      this.handleClick(e.clientX, e.clientY);
    }

    if (!this.zoomedNode && this.introPhase === 'done') {
      this.updateHoverAndCursor();
    }
  }

  private handlePointerLeave(): void {
    this.pointerInside = false;
    if (this.hoveredNode && !this.zoomedNode) {
      this.hoveredNode = null;
      this.cb.onHoverChange(null);
    }
    this.cb.onCursorLabel(null, this.pointerX, this.pointerY);
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.active || this.introPhase !== 'done' || this.zoomedNode) return;
    e.preventDefault();
    this.velX += e.deltaY * 0.0002;
    this.hasInteracted = true;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.active) return;
    if (e.key === 'Escape' && this.zoomedNode) {
      this.collapseZoom();
    }
  }

  private pickPlane(clientX: number, clientY: number): PlaneNode | null {
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_pointerNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.planeMeshes, false);
    if (!hits.length) return null;

    // Prefer zoomed plane if overlapping
    if (this.zoomedNode) {
      for (const h of hits) {
        if (h.object === this.zoomedNode.mesh) return this.zoomedNode;
      }
      return null;
    }

    const idx = hits[0].object.userData.nodeIndex as number;
    return this.planes[idx] ?? null;
  }

  private handleClick(clientX: number, clientY: number): void {
    const target = this.pickPlane(clientX, clientY);

    if (!this.zoomedNode) {
      if (target) {
        this.openZoom(target);
      }
      return;
    }

    if (target === this.zoomedNode) {
      if (!this.overviewOpen) {
        this.setOverviewOpen(true);
      } else {
        this.setOverviewOpen(false);
      }
    } else {
      this.collapseZoom();
    }
  }

  private openZoom(node: PlaneNode): void {
    void this.startVideoLoad(node);
    this.zoomedNode = node;
    this.overviewOpen = false;
    this.hasInteracted = true;

    // Capture current world position of plane as zoom start
    _vecA.copy(node.pos).applyQuaternion(this.sphereGroup.quaternion);
    this.zoomStartPos.copy(_vecA);
    this.zoomStartScaleX = node.mesh.scale.x;
    this.zoomStartScaleY = node.mesh.scale.y;

    this.cb.onHoverChange(null);
    this.cb.onHintVisible(false);
    this.cb.onOverviewChange(node.item, false);
    this.cb.onZoomedVideoChange?.(node.item, node.video);

    // Move zoomed mesh to scene root for clean camera-aligned centering
    this.scene.add(node.mesh);
    node.mesh.quaternion.identity();
    node.mesh.renderOrder = 100;

    if (node.hasFrame) {
      void node.video.play().catch(() => undefined);
    }

    for (const other of this.planes) {
      if (other !== node && !other.video.paused) {
        other.video.pause();
      }
    }

    gsap.killTweensOf(this.expandFactor);
    gsap.to(this.expandFactor, {
      value: 1,
      duration: 0.8,
      ease: 'power4.out',
    });

    this.updateHoverAndCursor();
  }

  public setOverviewOpen(open: boolean): void {
    if (!this.zoomedNode) return;
    this.overviewOpen = open;
    this.cb.onOverviewChange(this.zoomedNode.item, open);

    gsap.killTweensOf(this.overviewFactor);
    gsap.to(this.overviewFactor, {
      value: open ? 1 : 0,
      duration: 0.8,
      ease: 'power4.out',
    });

    this.updateHoverAndCursor();
  }

  public collapseZoom(): void {
    if (this.sphereFallback) {
      this.sphereFallback.collapseZoom();
      return;
    }
    if (!this.renderer) {
      this.cb.onOverviewChange(null, false);
      this.cb.onZoomedVideoChange?.(null, null);
      return;
    }
    const node = this.zoomedNode;
    if (!node) return;
    this.overviewOpen = false;
    this.cb.onOverviewChange(null, false);
    this.cb.onZoomedVideoChange?.(null, null);
    this.cb.onCursorLabel(null, this.pointerX, this.pointerY);

    gsap.killTweensOf(this.overviewFactor);
    gsap.to(this.overviewFactor, {
      value: 0,
      duration: 0.45,
      ease: 'power3.out',
    });

    gsap.killTweensOf(this.expandFactor);
    gsap.to(this.expandFactor, {
      value: 0,
      duration: 0.65,
      ease: 'power4.out',
      onComplete: () => {
        if (this.disposed) return;
        this.sphereGroup.add(node.mesh);
        node.mesh.renderOrder = node.index;
        node.pos.copy(node.sphereTarget);
        this.zoomedNode = null;
        this.cb.onHintVisible(true);
        this.updateHoverAndCursor();
      },
    });
  }

  private updateHoverAndCursor(): void {
    if (!this.active || this.introPhase !== 'done') return;
    if (!this.pointerInside) {
      this.cb.onCursorLabel(null, this.pointerX, this.pointerY);
      return;
    }

    if (!this.renderer) return;
    const hit = this.pickPlane(this.pointerX, this.pointerY);

    if (this.zoomedNode) {
      const overZoomed = hit === this.zoomedNode;
      this.renderer.domElement.style.cursor = overZoomed ? 'pointer' : 'default';
      if (overZoomed && !this.isTouch) {
        const gc = UI_COPY[this.locale].gallery;
        this.cb.onCursorLabel(this.overviewOpen ? gc.close : gc.inspect, this.pointerX, this.pointerY);
      } else {
        this.cb.onCursorLabel(null, this.pointerX, this.pointerY);
      }
      return;
    }

    this.cb.onCursorLabel(null, this.pointerX, this.pointerY);

    if (hit !== this.hoveredNode) {
      this.hoveredNode = hit;
      this.cb.onHoverChange(hit ? hit.item : null);
    }

    if (this.isDragging) {
      this.renderer.domElement.style.cursor = 'grabbing';
    } else if (hit) {
      this.renderer.domElement.style.cursor = 'pointer';
    } else {
      const distCenter = Math.hypot(this.pointerX - this.vw * 0.5, this.pointerY - this.vh * 0.5);
      this.renderer.domElement.style.cursor = distCenter <= 250 ? 'grab' : 'default';
    }
  }

  private renderFrame = (): void => {
    if (!this.active || this.disposed || !this.renderer) return;

    const gl = this.renderer.getContext();
    if (!this.contextLost && gl && !gl.isContextLost() && this.vw > 0 && this.vh > 0) {
      this.update();
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(gl, this.renderFrame, (id) => {
        this.rafId = id;
      });
    } else {
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  };

  private update(): void {
    // 1. Update circle / explode intro transforms
    if (this.introPhase === 'circle') {
      this.circleAngleOffset += THREE.MathUtils.degToRad(0.5) * this.circleSpinMult.value;
      const circleRadius = 240 * (this.vw <= 640 ? 0.75 : 1);
      for (let i = 0; i < 10; i++) {
        const node = this.planes[i];
        const a = node.circleAngle + this.circleAngleOffset;
        node.pos.set(this.px(Math.cos(a) * circleRadius), this.px(Math.sin(a) * circleRadius), 0);
      }
    } else if (this.introPhase === 'explode') {
      const t = this.explodeProgress.value;
      const overshoot = 1 + 0.1 * Math.sin(Math.PI * t);
      for (const node of this.planes) {
        _vecA.lerpVectors(node.introPos, node.sphereTarget, t);
        node.pos.copy(_vecA).multiplyScalar(overshoot);
      }
    }

    // 2. Sphere spin model
    if (!this.zoomedNode && this.introPhase === 'done') {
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
        _qYaw.setFromAxisAngle(_axisY, dYaw);
        this.sphereGroup.quaternion.premultiply(_qYaw);
      }
      if (Math.abs(dPitch) > 1e-7) {
        _qPitch.setFromAxisAngle(_axisX, dPitch);
        this.sphereGroup.quaternion.premultiply(_qPitch);
      }

      if (!this.hasInteracted && !this.reducedMotion) {
        _qAuto.setFromAxisAngle(AUTO_SPIN_AXIS, 0.001);
        this.sphereGroup.quaternion.premultiply(_qAuto);
      }
      this.sphereGroup.quaternion.normalize();
    }

    // 3. Apply plane transforms & billboarding
    _qInvGroup.copy(this.sphereGroup.quaternion).invert();
    const exp = this.expandFactor.value;
    const ov = this.overviewFactor.value;
    const pushMult = THREE.MathUtils.lerp(1, 1.8, exp);
    const otherAlpha = THREE.MathUtils.lerp(1, 0.1, exp);

    for (const node of this.planes) {
      if (node === this.zoomedNode) {
        const bandPx = OVERVIEW_BAND_PX * ov;
        const availHPx = Math.max(120, this.vh - bandPx);
        let targetHPx = availHPx * 0.7;
        let targetWPx = targetHPx * node.aspect;
        const maxWPx = this.vw <= 640 ? this.vw - 16 : this.vw - 64;
        if (targetWPx > maxWPx) {
          targetWPx = maxWPx;
          targetHPx = targetWPx / node.aspect;
        }

        const targetX = 0;
        const targetY = this.px(bandPx * 0.5);
        const targetZ = this.px(160);

        node.mesh.position.set(
          THREE.MathUtils.lerp(this.zoomStartPos.x, targetX, exp),
          THREE.MathUtils.lerp(this.zoomStartPos.y, targetY, exp),
          THREE.MathUtils.lerp(this.zoomStartPos.z, targetZ, exp),
        );
        node.mesh.scale.set(
          THREE.MathUtils.lerp(this.zoomStartScaleX, this.px(targetWPx), exp),
          THREE.MathUtils.lerp(this.zoomStartScaleY, this.px(targetHPx), exp),
          1,
        );
        node.mesh.material.opacity = 1;
        node.mesh.quaternion.identity();
        continue;
      }

      _vecB.copy(node.pos).multiplyScalar(pushMult);
      node.mesh.position.copy(_vecB);
      node.mesh.quaternion.copy(_qInvGroup);

      const sWorld = this.px(node.sizePx);
      if (node.aspect >= 1) {
        node.mesh.scale.set(sWorld, sWorld / node.aspect, 1);
      } else {
        node.mesh.scale.set(sWorld * node.aspect, sWorld, 1);
      }

      node.mesh.material.opacity = this.introPhase === 'done' ? otherAlpha : node.opacity;
    }

    // 4. Batched raycast on pointermove
    if (this.pointerMoved) {
      this.pointerMoved = false;
      this.updateHoverAndCursor();
    }
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    this.sphereFallback?.setLocale(locale);
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme;
    if (this.wordmarkMesh && this.renderer) {
      const opacity = this.wordmarkMesh.material.opacity;
      const oldMap = this.wordmarkMesh.material.map;
      const oldMat = this.wordmarkMesh.material;
      this.scene.remove(this.wordmarkMesh);
      oldMap?.dispose();
      oldMat.dispose();
      this.wordmarkMesh = this.buildWordmark();
      this.wordmarkMesh.material.opacity = opacity;
    }
  }

  public start(): void {
    if (this.sphereFallback) {
      this.sphereFallback.start();
      return;
    }
    if (this.active || this.disposed || !this.renderer) return;
    this.active = true;
    this.resize();
    if (this.introPhase === 'done') {
      this.startVisibilityPolling();
    }
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  public stop(): void {
    if (this.sphereFallback) {
      this.sphereFallback.stop();
      return;
    }
    this.active = false;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);
    if (this.visibilityTimer) {
      window.clearInterval(this.visibilityTimer);
      this.visibilityTimer = 0;
    }
    for (const node of this.planes) {
      if (!node.video.paused) {
        node.video.pause();
      }
    }
    this.cb.onCursorLabel(null, this.pointerX, this.pointerY);
    this.cb.onZoomedVideoChange?.(null, null);
  }

  public resize(): void {
    if (!this.renderer) return;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.camera.aspect = this.vw / Math.max(1, this.vh);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.vw, this.vh);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.perf.isLowEndDevice ? 1 : 1.6));
    this.computeLayout();
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.loadQueue.clear();
    for (const t of this.timers) window.clearTimeout(t);
    this.timers.length = 0;

    if (this.sphereFallback) {
      this.sphereFallback.dispose();
      this.sphereFallback = null;
      return;
    }

    if (!this.renderer) return;
    const el = this.renderer.domElement;
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    el.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    el.removeEventListener('pointerleave', this.onPointerLeaveBound);
    el.removeEventListener('wheel', this.onWheelBound);
    el.removeEventListener('webglcontextlost', this.onContextLostBound);
    el.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    for (const node of this.planes) {
      node.video.pause();
      node.video.removeAttribute('src');
      node.video.load();
      node.disposeTex?.();
      node.mesh.material.dispose();
    }
    this.sharedGeo.dispose();
    if (this.wordmarkMesh) {
      this.wordmarkMesh.material.map?.dispose();
      this.wordmarkMesh.material.dispose();
    }
    this.renderer.dispose();
    el.remove();
  }
}
