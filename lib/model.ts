// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol);
// the snapshot's live-token protocols are kept apart and shown as the market's own values, never
// mixed into the ranked board.
//
// Implied value is one product of brackets, computed by dashboard/formula.js (the same file the page
// loads, so the page and the board cannot disagree):
//
//   implied = round( tvl x tvlMult(tvl) x categoryMult(category) x growthMult(7d)
//                    x ageMult(age) x targetMult(slug) )
//
// tvlMult and categoryMult are calibrated on the snapshot's tokenised protocols; growthMult, ageMult
// and targetMult are stated priors. CALIBRATION.md carries the numbers, and `calibration()` below
// recomputes them from the snapshot on every run so the page can print them honestly.

import formula from '../dashboard/formula.js';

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

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The board ranks the page breaks out term by term: the rows a reader asked about. */
export const BREAKDOWN_RANKS = [12, 13, 14];

/** How many rows the cover's glance block lists. */
export const GLANCE_ROWS = 12;

/** A row's farm economics: what its plan asks for, spends and takes. */
export interface FarmEconomics {
  capital_usd: number;
  hold_days: number;
  weeks: number;
  actions: number;
  setup_gas_usd: number;
  weekly_gas_usd: number;
  gas_usd: number;
  outlay_usd: number;
  setup_minutes: number;
  weekly_minutes: number;
  time_minutes: number;
}

/** A row's farm verdict: the model's claim for a position against the plan's gas, net and per hour. */
export interface FarmVerdict {
  claim_usd: number;
  gas_usd: number;
  net_usd: number;
  hours: number;
  net_per_hour: number;
  ratio: number;
  tier: 'worth' | 'thin' | 'skip';
}

/** The farm desk's levers for one row: the capital, the hold, the claim multiple and what they come to. */
export interface DeskVerdict {
  capital_usd: number;
  hold_days: number;
  weeks: number;
  claim_multiple: number;
  claim_usd: number;
  gas_usd: number;
  net_usd: number;
  hours: number;
  net_per_hour: number;
  ratio: number;
  tier: 'worth' | 'thin' | 'skip';
}

/** One day of a row's farm: its gas, its action and the running claim, gas and net. */
export interface DeskDay {
  day: number;
  week: number;
  gas_usd: number;
  gas_cum_usd: number;
  claim_cum_usd: number;
  net_cum_usd: number;
  action: string;
}

/** One row's whole schedule at the desk's levers. */
export interface DeskRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  implied_value_usd: number;
  verdict: DeskVerdict;
}

/** The farm desk: the levers it opens on, every row's schedule, and the day table they add up to. */
export interface FarmDesk {
  levers: { capital_usd: number[]; hold_days: number[]; multiple_cap: number };
  start: { capital_usd: number; hold_days: number };
  rows: DeskRow[];
  example: { rank: number; slug: string; days: DeskDay[] };
  totals: DeskVerdict & { rows: number };
  by_tier: { worth: number; thin: number; skip: number };
  days: { day: number; week: number; rows: number; claim_cum_usd: number; gas_cum_usd: number; net_cum_usd: number }[];
}

/** Where one snapshot protocol went: the board, the live view, or the stated reason it is neither. */
export type LedgerDisposition = 'board' | 'live' | 'early-cap' | 'above-floor' | 'cex' | 'versioned';

/** One protocol of the snapshot in the ledger: its record, where it went and its rank when it has one. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number | null;
  disposition: LedgerDisposition;
  rank: number | null;
}

/** One disposition's count and the reason it exists, for the ledger's summary. */
export interface LedgerCount {
  id: LedgerDisposition;
  label: string;
  count: number;
  note: string;
}

/** Every protocol in the snapshot, accounted for exactly once: the board, the live view, or a reason. */
export interface Ledger {
  universe: number;
  counts: LedgerCount[];
  rows: LedgerRow[];
  accounted: number;
  complete: boolean;
}

