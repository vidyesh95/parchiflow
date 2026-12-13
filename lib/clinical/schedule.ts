import type { FrequencyCode } from "./types";

/**
 * Spoken / written schedule shorthand that the lexicon does not cover, rewritten to the
 * canonical words it already knows ("bd", "tds", "sos", "N days"). Works on NORMALISED text
 * (lowercase, punctuation stripped, number words mapped to digits).
 *
 *  - dose-pattern notation: 1-0-1 -> bd, 1-1-1 -> tds, 1-1-1-1 -> qid, 1-0-0 -> od, 0-0-1 -> hs
 *    (also "1 0 1" from speech recognition and "one zero one")
 *  - "morning and night" -> bd, "morning afternoon and night" -> tds
 *  - "when needed" / "if required" -> sos
 *  - "for a week" -> "for 1 week", "fortnight" -> "2 weeks"
 *  - "before breakfast" / "after dinner" -> before / after food
 */

const BIT = new Set(["0", "1", "zero"]);
const NOT_NOTATION_NEXT = new Set([
  "mg",
  "mcg",
  "ml",
  "gm",
  "g",
  "days",
  "day",
  "din",
  "week",
  "weeks",
  "hafta",
  "hafte",
  "times",
  "time",
  "baar",
  "month",
  "months",
  "mahina",
]);

function doseNotation(bits: number[]): FrequencyCode | null {
  const sum = bits.reduce((a, b) => a + b, 0);
  if (sum === 0) return null;
  if (bits.length === 4) return sum === 4 ? "QID" : sum === 3 ? "TDS" : sum === 2 ? "BD" : "OD";
  if (sum === 3) return "TDS";
  if (sum === 2) return "BD";
  return bits[2] === 1 ? "HS" : "OD";
}

function rewriteDoseNotation(tokens: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let replaced: FrequencyCode | null = null;
    let len = 0;
    for (const n of [4, 3]) {
      const group = tokens.slice(i, i + n);
      if (group.length < n || !group.every((t) => BIT.has(t))) continue;
      if (NOT_NOTATION_NEXT.has(tokens[i + n] ?? "")) continue;
      const code = doseNotation(group.map((t) => (t === "1" ? 1 : 0)));
      if (!code) continue;
      replaced = code;
      len = n;
      break;
    }
    if (replaced) {
      out.push(replaced.toLowerCase());
      i += len;
    } else {
      out.push(tokens[i] ?? "");
      i += 1;
    }
  }
  return out;
}

const PHRASES: [RegExp, string][] = [
  [/(^| )morning (?:and )?afternoon (?:and )?(?:night|evening)(?= |$)/g, "$1tds"],
  [/(^| )morning (?:and )?(?:night|evening)(?= |$)/g, "$1bd"],
  [/(^| )subah (?:aur )?raat(?= |$)/g, "$1bd"],
  [
    /(^| )(?:when needed|if required|as and when needed|when necessary|if necessary|whenever needed|only if needed|jab zarurat ho)(?= |$)/g,
    "$1sos",
  ],
  [/(^| )fortnight(?= |$)/g, "$12 weeks"],
  [/(^| )(for|x) a (week|month|day)(?= |$)/g, "$1$2 1 $3"],
  [/(^| )(?:before) (?:breakfast|lunch|dinner)(?= |$)/g, "$1before food"],
  [/(^| )(?:after) (?:breakfast|lunch|dinner)(?= |$)/g, "$1after food"],
];

/** Tokens in, canonical tokens out. */
export function canonicalizeSchedule(tokens: string[]): string[] {
  if (tokens.length === 0) return tokens;
  let s = rewriteDoseNotation(tokens).join(" ");
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  return s.split(" ").filter(Boolean);
}

const DAY_UNITS = new Set(["day", "days", "din", "divas", "dinon"]);
const WEEK_UNITS = new Set(["week", "weeks", "hafta", "hafte", "saptah"]);
const MONTH_UNITS = new Set(["month", "months", "mahina", "mahine"]);
/** "din mein 3 baar" is "times a day", not a duration: "650 din mein ..." must not read as 650 days. */
const PER_DAY_FOLLOWERS = new Set(["mein", "me", "में", "ma"]);

/** "N days / weeks / months" (Latin units, sane sizes) -> total days, plus the token span it used. */
export function findDuration(
  tokens: string[],
): { days: number; start: number; end: number } | null {
  for (let i = 0; i + 1 < tokens.length; i++) {
    const tok = tokens[i] ?? "";
    if (!/^\d+$/.test(tok)) continue;
    const unit = tokens[i + 1] ?? "";
    const n = Number(tok);
    if (n < 1 || PER_DAY_FOLLOWERS.has(tokens[i + 2] ?? "")) continue;
    if (DAY_UNITS.has(unit) && n <= 90) return { days: n, start: i, end: i + 2 };
    if (WEEK_UNITS.has(unit) && n <= 52) return { days: n * 7, start: i, end: i + 2 };
    if (MONTH_UNITS.has(unit) && n <= 12) return { days: n * 30, start: i, end: i + 2 };
  }
  return null;
}
