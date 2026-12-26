import * as THREE from 'three';

export const MEDIA_BASE_URL = 'https://cdn.jsdelivr.net/gh/amirbillionear/videos-@main/';

export interface ProjectItem {
  id: number;
  path: string;
  title: string;
  category: string;
  year: string;
  description: string;
  url: string;
  blenderUrl?: string;
}

const RAW_PROJECTS: ReadonlyArray<[string, string | null, string, string, string, string]> = [
  [
    'تبلیغ قهوه اصلی.mp4',
    'تبلیغ قهوه بلندر.mp4',
    'تبلیغ قهوه',
    'تیزر تبلیغاتی',
    '۱۴۰۵',
    'تیزر تبلیغاتی سه‌بعدی قهوه با نورپردازی سینمایی، شبیه‌سازی سیال و ریتم تدوین لوکس.',
  ],
  [
    'پورشه اصلی.mp4',
    'پورشه بلندر.mp4',
    'پورشه',
    'اتوموتیو سه‌بعدی',
    '۱۴۰۵',
    'رندر تبلیغاتی پورشه با متریال بدنه واقعی، حرکت دوربین پویا و بازتاب‌های دقیق نور.',
  ],
  [
    'ساخته شدن ساختمان اصلی.mp4',
    'ساخته شدن ساختمان بلندر.mp4',
    'ساخته شدن ساختمان',
    'معماری سه‌بعدی',
    '۱۴۰۵',
    'انیمیشن مرحله‌به‌مرحله ساخت‌وساز برج و معماری مدرن با جزئیات دقیق سازه و نور روز.',
  ],
  [
    'راننده بنز اصلی.mp4',
    'راننده بنز بلندر.mp4',
    'راننده بنز',
    'اتوموتیو سه‌بعدی',
    '۱۴۰۵',
    'روایت سینمایی حرکت خودروی مرسدس‌بنز با تمرکز بر نورپردازی، حس سرعت و طراحی داخلی.',
  ],
  [
    'موسیقی و سوییچ صفحات اصلی.mp4',
    'موسیقی و سوییچ صفحات بلندر.mp4',
    'موسیقی و سوییچ صفحات',
    'موشن گرافیک',
    '۱۴۰۵',
    'هماهنگی ریتم موسیقی با ترنزیشن و جابه‌جایی نرم صفحات در یک تجربه بصری مدرن.',
  ],
  [
    'ترن کاپشن اصلی.mp4',
    'ترن کاپشن بلندر.mp4',
    'ترن کاپشن',
    'تیزر تبلیغاتی',
    '۱۴۰۵',
    'نمایش سه‌بعدی و چرخش محصول پوشاک با تاکید بر بافت پارچه و نورپردازی استودیویی.',
  ],
  [
    'نما و اتفاقات شهر اصلی.mp4',
    'نما و اتفاقات شهر بلندر.mp4',
    'نما و اتفاقات شهر',
    'معماری سه‌بعدی',
    '۱۴۰۵',
    'پلان باز شهری با ترکیب معماری معاصر، حرکت عناصر محیطی و فضاسازی زنده.',
  ],
  [
    'نمای داخل خونه اصلی.mp4',
    'نمای داخل خونه بلندر.mp4',
    'نمای داخل خانه',
    'معماری سه‌بعدی',
    '۱۴۰۵',
    'تور بصری فضای داخلی با متریال‌های طبیعی، نورپردازی نرم و حس آرامش مینیمال.',
  ],
  [
    'نمایش طبقات اصلی.mp4',
    'نمایش طبقات بلندر.mp4',
    'نمایش طبقات',
    'معماری سه‌بعدی',
    '۱۴۰۵',
    'معرفی تعاملی و تفکیک‌شده طبقات پروژه ساختمانی با حرکت نرم دوربین و گرافیک تمیز.',
  ],
  [
    'دنبال کننده اصلی.mp4',
    'دنبال کننده بلندر.mp4',
    'دنبال‌کننده',
    'موشن سه‌بعدی',
    '۱۴۰۵',
    'حرکت روان و تعقیب دوربین سه‌بعدی با تمرکز بر عمق میدان، فرم و ریتم بصری.',
  ],
  [
    'ماشین حرکت خانوادگی اصلی.mp4',
    'ماشین حرکت خانوادگی بلندر.mp4',
    'حرکت خانوادگی',
    'اتوموتیو سه‌بعدی',
    '۱۴۰۵',
    'تیزر حرکت خودروی خانوادگی در مسیر شهری با نور گرم و روایت صمیمی و مدرن.',
  ],
  [
    'فرمول یک.mp4',
    null,
    'فرمول یک',
    'اتوموتیو سه‌بعدی',
    '۱۴۰۵',
    'سکانس سرعت و موشن سه‌بعدی خودروی فرمول یک با قاب‌بندی سینمایی و فضای پرانرژی.',
  ],
  [
    'طلا فروشی دم در.mp4',
    null,
    'طلا فروشی',
    'تیزر تبلیغاتی',
    '۱۴۰۵',
    'تیزر کوتاه معرفی گالری طلا و جواهر با درخشش نورپردازی لوکس و قاب‌بندی مینیمال.',
  ],
];

