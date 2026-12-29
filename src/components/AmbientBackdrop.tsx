import { useEffect, useRef } from 'react';
import type { ThemeMode } from '../data/theme';
import { prefersReducedMotion } from '../data/projects';

interface AmbientBackdropProps {
  theme: ThemeMode;
}

interface StarParticle {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  vx: number;
  vy: number;
  depth: number;
  tint: string;
  cross: boolean;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
}

interface SinePhoton {
  waveIndex: number; // -1 for ambient stray micro-dot
  u: number;         // normalized x position along wave (0..1)
  offsetY: number;   // tiny perpendicular cluster jitter
  r: number;         // ultra-fine radius (0.45..1.15 px)
  alpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  driftSpeed: number;
  colorRgb: string;
  // For ambient strays only
  strayX: number;
  strayY: number;
  strayVy: number;
}

interface WaveRibbon {
  yFrac: number;
  amp: number;
  freq: number;
  speed: number;
  phase: number;
  tilt: number; // gentle diagonal slope in pixels across viewport
}

const STAR_TINTS = [
  '255, 255, 255',
  '220, 234, 255',
  '198, 218, 255',
  '244, 239, 255',
  '255, 247, 230',
];

const PHOTON_COLORS = [
  '37, 99, 235',   // royal azure
  '59, 130, 246',  // crisp blue
  '14, 165, 233',  // luminous sky
  '96, 165, 250',  // soft electric blue
  '29, 78, 216',   // deep sapphire
];

/**
 * Full-viewport ambient canvas rendered cleanly behind all views:
 * - Dark mode: deep galaxy obsidian with twinkling multi-depth stars & faint nebula glow.
 * - Light mode: silk pearl white with ultra-fine blue luminous micro-dots flowing in sinusoidal wave ribbons.
 */
