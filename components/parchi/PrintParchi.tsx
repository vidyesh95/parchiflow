"use client";

import { useEffect, useState } from "react";
import "./parchi-print.css";
import { BarcodeSvg } from "./BarcodeSvg";
import { ExplainQr } from "./ExplainQr";
import { SafetyStamp } from "./SafetyStamp";
import { instructionFor, savings } from "@/lib/clinical";
import { dosagePattern } from "@/lib/clinical/dosage";
import { icd10For } from "@/lib/clinical/icd10";
import type { LangCode } from "@/lib/clinical/types";
import { explainUrlFor } from "@/lib/explain/url";
import { buildExplainPayload } from "@/lib/explain/codec";
import { explainCaption } from "@/lib/explain/compose";
import { followUpCodeFor } from "@/lib/visit/follow-up";
import { uhidFor, visitNoFor } from "@/lib/visit/ids";
import { vitalsFor, vitalsLine } from "@/lib/workflow/vitals";
import type { WorkflowState } from "@/lib/workflow/types";

export interface PrintParchiProps {
  state: WorkflowState;
  clinicName: string;
  doctorName: string;
  /** Consult-record hash (hex) and site origin for the verify footer line. */
  recordHash?: string | null;
  verifyOrigin?: string;
  /** Jan Aushadhi generic column follows the doctor's toggle. */
  showGeneric: boolean;
}

const SEX_LABEL: Record<"M" | "F" | "O", string> = { M: "Male", F: "Female", O: "Other" };

const LANG_NATIVE: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "हिंदी",
  "mr-IN": "मराठी",
  "ta-IN": "தமிழ்",
  "gu-IN": "ગુજરાતી",
  "te-IN": "తెలుగు",
  "kn-IN": "ಕನ್ನಡ",
  "ml-IN": "മലയാളം",
};

const CLINIC_ADDRESS = "Virar West, Palghar 401303";
const CLINIC_PHONE = "Ph: 020-2553 0000";
const DOCTOR_REG = "MMC 2011/04/1234";
const DEPARTMENT = "General OPD";
const DAY_SLOTS = "10:00 AM - 01:00 PM, 06:00 PM - 09:00 PM";
const OPD_TIMING: ReadonlyArray<{ day: string; slots: string }> = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
].map((day) => ({ day, slots: DAY_SLOTS }));

const DAY_MS = 86_400_000;

function parts(ts: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata",
  }).formatToParts(new Date(ts))) {
    out[p.type] = p.value;
  }
  return out;
}

/** dd-Mon-yyyy (IST). */
function fmtDate(ts: number): string {
  const p = parts(ts);
  return `${p.day}-${p.month}-${p.year}`;
}

/** dd-Mon-yyyy | HH:mm (IST). */
/**
 * Case-paper "Dosage Info" column: only how to take it ("Morning-afternoon-night, after food").
 * The full sentence repeats the medicine name and the days, which have their own columns.
 */
function dosageInfo(text: string): string {
  const info = text
    .replace(/^.*?\s+-\s+/, "")
    .replace(/,?\s*for\s+\d+\s+days?\.?$/i, "")
    .trim();
  return info ? info.charAt(0).toUpperCase() + info.slice(1) : text;
}

function fmtDateTime(ts: number): string {
  const p = parts(ts);
  return `${p.day}-${p.month}-${p.year} | ${p.hour}:${p.minute}`;
}

function days(n: number | null | undefined): string {
  if (!n) return "";
  return n === 1 ? "1 day" : `${n} days`;
}

function PersonGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" className="parchi-glyph">
      <circle cx="12" cy="7.5" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Hidden on screen (display:none in parchi-print.css); visible only in @media print. */
