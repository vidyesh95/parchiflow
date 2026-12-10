import {
  allFlags,
  analyzeConversation,
  applyFlagOption,
  deleteLine,
  detectCommand,
  evaluateProtocols,
  hasOpenFlags,
  makeId,
  matchDrug,
  parseDictation,
  resolveByVoice,
  validateRows,
} from "@/lib/clinical";
import type {
  ConversationParse,
  DictationParse,
  LabTest,
  LangCode,
  PrescriptionRow,
  SymptomChip,
  TranscriptLine,
} from "@/lib/clinical/types";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import { createInitialState } from "./initial";
import {
  COUNTDOWN_MS,
  type WorkflowAction,
  type WorkflowEffect,
  type WorkflowState,
} from "./types";

/**
 * Single pipeline for mic, simulator and typed (Wispr Flow) input.
 *
 * Safety invariant: every row mutation goes through `validateRows` (directly or
 * via applyFlagOption/deleteLine). Commit is impossible while any flag is open.
 */

export const COMMIT_PROMPT = "Parchi ready. Printing now.";
// Spoken strings must stay command-free ("confirm", "done"...): the mic can hear them back.
export const REVIEW_PROMPT = "Parchi ready for review.";

type EffectInput =
  | { type: "chime" }
  | { type: "speak"; text: string; lang: LangCode }
  | { type: "print" }
  | { type: "analyze"; mode: "conversation" | "dictation"; text: string; lang: LangCode };

function withEffects(state: WorkflowState, ...effects: EffectInput[]): WorkflowState {
  if (effects.length === 0) return state;
  const stamped = effects.map((e) => ({ ...e, id: makeId("fx") }) as WorkflowEffect);
  return { ...state, effects: [...state.effects, ...stamped] };
}

function addLang(langs: LangCode[], lang: LangCode): LangCode[] {
  return langs.includes(lang) ? langs : [...langs, lang];
}

/**
 * `resetLang` (new patient): clear the language lock, go back to auto mode and
 * English until the next patient's first non-English utterance. Otherwise the
 * same patient keeps their language state across a re-started consult.
 */
function freshConsult(prev: WorkflowState, now: number, resetLang = false): WorkflowState {
  const fresh = createInitialState();
  return {
    ...fresh,
    patient: resetLang ? { ...prev.patient, lang: fresh.patient.lang } : prev.patient,
    patientLangSource: resetLang ? "auto" : prev.patientLangSource,
    patientLangLocked: resetLang ? false : prev.patientLangLocked,
    engine: prev.engine,
    stage: "LISTENING",
    consultStartedAt: now,
  };
}

/**
 * Auto mode: the first non-English conversation line fixes the patient's
 * language. Later lines (e.g. English from the doctor) never change it.
 * Manual picks always win. Only called during conversation (not DICTATING).
 */
function lockPatientLang(state: WorkflowState, line: TranscriptLine): WorkflowState {
  if (state.patientLangSource === "manual" || state.patientLangLocked) return state;
  if (line.lang === "en-IN") return state;
  return { ...state, patient: { ...state.patient, lang: line.lang }, patientLangLocked: true };
}

/* ------------------------------------------------------------------ */
/* Stage 1 merge                                                       */
/* ------------------------------------------------------------------ */

function mergeSymptoms(
  existing: SymptomChip[],
  found: ConversationParse["symptoms"],
  ts: number,
): SymptomChip[] {
  const next = [...existing];
  for (const s of found) {
    const idx = next.findIndex((c) => c.key === s.key);
    if (idx === -1) {
      next.push({ ...s, id: makeId("sx"), firstSeenTs: ts });
    } else {
      const cur = next[idx];
      next[idx] = {
        ...cur,
        // a later positive mention overrides an earlier negation and vice versa
        negated: s.negated,
        durationDays: s.durationDays ?? cur.durationDays,
        term: s.negated ? cur.term : s.term,
        source: s.source || cur.source,
      };
    }
  }
  return next;
}

