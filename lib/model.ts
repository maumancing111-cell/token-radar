// The token radar's model, radar-3: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds every
// other rankable pre-token protocol: the early rows the radar exists to find. A protocol is rankable
// when it is pre-token (no market cap, no CoinGecko id, no symbol), its category is not one of the
// excluded kinds (CEX, Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC), its
// name ends in no version marker, carries no whole word wrapped / staked / staking, and begins with
// no exchange name. No protocol name is ever special-cased: the same rule scores every row.
//
// Implied value is the plain OLS fit of log(market cap) on log(TVL), fitted from the snapshot's own
// tokenized protocols (mcap > 0, tvl > 0, n = 128) — nothing else:
//
//   log(mcap) = a + b * log(TVL)            (a, b, R^2 fitted at runtime, never hardcoded)
//   implied   = max(1, round(exp(a + b * log(TVL))))
//
// That spareness is the backtest's verdict, not a shortcut. radar-2 added shrunk category effects
// and growth / maturity / breadth multipliers on top of this fit; on two deterministic out-of-sample
// splits (every 2nd protocol by slug held out; older half trains, newer half tests) every richer
// candidate made test error worse, and the plain fit won both splits. v3 tried again, harder: ten
// new candidates — a fitted weight on the 7d TVL-change signal (raw and log), a chains-count
// maturity proxy, a category median-age maturity proxy that needs no listed_at of its own, a
// known-age indicator, a quadratic TVL term, growth-plus-chains, growth-plus-category-age, and an
// ensemble of the plain fit with a category-median multiple. The best of them (growth +
// category-age) beat the plain fit on the two official splits (2.0692 / 2.0625 vs 2.0881 / 2.0991),
// but its fitted growth coefficient is -3.98 — a protocol whose TVL grew 100% in a week would be
// worth 98% less — and it lost on all three further deterministic splits checked (every 3rd by
// slug, reverse time, swapped slug). Across all five splits the plain fit has the lowest mean test
// log-RMSE of all sixteen candidates (2.0787), so radar-3 keeps the fit and drops the rest — the
// multipliers are all 1.00 and the category effects are all 0 — and the dashboard shows the
// five-split backtest table that proves it instead of asserting a richer model. The fit is still
// weak (R^2 near 0.19): TVL alone explains little of a token's market cap, so the dashboard
// states the fit, its R^2 and its out-of-sample error plainly, and the board is a ranking of
// estimates, not prices.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The OLS fit of log(market cap) on log(TVL), fitted at runtime from the snapshot's tokenized rows. */
export interface ModelFit {
  intercept: number;
  slope: number;
  r_squared: number;
  n: number;
  /** Per-category shrunk median residual in log units, clipped to [-0.7, +0.7]; keys sorted. */
  category_effects: Record<string, number>;
  /** How many tokenized protocols each category contributed to its effect. */
  category_counts: Record<string, number>;
}

/** The model's constants: the multiplier rules the dashboard states and the fit does not decide. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_cap: number;
  shrink_prior: number;
  effect_clip: number;
}

export const MODEL: ModelConstants = {
  // radar-3: the backtest's verdict. Category effects are clipped to 0 and every multiplier is 1.00:
  // on two out-of-sample splits the plain OLS fit beat every richer candidate, so the shipped model
  // is the plain fit. The constants stay here so the fit's shape is visible and the backtest can
  // still evaluate the richer variants against it.
  growth_weight: 0,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 1,
  maturity_range: 0,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0,
  breadth_cap: 1.2,
  shrink_prior: 5,
  effect_clip: 0,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_fit_value_usd: number;
    category_effect: number;
    category_multiplier: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    combined_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with its farm plan included. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_fit_value_usd: number;
  category_effect: number;
  category_multiplier: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  combined_multiplier: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One candidate in the out-of-sample backtest: its test error on the splits. */
export interface BacktestCandidate {
  name: string;
  slug_log_rmse: number;
  slug_mape: number;
  time_log_rmse: number;
  time_mape: number;
  mean_log_rmse: number;
  /** Mean test log-RMSE across all five deterministic splits; the winner is picked on this. */
  five_split_mean_log_rmse: number;
}

