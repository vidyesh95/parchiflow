import { describe, expect, it } from "vitest";
import type { ConsultRecord } from "@/lib/contracts";
import { appendEvents, createChain, verifyRecord, type NewRecordEvent } from "../chain";
import { decodeRecordFragment, encodeRecordFragment, fragmentFromHash } from "../share";

async function bigRecord(): Promise<ConsultRecord> {
  const chain = createChain("1700000000000-k3j9xz", 1700000000000);
  const evs: NewRecordEvent[] = [
    {
      type: "consult_started",
      source: "tap",
      at: 1700000000000,
      data: { startedAt: 1700000000000 },
    },
  ];
  for (let i = 0; i < 12; i++) {
    evs.push({
      type: "transcript",
      source: "voice",
      at: 1700000001000 + i * 3000,
      data: {
        lineId: `ln_${i}`,
        speaker: i % 2 ? "patient" : "doctor",
        text: i % 3 === 0 ? "मुझे दो दिन से बुखार और सिरदर्द है" : "Fever since two days with body pain",
        lang: i % 3 === 0 ? "hi-IN" : "en-IN",
        source: "mic",
      },
    });
  }
  for (let i = 0; i < 4; i++) {
    evs.push({
      type: "row_added",
      source: "voice",
      at: 1700000050000 + i,
      data: {
        rowId: `rx_${i}`,
        line: i + 1,
        brand: "Tab Dolo 650",
        strengthMg: 650,
        frequency: "TDS",
        durationDays: 3,
      },
    });
  }
  evs.push(
    {
      type: "flag_shown",
      source: "system",
      at: 1700000051000,
      data: {
        flagId: "f1",
        kind: "overdose",
        rowId: "rx_0",
        message: "Paracetamol 2000mg exceeds the single-dose limit",
      },
    },
    {
      type: "flag_resolved",
      source: "voice",
      at: 1700000052000,
      data: { flagId: "f1", optionIndex: 1, option: "Paracetamol 650mg", action: "replace" },
    },
    {
      type: "command",
      source: "voice",
      at: 1700000053000,
      data: { command: "write parchi", from: "LISTENING", to: "DICTATING" },
    },
    {
      type: "row_deleted",
      source: "tap",
      at: 1700000054000,
      data: { rowId: "rx_3", brand: "Tab Dolo 650" },
    },
    {
      type: "committed",
      source: "voice",
      at: 1700000060000,
      data: { rowCount: 3, rows: [{ rowId: "rx_0", brand: "Tab Dolo 650" }], labs: ["CBC"] },
    },
  );
  evs.push(
    ...Array.from({ length: 4 }, (_, i): NewRecordEvent => ({
      type: "transcript",
      source: "voice",
      at: 1700000061000 + i,
      data: {
        lineId: `ln_x${i}`,
        speaker: "doctor",
        text: "thank you",
        lang: "en-IN",
        source: "mic",
      },
    })),
  );
  return appendEvents(chain, evs);
}

describe("share fragment", () => {
  it("round-trips (native deflate-raw) and still verifies", async () => {
    const rec = await bigRecord();
    const frag = await encodeRecordFragment(rec);
    expect(frag).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = await decodeRecordFragment(frag);
    expect(back).toEqual(rec);
    expect((await verifyRecord(back)).ok).toBe(true);
  });

  it("round-trips the plain fallback", async () => {
    const rec = await bigRecord();
    const frag = await encodeRecordFragment(rec, { forcePlain: true });
    expect(frag.startsWith("j.")).toBe(true);
    const back = await decodeRecordFragment(frag);
    expect(back).toEqual(rec);
    expect((await verifyRecord(back)).ok).toBe(true);
  });

  it("reports typical size", async () => {
    const rec = await bigRecord();
    const frag = await encodeRecordFragment(rec);
    const plain = await encodeRecordFragment(rec, { forcePlain: true });
    console.log(
      `events=${rec.events.length} fragment=${frag.length} chars, plain fallback=${plain.length} chars`,
    );
    expect(frag.length).toBeLessThan(plain.length);
  });

  it("rejects garbage", async () => {
    await expect(decodeRecordFragment("!!!")).rejects.toBeDefined();
    await expect(decodeRecordFragment("j." + btoa("[]"))).rejects.toThrow();
  });

  it("extracts the fragment from location.hash", () => {
    expect(fragmentFromHash("#r=abc_-123")).toBe("abc_-123");
    expect(fragmentFromHash("#x=1&r=j.AbC")).toBe("j.AbC");
    expect(fragmentFromHash("")).toBeNull();
  });
});
