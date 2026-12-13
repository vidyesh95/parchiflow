import { describe, expect, it } from "vitest";
import { extractAdvice } from "../advice";
import { parseDictation } from "../rx-parser";

const POSITIVE: [string, string, string[]][] = [
  // fluids
  ["en fluids", "Drink plenty of fluids", ["Drink plenty of fluids"]],
  ["en water", "Drink lots of water", ["Drink lots of water"]],
  ["hinglish fluids", "Paani zyada piyo", ["Paani zyada piyo"]],
  ["hinglish fluids 2", "pani jyada pijiye", ["Pani jyada pijiye"]],
  ["marathi latin fluids", "pani jast pya", ["Pani jast pya"]],
  ["hindi dev fluids", "पानी ज़्यादा पियो", ["पानी ज़्यादा पियो"]],
  ["hindi dev fluids punct", "पानी ज्यादा पियो।", ["पानी ज्यादा पियो"]],
  ["marathi dev fluids", "पाणी जास्त प्या", ["पाणी जास्त प्या"]],
  // rest
  ["en rest", "Take rest", ["Take rest"]],
  ["en rest days", "Complete rest for 3 days", ["Complete rest for 3 days"]],
  ["hinglish rest", "Aaram karo", ["Aaram karo"]],
  ["marathi latin rest", "aram kara", ["Aram kara"]],
  ["hindi dev rest", "आराम करो", ["आराम करो"]],
  ["marathi dev rest", "आराम करा", ["आराम करा"]],
  // avoid / diet
  ["en avoid", "Avoid oily food", ["Avoid oily food"]],
  ["en avoid spicy", "Avoid spicy and outside food", ["Avoid spicy and outside food"]],
  ["hinglish avoid", "Tel wala khana mat khao", ["Tel wala khana mat khao"]],
  ["hinglish avoid 2", "thanda paani nahi piyo", ["Thanda paani nahi piyo"]],
  ["hinglish light", "Halka khana khao", ["Halka khana khao"]],
  ["en light diet", "Light diet", ["Light diet"]],
  ["hindi dev avoid", "तेल वाला खाना मत खाओ", ["तेल वाला खाना मत खाओ"]],
  ["hindi dev avoid 2", "बाहर का खाना न खाएं", ["बाहर का खाना न खाएं"]],
  ["marathi dev avoid", "तेलकट खाऊ नका", ["तेलकट खाऊ नका"]],
  ["marathi dev avoid 2", "तिखट टाळा", ["तिखट टाळा"]],
  ["marathi latin avoid", "telkat khau naka", ["Telkat khau naka"]],
  ["marathi dev light", "हलका आहार", ["हलका आहार"]],
  // steam / gargle
  ["en steam", "Steam inhalation twice a day", ["Steam inhalation twice a day"]],
  ["en steam only", "Steam inhalation", ["Steam inhalation"]],
  ["en gargle", "Warm salt water gargles", ["Warm salt water gargles"]],
  ["hinglish steam", "bhaap lo", ["Bhaap lo"]],
  ["hinglish gargle", "garare karo", ["Garare karo"]],
  ["hindi dev steam", "भाप लें", ["भाप लें"]],
  ["hindi dev gargle", "गरारे करें", ["गरारे करें"]],
  ["marathi dev steam", "वाफ घ्या", ["वाफ घ्या"]],
  ["marathi dev gargle", "गुळण्या करा", ["गुळण्या करा"]],
  // follow-up / warning
  ["en follow", "Come back after 3 days", ["Come back after 3 days"]],
  ["en follow word", "Review in three days", ["Review in three days"]],
  ["en follow week", "Follow up in 1 week", ["Follow up in 1 week"]],
  ["hinglish follow", "Teen din baad dikhana", ["Teen din baad dikhana"]],
  ["hinglish follow 2", "5 din baad aana", ["5 din baad aana"]],
  ["marathi latin follow", "teen divasani parat ya", ["Teen divasani parat ya"]],
  ["hindi dev follow", "तीन दिन बाद आना", ["तीन दिन बाद आना"]],
  ["marathi dev follow", "तीन दिवसांनी परत या", ["तीन दिवसांनी परत या"]],
  ["marathi dev follow 2", "तीन दिवसांनी दाखवा", ["तीन दिवसांनी दाखवा"]],
  ["en warning", "Come back if fever persists", ["Come back if fever persists"]],
  [
    "en warning 2",
    "If vomiting continues come immediately",
    ["If vomiting continues come immediately"],
  ],
  ["hinglish warning", "Agar bukhar rahe to turant aana", ["Agar bukhar rahe to turant aana"]],
  [
    "hinglish warning comma",
    "Agar bukhar rahe, to turant aana",
    ["Agar bukhar rahe, to turant aana"],
  ],
  ["hindi dev warning", "अगर बुखार रहे तो तुरंत आना", ["अगर बुखार रहे तो तुरंत आना"]],
  ["marathi dev warning", "जर ताप राहिला तर लगेच या", ["जर ताप राहिला तर लगेच या"]],
  ["marathi latin warning", "jar taap rahila tar lagech ya", ["Jar taap rahila tar lagech ya"]],
  // mosquito
  ["en mosquito", "Use mosquito net", ["Use mosquito net"]],
  ["hinglish mosquito", "machhardani use karo", ["Machhardani use karo"]],
  ["hindi dev mosquito", "मच्छरदानी लगाएं", ["मच्छरदानी लगाएं"]],
  // lead-ins
  ["lead advice", "Advice: rest and plenty of fluids", ["Rest", "Plenty of fluids"]],
  ["lead salah", "सलाह आराम और हल्का खाना", ["आराम", "हल्का खाना"]],
  ["lead instructions", "Instructions: avoid cold drinks", ["Avoid cold drinks"]],
  ["lead advise free text", "Advise bed rest", ["Bed rest"]],
  // two in one
  ["two", "Paani zyada piyo aur aaram karo", ["Paani zyada piyo", "Aaram karo"]],
  ["two en", "Drink plenty of fluids, take rest", ["Drink plenty of fluids", "Take rest"]],
  ["two dev", "पाणी जास्त प्या, आराम करा.", ["पाणी जास्त प्या", "आराम करा"]],
  ["dedupe", "Take rest. Take rest.", ["Take rest"]],
  [
    "warning continuation",
    "Come back if fever persists and pain increases",
    ["Come back if fever persists and pain increases"],
  ],
];

