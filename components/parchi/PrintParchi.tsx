"use client";

import "./parchi-print.css";
import { AbhaQr } from "./AbhaQr";
import { ExplainQr } from "./ExplainQr";
import { SafetyStamp } from "./SafetyStamp";
import { instructionFor, savings } from "@/lib/clinical";
import { formatConsultDate } from "@/lib/clinical/whatsapp";
import { buildExplainPayload } from "@/lib/explain/codec";
import { explainCaption } from "@/lib/explain/compose";
import { explainUrlFor } from "@/lib/explain/url";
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

const SEX: Record<"M" | "F" | "O", string> = { M: "M", F: "F", O: "Other" };

/** Hidden on screen (display:none in parchi-print.css); visible only in @media print. */
export function PrintParchi({
  state,
  clinicName,
  doctorName,
  recordHash,
  verifyOrigin,
  showGeneric,
}: PrintParchiProps) {
  const { patient, rows, labs, symptoms, diagnosis } = state;
  const printable = state.stage === "COMMITTED" || rows.length > 0;
  const date = formatConsultDate(state.committedAt ?? state.consultStartedAt);
  const save = savings(rows);
  const activeSymptoms = symptoms.filter((s) => !s.negated);
  const explain = buildExplainPayload({
    rows,
    diagnosis,
    differentials: state.differentials,
    patientLang: patient.lang,
  });
  const caption = explainCaption(explain.lang);
  const qrValue = `abdm://record/${patient.abhaId ?? "unlinked"}/${state.committedAt ?? "draft"}`;

  return (
    <div
      className="parchi-print-root"
      data-printable={printable ? "true" : "false"}
      aria-hidden="true"
    >
      <header className="parchi-head">
        <h1>{clinicName}</h1>
        <p>
          <strong>{doctorName}</strong> · MBBS, MD · MMC Reg. 2011/04/1234
        </p>
        <p style={{ fontSize: "8.5pt" }}>Shivaji Nagar, Pune 411005 · Ph: 020-2553 0000</p>
      </header>

      <div className="parchi-meta">
        <p>
          <strong>Patient:</strong> {patient.name}
          {patient.age !== null || patient.sex ? (
            <>
              {" "}
              ({patient.age !== null ? `${patient.age}y` : ""}
              {patient.age !== null && patient.sex ? " / " : ""}
              {patient.sex ? SEX[patient.sex] : ""})
            </>
          ) : null}
        </p>
        <p>
          <strong>Date:</strong> {date}
        </p>
        <p>
          <strong>ABHA:</strong> {patient.abhaId ?? "—"}
        </p>
      </div>
      <p className="parchi-vitals" style={{ fontSize: "8.5pt", padding: "2px 0", borderBottom: "1px solid #999" }}>
        <strong>Vitals (intake):</strong> {vitalsLine(vitalsFor(patient))}
      </p>

      <div className="parchi-keep" style={{ padding: "4px 0" }}>
        <p>
          <strong>Symptoms:</strong>{" "}
          {activeSymptoms.length > 0
            ? activeSymptoms
                .map((s) => `${s.term}${s.durationDays ? ` (${s.durationDays}d)` : ""}`)
                .join(", ")
            : "—"}
        </p>
        <p>
          <strong>Dx:</strong> {diagnosis ?? "—"}
        </p>
      </div>

      <h2 style={{ fontSize: "18pt", fontWeight: 700, lineHeight: 1.1 }}>℞</h2>
      <table className="parchi-rx">
        <thead>
          <tr>
            <th style={{ width: "5%" }}>#</th>
            <th>Medicine (brand)</th>
            {showGeneric ? <th>Jan Aushadhi generic</th> : null}
            <th style={{ width: "9%" }}>Dose</th>
            <th style={{ width: "8%" }}>Days</th>
            <th>Instructions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id}>
              <td>{i + 1}</td>
              <td>
                {row.form} {row.brand}
              </td>
              {showGeneric ? <td>{row.generic ?? "—"}</td> : null}
              <td>{row.frequency}</td>
              <td>{row.durationDays ?? "—"}</td>
              <td className="font-deva">{instructionFor(row, patient.lang).text}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={showGeneric ? 6 : 5}>—</td>
            </tr>
          ) : null}
        </tbody>
      </table>

      {labs.length > 0 ? (
        <p className="parchi-keep" style={{ marginTop: 6 }}>
          <strong>Labs advised:</strong> {labs.map((l) => l.name).join(", ")}
        </p>
      ) : null}

      {showGeneric && save.saved > 0 ? (
        <p className="parchi-keep" style={{ marginTop: 6 }}>
          Jan Aushadhi equivalent saves <strong>₹{save.saved}</strong> ({save.pct}%)
        </p>
      ) : null}

      {state.stage === "COMMITTED" ? (
        <div style={{ marginTop: 8 }}>
          <SafetyStamp state={state} print />
        </div>
      ) : null}

      {explain.meds.length > 0 ? (
        <div
          className="parchi-keep"
          style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8 }}
        >
          <ExplainQr value={explainUrlFor(state)} size="28mm" />
          <div style={{ fontSize: "8.5pt", lineHeight: 1.3 }}>
            <p>
              <strong>{caption.en}</strong>
            </p>
            {caption.native ? <p className="font-deva">{caption.native}</p> : null}
          </div>
        </div>
      ) : null}

      <footer className="parchi-foot parchi-keep">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <AbhaQr value={qrValue} size={72} />
          <p style={{ fontSize: "7.5pt", maxWidth: 90 }}>Scan to open ABHA record</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p style={{ fontSize: "8pt" }}>Digitally generated via ParchiFlow · synced to ABDM</p>
          {recordHash ? (
            <p style={{ fontSize: "7pt", fontFamily: "monospace" }}>
              Record: {recordHash.slice(0, 16)}… · verify at {verifyOrigin ?? ""}/verify
            </p>
          ) : null}
          <div
            style={{ marginTop: 22, borderTop: "1px solid #000", paddingTop: 2, fontSize: "8.5pt" }}
          >
            {doctorName} — Signature
          </div>
        </div>
      </footer>
    </div>
  );
}