export function PrintParchi({
  state,
  clinicName,
  doctorName,
  recordHash,
  verifyOrigin,
  showGeneric,
}: PrintParchiProps) {
  const { patient, rows, labs, advice, symptoms, diagnosis } = state;
  // "Printed On" is stamped right before the print dialog opens (never during render: Next.js
  // prerenders this component). Until then it shows the consult time.
  const [printedAt, setPrintedAt] = useState<number | null>(null);
  useEffect(() => {
    const onBeforePrint = () => setPrintedAt(Date.now());
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, []);
  const printable = state.stage === "COMMITTED" || rows.length > 0;
  const consultTs = state.committedAt ?? state.consultStartedAt;
  const save = savings(rows);
  const activeSymptoms = symptoms.filter((s) => !s.negated);
  const explain = buildExplainPayload({
    rows,
    diagnosis,
    differentials: state.differentials,
    patientLang: patient.lang,
  });
  const caption = explainCaption(explain.lang);
  const followUpCode = followUpCodeFor(state, recordHash);
  const uhid = uhidFor(patient);
  const prev = state.previousVisit;
  const prevTs = prev ? Date.parse(prev.date) : NaN;

  const sexAge = [
    patient.sex ? SEX_LABEL[patient.sex] : "",
    patient.age !== null ? `${patient.age}y` : "",
  ]
    .filter(Boolean)
    .join("/");

  const longestDuration = activeSymptoms.reduce((m, s) => Math.max(m, s.durationDays ?? 0), 0);
  const onset =
    consultTs !== null && longestDuration > 0
      ? `≈ ${fmtDate(consultTs - longestDuration * DAY_MS)}`
      : "—";

  const dxRows: Array<{ name: string; type: string }> = [
    ...(diagnosis ? [{ name: diagnosis, type: "Provisional" }] : []),
    ...state.differentials.map((d) => ({ name: d.name, type: "Differential" })),
  ];

  const patientLines = patient.lang !== "en-IN" ? rows : [];

  return (
    <div
      className="parchi-print-root"
      data-printable={printable ? "true" : "false"}
      aria-hidden="true"
    >
      <header className="parchi-head">
        <h1>{clinicName}</h1>
        <div className="parchi-head-addr">
          <p>{CLINIC_ADDRESS}</p>
          <p>{CLINIC_PHONE}</p>
        </div>
      </header>

      <h2 className="parchi-title">OPD CASE PAPER</h2>

      <div className="parchi-patient">
        <p className="parchi-patient-name">
          <PersonGlyph /> <strong>{patient.name}</strong>
          {sexAge ? <> ({sexAge})</> : null}
        </p>
        <div className="parchi-uhid">
          <BarcodeSvg value={uhid} height={36} ariaLabel={`UHID barcode ${uhid}`} />
          <p>UHID {uhid}</p>
        </div>
      </div>

      <div className="parchi-meta parchi-keep">
        <dl>
          <dt>Visit No</dt>
          <dd>{visitNoFor(state.consultStartedAt)}</dd>
          <dt>Date &amp; Time</dt>
          <dd>{consultTs !== null ? fmtDateTime(consultTs) : "—"}</dd>
          <dt>Visit Type</dt>
          <dd>
            {prev
              ? `Follow-up · prev ${prev.visitNo}${Number.isNaN(prevTs) ? "" : `, ${fmtDate(prevTs)}`}`
              : "New"}
          </dd>
          <dt>ABHA</dt>
          <dd>{patient.abhaId ?? "—"}</dd>
          <dt>Vitals (intake)</dt>
          <dd>{vitalsLine(vitalsFor(patient))}</dd>
        </dl>
        <dl>
          <dt>Treating Doctor</dt>
          <dd>
            {doctorName} | {DEPARTMENT}
          </dd>
          <dt>Department</dt>
          <dd>{DEPARTMENT}</dd>
          <dt>Reg. no</dt>
          <dd>{DOCTOR_REG}</dd>
        </dl>
        {followUpCode ? (
          <div className="parchi-followup">
            <ExplainQr
              value={followUpCode}
              size="30mm"
              level="L"
              ariaLabel="Follow-up code for the next visit"
            />
            <p>Doctor: scan at next visit</p>
          </div>
        ) : null}
      </div>

      <section className="parchi-keep">
        <h3 className="parchi-section">Chief Complaints</h3>
        <table className="parchi-tbl">
          <thead>
            <tr>
              <th style={{ width: "6%" }}>No.</th>
              <th style={{ width: "30%" }}>Chief Complaint</th>
              <th style={{ width: "16%" }}>Duration</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {activeSymptoms.map((s, i) => (
              <tr key={s.id}>
                <td>{i + 1}</td>
                <td>{s.term}</td>
                <td>{days(s.durationDays)}</td>
                <td>
                  {s.source && s.source.trim().toLowerCase() !== s.term.trim().toLowerCase()
                    ? `“${s.source}”`
                    : ""}
                </td>
              </tr>
            ))}
            {activeSymptoms.length === 0 ? (
              <tr>
                <td colSpan={4}>—</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      <section className="parchi-keep">
        <h3 className="parchi-section">Diagnosis</h3>
        <table className="parchi-tbl">
          <thead>
            <tr>
              <th style={{ width: "6%" }}>No.</th>
              <th>Disease</th>
              <th style={{ width: "14%" }}>ICD 10 Code</th>
              <th style={{ width: "17%" }}>Onset Date</th>
              <th style={{ width: "10%" }}>Severity</th>
              <th style={{ width: "15%" }}>Diagnosis Type</th>
            </tr>
          </thead>
          <tbody>
            {dxRows.map((d, i) => {
              const primary = d.type === "Provisional";
              return (
                <tr key={`${d.type}-${i}`}>
                  <td>{i + 1}</td>
                  <td>{d.name}</td>
                  <td>{icd10For(d.name)?.code ?? "—"}</td>
                  <td>{primary ? onset : "—"}</td>
                  <td>—</td>
                  <td>{d.type}</td>
                </tr>
              );
            })}
            {dxRows.length === 0 ? (
              <tr>
                <td colSpan={6}>—</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      <section className="parchi-rx-block">
        <h3 className="parchi-section">Prescription</h3>
        <table className="parchi-tbl parchi-rx">
          <thead>
            <tr>
              <th style={{ width: "6%" }}>NO.</th>
              <th>Order</th>
              <th style={{ width: "11%" }}>Frequency</th>
              <th style={{ width: "11%" }}>Dosage</th>
              <th style={{ width: "11%" }}>Duration</th>
              <th style={{ width: "27%" }}>Dosage Info</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.id}>
                <td>{i + 1}</td>
                <td>
                  {row.form} {row.brand.toUpperCase()}
                  {showGeneric && row.generic ? (
                    <span className="parchi-sub">Jan Aushadhi: {row.generic}</span>
                  ) : null}
                </td>
                <td>{row.frequency}</td>
                <td>{dosagePattern(row.frequency)}</td>
                <td>{days(row.durationDays) || "—"}</td>
                <td>{dosageInfo(instructionFor(row, "en-IN").text)}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6}>—</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      {labs.length > 0 ? (
        <p className="parchi-keep parchi-line">
          <strong>Labs advised:</strong> {labs.map((l) => l.name).join(", ")}
        </p>
      ) : null}

      {advice.length > 0 ? (
        <div className="parchi-keep parchi-line">
          <strong>Advice:</strong>
          <ul style={{ margin: "2px 0 0", paddingLeft: 18 }}>
            {advice.map((a) => (
              <li key={a.id}>
                {a.text}
                {a.en && a.en.trim().toLowerCase() !== a.text.trim().toLowerCase() ? (
                  <span style={{ fontSize: "0.85em", opacity: 0.75 }}> ({a.en})</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showGeneric && save.saved > 0 ? (
        <p className="parchi-keep parchi-line">
          Jan Aushadhi equivalent saves <strong>₹{save.saved}</strong> ({save.pct}%)
        </p>
      ) : null}

      {state.stage === "COMMITTED" ? (
        <div className="parchi-keep" style={{ marginTop: 6 }}>
          <SafetyStamp state={state} print />
        </div>
      ) : null}

      {patientLines.length > 0 || explain.meds.length > 0 ? (
        <section className="parchi-keep parchi-patient-block">
          <div className="parchi-patient-lines">
            <h3 className="parchi-section">
              For the patient
              {patient.lang !== "en-IN" ? (
                <>
                  {" · "}
                  <span className="font-deva">{LANG_NATIVE[patient.lang]}</span>
                </>
              ) : null}
            </h3>
            {patientLines.map((row) => (
              <p key={row.id} className="font-deva">
                {instructionFor(row, patient.lang).text}
                {showGeneric && row.generic ? ` (Jan Aushadhi: ${row.generic})` : ""}
              </p>
            ))}
          </div>
          {explain.meds.length > 0 ? (
            <div className="parchi-family-qr">
              <ExplainQr value={explainUrlFor(state)} size="26mm" />
              <div>
                <p>
                  <strong>{caption.en}</strong>
                </p>
                {caption.native ? <p className="font-deva">{caption.native}</p> : null}
                <p>Family: scan to understand medicines</p>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="parchi-sign parchi-keep">
        <div className="parchi-scribble" />
        <p>Treating Doctor</p>
        <p>
          <strong>{doctorName}</strong> ({DEPARTMENT})
        </p>
        <p>Registration no ({DOCTOR_REG})</p>
      </div>

      <footer className="parchi-foot parchi-keep">
        <div className="parchi-timing">
          <strong>OPD Timing</strong>
          <div className="parchi-timing-grid">
            {OPD_TIMING.map((t) => (
              <p key={t.day}>
                <strong>{t.day}</strong>
                <span>{t.slots}</span>
              </p>
            ))}
          </div>
        </div>
        <div className="parchi-foot-row">
          <p suppressHydrationWarning>
            Printed On:{" "}
            {(printedAt ?? consultTs) ? fmtDateTime((printedAt ?? consultTs) as number) : "—"}
          </p>
          <p style={{ textAlign: "center" }}>Printed By: {doctorName}</p>
          <div style={{ textAlign: "right" }}>
            {recordHash ? (
              <p className="parchi-mono">
                Record: {recordHash.slice(0, 16)}… · verify at {verifyOrigin ?? ""}/verify
              </p>
            ) : null}
            <p>Digitally generated via ParchiFlow</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