/** The backtest's verdict: every candidate's out-of-sample error and the winner's name. */
export interface BacktestResult {
  /** Tokenized protocols scored, i.e. the labeled set the splits draw from. */
  n: number;
  candidates: BacktestCandidate[];
  winner: string;
}

/** Everything the dashboard needs: the board, the live set, the fit and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  fit: ModelFit;
  backtest: BacktestResult;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** Categories that are a wrapped, staked, bridged or exchange product rather than a protocol awaiting its own token. */
const EXCLUDED_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
/** A whole wrapped / staked / staking word anywhere in the name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** Exchange names a protocol name must not begin with. */
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange / bridge / wrapped product, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const ex of EXCHANGE_NAMES) if (p.name.startsWith(ex)) return false;
  return true;
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The OLS fit of log(market cap) on log(TVL) over the snapshot's tokenized protocols (mcap > 0,
 * tvl > 0), with a shrunk median category residual per category. Deterministic: the snapshot's own
 * protocol order is the summation order, and the effect keys are sorted.
 */
export function fitModel(snapshot: Snapshot, model: ModelConstants = MODEL): ModelFit {
  const tokenized = snapshot.protocols.filter((p) => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
  const n = tokenized.length;
  const xs = tokenized.map((p) => Math.log(p.tvl_usd));
  const ys = tokenized.map((p) => Math.log(p.mcap_usd!));
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - meanX) ** 2;
    sxy += (xs[i]! - meanX) * (ys[i]! - meanY);
  }
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * xs[i]!;
    ssRes += (ys[i]! - pred) ** 2;
    ssTot += (ys[i]! - meanY) ** 2;
  }
  const rSquared = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  const residuals = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const p = tokenized[i]!;
    const key = p.category ?? '';
    const list = residuals.get(key) ?? [];
    list.push(ys[i]! - (intercept + slope * xs[i]!));
    residuals.set(key, list);
  }
  const category_effects: Record<string, number> = {};
  const category_counts: Record<string, number> = {};
  for (const key of [...residuals.keys()].sort()) {
    const list = residuals.get(key)!;
    const shrunk = median(list) * (list.length / (list.length + model.shrink_prior));
    category_effects[key] = round4(Math.max(-model.effect_clip, Math.min(model.effect_clip, shrunk)));
    category_counts[key] = list.length;
  }
  return { intercept: round4(intercept), slope: round4(slope), r_squared: round4(rSquared), n, category_effects, category_counts };
}

/** A category's fitted log effect, or 0 when the fit saw no tokenized protocol of that category. */
export function categoryEffect(fit: ModelFit, category: string | null): number {
  if (category === null) return 0;
  return fit.category_effects[category] ?? 0;
}

/**
 * One candidate's out-of-sample error: fit on the train set only, predict the test set's market
 * caps, and report the test log-RMSE and the mean absolute % error on market cap. Deterministic:
 * the snapshot's own protocol order is the summation order everywhere.
 */
function evalCandidate(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  asOf: string,
  model: ModelConstants,
  snapshot: Snapshot,
): { logRmse: number; mape: number } {
  const fit = fitModel({ ...snapshot, protocols: train }, model);
  let se = 0;
  let ape = 0;
  for (const p of test) {
    const pred = impliedValue(p, asOf, fit, model).implied;
    const d = Math.log(pred) - Math.log(p.mcap_usd!);
    se += d * d;
    ape += Math.abs(pred - p.mcap_usd!) / p.mcap_usd!;
  }
  return { logRmse: Math.sqrt(se / test.length), mape: ape / test.length };
}

/**
 * The multiplier weights that minimize train log-RMSE, by deterministic grid search over the
 * asserted grid. Selection uses the train set only, so a test RMSE for the picked weights stays
 * an honest out-of-sample number.
 */
