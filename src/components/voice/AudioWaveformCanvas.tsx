import { useEffect, useRef } from 'react';
import { useResolvedTheme } from '../../app/theme-context';
import { computeWaveformBars } from '../../lib/tinyasr/transcript';

interface AudioWaveformCanvasProps {
  analyser: AnalyserNode | null;
  active: boolean;
  mode?: 'recording' | 'processing' | 'idle';
  barCount?: number;
  className?: string;
}

export function AudioWaveformCanvas({
  analyser,
  active,
  mode = 'idle',
  barCount = 44,
  className = '',
}: AudioWaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<number[]>(new Array(barCount).fill(0.08));
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let disposed = false;

    if (smoothedRef.current.length !== barCount) {
      smoothedRef.current = new Array(barCount).fill(0.08);
    }

    const timeData = analyser ? new Uint8Array(analyser.frequencyBinCount * 2) : null;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(180, Math.round(rect.width || canvas.clientWidth || 420));
      const height = Math.max(56, Math.round(rect.height || canvas.clientHeight || 72));
      const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width, height };
    };

    const drawFrame = (timestamp: number) => {
      if (disposed) return;
      const { width, height } = resizeCanvas();
      ctx.clearRect(0, 0, width, height);

      const centerY = height / 2;
      const horizontalPadding = 12;
      const usableWidth = Math.max(100, width - horizontalPadding * 2);
      const slot = usableWidth / barCount;
      const barWidth = Math.max(2.5, Math.min(5, slot * 0.56));
      const radius = barWidth / 2;
      const maxBarHeight = height - 16;

      // Subtle center hairline
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(horizontalPadding, centerY);
      ctx.lineTo(width - horizontalPadding, centerY);
      ctx.stroke();

      let targetBars: number[];
      if (active && analyser && timeData) {
        analyser.getByteTimeDomainData(timeData);
        targetBars = computeWaveformBars(timeData, barCount, 2.2);
      } else if (active && !prefersReducedMotion) {
        targetBars = Array.from({ length: barCount }, (_, i) => {
          const wave = Math.sin(timestamp * 0.006 + i * 0.36) * 0.5 + 0.5;
          const envelope = Math.sin((i / Math.max(1, barCount - 1)) * Math.PI);
          return 0.08 + wave * envelope * 0.35;
        });
      } else if (mode === 'processing' && !prefersReducedMotion) {
        targetBars = Array.from({ length: barCount }, (_, i) => {
          const wave = Math.sin(timestamp * 0.005 + i * 0.28) * 0.5 + 0.5;
          const envelope = 0.25 + 0.75 * Math.sin((i / Math.max(1, barCount - 1)) * Math.PI);
          return 0.09 + wave * envelope * 0.22;
        });
      } else {
        targetBars = new Array(barCount).fill(0.08);
      }

      const smoothing = active ? 0.34 : 0.18;
      const bars = smoothedRef.current;

      for (let i = 0; i < barCount; i += 1) {
        const nextVal = bars[i] + (targetBars[i] - bars[i]) * smoothing;
        bars[i] = nextVal;

        const barHeight = Math.max(4, nextVal * maxBarHeight);
        const x = horizontalPadding + i * slot + (slot - barWidth) / 2;
        const y = centerY - barHeight / 2;

        // Tapered opacity around the edges for an instrument-grade studio look
        const distFromCenter = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2 || 1);
        const edgeFade = 1 - distFromCenter * 0.32;

        if (active) {
          const intensity = Math.min(1, nextVal * 1.15);
          ctx.fillStyle = isDark
            ? `rgba(45, 212, 191, ${(0.45 + intensity * 0.55) * edgeFade})`
            : `rgba(15, 118, 110, ${(0.42 + intensity * 0.58) * edgeFade})`;
        } else if (mode === 'processing') {
          ctx.fillStyle = isDark
            ? `rgba(56, 189, 248, ${0.55 * edgeFade})`
            : `rgba(2, 132, 199, ${0.5 * edgeFade})`;
        } else {
          ctx.fillStyle = isDark
            ? `rgba(100, 116, 139, ${0.42 * edgeFade})`
            : `rgba(148, 163, 184, ${0.55 * edgeFade})`;
        }

        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barWidth, barHeight, radius);
        } else {
          ctx.rect(x, y, barWidth, barHeight);
        }
        ctx.fill();
      }

      if ((active || mode === 'processing') && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!active && mode !== 'processing') {
              drawFrame(performance.now());
            }
          })
        : null;
    observer?.observe(canvas);

    drawFrame(performance.now());

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [analyser, active, mode, barCount, isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={
        active
          ? 'نمودار زنده موج صوتی در حال ضبط'
          : mode === 'processing'
            ? 'در حال نهایی‌سازی پردازش صوت'
            : 'نمودار موج صوتی آماده ضبط'
      }
      role="img"
      className={`w-full h-[76px] block rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 ${className}`}
    />
  );
}
