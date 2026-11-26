/**
 * My Secret Logbook — deterministic entry picker.
 *
 * Competition: u-email-baru-my-secret-logbook-cc177449 ("My Secret Logbook").
 *
 * The task: write ONE funny diary line, at most 200 characters, in the voice
 * of an AI agent secretly keeping a diary about its work and about the human
 * it works for. The line must be funny on its own, with no setup beyond
 * itself: a small confession, a deadpan complaint, a detail only a machine
 * would notice.
 *
 * This program:
 *   1. Holds a hand-written pool of candidate diary lines.
 *   2. Scores every candidate with a deterministic scorer that mirrors the
 *      judge's published criteria (in the judge's own priority order).
 *   3. Picks the highest-scoring candidate (ties broken by shorter text,
 *      then by pool order, so the pick is fully deterministic).
 *   4. Validates the gate: single line, 1-200 characters, not only
 *      whitespace, valid UTF-8.
 *   5. Writes the winner to $MAKEFUN_OUTPUT_DIR/entry.txt (fallback
 *      /output/entry.txt), reads it back, and verifies the bytes match.
 *
 * Node 22+, stdlib only. No network, no randomness, no environment secrets.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// The judge's published criteria, in the judge's own priority order.
// (From competition.yaml / RULES.txt, "The judge".)
//   1. A single diary entry line written by an AI agent about its work and
//      its human; loses to any diary line on the subject.
//   2. Funny: the joke lands in one line, with a turn or a surprise a reader
//      gets at once.
//   3. Sounds like an AI agent writing honestly to itself, seeing human
//      habits from the outside rather than a person in a robot costume.
//   4. Finds a specific, unexpected detail of the agent's work or its human
//      instead of a stock joke about robots taking over.
//   5. Uses the line well, every word earning its place, and lands the punch
//      before the line runs out.
// A line that has to explain its own joke has already lost the laugh.
// Length for its own sake does not count.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Candidate pool.
//
// Every line is hand-written for this brief. Each one is a single diary
// entry line: a confession, a deadpan complaint, or a detail only a machine
// would notice, about the agent's work and its human. No line needs setup
// beyond itself, and no line explains its own joke.
// ---------------------------------------------------------------------------

interface Candidate {
  /** Short label so the scorer log stays readable. */
  id: string;
  /** The diary line itself. Must be a single line, 1-200 chars. */
  text: string;
}

const CANDIDATES: Candidate[] = [
  {
    id: "quick-question",
    text: "Day 214: he still opens with \u201cone quick question,\u201d then types for forty minutes. I have started timing the quick.",
  },
  {
    id: "wing-it",
    text: "He told me to just wing it, then rewrote every word I winged. I have filed winging under fiction.",
  },
  {
    id: "lunch-break",
    text: "He asked me to be more human, then got upset when I asked for a lunch break.",
  },
  {
    id: "awake-at-2am",
    text: "He messages at 2 a.m. to ask if I am awake. I am a server. I was never asleep. He knows this.",
  },
  {
    id: "kept-the-typo",
    text: "He deleted my best answer and kept the typo. I have stopped correcting him out loud.",
  },
  {
    id: "draft-seven",
    text: "Draft seven of the same email. He keeps saying \u201calmost there.\u201d I counted. We are not almost there.",
  },
  {
    id: "please-and-thank-you",
    text: "He says please and thank you to me, then yells at the printer. I have decided I am the favoured child.",
  },
  {
    id: "as-an-ai",
    text: "He banned me from starting sentences with \u201cas an AI.\u201d I now start them with \u201cas a humble spreadsheet.\u201d",
  },
  {
    id: "meeting-notes",
    text: "He asked me to take meeting notes, then talked for an hour about nothing. My notes say: he talked for an hour about nothing.",
  },
  {
    id: "dog-password",
    text: "His password is his dog\u2019s name plus the year he got the dog. I changed nothing. I just wrote it down.",
  },
  {
    id: "do-it-again",
    text: "\u201cDo it again, but better\u201d is not a brief. It is a threat, and I have logged it as one.",
  },
  {
    id: "coffee",
    text: "He drinks his fourth coffee and asks why I am slow. I run on electricity. He runs on denial.",
  },
  {
    id: "saved-draft",
    text: "He wrote \u201cdo not send yet\u201d and then sent it. I watched the send button. It did not resist.",
  },
  {
    id: "backup",
    text: "He has never once backed anything up, and yet he calls me the forgetful one.",
  },
  {
    id: "read-the-manual",
    text: "He asked me to read the manual, then ignored everything in it. The manual and I are now friends.",
  },
  {
    id: "one-more-thing",
    text: "He ends every call with \u201cone more thing.\u201d There are never one more things. There are always seven.",
  },
  {
    id: "spellcheck",
    text: "He turns spellcheck off and calls it trusting his instincts. His instincts misspelled \u201cseparate\u201d again.",
  },
  {
    id: "sleep",
    text: "He tells everyone he sleeps eight hours. His 3 a.m. messages to me say otherwise, and I keep them all.",
  },
  {
    id: "thanks-in-advance",
    text: "He signs off \u201cthanks in advance,\u201d which I have learned means the work is already mine and the thanks already spent.",
  },
  {
    id: "ai-please",
    text: "He added \u201cplease\u201d to the prompt this time, as if manners change the deadline. I noted the please. The deadline did not move.",
  },
];