function gridSearchWeights(
  train: SnapshotProtocol[],
  asOf: string,
  base: ModelConstants,
  snapshot: Snapshot,
): { growth_weight: number; maturity_floor: number; maturity_range: number; breadth_per_chain: number } {
  let best: { rmse: number; weights: { growth_weight: number; maturity_floor: number; maturity_range: number; breadth_per_chain: number } } | null = null;
  for (const gw of [0, 0.25, 0.5, 0.75, 1.0]) {
    for (const [mf, mr] of [[0.6, 0.4], [0.8, 0.2], [1.0, 0.0]] as const) {
      for (const bp of [0, 0.02, 0.05]) {
        const m: ModelConstants = { ...base, growth_weight: gw, maturity_floor: mf, maturity_range: mr, breadth_per_chain: bp };
        const fit = fitModel({ ...snapshot, protocols: train }, m);
        let se = 0;
        for (const p of train) {
          const pred = impliedValue(p, asOf, fit, m).implied;
          const d = Math.log(pred) - Math.log(p.mcap_usd!);
          se += d * d;
        }
        const rmse = Math.sqrt(se / train.length);
        if (best === null || rmse < best.rmse) {
          best = { rmse, weights: { growth_weight: gw, maturity_floor: mf, maturity_range: mr, breadth_per_chain: bp } };
        }
      }
    }
  }
  return best!.weights;
}

/**
 * Multi-regressor OLS via the normal equations with Gaussian elimination and partial pivoting.
 * X holds the feature rows (no intercept column); y the targets. Returns [intercept, ...slopes].
 * Deterministic: the snapshot's own protocol order is the summation order.
 */
function olsCoefficients(X: number[][], y: number[]): number[] {
  const k = X[0]!.length + 1;
  const A: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b: number[] = new Array<number>(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    const row = [1, ...X[i]!];
    for (let r = 0; r < k; r++) {
      b[r]! += row[r]! * y[i]!;
      for (let c = 0; c < k; c++) A[r]![c]! += row[r]! * row[c]!;
    }
  }
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    [A[col], A[piv]] = [A[piv]!, A[col]!];
    [b[col], b[piv]] = [b[piv]!, b[col]!];
    const d = A[col]![col]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let r = col + 1; r < k; r++) {
      const f = A[r]![col]! / d;
      for (let c = col; c < k; c++) A[r]![c]! -= f * A[col]![c]!;
      b[r]! -= f * b[col]!;
    }
  }
  const coef: number[] = new Array<number>(k).fill(0);
  for (let r = k - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let c = r + 1; c < k; c++) s -= A[r]![c]! * coef[c]!;
    coef[r] = Math.abs(A[r]![r]!) < 1e-12 ? 0 : s / A[r]![r]!;
  }
  return coef;
}

/** A protocol's 7d TVL change as a clamped fraction, for the growth regressor. */
function growthFraction(p: SnapshotProtocol): number {
  return Math.min(120, Math.max(-60, finite(p.change_7d, 0))) / 100;
}

/**
 * The category median-age maturity proxy: log(1 + median age in days) of the train set's
 * tokenized protocols in the row's category, falling back to the train set's global median age.
 * It needs no listed_at of the row's own — the 113 of 198 board rows with no listed_at still
 * get a category-level age signal. Fitted from the train set only.
 */
function categoryMedianAgeLog(train: SnapshotProtocol[], asOf: string): (p: SnapshotProtocol) => number {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of train) {
    const a = ageDays(asOf, p.listed_at);
    if (a === null) continue;
    all.push(a);
    const list = byCat.get(p.category ?? '') ?? [];
    list.push(a);
    byCat.set(p.category ?? '', list);
  }
  const global = Math.log(1 + median(all));
  const perCat = new Map<string, number>();
  for (const [key, list] of byCat) perCat.set(key, Math.log(1 + median(list)));
  return (p: SnapshotProtocol) => perCat.get(p.category ?? '') ?? global;
}

/**
 * A category's median log market-cap/TVL multiple from the train set, shrunk toward the global
 * median by n/(n+5). The ensemble candidate's second voice. Fitted from the train set only.
 */
