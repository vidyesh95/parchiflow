import { detectCommand } from "@/lib/clinical/commands";
import { normalize, tokenize } from "@/lib/clinical/normalize";

/**
 * Fire "write parchi" / "done parchi" from live INTERIM speech results.
 *
 * Chrome only marks a phrase final after ~0.5–1.5 s of trailing silence, so a
 * command handled on the final result feels slow (the chime lags). The
 * tracker fires the command as soon as the interim text ends with it, then
 * de-duplicates the final result that arrives moments later: a bare command
 * is dropped; any dictation after it ("write parchi diagnosis ...") is kept.
 */
export type EarlyCommand = "start_dictation" | "done";

/** A final result this long after the early fire is treated as new speech. */
const DEDUPE_MS = 6000;
/** The last words of the previous final are kept this long to complete a split command. */
const TAIL_MS = 1500;
const TAIL_TOKENS = 3;
/** "done parchi" fires early only as a short, standalone phrase. */
const MAX_DONE_TOKENS = 4;

export interface EarlyCommandTracker {
  /** Returns the command to fire now, or null. Fires at most once per utterance. */
  onInterim(text: string, now: number): EarlyCommand | null;
  /** Returns the text to ingest for this final result, or null to drop it. */
  onFinal(text: string, now: number): string | null;
  reset(): void;
}

export function createEarlyCommandTracker(): EarlyCommandTracker {
  /** `prefix` is the carried-over tail used for a split-chunk match ("" when none). */
  let fired: { type: EarlyCommand; at: number; prefix: string } | null = null;
  /** Last few words of the previous final, so "write" (final) + "parchi" (interim) still matches. */
  let tail: { text: string; at: number } | null = null;

  const evaluate = (text: string, now: number, prefix: string): EarlyCommand | null => {
    const full = prefix ? `${prefix} ${text}` : text;
    const cmd = detectCommand(full);
    if (!cmd) return null;
    if (cmd.type === "start_dictation") {
      // Fire only once the command is the latest thing said, so a longer
      // utterance ("write parchi diagnosis ...") is left to the final result
      // when the interim already carries dictation after the command.
      if (cmd.rest !== undefined && cmd.rest.length > 0) return null;
      // Matched by the start-of-utterance path (no `rest`): only a bare command.
      if (cmd.rest === undefined && tokenize(normalize(full)).length > MAX_DONE_TOKENS) return null;
      fired = { type: "start_dictation", at: now, prefix };
      return "start_dictation";
    }
    if (cmd.type === "done" && tokenize(normalize(full)).length <= MAX_DONE_TOKENS) {
      fired = { type: "done", at: now, prefix };
      return "done";
    }
    return null;
  };

  return {
    onInterim(text, now) {
      if (fired && now - fired.at < DEDUPE_MS) return null;
      const direct = evaluate(text, now, "");
      if (direct) {
        tail = null;
        return direct;
      }
      // Split chunk: the previous final ended with the first half of a command.
      // Skip when the tail already is a command by itself (that one was handled).
      if (tail && now - tail.at <= TAIL_MS && !detectCommand(tail.text)) {
        const viaTail = evaluate(text, now, tail.text);
        if (viaTail) {
          tail = null;
          return viaTail;
        }
      }
      return null;
    },

    onFinal(text, now) {
      const out = resolveFinal(text, now);
      const tokens = out === null ? [] : tokenize(normalize(text)).slice(-TAIL_TOKENS);
      tail = tokens.length > 0 ? { text: tokens.join(" "), at: now } : null;
      return out;
    },

    reset() {
      fired = null;
      tail = null;
    },
  };

  function resolveFinal(text: string, now: number): string | null {
    const f = fired;
    fired = null;
    if (!f || now - f.at > DEDUPE_MS) return text;
    const full = f.prefix ? `${f.prefix} ${text}` : text;
    const cmd = detectCommand(full);
    if (!cmd || cmd.type !== f.type) return text;
    if (cmd.type === "start_dictation") {
      if (cmd.rest !== undefined) {
        // The command was already handled. Keep the line only if dictation
        // follows it: the original text (punctuation intact) re-enters
        // the reducer, which parses it without re-chiming while dictating.
        if (!cmd.rest.trim()) return null;
        return cmd.mid || f.prefix ? cmd.rest : text;
      }
      // Short-phrase match (no rest): drop if it is essentially the command.
      return tokenize(normalize(full)).length <= 5 ? null : text;
    }
    return null;
  }
}