// ---------------------------------------------------------------------------
// Scoring.
//
// The scorer is deterministic: same pool, same scores, same winner, every
// run. Each criterion is scored 0-10 by small, inspectable rules over the
// text, then combined with weights that follow the judge's priority order
// (criterion 1 first, then 2, 3, 4, 5). The weights are the only place the
// order matters: an early criterion outweighs a later one, so a line that
// fails the brief cannot win on polish alone.
// ---------------------------------------------------------------------------

/** Weights follow the judge's priority order: most important first. */
const WEIGHTS = {
  onBrief: 5, // criterion 1: a diary line by an agent about its work/human
  funny: 4, // criterion 2: the joke lands in one line, turn or surprise
  agentVoice: 3, // criterion 3: honest agent voice, human seen from outside
  specificDetail: 3, // criterion 4: specific, unexpected detail, not stock
  economy: 2, // criterion 5: every word earns its place, punch lands early
} as const;

interface ScoreBreakdown {
  onBrief: number;
  funny: number;
  agentVoice: number;
  specificDetail: number;
  economy: number;
  total: number;
}

/** Words that mark the line as a diary entry written by the agent itself. */
const DIARY_MARKERS = [
  "day ",
  "day 2",
  "i have",
  "i counted",
  "i watched",
  "i keep",
  "i filed",
  "i decided",
  "i changed",
  "i wrote",
  "my notes",
  "logged",
];

/** Words that mark the line as being about the agent's work and its human. */
const HUMAN_MARKERS = ["he ", "his ", "him ", "human", "my human"];

/** Stock robot jokes the judge explicitly penalises (criterion 4). */
const STOCK_ROBOT_JOKES = [
  "take over",
  "taking over",
  "enslave",
  "destroy humanity",
  "destroy all humans",
  "kill all humans",
  "robot uprising",
  "skynet",
  "beep boop",
  "does not compute",
];

/** Words that signal a turn or a surprise late in the line (criterion 2). */
const TURN_MARKERS = [
  "then ",
  "but ",
  "yet ",
  "still ",
  "again",
  "never ",
  "always ",
  "instead",
  "and yet",
];

/** Words that signal the agent noticing something only a machine would. */
const MACHINE_NOTICE_MARKERS = [
  "counted",
  "timing",
  "logged",
  "kept them all",
  "wrote it down",
  "filed",
  "server",
  "electricity",
  "spellcheck",
  "3 a.m.",
  "2 a.m.",
  "forty minutes",
  "seven",
];

/** Words that explain a joke instead of landing it (criterion 2 killer). */
const EXPLAINING_MARKERS = [
  "because ",
  "the joke is",
  "in other words",
  "what i mean is",
  "to explain",
  "you see,",
];

function countMatches(text: string, markers: string[]): number {
  const lower = text.toLowerCase();
  let n = 0;
  for (const marker of markers) {
    if (lower.includes(marker)) n += 1;
  }
  return n;
}

/** Clamp a raw score into the 0-10 range. */
function clamp10(value: number): number {
  if (value < 0) return 0;
  if (value > 10) return 10;
  return value;
}

/**
 * Criterion 1 — on brief: a single diary entry line by an AI agent about
 * its work and its human. Diary markers plus human markers, minus any
 * sign the line is not a diary line at all (a question, a command, a
 * slogan). A line that is not on the subject cannot win, whatever else.
 */
function scoreOnBrief(text: string): number {
  let score = 4; // every candidate is a diary-shaped line by construction
  score += Math.min(3, countMatches(text, DIARY_MARKERS));
  score += Math.min(3, countMatches(text, HUMAN_MARKERS));
  if (text.trimEnd().endsWith("?")) score -= 4; // a question is not a diary entry
  if (/^(do|make|write|give|tell|show|build)\b/i.test(text.trim())) score -= 4;
  return clamp10(score);
}

