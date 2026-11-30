"use client";

import { useEffect, useRef } from "react";

interface WaveformProps {
  /** Returns the latest 0..255 frequency/level bins, or null when no source is attached. */
  getLevels?: () => Uint8Array | null;
  thresholdDb: number;
  currentDb: number | null;
  /** A simulator run is active: animate a synthetic waveform when no live mic. */
  simulated?: boolean;
}

const MIN_DB = -70;
const MAX_DB = -20;
const BARS = 56;
const BAR_ON = "#0e6560"; // teal-600
const BAR_OFF = "#b9c4c3";
const GATE_LINE = "rgba(11, 31, 38, 0.35)"; // ink, subtle

function dbToY(db: number, h: number): number {
  const t = Math.min(1, Math.max(0, (db - MIN_DB) / (MAX_DB - MIN_DB)));
  return h * (1 - t);
}

export function Waveform({ getLevels, thresholdDb, currentDb, simulated = false }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ getLevels, thresholdDb, currentDb, simulated });

  useEffect(() => {
    propsRef.current = { getLevels, thresholdDb, currentDb, simulated };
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
      const { getLevels: get, thresholdDb: thr, currentDb: cur, simulated: sim } = propsRef.current;
      ctx.clearRect(0, 0, w, h);

      const levels = get?.() ?? null;
      const mid = h / 2;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (BARS - 1)) / BARS);
      const gateY = dbToY(thr, h);
      const gateAmp = Math.max(0, h - gateY); // bar height equivalent of the threshold
      const open = cur !== null && cur >= thr;

      if (levels && levels.length > 0) {
        for (let i = 0; i < BARS; i++) {
          const bin = levels[Math.min(levels.length - 1, Math.floor((i / BARS) * levels.length))];
          const amp = Math.max(2, (bin / 255) * h);
          ctx.fillStyle = open && amp >= gateAmp ? BAR_ON : BAR_OFF;
          ctx.fillRect(i * (barW + gap), mid - amp / 2, barW, amp);
        }
        // Single subtle noise-gate threshold line (labelled by an HTML badge).
        const thrY = mid - Math.min(h / 2, gateAmp / 2);
        ctx.fillStyle = GATE_LINE;
        ctx.fillRect(0, thrY, w, 1);
      } else if (sim) {
        const t = performance.now() / 1000;
        const env = 0.55 + 0.35 * Math.sin(t * 1.3) * Math.sin(t * 0.37 + 1);
        ctx.fillStyle = BAR_ON;
        for (let i = 0; i < BARS; i++) {
          const wave = 0.5 + 0.5 * Math.sin(i * 0.45 + t * 3.1) * Math.sin(i * 0.17 - t * 1.7);
          const amp = Math.max(3, Math.abs(wave) * env * h * 0.8);
          ctx.fillRect(i * (barW + gap), mid - amp / 2, barW, amp);
        }
      } else {
        ctx.fillStyle = BAR_OFF;
        ctx.fillRect(0, mid - 1, w, 2);
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const live = currentDb !== null;
  const gateLabel = `gate ${String(thresholdDb).replace("-", "\u2212")} dB`;
  const pill =
    "pointer-events-none absolute max-w-[calc(100%-1rem)] rounded-lg border border-line bg-surface/90 px-2 py-0.5 text-xs leading-tight font-semibold text-muted tabular-nums";

  return (
    <div className="relative h-12 w-full overflow-hidden rounded-lg border border-line bg-paper sm:h-14">
      <canvas
        ref={canvasRef}
        aria-label={
          live
            ? `Microphone level ${Math.round(currentDb)} dB, noise gate ${thresholdDb} dB`
            : simulated
              ? "Simulated voice waveform"
              : "Microphone level: no input"
        }
        className="h-full w-full"
      />
      {live ? (
        <span className={`${pill} top-1 right-2`}>{gateLabel}</span>
      ) : simulated ? (
        <span className={`${pill} top-1 left-2 text-teal-700`}>Simulated voice</span>
      ) : (
        <span className={`${pill} top-1 left-2`}>
          Mic standby. Tap the mic or run a demo consult.
        </span>
      )}
    </div>
  );
}
