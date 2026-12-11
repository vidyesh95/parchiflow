/** Keyboard shortcuts for the consult: bare W starts dictation, bare D signs off, bare T flips the interpreter turn. */

export type HotkeyAction = "start" | "done" | "turn";

type EditableLike = {
  tagName?: unknown;
  type?: unknown;
  isContentEditable?: unknown;
  closest?: unknown;
};

/** Inputs that never take typed text: a focused checkbox/slider must not swallow W/D. */
const NON_TEXT_INPUTS = new Set([
  "checkbox",
  "radio",
  "range",
  "button",
  "submit",
  "reset",
  "color",
  "file",
  "image",
]);

/** True when the event target takes typed text: text fields, textarea, select, contenteditable. */
export function isEditableTarget(t: EventTarget | null): boolean {
  if (!t || typeof t !== "object") return false;
  const el = t as EditableLike;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (tag === "INPUT") {
    const type = typeof el.type === "string" ? el.type.toLowerCase() : "text";
    return !NON_TEXT_INPUTS.has(type);
  }
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable === true) return true;
  if (typeof el.closest !== "function") return false;
  // contenteditable="false" opts out, so only an enabled ancestor counts.
  const hit = (el.closest as (s: string) => unknown).call(
    t,
    '[contenteditable]:not([contenteditable="false"])',
  );
  return hit !== null && hit !== undefined;
}

/**
 * Maps a keydown to a consult action, or null when the key must be left alone.
 * Cmd/Ctrl/Alt combos are never intercepted (Cmd+W closes the tab, Cmd+D bookmarks).
 */
export function hotkeyAction(
  e: Pick<
    KeyboardEvent,
    "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "repeat" | "isComposing" | "target"
  >,
): HotkeyAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.repeat || e.isComposing) return null;
  if (isEditableTarget(e.target)) return null;
  switch (e.key) {
    case "w":
    case "W":
      return "start";
    case "d":
    case "D":
      return "done";
    case "t":
    case "T":
      return "turn";
    default:
      return null;
  }
}
