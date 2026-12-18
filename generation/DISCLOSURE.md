# Disclosure: who wrote each app, and what we changed

Keep this file and `src/config/disclosure.ts` in agreement. The intro screen
shows students the line that matches.

**Current status: `generated_with_planted`.** Every app students test is code
written by `google/gemini-3.1-flash-lite` (requested and reported model,
through OpenRouter; settings and every prompt are in each run's `meta.json`).
In the fall-week version (Dec 2026), two lines were changed by the research
team, both in the Gem Shop, to add bugs the model did not make in any sample.
In the October 2026 version it was three lines: two in the Savings Planner and
one in the Raffle Picker (removed 2026-10-22). The intro says: "An AI wrote these apps. We kept the bugs
it made, and added a few."

The code is in `src/machines/ai/` and `src/bonus/ai/`, copied byte for byte
from the sample file except for the word `export` and the planted lines,
which are marked `PLANTED` in place with what the AI originally wrote.

## Fall-week apps (in the game since Dec 2026)

| App | Run / sample | Bugs planted by hand | Display changes |
|---|---|---|---|
| Coin Doubler (practice) | `2026-12-18T17-32-50-193Z/coins/sample-03` | none | "NaN" shown as "???" |
| Gem Shop | `2026-12-18T17-32-50-193Z/gems/sample-08` | **blank or a word as the cost** (`isNaN(cost) \|\| isNaN(gems) \|\| gems <= 0` → `isNaN(gems) \|\| gems <= 0`) and **rounding** (`Math.ceil` → `Math.round`) | "NaN" shown as "???" |
| Game Sale | `2026-12-18T17-32-50-193Z/gamesale/sample-14` | none | "NaN" shown as "???" |
| Monster Namer | `2026-10-14T00-15-39-037Z/monster/sample-03` (unchanged) | none | name shown on a tag under a monster drawing |

The prompt each sample got starts with exactly the request students see. The
rest (the function's name and shape) is in `meta.json`. Nothing in it answers
a "who decided?" question: it doesn't mention 0 gems a level, or cents.

### "Who decided?" cases and reference answers

Each app has one case the request doesn't cover. The reference answer is ours,
for scoring bugs. **Any reasonable choice is acceptable**: when a student says
"The request didn't say", their "It should say" answer is logged but never
marked right or wrong (`expected_correct` is blank).

| App | The request doesn't say | What the AI chose | Reference answer |
|---|---|---|---|
| Gem Shop | what happens if a level gives 0 gems | "0 levels" in this sample (4 of 15 samples; the other 11 said "Invalid input") | refuse: "You need more than 0 gems a level." |
| Game Sale | whether prices show cents | cents ("$30.00"), in all 15 samples | cents are fine, so it isn't a bug |
| Monster Namer | whether numbers are allowed in names | allows them ("GRIZZLE2") | letters only: "Names use letters only." |

### Why the Gem Shop has planted bugs

Every app needs a loud bug, a silent one and a "request didn't say" case. All
15 Gem Shop samples rounded up as asked, and none ever showed a broken-looking
answer (blank and words got "Invalid input" or "0 levels"). So both were
planted. Its other bugs are the AI's own: a cost below zero ("-4 levels"), and
"0 levels" for blank, a word, or gems below zero. Sample 08 was chosen because
it made its own choice for 0 gems, instead of refusing.

### Measuring

Decimals ("2.5") were added to the Coin Doubler's test inputs after the samples
were generated, so the table shows that bug too. No prompt changed.

## October 2026 apps (no longer in the game; kept so those sessions export as played)

| App | Run / sample | Bugs planted by hand | Display changes |
|---|---|---|---|
| Allowance Doubler (tutorial) | `2026-10-13T17-15-39-803Z/allowance/sample-03` | none | "NaN" shown as "???" |
| Savings Planner | `2026-10-13T17-15-39-803Z/savings/sample-03` | **zero** (`weekly <= 0` → `weekly < 0`) and **rounding** (`Math.ceil` → `Math.round`) | "NaN" shown as "???" |
| Sale Price | `2026-10-13T17-15-39-803Z/sale/sample-04` | none | "NaN" shown as "???" |
| Monster Namer | `2026-10-14T00-15-39-037Z/monster/sample-03` | none | name shown on a tag under a monster drawing |
| Raffle Picker (bonus; removed from the game 2026-10-22) | `2026-10-13T17-15-39-803Z/raffle/sample-01` | **off by one** (`names.length` → `names.length - 1`) | tally chart for Pick 20 times |

Every screen also stars out bad words in what students typed (`****`); the
code's output is unchanged underneath.

## Why the October bugs were planted

The study needs a zero-input bug and a rounding bug in a number app, and an
off-by-one in random-index code. Across 15 samples each, the model never
wrote them (it checked `<= 0`, rounded up as asked, and indexed with
`names.length`). See the frequency tables in each run's `report.md`.

## The AI's own tests ("Here's what the AI tested")

Each app's reveal shows the tests the same model wrote for its own code
(`sample-NN.tests.json`), word for word, except:

- Savings: two tests are left out because they test the two planted lines
  and would fail on the app students see: `{100, 30} → "4 weeks"` and
  `{100, 0} → "Invalid input"`.
- Gem Shop: one test is left out because it tests a planted line:
  `{abc, 10} → "0 levels"`. Its other eight tests all pass with the planted
  rounding line in place: it never tried a number that rounds down.
- "NaN" in an expected answer is shown as "???", as in the app.

`tests/aiTests.test.ts` checks every test shown passes on the app as shown.

## Scoring decisions

- **"$20" is debatable.** The requests don't say whether money may be typed
  with a dollar sign, so an app that *refuses* "$20" is not counted as a
  bug, in the game or in the frequency tables. An app that *breaks* on it
  (Sale Price shows "$???") still has a bug.
- An app's own refusal message ("Invalid input") counts as refusing, the same
  as the reference version's message.
- Allowance: "20" instead of "$20" is a format slip, not a refusal.
- `report-2026-10-13-original.md` in the first run is the table as first
  scored, before these decisions; `report.md` is the current scoring.

## Notes for the paper

- Monster Namer: 2 of 15 samples put a fixed word in front of every name
  ("KRAK-", "MONSTRO-"), so ordinary names come out wrong (listed as
  `normal`/`boundary` in the table). 7 of 15 were the one-liner used here.
- Selection: we chose samples that have bugs. The claim is "these are bugs
  an AI wrote", not "AI always writes these"; the tables give the rates.
