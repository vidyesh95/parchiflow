"use client";

import { useEffect, useRef, useState } from "react";
import type { PatientInfo } from "@/lib/clinical/types";

/** Demo waiting list. Names match the PatientContextSwitcher presets; no real patient data. */
interface QueuedPatient {
  id: string;
  name: string;
  age: number;
  sex: "M" | "F";
  weightKg?: number;
  note?: string;
}

const INITIAL_QUEUE: QueuedPatient[] = [
  { id: "ramesh", name: "Ramesh Kumar", age: 34, sex: "M", note: "fever" },
  { id: "ananya", name: "Ananya Kulkarni", age: 6, sex: "F", weightKg: 18, note: "with mother" },
  { id: "sunita", name: "Sunita Patil", age: 68, sex: "F", note: "throat" },
];

/** Lastcommand value the reducer sets when the doctor says "naya/new patient" by voice. */
const VOICE_NEW_PATIENT = "naya patient";

function toPatch(p: QueuedPatient): Partial<PatientInfo> {
  return {
    name: p.name,
    age: p.age,
    sex: p.sex,
    weightKg: p.weightKg,
    abhaId: null,
    phone: null,
  };
}

interface PatientQueueProps {
  consultStartedAt: number | null;
  lastCommand: string | null;
  /** Dispatches NEW_PATIENT (clears the consult, keeps patient identity until SET_PATIENT). */
  onNewPatient: () => void;
  /** Dispatches SET_PATIENT with the given patch. */
  onLoadPatient: (patch: Partial<PatientInfo>) => void;
  /** Name of the patient in the running simulator demo (it sets its own patient), else null. */
  simulatorPatientName?: string | null;
}

export function PatientQueue({
  consultStartedAt,
  lastCommand,
  onNewPatient,
  onLoadPatient,
  simulatorPatientName = null,
}: PatientQueueProps) {
  const [queue, setQueue] = useState<QueuedPatient[]>(INITIAL_QUEUE);
  const queueRef = useRef(queue);
  // oxlint-disable-next-line react/refs -- latest-value ref mirror read by the effect and handlers; intentional
  queueRef.current = queue;
  const simNameRef = useRef(simulatorPatientName);
  // oxlint-disable-next-line react/refs -- latest-value ref mirror read by the effect and handlers; intentional
  simNameRef.current = simulatorPatientName;

  // Voice "naya patient" starts a consult through the reducer without going through this
  // component. Watch for a new consultStartedAt carrying the voice marker and load the head.
  // Button presses set lastCommand to "new patient", so they are handled in advanceQueue only.
  useEffect(() => {
    if (consultStartedAt === null || lastCommand !== VOICE_NEW_PATIENT) return;
    // A simulator demo already set its own patient: keep it (demos run in any order) and just
    // send that patient to the back of the line.
    const simName = simNameRef.current;
    if (simName) {
      setQueue((q) => {
        const i = q.findIndex((p) => p.name === simName);
        return i < 0 ? q : [...q.slice(0, i), ...q.slice(i + 1), q[i]!];
      });
      return;
    }
    const head = queueRef.current[0];
    if (!head) return;
    onLoadPatient(toPatch(head));
    setQueue((q) => [...q.slice(1), q[0]]);
    // Only a new consult start should trigger this, not prop identity changes.
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- effect must fire only on a new consultStartedAt, not on prop identity changes
  }, [consultStartedAt]);

  const advanceQueue = () => {
    const head = queueRef.current[0];
    if (!head) return;
    onNewPatient();
    onLoadPatient(toPatch(head));
    setQueue((q) => [...q.slice(1), q[0]]);
  };

  return (
    <section
      aria-label="Waiting patients"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3"
    >
      <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">Waiting</h2>
      <ol className="flex flex-wrap items-center gap-2">
        {queue.map((p, i) => (
          <li
            key={p.id}
            className={`rounded-full border px-3 py-1 text-sm whitespace-nowrap ${
              i === 0 ? "border-teal-700 bg-teal-50 text-ink" : "border-line bg-paper text-ink"
            }`}
          >
            <span className="font-semibold">{p.name}</span>
            <span className="text-muted">
              {" "}
              · {p.age} {p.sex}
              {p.note ? ` · ${p.note}` : ""}
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={advanceQueue}
        className="ml-auto rounded-lg border border-teal-700 bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
      >
        Next patient
      </button>
    </section>
  );
}