export function AmbientBackdrop({ theme }: AmbientBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, vw <= 640 ? 1 : 1.25);
    let rafId = 0;
    let lastTime = 0;
    let elapsed = 0;
    let nextShootAt = 4 + Math.random() * 6;
    let shootingStar: ShootingStar | null = null;
    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;

    let stars: StarParticle[] = [];
    let waves: WaveRibbon[] = [];
    let photons: SinePhoton[] = [];

    const seedParticles = () => {
      const area = vw * vh;
      const starCount = Math.max(95, Math.min(260, Math.round(area / 6200)));
      stars = Array.from({ length: starCount }, (_, i) => {
        const depth = 0.25 + Math.random() * 0.85;
        const isBright = i % 19 === 0;
        const r = isBright ? 1.4 + Math.random() * 1.15 : 0.45 + Math.random() * 1.15 * depth;
        return {
          x: Math.random() * vw,
          y: Math.random() * vh,
          r,
          alpha: isBright ? 0.88 : 0.28 + Math.random() * 0.62,
          twinkleSpeed: 0.7 + Math.random() * 2.1,
          twinklePhase: Math.random() * Math.PI * 2,
          vx: (Math.random() - 0.5) * 4.5 * depth,
          vy: (1.5 + Math.random() * 4.2) * depth,
          depth,
          tint: STAR_TINTS[i % STAR_TINTS.length],
          cross: isBright,
        };
      });

      // Five flowing sinusoidal wave ribbons spanning the canvas
      const baseAmp = Math.min(vh * 0.095, 76);
      waves = [
        { yFrac: 0.19, amp: baseAmp * 0.78, freq: 1.75, speed: 0.42, phase: 0.2, tilt: 40 },
        { yFrac: 0.36, amp: baseAmp * 1.05, freq: 2.1, speed: 0.34, phase: 1.7, tilt: -54 },
        { yFrac: 0.52, amp: baseAmp * 0.92, freq: 1.55, speed: 0.46, phase: 3.1, tilt: 28 },
        { yFrac: 0.69, amp: baseAmp * 1.1, freq: 2.25, speed: 0.31, phase: 4.5, tilt: -42 },
        { yFrac: 0.84, amp: baseAmp * 0.72, freq: 1.85, speed: 0.38, phase: 5.4, tilt: 34 },
      ];

      // Ultra-fine blue luminous micro-dots clustered mostly along the sine curves (~86%)
      const totalMicroDots = Math.max(240, Math.min(540, Math.round(area / 3200)));
      const onWaveCount = Math.round(totalMicroDots * 0.86);
      const strayCount = totalMicroDots - onWaveCount;

      const list: SinePhoton[] = [];

      for (let i = 0; i < onWaveCount; i++) {
        const waveIndex = i % waves.length;
        // Distribute evenly with gentle randomness so particles form cohesive silky chains
        const u = (i / onWaveCount + Math.random() * 0.03) % 1;
        // Gaussian-like tight clustering around the sine centerline
        const spread = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
        const strandOffset = ((i % 3) - 1) * 7.5; // 3 delicate parallel micro-threads per wave
        const offsetY = strandOffset + spread * 24;
        list.push({
          waveIndex,
          u,
          offsetY,
          r: 0.45 + Math.random() * 0.68,
          alpha: 0.32 + Math.random() * 0.58,
          twinkleSpeed: 1.1 + Math.random() * 2.6,
          twinklePhase: Math.random() * Math.PI * 2,
          driftSpeed: 0.008 + Math.random() * 0.012,
          colorRgb: PHOTON_COLORS[i % PHOTON_COLORS.length],
          strayX: 0,
          strayY: 0,
          strayVy: 0,
        });
      }

      for (let i = 0; i < strayCount; i++) {
        list.push({
          waveIndex: -1,
          u: 0,
          offsetY: 0,
          r: 0.38 + Math.random() * 0.52,
          alpha: 0.16 + Math.random() * 0.34,
          twinkleSpeed: 0.8 + Math.random() * 2.0,
          twinklePhase: Math.random() * Math.PI * 2,
          driftSpeed: 0,
          colorRgb: PHOTON_COLORS[(i + 2) % PHOTON_COLORS.length],
          strayX: Math.random() * vw,
          strayY: Math.random() * vh,
          strayVy: -(2 + Math.random() * 6),
        });
      }

      photons = list;
    };

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, vw <= 640 ? 1 : 1.25);
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedParticles();
      if (reduced) tick(performance.now());
    };

    const drawGalaxyDark = (dt: number) => {
      const bgGrad = ctx.createRadialGradient(
        vw * 0.5 + smoothPX * 20,
        vh * 0.34 + smoothPY * 16,
        Math.min(vw, vh) * 0.05,
        vw * 0.5,
        vh * 0.5,
        Math.hypot(vw, vh) * 0.72,
      );
      bgGrad.addColorStop(0, '#0f1322');
      bgGrad.addColorStop(0.42, '#0a0b12');
      bgGrad.addColorStop(1, '#040407');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, vw, vh);

      const neb1 = ctx.createRadialGradient(
        vw * 0.22 - smoothPX * 16,
        vh * 0.28 - smoothPY * 12,
        0,
        vw * 0.22,
        vh * 0.28,
        Math.max(vw, vh) * 0.42,
      );
      neb1.addColorStop(0, 'rgba(66, 92, 185, 0.14)');
      neb1.addColorStop(0.5, 'rgba(42, 48, 118, 0.06)');
      neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, vw, vh);

      const neb2 = ctx.createRadialGradient(
        vw * 0.78 + smoothPX * 18,
        vh * 0.68 + smoothPY * 14,
        0,
        vw * 0.78,
        vh * 0.68,
        Math.max(vw, vh) * 0.4,
      );
      neb2.addColorStop(0, 'rgba(88, 62, 165, 0.11)');
      neb2.addColorStop(0.55, 'rgba(34, 42, 92, 0.04)');
      neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, vw, vh);

      ctx.save();
      ctx.translate(vw * 0.5, vh * 0.5);
      ctx.rotate(-0.34);
      const bandGrad = ctx.createLinearGradient(0, -vh * 0.24, 0, vh * 0.24);
      bandGrad.addColorStop(0, 'rgba(120, 148, 225, 0)');
      bandGrad.addColorStop(0.5, 'rgba(130, 156, 235, 0.045)');
      bandGrad.addColorStop(1, 'rgba(120, 148, 225, 0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(-vw, -vh * 0.24, vw * 2, vh * 0.48);
      ctx.restore();

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!reduced) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (s.x < -10) s.x = vw + 10;
          if (s.x > vw + 10) s.x = -10;
          if (s.y > vh + 10) {
            s.y = -10;
            s.x = Math.random() * vw;
          }
        }
        const px = s.x + smoothPX * 16 * s.depth;
        const py = s.y + smoothPY * 12 * s.depth;
        const twinkle = reduced
          ? 1
          : 0.62 + 0.38 * Math.sin(elapsed * s.twinkleSpeed + s.twinklePhase);
        const a = s.alpha * twinkle;

        if (s.cross) {
          const glow = ctx.createRadialGradient(px, py, 0, px, py, s.r * 5.2);
          glow.addColorStop(0, `rgba(${s.tint}, ${a * 0.6})`);
          glow.addColorStop(0.35, `rgba(170, 204, 255, ${a * 0.2})`);
          glow.addColorStop(1, 'rgba(170, 204, 255, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(px, py, s.r * 5.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = `rgba(${s.tint}, ${a * 0.85})`;
          ctx.lineWidth = 0.8;
          const arm = s.r * 3.4 * (0.85 + 0.15 * twinkle);
          ctx.beginPath();
          ctx.moveTo(px - arm, py);
          ctx.lineTo(px + arm, py);
          ctx.moveTo(px, py - arm);
          ctx.lineTo(px, py + arm);
          ctx.stroke();
        }

        ctx.fillStyle = `rgba(${s.tint}, ${a})`;
        ctx.beginPath();
        ctx.arc(px, py, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reduced) {
        if (!shootingStar && elapsed >= nextShootAt) {
          shootingStar = {
            x: Math.random() * vw * 0.72,
            y: Math.random() * vh * 0.34,
            vx: 420 + Math.random() * 220,
            vy: 150 + Math.random() * 110,
            len: 90 + Math.random() * 75,
            life: 0,
            maxLife: 0.95 + Math.random() * 0.45,
          };
          nextShootAt = elapsed + 6.5 + Math.random() * 9;
        }
        if (shootingStar) {
          const st = shootingStar;
          st.life += dt;
          st.x += st.vx * dt;
          st.y += st.vy * dt;
          const progress = st.life / st.maxLife;
          if (progress >= 1 || st.x > vw + 200 || st.y > vh + 200) {
            shootingStar = null;
          } else {
            const fade = Math.sin(progress * Math.PI);
            const norm = Math.hypot(st.vx, st.vy);
            const tx = st.x - (st.vx / norm) * st.len;
            const ty = st.y - (st.vy / norm) * st.len;
            const grad = ctx.createLinearGradient(st.x, st.y, tx, ty);
            grad.addColorStop(0, `rgba(255, 255, 255, ${0.85 * fade})`);
            grad.addColorStop(0.25, `rgba(180, 212, 255, ${0.45 * fade})`);
            grad.addColorStop(1, 'rgba(180, 212, 255, 0)');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(st.x, st.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }
      }
    };

    const drawPhotonLight = (dt: number) => {
      // Luminous silk-white background
      const bgGrad = ctx.createRadialGradient(
        vw * 0.5 + smoothPX * 16,
        vh * 0.28 + smoothPY * 12,
        Math.min(vw, vh) * 0.06,
        vw * 0.5,
        vh * 0.5,
        Math.hypot(vw, vh) * 0.78,
      );
      bgGrad.addColorStop(0, '#ffffff');
      bgGrad.addColorStop(0.6, '#f9fbff');
      bgGrad.addColorStop(1, '#eef5ff');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, vw, vh);

      // Extremely delicate azure mist hints behind the sine ribbons
      const mist1 = ctx.createRadialGradient(
        vw * 0.24 - smoothPX * 12,
        vh * 0.32 - smoothPY * 10,
        0,
        vw * 0.24,
        vh * 0.32,
        Math.max(vw, vh) * 0.38,
      );
      mist1.addColorStop(0, 'rgba(96, 165, 250, 0.11)');
      mist1.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = mist1;
      ctx.fillRect(0, 0, vw, vh);

      const mist2 = ctx.createRadialGradient(
        vw * 0.78 + smoothPX * 14,
        vh * 0.68 + smoothPY * 10,
        0,
        vw * 0.78,
        vh * 0.68,
        Math.max(vw, vh) * 0.36,
      );
      mist2.addColorStop(0, 'rgba(56, 189, 248, 0.09)');
      mist2.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = mist2;
      ctx.fillRect(0, 0, vw, vh);

      // Whisper-thin sinusoidal light guide threads underneath the micro-dots
      ctx.save();
      ctx.lineWidth = 0.75;
      for (let w = 0; w < waves.length; w++) {
        const wave = waves[w];
        const baseY = vh * wave.yFrac;
        const grad = ctx.createLinearGradient(0, baseY, vw, baseY);
        grad.addColorStop(0, 'rgba(59, 130, 246, 0)');
        grad.addColorStop(0.25, 'rgba(59, 130, 246, 0.065)');
        grad.addColorStop(0.5, 'rgba(14, 165, 233, 0.085)');
        grad.addColorStop(0.75, 'rgba(59, 130, 246, 0.065)');
        grad.addColorStop(1, 'rgba(59, 130, 246, 0)');
        ctx.strokeStyle = grad;
        ctx.beginPath();
        const segs = Math.max(48, Math.ceil(vw / 24));
        for (let s = 0; s <= segs; s++) {
          const u = s / segs;
          const x = u * vw;
          const y =
            baseY +
            (u - 0.5) * wave.tilt +
            Math.sin(u * Math.PI * 2 * wave.freq + elapsed * wave.speed + wave.phase) * wave.amp +
            smoothPY * (5 + w * 2.2);
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Ultra-fine luminous blue pinpoint dots flowing along the sine waves
      for (let i = 0; i < photons.length; i++) {
        const p = photons[i];
        const twinkle = reduced
          ? 1
          : 0.55 + 0.45 * Math.sin(elapsed * p.twinkleSpeed + p.twinklePhase);
        const a = p.alpha * twinkle;

        let px: number;
        let py: number;

        if (p.waveIndex >= 0) {
          const wave = waves[p.waveIndex];
          if (!reduced) {
            p.u = (p.u + p.driftSpeed * dt) % 1;
          }
          const xBase = p.u * (vw + 40) - 20;
          const ripple = reduced
            ? 0
            : Math.sin(elapsed * 1.4 + p.twinklePhase) * 2.8;
          px = xBase + smoothPX * (6 + p.waveIndex * 2.5);
          py =
            vh * wave.yFrac +
            (p.u - 0.5) * wave.tilt +
            Math.sin(p.u * Math.PI * 2 * wave.freq + elapsed * wave.speed + wave.phase) * wave.amp +
            p.offsetY +
            ripple +
            smoothPY * (5 + p.waveIndex * 2.2);
        } else {
          if (!reduced) {
            p.strayY += p.strayVy * dt;
            if (p.strayY < -8) {
              p.strayY = vh + 8;
              p.strayX = Math.random() * vw;
            }
          }
          px = p.strayX + smoothPX * 8;
          py = p.strayY + smoothPY * 6;
        }

        // Tiny crisp luminous micro-halo (never chunky!)
        ctx.fillStyle = `rgba(${p.colorRgb}, ${a * 0.28})`;
        ctx.beginPath();
        ctx.arc(px, py, p.r * 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Sharp pinpoint luminous blue photon core
        ctx.fillStyle = `rgba(${p.colorRgb}, ${Math.min(1, a * 1.15)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      if (!reduced && lastTime && now - lastTime < 32) { rafId = requestAnimationFrame(tick); return; }
      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      elapsed += dt;
      smoothPX += (pointerX - smoothPX) * 0.04;
      smoothPY += (pointerY - smoothPY) * 0.04;

      if (themeRef.current === 'light') {
        drawPhotonLight(dt);
      } else {
        drawGalaxyDark(dt);
      }

      if (!reduced) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(1, vw) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, vh) - 0.5) * 2;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    if (!reduced) rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  useEffect(() => {
    if (!prefersReducedMotion()) return;
    window.dispatchEvent(new Event('resize'));
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      className="amir-ambient-backdrop"
      aria-hidden="true"
    />
  );
}
