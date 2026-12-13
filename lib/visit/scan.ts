import { decodeVisit, findVisitCode } from "./codec";
import type { PreviousVisit } from "./types";

export type ScanResult =
  | { kind: "visit"; visit: PreviousVisit }
  | { kind: "family" }
  | { kind: "other" };

/** What a scanned / pasted QR text is: our visit code, the family explainer link, or something else. */
export function classifyScan(text: string): ScanResult {
  const t = (text ?? "").trim();
  const code = findVisitCode(t);
  if (code) {
    const visit = decodeVisit(code);
    return visit ? { kind: "visit", visit } : { kind: "other" };
  }
  if (/\/explain#/i.test(t)) return { kind: "family" };
  return { kind: "other" };
}

/* ------------------------------------------------------------------ */
/* QR decoding from camera frames and photos                           */
/* ------------------------------------------------------------------ */

export type QrSource = ImageBitmap | HTMLVideoElement | HTMLCanvasElement;

interface DetectorLike {
  detect(source: QrSource): Promise<{ rawValue?: string }[]>;
}
interface DetectorCtor {
  new (opts?: { formats?: string[] }): DetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

let detectorPromise: Promise<DetectorLike | null> | null = null;

function nativeDetector(): Promise<DetectorLike | null> {
  detectorPromise ??= (async () => {
    try {
      const Ctor = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      if (!Ctor) return null;
      const formats = (await Ctor.getSupportedFormats?.()) ?? [];
      return formats.includes("qr_code") ? new Ctor({ formats: ["qr_code"] }) : null;
    } catch {
      return null;
    }
  })();
  return detectorPromise;
}

function sizeOf(source: QrSource): { w: number; h: number } {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return { w: source.videoWidth, h: source.videoHeight };
  }
  return {
    w: (source as ImageBitmap | HTMLCanvasElement).width,
    h: (source as ImageBitmap | HTMLCanvasElement).height,
  };
}

async function jsQrAt(source: QrSource, maxSide: number): Promise<string | null> {
  const { w, h } = sizeOf(source);
  if (!w || !h || typeof document === "undefined") return null;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, cw, ch);
  const { default: jsQR } = await import("jsqr");
  const img = ctx.getImageData(0, 0, cw, ch);
  return jsQR(img.data, cw, ch)?.data ?? null;
}

/**
 * Decode a QR from a camera frame, a canvas or a photo. Uses the browser's BarcodeDetector when it
 * supports QR, else jsQR on a canvas. Photos are tried at up to 1600 px, then ~800 px (a downscale
 * often rescues a dense or noisy phone photo). Never throws.
 */
export async function decodeQrFromSource(source: QrSource): Promise<string | null> {
  try {
    const live = typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement;
    const detector = await nativeDetector();
    if (detector) {
      try {
        const hit = (await detector.detect(source)).find((b) => b.rawValue);
        if (hit?.rawValue) return hit.rawValue;
      } catch {
        /* fall through to jsQR */
      }
    }
    const first = await jsQrAt(source, live ? 1280 : 1600);
    if (first) return first;
    return live ? null : await jsQrAt(source, 800);
  } catch {
    return null;
  }
}