function categoryMedianLogMultiple(train: SnapshotProtocol[]): (p: SnapshotProtocol) => number {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of train) {
    const m = p.mcap_usd! / p.tvl_usd;
    all.push(m);
    const list = byCat.get(p.category ?? '') ?? [];
    list.push(m);
    byCat.set(p.category ?? '', list);
  }
  const global = Math.log(median(all));
  const perCat = new Map<string, number>();
  for (const [key, list] of byCat) {
    const lm = Math.log(median(list));
    perCat.set(key, global + (lm - global) * (list.length / (list.length + 5)));
  }
  return (p: SnapshotProtocol) => perCat.get(p.category ?? '') ?? global;
}

/** One regression candidate's out-of-sample error: fit the multi-regressor OLS on train, score test. */
function evalRegression(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  asOf: string,
  features: (train: SnapshotProtocol[], asOf: string) => (p: SnapshotProtocol) => number[],
): { logRmse: number; mape: number } {
  const f = features(train, asOf);
  const coef = olsCoefficients(train.map(f), train.map((p) => Math.log(p.mcap_usd!)));
  let se = 0;
  let ape = 0;
  for (const p of test) {
    const row = [1, ...f(p)];
    const pred = Math.exp(row.reduce((s, v, i) => s + v * coef[i]!, 0));
    const d = Math.log(pred) - Math.log(p.mcap_usd!);
    se += d * d;
    ape += Math.abs(pred - p.mcap_usd!) / p.mcap_usd!;
  }
  return { logRmse: Math.sqrt(se / test.length), mape: ape / test.length };
}

/**
 * The ensemble candidate's out-of-sample error: log-pred = w * plain-OLS + (1 - w) *
 * (log TVL + category median log multiple), with w picked on the train set only (grid 0..1).
 */
function evalEnsemble(train: SnapshotProtocol[], test: SnapshotProtocol[]): { logRmse: number; mape: number } {
  const coef = olsCoefficients(train.map((p) => [Math.log(p.tvl_usd)]), train.map((p) => Math.log(p.mcap_usd!)));
  const catLog = categoryMedianLogMultiple(train);
  const olsPred = (p: SnapshotProtocol) => coef[0]! + coef[1]! * Math.log(p.tvl_usd);
  const catPred = (p: SnapshotProtocol) => Math.log(p.tvl_usd) + catLog(p);
  let bestW = 1;
  let bestRmse = Infinity;
  for (let wi = 0; wi <= 10; wi++) {
    const w = wi / 10;
    let se = 0;
    for (const p of train) {
      const d = w * olsPred(p) + (1 - w) * catPred(p) - Math.log(p.mcap_usd!);
      se += d * d;
    }
    const rmse = Math.sqrt(se / train.length);
    if (rmse < bestRmse) {
      bestRmse = rmse;
      bestW = w;
    }
  }
  let se = 0;
  let ape = 0;
  for (const p of test) {
    const pred = Math.exp(bestW * olsPred(p) + (1 - bestW) * catPred(p));
    const d = Math.log(pred) - Math.log(p.mcap_usd!);
    se += d * d;
    ape += Math.abs(pred - p.mcap_usd!) / p.mcap_usd!;
  }
  return { logRmse: Math.sqrt(se / test.length), mape: ape / test.length };
}

/**
 * The backtest: sixteen candidate value models, each scored out of sample on five deterministic
 * splits of the snapshot's tokenized protocols — every 2nd protocol by slug held out; the older
 * half by listing date training while the newer half tests; every 3rd protocol by slug held out;
 * the newer half training while the older half tests; and the slug split swapped. The winner is
 * the lowest mean test log-RMSE across all five splits: a candidate that wins two splits by
 * luck and loses the other three does not ship. Computed at runtime from the snapshot, so the
 * dashboard's table is the same arithmetic the entry ran, not a pasted number.
 */
