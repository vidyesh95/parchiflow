# Product

## Register

product

## Users

OPD doctors in Indian clinics and hospital outpatient departments, seeing 60 to 100 patients a day with under three minutes each. They work in bright, noisy rooms, talking face to face with the patient while ParchiFlow listens. The device varies: a laptop or desktop on the consult desk, a tablet propped beside it, or a phone in hand. They glance at the screen from arm's length between sentences; they do not sit and read it. Secondary users: the compounder or receptionist who takes vitals and hands over the printed parchi.

## Product Purpose

ParchiFlow is a voice-first clinical copilot. It listens to the consult (Hinglish, Hindi, Marathi, English), structures symptoms, nudges missing questions, turns dictated medicines into a validated prescription with Jan Aushadhi generics, holds anything unsafe (look-alike drugs, overdoses, paediatric dosing) until the doctor confirms, then prints, sends WhatsApp and builds the ABDM record. Success: the doctor never types (Keystrokes: 0), never misses a safety hold, and finishes the parchi before the patient stands up.

## Brand Personality

Calm, precise, trustworthy. A clinical instrument, not a chatbot: like a good patient monitor, it stays quiet when all is well and is unmistakable when something needs attention. Voice is short, factual, respectful of the doctor's judgement; it suggests, the doctor decides.

## Anti-references

- Cluttered EMR / HIS screens: many tabs, dense forms, tiny grey text, modal-on-modal workflows.
- Generic white + teal healthcare SaaS templates.
- "AI magic" aesthetics: gradients, glow, sparkles, chat-bubble UIs.

## Design Principles

1. Glanceable at arm's length: the current state (listening, dictating, countdown, safety hold, done) is readable in one look from across the desk.
2. Safety is the loudest thing on screen: holds interrupt visually and audibly; everything else stays quiet.
3. Voice first, touch second, keyboard never required: every primary action has a large touch target and a spoken equivalent.
4. One screen, one consult: no navigation, no hidden steps; progressive disclosure for detail (FHIR, transcript noise log).
5. The doctor decides: suggestions are visibly suggestions; nothing commits without either silence-confirmed safety or explicit confirmation.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast in a bright room (prefer stronger than minimum for primary text and states).
- Safety states never rely on colour alone: icon + text + sound.
- Touch targets at least 44x44 px on tablet and phone; full keyboard operability with visible focus.
- Respect prefers-reduced-motion; no motion required to understand state.
- Devanagari text rendered at a legible size with an appropriate font; readable for older doctors.
- Works from 360 px phones to wide desktops without horizontal scroll.
