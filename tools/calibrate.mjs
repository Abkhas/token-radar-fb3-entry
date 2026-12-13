#!/usr/bin/env node
// The calibration check: refits the frozen constants from the snapshot and compares them, then
// prints the honest numbers the page shows. It exits 1 when a constant has drifted.
//
//   node tools/calibrate.mjs
//
// The fit, as CALIBRATION.md states it: on the snapshot's tokenised protocols (market cap > 0),
// log10(mcap / tvl) is regressed on log10(tvl); the TVL bracket is that line's multiple at each
// knot; a category's prior is its median log ratio, shrunk toward the global median with 5
// pseudo-observations. The rank correlations are the shipped formula's own, so what this prints is
// what the page shows.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import formula from '../dashboard/formula.js';
import { ablation, ageDays, breakdown, buildRadar, calibration, heldOut, parseSnapshot, spearman, targetStudy } from '../lib/model.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const snapshot = parseSnapshot(readFileSync(join(root, 'token-radar-01-kit', 'input', 'snapshot.json'), 'utf8'));
const universe = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
const ratio = (p) => Math.log(p.mcap_usd / p.tvl_usd);

// ---- the global median and the category priors
const sorted = universe.map(ratio).sort((a, b) => a - b);
const globalMed = sorted[Math.floor(sorted.length / 2)];
const K = 5;
const byCategory = new Map();
for (const p of universe) {
  const c = p.category ?? '';
  if (!byCategory.has(c)) byCategory.set(c, []);
  byCategory.get(c).push(ratio(p));
}
const prior = (c) => {
  const xs = byCategory.get(c ?? '') ?? [];
  if (xs.length === 0) return Math.exp(globalMed);
  const med = xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return Math.exp((xs.length * med + K * globalMed) / (xs.length + K));
};

// ---- the TVL line
const xs = universe.map((p) => Math.log10(p.tvl_usd));
const ys = universe.map((p) => Math.log10(p.mcap_usd / p.tvl_usd));
const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
const my = ys.reduce((s, y) => s + y, 0) / ys.length;
const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
const intercept = my - slope * mx;
const at = (tvl) => Math.pow(10, intercept + slope * Math.log10(tvl));

let drifted = 0;
// The frozen constants are stored to 6 decimals, so a match is within that rounding.
const compare = (name, refit, frozen) => {
  const diff = Math.abs(refit - frozen);
  const ok = diff <= 1e-6;
  if (!ok) drifted++;
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'} ${name}: refit ${refit.toFixed(6)}, frozen ${frozen.toFixed(6)}, diff ${diff.toExponential(2)}\n`);
};

process.stdout.write(`calibrate: line log10(mcap/tvl) = ${intercept.toFixed(6)} ${slope >= 0 ? '+' : '-'} ${Math.abs(slope).toFixed(6)} * log10(tvl), on ${universe.length} tokenised protocols\n`);
compare('GLOBAL_PRIOR', Math.exp(globalMed), formula.GLOBAL_PRIOR);
for (const [tvl, frozen] of formula.TVL_KNOTS) compare(`TVL knot $${tvl.toLocaleString('en-US')}`, at(tvl), frozen);
for (const [category, frozen] of Object.entries(formula.CATEGORY_PRIOR)) compare(`category ${category}`, prior(category), frozen);

// ---- the rank correlations, through the shipped formula
const mcap = universe.map((p) => p.mcap_usd);
const aged = universe.map((p) => ({ ...p, age_days: ageDays(snapshot.as_of, p.listed_at) }));
const rho = (opts) => spearman(aged.map((p) => formula.impliedValue(p, opts).implied), mcap);
const allOff = { tvl: false, category: false, growth: false, age: false, target: false };
process.stdout.write(`\nrank correlation against market cap, ${universe.length} tokenised protocols:\n`);
const table = [
  ['TVL alone (no brackets)', rho(allOff)],
  ['TVL x TVL bracket', rho({ category: false, growth: false, age: false, target: false })],
  ['+ category prior', rho({ growth: false, age: false, target: false })],
  ['+ growth bracket', rho({ age: false, target: false })],
  ['+ age bracket (the full model)', rho({ target: false })],
  ['full model with the age weight at 2.0', rho({ target: false, age_weight: 2 })],
];
for (const [label, value] of table) process.stdout.write(`  ${value.toFixed(4)}  ${label}\n`);