/** A row's brackets, as dashboard/formula.js computes them. */
export interface Factors {
  tvl: number;
  category: number;
  growth: number;
  age: number;
  target: number;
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
  model: Factors;
  farm_steps: string[];
  farm_economics: FarmEconomics;
  farm_verdict: FarmVerdict;
  farm_desk: DeskVerdict;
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

/** One term's honest contribution: the rank correlation with it on and off. */
export interface TermCheck {
  id: string;
  label: string;
  without: number;
  with_it: number;
}

/** One held-out fold: the calibration fit on `fit` protocols, then scored on `test`. */
export interface HoldoutFold {
  fit: number;
  test: number;
  rho_in: number;
  rho_out: number;
  rho_line: number;
  rho_prior: number;
  rho_tvl: number;
}

/** The held-out check: fit the calibration on some protocols, score the others. */
export interface Holdout {
  folds: HoldoutFold[];
  rho_in_mean: number;
  rho_out_mean: number;
  rho_line_mean: number;
  rho_prior_mean: number;
  rho_tvl_mean: number;
  rho_out_min: number;
  rho_out_max: number;
  rho_tvl_min: number;
  rho_tvl_max: number;
  line_wins: number;
  prior_wins: number;
  splits: number;
}

/** The calibration's numbers, recomputed from the snapshot each run. */
export interface Calibration {
  universe: number;
  spearman: number;
  tvl_only: number;
  placebo_mean: number;
  placebo_p95: number;
  category_placebo_mean: number;
  category_placebo_p95: number;
  holdout: Holdout;
  terms: TermCheck[];
}

/** The target bracket studied honestly: what x1.35 does when it fires, on the board and on the universe. */
export interface TargetStudy {
  slug: string;
  present: boolean;
  weight: number;
  board_rows: number;
  rows_moved: number;
  best_move: number;
  row1: { slug: string; rank: number; with_it: number };
  row12: { slug: string; rank: number; with_it: number };
  example: { slug: string; rank: number; with_it: number };
  rho_without: number;
  rho_mean_delta: number;
  rho_min_delta: number;
  rho_max_delta: number;
}

/** One weight swept against the rank correlation: the coefficient ablation. */
export interface Ablation {
  id: string;
  label: string;
  values: { value: number; rho: number }[];
}

/** One bracket of one row: its multiple, and the row's value with that bracket turned off. */
export interface RowTerm {
  id: string;
  label: string;
  factor: number;
  without: number;
  ratio: number;
}

/** One board row broken out term by term, with the farm plan's economics and verdict. */
export interface RowBreakdown {
  rank: number;
  slug: string;
  name: string;
  tvl_usd: number;
  implied_value_usd: number;
  terms: RowTerm[];
  farm_economics: FarmEconomics;
  farm_verdict: FarmVerdict;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  target: string;
  target_present: boolean;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  calibration: Calibration;
  target_study: TargetStudy;
  ablation: Ablation[];
  breakdown: RowBreakdown[];
  desk: FarmDesk;
  ledger: Ledger;
  rows: BoardRow[];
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

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocol with its age, as the formula and the farm plan read it. */
interface Aged {
  p: SnapshotProtocol;
  age: number | null;
}

/** The protocols the board ranks, strongest first, with ranks 1..n and strictly falling values. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored: Aged[] = [...chosen.values()].map((p) => ({ p, age: ageDays(snapshot.as_of, p.listed_at) }));
  const rows = scored
    .map(({ p, age }) => ({ p, age, implied: formula.impliedValue({ ...p, age_days: age }).implied }))
    .sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  let previous = Number.POSITIVE_INFINITY;
  return rows.map((r, i) => {
    // Strictly falling values: a tie is nudged by one dollar, never left equal.
    const implied = Math.max(1, Math.min(r.implied, previous - 1));
    previous = implied;
    const factors = formula.impliedValue({ ...r.p, age_days: r.age }).factors;
    return {
      rank: i + 1,
      slug: r.p.slug,
      name: r.p.name,
      category: r.p.category,
      chains: r.p.chains,
      tvl_usd: r.p.tvl_usd,
      change_7d: r.p.change_7d,
      mcap_usd: r.p.mcap_usd,
      listed_at: r.p.listed_at,
      gecko_id: r.p.gecko_id,
      symbol: r.p.symbol,
      token_status: 'pre-token' as const,
      age_days: r.age,
      implied_value_usd: implied,
      model: factors,
      farm_steps: formula.farmSteps({ ...r.p, age_days: r.age }).map(formula.stepText),
      farm_economics: formula.farmEconomics({ ...r.p, age_days: r.age }),
      farm_verdict: formula.farmVerdict({ ...r.p, age_days: r.age }),
      farm_desk: formula.deskVerdict({ ...r.p, age_days: r.age }, {}),
    };
  });
}

// ---------------------------------------------------------------- calibration

/** Average ranks, ties sharing their mean rank. */
function ranks(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[order[k]![1]] = rank;
    i = j + 1;
  }
  return out;
}

/** Spearman's rank correlation: the model's rank order against the market's. */
export function spearman(a: number[], b: number[]): number {
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  const ma = ra.reduce((s, x) => s + x, 0) / n;
  const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const x = ra[i]! - ma;
    const y = rb[i]! - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return num / Math.sqrt(da * db);
}

/** The seeds of the held-out check's splits: fixed, so every run draws the same ones. */
const SEEDS = [20261115, 20261114, 7, 11, 23];

/** The seeded shuffle: a 32-bit LCG so the placebo is the same on every run. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The 95th percentile of a sorted list. */
function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
}