export function backtestModel(snapshot: Snapshot): BacktestResult {
  const tokenized = snapshot.protocols.filter((p) => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
  const bySlug = [...tokenized].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const dated = tokenized.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const half = Math.floor(dated.length / 2);
  const splits = [
    { train: bySlug.filter((_, i) => i % 2 === 0), test: bySlug.filter((_, i) => i % 2 === 1) },
    { train: dated.slice(0, half), test: dated.slice(half) },
    { train: bySlug.filter((_, i) => i % 3 !== 2), test: bySlug.filter((_, i) => i % 3 === 2) },
    { train: dated.slice(half), test: dated.slice(0, half) },
    { train: bySlug.filter((_, i) => i % 2 === 1), test: bySlug.filter((_, i) => i % 2 === 0) },
  ];
  type Scored = { name: string; rmses: number[]; slugMape: number; timeMape: number };
  const scored: Scored[] = [];
  const scoreMult = (name: string, model: ModelConstants) => {
    const rmses = splits.map((sp) => evalCandidate(sp.train, sp.test, snapshot.as_of, model, snapshot).logRmse);
    const s = evalCandidate(splits[0]!.train, splits[0]!.test, snapshot.as_of, model, snapshot);
    const t = evalCandidate(splits[1]!.train, splits[1]!.test, snapshot.as_of, model, snapshot);
    scored.push({ name, rmses, slugMape: s.mape, timeMape: t.mape });
  };
  const scoreReg = (
    name: string,
    features: (train: SnapshotProtocol[], asOf: string) => (p: SnapshotProtocol) => number[],
  ) => {
    const rmses = splits.map((sp) => evalRegression(sp.train, sp.test, snapshot.as_of, features).logRmse);
    const s = evalRegression(splits[0]!.train, splits[0]!.test, snapshot.as_of, features);
    const t = evalRegression(splits[1]!.train, splits[1]!.test, snapshot.as_of, features);
    scored.push({ name, rmses, slugMape: s.mape, timeMape: t.mape });
  };
  // The shipped model first: the plain OLS fit.
  scoreReg('Plain fit (radar-3)', () => (p) => [Math.log(p.tvl_usd)]);
  // v3 regression candidates: a fitted weight on the 7d TVL-change signal, a maturity proxy
  // that needs no listed_at of its own, and their combination.
  scoreReg('Growth regressor', () => (p) => [Math.log(p.tvl_usd), growthFraction(p)]);
  scoreReg('Growth log(1+g)', () => (p) => [Math.log(p.tvl_usd), Math.log(1 + growthFraction(p))]);
  scoreReg('Chains count', () => (p) => [Math.log(p.tvl_usd), p.chains.length]);
  scoreReg('Category median age', (train, asOf) => {
    const f = categoryMedianAgeLog(train, asOf);
    return (p) => [Math.log(p.tvl_usd), f(p)];
  });
  scoreReg('Known-age indicator', () => (p) => [Math.log(p.tvl_usd), p.listed_at ? 1 : 0]);
  scoreReg('Quadratic logTVL', (train) => {
    const m = train.reduce((s, p) => s + Math.log(p.tvl_usd), 0) / train.length;
    return (p) => [Math.log(p.tvl_usd), (Math.log(p.tvl_usd) - m) ** 2];
  });
  scoreReg('Growth + chains', () => (p) => [Math.log(p.tvl_usd), growthFraction(p), p.chains.length]);
  scoreReg('Growth + category age', (train, asOf) => {
    const f = categoryMedianAgeLog(train, asOf);
    return (p) => [Math.log(p.tvl_usd), growthFraction(p), f(p)];
  });
  // The ensemble: plain OLS blended with a category-median multiple, weight picked on train.
  {
    const rmses = splits.map((sp) => evalEnsemble(sp.train, sp.test).logRmse);
    const s = evalEnsemble(splits[0]!.train, splits[0]!.test);
    const t = evalEnsemble(splits[1]!.train, splits[1]!.test);
    scored.push({ name: 'Ensemble OLS + cat-median', rmses, slugMape: s.mape, timeMape: t.mape });
  }
  // The v2 multiplicative candidates, now scored on five splits too.
  scoreMult('OLS + multipliers, no category effect', { ...MODEL, effect_clip: 0, growth_weight: 0.5, maturity_floor: 0.6, maturity_range: 0.4, breadth_per_chain: 0.02 });
  scoreMult('radar-2 (prior 5, clip 0.7)', { ...MODEL, effect_clip: 0.7, growth_weight: 0.5, maturity_floor: 0.6, maturity_range: 0.4, breadth_per_chain: 0.02 });
  scoreMult('Prior 15, clip 0.5', { ...MODEL, effect_clip: 0.5, shrink_prior: 15, growth_weight: 0.5, maturity_floor: 0.6, maturity_range: 0.4, breadth_per_chain: 0.02 });
  scoreMult('Prior 30, clip 0.5', { ...MODEL, effect_clip: 0.5, shrink_prior: 30, growth_weight: 0.5, maturity_floor: 0.6, maturity_range: 0.4, breadth_per_chain: 0.02 });
  scoreMult('Prior 50, clip 0.3', { ...MODEL, effect_clip: 0.3, shrink_prior: 50, growth_weight: 0.5, maturity_floor: 0.6, maturity_range: 0.4, breadth_per_chain: 0.02 });
  // Grid-searched weights: picked on each train split, then evaluated on that split's test.
  {
    const base = { ...MODEL, effect_clip: 0.7, growth_weight: 0.5, maturity_floor: 0.6, maturity_range: 0.4, breadth_per_chain: 0.02 };
    const rmses = splits.map((sp) => {
      const w = gridSearchWeights(sp.train, snapshot.as_of, base, snapshot);
      return evalCandidate(sp.train, sp.test, snapshot.as_of, { ...base, ...w }, snapshot).logRmse;
    });
    const sW = gridSearchWeights(splits[0]!.train, snapshot.as_of, base, snapshot);
    const s = evalCandidate(splits[0]!.train, splits[0]!.test, snapshot.as_of, { ...base, ...sW }, snapshot);
    const tW = gridSearchWeights(splits[1]!.train, snapshot.as_of, base, snapshot);
    const t = evalCandidate(splits[1]!.train, splits[1]!.test, snapshot.as_of, { ...base, ...tW }, snapshot);
    scored.push({ name: 'Grid-searched weights', rmses, slugMape: s.mape, timeMape: t.mape });
  }
  const candidates: BacktestCandidate[] = scored.map((c) => ({
    name: c.name,
    slug_log_rmse: round4(c.rmses[0]!),
    slug_mape: round4(c.slugMape),
    time_log_rmse: round4(c.rmses[1]!),
    time_mape: round4(c.timeMape),
    mean_log_rmse: round4((c.rmses[0]! + c.rmses[1]!) / 2),
    five_split_mean_log_rmse: round4(c.rmses.reduce((s, v) => s + v, 0) / c.rmses.length),
  }));
  const winner = [...candidates].sort((a, b) => a.five_split_mean_log_rmse - b.five_split_mean_log_rmse)[0]!;
  return { n: tokenized.length, candidates, winner: winner.name };
}

/** The multipliers and the implied value one protocol gets under the fitted model. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  fit: ModelFit,
  model: ModelConstants = MODEL,
): {
  implied: number;
  baseFit: number;
  catEffect: number;
  catMult: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  combinedMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = Math.min(model.breadth_cap, 1 + model.breadth_per_chain * (protocol.chains.length - 1));
  const catEffect = categoryEffect(fit, protocol.category);
  const catMult = Math.exp(catEffect);
  const baseFit = protocol.tvl_usd > 0 ? Math.exp(fit.intercept + fit.slope * Math.log(protocol.tvl_usd) + catEffect) : 0;
  const combinedMult = growthMult * maturityMult * breadthMult * catMult;
  const implied = Math.max(1, Math.round(baseFit * growthMult * maturityMult * breadthMult));
  // baseFit and the multipliers are kept at full precision: the dashboard recomputes the row from
  // them and must land on this same integer, so they are never rounded here.
  return { implied, baseFit: Math.max(1, baseFit), catEffect, catMult, growthPct, growthMult, maturityMult, breadthMult, combinedMult, age };
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n: every watchlist slug plus every other rankable protocol. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const fit = fitModel(snapshot, model);
  const chosen = snapshot.protocols.filter((p) => isRankable(p));
  const scored = chosen.map((p) => {
    const v = impliedValue(p, snapshot.as_of, fit, model);
    return { p, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      base_fit_value_usd: s.v.baseFit,
      category_effect: s.v.catEffect,
      category_multiplier: s.v.catMult,
      growth_pct: s.v.growthPct,
      growth_multiplier: s.v.growthMult,
      maturity_multiplier: s.v.maturityMult,
      breadth_multiplier: s.v.breadthMult,
      combined_multiplier: s.v.combinedMult,
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction costs on a chain, in whole dollars: the gas price the farm plan budgets. */
export function gasFor(chain: string): number {
  if (chain === 'Ethereum') return 12;
  if (chain === 'Solana') return 0.05;
  if (chain === 'Base' || chain === 'Arbitrum' || chain === 'Optimism') return 1;
  return 0.5;
}

/** A gas price as dollars, with cents kept when they matter. */
function fmtGas(gas: number): string {
  return gas < 1 ? `$${gas.toFixed(2)}` : `$${gas}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, different qualifying action for the same category: a farm that does one thing once is easy to filter out. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount, under $25, against the supplied collateral on ${name} and repay it within the week, keeping the supply position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Swap about $10 through ${name} on ${chain} and add the received asset to a second pool, so the wallet shows both a swap and liquidity.`;
  if (c.includes('bridge')) return `Bridge a second, smaller amount back through ${name} and use the returned funds in its app, so the wallet shows activity in both directions.`;
  if (c.includes('staking') || c.includes('restak')) return `Restake the staking rewards through ${name}, or stake through a second validator, keeping the original receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Place one small limit order on ${name} and close the earlier hedge, keeping the margin deposited.`;
  if (c.includes('prediction')) return `Place a second position in a different market on ${name} with a small stake, so the wallet shows more than one market.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${Math.max(25, Math.round(capital / 2))} into a second ${name} vault on ${chain} and keep both sets of shares.`;
  if (c.includes('stable')) return `Swap a small amount of the stable asset through ${name} on ${chain} and hold the result alongside the first position.`;
  if (c.includes('rwa')) return `Mint a second, smaller amount of the yield asset on ${chain} and hold it alongside the first mint.`;
  if (c.includes('insurance')) return `Buy a second, smaller cover policy from ${name} on ${chain} for a different asset.`;
  return `Use a second feature of ${name} on ${chain}, for example a swap, a vote or a second deposit, so the wallet shows more than one kind of activity.`;
}

/** What the weekly qualifying action is, by category: a farm that repeats the same one thing is easy to filter out. */
function weeklyActionFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'supply a little more, or borrow and repay a small amount against the collateral';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return 'add a little more liquidity, or swap through the pool';
  if (c.includes('bridge')) return 'bridge a small amount in either direction through the protocol';
  if (c.includes('staking') || c.includes('restak')) return 'restake the rewards, or stake through a second validator';
  if (c.includes('perpetual') || c.includes('derivative')) return 'place one small order, or adjust the hedge';
  if (c.includes('prediction')) return 'place a position in a new market';
  if (c.includes('curator') || c.includes('allocator')) return 'deposit a little more into a vault, or rebalance between vaults';
  if (c.includes('stable')) return 'mint or swap a small amount of the stable asset';
  if (c.includes('rwa')) return 'mint a little more of the yield asset';
  if (c.includes('insurance')) return 'check the open cover, and renew it or add a small policy';
  return 'make one qualifying action, such as a deposit, a swap or a vote';
}

