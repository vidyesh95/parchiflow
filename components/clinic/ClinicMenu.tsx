"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { NoiseGateSlider } from "@/components/parchi/NoiseGateSlider";

interface ClinicMenuProps {
  muted: boolean;
  onMutedChange: (on: boolean) => void;
  autoPrint: boolean;
  onAutoPrintChange: (on: boolean) => void;
  cloudSpeechAvailable: boolean;
  cloudSpeech: boolean;
  onCloudSpeechChange: (on: boolean) => void;
  noiseGateDb: number;
  onNoiseGateChange: (db: number) => void;
  typeInstead: boolean;
  onTypeInsteadChange: (on: boolean) => void;
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-teal-700"
      />
      {label}
    </label>
  );
}

const LINK =
  "flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-teal-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-600";

export function ClinicMenu(props: ClinicMenuProps) {
  const ref = useRef<HTMLDetailsElement>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") el.open = false;
      } else if (!el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details ref={ref} className="relative">
      <summary
        aria-label="Menu"
        className="grid size-11 cursor-pointer list-none place-items-center rounded-lg border border-line bg-surface text-ink hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 [&::-webkit-details-marker]:hidden"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </summary>
      <div className="absolute right-0 mt-2 flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-1 rounded-xl border border-line bg-surface p-3 shadow-lg">
        <Toggle checked={props.muted} onChange={props.onMutedChange} label="Mute voice prompts" />
        <Toggle checked={props.autoPrint} onChange={props.onAutoPrintChange} label="Auto-print" />
        {props.cloudSpeechAvailable ? (
          <Toggle
            checked={props.cloudSpeech}
            onChange={props.onCloudSpeechChange}
            label="Cloud speech for Hindi/Marathi"
          />
        ) : null}
        <Toggle
          checked={props.typeInstead}
          onChange={props.onTypeInsteadChange}
          label="Type instead"
        />
        <div className="py-2">
          <NoiseGateSlider value={props.noiseGateDb} onChange={props.onNoiseGateChange} />
        </div>
        <nav aria-label="More" className="mt-1 flex flex-col border-t border-line pt-2">
          <Link href="/demo" className={LINK}>
            Demo &amp; simulator
          </Link>
          <Link href="/deck" className={LINK}>
            Pitch deck
          </Link>
          <Link href="/verify" className={LINK}>
            Saved records
          </Link>
        </nav>
      </div>
    </details>
  );
}
