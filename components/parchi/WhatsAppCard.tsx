"use client";

import { Fragment } from "react";
import {
  buildWhatsAppLayout,
  buildWhatsAppMessage,
  parchiFileName,
  waMeUrl,
} from "@/lib/clinical/whatsapp";
import type { LangCode } from "@/lib/clinical/types";
import type { WorkflowState } from "@/lib/workflow/types";

export interface WhatsAppCardProps {
  state: WorkflowState;
  clinicName: string;
  doctorName: string;
}

const LANG_LABEL: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "हिंदी",
  "mr-IN": "मराठी",
  "ta-IN": "தமிழ்",
};

/** Renders WhatsApp *bold* and _italic_ markers as elements (no trailing newline). */
function renderParts(line: string) {
  const parts = line.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) {
          return <strong key={i}>{part.slice(1, -1)}</strong>;
        }
        if (part.length > 2 && part.startsWith("_") && part.endsWith("_")) {
          return <em key={i}>{part.slice(1, -1)}</em>;
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

export function WhatsAppCard({ state, clinicName, doctorName }: WhatsAppCardProps) {
  const message = buildWhatsAppMessage(state, { clinicName, doctorName });
  const layout = buildWhatsAppLayout(state, { clinicName, doctorName });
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
        <div className="@container max-h-64 overflow-y-auto font-deva break-words">
          <div className="whitespace-pre-wrap">{layout.header.map((l, i) => (
              <div key={i}>{renderParts(l)}</div>
            ))}</div>
          {layout.bilingual && (
            <div
              aria-hidden="true"
              className="mt-2 hidden grid-cols-2 gap-x-3 border-b border-black/10 pb-0.5 text-[10px] font-semibold tracking-wider text-muted uppercase @md:grid"
            >
              <span lang={layout.lang.slice(0, 2)}>{LANG_LABEL[layout.lang]}</span>
              <span>English</span>
            </div>
          )}
          <div className="grid grid-cols-1 gap-x-3 @md:grid-cols-2">
            {layout.rows.map((r, i) => {
              const gap = r.gapBefore ? "mt-2" : "mt-0.5";
              if (r.regional === null) {
                return (
                  <div key={i} className={`${gap} whitespace-pre-wrap @md:col-span-2`}>
                    {renderParts(r.en)}
                  </div>
                );
              }
              return (
                <Fragment key={i}>
                  <div
                    lang={layout.lang.slice(0, 2)}
                    className={`${gap} whitespace-pre-wrap`}
                  >
                    {renderParts(r.regional)}
                  </div>
                  <div
                    lang="en"
                    className={`whitespace-pre-wrap ${r.gapBefore ? "mt-0.5 @md:mt-2" : "mt-0.5"}`}
                  >
                    {renderParts(r.en)}
                  </div>
                </Fragment>
              );
            })}
          </div>
          <div className="mt-2 whitespace-pre-wrap">{layout.footer.map((l, i) => (
              <div key={i}>{renderParts(l)}</div>
            ))}</div>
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
