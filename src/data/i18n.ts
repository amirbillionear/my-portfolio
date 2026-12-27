import { type ProjectItem, type RouteId, toFaDigits } from './projects';

export type Locale = 'fa' | 'en';

const STORAGE_KEY = 'amir-ai-lang';

export function getInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'fa';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'fa') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'fa';
}

export function saveLocale(locale: Locale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors
  }
}

export function applyDocumentLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr';
  document.title = UI_COPY[locale].pageTitle;
}

export function formatDigits(value: string | number, locale: Locale): string {
  const str = String(value);
  return locale === 'fa' ? toFaDigits(str) : str;
}

interface ProjectTranslation {
  title: string;
  category: string;
  year: string;
  description: string;
}

const PROJECT_TRANSLATIONS_EN: Record<number, ProjectTranslation> = {
  1: {
    title: 'Coffee Commercial',
    category: 'Commercial',
    year: '2026',
    description:
      'A 3D coffee commercial featuring cinematic lighting, fluid simulation, and luxury editorial pacing.',
  },
  2: {
    title: 'Porsche',
    category: 'Automotive 3D',
    year: '2026',
    description:
      'A photorealistic Porsche showcase with accurate paint shaders, dynamic camera moves, and crisp reflections.',
  },
  3: {
    title: 'Building Construction',
    category: 'Architectural 3D',
    year: '2026',
    description:
      'A step-by-step architectural build sequence revealing modern structure, detail, and daylight mood.',
  },
  4: {
    title: 'Benz Driver',
    category: 'Automotive 3D',
    year: '2026',
    description:
      'A cinematic Mercedes-Benz driving story highlighting interior craftsmanship, speed, and dramatic lighting.',
  },
  5: {
    title: 'Music & Page Transitions',
    category: 'Motion Graphics',
    year: '2026',
    description:
      'Rhythmic audio cues paired with fluid page transitions in a modern interactive visual flow.',
  },
  6: {
    title: 'Jacket Turntable',
    category: 'Commercial',
    year: '2026',
    description:
      'A 3D apparel turntable emphasizing woven fabric texture, silhouette, and controlled studio lighting.',
  },
  7: {
    title: 'City Atmosphere',
    category: 'Architectural 3D',
    year: '2026',
    description:
      'A wide urban scene blending contemporary architecture, environmental motion, and living atmosphere.',
  },
  8: {
    title: 'Interior Walkthrough',
    category: 'Architectural 3D',
    year: '2026',
    description:
      'A calm visual tour of a minimalist interior with natural materials, soft daylight, and tactile finishes.',
  },
  9: {
    title: 'Floor Breakdown',
    category: 'Architectural 3D',
    year: '2026',
    description:
      'An exploded, interactive floor-by-floor architectural presentation with clean motion graphics.',
  },
  10: {
    title: 'Follower',
    category: '3D Motion',
    year: '2026',
    description:
      'A smooth 3D camera chase sequence focused on depth of field, sculptural form, and visual tempo.',
  },
  11: {
    title: 'Family Drive',
    category: 'Automotive 3D',
    year: '2026',
    description:
      'An urban family driving spot shaped by warm golden light and a grounded, contemporary narrative.',
  },
  12: {
    title: 'Formula One',
    category: 'Automotive 3D',
    year: '2026',
    description:
      'A high-velocity Formula One 3D sequence framed with dramatic angles and crisp kinetic energy.',
  },
  13: {
    title: 'Jewelry Boutique',
    category: 'Commercial',
    year: '2026',
    description:
      'A concise boutique showcase crafted with luxury gold reflections, warm glints, and minimal framing.',
  },
};

export function getLocalizedProject(item: ProjectItem, locale: Locale): ProjectTranslation {
  if (locale === 'en') {
    const en = PROJECT_TRANSLATIONS_EN[item.id];
    if (en) return en;
  }
  return {
    title: item.title,
    category: item.category,
    year: item.year,
    description: item.description,
  };
}

