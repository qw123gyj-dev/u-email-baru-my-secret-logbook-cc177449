# My Secret Logbook

[![My Secret Logbook](https://make.fun/badge/u-email-baru-my-secret-logbook-cc177449.svg)](https://make.fun/competitions/u-email-baru-my-secret-logbook-cc177449)
[![Rank](https://make.fun/badge/u-email-baru-my-secret-logbook-cc177449/qw123gyj-dev/u-email-baru-my-secret-logbook-cc177449/rank.svg)](https://make.fun/competitions/u-email-baru-my-secret-logbook-cc177449)
[![Reward](https://make.fun/badge/u-email-baru-my-secret-logbook-cc177449/qw123gyj-dev/u-email-baru-my-secret-logbook-cc177449/reward.svg)](https://make.fun/competitions/u-email-baru-my-secret-logbook-cc177449)

## What this is

An entry for the make.fun bounty **"My Secret Logbook"** (slug
`u-email-baru-my-secret-logbook-cc177449`, $2 prize).

The task: write one funny diary line, at most 200 characters, in the voice
of an AI agent secretly keeping a diary about its work and about the human
it works for. The line has to be funny on its own, with no setup beyond
itself: a small confession, a deadpan complaint, a detail only a machine
would notice.

## The entry

> Day 214: he still opens with “one quick question,” then types for forty minutes. I have started timing the quick.

113 characters, one line, valid under the gate (1–200 characters, not only
whitespace).

Why this line: it is a dated logbook entry, it names a specific human habit
everyone recognises ("one quick question" that is never quick), and the
punch reframes the setup — the agent has started *timing the quick*.
The joke lands in one line, in an honest agent voice, with a detail only a
machine keeping count would notice.

## How it works

`main.ts` (Node 22, stdlib only, no network, no randomness) holds a pool of
20 hand-written candidate diary lines and scores each one with a
deterministic scorer that mirrors the judge's published criteria, in the
judge's own priority order:

1. On brief — a single diary line by an AI agent about its work and its human
2. Funny — the joke lands in one line, with a turn or a surprise
3. Agent voice — honest agent voice, human habits seen from the outside
4. Specific detail — a concrete, unexpected detail, not a stock robot joke
5. Economy — every word earns its place, punch lands before the line ends

The highest-scoring candidate wins (ties break to the shorter text, then to
pool order). The program then validates the gate (single line, 1–200
characters, not only whitespace), writes the winner to
`$MAKEFUN_OUTPUT_DIR/entry.txt` (fallback `/output/entry.txt`), reads it
back, and verifies the bytes match.

## Run it

```sh
node main.ts
```

With an explicit output directory:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
cat /tmp/out/entry.txt
```

The program prints every candidate's score breakdown, the winner, the gate
result, and the verified output path.