function applyConversation(
  state: WorkflowState,
  parse: ConversationParse,
  ts: number,
): WorkflowState {
  const symptoms = mergeSymptoms(state.symptoms, parse.symptoms, ts);
  const askedKeys = Array.from(new Set([...state.askedKeys, ...parse.askedKeys]));
  const evaluation = evaluateProtocols(symptoms, new Set(askedKeys));
  return {
    ...state,
    symptoms,
    askedKeys,
    nudges: evaluation.nudges,
    differentials: evaluation.differentials,
  };
}

/* ------------------------------------------------------------------ */
/* Stage 2/3 helpers                                                   */
/* ------------------------------------------------------------------ */

function appendDictation(state: WorkflowState, parse: DictationParse): WorkflowState {
  const base = state.rows.length;
  const newRows: PrescriptionRow[] = parse.rows.map((r, i) => ({
    ...r,
    id: makeId("rx"),
    line: base + i + 1,
    flags: [],
    confirmed: false,
  }));
  const labs: LabTest[] = [...state.labs];
  for (const l of parse.labs) {
    if (!labs.some((x) => x.name === l.name)) labs.push({ ...l, id: makeId("lab") });
  }
  return {
    ...state,
    diagnosis: parse.diagnosis ?? state.diagnosis,
    rows: validateRows([...state.rows, ...newRows], state.patient),
    labs,
  };
}

/**
 * After any prescription change: open flags → SAFETY_HOLD (ring frozen, prompt
 * spoken once per flag); otherwise restart the 5 s silence ring (if rows exist).
 */
function settle(state: WorkflowState, now: number): WorkflowState {
  if (state.stage === "COMMITTED" || state.stage === "IDLE" || state.stage === "LISTENING")
    return state;

  if (hasOpenFlags(state.rows)) {
    const flags = allFlags(state.rows);
    const fresh = flags.find((f) => !state.announcedFlagIds.includes(f.id));
    const frozenRemainingMs =
      state.stage === "SAFETY_HOLD"
        ? state.frozenRemainingMs
        : state.countdownDeadline !== null
          ? Math.max(0, state.countdownDeadline - now)
          : COUNTDOWN_MS;
    const next: WorkflowState = {
      ...state,
      stage: "SAFETY_HOLD",
      countdownDeadline: null,
      frozenRemainingMs,
      announcedFlagIds: fresh ? [...state.announcedFlagIds, fresh.id] : state.announcedFlagIds,
    };
    return fresh
      ? withEffects(next, { type: "chime" }, { type: "speak", text: fresh.prompt, lang: "en-IN" })
      : next;
  }

  if (state.rows.length === 0) {
    return { ...state, stage: "DICTATING", countdownDeadline: null, frozenRemainingMs: null };
  }
  return {
    ...state,
    stage: "COUNTDOWN",
    countdownDeadline: now + COUNTDOWN_MS,
    frozenRemainingMs: null,
  };
}

/** Like settle(), but a parchi already in REVIEW stays in REVIEW (no auto countdown after a delete). */
function settleKeepReview(state: WorkflowState, now: number): WorkflowState {
  const next = settle(state, now);
  if (state.stage === "REVIEW" && next.stage === "COUNTDOWN") {
    return { ...next, stage: "REVIEW", countdownDeadline: null, frozenRemainingMs: null };
  }
  return next;
}

/**
 * Silence / "Done parchi": ask the doctor to confirm before syncing. Open flags
 * keep the existing hold behaviour (via tryCommit). The prompt is emitted once
 * per entry into REVIEW.
 */
function enterReview(state: WorkflowState, now: number): WorkflowState {
  if (state.stage === "REVIEW") return state;
  if (hasOpenFlags(state.rows)) return tryCommit(state, now);
  if (state.rows.length === 0 && state.labs.length === 0) return state;
  return withEffects(
    { ...state, stage: "REVIEW", countdownDeadline: null, frozenRemainingMs: null },
    { type: "chime" },
    { type: "speak", text: REVIEW_PROMPT, lang: "en-IN" },
  );
}