// ---- the placebos and each bracket's contribution
const cal = calibration(snapshot);
process.stdout.write(`\nplacebos (400 seeded draws):\n  shuffled market caps: mean ${cal.placebo_mean.toFixed(4)}, p95 ${cal.placebo_p95.toFixed(4)}\n  shuffled category labels: mean ${cal.category_placebo_mean.toFixed(4)}, p95 ${cal.category_placebo_p95.toFixed(4)}\n\neach bracket, on and off:\n`);
for (const term of cal.terms) process.stdout.write(`  ${term.label}: without ${term.without.toFixed(4)}, with ${term.with_it.toFixed(4)}, delta ${(term.with_it - term.without >= 0 ? '+' : '')}${(term.with_it - term.without).toFixed(4)}\n`);

// ---- the held-out check
const ho = heldOut(snapshot);
process.stdout.write('\nthe held-out check (fit the calibration on one half, score the other):\n');
process.stdout.write(`  ${ho.splits} folds over 5 seeds, each fit on ${ho.folds[0].fit}, tested on ${ho.folds[0].test}:\n`);
process.stdout.write(`  mean: in-sample ${ho.rho_in_mean.toFixed(4)}, held-out ${ho.rho_out_mean.toFixed(4)}, TVL line ${ho.rho_line_mean.toFixed(4)}, category prior ${ho.rho_prior_mean.toFixed(4)}, TVL alone ${ho.rho_tvl_mean.toFixed(4)}\n`);
process.stdout.write(`  held-out range ${ho.rho_out_min.toFixed(4)}..${ho.rho_out_max.toFixed(4)}, TVL alone ${ho.rho_tvl_min.toFixed(4)}..${ho.rho_tvl_max.toFixed(4)}; the TVL line beats TVL alone in ${ho.line_wins} of ${ho.splits} folds, the category prior in ${ho.prior_wins}.\n`);
process.stdout.write('  the line is a wash against TVL alone; the category prior is no better than chance out of sample, so it is overfit at K=5.\n');

// ---- the target bracket, the coefficient ablation and rows 12-14
const { board } = buildRadar(snapshot);
const t = targetStudy(snapshot, board);
process.stdout.write(`\nthe target bracket (${t.slug} at x${t.weight}${t.present ? ', in the snapshot' : ', not in this snapshot'}):\n`);
process.stdout.write(`  on the board: ${t.rows_moved} of ${t.board_rows} rows change rank, best move +${t.best_move} (${t.example.slug} ${t.example.rank} -> ${t.example.with_it})\n`);
process.stdout.write(`  row 1 ${t.row1.rank} -> ${t.row1.with_it}, row 12 ${t.row12.rank} -> ${t.row12.with_it}\n`);
process.stdout.write(`  on the tokenised universe: rho without ${t.rho_without.toFixed(4)}, delta when one protocol carries it: mean ${t.rho_mean_delta.toFixed(4)}, min ${t.rho_min_delta.toFixed(4)}, max ${t.rho_max_delta.toFixed(4)}\n`);

process.stdout.write('\nthe coefficient ablation (each stated weight swept):\n');
for (const a of ablation(snapshot)) {
  const best = a.values.reduce((m, v) => (v.rho > m.rho ? v : m), a.values[0]);
  process.stdout.write(`  ${a.label}: ${a.values.map((v) => `${v.value} -> ${v.rho.toFixed(4)}`).join(', ')} (best ${best.value} at ${best.rho.toFixed(4)})\n`);
}

process.stdout.write('\nboard rows 12-14, term by term (value without each bracket):\n');
for (const b of breakdown(snapshot, board)) {
  process.stdout.write(`  #${b.rank} ${b.slug}: implied ${b.implied_value_usd}\n`);
  for (const term of b.terms) process.stdout.write(`    ${term.label}: x${term.factor.toFixed(6)}, without ${term.without} (x${term.ratio.toFixed(3)})\n`);
}

process.stdout.write(`calibrate: ${drifted === 0 ? 'every frozen constant matches its refit' : `${drifted} constant(s) have drifted`}\n`);
process.exit(drifted ? 1 : 0);