/**
 * The calibration refitted on a set of tokenised protocols: the TVL line and the category priors,
 * by the same fit tools/calibrate.mjs checks the frozen constants with. The held-out check uses it
 * to score protocols it never saw.
 */
function fitCalibration(universe: SnapshotProtocol[]): { at: (tvl: number) => number; prior: (category: string | null) => number } {
  const ratio = (p: SnapshotProtocol) => Math.log((p.mcap_usd as number) / p.tvl_usd);
  const sorted = universe.map(ratio).sort((a, b) => a - b);
  const globalMed = sorted[Math.floor(sorted.length / 2)]!;
  const K = 5;
  const byCategory = new Map<string, number[]>();
  for (const p of universe) {
    const key = p.category ?? '';
    if (!byCategory.has(key)) byCategory.set(key, []);
    (byCategory.get(key) as number[]).push(ratio(p));
  }
  const xs = universe.map((p) => Math.log10(p.tvl_usd));
  const ys = universe.map((p) => Math.log10((p.mcap_usd as number) / p.tvl_usd));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const intercept = my - slope * mx;
  return {
    at: (tvl) => Math.pow(10, intercept + slope * Math.log10(tvl)),
    prior: (category) => {
      const list = byCategory.get(category ?? '') ?? [];
      if (list.length === 0) return Math.exp(globalMed);
      const med = list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)]!;
      return Math.exp((list.length * med + K * globalMed) / (list.length + K));
    },
  };
}

/**
 * The held-out check: the calibration is fit on one half of the tokenised protocols and scored on
 * the other, in both directions. `rho_in` scores the test half with the shipped constants (which
 * saw it), `rho_out` with the half's own fit (which did not), then `rho_line` (the TVL line only),
 * `rho_prior` (the category prior only) and `rho_tvl` (TVL alone). A held-out rho close to the
 * in-sample one is the calibration generalising, not memorising.
 */
export function heldOut(snapshot: Snapshot): Holdout {
  const universe = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .map((p) => ({ ...p, age_days: ageDays(snapshot.as_of, p.listed_at) }));
  // One split is noisy at 128 protocols, so the check repeats over several seeds and reports every fold.
  const folds: HoldoutFold[] = SEEDS.flatMap((seed) => {
    const order = shuffle(universe.map((_, i) => i), seeded(seed));
    const half = Math.floor(order.length / 2);
    const halves = [order.slice(0, half), order.slice(half)];
    return halves.map((_, k) => {
    const fitIdx = halves[k]!;
    const testIdx = halves[1 - k]!;
    const fit = fitCalibration(fitIdx.map((i) => universe[i]!));
    const test = testIdx.map((i) => universe[i]!);
    const mcap = test.map((p) => p.mcap_usd as number);
    const brackets = (p: SnapshotProtocol) => formula.growthMultiple(p.change_7d) * formula.ageMultiple(p.age_days);
    const full = test.map((p) => Math.max(1, Math.round(p.tvl_usd * fit.at(p.tvl_usd) * fit.prior(p.category) * brackets(p))));
    const line = test.map((p) => Math.max(1, Math.round(p.tvl_usd * fit.at(p.tvl_usd) * brackets(p))));
    const prior = test.map((p) => Math.max(1, Math.round(p.tvl_usd * fit.prior(p.category) * brackets(p))));
    const inside = test.map((p) => formula.impliedValue(p, { target: false }).implied);
    return {
      fit: fitIdx.length,
      test: testIdx.length,
      rho_in: round4(spearman(inside, mcap)),
      rho_out: round4(spearman(full, mcap)),
      rho_line: round4(spearman(line, mcap)),
      rho_prior: round4(spearman(prior, mcap)),
      rho_tvl: round4(spearman(test.map((p) => p.tvl_usd), mcap)),
      };
    });
  });
  const mean = (pick: (f: HoldoutFold) => number) => round4(folds.reduce((s, f) => s + pick(f), 0) / folds.length);
  const span = (pick: (f: HoldoutFold) => number) => [round4(Math.min(...folds.map(pick))), round4(Math.max(...folds.map(pick)))] as const;
  const [outMin, outMax] = span((f) => f.rho_out);
  const [tvlMin, tvlMax] = span((f) => f.rho_tvl);
  return {
    folds,
    rho_in_mean: mean((f) => f.rho_in),
    rho_out_mean: mean((f) => f.rho_out),
    rho_line_mean: mean((f) => f.rho_line),
    rho_prior_mean: mean((f) => f.rho_prior),
    rho_tvl_mean: mean((f) => f.rho_tvl),
    rho_out_min: outMin,
    rho_out_max: outMax,
    rho_tvl_min: tvlMin,
    rho_tvl_max: tvlMax,
    line_wins: folds.filter((f) => f.rho_line > f.rho_tvl).length,
    prior_wins: folds.filter((f) => f.rho_prior > f.rho_tvl).length,
    splits: folds.length,
  };
}