export const ALL_PROJECTS: ProjectItem[] = RAW_PROJECTS.map(
  ([fileName, blenderFile, title, category, year, description], idx) => ({
    id: idx + 1,
    path: fileName,
    title,
    category,
    year,
    description,
    url: `${MEDIA_BASE_URL}${encodeURIComponent(fileName)}`,
    blenderUrl: blenderFile ? `${MEDIA_BASE_URL}${encodeURIComponent(blenderFile)}` : undefined,
  }),
);

export const GALLERY_PROJECTS: ProjectItem[] = ALL_PROJECTS;
export const INDEX_PROJECTS: ProjectItem[] = ALL_PROJECTS;

export type RouteId = 'gallery' | 'projects' | 'about';

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

export interface PerfProfile {
  isSlowNetwork: boolean;
  isLowEndDevice: boolean;
  maxConcurrentLoads: number;
  maxPlayingSphereVideos: number;
  introTimeoutMs: number;
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

let cachedPerf: PerfProfile | null = null;

export function getPerfProfile(): PerfProfile {
  if (cachedPerf) return cachedPerf;
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & {
    connection?: NetworkInformationLike;
    deviceMemory?: number;
  }) : null;

  const conn = nav?.connection;
  const eff = conn?.effectiveType ?? '';
  const isSlowNetwork = Boolean(conn?.saveData || eff === 'slow-2g' || eff === '2g' || eff === '3g');
  const cores = nav?.hardwareConcurrency ?? 8;
  const mem = nav?.deviceMemory ?? 8;
  const isLowEndDevice = cores <= 4 || mem <= 4;

  cachedPerf = {
    isSlowNetwork,
    isLowEndDevice,
    maxConcurrentLoads: isSlowNetwork ? 2 : 3,
    // Keep only front-most videos decoding so playback stays silky-smooth with zero lag
    maxPlayingSphereVideos: isLowEndDevice || isSlowNetwork ? 2 : 4,
    introTimeoutMs: isSlowNetwork ? 7500 : 10000,
  };
  return cachedPerf;
}

/**
 * Concurrency-limited priority queue so video downloads never saturate slow internet connections.
 */
export class VideoLoadQueue {
  private queue: Array<() => Promise<void>> = [];
  private active = 0;
  private maxConcurrent: number;

  constructor(maxConcurrent: number) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  public enqueue(task: () => Promise<void>, highPriority = false): void {
    if (highPriority) {
      this.queue.unshift(task);
    } else {
      this.queue.push(task);
    }
    this.pump();
  }

  public clear(): void {
    this.queue.length = 0;
  }

  private pump(): void {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const task = this.queue.shift()!;
      this.active++;
      void task()
        .catch(() => undefined)
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }
}

export function createPreviewVideo(src: string, preload: 'none' | 'metadata' | 'auto' = 'metadata'): HTMLVideoElement {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.preload = preload;
  if (src) {
    video.src = src;
  }
  return video;
}

/**
 * Creates a VideoTexture configured for smooth streaming without mipmap stalls.
 * Three.js r160 already binds requestVideoFrameCallback internally; calling it again would duplicate work per frame.
 */
