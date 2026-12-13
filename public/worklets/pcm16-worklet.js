// Chunks mic audio into 100 ms (1600-sample) Int16 PCM frames at 16 kHz for Gemini Live.
const TARGET_RATE = 16000;
const CHUNK = 1600;

class Pcm16Chunker extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Int16Array(CHUNK);
    this.filled = 0;
    this.carry = new Float32Array(0);
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch || ch.length === 0) return true;

    let samples = ch;
    if (sampleRate !== TARGET_RATE) {
      // Prepend leftover input so resampling stays continuous across blocks.
      const joined = new Float32Array(this.carry.length + ch.length);
      joined.set(this.carry, 0);
      joined.set(ch, this.carry.length);
      const ratio = sampleRate / TARGET_RATE;
      const outLen = Math.floor((joined.length - 1) / ratio);
      const out = new Float32Array(Math.max(0, outLen));
      for (let i = 0; i < out.length; i++) {
        const pos = i * ratio;
        const i0 = Math.floor(pos);
        const frac = pos - i0;
        out[i] = joined[i0] * (1 - frac) + joined[i0 + 1] * frac;
      }
      const consumed = Math.floor(out.length * ratio);
      this.carry = joined.slice(consumed);
      samples = out;
    }

    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      this.buf[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.filled === CHUNK) {
        const full = this.buf;
        this.port.postMessage(full, [full.buffer]);
        this.buf = new Int16Array(CHUNK);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm16-chunker", Pcm16Chunker);