function tryCommit(state: WorkflowState, now: number): WorkflowState {
  if (hasOpenFlags(state.rows)) {
    // Re-announce the first open flag; commit stays blocked.
    const first = allFlags(state.rows)[0];
    const held = settle(
      { ...state, stage: state.stage === "SAFETY_HOLD" ? state.stage : "DICTATING" },
      now,
    );
    return first ? withEffects(held, { type: "speak", text: first.prompt, lang: "en-IN" }) : held;
  }
  if (state.rows.length === 0 && state.labs.length === 0) return state;
  return withEffects(
    {
      ...state,
      stage: "COMMITTED",
      committedAt: now,
      countdownDeadline: null,
      frozenRemainingMs: null,
    },
    { type: "chime" },
    { type: "speak", text: COMMIT_PROMPT, lang: "en-IN" },
    { type: "print" },
  );
}

/* ------------------------------------------------------------------ */
/* Utterance handling                                                  */
/* ------------------------------------------------------------------ */

const RX_LEAD = /^(?:diagnosis|provisional diagnosis|dx|tab|tablet|tabs|cap|capsule|syrup|syp|inj|injection|advise|advice|investigations|rx|prescribe)\b/;

function looksLikeRxLine(text: string, lang: TranscriptLine["lang"]): boolean {
  const n = text.trim().toLowerCase().replace(/^[^a-z]+/, "");
  if (!RX_LEAD.test(n)) return false;
  const parse = parseDictation(text, lang);
  return parse.rows.length > 0 || parse.labs.length > 0 || parse.diagnosis !== null;
}

function onUtterance(
  prev: WorkflowState,
  line: TranscriptLine,
  source: WorkflowAction & { type: "UTTERANCE" },
): WorkflowState {
  const now = line.ts;
  let command = detectCommand(line.text, { stage: prev.stage, symptomCount: prev.symptoms.length });
  let state: WorkflowState = prev;

  // Implicit "write parchi": live speech recognition often drops the short
  // command, so a doctor line that starts like a prescription line
  // ("Diagnosis ...", "Tab ...", "Syrup ...", "Advise ...") during the
  // conversation enters dictation by itself.
  if (!command && (prev.stage === "LISTENING" || prev.stage === "IDLE") && looksLikeRxLine(line.text, line.lang)) {
    command = { type: "start_dictation" };
  }

  // Wake / reset
  if (command?.type === "new_patient") {
    state = freshConsult(prev, now, true);
    return {
      ...state,
      transcript: [{ ...line, speaker: "doctor" }],
      detectedLangs: [line.lang],
      lastCommand: "naya patient",
    };
  }
  if (state.stage === "IDLE") state = freshConsult(prev, now);
  if (state.stage === "COMMITTED") {
    // Speech after commit is logged but does not mutate a finalized parchi.
    return { ...state, transcript: [...state.transcript, line], interim: "" };
  }

  state = { ...state, interim: "", detectedLangs: addLang(state.detectedLangs, line.lang) };

  // Stage 1 → 2
  if (command?.type === "start_dictation") {
    // Already dictating (e.g. the command fired early from interim speech and
    // the final result repeats it): no second chime, no stage reset.
    const alreadyDictating =
      state.stage === "DICTATING" ||
      state.stage === "COUNTDOWN" ||
      state.stage === "REVIEW" ||
      state.stage === "SAFETY_HOLD";
    const entered = alreadyDictating
      ? { ...state, lastCommand: "write parchi" }
      : withEffects(
          { ...state, stage: "DICTATING", lastCommand: "write parchi", countdownDeadline: null },
          { type: "chime" },
        );
    const withLine = {
      ...entered,
      transcript: [...entered.transcript, { ...line, speaker: "doctor" as const }],
    };
    // Mid-sentence command ("...lifted something heavy, write parchi"): only
    // the words after it are dictation.
    const parse = parseDictation(command.mid && command.rest !== undefined ? command.rest : line.text, line.lang);
    if (parse.rows.length === 0 && parse.labs.length === 0 && !parse.diagnosis) return withLine;
    return settle(
      withEffects(appendDictation(withLine, parse), {
        type: "analyze",
        mode: "dictation",
        text: line.text,
        lang: line.lang,
      }),
      now,
    );
  }

  if (state.stage === "LISTENING") {
    const hint = source.source === "simulator" ? line.speaker : undefined;
    const parse = analyzeConversation(line.text, line.lang, hint === "system" ? undefined : hint);
    const stamped: TranscriptLine = {
      ...line,
      speaker: parse.speaker,
      gloss: parse.gloss ?? undefined,
    };
    const next = applyConversation(
      lockPatientLang({ ...state, transcript: [...state.transcript, stamped] }, line),
      parse,
      now,
    );
    return withEffects(next, {
      type: "analyze",
      mode: "conversation",
      text: line.text,
      lang: line.lang,
    });
  }

  // Stage 2/3: DICTATING | COUNTDOWN | REVIEW | SAFETY_HOLD — doctor speaking
  state = { ...state, transcript: [...state.transcript, { ...line, speaker: "doctor" }] };

  if (state.stage === "SAFETY_HOLD") {
    const resolution = resolveByVoice(line.text, allFlags(state.rows));
    if (resolution) {
      const rows = applyFlagOption(
        state.rows,
        resolution.flagId,
        resolution.optionIndex,
        state.patient,
      );
      return settle({ ...state, rows, lastCommand: `resolved: ${line.text}` }, now);
    }
  }

  switch (command?.type) {
    case "delete_line":
      return settleKeepReview(
        {
          ...state,
          rows: deleteLine(state.rows, command.line, state.patient),
          lastCommand: `line ${command.line} hatao`,
        },
        now,
      );
    case "done": {
      // "Done parchi" is the doctor's explicit sign-off: sync now (still
      // blocked by any open safety flag). Silence only asks for review.
      return tryCommit({ ...state, lastCommand: "done parchi" }, now);
    }
    case "confirm":
      return tryCommit({ ...state, lastCommand: "confirm" }, now);
    case "change":
      return settle({ ...state, lastCommand: "change" }, now);
    default:
      break;
  }

  const parse = parseDictation(line.text, line.lang);
  const changed = parse.rows.length > 0 || parse.labs.length > 0 || parse.diagnosis !== null;
  const next = changed ? appendDictation(state, parse) : state;
  // Chatter that adds nothing must not knock a parchi out of REVIEW.
  const settled = (changed ? settle : settleKeepReview)(
    { ...next, lastCommand: command?.type === "add" ? "add" : next.lastCommand },
    now,
  );
  return changed
    ? withEffects(settled, { type: "analyze", mode: "dictation", text: line.text, lang: line.lang })
    : settled;
}