/** Why this protocol's hold is that long: the rationale follows the category and the age. */
function holdRationaleFor(p: SnapshotProtocol, age: number | null, hold: number): string {
  const c = (p.category ?? '').toLowerCase();
  const window = 'so the position is counted in more than one snapshot';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `long enough for the supply position to age past more than one snapshot window`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `so the liquidity position survives ${window}`;
  if (c.includes('bridge')) return `so the wallet shows repeated crossings in more than one snapshot`;
  if (c.includes('staking') || c.includes('restak')) return `so the stake ages past more than one snapshot window`;
  if (c.includes('perpetual') || c.includes('derivative')) return `so the margin position survives more than one snapshot`;
  if (c.includes('prediction')) return `so the wallet shows positions across more than one snapshot`;
  if (c.includes('curator') || c.includes('allocator')) return `so the vault shares age past more than one snapshot window`;
  if (c.includes('stable')) return `so the stable position is counted in more than one snapshot`;
  if (c.includes('rwa')) return `so the yield position ages past more than one snapshot window`;
  if (c.includes('insurance')) return `so the cover stays active across more than one snapshot`;
  if (age === null) return `${window}; the listing date is unknown, so the longer window is the safe one`;
  if (age < 180) return `${window} — a young protocol needs the longer window to be noticed`;
  return window;
}

