"use client";

import { useCallback, useEffect, useState } from "react";
import type { ConsultRecord } from "@/lib/contracts";
import { verifyRecord, type VerifyResult } from "@/lib/record/chain";
import { decodeRecordFragment, fragmentFromHash } from "@/lib/record/share";
import { listRecords } from "@/lib/record/store";
import { summarizeEvent } from "@/lib/record/summary";

interface Checked {
  rec: ConsultRecord;
  result: VerifyResult;
}

/** Flips one character of the first event's text-like value in a copy; never touches the original. */
function tamperedCopy(rec: ConsultRecord): ConsultRecord {
  const copy: ConsultRecord = JSON.parse(JSON.stringify(rec));
  const target =
    copy.events.find((e) => e.type === "transcript") ??
    copy.events[Math.min(1, copy.events.length - 1)];
  if (!target) return copy;
  const key = Object.keys(target.data).find(
    (k) => typeof target.data[k] === "string" && (target.data[k] as string).length > 0,
  );
  if (key) {
    const v = target.data[key] as string;
    target.data[key] = (v[0] === "x" ? "y" : "x") + v.slice(1);
  } else {
    target.at += 1;
  }
  return copy;
}

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false });

function Banner({ ok, rec, result }: { ok: boolean; rec: ConsultRecord; result: VerifyResult }) {
  return ok ? (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is inline by default; keep the block-level div so layout stays identical
    <div role="status" className="rounded-2xl border-2 border-ok-500 bg-ok-50 p-5">
      <p className="text-3xl font-bold text-ok-700">&#10003; Record intact</p>
      <p className="mt-1 text-base text-ink">
        {rec.events.length} events, hash{" "}
        <code className="font-mono break-all">{result.finalHash.slice(0, 16)}</code>
      </p>
    </div>
  ) : (
    <div role="alert" className="rounded-2xl border-2 border-danger-500 bg-danger-50 p-5">
      <p className="text-3xl font-bold text-danger-700">
        &#10007; Tampered
        {result.badSeq !== null
          ? ` at event #${result.badSeq}`
          : " (record does not match its hash)"}
      </p>
      <p className="mt-1 text-base text-ink">This record does not match its hash chain.</p>
    </div>
  );
}

function Timeline({ rec, badSeq }: { rec: ConsultRecord; badSeq: number | null }) {
  const committedHash = [...rec.events].toReversed().find((e) => e.type === "committed")?.hash;
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-muted">
        <dt>Consult</dt>
        <dd className="font-mono break-all">{rec.consultId}</dd>
        {committedHash ? (
          <>
            <dt>Commit hash</dt>
            <dd className="font-mono break-all">{committedHash}</dd>
          </>
        ) : null}
        <dt>Final hash</dt>
        <dd className="font-mono break-all">{rec.finalHash}</dd>
      </dl>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="bg-paper text-xs text-muted uppercase">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Time</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2">What</th>
            </tr>
          </thead>
          <tbody>
            {rec.events.map((e) => (
              <tr
                key={e.seq}
                className={e.seq === badSeq ? "bg-danger-100" : "border-t border-line"}
              >
                <td className="px-3 py-1.5 font-mono">{e.seq}</td>
                <td className="px-3 py-1.5 font-mono whitespace-nowrap">{time(e.at)}</td>
                <td className="px-3 py-1.5 font-medium whitespace-nowrap">{e.type}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{e.source}</td>
                <td className="px-3 py-1.5 font-deva">{summarizeEvent(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  const [ready, setReady] = useState(false);
  const [shared, setShared] = useState<Checked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<Checked[]>([]);
  const [tamper, setTamper] = useState<Checked | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setTamper(null);
    const frag = fragmentFromHash(window.location.hash);
    if (frag) {
      try {
        const rec = await decodeRecordFragment(frag);
        setShared({ rec, result: await verifyRecord(rec) });
      } catch (e) {
        setShared(null);
        setError(e instanceof Error ? e.message : "Could not read this verify link.");
      }
      setReady(true);
      return;
    }
    setShared(null);
    const recs = await listRecords();
    setLocal(
      await Promise.all(recs.map(async (rec) => ({ rec, result: await verifyRecord(rec) }))),
    );
    setReady(true);
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- load() is async and also re-runs on hashchange; the fetch-then-set flow is intentional
    void load();
    const onHash = () => void load();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [load]);

  const runTamperDemo = async () => {
    const latest = local[0]?.rec;
    if (!latest) return;
    const rec = tamperedCopy(latest);
    setTamper({ rec, result: await verifyRecord(rec) });
  };

  const hasFragment = ready && (shared !== null || error !== null);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold text-ink">Verify a consult record</h1>
        <p className="text-sm text-muted">
          Every step of the consult (what was heard, which safety flags were shown, how the doctor
          resolved each one) is hash-chained. Any edit breaks the chain. Verified entirely in this
          browser.
        </p>
      </header>

      {!ready ? <p className="text-muted">Checking&hellip;</p> : null}

      {error ? (
        <div role="alert" className="rounded-2xl border-2 border-danger-500 bg-danger-50 p-5">
          <p className="text-2xl font-bold text-danger-700">&#10007; Could not read this link</p>
          <p className="mt-1 text-sm text-ink">{error}</p>
        </div>
      ) : null}

      {shared ? (
        <>
          <Banner ok={shared.result.ok} rec={shared.rec} result={shared.result} />
          <Timeline rec={shared.rec} badSeq={shared.result.badSeq} />
        </>
      ) : null}

      {ready && !hasFragment ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Records in this browser</h2>
          {local.length === 0 ? (
            <p className="text-sm text-muted">
              No consult records saved here yet. Finish a consult first.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {local.map(({ rec, result }) => (
                <li key={rec.consultId} className="rounded-xl border border-line bg-surface">
                  <button
                    type="button"
                    onClick={() => setOpen(open === rec.consultId ? null : rec.consultId)}
                    className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left"
                  >
                    <span
                      className={result.ok ? "font-bold text-ok-700" : "font-bold text-danger-700"}
                    >
                      {result.ok
                        ? "✓ intact"
                        : `✗ tampered${result.badSeq !== null ? ` at #${result.badSeq}` : ""}`}
                    </span>
                    <span className="text-sm">{new Date(rec.startedAt).toLocaleString()}</span>
                    <span className="text-sm text-muted">{rec.events.length} events</span>
                    <code className="font-mono text-xs">{result.finalHash.slice(0, 12)}</code>
                  </button>
                  {open === rec.consultId ? (
                    <div className="border-t border-line p-3">
                      <Timeline rec={rec} badSeq={result.badSeq} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {local.length > 0 ? (
            <div className="flex flex-col gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => void runTamperDemo()}
                className="self-start rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:bg-paper"
              >
                Tamper demo
              </button>
              {tamper ? (
                <>
                  <p className="text-xs text-muted">
                    One character flipped in a copy of the latest record. The stored record is
                    untouched.
                  </p>
                  <Banner ok={tamper.result.ok} rec={tamper.rec} result={tamper.result} />
                </>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
