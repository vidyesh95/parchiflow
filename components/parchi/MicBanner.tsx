interface MicBannerProps {
  variant: "unsupported" | "denied" | null;
}

const COPY = {
  unsupported:
    "Live mic needs Chrome/Edge (Web Speech API). Use the 3 demo consults below. They run the full pipeline.",
  denied:
    "Mic permission blocked. Use the demo consults below or allow the mic in the address bar.",
} as const;

export function MicBanner({ variant }: MicBannerProps) {
  if (!variant) return null;
  return (
    <div
      aria-live="polite"
      className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900"
    >
      <svg
        viewBox="0 0 24 24"
        className="mt-0.5 size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8h.01M11 12h1v5h1" />
      </svg>
      <p>{COPY[variant]}</p>
    </div>
  );
}