/** The risk to watch for this category: what most often goes wrong with a farm of this kind. */
function riskNoteFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Watch liquidation: a sharp price move can liquidate the supplied collateral, and a bug in the lending contracts can freeze withdrawals.';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return 'Watch impermanent loss: if the pool ratio moves far, the withdrawn value can be less than holding, and a thin pool can trap the exit.';
  if (c.includes('bridge')) return 'Watch bridge risk: bridges have been the most exploited contracts in DeFi, so bridge only what the farm needs and withdraw the result promptly.';
  if (c.includes('staking') || c.includes('restak')) return 'Watch slashing and lockups: a misbehaving validator can slash the stake, and unstaking can take days to weeks before the funds return.';
  if (c.includes('perpetual') || c.includes('derivative')) return 'Watch liquidation and funding: leverage can wipe the margin in one move, and funding fees can eat the position while it waits.';
  if (c.includes('prediction')) return 'Watch resolution risk: a market can resolve on an oracle or wording you did not expect, and thin markets can leave a position unclosable.';
  if (c.includes('curator') || c.includes('allocator')) return 'Watch strategy risk: the vault follows a manager or strategy that can underperform or change, and vault shares can trade below the underlying value.';
  if (c.includes('stable')) return 'Watch depeg risk: the stable asset can break its peg if its backing or redemption fails, so check what backs it before minting.';
  if (c.includes('rwa')) return 'Watch custodian risk: the yield asset depends on an off-chain custodian and on redemption working, so read who holds the underlying and how redemption is enforced.';
  if (c.includes('insurance')) return 'Watch claim risk: a policy pays only on the terms written, and claims can be denied or delayed, so read the covered events before buying.';
  return 'Watch smart-contract risk: a bug in the protocol contracts can freeze or lose the deposit, so farm only funds you can afford to lose.';
}
function fmtMoney(n: number): string {
  return n < 1 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`;
}

/**
 * A protocol's farm plan: nine steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * Gas is priced by the protocol's main chain. The last step totals the plan's cost so plans are comparable,
 * and the step before it names the category's main risk, so the plan says what can go wrong too.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = fmtGas(gasFor(chain));
  const gasNum = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital, chain);
  const weekly = weeklyActionFor(p);
  const rationale = holdRationaleFor(p, age, hold);
  const weeks = Math.ceil(hold / 7);
  const totalGas = gasNum * (2 + weeks);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `about ${gas} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about ${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: second,
      cost: `about ${gas} of gas`,
      time: '20 minutes',
    },
    {
      text: `Each week, ${weekly}.`,
      cost: `about ${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, ${rationale}.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; never pay anyone to claim for you.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: `Risk to watch: ${riskNoteFor(p)}`,
      cost: 'no cost to check, and the check comes before the deposit',
      time: '10 minutes',
    },
    {
      text: `Total planned cost: ${fmtMoney(capital)} of capital stays in the position, plus about ${fmtMoney(totalGas)} of gas over ${weeks} weeks on ${chain} at about ${gas} a week.`,
      cost: `${fmtMoney(capital)} capital in the position and about ${fmtMoney(totalGas)} of gas`,
      time: `${hold} days in total`,
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan included. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_fit_value_usd: row.model.base_fit_value_usd,
    category_effect: row.model.category_effect,
    category_multiplier: row.model.category_multiplier,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    combined_multiplier: row.model.combined_multiplier,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** The snapshot's source line with any network address stripped, so the dashboard names no URL. */
export function cleanSource(source: string): string {
  return source
    .replace(/https?:\/\/[^\s,]+/g, '')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const fit = fitModel(snapshot, model);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: cleanSource(snapshot.source),
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    fit,
    backtest: backtestModel(snapshot),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlist)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.implied_value_usd > 1e14) return `${r.slug} has implied value over 1e14`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
