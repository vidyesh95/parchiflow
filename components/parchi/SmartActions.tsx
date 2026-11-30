interface SmartActionsProps {
  canConfirm: boolean;
  committed: boolean;
  onConfirm: () => void;
  onDone: () => void;
}

export function SmartActions({ canConfirm, committed, onConfirm, onDone }: SmartActionsProps) {
  const disabled = !canConfirm;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={disabled}
          aria-label="Confirm and sync parchi"
          className="flex-1 rounded-xl bg-teal-700 px-5 py-3.5 text-lg font-bold text-surface transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
        >
          {committed ? "Synced ✓" : "Confirm & Sync"}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={disabled}
          aria-label="Done parchi"
          className="rounded-xl border-2 border-teal-700 bg-surface px-5 py-3.5 text-lg font-bold text-teal-700 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:border-line disabled:text-muted"
        >
          Done parchi
        </button>
      </div>
      <p className="text-sm text-muted">
        or say &ldquo;Done parchi&rdquo;
        {!canConfirm && !committed ? ". Enabled once all safety flags are resolved." : ""}
      </p>
    </div>
  );
}