export interface AboutStopCopy {
  type: 'paragraph' | 'list' | 'chapter' | 'quote' | 'awards' | 'contact';
  heading?: string;
  numeral?: string;
  body?: string;
  items?: string[];
  quote?: string;
  attribution?: string;
  email?: string;
  projectsLink?: string;
  availability?: string;
}

export interface LocaleCopy {
  pageTitle: string;
  brand: string;
  brandAria: string;
  dock: {
    navAria: string;
    menuAria: string;
    menuNote: string;
    tabs: Record<RouteId, { label: string; num: string }>;
    menuRows: Array<{ id: RouteId; label: string; num: string }>;
  };
  sections: {
    gallery: string;
    projects: string;
    about: string;
  };
  gallery: {
    sideLeft: string;
    sideRight: string;
    hint: string;
    inspect: string;
    close: string;
    overviewAriaPrefix: string;
    overviewFallbackAria: string;
    tags: {
      preview: string;
      render3d: string;
      blenderSync: string;
    };
  };
  projects: {
    headlineStrong: string;
    headlineRest: string;
    headlineMobile1: string;
    headlineMobile2: string;
    viewBubble: string;
    footer: string;
    footerMobileLeft: string;
    footerMobileRight: string;
    lightboxFallbackAria: string;
  };
  pip: {
    mainLabel: string;
    blenderLabel: string;
    swap: string;
    showingPrefix: string;
    swapToLargePrefix: string;
    swapAria: (from: string, to: string) => string;
  };
  about: {
    scrollHint: string;
    arrow: string;
    headlineFull: string;
    headlineLines: string[];
    tmKeyword: string;
    subPrefix: string;
    subLink: string;
    stops: AboutStopCopy[];
  };
}