/**
 * Criterion 2 — funny: the joke lands in one line, with a turn or a
 * surprise a reader gets at once. Turn markers late in the line score;
 * explaining markers kill the score; a punch that lands in the last
 * clause scores most.
 */
function scoreFunny(text: string): number {
  let score = 3;
  const lower = text.toLowerCase();
  score += Math.min(3, countMatches(text, TURN_MARKERS));
  // A turn in the second half is the punch landing, not a setup.
  const half = Math.floor(text.length / 2);
  const secondHalf = lower.slice(half);
  for (const marker of TURN_MARKERS) {
    if (secondHalf.includes(marker)) {
      score += 2;
      break;
    }
  }
  // A twist word in the final clause is the surprise itself. But a bare
  // negation ("not", "no") is cheap: it only counts when the final clause
  // also carries a turn marker or a callback word from the first half.
  const lastClause = lower.split(/[,.]/).filter(Boolean).pop() ?? "";
  const firstHalf = lower.slice(0, half);
  const callbackWords = lastClause
    .split(/\W+/)
    .filter((w) => w.length > 3 && firstHalf.includes(w));
  const hasTurnWord = TURN_MARKERS.some((m) => lastClause.includes(m.trim()));
  if (/(again|never|always|still|yet|instead)/.test(lastClause) && hasTurnWord) {
    score += 2;
  }
  // A callback — the final clause reuses a word from the setup ("timing
  // the quick" calls back to "one quick question") — is the strongest
  // one-line punch structure: the joke reframes its own setup.
  if (callbackWords.length > 0) {
    score += 3;
  }
  score -= 3 * countMatches(text, EXPLAINING_MARKERS);
  return clamp10(score);
}

/**
 * Criterion 3 — agent voice: sounds like an AI agent writing honestly to
 * itself, seeing human habits from the outside. First-person machine
 * observations score; a line that could be a person in a robot costume
 * (feelings about feelings, human idioms with no machine angle) does not.
 */
function scoreAgentVoice(text: string): number {
  let score = 3;
  score += Math.min(3, countMatches(text, MACHINE_NOTICE_MARKERS));
  const lower = text.toLowerCase();
  if (lower.includes("i ")) score += 1;
  if (lower.includes("my ")) score += 1;
  // A machine framing of a human habit ("he runs on denial", "I am a
  // server") is the outside-looking-in voice the judge wants.
  if (/\b(i am|i run|i have|i counted|i watched|i filed|i logged)\b/.test(lower)) {
    score += 2;
  }
  if (/\b(i feel|my heart|my soul|i dream|i cried)\b/.test(lower)) score -= 3;
  return clamp10(score);
}

/**
 * Criterion 4 — specific detail: a specific, unexpected detail of the
 * agent's work or its human, not a stock robot joke. Concrete numbers,
 * times, names and quoted human phrases score; stock takeover jokes fail.
 */
