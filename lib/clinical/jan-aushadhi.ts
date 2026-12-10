import type { Savings } from "./regional";

/**
 * Label for the doctor-controlled Jan Aushadhi (generic) toggle.
 * Shows the live patient saving when there is one; plain label otherwise.
 */
export function janAushadhiLabel(s: Savings | null): string {
  if (!s || !(s.saved > 0)) return "Show Jan Aushadhi";
  const amount = Math.round(s.saved).toLocaleString("en-IN");
  return `Show Jan Aushadhi (save ₹${amount})`;
}
