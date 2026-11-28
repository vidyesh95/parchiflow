"use client";

import { useEffect, useRef } from "react";

interface WaveformProps {
  /** Returns the latest 0..255 frequency/level bins, or null when no source is attached. */
  getLevels?: () => Uint8Array | null;
  thresholdDb: number;
  currentDb: number | null;
}

const MIN_DB = -70;
const MAX_DB = -20;
const BARS = 56;
const BAR_ON = "#0e6560"; // teal-600
const BAR_OFF = "#b9c4c3";
const LINE = "#0b1f26"; // ink

function dbToY(db: number, h: number): number {
  const t = Math.min(1, Math.max(0, (db - MIN_DB) / (MAX_DB - MIN_DB)));
  return h * (1 - t);
}

export function Waveform({ getLevels, thresholdDb, currentDb }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ getLevels, thresholdDb, currentDb });

  useEffect(() => {
    propsRef.current = { getLevels, thresholdDb, currentDb };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let w = 0;
    let h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      const { getLevels: get, thresholdDb: thr, currentDb: cur } = propsRef.current;
      ctx.clearRect(0, 0, w, h);

      const levels = get?.() ?? null;
      const mid = h / 2;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (BARS - 1)) / BARS);
      const gateY = dbToY(thr, h);
      const gateAmp = Math.max(0, h - gateY); // bar height equivalent of the threshold
      const open = cur !== null && cur >= thr;

      if (!levels || levels.length === 0) {
        ctx.fillStyle = BAR_OFF;
        ctx.fillRect(0, mid - 1, w, 2);
      } else {
        for (let i = 0; i < BARS; i++) {
          const bin = levels[Math.min(levels.length - 1, Math.floor((i / BARS) * levels.length))];
          const amp = Math.max(2, (bin / 255) * h);
          ctx.fillStyle = open && amp >= gateAmp ? BAR_ON : BAR_OFF;
          ctx.fillRect(i * (barW + gap), mid - amp / 2, barW, amp);
        }
      }

      // Noise-gate threshold (symmetric about the centerline).
      const thrHalf = Math.min(h / 2, gateAmp / 2);
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, mid - thrHalf);
      ctx.lineTo(w, mid - thrHalf);
      ctx.moveTo(0, mid + thrHalf);
      ctx.lineTo(w, mid + thrHalf);
      ctx.stroke();
      ctx.setLineDash([]);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="relative h-14 w-full overflow-hidden rounded-lg border border-line bg-surface">
      <canvas
        ref={canvasRef}
        aria-label={
          currentDb === null
            ? "Microphone level: no input"
            : `Microphone level ${Math.round(currentDb)} dB, noise gate ${thresholdDb} dB`
        }
        className="h-full w-full"
      />
      <span className="pointer-events-none absolute bottom-1 left-2 text-[10px] font-medium text-muted tabular-nums">
        {currentDb === null ? "no input" : `${Math.round(currentDb)} dB`} · gate {thresholdDb} dB
      </span>
    </div>
  );
}
