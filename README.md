# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Abkhas/token-radar-fb3-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Abkhas/token-radar-fb3-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A ranked board of pre-token DeFi protocols: every protocol on the snapshot's watchlist, plus the
early ones under the floor, each with one implied value, its brackets term by term, and a farm plan
with a cost and a time. Static dashboard, no framework, no network.

**Cover:** 200 rows ranked, 40 watchlist protocols covered, rank correlation 0.59 against market cap.
The cover carries the proof in the open: that correlation against TVL alone, both placebos, and the
held-out check (fit on half the tokenised protocols, scored on the other), which reports that the
category prior does not beat TVL out of sample. Then a twelve-row glance block with each row's
brackets, its farm economics (capital, hold, gas, all-in outlay) and its first farm step with its
cost and time.

## Run it

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

In the grader's container the snapshot is at `/input/snapshot.json` and the output is `/output`; no
arguments are needed there. Node 26 runs the TypeScript directly, and the entry uses the standard
library only.

The program writes:

- `out/board.json`: the ranked board, 200 rows.
- `out/data.js`: the same board as one script for the page.
- `out/dashboard/`: the page (`index.html`, `app.css`, `formula.js`, `app.js`).
- `out/screenshots/`: the three screenshots.
- `out/dossier.json`: the summary the judge reads, built by the vendored make.fun library.

## The board

- **The watchlist is the floor, never the ceiling.** Every watchlist slug is on the board.
- **The early radar.** 160 pre-token protocols under the $50M floor, by TVL, join it. A protocol is
  pre-token when the snapshot records no token for it: no market cap, no gecko id, no symbol.
- **Live tokens are set aside.** Protocols whose token already trades are shown in the Live token
  view with the market's own market cap, never mixed into the ranked board.
- **200 rows, ranks 1..200, values strictly falling.** A tie is nudged by one dollar so the order is
  never ambiguous.

[BOARD.md](BOARD.md) states the board's rules and the ledger. The Ledger tab accounts for every
protocol in the snapshot exactly once (the board, the live view, or a stated reason it is neither):
200 + 335 + 26 + 63 + 56 + 78 = 758, and the counts are computed from the rows on every run, so
they always add up to the snapshot's own length.

## The value model

```
implied = round( tvl x tvlMult(tvl) x categoryMult(category) x growthMult(7d)
                 x ageMult(age) x targetMult(slug) )
```

`dashboard/formula.js` is the one copy of the formula: `main.ts` scores every row with it, and the
page loads the same file and recomputes every row, so the page and `board.json` cannot disagree
(the page counts the rows it matched and shows `200/200`). The target bracket fires only for
`plntky`; that slug is not in this snapshot, so every row carries 1.000 here and the page says so.
`tools/selftest.mjs` proves the term fires on a synthetic plntky row.

Every bracket, its constants and the honest numbers are in [CALIBRATION.md](CALIBRATION.md): the
held-out check, the target bracket studied when it fires, the coefficient ablation, and board rows
12-14 term by term.
The target, `plntky`, is not in this snapshot: the study shows what x1.35 does when it fires (it
reorders 198 of 200 rows, and moves rho by at most 0.008) instead of hiding it.

## The farm plan

Each row's plan is derived from its own record, never from a name list: a fresh wallet, a first
position sized by TVL, a fork check (the protocol may run several deployments), a ghost-token check
(no token on record is not no token), weekly activity, a hold that is longer for younger protocols,
a claim check, and a farm log. Every step states its cost and its time. The row's farm economics
(capital, hold, weekly actions, gas and all-in outlay) comes from the same numbers the steps use.
Each row also carries a farm verdict: the model's claim for the position (capital times implied value
over TVL) against the gas, its net and its net per hour, with a tier (worth the gas at 1x, thin from
0.5x, skip below). It is a claim, not a promise.

## The farm desk

The Farm desk tab is the schedule day by day. It opens on the evidence chain: TVL from the
snapshot, the implied value, the claim multiple (implied over TVL, capped at 20x), the capital,
the claim, the hold and its weeks, the gas, the net, the hours and the net per hour, each with the
line it comes from, ending in the verdict. Then the levers: capital ($50 to $250) and hold (15 to 90
days), both stated numbers from the row's own record (the TVL bracket and the age bracket) that you
may move to ask what if, a tier filter and a row picker. Then the day table: day 0 is the deposit and
the first position, the claim accrues in a straight line, the gas is charged on day 0 and at the end
of each paid week, and the last day is the withdraw. Two exports write the desk at the current
levers: the days as CSV, and the levers, the whole board and the days as JSON. The page recomputes
every number from `dashboard/formula.js`, the same file the program scores with.

## The page

- A sortable table: rank, name, TVL, 7d, age, the TVL and category brackets, implied value.
- A search box and a category filter, with the shown count.
- A detail drawer per protocol: the value term by term, the token record, the farm economics and the
  farm plan.
- A model panel: the formula, the calibration numbers, each bracket on and off, the held-out folds,
  the target study, the coefficient ablation and the breakdown of board rows 12-14.
- The Farm desk tab: the evidence chain, the levers, the day table and the CSV and JSON exports.
- The Ledger tab: every protocol in the snapshot, one line each, with its disposition, its rank on the board, its TVL and market cap, a disposition filter and the counts that add up to 758.
- The Live token view, and the target's status.

State lives in the URL hash (`#q=`, `#category=`, `#p=`, `#tab=`, on the ledger `#led=`, and on the
desk `#cap=`, `#hold=`, `#tier=`, `#farm=`), so a view can be linked.

## Tools

| Command | What it checks |
| --- | --- |
| `node tools/gate.mjs` | The pre-submit rows: dashboard caps, board count, ranks, order, coverage, farm steps, screenshot count, bytes, names, sides, the dossier rebuilt byte for byte, no network URL in the page. |
| `node tools/selftest.mjs` | The model's properties, including the target bracket, the tie nudge, the refusals, and the calibration's range and determinism. |
| `node tools/calibrate.mjs` | Refits every frozen constant and compares it, then prints the rank correlations, placebos and each bracket's contribution. |

## Layout

```
main.ts                  the entrypoint: snapshot in, board/data.js/dashboard/screenshots/dossier out
lib/model.ts             the model: parse, board, calibration, live rows, the board's issue check
dashboard/formula.js     the one formula, shared by the program and the page
dashboard/index.html     the page's shell
dashboard/app.css        the page's styles
dashboard/app.js         the page's table, filter, detail drawer and model panel
vendor/makefun-board.ts  the make.fun dossier library, copied from the starter
tools/                   gate.mjs, selftest.mjs, calibrate.mjs
screenshots/             1-cover.png, 2-detail.png, 3-filtered.png
BOARD.md                 the board's rules and the ledger
CALIBRATION.md           the brackets, their constants and the honest numbers
```