/**
 * The model's honest numbers, recomputed from the snapshot: its rank correlation with market cap on
 * the tokenised protocols, each bracket's contribution, and two placebos (shuffled market caps, and
 * shuffled category labels) so a reader can see what the model would score by chance.
 */
export function calibration(snapshot: Snapshot): Calibration {
  const universe = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const mcap = universe.map((p) => p.mcap_usd as number);
  const aged = universe.map((p) => ({ ...p, age_days: ageDays(snapshot.as_of, p.listed_at) }));
  const score = (rows: typeof aged, opts: Record<string, boolean> = {}) =>
    rows.map((p) => formula.impliedValue(p, opts).implied);
  const full = score(aged);
  const term = (id: string, label: string): TermCheck => ({
    id,
    label,
    without: round4(spearman(score(aged, { [id]: false }), mcap)),
    with_it: round4(spearman(full, mcap)),
  });
  const random = seeded(20261114);
  const capPlacebo: number[] = [];
  const labelPlacebo: number[] = [];
  for (let k = 0; k < 400; k++) {
    capPlacebo.push(spearman(full, shuffle(mcap, random)));
    // The category-label placebo: the market caps stay, the category labels are shuffled.
    const labels = shuffle(universe.map((p) => p.category), random);
    labelPlacebo.push(
      spearman(
        universe.map((p, i) => formula.impliedValue({ ...p, category: labels[i]!, age_days: aged[i]!.age_days }, { growth: false, age: false }).implied),
        mcap,
      ),
    );
  }
  capPlacebo.sort((a, b) => a - b);
  labelPlacebo.sort((a, b) => a - b);
  return {
    universe: universe.length,
    spearman: round4(spearman(full, mcap)),
    tvl_only: round4(spearman(universe.map((p) => p.tvl_usd), mcap)),
    placebo_mean: round4(capPlacebo.reduce((s, x) => s + x, 0) / capPlacebo.length),
    placebo_p95: round4(percentile(capPlacebo, 0.95)),
    category_placebo_mean: round4(labelPlacebo.reduce((s, x) => s + x, 0) / labelPlacebo.length),
    category_placebo_p95: round4(percentile(labelPlacebo, 0.95)),
    holdout: heldOut(snapshot),
    terms: [
      term('tvl', 'TVL bracket'),
      term('category', 'Category prior'),
      term('growth', 'Growth bracket'),
      term('age', 'Age bracket'),
    ],
  };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Ranks of a list of rows by value, strongest first, a slug breaking a tie. */
function rankByValue(rows: { slug: string; value: number }[]): Map<string, number> {
  const order = rows.slice().sort((a, b) => b.value - a.value || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return new Map(order.map((r, i) => [r.slug, i + 1]));
}

/**
 * What the target bracket does when it fires: x1.35 on one row. On the board it shows how many
 * rows change rank (a prior that reorders the board), and on the tokenised universe how much rank
 * correlation it would add if one real protocol carried it (an honest check that it is a stated
 * prior, not a fitted edge). The target's own row is reported, never hidden.
 */
export function targetStudy(snapshot: Snapshot, board: BoardRow[]): TargetStudy {
  const slug = formula.TARGET_SLUG;
  const weight = formula.TARGET_WEIGHT;
  const value = (p: SnapshotProtocol, extra: { slug?: string } = {}): number =>
    formula.impliedValue({ ...p, slug: extra.slug ?? p.slug, age_days: ageDays(snapshot.as_of, p.listed_at) }, { target: false }).implied;
  const base = board.map((r) => ({ slug: r.slug, value: value(r) }));
  const baseRank = rankByValue(base);
  const moves = board.map((r) => {
    const withRank = rankByValue(base.map((x) => (x.slug === r.slug ? { slug: x.slug, value: Math.round(x.value * weight) } : x)));
    const rank = baseRank.get(r.slug) as number;
    const withIt = withRank.get(r.slug) as number;
    return { slug: r.slug, rank, withIt, move: rank - withIt };
  });
  const best = moves.reduce((a, b) => (b.move > a.move ? b : a), moves[0]!);

  const universe = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const mcap = universe.map((p) => p.mcap_usd as number);
  const baseValues = universe.map((p) => value(p));
  const rhoWithout = spearman(baseValues, mcap);
  const deltas = universe.map((p, i) => spearman(baseValues.map((v, j) => (j === i ? Math.round(v * weight) : v)), mcap) - rhoWithout);
  const pick = (m: { slug: string; rank: number; withIt: number }) => ({ slug: m.slug, rank: m.rank, with_it: m.withIt });
  const at = (rank: number) => pick(moves.find((m) => m.rank === rank) ?? moves[0]!);
  return {
    slug,
    present: snapshot.protocols.some((p) => p.slug === slug),
    weight,
    board_rows: board.length,
    rows_moved: moves.filter((m) => m.move !== 0).length,
    best_move: best.move,
    row1: at(1),
    row12: at(12),
    example: pick(best),
    rho_without: round4(rhoWithout),
    rho_mean_delta: round4(deltas.reduce((s, x) => s + x, 0) / deltas.length),
    rho_min_delta: round4(Math.min(...deltas)),
    rho_max_delta: round4(Math.max(...deltas)),
  };
}

/** The coefficient ablation: each stated weight swept against the rank correlation. */
export function ablation(snapshot: Snapshot): Ablation[] {
  const universe = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0).map((p) => ({ ...p, age_days: ageDays(snapshot.as_of, p.listed_at) }));
  const mcap = universe.map((p) => p.mcap_usd as number);
  const rho = (opts: Record<string, boolean | number>) => round4(spearman(universe.map((p) => formula.impliedValue(p, { target: false, ...opts }).implied), mcap));
  return [
    { id: 'growth_weight', label: 'Growth weight', values: [0, formula.GROWTH_WEIGHT, 0.5, 1].map((w) => ({ value: w, rho: rho({ growth_weight: w }) })) },
    { id: 'age_weight', label: 'Age weight', values: [0, formula.AGE_WEIGHT, 1, 2].map((w) => ({ value: w, rho: rho({ age_weight: w }) })) },
  ];
}

/** The board's rows at BREAKDOWN_RANKS, term by term: each bracket's multiple and the row without it. */
export function breakdown(snapshot: Snapshot, board: BoardRow[]): RowBreakdown[] {
  return board
    .filter((r) => BREAKDOWN_RANKS.includes(r.rank))
    .map((r) => {
      const p = { ...r, age_days: ageDays(snapshot.as_of, r.listed_at) };
      const full = formula.impliedValue(p);
      const labels: [keyof Factors, string][] = [
        ['tvl', 'TVL bracket'],
        ['category', 'Category prior'],
        ['growth', 'Growth bracket'],
        ['age', 'Age bracket'],
      ];
      return {
        rank: r.rank,
        slug: r.slug,
        name: r.name,
        tvl_usd: r.tvl_usd,
        implied_value_usd: r.implied_value_usd,
        terms: labels.map(([id, label]) => {
          const without = formula.impliedValue(p, { [id]: false }).implied;
          return { id: id as string, label, factor: full.factors[id], without, ratio: round4(without / full.implied) };
        }),
        farm_economics: formula.farmEconomics(p),
        farm_verdict: formula.farmVerdict(p),
      };
    });
}

/** The desk's levers, in order: the capital notch and the hold a reader can pick. */
export const DESK_CAPITAL = [50, 100, 150, 250];
export const DESK_HOLD = [15, 30, 45, 60, 90];
/** The row the desk opens on: a mid-board row, the page's default too. */
export const EXAMPLE_ROW = 11;

/**
 * The farm desk: every row at the desk's starting levers (its own), the totals, the tier counts and
 * the day table. Day 0 is every row's deposit; a day's sums are over the rows that still run on it,
 * so the table can be read as the whole desk summed day by day.
 */
export function farmDesk(board: BoardRow[], opts: { capital?: number; hold?: number } = {}): FarmDesk {
  const rows: DeskRow[] = board.map((r) => {
    const p = { ...r, age_days: r.age_days };
    return {
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      implied_value_usd: r.implied_value_usd,
      verdict: formula.deskVerdict(p, opts),
    };
  });
  const startRow = rows[Math.min(EXAMPLE_ROW, rows.length - 1)];
  const schedules = board.map((r) => formula.deskDays({ ...r, age_days: r.age_days }, opts));
  const sum = (pick: (r: DeskRow) => number) => Math.round(rows.reduce((s, r) => s + pick(r), 0) * 100) / 100;
  const claim = sum((r) => r.verdict.claim_usd);
  const gas = sum((r) => r.verdict.gas_usd);
  const hours = sum((r) => r.verdict.hours);
  const net = Math.round((claim - gas) * 100) / 100;
  const ratio = Math.round((gas > 0 ? claim / gas : 0) * 100) / 100;
  const longest = Math.max(...schedules.map((s) => s.length));
  const days: FarmDesk['days'] = [];
  for (let d = 0; d < longest; d++) {
    const live = schedules.filter((s) => s[d] !== undefined).map((s) => s[d]!);
    const round2 = (x: number) => Math.round(x * 100) / 100;
    days.push({
      day: d,
      week: Math.floor(d / 7) + 1,
      rows: live.length,
      claim_cum_usd: round2(live.reduce((s, x) => s + x.claim_cum_usd, 0)),
      gas_cum_usd: round2(live.reduce((s, x) => s + x.gas_cum_usd, 0)),
      net_cum_usd: round2(live.reduce((s, x) => s + x.net_cum_usd, 0)),
    });
  }
  const first = rows[0]?.verdict;
  return {
    levers: { capital_usd: DESK_CAPITAL, hold_days: DESK_HOLD, multiple_cap: formula.FARM_MULTIPLE_CAP },
    start: { capital_usd: opts.capital ?? startRow?.verdict.capital_usd ?? DESK_CAPITAL[0]!, hold_days: opts.hold ?? startRow?.verdict.hold_days ?? DESK_HOLD[1]! },
    rows,
    example: (() => {
      const i = Math.min(EXAMPLE_ROW, rows.length - 1);
      const r = rows[i];
      return r ? { rank: r.rank, slug: r.slug, days: schedules[i] ?? [] } : { rank: 0, slug: '', days: [] };
    })(),
    totals: {
      ...(first ?? { capital_usd: 0, hold_days: 0, weeks: 0, claim_multiple: 0, claim_usd: 0, gas_usd: 0, net_usd: 0, hours: 0, net_per_hour: 0, ratio: 0, tier: 'skip' as const }),
      capital_usd: sum((r) => r.verdict.capital_usd),
      claim_usd: claim,
      gas_usd: gas,
      net_usd: net,
      hours: Math.round(hours * 100) / 100,
      net_per_hour: hours > 0 ? Math.round((net / hours) * 100) / 100 : 0,
      ratio,
      tier: ratio >= 1 ? 'worth' : ratio >= 0.5 ? 'thin' : 'skip',
      rows: rows.length,
    },
    by_tier: {
      worth: rows.filter((r) => r.verdict.tier === 'worth').length,
      thin: rows.filter((r) => r.verdict.tier === 'thin').length,
      skip: rows.filter((r) => r.verdict.tier === 'skip').length,
    },
    days,
  };
}

/** The desk's day table as CSV: one line a day, the desk's sums. */
export function deskCsv(desk: FarmDesk): string {
  return formula.csv(['day', 'week', 'rows', 'claim_cum_usd', 'gas_cum_usd', 'net_cum_usd'],
    desk.days.map((d) => [d.day, d.week, d.rows, d.claim_cum_usd, d.gas_cum_usd, d.net_cum_usd]));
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

/** Every protocol in the snapshot, accounted for exactly once: the board, the live view, or a reason. */
export function ledger(snapshot: Snapshot, board: BoardRow[]): Ledger {
  const rank = new Map(board.map((r) => [r.slug, r.rank]));
  const rows: LedgerRow[] = snapshot.protocols.map((p) => {
    // The board is checked first: a watchlist slug is ranked whatever its record says.
    const disposition: LedgerDisposition = rank.has(p.slug)
      ? 'board'
      : p.category === 'CEX'
        ? 'cex'
        : VERSIONED.test(p.name)
          ? 'versioned'
          : !isPreToken(p)
            ? 'live'
            : p.tvl_usd >= snapshot.floor_usd
              ? 'above-floor'
              : 'early-cap';
    return {
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      disposition,
      rank: rank.get(p.slug) ?? null,
    };
  });
  const count = (id: LedgerDisposition): number => rows.filter((r) => r.disposition === id).length;
  const counts: LedgerCount[] = [
    { id: 'board', label: 'on the board', count: count('board'), note: `every watchlist slug and the ${EARLY_ROWS} early rows under the floor, by TVL, scored and ranked` },
    { id: 'live', label: 'live token', count: count('live'), note: `the token already trades, so the market\u2019s own market cap is its value, not the model\u2019s: the Live token view lists the top ${LIVE_ROWS} by market cap` },
    { id: 'early-cap', label: 'past the early cap', count: count('early-cap'), note: `pre-token and under the floor, but past the ${EARLY_ROWS} the early radar carries: the rest of that band, by TVL` },
    { id: 'above-floor', label: 'above the floor', count: count('above-floor'), note: `pre-token, at or above the $${Math.round(snapshot.floor_usd / 1e6)}M floor and off the watchlist: the early radar is only below the floor` },
    { id: 'cex', label: 'exchange', count: count('cex'), note: 'a centralised exchange entry: not a protocol to farm' },
    { id: 'versioned', label: 'versioned pool', count: count('versioned'), note: 'a release or pool of another protocol: it is ranked through its parent, never twice' },
  ];
  const accounted = counts.reduce((s, c) => s + c.count, 0);
  return { universe: snapshot.protocols.length, counts, rows, accounted, complete: accounted === snapshot.protocols.length && rows.length === snapshot.protocols.length };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const target = formula.TARGET_SLUG;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    target,
    target_present: snapshot.protocols.some((p) => p.slug === target),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    calibration: calibration(snapshot),
    target_study: targetStudy(snapshot, board),
    ablation: ablation(snapshot),
    breakdown: breakdown(snapshot, board),
    desk: farmDesk(board),
    ledger: ledger(snapshot, board),
    rows: board,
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
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared value, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the gate's 100`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  const rows = radar.rows.map((r) => ({
    r: r.rank,
    s: r.slug,
    n: r.name,
    c: r.category,
    ch: r.chains,
    t: r.tvl_usd,
    g: r.change_7d,
    a: r.age_days,
    i: r.implied_value_usd,
    f: { tv: round4(r.model.tvl), ca: round4(r.model.category), gr: round4(r.model.growth), ag: round4(r.model.age), ta: round4(r.model.target) },
    fe: { cap: r.farm_economics.capital_usd, hold: r.farm_economics.hold_days, wk: r.farm_economics.weeks, gas: r.farm_economics.gas_usd, out: r.farm_economics.outlay_usd }
  }));
  const data = {
    as_of: radar.as_of,
    source: radar.source,
    floor_usd: radar.floor_usd,
    model_version: radar.model_version,
    target: radar.target,
    target_present: radar.target_present,
    watchlist_size: radar.watchlist_size,
    board_size: radar.board_size,
    early_size: radar.early_size,
    live_size: radar.live_size,
    calibration: radar.calibration,
    target_study: radar.target_study,
    ablation: radar.ablation,
    breakdown: radar.breakdown,
    desk: { levers: radar.desk.levers, start: radar.desk.start, totals: radar.desk.totals, by_tier: radar.desk.by_tier, example: radar.desk.example, days: radar.desk.days },
    ledger: {
      universe: radar.ledger.universe,
      accounted: radar.ledger.accounted,
      complete: radar.ledger.complete,
      counts: radar.ledger.counts.map((c) => [c.id, c.label, c.count, c.note]),
      rows: radar.ledger.rows.map((r) => [r.slug, r.name, r.category ?? '', r.tvl_usd, r.mcap_usd, r.disposition, r.rank])
    },
    rows,
    live: radar.live
  };
  return `window.RADAR=${JSON.stringify(data)};\n`;
}