/* ------------------------------------------------------------------ */
/* LLM merge (enhancement only; never bypasses validateRows)           */
/* ------------------------------------------------------------------ */

function applyLlm(
  state: WorkflowState,
  analysis: LlmAnalysis,
  mode: "conversation" | "dictation",
  now: number,
): WorkflowState {
  if (state.stage === "COMMITTED" || state.stage === "IDLE") return state;
  let next: WorkflowState = { ...state, engine: "gemini" };

  if (mode === "conversation") {
    const known = new Set(next.symptoms.map((s) => s.key));
    const extra = analysis.symptoms
      .filter((s) => !known.has(s.key))
      .map((s) => ({ ...s, durationDays: s.durationDays ?? undefined }));
    return applyConversation(
      next,
      {
        speaker: analysis.speaker,
        gloss: analysis.gloss,
        symptoms: extra,
        askedKeys: analysis.askedKeys,
      },
      now,
    );
  }

  // Dictation: only add rows for molecules the local parser missed.
  const presentMolecules = new Set(
    next.rows.map((r) => matchDrug(r.brand).drug?.molecule).filter((m): m is string => Boolean(m)),
  );
  const parse: DictationParse = {
    diagnosis: next.diagnosis ? null : analysis.diagnosis,
    rows: [],
    labs: [],
  };
  for (const r of analysis.rxRows) {
    const m = matchDrug(r.drugName);
    if (m.drug && presentMolecules.has(m.drug.molecule)) continue;
    parse.rows.push({
      drugId: m.drug?.id ?? null,
      rawText: r.rawText,
      form: m.drug?.form ?? "Tab",
      brand: m.drug?.brand ?? r.drugName,
      generic: m.drug?.generic ?? null,
      strengthMg: r.strengthMg ?? m.drug?.strengthMg ?? null,
      frequency: r.frequency,
      durationDays: r.durationDays,
      meal: r.meal,
      brandPriceInr: m.drug?.brandPriceInr ?? null,
      genericPriceInr: m.drug?.genericPriceInr ?? null,
      // LLM-sourced rows never get full confidence: forces scrutiny by validator.
      confidence: Math.min(m.confidence, 0.85),
      source: "gemini",
    });
    if (m.drug) presentMolecules.add(m.drug.molecule);
  }
  for (const name of analysis.labs) {
    if (!next.labs.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      parse.labs.push({ name, rawText: name });
    }
  }
  if (parse.rows.length === 0 && parse.labs.length === 0 && !parse.diagnosis) return next;
  next = appendDictation(next, parse);
  return parse.rows.length > 0 ? settle(next, now) : next;
}

