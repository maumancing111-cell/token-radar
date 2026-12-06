[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/maumancing111-cell/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/maumancing111-cell/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — radar-3

A pre-token protocol radar for the make.fun `token-radar-01` bounty. It reads the frozen
DefiLlama snapshot (`snapshot.json`, as of 2026-11-14), ranks every rankable pre-token protocol
by an implied token value fitted from the snapshot's own tokenized protocols, and renders a
static, offline dashboard with a farm plan for every row.

## What it is

- **Board:** 198 pre-token protocols — all 40 watchlist slugs plus 158 early rows below the
  $50M floor — ranked by implied value, ranks 1–198.
- **Model (radar-3):** plain OLS fit of `log(market cap)` on `log(TVL)` over the snapshot's
  128 tokenized protocols, fitted at runtime, never hardcoded: intercept 6.96, slope 0.52,
  R² 0.19. Sixteen candidate models were backtested out of sample on five deterministic
  splits (slug holdout, time split, every-3rd slug, reverse time, swapped slug); the plain
  fit has the lowest mean test log-RMSE across all five (2.08), so category effects,
  growth and category-age signals, and multiplier weights were tested and dropped — the
  dashboard shows the full backtest table instead of asserting a richer model. v3 tried
  again, harder: the best new candidate (growth + category age) won the two headline
  splits narrowly but lost the other three and carried an implausible fitted coefficient,
  so it does not ship. Implied value is the fitted value, no tilt.
- **Farm plans:** 9 steps per protocol, derived from its own category, chains, TVL and age,
  with capital by TVL tier ($250 / $150 / $100 / $50), gas priced by main chain
  (Ethereum ~$12, Solana ~$0.05, Base/Arbitrum/Optimism ~$1, others ~$0.50), a weekly
  action and hold rationale that vary by category, a category-specific risk note, and a
  final step totalling the plan's cost (capital in the position + gas over the hold).
- **Dashboard:** dark static page (`dashboard/index.html` + `app.css` + `app.js`, no network).
  Sortable board, text search, category filter, watchlist-only toggle, pre-token / live-token
  tabs, a model strip under the lede (formula, R², out-of-sample error), and a detail view
  per protocol with the full model breakdown, farm plan and comparables (each with TVL,
  multiple and a one-line reason). The model panel adds a TVL-vs-implied scatter (log
  scales): the 198 pre-token rows sit on the fitted line, while the 24 live-token
  protocols' actual market caps scatter around it — that scatter is what R² 0.19 looks
  like. The live view shows the top 24 live-token protocols by market cap, apart from
  the ranking.
- **Determinism:** two runs produce byte-identical `board.json`, `data.js` and `dossier.json`.

## How to run it

Requires Node 22+ (standard library only, no install).

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json or its directory>
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and
`out/dossier.json`. Open `out/dashboard/index.html` in a browser to use the dashboard.
Running plain `node main.ts` with no flags also works: it reads `/input/snapshot.json`
(or `$MAKEFUN_INPUT_DIR`) and writes to `/output` (or `$MAKEFUN_OUTPUT_DIR`).

## Layout

- `main.ts` — CLI: reads the snapshot, builds the board, writes outputs and the dossier.
- `lib/model.ts` — the radar-3 model: rankable rule, OLS fit, runtime backtest, implied
  value, farm plans.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied byte-for-byte.
- `dashboard/` — the static dashboard (index.html, app.css, app.js).
- `screenshots/` — 1-board.png (board), 2-detail.png (detail view), 3-model.png
  (model panel: formula, scatter, backtest table), all 1440×900, taken of this dashboard
  with Playwright.

## Honesty note

TVL explains only about a fifth of a token's market cap (R² 0.19), so the ranking is a
rough estimate. The dashboard says so, next to the numbers, with the out-of-sample
error. Implied value is a model, not a price — and no protocol is promised a token.
