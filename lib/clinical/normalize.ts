/**
 * Text normalisation shared by the lexicon, drug matcher, parsers and commands.
 * Devanagari-safe: keeps letters/marks/digits of any script, drops the nukta so
 * "तेज़" and "तेज" compare equal, and maps number words (Latin + Devanagari) to digits.
 */

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30,
  ek: 1, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5, pach: 5, chhe: 6, chhah: 6, saha: 6,
  saat: 7, aath: 8, nau: 9, das: 10, barah: 12, terah: 13, chaudah: 14, pandrah: 15, pandra: 15,
  dus: 10, bees: 20, tees: 30,
  don: 2, daha: 10,
  एक: 1, तीन: 3, चार: 4, पांच: 5, पाँच: 5, पाच: 5, छह: 6, छः: 6, सहा: 6, सात: 7, आठ: 8, नौ: 9,
  नऊ: 9, दस: 10, दहा: 10, दोन: 2,
};

/** Ambiguous words ("do" = two in Hindi, a verb in English) mapped only in numeric context. */
const CONTEXTUAL_NUMBER_WORDS: Record<string, number> = { do: 2, दो: 2 };

const UNIT_WORDS = new Set([
  "din", "days", "day", "baar", "bar", "hafta", "hafte", "week", "weeks", "divas", "times", "time",
  "tablet", "tab", "goli", "vela", "dinon", "mahina", "month",
  "दिन", "दिवस", "बार", "हफ्ता", "हफ्ते", "आठवडा", "आठवडे", "गोली", "वेळा", "महीना", "महिना",
]);

const LINE_WORDS = new Set(["line", "lines", "number", "no", "लाइन", "ओळ"]);

function cleanText(text: string): string {
  let t = text.normalize("NFC").toLowerCase();
  // zero-width chars and the Devanagari nukta (STT output is inconsistent about it)
  t = t.replace(/\u200b|\u200c|\u200d|\ufeff|\u093c/g, "");
  t = t.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  t = t.replace(new RegExp("[^\\p{L}\\p{N}\\p{M}\\s]", "gu"), " ");
  // Marathi "since N days": दिवसांपासून / divsanpasun -> "दिवस पासून" so the duration word stands alone.
  t = t.replace(/दिवसां?पासून/g, "दिवस पासून").replace(/(^|\s)diva?sa?n?pasun(?=\s|$)/g, "$1divas pasun");
  return t.replace(/\s+/g, " ").trim();
}

export function normalize(text: string): string {
  return mapNumberWords(cleanText(text));
}

/**
 * Same as normalize() but WITHOUT number-word mapping. Voice commands must
 * keep words like "don" ("don parchi") that are number words only when dosing
 * ("don divas" = 2 days).
 */
export function normalizeForCommand(text: string): string {
  return cleanText(text);
}

export function tokenize(normalized: string): string[] {
  return normalized.length === 0 ? [] : normalized.split(" ");
}

function mapNumberWords(t: string): string {
  if (t.length === 0) return t;
  const tokens = t.split(" ");
  const out = tokens.map((tok, i) => {
    const direct = NUMBER_WORDS[tok];
    if (direct !== undefined) return String(direct);
    const ctx = CONTEXTUAL_NUMBER_WORDS[tok];
    if (ctx !== undefined) {
      const next = tokens[i + 1];
      const prev = tokens[i - 1];
      if ((next !== undefined && UNIT_WORDS.has(next)) || (prev !== undefined && LINE_WORDS.has(prev))) {
        return String(ctx);
      }
    }
    return tok;
  });
  return out.join(" ");
}

export function isNumberToken(tok: string): boolean {
  return /^\d+$/.test(tok);
}

export function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}
