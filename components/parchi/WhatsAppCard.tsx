"use client";

import { Fragment } from "react";
import { buildWhatsAppMessage, parchiFileName, waMeUrl } from "@/lib/clinical/whatsapp";
import type { WorkflowState } from "@/lib/workflow/types";

export interface WhatsAppCardProps {
  state: WorkflowState;
  clinicName: string;
  doctorName: string;
}

/** Renders WhatsApp *bold* and _italic_ markers as elements. */
function renderInline(line: string, key: number) {
  const parts = line.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
  return (
    <Fragment key={key}>
      {parts.map((part, i) => {
        if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) {
          return <strong key={i}>{part.slice(1, -1)}</strong>;
        }
        if (part.length > 2 && part.startsWith("_") && part.endsWith("_")) {
          return <em key={i}>{part.slice(1, -1)}</em>;
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
      {"\n"}
    </Fragment>
  );
}

export function WhatsAppCard({ state, clinicName, doctorName }: WhatsAppCardProps) {
  const message = buildWhatsAppMessage(state, { clinicName, doctorName });
  const href = waMeUrl(state.patient.phone, message);
  const file = parchiFileName(state.patient.name);

  return (
    <div className="rounded-xl border border-line bg-[#ECE5DD] p-3">
      <p className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
        WhatsApp preview{state.patient.phone ? ` · ${state.patient.phone}` : " · no phone on file"}
      </p>
      <div className="ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#DCF8C6] p-2.5 text-[13px] leading-snug text-ink shadow-sm">
        <div className="mb-2 flex items-center gap-2 rounded-md bg-white/70 px-2 py-1.5 text-xs">
          <span
            aria-hidden="true"
            className="rounded bg-danger-500 px-1 py-0.5 text-[10px] font-bold text-white"
          >
            PDF
          </span>
          <span className="truncate font-medium">PDF · {file}</span>
        </div>
        <div className="max-h-56 overflow-y-auto font-deva break-words whitespace-pre-wrap">
          {message.split("\n").map(renderInline)}
        </div>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noopener"
        className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#128C7E] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0f776b]"
      >
        Send on WhatsApp
        <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}
