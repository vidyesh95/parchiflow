import protocolData from "@/data/protocols.json";
import type { Differential, Nudge, ProtocolRule, SymptomChip } from "./types";

const PROTOCOLS = protocolData as unknown as ProtocolRule[];

/** Protocols that only make sense when this symptom key is present. */
const ANCHORS: Record<string, string> = {
  dengue: "fever",
  malaria: "fever",
  typhoid: "fever",
  viral_pyrexia: "fever",
};

const LIKELIHOOD_RANK = { high: 3, medium: 2, low: 1 } as const;

export interface ProtocolEvaluation {
  nudges: Nudge[];
  differentials: Differential[];
  suggestedLabs: string[];
}

const MAX_OPEN_NUDGES = 3;

/**
 * Evaluates symptom chips + the keys the doctor has already asked about.
 * Unasked nudges come first (max 3), followed by already-asked ones (so the UI
 * can show them closed).
 */
export function evaluateProtocols(
  symptoms: SymptomChip[],
  askedKeys: Set<string>,
): ProtocolEvaluation {
  const positive = new Set<string>();
  const answered = new Set<string>(askedKeys);
  let feverDays = 0;
  for (const s of symptoms) {
    answered.add(s.key);
    if (s.negated) continue;
    positive.add(s.key);
    if (s.key === "chills") positive.add("fever"); // chills imply fever
    if ((s.key === "fever" || s.key === "chills") && s.durationDays) {
      feverDays = Math.max(feverDays, s.durationDays);
    }
  }

  const active = PROTOCOLS.map((rule, order) => {
    const matched = rule.triggers.filter((t) => positive.has(t));
    const anchor = ANCHORS[rule.id];
    const ok =
      matched.length >= rule.minMatches &&
      (!anchor || positive.has(anchor)) &&
      (rule.id !== "typhoid" || feverDays >= 5);
    const ratio = matched.length / rule.triggers.length;
    const likelihood: Differential["likelihood"] =
      matched.length >= 3 || ratio >= 0.6
        ? "high"
        : matched.length >= 2 || ratio >= 0.35
          ? "medium"
          : "low";
    return { rule, order, ok, ratio, likelihood };
  })
    .filter((p) => p.ok)
    .toSorted(
      (a, b) =>
        LIKELIHOOD_RANK[b.likelihood] - LIKELIHOOD_RANK[a.likelihood] ||
        b.ratio - a.ratio ||
        a.order - b.order,
    );

  const differentials: Differential[] = active.map(({ rule, likelihood }) => ({
    id: rule.id,
    name: rule.name,
    likelihood,
    badge: rule.badge,
  }));

  const all: Nudge[] = [];
  const labs: string[] = [];
  for (const { rule } of active) {
    for (const n of rule.nudges) {
      const id = `${rule.id}.${n.id}`;
      if (all.some((x) => x.id === id)) continue;
      all.push({
        id,
        question: n.question,
        protocolId: rule.id,
        askedKeys: n.askedKeys,
        asked: n.askedKeys.some((k) => answered.has(k)),
      });
    }
    for (const lab of rule.suggestedLabs) if (!labs.includes(lab)) labs.push(lab);
  }

  const open = all.filter((n) => !n.asked).slice(0, MAX_OPEN_NUDGES);
  const closed = all.filter((n) => n.asked);
  return { nudges: [...open, ...closed], differentials, suggestedLabs: labs };
}
