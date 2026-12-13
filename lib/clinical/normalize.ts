/**
 * Text normalisation shared by the lexicon, drug matcher, parsers and commands.
 * Devanagari-safe: keeps letters/marks/digits of any script, drops the nukta so
 * "तेज़" and "तेज" compare equal, and maps number words (Latin + Devanagari) to digits.
 */

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  ek: 1,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  paach: 5,
  pach: 5,
  chhe: 6,
  chhah: 6,
  saha: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  pandra: 15,
  dus: 10,
  bees: 20,
  tees: 30,
  don: 2,
  daha: 10,
  एक: 1,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  पाच: 5,
  छह: 6,
  छः: 6,
  सहा: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  नऊ: 9,
  दस: 10,
  दहा: 10,
  दोन: 2,
  // Tamil
  ஒன்று: 1,
  இரண்டு: 2,
  ரெண்டு: 2,
  மூன்று: 3,
  மூணு: 3,
  நான்கு: 4,
  நாலு: 4,
  ஐந்து: 5,
  அஞ்சு: 5,
  ஆறு: 6,
  ஏழு: 7,
  எட்டு: 8,
  ஒன்பது: 9,
  பத்து: 10,
  // Telugu
  ఒకటి: 1,
  రెండు: 2,
  మూడు: 3,
  నాలుగు: 4,
  ఐదు: 5,
  అయిదు: 5,
  ఆరు: 6,
  ఏడు: 7,
  ఎనిమిది: 8,
  తొమ్మిది: 9,
  పది: 10,
  // Kannada
  ಎರಡು: 2,
  ಮೂರು: 3,
  ನಾಲ್ಕು: 4,
  ಐದು: 5,
  ಆರು: 6,
  ಏಳು: 7,
  ಎಂಟು: 8,
  ಒಂಬತ್ತು: 9,
  ಹತ್ತು: 10,
  // Malayalam
  ഒന്ന്: 1,
  രണ്ട്: 2,
  രണ്ടു: 2,
  മൂന്ന്: 3,
  മൂന്നു: 3,
  നാല്: 4,
  നാലു: 4,
  അഞ്ച്: 5,
  അഞ്ചു: 5,
  ആറ്: 6,
  ഏഴ്: 7,
  എട്ട്: 8,
  ഒമ്പത്: 9,
  ഒൻപത്: 9,
  പത്ത്: 10,
  // Gujarati
  એક: 1,
  બે: 2,
  ત્રણ: 3,
  ચાર: 4,
  પાંચ: 5,
  છ: 6,
  સાત: 7,
  આઠ: 8,
  નવ: 9,
  દસ: 10,
};

/** Ambiguous words ("do" = two in Hindi, a verb in English) mapped only in numeric context. */
const CONTEXTUAL_NUMBER_WORDS: Record<string, number> = {
  do: 2,
  दो: 2,
  // "a / one" articles: a number only directly before a unit word ("ஒரு நாள்" = 1 day)
  ஒரு: 1,
  ఒక: 1,
  ഒരു: 1,
  ಒಂದು: 1,
};

const UNIT_WORDS = new Set([
  "din",
  "days",
  "day",
  "baar",
  "bar",
  "hafta",
  "hafte",
  "week",
  "weeks",
  "divas",
  "times",
  "time",
  "tablet",
  "tab",
  "goli",
  "vela",
  "dinon",
  "mahina",
  "month",
  "दिन",
  "दिवस",
  "बार",
  "हफ्ता",
  "हफ्ते",
  "आठवडा",
  "आठवडे",
  "गोली",
  "वेळा",
  "महीना",
  "महिना",
  // canonical day units (cleanText rewrites agglutinated forms to these) + weeks
  "நாள்",
  "రోజు",
  "ದಿನ",
  "ദിവസം",
  "દિવસ",
  "வாரம்",
  "వారం",
  "ವಾರ",
  "ആഴ്ച",
  "અઠવાડિયું",
]);

