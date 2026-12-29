import * as THREE from 'three';
import gsap from 'gsap';
import {
  createSafeWebGLRenderer,
  isSoftwareGlContext,
  isTouchDevice,
  prefersReducedMotion,
  scheduleAfterDraw,
  supportsHalfFloatRT,
  waitForFonts,
} from '../data/projects';
import { type Locale, UI_COPY } from '../data/i18n';
import type { ThemeMode } from '../data/theme';

export interface AboutCallbacks {
  onNavigateProjects: () => void;
  onScrollHintState: (state: 'hidden' | 'show' | 'fade') => void;
}

const CAMERA_Z = 13;
const CAMERA_FOV = 45;
const BOT_Z = -1;
const TEXT_Z = -8;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV * 0.5));
const DIST_TEXT = CAMERA_Z - TEXT_Z; // 21
const DIST_BOT = CAMERA_Z - BOT_Z; // 14

const REVEAL_BAND = 0.97;
const LIQUID_NOISE_AMP = 0.95;

const BOT_COMMON_GLSL = `
varying vec3 vBotWorldPos;
varying vec3 vBotLocalPos;
uniform float uReveal;
uniform float uBboxMinY;
uniform float uBboxMaxY;
uniform float uBand;
uniform float uNoiseAmp;
uniform float uTime;
uniform vec3 uHitPoint;
uniform float uHover;

float krHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float krNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(krHash(i + vec3(0,0,0)), krHash(i + vec3(1,0,0)), f.x),
        mix(krHash(i + vec3(0,1,0)), krHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(krHash(i + vec3(0,0,1)), krHash(i + vec3(1,0,1)), f.x),
        mix(krHash(i + vec3(0,1,1)), krHash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
`;

const LENS_VERT = `
  varying vec2 vLocal;
  void main() {
    vLocal = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LENS_FRAG = `
  uniform sampler2D tBg;
  uniform vec2 uResolution;
  uniform vec2 uCenterUv;
  uniform float uRadiusUv;
  uniform float uAspect;
  uniform float uDissolve;
  varying vec2 vLocal;

  void main() {
    float nd = length(vLocal);
    if (nd > 1.0) discard;

    float lightFade = 1.0 - smoothstep(0.0, 0.6, uDissolve);
    float distFade = 1.0 - smoothstep(0.0, 0.8, uDissolve);
    float alphaFade = 1.0 - smoothstep(0.8, 1.0, uDissolve);

    vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    vec2 toFrag = screenUv - uCenterUv;
    vec2 dirNorm = length(toFrag) > 0.0001 ? normalize(toFrag) : vec2(0.0);

    // Zoom pull toward center: 0.5 * 0.30 * nd^2
    float zoomPull = 0.5 * 0.30 * nd * nd;
    // Rim inward pull starting at nd 0.85
    float rimPull = smoothstep(0.85, 1.0, nd) * 0.2344;
    float totalPull = (zoomPull + rimPull) * distFade;
    vec2 baseUv = screenUv - toFrag * totalPull;

    // Chromatic dispersion from nd 0.6, 8 samples, Gaussian weights
    float dispMask = smoothstep(0.6, 1.0, nd) * distFade;
    float dispAmt = 1.64 * 0.004 * dispMask;

    vec3 bgSum = vec3(0.0);
    float bgASum = 0.0;
    vec3 wSum = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float t = float(i) / 7.0;
      float off = (t - 0.5) * 2.0 * dispAmt;
      vec2 suv = clamp(baseUv + dirNorm * off, vec2(0.001), vec2(0.999));
      vec4 s = texture2D(tBg, suv);

      float dr = (t - 0.18) / 0.28;
      float dg = (t - 0.50) / 0.26;
      float db = (t - 0.82) / 0.28;
      vec3 w = vec3(exp(-(dr * dr)), exp(-(dg * dg)), exp(-(db * db)));

      bgSum += s.rgb * w;
      bgASum += s.a * (w.r + w.g + w.b) / 3.0;
      wSum += w;
    }
    vec3 col = bgSum / max(wSum, vec3(0.0001));
    float bgA = clamp(bgASum / max((wSum.r + wSum.g + wSum.b) / 3.0, 0.0001), 0.0, 1.0);

    // White nova Gaussian center
    float novaSigma = 4.0 * 11.0 * 0.003;
    float novaInt = 0.285 * (11.0 / 17.0) * 1.15;
    float dn = nd / max(novaSigma, 0.001);
    float nova = exp(-(dn * dn)) * novaInt;

    // Blue #252ba7 ring at radius 0.49, width 0.08
    vec3 blueCol = vec3(0.145, 0.169, 0.655);
    float ringD = abs(nd - 0.49);
    float dRingM = ringD / 0.08;
    float dRingA = ringD / 0.24;
    float ringMain = exp(-(dRingM * dRingM)) * (0.9 * (11.0 / 17.0) * 1.8);
    float ringAura = exp(-(dRingA * dRingA)) * 0.22;

    // Thin white rim at 0.483
    float dWhite = (nd - 0.483) / 0.012;
    float whiteRim = exp(-(dWhite * dWhite)) * 0.55;

    // Edge ring at 0.478 (width 0.06, softness 1, intensity 1.053, #252ba7)
    float dEdge = (nd - 0.478) / 0.06;
    float edgeRing = exp(-(dEdge * dEdge)) * 1.053;

    vec3 light = vec3(nova + whiteRim) + blueCol * (ringMain + ringAura + edgeRing);
    vec3 lit = light * lightFade;
    col += lit;

    float edgeAlpha = 1.0 - smoothstep(0.95, 1.0, nd);
    float outAlpha = clamp(max(bgA, length(lit) * 1.45), 0.0, 1.0);
    gl_FragColor = vec4(col, outAlpha * edgeAlpha * alphaFade);
  }
