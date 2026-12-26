import * as THREE from 'three';

export const MEDIA_BASE_URL = 'https://pub-86dc5b5484314368ac5436a674b0d919.r2.dev/';

export interface ProjectItem {
  id: number;
  path: string;
  title: string;
  category: string;
  year: string;
  description: string;
  url: string;
}

const RAW_PROJECTS: ReadonlyArray<[string, string, string, string, string]> = [
  [
    'aaaf/glaze-motion',
    'گلیز',
    'موشن',
    '۱۴۰۵',
    'داستان سه‌بخشی محصول که در آن سرامیک‌های لعاب‌خورده با اسکرول می‌چرخند و آرام می‌گیرند.',
  ],
  [
    'a/obsisidianArea',
    'ابسیدین',
    'تعاملی',
    '۱۴۰۵',
    'قهرمان ادیتوریال که در آن پیکری بال‌دار از دل تایپ بزرگ صفحه بیرون می‌زند.',
  ],
  [
    'aaaf/try-the-look-hero',
    'تست استایل',
    'فروشگاهی',
    '۱۴۰۵',
    'لباس‌ها به محض حرکت نشانگر روی هر آیتم، زنده روی مدل تعویض می‌شوند.',
  ],
  [
    'aaaf/loops-virtual-store',
    'فروشگاه لوپس',
    'فروشگاهی',
    '۱۴۰۵',
    'فروشگاهی مجازی که اتاق به اتاق در آن قدم می‌زنید و محصولات را روی قفسه می‌بینید.',
  ],
  [
    'aaaf/vell-lookbook',
    'لوک‌بوک رانوی',
    'تعاملی',
    '۱۴۰۵',
    'استایل‌ها روی مسیر رانوی حرکت می‌کنند و درست زیر نشانگر شما متوقف می‌شوند.',
  ],
  [
    'uploaded/jackportofplio',
    'پورتفولیو سه‌بعدی',
    'پورتفولیو',
    '۱۴۰۴',
    'صفحه آغازین کاراکترمحور با یک شخصیت سه‌بعدی زنده و پرانرژی.',
  ],
  [
    'aaaf/virtualfit-arc-hero',
    'پرو مجازی',
    'فروشگاهی',
    '۱۴۰۵',
    'لباس‌ها روی قوسی اطراف مانکن می‌چرخند و با انتخاب شما روی تن آن می‌نشینند.',
  ],
  [
    'aaaf/vasari-vhs-hero',
    'قفسه آرشیو',
    'پورتفولیو',
    '۱۴۰۵',
    'آثار به‌شکل نوارهای VHS روی قفسه چیده شده‌اند؛ یکی را بیرون بکشید تا پخش شود.',
  ],
  [
    'aaaf/orvante-agency',
    'آژانس اوروانته',
    'آژانس',
    '۱۴۰۵',
    'صفحه فرود تک‌رنگ یک آژانس خلاقیت با فریم‌های کمپین و گریدی دقیق و فشرده.',
  ],
  [
    'designs/orbit-spher-hero-interactive',
    'کره مدار',
    'تعاملی',
    '۱۴۰۵',
    'کارت‌ها دور هسته‌ای درخشان می‌چرخند؛ بکشید تا بچرخد و برای تمرکز ضربه بزنید.',
  ],
  [
    'aaaf/reelmark-hero-interaction',
    'ریل‌مارک',
    'پلتفرم محتوا',
    '۱۴۰۵',
    'قهرمان پلتفرم سازندگان محتوا با نوار فیلمی که همگام با حرکت شما ورق می‌خورد.',
  ],
  [
    'aaaf/lena-varga-hero',
    'لنا وارگا',
    'پورتفولیو سه‌بعدی',
    '۱۴۰۵',
    'پورتفولیوی بازیگوش یک مجسمه‌ساز سه‌بعدی با کاراکتری نرم و خمیری.',
  ],
  [
    'designs/ink-reveal-hover',
    'جلوه مرکب',
    'هاور',
    '۱۴۰۵',
    'مرکب سیاه در هر نقطه‌ای که نشانگر عبور کند میان حروف تایپ می‌شکفد.',
  ],
  [
    'aaaf/living-portrait-hero',
    'پرتره زنده',
    'پورتفولیو',
    '۱۴۰۵',
    'پرتره‌ای که پلک می‌زند، نفس می‌کشد و با چشم‌هایش نشانگر شما را دنبال می‌کند.',
  ],
  [
    'aaaf/lumen-roof-hero',
    'سولار فاگ',
    'تعاملی',
    '۱۴۰۵',
    'خانه‌ای در گرگ‌ومیش غروب که با یک تغییر میان روز و شب جابه‌جا می‌شود.',
  ],
  [
    'aaaf/axon-hero',
    'اکسون',
    'پورتفولیو',
    '۱۴۰۵',
    'سردیسی از ابر نقاط که میان میدانی آرام از ذرات معلق می‌چرخد.',
  ],
  [
    'aaaf/clothing-rail-hero',
    'رگال لباس',
    'فروشگاهی',
    '۱۴۰۵',
    'پوشاک روی رگال می‌لغزند؛ یکی را بگیرید و برای نمایش نزدیک‌تر جلو بکشید.',
  ],
  [
    'aaaf/facet-glass-hero',
    'شیشه تراش‌خورده',
    'سه‌بعدی',
    '۱۴۰۵',
    'پنل‌های شیشه‌ای تراش‌خورده همزمان با اسکرول نور را بازتاب و شکست می‌دهند.',
  ],
  [
    'aaaf/nomi-hero',
    'دستیار نومی',
    'هوش مصنوعی',
    '۱۴۰۵',
    'یک کاراکتر اسکن‌لاین‌دار شما را با دستیار هوشمند صندوق پیام آشنا می‌کند.',
  ],
  [
    'aaaf/stellarmind-hero',
    'استلارمایند',
    'هوش مصنوعی',
    '۱۴۰۵',
    'فضای ستاره‌ای آرام برای آزمایشگاه پژوهش هوش مصنوعی با حرکت نرم دوربین.',
  ],
  [
    'aaaf/vhs-arc-hero',
    'آرشیو VHS',
    'پورتفولیو',
    '۱۴۰۵',
    'نوارها به‌شکل بادبزنی باز می‌شوند و هر کدام یک پروژه کامل را در دل دارند.',
  ],
  [
    'designs/saffron-3d-webgl-landing',
    'مزرعه زعفران',
    'تعاملی',
    '۱۴۰۵',
    'ذرات طلایی با حرکت روی صفحه شکفته می‌شوند و به کلمات جان می‌دهند.',
  ],
  [
    'designs/roadster-3d-car-landing',
    'رودستر سه‌بعدی',
    'سه‌بعدی',
    '۱۴۰۵',
    'میز گردان خودرو با تغییر آنی رنگ بدنه و طراحی رینگ‌ها در زمان واقعی.',
  ],
  [
    'aaaf/kinestra-card-story-v2',
    'داستان کارت‌ها',
    'تعاملی',
    '۱۴۰۵',
    'روایتی در قالب کارت‌های روی‌هم که با هر اسکرول ورق می‌خورند.',
  ],
  ['a/3dcha', 'استودیو کاراکتر', 'تعاملی', '۱۴۰۵', ''],
  ['designs/finsmith-fish-3d', 'فین‌اسمیت', 'سه‌بعدی', '۱۴۰۵', ''],
  ['aaaf/vante-ribbon-hero', 'ربان وانته', 'موشن', '۱۴۰۵', ''],
  ['designs/honey-bee-melli-landing', 'ملی', 'تعاملی', '۱۴۰۵', ''],
  ['aaaf/oraciteslArea', 'اوراسایت', 'تعاملی', '۱۴۰۵', ''],
  ['aaaf/fernhollow', 'دره گل‌ها', 'سه‌بعدی', '۱۴۰۵', ''],
];

