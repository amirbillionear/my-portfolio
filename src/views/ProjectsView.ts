import * as THREE from 'three';
import gsap from 'gsap';
import {
  INDEX_PROJECTS,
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
  supportsHalfFloatRT,
  waitForFonts,
} from '../data/projects';
import { type Locale, UI_COPY, formatDigits, getLocalizedProject } from '../data/i18n';
import type { ThemeMode } from '../data/theme';

export interface ProjectsCallbacks {
  onSelectProject: (item: ProjectItem) => void;
  onViewBubble: (visible: boolean, x: number, y: number) => void;
}

const SCRAMBLE_GLYPHS = '.:·,;_';
const CHIP_PAD_X = 8;
const CHIP_PAD_TOP = 6;
const CHIP_PAD_BOT = 4;
const CHIP_INSET = 8;
const CHIP_RADIUS = 4;

const TILE_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TILE_FRAG = `
  uniform sampler2D uTex;
  uniform sampler2D uTex2;
  uniform float uMix;
  uniform float uReveal;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float sweep = fract(uTime * 0.6);
    float band = smoothstep(0.18, 0.0, abs((vUv.x + vUv.y) * 0.5 - sweep)) * 0.035;
    vec3 skeleton = vec3(0.085 + band);

    vec3 stillCol = texture2D(uTex, vUv).rgb;
    vec3 vidCol = texture2D(uTex2, vUv).rgb;
    vec3 media = mix(stillCol, vidCol, uMix);
    vec3 col = mix(skeleton, media, uReveal);

    gl_FragColor = vec4(col, uOpacity);
  }
`;

const CHIP_FRAG = `
  uniform sampler2D uTex;
  uniform sampler2D uTex2;
  uniform sampler2D uLabel;
  uniform float uMix;
  uniform float uReveal;
  uniform float uOpacity;
  uniform vec2 uTileSize;
  uniform vec2 uChipPos;
  uniform vec2 uChipSize;
  uniform float uRadius;
  varying vec2 vUv;

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + vec2(r);
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec3 sampleTile(vec2 tileUv) {
    vec2 cuv = clamp(tileUv, vec2(0.002), vec2(0.998));
    vec3 s = texture2D(uTex, cuv).rgb;
    vec3 v = texture2D(uTex2, cuv).rgb;
    return mix(s, v, uMix);
  }

  void main() {
    vec2 localPx = vUv * uChipSize;
    float d = sdRoundBox(localPx - uChipSize * 0.5, uChipSize * 0.5, uRadius);
    float mask = 1.0 - smoothstep(-0.75, 0.75, d);
    if (mask <= 0.002) discard;

    // Position inside tile UV (top-left origin mapped to bottom-left GL UV)
    vec2 pxInTile = vec2(uChipPos.x + localPx.x, uTileSize.y - (uChipPos.y + (uChipSize.y - localPx.y)));
    vec2 baseUv = pxInTile / uTileSize;

    // 32-tap golden-angle spiral blur, radius 40px
    vec2 blurRadiusUv = vec2(40.0) / max(uTileSize, vec2(1.0));
    vec3 acc = vec3(0.0);
    float golden = 2.399963229728653;
    for (int i = 0; i < 32; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / 32.0);
      float a = fi * golden;
      vec2 offset = vec2(cos(a), sin(a)) * r * blurRadiusUv;
      acc += sampleTile(baseUv + offset);
    }
    acc /= 32.0;

    vec3 bg = mix(vec3(0.085), acc, uReveal);
    vec3 glass = mix(bg, vec3(0.05), 0.45);
    vec4 lbl = texture2D(uLabel, vUv);
    vec3 finalCol = mix(glass, lbl.rgb, lbl.a);

    gl_FragColor = vec4(finalCol, mask * uOpacity);
  }
`;

const POST_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAG = `
  uniform sampler2D tScene;
  varying vec2 vUv;

  float sag(float t) {
    return 1.0 - sqrt(max(0.0, 1.0 - t * t));
  }

  vec3 linearToSrgb(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  void main() {
    float bandH = 0.08;
    float strength = 1.0;

    float tBot = clamp((bandH - vUv.y) / bandH, 0.0, 1.0);
    float tTop = clamp((vUv.y - (1.0 - bandH)) / bandH, 0.0, 1.0);
    float t = max(tBot, tTop);
    float signDir = tBot > tTop ? 1.0 : -1.0;

    if (t <= 0.0001) {
      vec4 tex = texture2D(tScene, vUv);
      vec3 col = tex.a > 0.001 ? tex.rgb / tex.a : vec3(0.0);
      gl_FragColor = vec4(linearToSrgb(col), tex.a);
      return;
    }

    float distortion = sag(t) * bandH * strength;
    vec2 refrUv = vec2(vUv.x, clamp(vUv.y + signDir * distortion, 0.001, 0.999));

    // 16-sample spectral dispersion along y
    float spread = (t - 0.5) * 0.01 * distortion * 30.0;
    vec3 colSum = vec3(0.0);
    float alphaSum = 0.0;
    vec3 wSum = vec3(0.0);

    for (int i = 0; i < 16; i++) {
      float st = float(i) / 15.0;
      float oy = (st - 0.5) * spread;
      vec2 suv = vec2(refrUv.x, clamp(refrUv.y + oy, 0.001, 0.999));
      vec4 s = texture2D(tScene, suv);

      float wr = smoothstep(0.8, 0.2, st);
      float wg = smoothstep(0.0, 0.5, st) * smoothstep(1.0, 0.5, st);
      float wb = smoothstep(0.2, 0.8, st);
      vec3 w = vec3(wr, wg, wb);

      colSum += s.rgb * w;
      alphaSum += s.a * (wr + wg + wb) / 3.0;
      wSum += w;
    }

    float outAlpha = clamp(alphaSum / max((wSum.r + wSum.g + wSum.b) / 3.0, 0.0001), 0.0, 1.0);
    vec3 outCol = colSum / max(wSum, vec3(0.0001));
    if (outAlpha > 0.001) outCol /= outAlpha;
    gl_FragColor = vec4(linearToSrgb(outCol), outAlpha);
  }
`;

interface TextBlockDef {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  width: number;
  height: number;
}

interface TileNode {
  index: number;
  col: number;
  row: number;
  item: ProjectItem;
  tileMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  chipMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  titleMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  catMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  chipSize: { w: number; h: number };
  baseX: number;
  baseY: number; // negative downward top-left y in world coords
  tileW: number;
  tileH: number;
  introOpacity: number;
  introOffsetY: number;
  mix: number;
  reveal: number;
  loadStarted: boolean;
  hasStill: boolean;
  hasVideo: boolean;
  video: HTMLVideoElement | null;
  stillTex: THREE.Texture | null;
  videoTex: THREE.VideoTexture | null;
  disposeVideoTex: (() => void) | null;
  chipLabelTex: THREE.CanvasTexture;
}

function makeDummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([22, 22, 24, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function scrambleText(target: string, progress: number, seeds: number[]): string {
  if (progress >= 1) return target;
  // Reveal whole Persian words cleanly so cursive ligatures are never broken
  const words = target.split(' ');
  const len = Math.max(1, words.filter(Boolean).length);
  let wordIdx = 0;
  return words
    .map((word) => {
      if (!word) return '';
      const wi = wordIdx++;
      const seed = seeds[wi % seeds.length] ?? 0.5;
      const threshold = 0.7 * (wi / len) + 0.3 * seed;
      if (progress >= threshold) return word;
      const glyphCount = Math.max(2, Math.min(6, Math.round(word.length * 0.65)));
      let g = '';
      for (let i = 0; i < glyphCount; i++) {
        const idx = Math.floor((progress * 13 + seed * 11 + wi + i) * 7) % SCRAMBLE_GLYPHS.length;
        g += SCRAMBLE_GLYPHS[Math.abs(idx)];
      }
      return g;
    })
    .join(' ');
}

export class ProjectsView {
  private container: HTMLElement;
  private cb: ProjectsCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private fallbackEl: HTMLElement | null = null;
  private fallbackObserver: IntersectionObserver | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private postScene!: THREE.Scene;
  private postCamera!: THREE.OrthographicCamera;
  private postMat!: THREE.ShaderMaterial;
  private renderTarget!: THREE.WebGLRenderTarget;
  private contentGroup = new THREE.Group();
  private sharedGeo = new THREE.PlaneGeometry(1, 1);
  private dummyTex = makeDummyTexture();

  private loadQueue = new VideoLoadQueue(getPerfProfile().maxConcurrentLoads);
  private locale: Locale = 'fa';
  private theme: ThemeMode = 'dark';
  private fallbackHeadEl: HTMLHeadingElement | null = null;
  private fallbackFooterEl: HTMLParagraphElement | null = null;
  private fallbackCardRefs: Array<{
    item: ProjectItem;
    idx: number;
    chip: HTMLSpanElement;
    title: HTMLSpanElement;
    cat: HTMLSpanElement;
  }> = [];
  private isSoftwareGl = false;
  private isTouch = isTouchDevice();
  private reducedMotion = prefersReducedMotion();

  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private dpr = 1;
  private pageHeight = 1200;
  private active = false;
  private disposed = false;
  private rafId = 0;
  private elapsed = 0;
  private lastTime = 0;
  private contextLost = false;
  private entranceDone = false;
  private entranceTimer: number | null = null;

  private scrollTarget = 0;
  private scrollCurrent = 0;
  private touchLastY = 0;
  private touchDragging = false;
  private touchVel = 0;
  private downX = 0;
  private downY = 0;
  private movedDist = 0;

  private pointerX = -999;
  private pointerY = -999;
  private pointerInside = false;
  private hoveredTile: TileNode | null = null;
  private centerAutoTile: TileNode | null = null;

  private tiles: TileNode[] = [];
  private headlineBlock: TextBlockDef | null = null;
  private footerBlock: TextBlockDef | null = null;
  private headlineProgress = { value: 0, opacity: 0 };
  private headlineSeedsA: number[] = [];
  private headlineSeedsB: number[] = [];
  private headlineSeedsC: number[] = [];

  private onResizeBound = () => this.resize();
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerLeaveBound = () => this.handlePointerLeave();
  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };
  private onContextRestoredBound = () => {
    this.contextLost = false;
  };

  constructor(
    container: HTMLElement,
    cb: ProjectsCallbacks,
    initialLocale: Locale = 'fa',
    initialTheme: ThemeMode = 'dark',
  ) {
    this.container = container;
    this.cb = cb;
    this.locale = initialLocale;
    this.theme = initialTheme;

    this.renderer = createSafeWebGLRenderer({
      alpha: true,
      antialias: true,
    });
    if (!this.renderer) {
      this.buildFallbackUI();
      return;
    }

    const gl = this.renderer.getContext();
    this.isSoftwareGl = isSoftwareGlContext(gl);
    this.dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.vw, this.vh);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.add(this.contentGroup);

    this.camera = new THREE.PerspectiveCamera(35, this.vw / Math.max(1, this.vh), 10, 10000);
    this.updateCamera();

    this.renderTarget = this.createRenderTarget();

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.renderTarget.texture },
      },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat);
    this.postScene.add(quad);

    // Prepare random seeds for scramble reveal
    const mkSeeds = (n: number) => Array.from({ length: n }, () => Math.random());
    this.headlineSeedsA = mkSeeds(40);
    this.headlineSeedsB = mkSeeds(40);
    this.headlineSeedsC = mkSeeds(40);

    this.bindEvents();
    void this.initScene();
  }

  private buildFallbackUI(): void {
    const wrap = document.createElement('div');
    wrap.className = 'kr-fb-scroll';
    wrap.style.touchAction = 'pan-y';

    const pCopy = UI_COPY[this.locale].projects;
    const head = document.createElement('h1');
    head.className = 'kr-fb-headline';
    head.innerHTML = `<strong>${pCopy.headlineStrong}</strong>${pCopy.headlineRest}`;
    this.fallbackHeadEl = head;
    wrap.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'kr-fb-grid';

    const startCardLoad = (mediaEl: HTMLElement, video: HTMLVideoElement, poster: HTMLCanvasElement, url: string) => {
      if (video.dataset.loaded === '1' || this.disposed) return;
      video.dataset.loaded = '1';

      this.loadQueue.enqueue(
        () =>
          new Promise<void>((resolve) => {
            if (this.disposed) {
              resolve();
              return;
            }
            let settled = false;
            const done = () => {
              if (settled) return;
              settled = true;
              resolve();
            };

            const failTimer = window.setTimeout(done, 7000);

            const captureFrame = () => {
              window.clearTimeout(failTimer);
              if (this.disposed || mediaEl.classList.contains('has-frame')) {
                done();
                return;
              }
              if (video.videoWidth > 0 && video.videoHeight > 0) {
                const sw = 480;
                const sh = Math.max(1, Math.round(sw * (video.videoHeight / video.videoWidth)));
                poster.width = sw;
                poster.height = sh;
                const ctx = poster.getContext('2d');
                if (ctx) {
                  try {
                    ctx.drawImage(video, 0, 0, sw, sh);
                  } catch {
                    // Ignore transient frame draw failure
                  }
                }
              }
              mediaEl.classList.add('has-frame');
              if (!mediaEl.classList.contains('is-playing')) {
                video.pause();
                video.preload = 'metadata';
              }
              done();
            };

            video.addEventListener(
              'loadedmetadata',
              () => {
                const target = Math.min(1.0, (video.duration || 4) * 0.25);
                if (Number.isFinite(target) && target > 0) {
                  video.addEventListener('seeked', captureFrame, { once: true });
                  try {
                    video.currentTime = target;
                    return;
                  } catch {
                    // Fall through to loadeddata
                  }
                }
                if (video.readyState >= 2) captureFrame();
              },
              { once: true },
            );
            video.addEventListener(
              'loadeddata',
              () => {
                if (!mediaEl.classList.contains('has-frame') && video.readyState >= 2) {
                  window.setTimeout(captureFrame, 120);
                }
              },
              { once: true },
            );
            video.addEventListener(
              'error',
              () => {
                window.clearTimeout(failTimer);
                done();
              },
              { once: true },
            );

            video.preload = 'auto';
            video.src = url;
            video.load();
          }),
      );
    };

    const cardLoaders = new Map<Element, () => void>();

    this.fallbackObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                cardLoaders.get(entry.target)?.();
                this.fallbackObserver?.unobserve(entry.target);
              }
            },
            { root: wrap, rootMargin: '300px 0px' },
          )
        : null;

    INDEX_PROJECTS.forEach((item, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'kr-fb-card';

      const media = document.createElement('div');
      media.className = 'kr-fb-media';

      const poster = document.createElement('canvas');
      poster.className = 'kr-fb-poster';
      poster.width = 480;
      poster.height = 270;

      const video = createPreviewVideo('', 'metadata');
      media.appendChild(poster);
      media.appendChild(video);

      const loc = getLocalizedProject(item, this.locale);
      const numStr = formatDigits(String(idx + 1).padStart(2, '0'), this.locale);
      const chip = document.createElement('span');
      chip.className = 'kr-fb-chip';
      chip.textContent = `${numStr}  ${loc.category}`;
      media.appendChild(chip);

      const title = document.createElement('span');
      title.className = 'kr-fb-card-title';
      title.textContent = loc.title;

      const cat = document.createElement('span');
      cat.className = 'kr-fb-card-cat';
      const sep = this.locale === 'fa' ? '، ' : ', ';
      cat.textContent = `${loc.category}${sep}${loc.year}`;

      this.fallbackCardRefs.push({ item, idx, chip, title, cat });

      card.appendChild(media);
      card.appendChild(title);
      card.appendChild(cat);

      const triggerLoad = () => {
        const image = new Image();
        image.onload = () => {
          if (this.disposed) return;
          poster.getContext('2d')?.drawImage(image, 0, 0, poster.width, poster.height);
          media.classList.add('has-frame');
        };
        image.onerror = () => startCardLoad(media, video, poster, item.url);
        image.src = `${import.meta.env.BASE_URL}posters/${item.id}.webp`;
      };
      cardLoaders.set(media, triggerLoad);

      card.addEventListener('pointerenter', (e) => {
        if (video.dataset.loaded !== '1') {
          video.dataset.loaded = '1';
          video.preload = 'auto';
          video.src = item.url;
          video.load();
        }
        media.classList.add('is-playing');
        void video.play().catch(() => undefined);
        this.cb.onViewBubble(true, e.clientX, e.clientY);
      });
      card.addEventListener('pointermove', (e) => {
        this.cb.onViewBubble(true, e.clientX, e.clientY);
      });
      card.addEventListener('pointerleave', (e) => {
        media.classList.remove('is-playing');
        video.pause();
        this.cb.onViewBubble(false, e.clientX, e.clientY);
      });
      card.addEventListener('click', () => {
        // Free hardware/software decoder right before opening Lightbox dual-stream view
        media.classList.remove('is-playing');
        video.pause();
        this.cb.onSelectProject(item);
      });

      grid.appendChild(card);

      if (this.fallbackObserver) {
        this.fallbackObserver.observe(media);
      } else {
        triggerLoad();
      }
    });

    wrap.appendChild(grid);

    const footer = document.createElement('p');
    footer.className = 'kr-fb-footer';
    footer.textContent = UI_COPY[this.locale].projects.footer;
    this.fallbackFooterEl = footer;
    wrap.appendChild(footer);

    this.container.appendChild(wrap);
    this.fallbackEl = wrap;
  }

  private createRenderTarget(): THREE.WebGLRenderTarget {
    const w = Math.max(1, Math.floor(this.vw * this.dpr));
    const h = Math.max(1, Math.floor(this.vh * this.dpr));
    const gl = this.renderer!.getContext();
    const isWebGL2 = this.renderer!.capabilities.isWebGL2;
    const useHalfFloat = supportsHalfFloatRT(gl);
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: isWebGL2 && !this.isSoftwareGl && useHalfFloat ? 4 : 0,
    });
  }

  private updateCamera(): void {
    const dist = this.vh / (2 * Math.tan(THREE.MathUtils.degToRad(35 * 0.5)));
    this.camera.aspect = this.vw / Math.max(1, this.vh);
    this.camera.position.set(this.vw * 0.5, -this.vh * 0.5, dist);
    this.camera.lookAt(this.vw * 0.5, -this.vh * 0.5, 0);
    this.camera.updateProjectionMatrix();
  }

  private async initScene(): Promise<void> {
    await waitForFonts();
    if (this.disposed) return;

    this.buildHeadline();
    this.buildTiles();
    this.buildFooter();
    this.layoutAll();

    if (this.reducedMotion) {
      this.headlineProgress.value = 1;
      this.headlineProgress.opacity = 1;
      this.drawHeadline(1);
      if (this.headlineBlock) this.headlineBlock.mesh.material.opacity = 1;
      for (const tile of this.tiles) {
        tile.introOpacity = 1;
        tile.introOffsetY = 0;
      }
      this.entranceDone = true;
    } else {
      this.runEntrance();
    }

    this.checkLazyLoads();
  }

  private makeTextCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(w * this.dpr));
    canvas.height = Math.max(2, Math.ceil(h * this.dpr));
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    return { canvas, ctx };
  }

  private buildHeadline(): void {
    const h = 64;
    const w = this.vw;
    const { canvas, ctx } = this.makeTextCanvas(w, h);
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
    });

    const mesh = new THREE.Mesh(this.sharedGeo, mat);
    mesh.renderOrder = 20;
    this.contentGroup.add(mesh);

    this.headlineBlock = { canvas, ctx, tex, mesh, width: w, height: h };
    this.drawHeadline(this.reducedMotion ? 1 : 0);
  }

  private drawHeadline(progress: number): void {
    const hb = this.headlineBlock;
    if (!hb) return;
    const { canvas, ctx } = hb;
    const w = this.vw;
    const h = 64;
    if (canvas.width !== Math.max(2, Math.ceil(w * this.dpr)) || canvas.height !== Math.max(2, Math.ceil(h * this.dpr))) {
      canvas.width = Math.max(2, Math.ceil(w * this.dpr));
      canvas.height = Math.max(2, Math.ceil(h * this.dpr));
    }
    hb.width = w;
    hb.height = h;
    hb.mesh.scale.set(w, h, 1);

    const isRtl = this.locale === 'fa';
    const pCopy = UI_COPY[this.locale].projects;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.fillStyle = this.theme === 'light' ? '#0f172a' : '#ededeb';
    ctx.textBaseline = 'middle';

    const isPhone = this.vw <= 640;
    if (isPhone) {
      const line1 = scrambleText(pCopy.headlineMobile1, progress, this.headlineSeedsA);
      const line2 = scrambleText(pCopy.headlineMobile2, progress, this.headlineSeedsB);
      ctx.textAlign = 'center';
      ctx.font = '500 15px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(line1, w * 0.5, 22);
      ctx.font = '400 16px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif';
      ctx.fillText(line2, w * 0.5, 44);
    } else {
      const partA = pCopy.headlineStrong;
      const partB = pCopy.headlineRest;
      ctx.font = '500 16px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif';
      const wA = ctx.measureText(partA).width;
      ctx.font = '400 18px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif';
      const wB = ctx.measureText(partB).width;
      const totalW = wA + wB;

      const sA = scrambleText(partA, progress, this.headlineSeedsA);
      const sB = scrambleText(partB, progress, this.headlineSeedsC);

      if (isRtl) {
        const rightEdge = (w + totalW) * 0.5;
        ctx.textAlign = 'right';
        ctx.font = '500 16px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(sA, rightEdge, h * 0.5);
        ctx.font = '400 18px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif';
        ctx.fillText(sB, rightEdge - wA, h * 0.5 + 0.5);
      } else {
        const leftEdge = (w - totalW) * 0.5;
        ctx.textAlign = 'left';
        ctx.font = '500 16px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(sA, leftEdge, h * 0.5);
        ctx.font = '400 18px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif';
        ctx.fillText(sB, leftEdge + wA, h * 0.5 + 0.5);
      }
    }

    hb.tex.needsUpdate = true;
  }

  private buildTextTexture(
    text: string,
    font: string,
    color: string,
    maxWidth = 600,
    height = 24,
  ): { tex: THREE.CanvasTexture; w: number; h: number } {
    const isRtl = this.locale === 'fa';
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.direction = isRtl ? 'rtl' : 'ltr';
    probe.font = font;
    const measured = Math.min(maxWidth, Math.ceil(probe.measureText(text).width + 12));
    const { canvas, ctx } = this.makeTextCanvas(measured, height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, isRtl ? measured - 2 : 2, height * 0.5 + 0.5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return { tex, w: measured, h: height };
  }

  private buildChipLabelTexture(label: string): { tex: THREE.CanvasTexture; w: number; h: number } {
    const font = '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif';
    const isRtl = this.locale === 'fa';
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.direction = isRtl ? 'rtl' : 'ltr';
    probe.font = font;
    const tw = Math.ceil(probe.measureText(label).width);
    const w = tw + CHIP_PAD_X * 2 + 2;
    const h = 15 + CHIP_PAD_TOP + CHIP_PAD_BOT;

    const { canvas, ctx } = this.makeTextCanvas(w, h);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = font;
    ctx.fillStyle = '#ededeb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w * 0.5, h * 0.5 + 0.5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return { tex, w, h };
  }

  private buildTiles(): void {
    for (let i = 0; i < INDEX_PROJECTS.length; i++) {
      const item = INDEX_PROJECTS[i];
      const loc = getLocalizedProject(item, this.locale);
      const numStr = formatDigits(String(i + 1).padStart(2, '0'), this.locale);
      const chipLabel = `${numStr}  ${loc.category}`;
      const chipData = this.buildChipLabelTexture(chipLabel);

      const tileMat = new THREE.ShaderMaterial({
        uniforms: {
          uTex: { value: this.dummyTex },
          uTex2: { value: this.dummyTex },
          uMix: { value: 0 },
          uReveal: { value: 0 },
          uTime: { value: 0 },
          uOpacity: { value: 0 },
        },
        vertexShader: TILE_VERT,
        fragmentShader: TILE_FRAG,
        transparent: true,
        depthWrite: false,
      });
      const tileMesh = new THREE.Mesh(this.sharedGeo, tileMat);
      tileMesh.renderOrder = 2;
      this.contentGroup.add(tileMesh);

      const chipMat = new THREE.ShaderMaterial({
        uniforms: {
          uTex: { value: this.dummyTex },
          uTex2: { value: this.dummyTex },
          uLabel: { value: chipData.tex },
          uMix: { value: 0 },
          uReveal: { value: 0 },
          uOpacity: { value: 0 },
          uTileSize: { value: new THREE.Vector2(400, 225) },
          uChipPos: { value: new THREE.Vector2(CHIP_INSET, CHIP_INSET) },
          uChipSize: { value: new THREE.Vector2(chipData.w, chipData.h) },
          uRadius: { value: CHIP_RADIUS },
        },
        vertexShader: TILE_VERT,
        fragmentShader: CHIP_FRAG,
        transparent: true,
        depthWrite: false,
      });
      const chipMesh = new THREE.Mesh(this.sharedGeo, chipMat);
      chipMesh.renderOrder = 4;
      this.contentGroup.add(chipMesh);

      const titleInfo = this.buildTextTexture(
        loc.title,
        '600 15px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
        this.theme === 'light' ? '#0f172a' : '#ededeb',
        500,
        22,
      );
      const titleMesh = new THREE.Mesh(
        this.sharedGeo,
        new THREE.MeshBasicMaterial({
          map: titleInfo.tex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      titleMesh.scale.set(titleInfo.w, titleInfo.h, 1);
      titleMesh.userData.w = titleInfo.w;
      titleMesh.userData.h = titleInfo.h;
      titleMesh.renderOrder = 3;
      this.contentGroup.add(titleMesh);

      const sep = this.locale === 'fa' ? '، ' : ', ';
      const catInfo = this.buildTextTexture(
        `${loc.category}${sep}${loc.year}`,
        '500 13px "Studio Sans", "PeydaWeb", system-ui, sans-serif',
        this.theme === 'light' ? '#554d42' : '#b4b1ac',
        500,
        20,
      );
      const catMesh = new THREE.Mesh(
        this.sharedGeo,
        new THREE.MeshBasicMaterial({
          map: catInfo.tex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      catMesh.scale.set(catInfo.w, catInfo.h, 1);
      catMesh.userData.w = catInfo.w;
      catMesh.userData.h = catInfo.h;
      catMesh.renderOrder = 3;
      this.contentGroup.add(catMesh);

      this.tiles.push({
        index: i,
        col: 0,
        row: 0,
        item,
        tileMesh,
        chipMesh,
        titleMesh,
        catMesh,
        chipSize: { w: chipData.w, h: chipData.h },
        baseX: 0,
        baseY: 0,
        tileW: 400,
        tileH: 225,
        introOpacity: 0,
        introOffsetY: this.reducedMotion ? 0 : 60,
        mix: 0,
        reveal: 0,
        loadStarted: false,
        hasStill: false,
        hasVideo: false,
        video: null,
        stillTex: null,
        videoTex: null,
        disposeVideoTex: null,
        chipLabelTex: chipData.tex,
      });
    }
  }

  private buildFooter(): void {
    const h = 36;
    const w = this.vw;
    const { canvas, ctx } = this.makeTextCanvas(w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const mesh = new THREE.Mesh(
      this.sharedGeo,
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
    );
    mesh.renderOrder = 10;
    this.contentGroup.add(mesh);
    this.footerBlock = { canvas, ctx, tex, mesh, width: w, height: h };
    this.drawFooter();
  }

  private drawFooter(): void {
    const fb = this.footerBlock;
    if (!fb) return;
    const w = this.vw;
    const h = 36;
    fb.canvas.width = Math.max(2, Math.ceil(w * this.dpr));
    fb.canvas.height = Math.max(2, Math.ceil(h * this.dpr));
    fb.width = w;
    fb.height = h;
    fb.mesh.scale.set(w, h, 1);

    const isRtl = this.locale === 'fa';
    const pCopy = UI_COPY[this.locale].projects;
    const ctx = fb.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = '500 13px "Studio Sans", "PeydaWeb", system-ui, sans-serif';
    ctx.fillStyle = this.theme === 'light' ? '#554d42' : '#b4b1ac';
    ctx.textBaseline = 'middle';

    if (this.vw <= 640) {
      ctx.textAlign = 'right';
      ctx.fillText(pCopy.footerMobileRight, w - 12, h * 0.5);
      ctx.textAlign = 'left';
      ctx.fillText(pCopy.footerMobileLeft, 12, h * 0.5);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(pCopy.footer, w * 0.5, h * 0.5);
    }
    fb.tex.needsUpdate = true;
  }

  private layoutAll(): void {
    const cols = this.vw > 1024 ? 3 : this.vw > 640 ? 2 : 1;
    const padX = 8;
    const colGap = 8;
    const rowGap = 40;
    const metaHeight = 12 + 18 + 6 + 18; // title below tile + category
    const totalGaps = colGap * (cols - 1);
    const tileW = (this.vw - padX * 2 - totalGaps) / cols;
    const tileH = tileW * (9 / 16);

    const headlineTop = 200;
    const headlineH = 64;
    if (this.headlineBlock) {
      this.drawHeadline(this.headlineProgress.value);
      this.headlineBlock.mesh.position.set(this.vw * 0.5, -(headlineTop + headlineH * 0.5), 0);
    }

    const gridStartY = headlineTop + headlineH + 80;

    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (tileW + colGap);
      const yTop = gridStartY + row * (tileH + metaHeight + rowGap);

      tile.col = col;
      tile.row = row;
      tile.baseX = x;
      tile.baseY = -yTop;
      tile.tileW = tileW;
      tile.tileH = tileH;

      tile.tileMesh.scale.set(tileW, tileH, 1);
      tile.chipMesh.scale.set(tile.chipSize.w, tile.chipSize.h, 1);
      tile.chipMesh.material.uniforms.uTileSize.value.set(tileW, tileH);
    }

    const rows = Math.ceil(this.tiles.length / cols);
    const lastRowBottom = gridStartY + rows * (tileH + metaHeight) + (rows - 1) * rowGap;
    const footerY = lastRowBottom + 240;

    if (this.footerBlock) {
      this.drawFooter();
      this.footerBlock.mesh.position.set(this.vw * 0.5, -(footerY + 18), 0);
    }

    this.pageHeight = Math.max(this.vh, footerY + 120);
    const maxScroll = Math.max(0, this.pageHeight - this.vh);
    this.scrollTarget = THREE.MathUtils.clamp(this.scrollTarget, 0, maxScroll);
    this.scrollCurrent = THREE.MathUtils.clamp(this.scrollCurrent, 0, maxScroll);

    this.applyTileTransforms();
  }

  private applyTileTransforms(): void {
    for (const tile of this.tiles) {
      const oy = tile.introOffsetY;
      const cx = tile.baseX + tile.tileW * 0.5;
      const cy = tile.baseY - tile.tileH * 0.5 - oy;

      tile.tileMesh.position.set(cx, cy, 0);
      tile.tileMesh.material.uniforms.uOpacity.value = tile.introOpacity;
      tile.tileMesh.material.uniforms.uReveal.value = tile.reveal;
      tile.tileMesh.material.uniforms.uMix.value = tile.mix;

      const chipX = tile.baseX + CHIP_INSET + tile.chipSize.w * 0.5;
      const chipY = tile.baseY - CHIP_INSET - tile.chipSize.h * 0.5 - oy;
      tile.chipMesh.position.set(chipX, chipY, 1);
      tile.chipMesh.material.uniforms.uOpacity.value = tile.introOpacity;
      tile.chipMesh.material.uniforms.uReveal.value = tile.reveal;
      tile.chipMesh.material.uniforms.uMix.value = tile.mix;

      const isRtl = this.locale === 'fa';
      const titleW = tile.titleMesh.userData.w as number;
      const titleH = tile.titleMesh.userData.h as number;
      const titleTop = tile.baseY - tile.tileH - 12 - oy;
      const titleX = isRtl ? tile.baseX + tile.tileW - titleW * 0.5 : tile.baseX + titleW * 0.5;
      tile.titleMesh.position.set(titleX, titleTop - titleH * 0.5, 0);
      tile.titleMesh.material.opacity = tile.introOpacity;

      const catW = tile.catMesh.userData.w as number;
      const catH = tile.catMesh.userData.h as number;
      const catTop = titleTop - titleH - 4;
      const catX = isRtl ? tile.baseX + tile.tileW - catW * 0.5 : tile.baseX + catW * 0.5;
      tile.catMesh.position.set(catX, catTop - catH * 0.5, 0);
      tile.catMesh.material.opacity = tile.introOpacity;
    }
  }

  private runEntrance(): void {
    if (this.headlineBlock) {
      gsap.to(this.headlineBlock.mesh.material, {
        opacity: 1,
        duration: 0.3,
        ease: 'power2.out',
      });
    }

    gsap.to(this.headlineProgress, {
      value: 1,
      duration: 1.1,
      ease: 'power2.out',
      onUpdate: () => {
        this.drawHeadline(this.headlineProgress.value);
      },
    });

    let maxDelay = 0;
    for (const tile of this.tiles) {
      const delay = 0.35 + tile.col * 0.08 + tile.row * 0.06;
      if (delay + 1.2 > maxDelay) maxDelay = delay + 1.2;

      gsap.to(tile, {
        introOpacity: 1,
        duration: 0.9,
        delay,
        ease: 'power2.out',
      });
      gsap.to(tile, {
        introOffsetY: 0,
        duration: 1.2,
        delay,
        ease: 'expo.out',
      });
    }

    this.entranceTimer = window.setTimeout(() => {
      this.entranceTimer = null;
      if (!this.disposed) {
        this.entranceDone = true;
      }
    }, maxDelay * 1000);
  }

  private checkLazyLoads(): void {
    const viewTop = this.scrollCurrent;
    const viewBot = this.scrollCurrent + this.vh;
    const loadTop = viewTop - this.vh * 0.6;
    const loadBot = viewBot + this.vh * 1.6;

    for (const tile of this.tiles) {
      if (tile.loadStarted) continue;
      const tileTop = -tile.baseY;
      const tileBot = tileTop + tile.tileH;
      if (tileBot >= loadTop && tileTop <= loadBot) {
        tile.loadStarted = true;
        new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}posters/${tile.item.id}.webp`, texture => {
          if (this.disposed || tile.hasStill) { texture.dispose(); return; }
          texture.colorSpace = THREE.SRGBColorSpace;
          tile.stillTex = texture;
          tile.hasStill = true;
          tile.tileMesh.material.uniforms.uTex.value = texture;
          tile.chipMesh.material.uniforms.uTex.value = texture;
          gsap.to(tile, {reveal: 1, duration: 0.35, ease: 'power2.out'});
        }, undefined, () => {
          if (!this.disposed && !tile.video) void this.startTileLoad(tile);
        });
      }
    }
  }

  private startTileLoad(tile: TileNode): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const failTimer = window.setTimeout(done, 8000);
      const video = createPreviewVideo(tile.item.url, 'auto');
      tile.video = video;

      const captureStill = () => {
        window.clearTimeout(failTimer);
        if (this.disposed || tile.hasVideo) {
          done();
          return;
        }
        if (video.videoWidth === 0 || video.videoHeight === 0) {
          done();
          return;
        }

        const sw = 480;
        const sh = Math.round(sw * (video.videoHeight / video.videoWidth));
        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(video, 0, 0, sw, sh);

        const stillTex = new THREE.CanvasTexture(canvas);
        stillTex.colorSpace = THREE.SRGBColorSpace;
        stillTex.minFilter = THREE.LinearFilter;
        stillTex.magFilter = THREE.LinearFilter;
        stillTex.generateMipmaps = false;

        const smart = createSmartVideoTexture(video);

        tile.stillTex?.dispose();
        tile.stillTex = stillTex;
        tile.videoTex = smart.texture;
        tile.disposeVideoTex = smart.dispose;
        tile.hasStill = true;
        tile.hasVideo = true;

        tile.tileMesh.material.uniforms.uTex.value = stillTex;
        tile.tileMesh.material.uniforms.uTex2.value = smart.texture;
        tile.chipMesh.material.uniforms.uTex.value = stillTex;
        tile.chipMesh.material.uniforms.uTex2.value = smart.texture;

        gsap.to(tile, {
          reveal: 1,
          duration: 0.8,
          ease: 'power2.out',
        });

        // Release aggressive buffering once still frame is captured; hover/focus resumes smoothly
        if (this.hoveredTile === tile || this.centerAutoTile === tile) {
          this.activateTileVideo(tile);
        } else {
          video.pause();
          video.preload = 'metadata';
        }
        done();
      };

      const onLoadedMeta = () => {
        const target = Math.min(1.2, (video.duration || 4) * 0.3);
        if (Number.isFinite(target) && target > 0) {
          video.addEventListener('seeked', captureStill, { once: true });
          try {
            video.currentTime = target;
          } catch {
            captureStill();
          }
        } else {
          captureStill();
        }
      };

      video.addEventListener('loadedmetadata', onLoadedMeta, { once: true });
      video.addEventListener('error', () => {
        window.clearTimeout(failTimer);
        done();
      }, { once: true });
      video.addEventListener('loadeddata', () => {
        if (!tile.hasVideo && video.readyState >= 2) {
          window.setTimeout(() => captureStill(), 250);
        }
      }, { once: true });
      video.load();
    });
  }

  private activateTileVideo(tile: TileNode): void {
    if (!tile.video) void this.startTileLoad(tile);
    if (!tile.hasVideo || !tile.video) return;
    void tile.video.play().catch(() => undefined);
    gsap.killTweensOf(tile, 'mix');
    gsap.to(tile, {
      mix: 1,
      duration: 0.45,
      ease: 'power2.out',
    });
  }

  private deactivateTileVideo(tile: TileNode): void {
    gsap.killTweensOf(tile, 'mix');
    gsap.to(tile, {
      mix: 0,
      duration: 0.45,
      ease: 'power2.out',
      onComplete: () => {
        if (this.hoveredTile !== tile && this.centerAutoTile !== tile && tile.video) {
          tile.video.pause();
        }
      },
    });
  }

  private hitTestTile(clientX: number, clientY: number): TileNode | null {
    const docY = clientY + this.scrollCurrent;
    for (const tile of this.tiles) {
      const top = -tile.baseY + tile.introOffsetY;
      const bot = top + tile.tileH;
      if (clientX >= tile.baseX && clientX <= tile.baseX + tile.tileW && docY >= top && docY <= bot) {
        return tile;
      }
    }
    return null;
  }

  private updateHoverState(): void {
    if (!this.active || !this.renderer) return;

    if (this.isTouch || this.vw <= 1024) {
      this.cb.onViewBubble(false, this.pointerX, this.pointerY);
      this.renderer.domElement.style.cursor = 'default';
      // Auto-play tile nearest to vertical center
      const centerY = this.scrollCurrent + this.vh * 0.5;
      let best: TileNode | null = null;
      let bestDist = Infinity;
      for (const tile of this.tiles) {
        const tileCenter = -tile.baseY + tile.tileH * 0.5;
        const d = Math.abs(tileCenter - centerY);
        if (d < bestDist) {
          bestDist = d;
          best = tile;
        }
      }
      if (best !== this.centerAutoTile) {
        if (this.centerAutoTile) this.deactivateTileVideo(this.centerAutoTile);
        this.centerAutoTile = best;
        if (best) this.activateTileVideo(best);
      }
      return;
    }

    if (this.centerAutoTile) {
      this.deactivateTileVideo(this.centerAutoTile);
      this.centerAutoTile = null;
    }

    if (!this.pointerInside) {
      if (this.hoveredTile) {
        this.deactivateTileVideo(this.hoveredTile);
        this.hoveredTile = null;
      }
      this.cb.onViewBubble(false, this.pointerX, this.pointerY);
      this.renderer.domElement.style.cursor = 'default';
      return;
    }

    const hit = this.hitTestTile(this.pointerX, this.pointerY);
    if (hit !== this.hoveredTile) {
      if (this.hoveredTile) this.deactivateTileVideo(this.hoveredTile);
      this.hoveredTile = hit;
      if (hit) this.activateTileVideo(hit);
    }

    if (hit) {
      this.renderer.domElement.style.cursor = 'pointer';
      this.cb.onViewBubble(true, this.pointerX, this.pointerY);
    } else {
      this.renderer.domElement.style.cursor = 'default';
      this.cb.onViewBubble(false, this.pointerX, this.pointerY);
    }
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const el = this.renderer.domElement;
    window.addEventListener('resize', this.onResizeBound);
    el.addEventListener('wheel', this.onWheelBound, { passive: false });
    el.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    el.addEventListener('pointerleave', this.onPointerLeaveBound);
    el.addEventListener('webglcontextlost', this.onContextLostBound);
    el.addEventListener('webglcontextrestored', this.onContextRestoredBound);
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.active) return;
    e.preventDefault();
    const maxScroll = Math.max(0, this.pageHeight - this.vh);
    this.scrollTarget = THREE.MathUtils.clamp(this.scrollTarget + e.deltaY, 0, maxScroll);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.active) return;
    this.touchDragging = true;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.touchLastY = e.clientY;
    this.touchVel = 0;
    this.movedDist = 0;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerInside = true;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.active) return;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerInside = true;

    if (this.touchDragging) {
      const dy = this.touchLastY - e.clientY;
      this.movedDist += Math.abs(dy) + Math.abs(e.clientX - this.downX) * 0.05;
      this.touchLastY = e.clientY;
      if (e.pointerType === 'touch' || this.isTouch) {
        const maxScroll = Math.max(0, this.pageHeight - this.vh);
        this.scrollTarget = THREE.MathUtils.clamp(this.scrollTarget + dy, 0, maxScroll);
        this.touchVel = dy;
      }
    }

    this.updateHoverState();
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.active || !this.touchDragging) return;
    this.touchDragging = false;
    const disp = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (disp < 8 && this.movedDist < 12) {
      const hit = this.hitTestTile(e.clientX, e.clientY);
      if (hit) {
        // Pause background grid tiles immediately before Lightbox opens dual streams
        for (const tile of this.tiles) {
          if (tile.video && !tile.video.paused) {
            tile.video.pause();
          }
        }
        this.cb.onSelectProject(hit.item);
      }
    }
  }

  private handlePointerLeave(): void {
    this.pointerInside = false;
    this.updateHoverState();
  }

  private renderFrame = (now = performance.now()): void => {
    if (!this.active || this.disposed || !this.renderer) return;

    const dt = this.lastTime ? Math.min(0.05, (now - this.lastTime) / 1000) : 0.016;
    this.lastTime = now;
    this.elapsed += dt;

    const gl = this.renderer.getContext();
    if (!this.contextLost && gl && !gl.isContextLost() && this.vw > 0 && this.vh > 0) {
      this.update();

      // Pass 1: Render scene into multisampled render target
      this.renderer.setRenderTarget(this.renderTarget);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);

      // Pass 2: Fullscreen glass-lens refraction & spectral dispersion pass
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(gl, () => this.renderFrame(performance.now()), (id) => {
        this.rafId = id;
      });
    } else {
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  };

  private update(): void {
    const maxScroll = Math.max(0, this.pageHeight - this.vh);

    if (!this.touchDragging && Math.abs(this.touchVel) > 0.05) {
      this.scrollTarget = THREE.MathUtils.clamp(this.scrollTarget + this.touchVel, 0, maxScroll);
      this.touchVel *= 0.95;
    } else if (!this.touchDragging) {
      this.touchVel = 0;
    }

    this.scrollCurrent += (this.scrollTarget - this.scrollCurrent) * 0.12;
    this.contentGroup.position.y = this.scrollCurrent;

    for (const tile of this.tiles) {
      tile.tileMesh.material.uniforms.uTime.value = this.elapsed;
    }

    if (!this.entranceDone) {
      this.applyTileTransforms();
    } else {
      for (const tile of this.tiles) {
        tile.tileMesh.material.uniforms.uReveal.value = tile.reveal;
        tile.tileMesh.material.uniforms.uMix.value = tile.mix;
        tile.chipMesh.material.uniforms.uReveal.value = tile.reveal;
        tile.chipMesh.material.uniforms.uMix.value = tile.mix;
      }
    }

    this.checkLazyLoads();

    if (this.isTouch || this.vw <= 1024) {
      this.updateHoverState();
    }
  }

  public setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    const pCopy = UI_COPY[locale].projects;
    const sep = locale === 'fa' ? '، ' : ', ';

    // Fallback DOM update
    if (this.fallbackHeadEl) {
      this.fallbackHeadEl.innerHTML = `<strong>${pCopy.headlineStrong}</strong>${pCopy.headlineRest}`;
    }
    if (this.fallbackFooterEl) {
      this.fallbackFooterEl.textContent = pCopy.footer;
    }
    for (const ref of this.fallbackCardRefs) {
      const loc = getLocalizedProject(ref.item, locale);
      const numStr = formatDigits(String(ref.idx + 1).padStart(2, '0'), locale);
      ref.chip.textContent = `${numStr}  ${loc.category}`;
      ref.title.textContent = loc.title;
      ref.cat.textContent = `${loc.category}${sep}${loc.year}`;
    }

    if (!this.renderer) return;

    // WebGL redraw without touching loaded video buffers or scroll position
    this.headlineProgress.value = 0;
    this.drawHeadline(0);
    gsap.killTweensOf(this.headlineProgress);
    gsap.to(this.headlineProgress, {
      value: 1,
      duration: this.reducedMotion ? 0 : 0.85,
      ease: 'power2.out',
      onUpdate: () => this.drawHeadline(this.headlineProgress.value),
    });

    for (const tile of this.tiles) {
      const loc = getLocalizedProject(tile.item, locale);
      const numStr = formatDigits(String(tile.index + 1).padStart(2, '0'), locale);
      const chipData = this.buildChipLabelTexture(`${numStr}  ${loc.category}`);
      tile.chipLabelTex.dispose();
      tile.chipLabelTex = chipData.tex;
      tile.chipSize = { w: chipData.w, h: chipData.h };
      tile.chipMesh.material.uniforms.uLabel.value = chipData.tex;
      tile.chipMesh.material.uniforms.uChipSize.value.set(chipData.w, chipData.h);
      tile.chipMesh.scale.set(chipData.w, chipData.h, 1);

      const titleInfo = this.buildTextTexture(
        loc.title,
        '600 15px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
        this.theme === 'light' ? '#0f172a' : '#ededeb',
        500,
        22,
      );
      tile.titleMesh.material.map?.dispose();
      tile.titleMesh.material.map = titleInfo.tex;
      tile.titleMesh.material.needsUpdate = true;
      tile.titleMesh.scale.set(titleInfo.w, titleInfo.h, 1);
      tile.titleMesh.userData.w = titleInfo.w;
      tile.titleMesh.userData.h = titleInfo.h;

      const catInfo = this.buildTextTexture(
        `${loc.category}${sep}${loc.year}`,
        '500 13px "Studio Sans", "PeydaWeb", system-ui, sans-serif',
        this.theme === 'light' ? '#554d42' : '#b4b1ac',
        500,
        20,
      );
      tile.catMesh.material.map?.dispose();
      tile.catMesh.material.map = catInfo.tex;
      tile.catMesh.material.needsUpdate = true;
      tile.catMesh.scale.set(catInfo.w, catInfo.h, 1);
      tile.catMesh.userData.w = catInfo.w;
      tile.catMesh.userData.h = catInfo.h;
    }

    this.drawFooter();
    this.applyTileTransforms();
  }

  public setTheme(theme: ThemeMode): void {
    if (this.theme === theme) return;
    this.theme = theme;
    if (!this.renderer) return;

    this.drawHeadline(this.headlineProgress.value);
    const sep = this.locale === 'fa' ? '، ' : ', ';
    const inkColor = theme === 'light' ? '#0f172a' : '#ededeb';
    const muteColor = theme === 'light' ? '#554d42' : '#b4b1ac';

    for (const tile of this.tiles) {
      const loc = getLocalizedProject(tile.item, this.locale);
      const titleInfo = this.buildTextTexture(
        loc.title,
        '600 15px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
        inkColor,
        500,
        22,
      );
      tile.titleMesh.material.map?.dispose();
      tile.titleMesh.material.map = titleInfo.tex;
      tile.titleMesh.material.needsUpdate = true;
      tile.titleMesh.scale.set(titleInfo.w, titleInfo.h, 1);
      tile.titleMesh.userData.w = titleInfo.w;
      tile.titleMesh.userData.h = titleInfo.h;

      const catInfo = this.buildTextTexture(
        `${loc.category}${sep}${loc.year}`,
        '500 13px "Studio Sans", "PeydaWeb", system-ui, sans-serif',
        muteColor,
        500,
        20,
      );
      tile.catMesh.material.map?.dispose();
      tile.catMesh.material.map = catInfo.tex;
      tile.catMesh.material.needsUpdate = true;
      tile.catMesh.scale.set(catInfo.w, catInfo.h, 1);
      tile.catMesh.userData.w = catInfo.w;
      tile.catMesh.userData.h = catInfo.h;
    }

    this.drawFooter();
    this.applyTileTransforms();
  }

  public start(): void {
    if (this.active || this.disposed || !this.renderer) return;
    this.active = true;
    this.lastTime = 0;
    this.resize();
    this.checkLazyLoads();
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  public stop(): void {
    this.active = false;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);
    this.cb.onViewBubble(false, this.pointerX, this.pointerY);
    for (const tile of this.tiles) {
      if (tile.video && !tile.video.paused) {
        tile.video.pause();
      }
    }
  }

  public resize(): void {
    if (!this.renderer) return;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.vw, this.vh);
    this.updateCamera();

    this.renderTarget.dispose();
    this.renderTarget = this.createRenderTarget();
    this.postMat.uniforms.tScene.value = this.renderTarget.texture;

    if (this.tiles.length > 0) {
      this.layoutAll();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.loadQueue.clear();
    if (this.entranceTimer !== null) {
      window.clearTimeout(this.entranceTimer);
      this.entranceTimer = null;
    }

    if (this.fallbackObserver) {
      this.fallbackObserver.disconnect();
      this.fallbackObserver = null;
    }

    if (this.fallbackEl) {
      this.fallbackEl.querySelectorAll('video').forEach((v) => {
        v.pause();
        v.removeAttribute('src');
        v.load();
      });
      this.fallbackEl.remove();
      this.fallbackEl = null;
    }

    if (!this.renderer) {
      this.sharedGeo.dispose();
      this.dummyTex.dispose();
      return;
    }

    const el = this.renderer.domElement;
    window.removeEventListener('resize', this.onResizeBound);
    el.removeEventListener('wheel', this.onWheelBound);
    el.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    el.removeEventListener('pointerleave', this.onPointerLeaveBound);
    el.removeEventListener('webglcontextlost', this.onContextLostBound);
    el.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    for (const tile of this.tiles) {
      if (tile.video) {
        tile.video.pause();
        tile.video.removeAttribute('src');
        tile.video.load();
      }
      tile.stillTex?.dispose();
      if (tile.disposeVideoTex) {
        tile.disposeVideoTex();
        tile.disposeVideoTex = null;
      } else {
        tile.videoTex?.dispose();
      }
      tile.chipLabelTex.dispose();
      tile.tileMesh.material.dispose();
      tile.chipMesh.material.dispose();
      tile.titleMesh.material.map?.dispose();
      tile.titleMesh.material.dispose();
      tile.catMesh.material.map?.dispose();
      tile.catMesh.material.dispose();
    }
    this.headlineBlock?.tex.dispose();
    this.headlineBlock?.mesh.material.dispose();
    this.footerBlock?.tex.dispose();
    this.footerBlock?.mesh.material.dispose();
    this.sharedGeo.dispose();
    this.dummyTex.dispose();
    this.renderTarget.dispose();
    this.postMat.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
