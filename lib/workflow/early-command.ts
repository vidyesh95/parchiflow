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
  let fired: { type: EarlyCommand; at: number } | null = null;

  return {
    onInterim(text, now) {
      if (fired && now - fired.at < DEDUPE_MS) return null;
      const cmd = detectCommand(text);
      if (!cmd) return null;
      if (cmd.type === "start_dictation") {
        // Fire only once the command is the latest thing said, so a longer
        // utterance ("write parchi diagnosis ...") is left to the final result
        // when the interim already carries dictation after the command.
        if (cmd.rest !== undefined && cmd.rest.length > 0) return null;
        // Matched by the start-of-utterance path (no `rest`): only a bare command.
        if (cmd.rest === undefined && tokenize(normalize(text)).length > MAX_DONE_TOKENS) return null;
        fired = { type: "start_dictation", at: now };
        return "start_dictation";
      }
      if (cmd.type === "done" && tokenize(normalize(text)).length <= MAX_DONE_TOKENS) {
        fired = { type: "done", at: now };
        return "done";
      }
      return null;
    },

    onFinal(text, now) {
      const f = fired;
      fired = null;
      if (!f || now - f.at > DEDUPE_MS) return text;
      const cmd = detectCommand(text);
      if (!cmd || cmd.type !== f.type) return text;
      if (cmd.type === "start_dictation") {
        if (cmd.rest !== undefined) {
          // The command was already handled. Keep the line only if dictation
          // follows it: the original text (punctuation intact) re-enters
          // the reducer, which parses it without re-chiming while dictating.
          if (!cmd.rest.trim()) return null;
          return cmd.mid ? cmd.rest : text;
        }
        // Short-phrase match (no rest): drop if it is essentially the command.
        return tokenize(normalize(text)).length <= 5 ? null : text;
      }
      return null;
    },

    reset() {
      fired = null;
    },
  };
}
