export type MicErrorCode = "unsupported" | "denied" | "no-device" | "unknown";

export class MicError extends Error {
  readonly code: MicErrorCode;
  constructor(code: MicErrorCode, message?: string) {
    super(message ?? code);
    this.name = "MicError";
    this.code = code;
  }
}

export interface MicAnalyser {
  stream: MediaStream;
  ctx: AudioContext;
  analyser: AnalyserNode;
  getTimeDomain(): Uint8Array;
  getFrequency(): Uint8Array;
  getRmsDb(): number;
  stop(): void;
}

type AudioCtxCtor = typeof AudioContext;

function getAudioContextCtor(): AudioCtxCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioCtxCtor; webkitAudioContext?: AudioCtxCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function classifyError(err: unknown): MicError {
  const name = (err as { name?: string } | null)?.name ?? "";
  const message = err instanceof Error ? err.message : String(err);
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return new MicError("denied", message);
  }
  if (
    name === "NotFoundError" ||
    name === "DevicesNotFoundError" ||
    name === "OverconstrainedError"
  ) {
    return new MicError("no-device", message);
  }
  return new MicError("unknown", message);
}

export async function createMicAnalyser(): Promise<MicAnalyser> {
  const Ctor = getAudioContextCtor();
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function" ||
    !Ctor
  ) {
    throw new MicError("unsupported", "getUserMedia/AudioContext unavailable");
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    throw classifyError(err);
  }

  let ctx: AudioContext;
  try {
    ctx = new Ctor();
    if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);

    const timeBytes = new Uint8Array(analyser.fftSize);
    const timeFloat = new Float32Array(analyser.fftSize);
    const freqBytes = new Uint8Array(analyser.frequencyBinCount);
    let stopped = false;

    return {
      stream,
      ctx,
      analyser,
      getTimeDomain() {
        analyser.getByteTimeDomainData(timeBytes);
        return timeBytes;
      },
      getFrequency() {
        analyser.getByteFrequencyData(freqBytes);
        return freqBytes;
      },
      getRmsDb() {
        analyser.getFloatTimeDomainData(timeFloat);
        let sum = 0;
        for (let i = 0; i < timeFloat.length; i++) sum += timeFloat[i] * timeFloat[i];
        const rms = Math.sqrt(sum / timeFloat.length);
        if (!(rms > 0)) return -100;
        const db = 20 * Math.log10(rms);
        return Math.max(-100, Math.min(0, db));
      },
      stop() {
        if (stopped) return;
        stopped = true;
        try {
          source.disconnect();
        } catch {
          /* ignore */
        }
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            /* ignore */
          }
        });
        ctx.close().catch(() => undefined);
      },
    };
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    throw err instanceof MicError
      ? err
      : new MicError("unknown", err instanceof Error ? err.message : String(err));
  }
}