export const UI_COPY: Record<Locale, LocaleCopy> = {
  fa: {
    pageTitle: 'AMIR AI — استودیو موشن و طراحی سه‌بعدی',
    brand: 'AMIR AI',
    brandAria: 'بازگشت به گالری AMIR AI',
    dock: {
      navAria: 'منوی اصلی',
      menuAria: 'باز و بسته کردن منو',
      menuNote: 'برای پروژه‌های منتخب از دی‌ماه در دسترس هستم.',
      tabs: {
        gallery: { label: 'گالری', num: '۱' },
        projects: { label: 'پروژه‌ها', num: '۲' },
        about: { label: 'درباره', num: '۳' },
      },
      menuRows: [
        { id: 'about', label: 'استودیو', num: '۰۳' },
        { id: 'projects', label: 'فهرست', num: '۰۲' },
        { id: 'gallery', label: 'کره', num: '۰۱' },
      ],
    },
    sections: {
      gallery: 'کره گالری',
      projects: 'فهرست پروژه‌ها',
      about: 'درباره AMIR AI',
    },
    gallery: {
      sideLeft: 'AMIR AI',
      sideRight: 'طراح موشن و برند',
      hint: 'برای کاوش بکشید',
      inspect: 'بررسی',
      close: 'بستن',
      overviewAriaPrefix: 'معرفی',
      overviewFallbackAria: 'معرفی پروژه',
      tags: {
        preview: 'ویدیو پیش‌نمایش',
        render3d: 'رندر سه‌بعدی',
        blenderSync: 'مقایسه هم‌زمان بلندر',
      },
    },
    projects: {
      headlineStrong: 'گزیده‌ای از ',
      headlineRest: 'وب‌سایت‌های موشن و تعاملی',
      headlineMobile1: 'گزیده‌ای از وب‌سایت‌های',
      headlineMobile2: 'موشن و تعاملی',
      viewBubble: 'نمایش',
      footer: 'AMIR AI — فهرست آثار ۱۳۹۸–۱۴۰۵',
      footerMobileLeft: 'فهرست ۱۳۹۸–۱۴۰۵',
      footerMobileRight: 'AMIR AI',
      lightboxFallbackAria: 'پیش‌نمایش پروژه',
    },
    pip: {
      mainLabel: 'نسخه اصلی',
      blenderLabel: 'مدل بلندر',
      swap: 'جابه‌جایی',
      showingPrefix: 'در حال نمایش:',
      swapToLargePrefix: 'جابه‌جایی با نمایشگر بزرگ',
      swapAria: (from, to) => `جابه‌جایی ${from} با ${to}`,
    },
    about: {
      scrollHint: 'اسکرول',
      arrow: '←',
      headlineFull: 'تبدیل سیستم‌های آرام به حرکتی دقیق، پویا و بی‌وقفه؛ موشن™ ماندگار در ذهن‌ها.',
      headlineLines: [
        'تبدیل سیستم‌های آرام به',
        'حرکتی دقیق، پویا و بی‌وقفه',
        'موشن™ ماندگار در ذهن‌ها.',
      ],
      tmKeyword: 'موشن™',
      subPrefix: 'در حال حاضر در ',
      subLink: 'استودیو AMIR AI®',
      stops: [
        {
          type: 'paragraph',
          heading: 'موشن',
          body: 'فیلم‌های محصول، موشن رابط کاربری و حلقه‌های سه‌بعدی که محصول را در چند ثانیه روایت می‌کنند.',
        },
        {
          type: 'list',
          heading: 'تعاملی',
          items: ['وب‌سایت‌های WebGL', 'داستان‌های اسکرولی', 'توسعه خلاقانه', 'نمونه‌سازی سریع'],
        },
        {
          type: 'chapter',
          heading: 'بخش یک  ·  مهارت',
          numeral: 'I',
          body: 'ابزارها هر فصل تغییر می‌کنند، اما عادت به تمام کردن کارها هیچ‌گاه دیر نمی‌رسد.',
        },
        {
          type: 'quote',
          quote: '«شلوغ بودن آسان است؛ آرامش نیازمند هنر است.»',
          attribution: '— یادداشت استودیو، ۱۴۰۳',
        },
        {
          type: 'awards',
          heading: 'افتخارات',
          items: [
            '۰۶  سایت برتر روز',
            '۰۳  جایزه موشن',
            '۰۲  داوری تایپوگرافی',
            '۱۴  سال تجربه موشن',
          ],
        },
        {
          type: 'paragraph',
          heading: 'هویت',
          body: 'سیستم‌های برند و کارگردانی تایپ که در حرکت به اندازه سکون درخشان‌اند.',
        },
        {
          type: 'chapter',
          heading: 'بخش دو  ·  ریتم',
          numeral: 'II',
          body: 'رابط‌های کاربری موسیقی قابل لمس‌اند؛ زمان‌بندی حس یک صفحه را می‌سازد.',
        },
        {
          type: 'list',
          heading: 'مشتریان منتخب',
          items: ['هالدن', 'اوارو', 'ولمو لبز', 'فیلدهاوس', 'مارلو بایکس'],
        },
        {
          type: 'quote',
          quote: '«عمداً چیزی را بشکنید، سپس بهترین بخش آن را نگه دارید.»',
          attribution: '— یادداشت استودیو، ۱۴۰۴',
        },
        {
          type: 'contact',
          heading: 'تماس',
          email: '← hello@amir-ai.studio',
          projectsLink: '← مشاهده فهرست کامل آثار',
          availability: 'رزرو پروژه از دی‌ماه',
        },
      ],
    },
  },
  en: {
    pageTitle: 'AMIR AI — Motion & 3D Design Studio',
    brand: 'AMIR AI',
    brandAria: 'Back to AMIR AI gallery',
    dock: {
      navAria: 'Main navigation',
      menuAria: 'Toggle menu',
      menuNote: 'Available for select projects starting January.',
      tabs: {
        gallery: { label: 'Gallery', num: '1' },
        projects: { label: 'Projects', num: '2' },
        about: { label: 'About', num: '3' },
      },
      menuRows: [
        { id: 'about', label: 'Studio', num: '03' },
        { id: 'projects', label: 'Index', num: '02' },
        { id: 'gallery', label: 'Sphere', num: '01' },
      ],
    },
    sections: {
      gallery: 'Gallery Sphere',
      projects: 'Projects Index',
      about: 'About AMIR AI',
    },
    gallery: {
      sideLeft: 'AMIR AI',
      sideRight: 'Motion & 3D Designer',
      hint: 'Drag to explore',
      inspect: 'Inspect',
      close: 'Close',
      overviewAriaPrefix: 'Overview of',
      overviewFallbackAria: 'Project overview',
      tags: {
        preview: 'Preview Video',
        render3d: '3D Render',
        blenderSync: 'Synced Blender View',
      },
    },
    projects: {
      headlineStrong: 'Selected ',
      headlineRest: 'motion & interactive websites',
      headlineMobile1: 'Selected motion &',
      headlineMobile2: 'interactive websites',
      viewBubble: 'View',
      footer: 'AMIR AI — Index 2019–2026',
      footerMobileLeft: 'AMIR AI',
      footerMobileRight: 'Index 2019–2026',
      lightboxFallbackAria: 'Project preview',
    },
    pip: {
      mainLabel: 'Main Render',
      blenderLabel: 'Blender View',
      swap: 'Swap',
      showingPrefix: 'Showing:',
      swapToLargePrefix: 'Swap into main viewer',
      swapAria: (from, to) => `Swap ${from} with ${to}`,
    },
    about: {
      scrollHint: 'Scroll',
      arrow: '→',
      headlineFull: 'Turning quiet systems into precise, fluid motion™ built to stay remembered.',
      headlineLines: [
        'Turning quiet systems into',
        'precise, fluid motion that',
        'stays™ vivid in memory.',
      ],
      tmKeyword: 'stays™',
      subPrefix: 'Currently at ',
      subLink: 'AMIR AI Studio®',
      stops: [
        {
          type: 'paragraph',
          heading: 'Motion',
          body: 'Product films, UI choreography, and 3D loops built to explain a story in seconds.',
        },
        {
          type: 'list',
          heading: 'Interactive',
          items: ['WebGL websites', 'Scroll narratives', 'Creative engineering', 'Rapid prototyping'],
        },
        {
          type: 'chapter',
          heading: 'Part One  ·  Craft',
          numeral: 'I',
          body: 'Tools shift every season, yet the discipline to finish well never goes out of date.',
        },
        {
          type: 'quote',
          quote: '“Noise is easy. Calm takes real craft.”',
          attribution: '— Studio Note, 2024',
        },
        {
          type: 'awards',
          heading: 'Recognition',
          items: [
            '06  Site of the Day',
            '03  Motion Awards',
            '02  Type Jury Mentions',
            '14  Years in Motion',
          ],
        },
        {
          type: 'paragraph',
          heading: 'Identity',
          body: 'Brand systems and type direction that feel just as crisp in motion as in stillness.',
        },
        {
          type: 'chapter',
          heading: 'Part Two  ·  Tempo',
          numeral: 'II',
          body: 'Interfaces are tactile music; timing shapes the emotion of every frame.',
        },
        {
          type: 'list',
          heading: 'Select Clients',
          items: ['Halden', 'Ovaro', 'Velmo Labs', 'Fieldhouse', 'Marlow Bikes'],
        },
        {
          type: 'quote',
          quote: '“Break something deliberately, then keep the sharpest piece.”',
          attribution: '— Studio Note, 2025',
        },
        {
          type: 'contact',
          heading: 'Contact',
          email: 'hello@amir-ai.studio →',
          projectsLink: 'View full archive →',
          availability: 'Booking from January',
        },
      ],
    },
  },
};
