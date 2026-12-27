import { useEffect, useRef } from 'react';
import type { ThemeMode } from '../data/theme';

export interface LiquidTransitionJob {
  id: number;
  target: ThemeMode;
}

interface LiquidThemeTransitionProps {
  job: LiquidTransitionJob | null;
  onCommitTheme: (target: ThemeMode) => void;
  onDone: () => void;
}

interface PourDrop {
  xFrac: number;
  amp: number;
  width: number;
  phase: number;
  speed: number;
}

interface CurtainParticle {
  x: number;
  y: number;
  r: number;
  alpha: number;
  vy: number;
  tint: string;
  isStar: boolean;
}

/**
 * Full-screen viscous liquid paint pour curtain transitioning between themes:
 * - Light: glossy pure-white liquid loaded with luminous blue photons sliding down from the top.
 * - Dark: velvety obsidian galaxy filled with sparkling stars pouring down from the top.
 */
export function LiquidThemeTransition({
  job,
  onCommitTheme,
  onDone,
}: LiquidThemeTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCommitRef = useRef(onCommitTheme);
  const onDoneRef = useRef(onDone);
  onCommitRef.current = onCommitTheme;
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!job) return;
    const canvas = canvasRef.current;
    if (!canvas) {
      onCommitRef.current(job.target);
      onDoneRef.current();
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onCommitRef.current(job.target);
      onDoneRef.current();
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(vw * dpr));
    canvas.height = Math.max(1, Math.floor(vh * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const toLight = job.target === 'light';
    const startTime = performance.now();
    // Phase 1: liquid pours down covering whole screen (0 -> 0.56)
    // Phase 2: brief lush settle & commit theme underneath (0.56 -> 0.64)
    // Phase 3: silky fade-out dissolving seamlessly into live ambient canvas (0.64 -> 1.0)
    const duration = 1280;
    let committed = false;
    let rafId = 0;

    // Thick paint drip lobes spanning the full width
    const lobes: PourDrop[] = [
      { xFrac: 0.08, amp: 58, width: 0.14, phase: 0.2, speed: 1.05 },
      { xFrac: 0.24, amp: 108, width: 0.16, phase: 1.4, speed: 1.18 },
      { xFrac: 0.42, amp: 76, width: 0.13, phase: 2.8, speed: 0.96 },
      { xFrac: 0.58, amp: 132, width: 0.17, phase: 0.9, speed: 1.24 },
      { xFrac: 0.76, amp: 92, width: 0.15, phase: 3.6, speed: 1.08 },
      { xFrac: 0.91, amp: 68, width: 0.14, phase: 2.1, speed: 1.14 },
    ];

    const starPalette = ['255,255,255', '210,232,255', '186,210,255', '242,232,255'];
    const photonPalette = ['37,99,235', '59,130,246', '14,165,233', '96,165,250'];
    const pCount = toLight
      ? Math.min(340, Math.max(180, Math.round((vw * vh) / 4800)))
      : Math.min(180, Math.max(90, Math.round((vw * vh) / 9000)));
    const particles: CurtainParticle[] = Array.from({ length: pCount }, (_, i) => {
      const palette = toLight ? photonPalette : starPalette;
      if (toLight) {
        const band = i % 5;
        const u = (i / pCount + Math.random() * 0.02) % 1;
        const yBand = vh * (0.16 + band * 0.17);
        const sineY = Math.sin(u * Math.PI * 3.8 + band * 1.4) * Math.min(vh * 0.08, 62);
        const jitter = ((Math.random() + Math.random()) / 2 - 0.5) * 26;
        return {
          x: u * vw,
          y: yBand + sineY + jitter,
          r: 0.45 + Math.random() * 0.65,
          alpha: 0.38 + Math.random() * 0.52,
          vy: 26 + Math.random() * 44,
          tint: palette[i % palette.length],
          isStar: false,
        };
      }
      const isHero = i % 10 === 0;
      return {
        x: Math.random() * vw,
        y: Math.random() * vh,
        r: isHero ? 1.6 + Math.random() * 1.4 : 0.55 + Math.random() * 1.25,
        alpha: isHero ? 0.95 : 0.35 + Math.random() * 0.55,
        vy: 30 + Math.random() * 65,
        tint: palette[i % palette.length],
        isStar: isHero,
      };
    });

    const getWaveY = (x: number, progress: number, elapsedSec: number): number => {
      // Viscous ease-in-out acceleration as heavy paint cascades from top
      const eased =
        progress < 0.5
          ? 2.2 * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 2.2) / 2;
      const base = -140 + eased * (vh + 330);

      // Drip amplitude builds as it slides down, then flattens smoothly once past bottom
      const dripStrength = Math.sin(Math.min(1, progress * 1.05) * Math.PI);
      const xFrac = x / Math.max(1, vw);
      let wave =
        Math.sin(xFrac * Math.PI * 5 + elapsedSec * 3.2) * 14 * dripStrength +
        Math.cos(xFrac * Math.PI * 9 - elapsedSec * 2.4) * 7 * dripStrength;

      for (let i = 0; i < lobes.length; i++) {
        const l = lobes[i];
        const dist = (xFrac - l.xFrac) / l.width;
        const bell = Math.exp(-(dist * dist * 2.6));
        wave += bell * l.amp * dripStrength * (0.78 + 0.22 * Math.sin(elapsedSec * l.speed * 2 + l.phase));
      }
      return base + wave;
    };

    const traceLiquidPath = (progress: number, elapsedSec: number, yOffset = 0) => {
      const steps = Math.max(48, Math.ceil(vw / 18));
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(vw, -10);
      for (let i = steps; i >= 0; i--) {
        const x = (i / steps) * vw;
        const y = getWaveY(x, progress, elapsedSec) + yOffset;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const elapsedSec = elapsed / 1000;

      // Pour coverage progress finishes at t = 0.62
      const pourT = Math.min(1, t / 0.62);
      // Dissolve out smoothly after theme is committed underneath
      const fadeAlpha = t <= 0.66 ? 1 : 1 - Math.pow((t - 0.66) / 0.34, 1.8);

      if (!committed && t >= 0.6) {
        committed = true;
        onCommitRef.current(job.target);
      }

      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fadeAlpha);

      // Soft leading shadow / glow ahead of the paint meniscus
      ctx.save();
      traceLiquidPath(pourT, elapsedSec, 12);
      ctx.fillStyle = toLight
        ? 'rgba(59, 130, 246, 0.22)'
        : 'rgba(15, 23, 56, 0.45)';
      ctx.filter = 'blur(14px)';
      ctx.fill();
      ctx.restore();

      // Main viscous liquid body clipped cleanly inside wavy contour
      ctx.save();
      traceLiquidPath(pourT, elapsedSec, 0);
      ctx.clip();

      if (toLight) {
        const g = ctx.createLinearGradient(0, 0, 0, vh);
        g.addColorStop(0, '#eef5ff');
        g.addColorStop(0.55, '#f8fbff');
        g.addColorStop(1, '#ffffff');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, vw, vh);

        // Luminous azure energy sheen inside falling white paint
        const sheen = ctx.createRadialGradient(
          vw * 0.5,
          vh * (pourT * 0.72),
          10,
          vw * 0.5,
          vh * (pourT * 0.72),
          Math.max(vw, vh) * 0.65,
        );
        sheen.addColorStop(0, 'rgba(96, 165, 250, 0.22)');
        sheen.addColorStop(0.5, 'rgba(186, 230, 253, 0.14)');
        sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, vw, vh);
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, vh);
        g.addColorStop(0, '#04050a');
        g.addColorStop(0.45, '#0b0e1c');
        g.addColorStop(1, '#070811');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, vw, vh);

        // Rich galaxy nebula swirl inside falling dark paint
        const neb = ctx.createRadialGradient(
          vw * 0.35,
          vh * (0.2 + pourT * 0.45),
          0,
          vw * 0.35,
          vh * (0.2 + pourT * 0.45),
          Math.max(vw, vh) * 0.52,
        );
        neb.addColorStop(0, 'rgba(78, 102, 205, 0.24)');
        neb.addColorStop(0.5, 'rgba(58, 42, 128, 0.12)');
        neb.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = neb;
        ctx.fillRect(0, 0, vw, vh);
      }

      // Cascading particles carried by the liquid pour
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const py = (p.y - vh * 0.25 + elapsedSec * p.vy * (0.5 + pourT * 0.8)) % (vh + 80);
        const twinkle = 0.72 + 0.28 * Math.sin(elapsedSec * 6 + i * 1.3);
        const a = p.alpha * twinkle;

        if (toLight) {
          ctx.fillStyle = `rgba(${p.tint}, ${a * 0.28})`;
          ctx.beginPath();
          ctx.arc(p.x, py, p.r * 2.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(${p.tint}, ${Math.min(1, a * 1.15)})`;
          ctx.beginPath();
          ctx.arc(p.x, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          if (p.isStar) {
            const arm = p.r * 3.6;
            ctx.strokeStyle = `rgba(${p.tint}, ${a * 0.9})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(p.x - arm, py);
            ctx.lineTo(p.x + arm, py);
            ctx.moveTo(p.x, py - arm);
            ctx.lineTo(p.x, py + arm);
            ctx.stroke();
          }
          ctx.fillStyle = `rgba(${p.tint}, ${a})`;
          ctx.beginPath();
          ctx.arc(p.x, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();

      // Glossy specular liquid meniscus edge rim along the falling bottom curve
      if (pourT < 0.98) {
        const steps = Math.max(48, Math.ceil(vw / 18));
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const x = (i / steps) * vw;
          const y = getWaveY(x, pourT, elapsedSec) - 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = toLight
          ? 'rgba(59, 130, 246, 0.58)'
          : 'rgba(170, 200, 255, 0.45)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const x = (i / steps) * vw;
          const y = getWaveY(x, pourT, elapsedSec) - 5.5;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = toLight
          ? 'rgba(255, 255, 255, 0.92)'
          : 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, vw, vh);
        onDoneRef.current();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [job]);

  return (
    <canvas
      ref={canvasRef}
      className={`amir-liquid-transition${job ? ' is-active' : ''}`}
      aria-hidden="true"
    />
  );
}