const NATIVE_DIGITS: [number, string][] = [
  [0x0966, "०१२३४५६७८९"],
  [0x0ae6, "૦૧૨૩૪૫૬૭૮૯"],
  [0x0be6, "௦௧௨௩௪௫௬௭௮௯"],
  [0x0c66, "౦౧౨౩౪౫౬౭౮౯"],
  [0x0ce6, "೦೧೨೩೪೫೬೭೮೯"],
  [0x0d66, "൦൧൨൩൪൫൬൭൮൯"],
];
const NATIVE_DIGIT_RE =
  /[\u0966-\u096f\u0ae6-\u0aef\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/g;

/** Old-style Malayalam chillu (consonant + virama + ZWJ) -> atomic chillu, before ZWJ is stripped. */
const OLD_CHILLU: [RegExp, string][] = [
  [/ണ്\u200d/g, "ൺ"],
  [/ന്\u200d/g, "ൻ"],
  [/ര്\u200d/g, "ർ"],
  [/ല്\u200d/g, "ൽ"],
  [/ള്\u200d/g, "ൾ"],
  [/ക്\u200d/g, "ൿ"],
];

/**
 * Agglutinated "for N days" suffix forms -> ONE canonical unit token per language, so lexicon
 * patterns like "N ದಿನ" match however the patient's STT attached the case ending.
 * JS \b does not work for Indic scripts, hence the explicit boundaries.
 */
const DAY_UNIT_RULES: [RegExp, string][] = [
  // Tamil: நாளா / நாளாக / நாட்களா / நாட்களாக
  [/(^|\s)(?:நாட்களாகவே|நாட்களாக|நாட்களா|நாட்களுக்கு|நாட்கள்|நாளாகவே|நாளாக|நாளா)(?=\s|$)/g, "$1நாள்"],
  // Telugu: రోజులుగా / రోజుల నుంచి / రోజులు / రోజుల
  [/(^|\s)(?:రోజులుగా|రోజులనుంచి|రోజులనుండి|రోజుల\s+(?:నుంచి|నుండి|నుంచీ)|రోజులు|రోజుల)(?=\s|$)/g, "$1రోజు"],
  // Kannada: ದಿನದಿಂದ / ದಿನಗಳಿಂದ / ದಿನಗಳು / ದಿನಗಳ
  [/(^|\s)(?:ದಿನದಿಂದಲೂ|ದಿನದಿಂದ|ದಿನಗಳಿಂದಲೂ|ದಿನಗಳಿಂದ|ದಿನಗಳು|ದಿನಗಳ)(?=\s|$)/g, "$1ದಿನ"],
  // Malayalam: ദിവസമായി / ദിവസത്തോളമായി / ദിവസങ്ങളായി / ദിവസങ്ങൾ
  [
    /(^|\s)(?:ദിവസത്തോളമായിട്ട്|ദിവസത്തോളമായി|ദിവസങ്ങളായിട്ട്|ദിവസങ്ങളായി|ദിവസമായിട്ട്|ദിവസമായി|ദിവസങ്ങൾ|ദിവസങ്ങള്)(?=\s|$)/g,
    "$1ദിവസം",
  ],
  // Gujarati: દિવસથી / દિવસો
  [/(^|\s)(?:દિવસોથી|દિવસથી|દિવસો)(?=\s|$)/g, "$1દિવસ"],
];

const LINE_WORDS = new Set(["line", "lines", "number", "no", "लाइन", "ओळ"]);

function cleanText(text: string): string {
  let t = text.normalize("NFC").toLowerCase();
  for (const [re, chillu] of OLD_CHILLU) t = t.replace(re, chillu);
  // zero-width chars and the Devanagari nukta (STT output is inconsistent about it)
  t = t.replace(/\u200b|\u200c|\u200d|\ufeff|\u093c/g, "");
  t = t.replace(NATIVE_DIGIT_RE, (d) => {
    const cp = d.codePointAt(0) ?? 0;
    const base = NATIVE_DIGITS.find(([b]) => cp >= b && cp < b + 10);
    return base ? String(cp - base[0]) : d;
  });
  t = t.replace(new RegExp("[^\\p{L}\\p{N}\\p{M}\\s]", "gu"), " ");
  // Marathi "since N days": दिवसांपासून / divsanpasun -> "दिवस पासून" so the duration word stands alone.
  t = t
    .replace(/दिवसां?पासून/g, "दिवस पासून")
    .replace(/(^|\s)diva?sa?n?pasun(?=\s|$)/g, "$1divas pasun");
  // Chrome en-IN hears "Dolo 650" as "Dollar 650". Map it to the near-miss "dola" so the drug
  // matcher still finds Dolo but at low confidence: the doctor is asked "Did you mean Dolo 650?".
  t = t.replace(/(^|\s)dollars?(?=\s+\d)/g, "$1dola");
  t = t.replace(/\s+/g, " ");
  for (const [re, unit] of DAY_UNIT_RULES) t = t.replace(re, unit);
  return t.trim();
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
      if (
        (next !== undefined && UNIT_WORDS.has(next)) ||
        (prev !== undefined && LINE_WORDS.has(prev))
      ) {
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
