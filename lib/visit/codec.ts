import { EXPLAIN_LANG } from "@/lib/contracts";
import { getDrugById } from "@/lib/clinical/drug-matcher";
import type { FrequencyCode, LangCode, MealTiming } from "@/lib/clinical/types";
import type { WorkflowState } from "@/lib/workflow/types";
import { FREQS, MEAL_CODES, MEAL_TO_CODE } from "@/lib/explain/codec";
import { uhidFor, visitNoFor } from "./ids";
import type { PreviousVisit, PreviousVisitMed } from "./types";

/**
 * Visit code carried by the QR on the printed OPD case paper (one line of ASCII, target <= 230 bytes).
 *
 *   PFV1.<epoch s b36>|<uhid>|<name>|<demo>|<diagnosis>|<icd10>|<complaints>|<meds>|<labs>|<hash8>
 *
 * - epoch: consult start in seconds, base 36. visitNo and the ISO date are derived from it on decode
 *   (visitNo uses the scanning device's local time zone, same as the printed one in a single-clinic setup).
 * - uhid: "PF" + 10 digits is sent as the number in base 36; any other id as "=" + percent-encoded text.
 * - demo: age (digits, may be empty) + sex (M|F|O|-) + language index (0-7; others read as en-IN) + weight kg (optional).
 * - Text fields are percent-encoded (space is "+"), so "|" "," ":" never occur inside them.
 * - complaints = term[:days],...   meds = id:freq:days[:meal],... (the explain codec's encoding;
 *   the meal code is left out for after_food, the default).
 */
export const VISIT_PREFIX = "PFV1.";

const FIELD_COUNT = 10;
const MAX_NAME = 40;
const MAX_DIAGNOSIS = 80;
const MAX_TERM = 40;
const MAX_ICD = 12;
const MAX_LIST = 12;
const MAX_UHID = 24;

const MEAL_FROM_CODE = new Map<string, MealTiming>(
  (Object.entries(MEAL_TO_CODE) as [MealTiming, string][]).map(([meal, code]) => [code, meal]),
);
const LANGS: readonly LangCode[] = [
  EXPLAIN_LANG.en,
  EXPLAIN_LANG.hi,
  EXPLAIN_LANG.mr,
  EXPLAIN_LANG.ta,
  EXPLAIN_LANG.gu,
  EXPLAIN_LANG.te,
  EXPLAIN_LANG.kn,
  EXPLAIN_LANG.ml,
];
const DEMO_RE = /^(\d{0,3})([MFO-])(\d)(\d{1,3}(?:\.\d)?)?$/;

export interface EncodeVisitInput {
  state: WorkflowState;
  /** Consult record hash (hex); only the first 8 characters are kept. */
  recordHash?: string | null;
  icd10?: string;
}

const esc = (s: string): string => encodeURIComponent(s).replace(/%20/g, "+");
const unesc = (s: string): string => decodeURIComponent(s.replace(/\+/g, " "));
const clip = (s: string, n: number): string => Array.from(s).slice(0, n).join("");

function posInt(n: number | null | undefined): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r > 0 && r < 1000 ? r : null;
}

function secondsOf(ms: number): number {
  return Math.floor(ms / 1000);
}

/** Compact visit built from live workflow state. Null when the state carries no consult timestamp. */
export function previousVisitFromState(input: EncodeVisitInput): PreviousVisit | null {
  const { state } = input;
  const ts = state.consultStartedAt ?? state.committedAt;
  if (typeof ts !== "number" || !Number.isFinite(ts)) return null;
  const p = state.patient;
  const visit: PreviousVisit = {
    visitNo: visitNoFor(ts),
    date: new Date(secondsOf(ts) * 1000).toISOString(),
    uhid: uhidFor(p),
    name: p.name.trim(),
    age: p.age,
    sex: p.sex,
    lang: p.lang,
    complaints: state.symptoms
      .filter((s) => !s.negated)
      .map((s) => {
        const days = posInt(s.durationDays);
        return days ? { term: s.term, days } : { term: s.term };
      }),
    meds: state.rows
      .filter((r) => r.drugId)
      .map((r) => ({
        drugId: r.drugId as string,
        frequency: r.frequency,
        durationDays: posInt(r.durationDays),
        meal: r.meal,
      })),
    labs: state.labs.map((l) => l.name),
  };
  if (typeof p.weightKg === "number" && p.weightKg > 0) visit.weightKg = p.weightKg;
  if (state.diagnosis?.trim()) visit.diagnosis = state.diagnosis.trim();
  if (input.icd10) visit.icd10 = input.icd10;
  const hash = input.recordHash
    ?.toLowerCase()
    .replace(/[^0-9a-f]/g, "")
    .slice(0, 8);
  if (hash && hash.length === 8) visit.recordHash8 = hash;
  return visit;
}

