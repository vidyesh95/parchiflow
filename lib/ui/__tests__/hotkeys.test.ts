import { describe, expect, it } from "vitest";
import { hotkeyAction, isEditableTarget } from "../hotkeys";

type FakeTarget = {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  closest?: (sel: string) => object | null;
};

const div: FakeTarget = { tagName: "DIV", isContentEditable: false, closest: () => null };
const input: FakeTarget = { tagName: "INPUT", closest: () => null };
const textarea: FakeTarget = { tagName: "TEXTAREA", closest: () => null };
const editableChild: FakeTarget = {
  tagName: "SPAN",
  isContentEditable: false,
  closest: (sel) => (sel.includes("contenteditable") ? {} : null),
};

function ev(
  key: string,
  target: FakeTarget | null = div,
  mods: Partial<Record<string, boolean>> = {},
) {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    target: target as unknown as EventTarget | null,
    ...mods,
  };
}

describe("hotkeyAction", () => {
  it("maps w/W to start", () => {
    expect(hotkeyAction(ev("w"))).toBe("start");
    expect(hotkeyAction(ev("W", div, { shiftKey: true }))).toBe("start");
  });

  it("maps d/D to done", () => {
    expect(hotkeyAction(ev("d"))).toBe("done");
    expect(hotkeyAction(ev("D", div, { shiftKey: true }))).toBe("done");
  });

  it("maps t/T to turn (interpreter) and respects the usual guards", () => {
    expect(hotkeyAction(ev("t"))).toBe("turn");
    expect(hotkeyAction(ev("T", div, { shiftKey: true }))).toBe("turn");
    expect(hotkeyAction(ev("t", div, { metaKey: true }))).toBeNull();
    expect(hotkeyAction(ev("t", div, { ctrlKey: true }))).toBeNull();
    expect(hotkeyAction(ev("t", div, { repeat: true }))).toBeNull();
    expect(hotkeyAction(ev("t", input))).toBeNull();
    expect(hotkeyAction(ev("t", textarea))).toBeNull();
  });

  it("ignores Cmd+W and Ctrl+D", () => {
    expect(hotkeyAction(ev("w", div, { metaKey: true }))).toBeNull();
    expect(hotkeyAction(ev("d", div, { ctrlKey: true }))).toBeNull();
    expect(hotkeyAction(ev("d", div, { altKey: true }))).toBeNull();
  });

  it("ignores auto-repeat and IME composition", () => {
    expect(hotkeyAction(ev("w", div, { repeat: true }))).toBeNull();
    expect(hotkeyAction(ev("d", div, { isComposing: true }))).toBeNull();
  });

  it("ignores keys typed into inputs and textareas", () => {
    expect(hotkeyAction(ev("w", input))).toBeNull();
    expect(hotkeyAction(ev("d", textarea))).toBeNull();
  });

  it("ignores keys typed inside contenteditable", () => {
    expect(hotkeyAction(ev("w", editableChild))).toBeNull();
  });

  it("ignores other keys", () => {
    expect(hotkeyAction(ev("a"))).toBeNull();
    expect(hotkeyAction(ev("Enter"))).toBeNull();
    expect(hotkeyAction(ev(" "))).toBeNull();
  });
});

describe("isEditableTarget", () => {
  it("is false for null and plain elements", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(div as unknown as EventTarget)).toBe(false);
  });

  it("is true for select and isContentEditable elements", () => {
    expect(isEditableTarget({ tagName: "SELECT" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableTarget({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
  });
});

describe("non-text inputs keep hotkeys alive", () => {
  it("checkbox / range focus does not swallow W/D", () => {
    const checkbox: FakeTarget = { tagName: "INPUT", type: "checkbox", closest: () => null };
    const range: FakeTarget = { tagName: "INPUT", type: "range", closest: () => null };
    expect(hotkeyAction(ev("w", checkbox))).toBe("start");
    expect(hotkeyAction(ev("d", range))).toBe("done");
  });

  it("text-like inputs still block", () => {
    for (const type of ["text", "search", "number", "email"]) {
      const t: FakeTarget = { tagName: "INPUT", type, closest: () => null };
      expect(isEditableTarget(t as unknown as EventTarget)).toBe(true);
    }
  });
});
