import type { RecordEvent } from "@/lib/contracts";

const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

/** One-line human summary of an event's data for the verify timeline. */
export function summarizeEvent(e: Pick<RecordEvent, "type" | "data">): string {
  const d = e.data ?? {};
  switch (e.type) {
    case "consult_started":
      return "Consult started";
    case "transcript":
      return `${s(d.speaker)}${d.filtered ? ` [filtered: ${s(d.filtered)}]` : ""}: ${s(d.text)}`;
    case "command":
      return `${s(d.command)} (${s(d.from)} to ${s(d.to)})`;
    case "flag_shown":
      return `${s(d.kind)}: ${s(d.message)}`;
    case "flag_resolved":
      return `${s(d.kind)} resolved: ${s(d.option)}`;
    case "finding_shown":
      return `${s(d.severity)}: ${s(d.title)}`;
    case "finding_accepted":
      return `Accepted: ${s(d.title)}`;
    case "finding_overridden":
      return `Overridden: ${s(d.title)}${d.reason ? ` (${s(d.reason)})` : ""}`;
    case "row_added":
    case "row_deleted": {
      const strength = d.strengthMg != null ? ` ${s(d.strengthMg)}mg` : "";
      const days = d.durationDays != null ? ` x ${s(d.durationDays)}d` : "";
      return `${s(d.brand)}${strength} ${s(d.frequency)}${days}`;
    }
    case "committed":
      return `Committed ${s(d.rowCount)} medicine(s)`;
    default:
      return JSON.stringify(d);
  }
}