function encodeUhid(uhid: string): string {
  if (/^PF\d{10}$/.test(uhid)) {
    const n = Number(uhid.slice(2));
    if (n < 2 ** 32) return n.toString(36);
  }
  return "=" + esc(uhid);
}

function decodeUhid(raw: string): string {
  if (raw.startsWith("=")) return clip(unesc(raw.slice(1)), MAX_UHID);
  if (!/^[0-9a-z]{1,7}$/.test(raw)) throw new Error("bad uhid");
  return "PF" + String(parseInt(raw, 36)).padStart(10, "0");
}

/** Encode a PreviousVisit as "PFV1.…" text for the QR. */
export function visitCodeFromVisit(visit: PreviousVisit): string {
  const t = Date.parse(visit.date);
  const epoch = Number.isFinite(t) ? secondsOf(t).toString(36) : "";
  const complaints = visit.complaints
    .slice(0, MAX_LIST)
    .map((c) => {
      const days = posInt(c.days);
      return esc(clip(c.term, MAX_TERM)) + (days ? `:${days}` : "");
    })
    .join(",");
  const meds = visit.meds
    .slice(0, MAX_LIST)
    .map((m) => {
      const head = `${m.drugId.toLowerCase()}:${m.frequency.toLowerCase()}:${posInt(m.durationDays) ?? ""}`;
      return m.meal === "after_food" ? head : `${head}:${MEAL_TO_CODE[m.meal]}`;
    })
    .join(",");
  const labs = visit.labs
    .slice(0, MAX_LIST)
    .map((l) => esc(clip(l, MAX_TERM)))
    .join(",");
  const lang = Math.max(0, LANGS.indexOf(visit.lang));
  const weight =
    visit.weightKg && visit.weightKg > 0 ? String(Math.round(visit.weightKg * 10) / 10) : "";
  const demo = `${visit.age === null ? "" : Math.round(visit.age)}${visit.sex ?? "-"}${lang}${weight}`;
  const fields = [
    epoch,
    encodeUhid(visit.uhid),
    esc(clip(visit.name, MAX_NAME)),
    demo,
    visit.diagnosis ? esc(clip(visit.diagnosis, MAX_DIAGNOSIS)) : "",
    visit.icd10 ? esc(clip(visit.icd10, MAX_ICD)) : "",
    complaints,
    meds,
    labs,
    visit.recordHash8 ?? "",
  ];
  return VISIT_PREFIX + fields.join("|");
}

/** Encode the visit in `input.state`. Returns "" when the state has no consult timestamp. */
export function encodeVisit(input: EncodeVisitInput): string {
  const visit = previousVisitFromState(input);
  return visit ? visitCodeFromVisit(visit) : "";
}

/** Throws on a malformed med (whole code is rejected); null when only the drug id is unknown (med is dropped). */
function decodeMed(raw: string): PreviousVisitMed | null {
  const f = raw.split(":");
  if (f.length !== 3 && f.length !== 4) throw new Error("bad med");
  const [id, freqRaw, daysRaw, mealCode = MEAL_TO_CODE.after_food] = f;
  const frequency: FrequencyCode | undefined = FREQS.find(
    (x) => x.toLowerCase() === freqRaw.toLowerCase(),
  );
  const meal = MEAL_CODES.has(mealCode) ? MEAL_FROM_CODE.get(mealCode) : undefined;
  if (!frequency || !meal) throw new Error("bad freq/meal");
  let durationDays: number | null = null;
  if (daysRaw !== "") {
    if (!/^\d{1,3}$/.test(daysRaw)) throw new Error("bad days");
    durationDays = Number(daysRaw) > 0 ? Number(daysRaw) : null;
  }
  const drugId = id.toLowerCase();
  return getDrugById(drugId) ? { drugId, frequency, durationDays, meal } : null;
}

