"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { classifyScan, decodeQrFromSource } from "@/lib/visit/scan";
import type { PreviousVisit } from "@/lib/visit/types";

export interface ScanVisitDialogProps {
  open: boolean;
  onClose: () => void;
  onLoadVisit: (visit: PreviousVisit) => void;
  /** False while a consult is under way (the reducer would refuse the load). */
  canLoad: boolean;
}

const MSG_CAMERA = "Camera isn't available. Choose a photo of the old parchi instead.";
const MSG_NONE = "Couldn't find a ParchiFlow code. Hold the paper closer, or choose a photo.";
const MSG_NO_PDF_CODE =
  "Couldn't find the follow-up code in this PDF. Try a photo of the paper parchi.";
const MSG_FAMILY = "That's the family QR. Scan the doctor's QR at the top right of the paper.";
const MSG_OTHER = "That QR isn't a ParchiFlow follow-up code.";
const MSG_BUSY = "Finish this patient first (Done or Next patient), then scan.";
const SCAN_EVERY_MS = 250;

export function ScanVisitDialog({ open, onClose, onLoadVisit, canLoad }: ScanVisitDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  const titleId = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [paste, setPaste] = useState("");
  const [working, setWorking] = useState(false);

  // Latest props for the camera loop, which outlives renders.
  const latest = useRef({ canLoad, onLoadVisit, onClose });
  useEffect(() => {
    latest.current = { canLoad, onLoadVisit, onClose };
  });

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  /** Returns true when the scan was decisive (a visit was loaded, or refused as busy). */
  const handleText = useCallback((text: string | null, fromCamera = false): boolean => {
    if (doneRef.current) return true;
    if (text === null) {
      if (!fromCamera) setMessage(MSG_NONE);
      return false;
    }
    const result = classifyScan(text);
    if (result.kind === "visit") {
      if (!latest.current.canLoad) {
        setMessage(MSG_BUSY);
        return true;
      }
      doneRef.current = true;
      latest.current.onLoadVisit(result.visit);
      latest.current.onClose();
      return true;
    }
    setMessage(result.kind === "family" ? MSG_FAMILY : MSG_OTHER);
    return false;
  }, []);

  // Live camera: only while the dialog is open. Tracks always stopped on close / unmount.
  useEffect(() => {
    if (!open) return;
    doneRef.current = false;
    const videoEl = videoRef.current;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    let busy = false;

    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      setCameraOn(false);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera api");
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const video = videoEl;
        if (!video) {
          stop();
          return;
        }
        video.srcObject = s;
        await video.play().catch(() => undefined);
        setCameraOn(true);
        timer = setInterval(() => {
          if (busy || cancelled || !video || video.readyState < 2) return;
          busy = true;
          decodeQrFromSource(video)
            // oxlint-disable-next-line promise/always-return -- side-effect handler; the chain ends in .catch/.finally and the value is unused
            .then((text) => {
              if (cancelled || text === null) return;
              if (handleText(text, true)) stop();
            })
            .catch(() => undefined)
            .finally(() => {
              busy = false;
            });
        }, SCAN_EVERY_MS);
      } catch {
        if (!cancelled) setMessage(MSG_CAMERA);
      }
    })();

    return () => {
      cancelled = true;
      stop();
      if (videoEl) videoEl.srcObject = null;
    };
  }, [open, handleText]);

  // Fires for Esc, the Close button and the open=false sync alike: reset the form for the next scan.
  const handleClosed = () => {
    setMessage(null);
    setPaste("");
    onClose();
  };

  const decodeBlob = async (blob: Blob) => {
    setWorking(true);
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        handleText(await decodeQrFromSource(bitmap));
      } finally {
        bitmap.close();
      }
    } catch {
      setMessage(MSG_NONE);
    } finally {
      setWorking(false);
    }
  };

  const decodePdf = async (file: Blob) => {
    setWorking(true);
    try {
      const { pdfPageCanvases } = await import("@/lib/visit/pdf");
      const canvases = await pdfPageCanvases(file);
      // The parchi also carries the family QR; keep looking for the follow-up code, and fall back
      // to whatever QR was found so the user still gets the right hint.
      let text: string | null = null;
      for (const canvas of canvases) {
        const hit = await decodeQrFromSource(canvas);
        if (!hit) continue;
        text ??= hit;
        if (classifyScan(hit).kind === "visit") {
          text = hit;
          break;
        }
      }
      if (text) handleText(text);
      else setMessage(MSG_NO_PDF_CODE);
    } catch {
      setMessage(MSG_NO_PDF_CODE);
    } finally {
      setWorking(false);
    }
  };

  const onFile = (file: File | undefined) => {
    if (file) {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      void (isPdf ? decodePdf(file) : decodeBlob(file));
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const trySample = async () => {
    setWorking(true);
    try {
      const res = await fetch("/samples/visit-qr.png");
      if (!res.ok) throw new Error("no sample");
      await decodeBlob(await res.blob());
    } catch {
      setMessage(MSG_NONE);
      setWorking(false);
    }
  };

  const loadPasted = () => {
    if (!paste.trim()) return;
    handleText(paste);
  };

  const btn =
    "rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-paper disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClosed}
      aria-labelledby={titleId}
      className="m-auto w-[min(520px,94vw)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/50"
    >
      <div className="flex max-h-[90vh] flex-col gap-3 overflow-y-auto p-4 sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold">
              Scan old parchi
            </h2>
            <p className="text-xs text-muted">
              Point the camera at the doctor&apos;s QR (top right of the paper). Nothing leaves this
              device.
            </p>
          </div>
          <button type="button" onClick={onClose} className={btn}>
            Close
          </button>
        </header>

        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-ink">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Camera preview"
            className="size-full object-cover"
          />
          {cameraOn ? null : (
            <p className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-teal-50">
              Starting camera&hellip;
            </p>
          )}
        </div>

        <output
          aria-live="polite"
          className={`block min-h-5 text-sm ${message ? "font-medium text-amber-800" : "text-muted"}`}
        >
          {message ?? (canLoad ? "" : MSG_BUSY)}
        </output>

        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose photo or PDF of the old parchi"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={working}
            onClick={() => fileRef.current?.click()}
            className={btn}
          >
            Choose photo or PDF
          </button>
          <button type="button" disabled={working} onClick={() => void trySample()} className={btn}>
            Try sample paper
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <label
            htmlFor={`${titleId}-paste`}
            className="text-xs font-semibold tracking-wider text-muted uppercase"
          >
            Paste code
          </label>
          <textarea
            id={`${titleId}-paste`}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            rows={2}
            placeholder="PFV1.…"
            spellCheck={false}
            autoComplete="off"
            className="w-full min-w-0 resize-none rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-muted"
          />
          <button
            type="button"
            disabled={!paste.trim()}
            onClick={loadPasted}
            className="self-start rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            Load
          </button>
        </div>
      </div>
    </dialog>
  );
}