export const ALL_PROJECTS: ProjectItem[] = RAW_PROJECTS.map(
  ([path, title, category, year, description], idx) => ({
    id: idx + 1,
    path,
    title,
    category,
    year,
    description,
    url: `${MEDIA_BASE_URL}${path}.mp4`,
  }),
);

export const GALLERY_PROJECTS: ProjectItem[] = ALL_PROJECTS.slice(0, 20);
export const INDEX_PROJECTS: ProjectItem[] = ALL_PROJECTS.slice(0, 24);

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
    maxConcurrentLoads: isSlowNetwork ? 2 : isLowEndDevice ? 3 : 4,
    maxPlayingSphereVideos: isLowEndDevice || isSlowNetwork ? 6 : 10,
    introTimeoutMs: isSlowNetwork ? 9000 : 14000,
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
 * Creates a VideoTexture that only uploads to the GPU when a real new decoded frame arrives
 * (uses requestVideoFrameCallback where supported, cutting GPU bandwidth dramatically with zero visual loss).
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

  const vWithRvfc = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: () => void) => number;
    cancelVideoFrameCallback?: (handle: number) => void;
  };

  let handle = 0;
  let stopped = false;

  if (typeof vWithRvfc.requestVideoFrameCallback === 'function') {
    const onFrame = () => {
      if (stopped) return;
      texture.needsUpdate = true;
      handle = vWithRvfc.requestVideoFrameCallback!(onFrame);
    };
    handle = vWithRvfc.requestVideoFrameCallback(onFrame);
  }

  return {
    texture,
    dispose: () => {
      stopped = true;
      if (handle && typeof vWithRvfc.cancelVideoFrameCallback === 'function') {
        vWithRvfc.cancelVideoFrameCallback(handle);
      }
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

export function waitForFonts(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    return document.fonts.ready.then(() => undefined);
  }
  return Promise.resolve();
}