/* ------------------------------------------------------------------ */

export function workflowReducer(state: WorkflowState, action: WorkflowAction): WorkflowState {
  switch (action.type) {
    case "START_CONSULT":
      return state.stage === "IDLE" || state.stage === "COMMITTED"
        ? freshConsult(state, action.now)
        : state;

    case "NEW_PATIENT":
      return { ...freshConsult(state, action.now, true), lastCommand: "new patient" };

    case "INTERIM": {
      // Voice activity during the countdown resets the ring ("Add"/"Change" semantics).
      if (state.stage === "COUNTDOWN" && action.text.trim()) {
        return { ...state, interim: action.text, countdownDeadline: action.now + COUNTDOWN_MS };
      }
      return { ...state, interim: action.text };
    }

    case "UTTERANCE":
      return onUtterance(state, action.line, action);

    case "FILTERED":
      return { ...state, filteredLog: [...state.filteredLog, action.line].slice(-30), interim: "" };

    case "RESOLVE_FLAG": {
      const rows = applyFlagOption(state.rows, action.flagId, action.optionIndex, state.patient);
      return settle({ ...state, rows }, action.now);
    }

    case "DELETE_LINE":
      return settleKeepReview(
        { ...state, rows: deleteLine(state.rows, action.line, state.patient) },
        action.now,
      );

    case "CONFIRM":
      return tryCommit(state, action.now);

    case "TICK":
      if (
        state.stage === "COUNTDOWN" &&
        state.countdownDeadline !== null &&
        action.now >= state.countdownDeadline
      ) {
        return enterReview(state, action.now);
      }
      return state;

    case "APPLY_LLM":
      return applyLlm(state, action.analysis, action.mode, action.now);

    case "REOPEN":
      if (state.stage !== "COMMITTED") return state;
      return {
        ...state,
        stage: "DICTATING",
        committedAt: null,
        countdownDeadline: null,
        lastCommand: "reopen",
      };

    case "SET_PATIENT": {
      const patient = { ...state.patient, ...action.patch };
      // A finalized parchi is immutable; otherwise re-check doses for the new patient context.
      if (state.stage === "COMMITTED") return { ...state, patient };
      const next = { ...state, patient, rows: validateRows(state.rows, patient) };
      return state.rows.length > 0 ? settleKeepReview(next, action.now ?? 0) : next;
    }

    case "SET_LANG_MODE": {
      if (action.mode === "manual") {
        return {
          ...state,
          patient: { ...state.patient, lang: action.lang },
          patientLangSource: "manual",
          patientLangLocked: true,
        };
      }
      // Back to auto: re-derive from what has already been said (first non-English line).
      const first = state.transcript.find((l) => l.lang !== "en-IN" && !l.filtered);
      return {
        ...state,
        patient: { ...state.patient, lang: first?.lang ?? "en-IN" },
        patientLangSource: "auto",
        patientLangLocked: Boolean(first),
      };
    }

    case "SET_ENGINE":
      return { ...state, engine: action.engine };

    case "ACK_EFFECTS": {
      const ids = new Set(action.ids);
      return { ...state, effects: state.effects.filter((e) => !ids.has(e.id)) };
    }

    default:
      return state;
  }
}