export function createSmartVideoTexture(video: HTMLVideoElement): {
  texture: THREE.VideoTexture;
  dispose: () => void;
} {
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  if (video.readyState >= 2) {
    texture.needsUpdate = true;
  }

  return {
    texture,
    dispose: () => {
      texture.dispose();
    },
  };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

let cachedSoftwareGl: boolean | null = null;

export function isSoftwareGlContext(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (!gl || gl.isContextLost()) return false;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedSoftwareGl = false;
  }
  return cachedSoftwareGl;
}

export function hardenWebGLContext(gl: WebGLRenderingContext | WebGL2RenderingContext | null): void {
  if (!gl) return;
  if (typeof gl.getShaderInfoLog === 'function') {
    const origGetShaderInfoLog = gl.getShaderInfoLog.bind(gl);
    gl.getShaderInfoLog = (shader: WebGLShader) => origGetShaderInfoLog(shader) ?? '';
  }
  if (typeof gl.getProgramInfoLog === 'function') {
    const origGetProgramInfoLog = gl.getProgramInfoLog.bind(gl);
    gl.getProgramInfoLog = (program: WebGLProgram) => origGetProgramInfoLog(program) ?? '';
  }
}

let webglUnavailable = false;

export function createSafeWebGLRenderer(options: {
  alpha: boolean;
  antialias: boolean;
}): THREE.WebGLRenderer | null {
  if (webglUnavailable || typeof document === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  const attrAttempts: Array<{ name: 'webgl2' | 'webgl' | 'experimental-webgl'; attrs: WebGLContextAttributes }> = [
    {
      name: 'webgl2',
      attrs: {
        alpha: options.alpha,
        antialias: options.antialias,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      },
    },
    {
      name: 'webgl2',
      attrs: {
        alpha: options.alpha,
        antialias: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
        failIfMajorPerformanceCaveat: false,
      },
    },
    {
      name: 'webgl',
      attrs: {
        alpha: options.alpha,
        antialias: options.antialias,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      },
    },
    {
      name: 'experimental-webgl',
      attrs: {
        alpha: options.alpha,
        antialias: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      },
    },
  ];

  let ctx: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  let resolvedAntialias = false;

  for (const attempt of attrAttempts) {
    try {
      const candidate = canvas.getContext(attempt.name, attempt.attrs) as
        | WebGLRenderingContext
        | WebGL2RenderingContext
        | null;
      if (candidate && !candidate.isContextLost()) {
        ctx = candidate;
        resolvedAntialias = Boolean(attempt.attrs.antialias);
        break;
      }
    } catch {
      // Try next safer WebGL configuration
    }
  }

  if (!ctx) {
    webglUnavailable = true;
    return null;
  }

  try {
    hardenWebGLContext(ctx);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      context: ctx,
      alpha: options.alpha,
      antialias: resolvedAntialias,
    });
    const gl = renderer.getContext();
    if (!gl || gl.isContextLost()) {
      renderer.dispose();
      webglUnavailable = true;
      return null;
    }
    return renderer;
  } catch {
    webglUnavailable = true;
    return null;
  }
}

export function supportsHalfFloatRT(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl || gl.isContextLost()) return false;
  try {
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (isWebGL2) {
      return Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    }
    return Boolean(gl.getExtension('OES_texture_half_float') && gl.getExtension('EXT_color_buffer_half_float'));
  } catch {
    return false;
  }
}

export function scheduleAfterDraw(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  cb: () => void,
  registerTimer: (id: number) => void,
): void {
  if (!gl || gl.isContextLost()) {
    registerTimer(window.setTimeout(cb, 250));
    return;
  }
  const gl2 = gl as WebGL2RenderingContext;
  if (typeof gl2.fenceSync === 'function') {
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      registerTimer(window.setTimeout(cb, 80));
      return;
    }
    gl2.flush();
    const poll = () => {
      if (gl2.isContextLost()) {
        registerTimer(window.setTimeout(cb, 250));
        return;
      }
      const state = gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
      if (state === gl2.UNSIGNALED) {
        registerTimer(window.setTimeout(poll, 5));
      } else {
        gl2.deleteSync(sync);
        registerTimer(window.setTimeout(cb, 80));
      }
    };
    registerTimer(window.setTimeout(poll, 5));
  } else {
    registerTimer(window.setTimeout(cb, 80));
  }
}

export function waitForFonts(timeoutMs = 2500): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    return Promise.race([
      document.fonts.ready.then(() => undefined),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, timeoutMs);
      }),
    ]);
  }
  return Promise.resolve();
}