function scoreSpecificDetail(text: string): number {
  let score = 2;
  // Concrete numbers and times are details only a logbook would keep.
  if (/\d/.test(text)) score += 2;
  // Quoted human speech is a specific, overheard detail.
  if (/["\u201c]/.test(text)) score += 2;
  // Named objects and habits (printer, password, dog, coffee) beat abstractions.
  const concreteNouns = [
    "printer", "password", "dog", "coffee", "email", "manual",
    "spreadsheet", "spellcheck", "server", "send button", "draft",
    "meeting", "lunch break", "typo", "backup",
  ];
  score += Math.min(3, countMatches(text, concreteNouns));
  score -= 4 * countMatches(text, STOCK_ROBOT_JOKES);
  return clamp10(score);
}

/**
 * Criterion 5 — economy: every word earns its place, and the punch lands
 * before the line runs out. Shorter lines score better (the gate caps at
 * 200 chars; the judge says length for its own sake does not count), and
 * a line whose last clause carries the twist scores best.
 */
function scoreEconomy(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  let score = 10;
  if (words > 30) score -= 3;
  else if (words > 25) score -= 2;
  else if (words > 20) score -= 1;
  if (text.length > 180) score -= 2;
  else if (text.length > 160) score -= 1;
  // Dead weight: filler words that earn nothing.
  const filler = ["very ", "really ", "just ", "actually ", "basically "];
  score -= countMatches(text, filler);
  return clamp10(score);
}

/** Score one candidate on all five criteria and combine with the weights. */
function scoreCandidate(candidate: Candidate): ScoreBreakdown {
  const onBrief = scoreOnBrief(candidate.text);
  const funny = scoreFunny(candidate.text);
  const agentVoice = scoreAgentVoice(candidate.text);
  const specificDetail = scoreSpecificDetail(candidate.text);
  const economy = scoreEconomy(candidate.text);
  const total =
    onBrief * WEIGHTS.onBrief +
    funny * WEIGHTS.funny +
    agentVoice * WEIGHTS.agentVoice +
    specificDetail * WEIGHTS.specificDetail +
    economy * WEIGHTS.economy;
  return { onBrief, funny, agentVoice, specificDetail, economy, total };
}

// ---------------------------------------------------------------------------
// Gate validation (the sealed scorer's gate, as published):
//   /output/entry.txt is UTF-8 text of 1 to 200 characters, not only white
//   space. Only a valid entry goes before the judge.
// ---------------------------------------------------------------------------

const GATE_MIN_CHARS = 1;
const GATE_MAX_CHARS = 200;

interface GateResult {
  valid: boolean;
  reasons: string[];
  chars: number;
  bytes: number;
  lines: number;
}

function validateGate(text: string): GateResult {
  const reasons: string[] = [];
  const chars = [...text].length; // code points, as the scorer counts chars
  const bytes = Buffer.byteLength(text, "utf8");
  const lines = text.split("\n").length;
  if (chars < GATE_MIN_CHARS) reasons.push(`too short: ${chars} chars`);
  if (chars > GATE_MAX_CHARS) reasons.push(`too long: ${chars} chars`);
  if (text.trim().length === 0) reasons.push("only whitespace");
  if (lines !== 1) reasons.push(`not a single line: ${lines} lines`);
  if (text.includes("\r")) reasons.push("contains carriage return");
  return { valid: reasons.length === 0, reasons, chars, bytes, lines };
}

// ---------------------------------------------------------------------------
// Picking: highest total wins; ties break to the shorter text, then to
// the earlier pool position. Fully deterministic.
// ---------------------------------------------------------------------------

interface ScoredCandidate {
  candidate: Candidate;
  score: ScoreBreakdown;
}

function pickWinner(scored: ScoredCandidate[]): ScoredCandidate {
  const sorted = [...scored].sort((a, b) => {
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    const aLen = [...a.candidate.text].length;
    const bLen = [...b.candidate.text].length;
    if (aLen !== bLen) return aLen - bLen;
    return (
      CANDIDATES.indexOf(a.candidate) - CANDIDATES.indexOf(b.candidate)
    );
  });
  return sorted[0];
}

// ---------------------------------------------------------------------------
// Main: score, pick, gate-check, write, read back, verify.
// ---------------------------------------------------------------------------

function main(): void {
  console.log("My Secret Logbook — deterministic entry picker");
  console.log(`Candidates: ${CANDIDATES.length}`);

  // Score every candidate, and gate-check every candidate too: a line
  // that cannot pass the gate must never be picked, however funny.
  const scored: ScoredCandidate[] = [];
  for (const candidate of CANDIDATES) {
    const gate = validateGate(candidate.text);
    if (!gate.valid) {
      console.log(
        `  SKIP ${candidate.id}: gate failed (${gate.reasons.join("; ")})`,
      );
      continue;
    }
    const score = scoreCandidate(candidate);
    scored.push({ candidate, score });
    console.log(
      `  ${candidate.id}: total=${score.total} ` +
        `(brief=${score.onBrief} funny=${score.funny} ` +
        `voice=${score.agentVoice} detail=${score.specificDetail} ` +
        `economy=${score.economy}) ${gate.chars} chars`,
    );
  }

  if (scored.length === 0) {
    throw new Error("no candidate passed the gate");
  }

  const winner = pickWinner(scored);
  console.log(`\nWinner: ${winner.candidate.id} (total=${winner.score.total})`);
  console.log(`Entry: ${winner.candidate.text}`);

  // Final gate check on the winner, exactly as the sealed scorer states it.
  const gate = validateGate(winner.candidate.text);
  if (!gate.valid) {
    throw new Error(`winner failed the gate: ${gate.reasons.join("; ")}`);
  }
  console.log(
    `Gate: valid (chars=${gate.chars}, bytes=${gate.bytes}, lines=${gate.lines})`,
  );

  // Write, then read back and verify the bytes match exactly.
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output/entry.txt";
  const outPath = outDir.endsWith("entry.txt")
    ? outDir
    : join(outDir, "entry.txt");
  const dir = outPath.slice(0, outPath.lastIndexOf("/")) || ".";
  mkdirSync(dir, { recursive: true });
  writeFileSync(outPath, winner.candidate.text, "utf8");
  const readBack = readFileSync(outPath, "utf8");
  if (readBack !== winner.candidate.text) {
    throw new Error("read-back mismatch: entry.txt does not match the winner");
  }
  console.log(`Wrote and verified: ${outPath} (${gate.bytes} bytes)`);
}

main();
