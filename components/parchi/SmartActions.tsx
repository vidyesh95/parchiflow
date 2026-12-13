interface SmartActionsProps {
  canConfirm: boolean;
  committed: boolean;
  onDone: () => void;
}

export function SmartActions({ canConfirm, committed, onDone }: SmartActionsProps) {
  const disabled = !canConfirm || committed;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onDone}
        disabled={disabled}
        aria-label="Done parchi"
        className="w-full rounded-xl bg-teal-700 px-5 py-3.5 text-lg font-bold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
      >
        {committed ? "Parchi done ✓" : "Done parchi"}
      </button>
      <p className="text-sm text-muted">
        or say &ldquo;Done parchi&rdquo;
        {!canConfirm && !committed ? " — after every safety check is answered" : ""}
      </p>
    </div>
  );
}