function decodeText(raw: string, max: number): string {
  return clip(unesc(raw), max);
}

/** Strict, never throws. Null for anything that is not a well-formed PFV1 visit code. */
/**
 * The first follow-up code inside any text, e.g. a whole WhatsApp message the patient forwarded.
 * Codes never contain whitespace, so the token ends at the first space or line break.
 */
export function findVisitCode(text: string | null | undefined): string | null {
  if (typeof text !== "string") return null;
  const m = /PFV1\.\S+/.exec(text);
  return m ? m[0] : null;
}

export function decodeVisit(text: string | null | undefined): PreviousVisit | null {
  try {
    if (typeof text !== "string") return null;
    const s = text.trim();
    if (!s.startsWith(VISIT_PREFIX) || s.length > 2000) return null;
    const f = s.slice(VISIT_PREFIX.length).split("|");
    if (f.length !== FIELD_COUNT) return null;
    const [epoch, uhidRaw, nameRaw, demoRaw, dxRaw, icdRaw, cRaw, mRaw, lRaw, hash] = f;

    if (!/^[0-9a-z]{1,8}$/.test(epoch)) return null;
    const sec = parseInt(epoch, 36);
    if (!Number.isFinite(sec) || sec < 946_684_800 || sec > 4_102_444_800) return null;
    const date = new Date(sec * 1000).toISOString();
    const visitNo = visitNoFor(sec * 1000);

    const uhid = decodeUhid(uhidRaw);
    if (!uhid) return null;

    const name = decodeText(nameRaw, MAX_NAME).trim();
    if (!name) return null;

    const demo = DEMO_RE.exec(demoRaw);
    if (!demo) return null;
    const age = demo[1] === "" ? null : Number(demo[1]);
    if (age !== null && age > 120) return null;
    const sex = demo[2] === "-" ? null : (demo[2] as "M" | "F" | "O");
    const lang = LANGS[Number(demo[3])] ?? "en-IN";
    let weightKg: number | undefined;
    if (demo[4] !== undefined) {
      weightKg = Number(demo[4]);
      if (weightKg <= 0 || weightKg > 400) return null;
    }

    const complaints: PreviousVisit["complaints"] = [];
    if (cRaw !== "") {
      for (const part of cRaw.split(",").slice(0, MAX_LIST)) {
        const [termRaw, daysRaw, ...rest] = part.split(":");
        if (rest.length > 0) return null;
        const term = decodeText(termRaw, MAX_TERM).trim();
        if (!term) continue;
        if (daysRaw === undefined) {
          complaints.push({ term });
        } else {
          if (!/^\d{1,3}$/.test(daysRaw)) return null;
          const days = Number(daysRaw);
          complaints.push(days > 0 ? { term, days } : { term });
        }
      }
    }

    const meds: PreviousVisitMed[] = [];
    if (mRaw !== "") {
      for (const part of mRaw.split(",").slice(0, MAX_LIST)) {
        const med = decodeMed(part);
        if (med) meds.push(med);
      }
    }

    const labs =
      lRaw === ""
        ? []
        : lRaw
            .split(",")
            .slice(0, MAX_LIST)
            .map((x) => decodeText(x, MAX_TERM).trim())
            .filter(Boolean);

    if (hash !== "" && !/^[0-9a-f]{8}$/.test(hash)) return null;

    const visit: PreviousVisit = {
      visitNo,
      date,
      uhid,
      name,
      age,
      sex,
      lang,
      complaints,
      meds,
      labs,
    };
    if (weightKg !== undefined) visit.weightKg = weightKg;
    const diagnosis = dxRaw === "" ? "" : decodeText(dxRaw, MAX_DIAGNOSIS).trim();
    if (diagnosis) visit.diagnosis = diagnosis;
    const icd10 = icdRaw === "" ? "" : decodeText(icdRaw, MAX_ICD).trim();
    if (icd10) visit.icd10 = icd10;
    if (hash) visit.recordHash8 = hash;
    return visit;
  } catch {
    return null;
  }
}