`;

interface LineNode {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  dimMesh?: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  widthPx: number;
  heightPx: number;
  textLeftPx: number;
  textWidthPx: number;
  baseCenterYOffsetPx: number; // relative to block top (0 downward negative)
  blockTopYWorld: number;
  baseCenterYWorld: number;
  shift: number;
  action?: 'mailto' | 'projects';
  hovered?: boolean;
  dimOpacity?: number;
}

interface TrackBlock {
  kind: 'top' | 'bottom';
  baseXWorld: number; // center X on track before wrap
  widthPx: number;
  heightPx: number;
  lines: LineNode[];
  orderedLines: LineNode[]; // pre-sorted inside-out to avoid per-frame allocations
}

interface SharedBotUniforms {
  uReveal: { value: number };
  uBboxMinY: { value: number };
  uBboxMaxY: { value: number };
  uBand: { value: number };
  uNoiseAmp: { value: number };
  uTime: { value: number };
  uHitPoint: { value: THREE.Vector3 };
  uHover: { value: number };
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hitTmp = new THREE.Vector3();

function wrapTrackX(x: number, L: number): number {
  const half = L * 0.5;
  let m = (x + half) % L;
  if (m < 0) m += L;
  return m - half;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export class AboutView {
  private container: HTMLElement;
  private cb: AboutCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private fallbackEl: HTMLElement | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bgTarget!: THREE.WebGLRenderTarget;

  private botGroup = new THREE.Group();
  private botPivot = new THREE.Group();
  private haloMesh: THREE.Mesh | null = null;
  private leftEye: THREE.Mesh | null = null;
  private rightEye: THREE.Mesh | null = null;
  private botMeshes: THREE.Mesh[] = [];
  private lensDisc!: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private textGroup = new THREE.Group();
  private headlineGroup = new THREE.Group();
  private sharedGeo = new THREE.PlaneGeometry(1, 1);

  private botUniforms: SharedBotUniforms = {
    uReveal: { value: 0 },
    uBboxMinY: { value: -1.35 },
    uBboxMaxY: { value: 1.5 },
    uBand: { value: REVEAL_BAND },
    uNoiseAmp: { value: LIQUID_NOISE_AMP },
    uTime: { value: 0 },
    uHitPoint: { value: new THREE.Vector3(0, 0, 1) },
    uHover: { value: 0 },
  };

  private locale: Locale = 'fa';
  private theme: ThemeMode = 'dark';
  private isSoftwareGl = false;
  private isTouch = isTouchDevice();
  private reducedMotion = prefersReducedMotion();

  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private dpr = 1;
  private active = false;
  private disposed = false;
  private visited = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private contextLost = false;
  private timers: number[] = [];
  private resizeTimer: number | null = null;

  // Bot kinematics
  private botBaseHeight = 2.8;
  private targetRotX = -0.62;
  private targetRotY = 0.59;
  private targetRotZ = 0.2;
  private curRotX = -0.62;
  private curRotY = 0.59;
  private curRotZ = 0.2;
  private hitOffsetRot = { x: 0, y: 0, z: 0 };
  private shakeOffsetY = { value: 0 };
  private hasMovedMouse = false;
  private floatPhase = 0;
  private floatSpeed = { value: 1 };
  private floatAmp = { value: 1 };
  private eyeScaleY = { value: 1 };
  private sleeping = false;
  private lastActivityTime = performance.now();
  private blinkTimer = 0;
  private hoverTarget = 0;
  private revealValue = { value: 0 };
  private lensActive = false;
  private lensScale = { value: 0 };
  private lensDissolve = { value: 0 };
  private lensDissolveStarted = false;
  private hitCounter = 0;

  // Text & track state
  private trackLength = 100;
  private trackBlocks: TrackBlock[] = [];
  private headlineCenterX = 0;
  private scrollTarget = 0;
  private scrollCurrent = 0;
  private touchDragging = false;
  private touchLastX = 0;
  private touchLastY = 0;
  private touchVel = 0;
  private scrolledOnce = false;
  private hintShown = false;

  // Headline Northfold link hit rect (px relative to center)
  private northfoldRect = { x: 0, y: 0, w: 0, h: 0 };
  private northfoldDimMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private northfoldDim = { value: 0 };
  private northfoldHovered = false;

  private pointerX = -999;
  private pointerY = -999;
  private pointerMoved = false;
  private downX = 0;
  private downY = 0;
  private pointerMovedDist = 0;

  private onResizeBound = () => this.resize();
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private onKeyDownBound = () => this.registerActivity();
  private onTouchStartBound = () => this.registerActivity();
  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };
  private onContextRestoredBound = () => {
    this.contextLost = false;
  };

  constructor(
    container: HTMLElement,
    cb: AboutCallbacks,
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

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, this.vw / Math.max(1, this.vh), 0.1, 100);
    this.camera.position.set(0, 0, CAMERA_Z);

    this.bgTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(this.vw * this.dpr)),
      Math.max(1, Math.floor(this.vh * this.dpr)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: supportsHalfFloatRT(gl) ? THREE.HalfFloatType : THREE.UnsignedByteType,
      },
    );

    if (this.isTouch) {
      this.targetRotX = 0;
      this.targetRotY = 0;
      this.targetRotZ = 0;
      this.curRotX = 0;
      this.curRotY = 0;
      this.curRotZ = 0;
    }

    this.buildEnvironment();
    this.buildBot();
    this.lensDisc = this.buildLensDisc();

    this.scene.add(this.textGroup);
    this.textGroup.add(this.headlineGroup);

    this.bindEvents();
    void this.buildTextScene();
    this.scheduleNextBlink();
  }

  private populateFallbackUI(wrap: HTMLElement): void {
    const aCopy = UI_COPY[this.locale].about;
    wrap.innerHTML = '';

    const hero = document.createElement('div');
    hero.className = 'kr-fb-about-hero';
    const h1 = document.createElement('h1');
    h1.className = 'kr-fb-about-title';
    aCopy.headlineLines.forEach((line, idx) => {
      if (idx > 0) h1.appendChild(document.createElement('br'));
      h1.appendChild(document.createTextNode(line));
    });
    const sub = document.createElement('p');
    sub.className = 'kr-fb-about-sub';
    sub.appendChild(document.createTextNode(aCopy.subPrefix));
    const subSpan = document.createElement('span');
    subSpan.textContent = aCopy.subLink;
    sub.appendChild(subSpan);
    hero.appendChild(h1);
    hero.appendChild(sub);
    wrap.appendChild(hero);

    const grid = document.createElement('div');
    grid.className = 'kr-fb-stops';

    for (const stop of aCopy.stops) {
      const box = document.createElement('div');
      box.className = 'kr-fb-stop';

      if (stop.type === 'contact') {
        const ch = document.createElement('span');
        ch.className = 'kr-fb-stop-head';
        ch.textContent = stop.heading || '';
        const mail = document.createElement('a');
        mail.className = 'kr-fb-stop-link';
        mail.href = 'mailto:hello@amir-ai.studio';
        mail.textContent = stop.email || '';
        const proj = document.createElement('button');
        proj.type = 'button';
        proj.className = 'kr-fb-stop-link';
        proj.textContent = stop.projectsLink || '';
        proj.addEventListener('click', () => this.cb.onNavigateProjects());
        const note = document.createElement('span');
        note.className = 'kr-fb-stop-head';
        note.textContent = stop.availability || '';
        box.appendChild(ch);
        box.appendChild(mail);
        box.appendChild(proj);
        box.appendChild(note);
      } else if (stop.type === 'quote') {
        const h = document.createElement('span');
        h.className = 'kr-fb-stop-head';
        h.textContent = stop.attribution || '';
        const p = document.createElement('p');
        p.className = 'kr-fb-stop-body';
        p.textContent = stop.quote || '';
        box.appendChild(h);
        box.appendChild(p);
      } else {
        const h = document.createElement('span');
        h.className = 'kr-fb-stop-head';
        h.textContent = stop.heading || '';
        const p = document.createElement('p');
        p.className = 'kr-fb-stop-body';
        p.textContent = stop.items ? stop.items.join(' · ') : stop.body || '';
        box.appendChild(h);
        box.appendChild(p);
      }
      grid.appendChild(box);
    }

    wrap.appendChild(grid);
  }

  private buildFallbackUI(): void {
    const wrap = document.createElement('div');
    wrap.className = 'kr-fb-scroll';
    wrap.style.touchAction = 'pan-y';
    this.populateFallbackUI(wrap);
    this.container.appendChild(wrap);
    this.fallbackEl = wrap;
    this.cb.onScrollHintState('fade');
  }

  private registerTimer(id: number): number {
    this.timers.push(id);
    return id;
  }

  private pxToWorldAtText(pxVal: number): number {
    const visibleH = 2 * DIST_TEXT * TAN_HALF_FOV;
    return pxVal * (visibleH / Math.max(1, this.vh));
  }

  private pxToWorldAtBot(pxVal: number): number {
    const visibleH = 2 * DIST_BOT * TAN_HALF_FOV;
    return pxVal * (visibleH / Math.max(1, this.vh));
  }

  private buildEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer!);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0a0a0b);

    const addPanel = (
      w: number,
      h: number,
      x: number,
      y: number,
      z: number,
      rx: number,
      ry: number,
      intensity: number,
    ) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(intensity, intensity, intensity),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, 0);
      envScene.add(mesh);
    };

    // Exact 6 emissive white panels from spec
    addPanel(14, 5, 0, 6, 0, Math.PI / 2, 0, 1.1); // ceiling
    addPanel(3.2, 10, -6, 0, 0, 0, Math.PI / 2, 1.0); // left strip
    addPanel(2.4, 10, 6, 0, 0, 0, -Math.PI / 2, 0.85); // right strip
    addPanel(12, 2.2, 0, -1.5, -6, 0, 0, 0.6); // back
    addPanel(5, 4, 3, 2.5, 6, 0, Math.PI, 0.8); // front
    addPanel(14, 6, 0, -6, 0, -Math.PI / 2, 0, 0.22); // floor

    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    pmrem.dispose();

    envScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }

  private injectBotShader(mat: THREE.Material, key: string): void {
    mat.customProgramCacheKey = () => `kr_bot_${key}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uReveal = this.botUniforms.uReveal;
      shader.uniforms.uBboxMinY = this.botUniforms.uBboxMinY;
      shader.uniforms.uBboxMaxY = this.botUniforms.uBboxMaxY;
      shader.uniforms.uBand = this.botUniforms.uBand;
      shader.uniforms.uNoiseAmp = this.botUniforms.uNoiseAmp;
      shader.uniforms.uTime = this.botUniforms.uTime;
      shader.uniforms.uHitPoint = this.botUniforms.uHitPoint;
      shader.uniforms.uHover = this.botUniforms.uHover;

      shader.vertexShader =
        `varying vec3 vBotWorldPos;\nvarying vec3 vBotLocalPos;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBotLocalPos = transformed;
        vBotWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

      shader.fragmentShader = BOT_COMMON_GLSL + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float n = krNoise(vBotWorldPos * 2.1 + vec3(0.0, uTime * 0.45, uTime * 0.25));
        float wave = (n - 0.5) * uNoiseAmp * (1.0 - uReveal);
        float front = mix(uBboxMinY - uBand, uBboxMaxY + uBand * 0.25, uReveal) + wave;
        if (vBotWorldPos.y > front) discard;

        float distBelow = front - vBotWorldPos.y;
        float liquidMix = 1.0 - smoothstep(0.0, uBand, distBelow);
        vec3 liquidCol = mix(gl_FragColor.rgb * 1.25 + vec3(0.08, 0.1, 0.22), vec3(0.561, 0.627, 1.0), 0.35);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, liquidCol, liquidMix * (1.0 - uReveal * 0.85));

        float mt = 1.0 - clamp(distBelow / max(uBand * 0.45, 0.001), 0.0, 1.0);
        float meniscus = mt * mt * mt;
        vec3 electricBlue = vec3(0.086, 0.129, 1.0);
        gl_FragColor.rgb += electricBlue * meniscus * 1.4 * (1.0 - smoothstep(0.92, 1.0, uReveal));

        // Hover glow
        float hd = length(vBotWorldPos - uHitPoint);
        float ht = clamp(1.0 - (hd - 0.262) / 1.09, 0.0, 1.0);
        float hg = ht * ht * ht;
        gl_FragColor.rgb += electricBlue * hg * 0.4 * uHover;
        `,
      );
    };
  }

  private buildBot(): void {
    const chromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 1.0,
      roughness: 0.07,
      envMapIntensity: 1.0,
    });
    this.injectBotShader(chromeMat, 'chrome');

    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x040405,
      metalness: 0.3,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.0,
    });
    this.injectBotShader(visorMat, 'visor');

    const eyeMat = new THREE.MeshBasicMaterial({
      color: 0xf2f2ee,
    });
    this.injectBotShader(eyeMat, 'eye');

    const addPart = (mesh: THREE.Mesh) => {
      mesh.renderOrder = 20;
      this.botMeshes.push(mesh);
      this.botPivot.add(mesh);
    };

    // Head: Sphere(1) scaled (1.1, 1, 0.98)
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 36), chromeMat);
    head.scale.set(1.1, 1.0, 0.98);
    addPart(head);

    // Visor: front patch scaled 1.5% larger
    const visorGeo = new THREE.SphereGeometry(
      1,
      40,
      28,
      Math.PI * 0.5 - 1.02,
      2.04,
      Math.PI * 0.5 - 0.5,
      1.0,
    );
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.scale.set(1.1 * 1.015, 1.0 * 1.015, 0.98 * 1.015);
    addPart(visor);

    // Eyes: capsules (r 0.075, l 0.2) at x ±0.3, y 0.03 sitting on visor surface, flattened Z 45%
    const eyeGeo = new THREE.CapsuleGeometry(0.075, 0.2, 8, 16);
    const calcEyeZ = (ex: number, ey: number): number => {
      const rx = 1.1 * 1.022;
      const ry = 1.0 * 1.022;
      const rz = 0.98 * 1.022;
      const inside = Math.max(0.01, 1 - (ex / rx) ** 2 - (ey / ry) ** 2);
      return rz * Math.sqrt(inside);
    };

    this.leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    this.leftEye.position.set(-0.3, 0.03, calcEyeZ(-0.3, 0.03));
    this.leftEye.scale.set(1, 1, 0.45);
    addPart(this.leftEye);

    this.rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    this.rightEye.position.set(0.3, 0.03, calcEyeZ(0.3, 0.03));
    this.rightEye.scale.set(1, 1, 0.45);
    addPart(this.rightEye);

    // Antenna stem & ball
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.42, 16), chromeMat);
    stem.position.set(0, 1.15, 0);
    addPart(stem);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 16), chromeMat);
    ball.position.set(0, 1.38, 0);
    addPart(ball);

    // Ears: chrome tori (r 0.2, tube 0.065) at x ±1.1 + dark caps (r 0.15)
    const earTorusGeo = new THREE.TorusGeometry(0.2, 0.065, 16, 32);
    const earCapGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.08, 24);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earTorusGeo, chromeMat);
      ear.position.set(side * 1.1, 0, 0);
      ear.rotation.y = Math.PI * 0.5;
      addPart(ear);

      const cap = new THREE.Mesh(earCapGeo, visorMat);
      cap.position.set(side * 1.13, 0, 0);
      cap.rotation.z = Math.PI * 0.5;
      addPart(cap);
    }

    // Halo: torus (r 0.78, tube 0.05) at y -1.28, tilted 0.92 * 90 deg
    this.haloMesh = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.05, 16, 64), chromeMat);
    this.haloMesh.position.set(0, -1.28, 0);
    this.haloMesh.rotation.x = 0.92 * (Math.PI * 0.5);
    addPart(this.haloMesh);

    // Center pivot on bounding box
    const bbox = new THREE.Box3().setFromObject(this.botPivot);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bbox.getCenter(center);
    bbox.getSize(size);
    this.botBaseHeight = size.y || 2.8;

    for (const child of this.botPivot.children) {
      child.position.sub(center);
    }

    this.botGroup.add(this.botPivot);
    this.botGroup.position.set(0, 0, BOT_Z);
    this.scene.add(this.botGroup);

    this.updateBotScale();
  }

  private updateBotScale(): void {
    let targetPx = 200;
    if (this.vw <= 1024) {
      targetPx *= 0.85;
    } else if (this.vw <= 1440) {
      targetPx *= 0.9;
    }
    const targetWorldH = this.pxToWorldAtBot(targetPx);
    const s = targetWorldH / this.botBaseHeight;
    this.botGroup.scale.setScalar(s);
    this.botGroup.updateMatrixWorld(true);

    const bbox = new THREE.Box3().setFromObject(this.botGroup);
    this.botUniforms.uBboxMinY.value = bbox.min.y;
    this.botUniforms.uBboxMaxY.value = bbox.max.y;
  }

  private buildLensDisc(): THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> {
    const geo = new THREE.CircleGeometry(1, 72);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tBg: { value: this.bgTarget.texture },
        uResolution: { value: new THREE.Vector2(this.vw * this.dpr, this.vh * this.dpr) },
        uCenterUv: { value: new THREE.Vector2(0.5, 0.5) },
        uRadiusUv: { value: 0.1 },
        uAspect: { value: this.vw / Math.max(1, this.vh) },
        uDissolve: { value: 0 },
      },
      vertexShader: LENS_VERT,
      fragmentShader: LENS_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0, TEXT_Z + 0.05);
    mesh.scale.setScalar(0.001);
    mesh.visible = false;
    mesh.renderOrder = 15;
    this.scene.add(mesh);
    return mesh;
  }

  private makeLineTexture(
    widthPx: number,
    heightPx: number,
    drawFn: (ctx: CanvasRenderingContext2D) => void,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(widthPx * this.dpr));
    canvas.height = Math.max(2, Math.ceil(heightPx * this.dpr));
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.direction = this.locale === 'fa' ? 'rtl' : 'ltr';
    drawFn(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  private disposeTextScene(): void {
    this.headlineGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
        m.material.map?.dispose();
        m.material.dispose();
      }
    });
    this.headlineGroup.clear();
    this.northfoldDimMesh = null;

    for (const block of this.trackBlocks) {
      for (const line of block.lines) {
        this.textGroup.remove(line.mesh);
        line.mesh.material.map?.dispose();
        line.mesh.material.dispose();
        if (line.dimMesh) {
          this.textGroup.remove(line.dimMesh);
          line.dimMesh.material.dispose();
        }
      }
    }
    this.trackBlocks = [];
  }

  private async buildTextScene(): Promise<void> {
    await waitForFonts();
    if (this.disposed) return;

    this.disposeTextScene();

    const isRtl = this.locale === 'fa';
    const dir: CanvasDirection = isRtl ? 'rtl' : 'ltr';
    const aCopy = UI_COPY[this.locale].about;
    const isPhone = this.vw <= 640;
    const isTablet = this.vw <= 1024;

    // 1. Headline (centered at x = 0, y = 0)
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.direction = dir;
    let fontSize = isPhone ? 44 : 62;
    let lines: string[] = [];

    const fullHeadline = aCopy.headlineFull;

    if (isTablet) {
      const words = fullHeadline.split(' ');
      const maxW = this.vw - 48;
      while (fontSize > 26) {
        probe.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
        let widest = 0;
        for (const w of words) widest = Math.max(widest, probe.measureText(w).width);
        if (widest <= maxW) break;
        fontSize -= 2;
      }
      probe.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
      lines = wrapTextLines(probe, fullHeadline, maxW);
    } else {
      lines = aCopy.headlineLines;
    }

    const lineHeight = fontSize * 1.32;
    const totalHeadlineH = lines.length * lineHeight;
    const subSize = isPhone ? 12 : 14;
    const subGap = 52;
    const canvasW = this.vw;
    const canvasH = Math.max(this.vh, Math.ceil(totalHeadlineH + subGap + subSize + 120));
    const headlineStartY = (canvasH - (totalHeadlineH + subGap + subSize)) * 0.5;

    const tmSize = isTablet ? 15 : 22;
    const tmKey = aCopy.tmKeyword;
    const tmWord = tmKey.replace('™', '');
    const inkColor = this.theme === 'light' ? '#0f172a' : '#ededeb';
    const muteColor = this.theme === 'light' ? '#51627c' : '#8a8a88';
    const dimHex = this.theme === 'light' ? 0xf7faff : 0x0c0c0d;

    const headlineTex = this.makeLineTexture(canvasW, canvasH, (ctx) => {
      ctx.fillStyle = inkColor;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.direction = dir;

      lines.forEach((line, idx) => {
        const y = headlineStartY + idx * lineHeight + lineHeight * 0.5;
        if (line.includes(tmKey)) {
          const [before, after] = line.split(tmKey);
          const startPart = before ? `${before}${tmWord}` : tmWord;
          const endPart = after || '';

          ctx.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
          ctx.letterSpacing = '0px';
          const wStart = ctx.measureText(startPart).width;
          const wEnd = ctx.measureText(endPart).width;

          ctx.font = `400 ${tmSize}px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif`;
          ctx.letterSpacing = '0px';
          const wTm = ctx.measureText('™').width;

          const tmGap = 4;
          const totalW = wStart + tmGap + wTm + wEnd;

          if (isRtl) {
            let cursorRight = canvasW * 0.5 + totalW * 0.5;
            ctx.textAlign = 'right';
            ctx.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
            ctx.fillText(startPart, cursorRight, y);
            cursorRight -= wStart + tmGap;

            ctx.font = `400 ${tmSize}px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif`;
            ctx.fillText('™', cursorRight, y - fontSize * 0.24);
            cursorRight -= wTm;

            if (endPart) {
              ctx.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
              ctx.fillText(endPart, cursorRight, y);
            }
          } else {
            let cursorLeft = canvasW * 0.5 - totalW * 0.5;
            ctx.textAlign = 'left';
            ctx.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
            ctx.fillText(startPart, cursorLeft, y);
            cursorLeft += wStart + tmGap;

            ctx.font = `400 ${tmSize}px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif`;
            ctx.fillText('™', cursorLeft, y - fontSize * 0.24);
            cursorLeft += wTm;

            if (endPart) {
              ctx.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
              ctx.fillText(endPart, cursorLeft, y);
            }
          }
          ctx.textAlign = 'center';
        } else {
          ctx.font = `300 ${fontSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
          ctx.letterSpacing = '0px';
          ctx.fillText(line, canvasW * 0.5, y);
        }
      });

      const subY = headlineStartY + totalHeadlineH + subGap;
      const prefix = aCopy.subPrefix;
      const linkText = aCopy.subLink;
      ctx.font = `500 ${subSize}px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif`;
      ctx.letterSpacing = '0px';
      const wPre = ctx.measureText(prefix).width;
      const wLink = ctx.measureText(linkText).width;
      const totalSubW = wPre + wLink;

      if (isRtl) {
        const subRight = canvasW * 0.5 + totalSubW * 0.5;
        const subLeft = canvasW * 0.5 - totalSubW * 0.5;
        ctx.textAlign = 'right';
        ctx.fillStyle = muteColor;
        ctx.fillText(prefix, subRight, subY);
        ctx.fillStyle = inkColor;
        ctx.fillText(linkText, subRight - wPre, subY);
        this.northfoldRect = {
          x: subLeft - canvasW * 0.5 - 2,
          y: canvasH * 0.5 - subY,
          w: wLink + 4,
          h: subSize + 10,
        };
      } else {
        const subLeft = canvasW * 0.5 - totalSubW * 0.5;
        ctx.textAlign = 'left';
        ctx.fillStyle = muteColor;
        ctx.fillText(prefix, subLeft, subY);
        ctx.fillStyle = inkColor;
        ctx.fillText(linkText, subLeft + wPre, subY);
        this.northfoldRect = {
          x: subLeft + wPre - canvasW * 0.5 - 2,
          y: canvasH * 0.5 - subY,
          w: wLink + 4,
          h: subSize + 10,
        };
      }
    });

    const headlineMesh = new THREE.Mesh(
      this.sharedGeo,
      new THREE.MeshBasicMaterial({
        map: headlineTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    headlineMesh.scale.set(this.pxToWorldAtText(canvasW), this.pxToWorldAtText(canvasH), 1);
    headlineMesh.position.set(0, 0, TEXT_Z);
    headlineMesh.renderOrder = 2;
    this.headlineGroup.add(headlineMesh);

    // Sub-link hover dim plane
    const dimPlane = new THREE.Mesh(
      this.sharedGeo,
      new THREE.MeshBasicMaterial({
        color: dimHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    dimPlane.scale.set(
      this.pxToWorldAtText(this.northfoldRect.w),
      this.pxToWorldAtText(this.northfoldRect.h),
      1,
    );
    dimPlane.position.set(
      this.pxToWorldAtText(this.northfoldRect.x + this.northfoldRect.w * 0.5),
      this.pxToWorldAtText(this.northfoldRect.y),
      TEXT_Z + 0.01,
    );
    dimPlane.renderOrder = 3;
    this.headlineGroup.add(dimPlane);
    this.northfoldDimMesh = dimPlane;

    // 2. Horizontal track with 10 localized stops
    const blockMaxW = isPhone ? Math.min(this.vw - 56, 300) : 440;
    const bandOffsetPx = isPhone ? 64 : 78;

    interface LineSpec {
      text: string;
      font: string;
      color: string;
      heightPx: number;
      gapBeforePx: number;
      letterSpacing?: string;
      action?: 'mailto' | 'projects';
    }

    const wrap = (text: string, font: string, maxW: number): string[] => {
      probe.font = font;
      probe.letterSpacing = '0px';
      probe.direction = dir;
      return wrapTextLines(probe, text, maxW);
    };

    const makeParagraphStop = (
      kind: 'top' | 'bottom',
      heading: string,
      body: string,
    ): { kind: 'top' | 'bottom'; lines: LineSpec[] } => {
      const fBody = '300 21px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif';
      const bodyLines = wrap(body, fBody, Math.min(340, blockMaxW));
      return {
        kind,
        lines: [
          {
            text: heading,
            font: '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
            color: muteColor,
            heightPx: 18,
            gapBeforePx: 0,
          },
          ...bodyLines.map((t, idx) => ({
            text: t,
            font: fBody,
            color: inkColor,
            heightPx: 32,
            gapBeforePx: idx === 0 ? 14 : 0,
          })),
        ],
      };
    };

    const makeListStop = (
      kind: 'top' | 'bottom',
      heading: string,
      items: string[],
    ): { kind: 'top' | 'bottom'; lines: LineSpec[] } => ({
      kind,
      lines: [
        {
          text: heading,
          font: '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
          color: muteColor,
          heightPx: 18,
          gapBeforePx: 0,
        },
        ...items.map((t, idx) => ({
          text: t,
          font: '400 18px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif',
          color: inkColor,
          heightPx: 27,
          gapBeforePx: idx === 0 ? 14 : 6,
        })),
      ],
    });

    const makeChapterStop = (
      kind: 'top' | 'bottom',
      heading: string,
      numeral: string,
      body: string,
    ): { kind: 'top' | 'bottom'; lines: LineSpec[] } => {
      const fBody = '300 19px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif';
      const bodyLines = wrap(body, fBody, Math.min(320, blockMaxW));
      return {
        kind,
        lines: [
          {
            text: heading,
            font: '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
            color: muteColor,
            heightPx: 18,
            gapBeforePx: 0,
          },
          {
            text: numeral,
            font: '300 68px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif',
            color: inkColor,
            heightPx: 78,
            gapBeforePx: 8,
          },
          ...bodyLines.map((t, idx) => ({
            text: t,
            font: fBody,
            color: inkColor,
            heightPx: 29,
            gapBeforePx: idx === 0 ? 10 : 0,
          })),
        ],
      };
    };

    const makeQuoteStop = (
      kind: 'top' | 'bottom',
      quote: string,
      attribution: string,
    ): { kind: 'top' | 'bottom'; lines: LineSpec[] } => {
      const qSize = isPhone ? 26 : 36;
      const qStep = Math.round(qSize * 1.28);
      const fQuote = `300 ${qSize}px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif`;
      const qLines = wrap(quote, fQuote, Math.min(440, blockMaxW));
      return {
        kind,
        lines: [
          ...qLines.map((t) => ({
            text: t,
            font: fQuote,
            color: inkColor,
            heightPx: qStep,
            gapBeforePx: 0,
          })),
          {
            text: attribution,
            font: '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
            color: muteColor,
            heightPx: 18,
            gapBeforePx: 14,
          },
        ],
      };
    };

    const stops: Array<{ kind: 'top' | 'bottom'; lines: LineSpec[] }> = aCopy.stops.map((s, idx) => {
      const kind: 'top' | 'bottom' = idx % 2 === 0 ? 'top' : 'bottom';
      if (s.type === 'paragraph') {
        return makeParagraphStop(kind, s.heading || '', s.body || '');
      }
      if (s.type === 'list') {
        return makeListStop(kind, s.heading || '', s.items || []);
      }
      if (s.type === 'chapter') {
        return makeChapterStop(kind, s.heading || '', s.numeral || 'I', s.body || '');
      }
      if (s.type === 'quote') {
        return makeQuoteStop(kind, s.quote || '', s.attribution || '');
      }
      if (s.type === 'awards') {
        return {
          kind,
          lines: [
            {
              text: s.heading || '',
              font: '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
              color: muteColor,
              heightPx: 18,
              gapBeforePx: 0,
            },
            ...(s.items || []).map((t, i) => ({
              text: t,
              font: '400 18px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
              color: inkColor,
              heightPx: 27,
              gapBeforePx: i === 0 ? 14 : 8,
            })),
          ],
        };
      }
      return {
        kind: 'bottom' as const,
        lines: [
          {
            text: s.heading || '',
            font: '500 12px "Studio Sans", "PeydaWeb", ui-sans-serif, system-ui, sans-serif',
            color: muteColor,
            heightPx: 18,
            gapBeforePx: 0,
          },
          {
            text: s.email || '',
            font: '300 21px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif',
            color: inkColor,
            heightPx: 32,
            gapBeforePx: 14,
            action: 'mailto' as const,
          },
          {
            text: s.projectsLink || '',
            font: '300 21px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif',
            color: inkColor,
            heightPx: 32,
            gapBeforePx: 8,
            action: 'projects' as const,
          },
          {
            text: s.availability || '',
            font: '300 21px "Studio Display", "DoranFaNum", "PeydaWeb", ui-serif, Georgia, serif',
            color: muteColor,
            heightPx: 32,
            gapBeforePx: 8,
          },
        ],
      };
    });

    let cursorXPx = this.vw * 0.5 + (isPhone ? 70 : 200);
    let maxRightPx = cursorXPx;

    for (const stop of stops) {
      let blockW = 0;
      let totalH = 0;
      const lineMeasured: Array<{ spec: LineSpec; tw: number; topOff: number }> = [];

      for (const spec of stop.lines) {
        probe.font = spec.font;
        probe.letterSpacing = '0px';
        probe.direction = dir;
        const tw = Math.ceil(probe.measureText(spec.text).width + 10);
        if (tw > blockW) blockW = tw;
        totalH += spec.gapBeforePx;
        lineMeasured.push({ spec, tw, topOff: totalH });
        totalH += spec.heightPx;
      }

      const blockTopYWorld =
        stop.kind === 'top'
          ? this.pxToWorldAtText(bandOffsetPx + totalH)
          : -this.pxToWorldAtText(bandOffsetPx);

      const blockLeftPx = cursorXPx;
      const blockCenterPx = blockLeftPx + blockW * 0.5;
      const blockLines: LineNode[] = [];

      for (const m of lineMeasured) {
        const tex = this.makeLineTexture(m.tw, m.spec.heightPx, (ctx) => {
          ctx.font = m.spec.font;
          ctx.letterSpacing = '0px';
          ctx.direction = dir;
          ctx.fillStyle = m.spec.color;
          ctx.textAlign = isRtl ? 'right' : 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(m.spec.text, isRtl ? m.tw - 2 : 2, m.spec.heightPx * 0.5 + 0.5);
        });

        const mesh = new THREE.Mesh(
          this.sharedGeo,
          new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
          }),
        );
        mesh.scale.set(this.pxToWorldAtText(m.tw), this.pxToWorldAtText(m.spec.heightPx), 1);
        mesh.renderOrder = 2;
        this.textGroup.add(mesh);

        let dimMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
        if (m.spec.action) {
          dimMesh = new THREE.Mesh(
            this.sharedGeo,
            new THREE.MeshBasicMaterial({
              color: dimHex,
              transparent: true,
              opacity: 0,
              depthWrite: false,
            }),
          );
          dimMesh.scale.set(this.pxToWorldAtText(m.tw), this.pxToWorldAtText(m.spec.heightPx), 1);
          dimMesh.renderOrder = 3;
          this.textGroup.add(dimMesh);
        }

        const baseCenterYWorld =
          blockTopYWorld - this.pxToWorldAtText(m.topOff + m.spec.heightPx * 0.5);

        const textLeftPx = isRtl ? blockW * 0.5 - m.tw : -blockW * 0.5;

        blockLines.push({
          mesh,
          dimMesh,
          widthPx: blockW,
          heightPx: m.spec.heightPx,
          textLeftPx,
          textWidthPx: m.tw,
          baseCenterYOffsetPx: m.topOff + m.spec.heightPx * 0.5,
          blockTopYWorld,
          baseCenterYWorld,
          shift: 0,
          action: m.spec.action,
          hovered: false,
          dimOpacity: 0,
        });
      }

      const orderedLines = blockLines
        .slice()
        .sort((a, b) => Math.abs(a.baseCenterYWorld) - Math.abs(b.baseCenterYWorld));

      this.trackBlocks.push({
        kind: stop.kind,
        baseXWorld: this.pxToWorldAtText(blockCenterPx),
        widthPx: blockW,
        heightPx: totalH,
        lines: blockLines,
        orderedLines,
      });

      const endPx = blockLeftPx + blockW;
      if (endPx > maxRightPx) maxRightPx = endPx;

      const stepPx = isPhone
        ? Math.max(0.62 * blockW, 150) + 60
        : Math.max(0.62 * blockW, 200) + 90;
      cursorXPx += stepPx;
    }

    const totalLenPx = maxRightPx + (isPhone ? 140 : 260) + this.vw * 0.5;
    this.trackLength = this.pxToWorldAtText(totalLenPx);
    this.updateTrackPositions();
  }

  private scheduleNextBlink(): void {
    const delay = 3000 + Math.random() * 2000;
    this.registerTimer(
      window.setTimeout(() => {
        if (this.disposed) return;
        if (this.active && !this.sleeping && this.revealValue.value > 0.5) {
          gsap.to(this.eyeScaleY, {
            value: 0.1,
            duration: 0.09,
            ease: 'power2.in',
            yoyo: true,
            repeat: 1,
          });
        }
        this.scheduleNextBlink();
      }, delay),
    );
  }

  private registerActivity(): void {
    this.lastActivityTime = performance.now();
    if (this.sleeping) {
      this.wakeUp();
    }
  }

  private goToSleep(): void {
    if (this.sleeping || this.isTouch) return;
    this.sleeping = true;
    gsap.to(this.eyeScaleY, { value: 0.2, duration: 1.1, ease: 'power2.inOut' });
    gsap.to(this, {
      targetRotX: 0.42,
      targetRotY: 0,
      targetRotZ: 0.12,
      duration: 1.4,
      ease: 'power2.inOut',
    });
    gsap.to(this.floatSpeed, { value: 0.35, duration: 1.6, ease: 'power2.inOut' });
    gsap.to(this.floatAmp, { value: 1.6, duration: 1.6, ease: 'power2.inOut' });
  }

  private wakeUp(): void {
    if (!this.sleeping) return;
    this.sleeping = false;
    gsap.to(this.floatSpeed, { value: 1, duration: 0.8, ease: 'power2.out' });
    gsap.to(this.floatAmp, { value: 1, duration: 0.8, ease: 'power2.out' });
    gsap.to(this.eyeScaleY, { value: 1, duration: 0.16, ease: 'power2.out' });
    this.triggerHeadShake();
  }

  private triggerHeadShake(): void {
    gsap.killTweensOf(this.shakeOffsetY);
    const tl = gsap.timeline();
    tl.to(this.shakeOffsetY, { value: 0.22, duration: 0.09, ease: 'power2.out' })
      .to(this.shakeOffsetY, { value: -0.18, duration: 0.12, ease: 'power2.inOut' })
      .to(this.shakeOffsetY, { value: 0.1, duration: 0.11, ease: 'power2.inOut' })
      .to(this.shakeOffsetY, { value: 0, duration: 0.18, ease: 'power2.out' });
  }

  private triggerClickBurst(): void {
    if (this.revealValue.value < 0.8 || this.lensActive) return;

    this.lensActive = true;
    this.lensDissolveStarted = false;
    this.lensScale.value = 0;
    this.lensDissolve.value = 0;
    this.lensDisc.visible = true;
    this.lensDisc.scale.setScalar(0.001);
    this.lensDisc.material.uniforms.uDissolve.value = 0;

    gsap.to(this.lensScale, {
      value: 10,
      duration: 4.0,
      ease: 'expo.out',
      onUpdate: () => {
        this.lensDisc.scale.setScalar(Math.max(0.001, this.lensScale.value));
        if (!this.lensDissolveStarted && this.lensScale.value >= 6.14) {
          this.lensDissolveStarted = true;
          gsap.to(this.lensDissolve, {
            value: 1,
            duration: 0.8975,
            ease: 'sine.inOut',
            onUpdate: () => {
              this.lensDisc.material.uniforms.uDissolve.value = this.lensDissolve.value;
            },
            onComplete: () => {
              gsap.killTweensOf(this.lensScale);
              this.lensActive = false;
              this.lensDisc.visible = false;
              this.lensDisc.scale.setScalar(0.001);
              this.lensDisc.material.uniforms.uDissolve.value = 0;
            },
          });
        }
      },
    });

    // Alternating Recoil / Spin reaction + head shake
    const mode = this.hitCounter % 2;
    this.hitCounter++;
    gsap.killTweensOf(this.hitOffsetRot);

    if (mode === 0) {
      // Recoil
      gsap.to(this.eyeScaleY, {
        value: 0.2,
        duration: 0.14,
        ease: 'power2.out',
        onComplete: () => {
          gsap.to(this.eyeScaleY, { value: 1, duration: 0.35, ease: 'power2.out' });
        },
      });
      const tl = gsap.timeline({ onComplete: () => this.triggerHeadShake() });
      tl.to(this.hitOffsetRot, {
        x: -0.45,
        y: 0.18,
        duration: 0.16,
        ease: 'power3.out',
      }).to(this.hitOffsetRot, {
        x: 0,
        y: 0,
        duration: 0.9,
        ease: 'elastic.out(1, 0.45)',
      });
    } else {
      // Full spin + z wobble
      const tl = gsap.timeline({ onComplete: () => this.triggerHeadShake() });
      tl.to(
        this.hitOffsetRot,
        {
          y: this.hitOffsetRot.y + Math.PI * 2,
          duration: 1.1,
          ease: 'power3.inOut',
          onComplete: () => {
            this.hitOffsetRot.y = 0;
          },
        },
        0,
      )
        .to(this.hitOffsetRot, { z: 0.25, duration: 0.22, ease: 'power2.out' }, 0)
        .to(this.hitOffsetRot, { z: 0, duration: 0.85, ease: 'elastic.out(1, 0.5)' }, 0.22);
    }
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const el = this.renderer.domElement;
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    el.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    el.addEventListener('wheel', this.onWheelBound, { passive: false });
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('touchstart', this.onTouchStartBound, { passive: true });
    el.addEventListener('webglcontextlost', this.onContextLostBound);
    el.addEventListener('webglcontextrestored', this.onContextRestoredBound);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.active) return;
    this.registerActivity();
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerMoved = true;

    if (!this.isTouch && !this.sleeping) {
      this.hasMovedMouse = true;
      const dx = (e.clientX - this.vw * 0.5) / Math.max(1, this.vw * 0.5);
      const dy = (e.clientY - this.vh * 0.5) / Math.max(1, this.vh * 0.5);
      this.targetRotX = THREE.MathUtils.clamp(dy, -0.62, 0.62);
      this.targetRotY = THREE.MathUtils.clamp(dx, -0.59, 0.59);
      this.targetRotZ = 0.2 * dx;
    }

    if (this.touchDragging) {
      const dx = this.touchLastX - e.clientX;
      const dy = this.touchLastY - e.clientY;
      this.pointerMovedDist += Math.hypot(dx, dy);
      this.touchLastX = e.clientX;
      this.touchLastY = e.clientY;
      const dominant = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
      if (e.pointerType === 'touch' || this.isTouch) {
        this.scrollTarget += dominant;
        this.touchVel = dominant;
        if (!this.scrolledOnce && Math.abs(dominant) > 2) {
          this.scrolledOnce = true;
          this.cb.onScrollHintState('fade');
        }
      }
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.active) return;
    this.registerActivity();
    this.touchDragging = true;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.touchLastX = e.clientX;
    this.touchLastY = e.clientY;
    this.touchVel = 0;
    this.pointerMovedDist = 0;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerMoved = true;
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.active || !this.touchDragging) return;
    this.touchDragging = false;
    const disp = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (disp >= 8 || this.pointerMovedDist >= 12) return;

    // 1. Bot click?
    if (this.hitTestBot(e.clientX, e.clientY)) {
      this.triggerClickBurst();
      return;
    }

    // 2. Northfold link?
    if (this.hitTestNorthfold(e.clientX, e.clientY)) {
      return;
    }

    // 3. Track contact links
    const action = this.hitTestTrackLinks(e.clientX, e.clientY);
    if (action === 'mailto') {
      window.location.href = 'mailto:hello@amir-ai.studio';
    } else if (action === 'projects') {
      this.cb.onNavigateProjects();
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.active) return;
    e.preventDefault();
    this.registerActivity();
    const d = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    this.scrollTarget += d;
    if (!this.scrolledOnce && Math.abs(d) > 0.5) {
      this.scrolledOnce = true;
      this.cb.onScrollHintState('fade');
    }
  }

  private hitTestBot(clientX: number, clientY: number): THREE.Intersection | null {
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    const hits = _raycaster.intersectObjects(this.botMeshes, false);
    return hits.length > 0 ? hits[0] : null;
  }

  private hitTestNorthfold(clientX: number, clientY: number): boolean {
    const wrappedHeadX = wrapTrackX(this.headlineCenterX - this.pxToWorldAtText(this.scrollCurrent), this.trackLength);
    const xWorld = this.pxToWorldAtText(clientX - this.vw * 0.5);
    const yWorld = this.pxToWorldAtText(this.vh * 0.5 - clientY);

    const minX = wrappedHeadX + this.pxToWorldAtText(this.northfoldRect.x);
    const maxX = minX + this.pxToWorldAtText(this.northfoldRect.w);
    const midY = this.pxToWorldAtText(this.northfoldRect.y);
    const hh = this.pxToWorldAtText(this.northfoldRect.h * 0.5);

    return xWorld >= minX && xWorld <= maxX && yWorld >= midY - hh && yWorld <= midY + hh;
  }

  private hitTestTrackLinks(clientX: number, clientY: number): 'mailto' | 'projects' | null {
    const scrollW = this.pxToWorldAtText(this.scrollCurrent);
    const pxW = this.pxToWorldAtText(clientX - this.vw * 0.5);
    const pyW = this.pxToWorldAtText(this.vh * 0.5 - clientY);

    for (const block of this.trackBlocks) {
      const bx = wrapTrackX(block.baseXWorld - scrollW, this.trackLength);
      for (const line of block.lines) {
        if (!line.action) continue;
        const left = bx + this.pxToWorldAtText(line.textLeftPx);
        const right = left + this.pxToWorldAtText(line.textWidthPx);
        const cy = line.baseCenterYWorld + line.shift;
        const hh = this.pxToWorldAtText(line.heightPx * 0.5);
        if (pxW >= left && pxW <= right && pyW >= cy - hh && pyW <= cy + hh) {
          return line.action;
        }
      }
    }
    return null;
  }

  private updateTrackPositions(): void {
    if (this.trackLength <= 0.01) return;

    const scrollW = this.pxToWorldAtText(this.scrollCurrent);
    const isPhone = this.vw <= 640;
    const ovalScale = isPhone ? 0.7875 : 1;
    const Rx = 3.4 * ovalScale;
    const Ry = 4.0543 * ovalScale;
    const pad = 0.35;

    // Headline wrap
    this.headlineGroup.position.x = wrapTrackX(this.headlineCenterX - scrollW, this.trackLength);

    // Magnetic make-space per block
    for (const block of this.trackBlocks) {
      const bx = wrapTrackX(block.baseXWorld - scrollW, this.trackLength);

      // Pre-sorted inside-out (nearest to center y = 0 first)
      const ordered = block.orderedLines;
      let prevEdgeWorld = 0;

      for (let k = 0; k < ordered.length; k++) {
        const line = ordered[k];
        const lineLeft = bx + this.pxToWorldAtText(line.textLeftPx);
        const lineRight = lineLeft + this.pxToWorldAtText(line.textWidthPx);
        const halfH = this.pxToWorldAtText(line.heightPx * 0.5);

        let dx = 0;
        if (0 < lineLeft) dx = lineLeft;
        else if (0 > lineRight) dx = -lineRight;

        let need = 0;
        if (dx < Rx) {
          const frac = dx / Rx;
          const keepOutH = Ry * Math.sqrt(Math.max(0, 1 - frac * frac)) + pad;
          if (block.kind === 'top') {
            const lowerEdge = line.baseCenterYWorld - halfH;
            if (lowerEdge < keepOutH) {
              need = keepOutH - lowerEdge;
            }
          } else {
            const upperEdge = line.baseCenterYWorld + halfH;
            if (upperEdge > -keepOutH) {
              need = -keepOutH - upperEdge;
            }
          }
        }

        // Neighbor constraint so lines never overlap
        if (k > 0) {
          if (block.kind === 'top') {
            need = Math.max(need, prevEdgeWorld);
          } else {
            need = Math.min(need, prevEdgeWorld);
          }
        }

        const ease = Math.max(0.1, 0.14 - 0.012 * k);
        line.shift += (need - line.shift) * ease;
        prevEdgeWorld = line.shift;

        const meshX = lineLeft + this.pxToWorldAtText(line.textWidthPx * 0.5);
        const meshY = line.baseCenterYWorld + line.shift;
        line.mesh.position.set(meshX, meshY, TEXT_Z);

        if (line.dimMesh) {
          line.dimMesh.position.set(meshX, meshY, TEXT_Z + 0.01);
          line.dimMesh.material.opacity = line.dimOpacity ?? 0;
        }
      }
    }
  }

  private renderFrame = (now = performance.now()): void => {
    if (!this.active || this.disposed || !this.renderer) return;

    const dt = this.lastTime ? Math.min(0.05, (now - this.lastTime) / 1000) : 0.016;
    this.lastTime = now;
    this.elapsed += dt;

    const gl = this.renderer.getContext();
    if (!this.contextLost && gl && !gl.isContextLost() && this.vw > 0 && this.vh > 0) {
      this.update(dt, now);

      if (this.lensActive) {
        // Render background (without bot & lens disc) into half-float RT
        this.botGroup.visible = false;
        this.lensDisc.visible = false;
        this.renderer.setRenderTarget(this.bgTarget);
        this.renderer.clear();
        this.renderer.render(this.scene, this.camera);

        this.renderer.setRenderTarget(null);
        this.botGroup.visible = true;
        this.lensDisc.visible = true;
        this.lensDisc.material.uniforms.uResolution.value.set(
          this.vw * this.dpr,
          this.vh * this.dpr,
        );
        this.renderer.render(this.scene, this.camera);
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.camera);
      }
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(gl, () => this.renderFrame(performance.now()), (id) => {
        this.rafId = id;
      });
    } else {
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  };

  private update(dt: number, now: number): void {
    this.botUniforms.uTime.value = this.elapsed;
    this.botUniforms.uReveal.value = this.revealValue.value;

    // Sleep check (30s idle, desktop only, fully revealed)
    if (!this.isTouch && !this.sleeping && this.revealValue.value >= 0.99) {
      if (now - this.lastActivityTime > 30000) {
        this.goToSleep();
      }
    }

    // Track scroll inertia & ease
    if (!this.touchDragging && Math.abs(this.touchVel) > 0.05) {
      this.scrollTarget += this.touchVel;
      this.touchVel *= 0.95;
    } else if (!this.touchDragging) {
      this.touchVel = 0;
    }
    this.scrollCurrent += (this.scrollTarget - this.scrollCurrent) * 0.12;

    // Bot mouse follow easing: 1 - (1 - 0.08)^(60*dt)
    const followFactor = 1 - Math.pow(1 - 0.08, 60 * dt);
    if (!this.lensActive) {
      this.curRotX += (this.targetRotX - this.curRotX) * followFactor;
      this.curRotY += (this.targetRotY - this.curRotY) * followFactor;
      this.curRotZ += (this.targetRotZ - this.curRotZ) * followFactor;
    }

    this.botPivot.rotation.set(
      this.curRotX + this.hitOffsetRot.x,
      this.curRotY + this.hitOffsetRot.y + this.shakeOffsetY.value,
      this.curRotZ + this.hitOffsetRot.z,
    );

    // Float
    if (!this.reducedMotion) {
      this.floatPhase += dt * 1.5 * this.floatSpeed.value;
      const targetFloatY = Math.sin(this.floatPhase) * 0.2 * this.floatAmp.value * this.revealValue.value;
      this.botGroup.position.y += (targetFloatY - this.botGroup.position.y) * followFactor;
    } else {
      this.botGroup.position.y = 0;
    }

    // Halo spin
    if (this.haloMesh) {
      this.haloMesh.rotation.z += dt * 0.35;
    }

    // Eyes blink / sleep squash
    if (this.leftEye && this.rightEye) {
      this.leftEye.scale.y = this.eyeScaleY.value;
      this.rightEye.scale.y = this.eyeScaleY.value;
    }

    // Hover raycast & glow
    if (this.pointerMoved && this.renderer) {
      this.pointerMoved = false;
      const botHit = this.hitTestBot(this.pointerX, this.pointerY);
      if (botHit && this.revealValue.value >= 0.8) {
        this.hoverTarget = 1;
        _hitTmp.copy(botHit.point);
        this.botUniforms.uHitPoint.value.copy(_hitTmp);
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.hoverTarget = 0;
        const nf = this.hitTestNorthfold(this.pointerX, this.pointerY);
        if (nf !== this.northfoldHovered) {
          this.northfoldHovered = nf;
          gsap.to(this.northfoldDim, {
            value: nf ? 0.5 : 0,
            duration: 0.55,
            ease: 'expo.out',
          });
        }

        let anyLink = nf;
        const scrollW = this.pxToWorldAtText(this.scrollCurrent);
        const pxW = this.pxToWorldAtText(this.pointerX - this.vw * 0.5);
        const pyW = this.pxToWorldAtText(this.vh * 0.5 - this.pointerY);
        for (const block of this.trackBlocks) {
          const bx = wrapTrackX(block.baseXWorld - scrollW, this.trackLength);
          for (const line of block.lines) {
            if (!line.action) continue;
            const left = bx + this.pxToWorldAtText(line.textLeftPx);
            const right = left + this.pxToWorldAtText(line.textWidthPx);
            const cy = line.baseCenterYWorld + line.shift;
            const hh = this.pxToWorldAtText(line.heightPx * 0.5);
            const over = pxW >= left && pxW <= right && pyW >= cy - hh && pyW <= cy + hh;
            if (over) anyLink = true;
            if (over !== line.hovered) {
              line.hovered = over;
              gsap.to(line, {
                dimOpacity: over ? 0.5 : 0,
                duration: 0.55,
                ease: 'expo.out',
              });
            }
          }
        }
        this.renderer.domElement.style.cursor = anyLink ? 'pointer' : 'default';
      }
    }

    if (this.northfoldDimMesh) {
      this.northfoldDimMesh.material.opacity = this.northfoldDim.value;
    }

    const hoverRate = this.hoverTarget > this.botUniforms.uHover.value ? 0.1 : 0.05;
    this.botUniforms.uHover.value += (this.hoverTarget - this.botUniforms.uHover.value) * hoverRate;

    this.updateTrackPositions();
  }

  public setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    if (this.fallbackEl) {
      this.populateFallbackUI(this.fallbackEl);
      return;
    }
    if (this.renderer && !this.disposed) {
      void this.buildTextScene();
    }
  }

  public setTheme(theme: ThemeMode): void {
    if (this.theme === theme) return;
    this.theme = theme;
    if (this.renderer && !this.disposed) {
      void this.buildTextScene();
    }
  }

  public start(): void {
    if (this.active || this.disposed || !this.renderer) return;
    this.active = true;
    this.lastTime = 0;
    this.lastActivityTime = performance.now();
    this.resize();

    if (this.reducedMotion) {
      this.revealValue.value = 1;
      this.botUniforms.uReveal.value = 1;
    } else {
      const delay = this.visited ? 0.45 : 1.0;
      this.visited = true;
      this.revealValue.value = 0;
      this.botUniforms.uReveal.value = 0;
      gsap.killTweensOf(this.revealValue);
      gsap.to(this.revealValue, {
        value: 1,
        duration: 3.85,
        delay,
        ease: 'power2.out',
      });
    }

    if (!this.hintShown && !this.scrolledOnce) {
      this.hintShown = true;
      this.registerTimer(
        window.setTimeout(() => {
          if (!this.scrolledOnce && this.active) {
            this.cb.onScrollHintState('show');
          }
        }, 1600),
      );
    }

    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  public stop(): void {
    this.active = false;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);
  }

  public resize(): void {
    if (!this.renderer) return;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = this.vw / Math.max(1, this.vh);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.vw, this.vh);

    this.bgTarget.setSize(
      Math.max(1, Math.floor(this.vw * this.dpr)),
      Math.max(1, Math.floor(this.vh * this.dpr)),
    );
    this.lensDisc.material.uniforms.uResolution.value.set(
      this.vw * this.dpr,
      this.vh * this.dpr,
    );
    this.lensDisc.material.uniforms.uAspect.value = this.vw / Math.max(1, this.vh);

    this.updateBotScale();
    if (this.hasMovedMouse === false && this.isTouch) {
      this.targetRotX = 0;
      this.targetRotY = 0;
      this.targetRotZ = 0;
    }
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
    }
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = null;
      if (!this.disposed) {
        void this.buildTextScene();
      }
    }, 120);
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    for (const t of this.timers) window.clearTimeout(t);
    this.timers.length = 0;

    if (this.fallbackEl) {
      this.fallbackEl.remove();
      this.fallbackEl = null;
    }

    if (!this.renderer) {
      this.sharedGeo.dispose();
      return;
    }

    const el = this.renderer.domElement;
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    el.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    el.removeEventListener('wheel', this.onWheelBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('touchstart', this.onTouchStartBound);
    el.removeEventListener('webglcontextlost', this.onContextLostBound);
    el.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.disposeTextScene();
    this.botMeshes.forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.lensDisc.geometry.dispose();
    this.lensDisc.material.dispose();
    this.sharedGeo.dispose();
    this.bgTarget.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
