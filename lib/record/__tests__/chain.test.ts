import { describe, expect, it } from "vitest";
import type { ConsultRecord } from "@/lib/contracts";
import { appendEvents, createChain, genesisHash, verifyRecord } from "../chain";
import { canonicalJson } from "../canonical";
import { sha256Hex } from "../sha256";

async function sample(n = 5): Promise<ConsultRecord> {
  const chain = createChain("1000-abc123", 1000);
  await appendEvents(chain, [
    { type: "consult_started", source: "tap", at: 1000, data: { startedAt: 1000 } },
  ]);
  for (let i = 1; i < n; i++) {
    await appendEvents(chain, [
      {
        type: "transcript",
        source: "voice",
        at: 1000 + i,
        data: { lineId: `l${i}`, text: `मुझे बुखार ${i}` },
      },
    ]);
  }
  return appendEvents(chain, []);
}

const clone = (r: ConsultRecord): ConsultRecord => JSON.parse(JSON.stringify(r));

describe("chain", () => {
  it("builds a contiguous chain that verifies", async () => {
    const rec = await sample();
    expect(rec.events.map((e) => e.seq)).toEqual([0, 1, 2, 3, 4]);
    expect(rec.finalHash).toBe(rec.events[4]!.hash);
    expect(rec.events[0]!.prevHash).toBe(await sha256Hex("parchiflow:v1:1000-abc123"));
    expect(rec.events[1]!.prevHash).toBe(rec.events[0]!.hash);
    expect(await verifyRecord(rec)).toEqual({ ok: true, badSeq: null, finalHash: rec.finalHash });
  });

  it("hash = sha256(prevHash + canonicalJson(event minus prevHash/hash))", async () => {
    const rec = await sample(2);
    const e = rec.events[1]!;
    const expected = await sha256Hex(
      e.prevHash +
        canonicalJson({ at: e.at, data: e.data, seq: e.seq, source: e.source, type: e.type }),
    );
    expect(e.hash).toBe(expected);
  });

  it("verifies after a JSON round trip (storage / share link)", async () => {
    const rec = await sample();
    expect((await verifyRecord(clone(rec))).ok).toBe(true);
  });

  it("empty record: finalHash is the genesis hash", async () => {
    const rec = await appendEvents(createChain("c1", 1), []);
    expect(rec.finalHash).toBe(await genesisHash("c1"));
    expect((await verifyRecord(rec)).ok).toBe(true);
  });

  it("serialises concurrent appends", async () => {
    const chain = createChain("c2", 1);
    const ps = Array.from({ length: 20 }, (_, i) =>
      appendEvents(chain, [{ type: "command", source: "hotkey", at: i, data: { i } }]),
    );
    const recs = await Promise.all(ps);
    const last = recs[19]!;
    expect(last.events.map((e) => e.data.i)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect((await verifyRecord(last)).ok).toBe(true);
    // earlier snapshots are unaffected by later appends (append-only)
    expect(recs[3]!.events).toHaveLength(4);
    expect((await verifyRecord(recs[3]!)).ok).toBe(true);
  });

  it("append-only: a later snapshot extends an earlier one with identical prefix", async () => {
    const chain = createChain("c3", 1);
    const a = await appendEvents(chain, [
      { type: "consult_started", source: "tap", at: 1, data: {} },
    ]);
    const b = await appendEvents(chain, [
      { type: "command", source: "voice", at: 2, data: { c: 1 } },
    ]);
    expect(b.events[0]).toEqual(a.events[0]);
    expect(b.events[1]!.prevHash).toBe(a.finalHash);
  });

  it("tampering one character of one event's data reports that seq", async () => {
    const rec = clone(await sample(6));
    const target = rec.events[3]!;
    target.data.text = String(target.data.text).replace("बुखार", "बुखाः");
    const res = await verifyRecord(rec);
    expect(res.ok).toBe(false);
    expect(res.badSeq).toBe(3);
  });

  it("tampering with a field and fixing its own hash breaks the next event", async () => {
    const rec = clone(await sample(6));
    const e = rec.events[2]!;
    e.data.text = "forged";
    e.hash = await sha256Hex(
      e.prevHash +
        canonicalJson({ seq: e.seq, at: e.at, type: e.type, source: e.source, data: e.data }),
    );
    const res = await verifyRecord(rec);
    expect(res).toMatchObject({ ok: false, badSeq: 3 });
  });

  it("reordering events fails", async () => {
    const rec = clone(await sample(5));
    [rec.events[1], rec.events[2]] = [rec.events[2]!, rec.events[1]!];
    const res = await verifyRecord(rec);
    expect(res.ok).toBe(false);
    expect(res.badSeq).toBe(1);
  });

  it("dropping an event or truncating fails", async () => {
    const rec = clone(await sample(5));
    const dropped = { ...rec, events: rec.events.filter((e) => e.seq !== 2) };
    expect((await verifyRecord(dropped)).ok).toBe(false);
    const truncated = { ...rec, events: rec.events.slice(0, 3) };
    const res = await verifyRecord(truncated);
    expect(res.ok).toBe(false); // finalHash no longer matches
  });

  it("tampering with source / at / type is detected", async () => {
    for (const mutate of [
      (r: ConsultRecord) => (r.events[1]!.source = "tap"),
      (r: ConsultRecord) => (r.events[1]!.at += 1),
      (r: ConsultRecord) => (r.events[1]!.type = "command"),
    ]) {
      const rec = clone(await sample(4));
      mutate(rec);
      expect(await verifyRecord(rec)).toMatchObject({ ok: false, badSeq: 1 });
    }
  });

  it("a different consultId fails at event 0", async () => {
    const rec = clone(await sample(3));
    rec.consultId = "other";
    expect(await verifyRecord(rec)).toMatchObject({ ok: false, badSeq: 0 });
  });

  it("malformed input never throws", async () => {
    expect((await verifyRecord(null as unknown as ConsultRecord)).ok).toBe(false);
    const rec = clone(await sample(2));
    (rec.events[1]!.data as Record<string, unknown>).x = Number.NaN;
    expect((await verifyRecord(rec)).ok).toBe(false);
  });
});
