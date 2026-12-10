import protocolData from "@/data/protocols.json";
import type { Differential, LabTest, ProtocolRule } from "./types";

const PROTOCOLS = protocolData as unknown as ProtocolRule[];

export interface SuggestedTest {
  name: string;
  ordered: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Case-insensitive match; also tolerates one name containing the other ("NS1" vs "Dengue NS1 Antigen"). */
function isOrdered(suggested: string, labs: LabTest[]): boolean {
  const s = norm(suggested);
  return labs.some((l) => {
    const n = norm(l.name);
    return n.length > 0 && (n === s || n.includes(s) || s.includes(n));
  });
}

/**
 * Suggested tests for the top-ranked (first) differential, each flagged when
 * already present in the ordered labs. Differentials arrive pre-sorted.
 */
export function suggestedTestsForTop(
  differentials: Differential[],
  labs: LabTest[],
): SuggestedTest[] {
  const top = differentials[0];
  if (!top) return [];
  const rule = PROTOCOLS.find((p) => p.id === top.id);
  if (!rule) return [];
  return rule.suggestedLabs.map((name) => ({ name, ordered: isOrdered(name, labs) }));
}