const NEGATIVE = [
  "Tab Dolo 650 TDS for 3 days after food",
  "Syp Calpol 250 5 ml TDS",
  "Advise CBC and Dengue NS1 test",
  "Advise CBC",
  "Diagnosis acute pharyngitis",
  "Tab Azithromycin 500 OD for 3 days",
  "Patient has fever for two days",
  "Dolo 650 teen baar din mein",
];

describe("extractAdvice", () => {
  it.each(POSITIVE)("%s", (_n, input, expected) => {
    expect(extractAdvice(input).advice).toEqual(expected);
  });

  it.each(NEGATIVE)("not advice: %s", (input) => {
    const r = extractAdvice(input);
    expect(r.advice).toEqual([]);
    expect(r.rest).toBe(input);
  });

  it("leaves a mixed utterance's row text in rest (two advice items)", () => {
    const r = extractAdvice("Tab Dolo 650 TDS for 3 days. Paani zyada piyo aur aaram karo.");
    expect(r.advice).toEqual(["Paani zyada piyo", "Aaram karo"]);
    expect(r.rest).toBe("Tab Dolo 650 TDS for 3 days");
  });

  it("keeps a medicine joined to advice by 'aur'", () => {
    const r = extractAdvice("Tab Dolo 650 TDS aur paani zyada piyo");
    expect(r.advice).toEqual(["Paani zyada piyo"]);
    expect(r.rest).toBe("Tab Dolo 650 TDS");
  });

  it("keeps a lab list intact around advice", () => {
    const r = extractAdvice("Advise CBC and Dengue NS1, take rest");
    expect(r.advice).toEqual(["Take rest"]);
    expect(r.rest).toBe("Advise CBC and Dengue NS1");
  });

  it("keeps 'after food' with its medicine", () => {
    expect(extractAdvice("Tab Dolo 650 after food and take rest").rest).toBe(
      "Tab Dolo 650 after food",
    );
  });
});

describe("parseDictation advice", () => {
  it("returns advice next to an untouched row", () => {
    const p = parseDictation(
      "Tab Dolo 650 TDS for 3 days. Paani zyada piyo aur aaram karo.",
      "en-IN",
    );
    expect(p.rows).toHaveLength(1);
    expect(p.advice).toEqual(["Paani zyada piyo", "Aaram karo"]);
  });

  it("keeps 'Advise CBC and Dengue NS1 test' as labs", () => {
    const p = parseDictation("Advise CBC and Dengue NS1 test", "en-IN");
    expect(p.labs.map((l) => l.name)).toEqual(["CBC", "Dengue NS1 Antigen"]);
    expect(p.advice ?? []).toEqual([]);
  });

  it("returns an empty advice list for a plain prescription", () => {
    expect(parseDictation("Tab Dolo 650 TDS for 3 days", "en-IN").advice).toEqual([]);
  });
});

describe("extractAdvice: frequency on routines, consequence without an opener", () => {
  it("keeps steam with a frequency as advice", () => {
    const r = extractAdvice("Steam inhalation twice a day and warm salt water gargles.");
    expect(r.advice).toEqual(["Steam inhalation twice a day", "Warm salt water gargles"]);
  });
  it("still treats a medicine with a frequency as a row", () => {
    expect(extractAdvice("Tab Dolo 650 twice a day").advice).toEqual([]);
    expect(extractAdvice("Budecort inhaler twice a day").advice).toEqual([]);
  });
  it("catches 'bukhar rahe to turant aana' without agar", () => {
    const r = extractAdvice("Teen din baad dikhana, bukhar rahe to turant aana");
    expect(r.advice).toHaveLength(2);
    expect(r.advice[1]).toMatch(/turant aana/i);
  });
  it("catches Marathi 'ताप राहिला तर लगेच या'", () => {
    expect(extractAdvice("ताप राहिला तर लगेच या").advice).toHaveLength(1);
  });
});
