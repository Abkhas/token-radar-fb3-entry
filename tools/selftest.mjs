#!/usr/bin/env node
// The model's self-test: it proves the properties the entry claims, on a synthetic snapshot and on
// the real one. It needs no network and no sealed kit.
//
//   node tools/selftest.mjs                       # the real snapshot at token-radar-01-kit/input/
//   node tools/selftest.mjs --input path/to/snapshot.json
//
// It checks: the brackets' shape and clamps; the target bracket fires for plntky and only plntky; the
// page and the board agree on every row; ranks, order, coverage and strict falling values; the tie
// nudge; the board's refusals (one shared value, a missing watchlist slug); the farm plan's count,
// length, fork check and ghost-token check; data.js as JSON; and the calibration's range.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import formula from '../dashboard/formula.js';
import { boardIssue, BREAKDOWN_RANKS, buildRadar, dataScript, deskCsv, GLANCE_ROWS, parseSnapshot } from '../lib/model.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 && at + 1 < process.argv.length ? process.argv[at + 1] : fallback;
};

let passed = 0;
let failed = 0;
function t(name, ok, detail) {
  process.stdout.write(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}\n`);
  if (ok) passed++;
  else failed++;
}
const p = (slug, tvl, extra = {}) => ({
  slug,
  name: slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
  category: 'Dexs',
  chains: ['Ethereum', 'Base'],
  tvl_usd: tvl,
  change_7d: 0,
  mcap_usd: null,
  listed_at: '2024-01-01',
  gecko_id: null,
  symbol: null,
  ...extra,
});

// ---- the brackets
t('TVL bracket falls with TVL', formula.tvlMultiple(5e6) > formula.tvlMultiple(1e8) && formula.tvlMultiple(1e8) > formula.tvlMultiple(1e10),
  `${formula.tvlMultiple(5e6).toFixed(3)} > ${formula.tvlMultiple(1e8).toFixed(3)} > ${formula.tvlMultiple(1e10).toFixed(3)}`);
t('TVL bracket is flat outside the knots', Math.abs(formula.tvlMultiple(1e6) - formula.tvlMultiple(5e6)) < 1e-12 && Math.abs(formula.tvlMultiple(5e10) - formula.tvlMultiple(1e10)) < 1e-12, 'below the first knot, above the last');
t('TVL bracket never returns a non-positive multiple', formula.tvlMultiple(1) > 0 && formula.tvlMultiple(0) === 1, 'tvl 0 gets 1');
t('category bracket is positive and finite', Object.values(formula.CATEGORY_PRIOR).every((v) => isFinite(v) && v > 0), `${Object.keys(formula.CATEGORY_PRIOR).length} categories`);
t('an unknown category gets the global prior', formula.categoryMultiple('Not A Category') === formula.GLOBAL_PRIOR && formula.categoryMultiple(null) === formula.GLOBAL_PRIOR, formula.GLOBAL_PRIOR.toFixed(6));
t('growth bracket clamps', formula.growthMultiple(-100) === 1 + formula.GROWTH_FLOOR / 100 * formula.GROWTH_WEIGHT && formula.growthMultiple(1000) === 1 + formula.GROWTH_CAP / 100 * formula.GROWTH_WEIGHT, `floor ${formula.growthMultiple(-100).toFixed(3)}, cap ${formula.growthMultiple(1000).toFixed(3)}`);
t('growth bracket ignores a null change', formula.growthMultiple(null) === 1, 'null gets 1');
t('age bracket sits at 1 at half its horizon', Math.abs(formula.ageMultiple(formula.AGE_DAYS / 2) - 1) < 1e-12, `age ${formula.AGE_DAYS / 2}d`);
t('age bracket is bounded by its weight', formula.ageMultiple(0) >= 1 - 0.1 * formula.AGE_WEIGHT && formula.ageMultiple(1e6) <= 1 + 0.1 * formula.AGE_WEIGHT, `[${formula.ageMultiple(0).toFixed(3)}, ${formula.ageMultiple(1e6).toFixed(3)}]`);

// ---- the target bracket
const plain = formula.impliedValue(p('some-protocol', 1e7));
const target = formula.impliedValue(p(formula.TARGET_SLUG, 1e7));
t('the target bracket fires for plntky and only it', target.factors.target === formula.TARGET_WEIGHT && plain.factors.target === 1 && target.implied > plain.implied,
  `plntky x${formula.TARGET_WEIGHT}, others x1`);
t('the target bracket is off when asked off', formula.factors(p(formula.TARGET_SLUG), { target: false }).target === 1, 'opts.target false');

// ---- the real snapshot
const snapshot = parseSnapshot(readFileSync(arg('input', join(root, 'token-radar-01-kit', 'input', 'snapshot.json')), 'utf8'));
const { board, radar } = buildRadar(snapshot);
t('the board is 200 rows on this snapshot', board.length === 200, `${board.length}`);
t('ranks are 1..N', board.every((r, i) => r.rank === i + 1), `${board.length} rows`);
t('implied values strictly fall', board.every((r, i) => i === 0 || r.implied_value_usd < board[i - 1].implied_value_usd), 'checked every row');
t('the watchlist is covered', snapshot.watchlist.every((s) => board.some((r) => r.slug === s)), `${snapshot.watchlist.length} slugs`);
t('no board row records a token', board.every((r) => r.gecko_id === null && r.symbol === null && r.mcap_usd === null), 'gecko id, symbol and mcap all null');
t('the page and the board agree on every row', board.every((r) => formula.impliedValue({ slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: r.age_days }).implied === r.implied_value_usd), `${board.length} rows recomputed`);
t('the board passes its own issue check', boardIssue(board, snapshot) === null, boardIssue(board, snapshot) ?? 'no issue');
t('the public target is absent here and the page says so', radar.target_present === false && radar.target === 'plntky', 'plntky is not in the snapshot');
t('each farm plan has 3..12 steps within 20..600 characters', board.every((r) => r.farm_steps.length >= 3 && r.farm_steps.length <= 12 && r.farm_steps.every((s) => s.trim().length >= 20 && s.trim().length <= 600)), 'checked every row');
t('each farm plan carries a fork check and a ghost-token check', board.every((r) => r.farm_steps.some((s) => s.startsWith('Fork check:')) && r.farm_steps.some((s) => s.startsWith('Ghost-token check:'))), 'checked every row');
t('each farm plan states cost and time', board.every((r) => r.farm_steps.every((s) => s.includes('Cost: ') && s.includes('Time: '))), 'checked every step');

// ---- data.js
const script = dataScript(radar);
const data = JSON.parse(script.slice(script.indexOf('=') + 1, script.lastIndexOf(';')));
t('data.js is one JSON assignment', script.startsWith('window.RADAR=') && script.endsWith(';\n'), `${script.length} bytes`);
t('data.js carries the whole board', data.rows.length === board.length && data.rows[0].r === 1 && data.rows[0].s === board[0].slug, 'first row matches');
t('data.js names the target and its absence', data.target === 'plntky' && data.target_present === false, 'plntky, absent');

// ---- the calibration's numbers
const cal = radar.calibration;
const inRange = (x) => x >= -1 && x <= 1;
t('the calibration is on the tokenised protocols', cal.universe === snapshot.protocols.filter((x) => x.mcap_usd !== null && x.mcap_usd > 0).length, `${cal.universe}`);
t('every calibration number is a correlation in [-1, 1]', [cal.spearman, cal.tvl_only, cal.placebo_mean, cal.placebo_p95, cal.category_placebo_mean, cal.category_placebo_p95, ...cal.terms.flatMap((x) => [x.without, x.with_it])].every(inRange), 'all in range');
t('the model beats TVL alone', cal.spearman > cal.tvl_only, `${cal.spearman} > ${cal.tvl_only}`);
t('the model beats its shuffled placebo', cal.spearman > cal.placebo_p95, `${cal.spearman} > ${cal.placebo_p95}`);
t('the placebo is centred near zero', Math.abs(cal.placebo_mean) < 0.05, cal.placebo_mean.toFixed(4));
t('the calibration is deterministic', JSON.stringify(radar.calibration) === JSON.stringify(buildRadar(snapshot).radar.calibration), 'two runs, same numbers');

// ---- the target study, the ablation and the breakdown
const ts = radar.target_study;
t('the target study names the target and its absence', ts.slug === 'plntky' && ts.present === false && ts.weight === formula.TARGET_WEIGHT, 'plntky, absent, x1.35');
t('the target study counts the rows it reorders', ts.rows_moved > 0 && ts.rows_moved <= ts.board_rows && ts.best_move > 0, `${ts.rows_moved} of ${ts.board_rows}, best +${ts.best_move}`);
t('the target study reports the universe delta honestly', ts.rho_mean_delta >= -0.05 && ts.rho_mean_delta <= 0.05 && ts.rho_min_delta <= ts.rho_mean_delta && ts.rho_mean_delta <= ts.rho_max_delta, `mean ${ts.rho_mean_delta}, [${ts.rho_min_delta}, ${ts.rho_max_delta}]`);
t('the ablation sweeps the shipped weight and names its rho', radar.ablation.length === 2 && radar.ablation.every((a) => a.values.some((v) => v.value === formula.GROWTH_WEIGHT || v.value === formula.AGE_WEIGHT) && a.values.every((v) => v.rho >= -1 && v.rho <= 1)), 'growth and age');
t('the breakdown carries rows 12-14 with every bracket', radar.breakdown.length === BREAKDOWN_RANKS.length && radar.breakdown.every((b) => BREAKDOWN_RANKS.includes(b.rank) && b.terms.length === 4 && b.terms.every((x) => x.factor > 0 && x.without > 0)), BREAKDOWN_RANKS.join(', '));
t('each breakdown row multiplies back to its value', radar.breakdown.every((b) => { const p = board.find((r) => r.rank === b.rank); const product = b.terms.reduce((s, x) => s * x.factor, p.tvl_usd); return Math.round(product) === b.implied_value_usd; }), 'product of TVL and the brackets');
t('the glance block has its rows', board.length >= GLANCE_ROWS, `${GLANCE_ROWS} of ${board.length}`);

// ---- the held-out check and the farm economics
const ho = cal.holdout;
t('the held-out check has folds that each split the universe', ho.folds.length === ho.splits && ho.folds.length >= 2 && ho.folds.every((f) => f.fit + f.test === cal.universe) && ho.folds.every((f) => f.fit > 0 && f.test > 0), `${ho.folds.length} folds, every one ${ho.folds[0].fit}/${ho.folds[0].test}`);
t('every held-out number is a correlation in [-1, 1]', [ho.rho_in_mean, ho.rho_out_mean, ho.rho_line_mean, ho.rho_prior_mean, ho.rho_tvl_mean, ho.rho_out_min, ho.rho_out_max, ho.rho_tvl_min, ho.rho_tvl_max, ...ho.folds.flatMap((f) => [f.rho_in, f.rho_out, f.rho_line, f.rho_prior, f.rho_tvl])].every(inRange), 'all in range');
t('the held-out range and win counts add up', ho.rho_out_min <= ho.rho_out_mean && ho.rho_out_mean <= ho.rho_out_max && ho.rho_tvl_min <= ho.rho_tvl_mean && ho.rho_tvl_mean <= ho.rho_tvl_max && ho.line_wins <= ho.splits && ho.prior_wins <= ho.splits, `held-out ${ho.rho_out_min}..${ho.rho_out_max} vs TVL ${ho.rho_tvl_min}..${ho.rho_tvl_max}, line wins ${ho.line_wins}/${ho.splits}, prior wins ${ho.prior_wins}/${ho.splits}`);
t('the held-out category prior is reported, not assumed better', ho.prior_wins <= ho.splits / 2, `prior beats TVL in ${ho.prior_wins} of ${ho.splits} folds: no better than chance, and the page says so`);
t('the held-out check is deterministic', JSON.stringify(ho) === JSON.stringify(buildRadar(snapshot).radar.calibration.holdout), 'two runs, same numbers');
const econ = board.map((r) => r.farm_economics);
t('every row carries its farm economics', econ.length === board.length && econ.every((e) => e.capital_usd > 0 && e.hold_days > 0 && e.weeks === Math.ceil(e.hold_days / 7) && e.gas_usd === e.setup_gas_usd + e.weekly_gas_usd * e.weeks && e.outlay_usd === e.capital_usd + e.gas_usd), 'capital, hold, weeks, gas and outlay all add up');
t('the economics is the one the plan states', board.every((r) => r.farm_economics.capital_usd === formula.capitalFor({ tvl_usd: r.tvl_usd }) && r.farm_economics.hold_days === formula.holdDaysFor(r.age_days)), 'the same capital and hold the steps use');
const r2 = (x) => Math.round(x * 100) / 100;
t('every row carries a farm verdict that its own numbers add up to', board.every((r) => {
  const v = r.farm_verdict;
  const claim = r2(r.farm_economics.capital_usd * r.implied_value_usd / r.tvl_usd);
  const hours = r2(r.farm_economics.time_minutes / 60);
  return v.gas_usd === r.farm_economics.gas_usd && v.claim_usd === claim && v.net_usd === r2(claim - v.gas_usd) && v.hours === hours && v.net_per_hour === r2(v.net_usd / hours) && v.ratio === r2(claim / v.gas_usd) && v.tier === (v.ratio >= 1 ? 'worth' : v.ratio >= 0.5 ? 'thin' : 'skip');
}), 'claim, net, hours, net per hour, ratio and tier all recomputed');
t('the farm verdict names all three tiers where the row earns them', ['worth', 'thin', 'skip'].every((tier) => board.some((r) => r.farm_verdict.tier === tier)), board.filter((r) => r.farm_verdict.tier === 'worth').length + ' worth, ' + board.filter((r) => r.farm_verdict.tier === 'thin').length + ' thin, ' + board.filter((r) => r.farm_verdict.tier === 'skip').length + ' skip');
t('the breakdown rows carry their board row\u2019s farm economics and verdict', radar.breakdown.every((b) => { const r = board.find((x) => x.rank === b.rank); return JSON.stringify(b.farm_economics) === JSON.stringify(r.farm_economics) && JSON.stringify(b.farm_verdict) === JSON.stringify(r.farm_verdict); }), 'rows ' + BREAKDOWN_RANKS.join(', '));

// ---- the farm desk
const desk = radar.desk;
t('the desk opens on stated levers from its own list', desk.levers.capital_usd.includes(desk.start.capital_usd) && desk.levers.hold_days.includes(desk.start.hold_days), `$${desk.start.capital_usd}, ${desk.start.hold_days} days`);
t('the desk has a row for every board row, in rank order', desk.rows.length === board.length && desk.rows.every((r, i) => r.rank === i + 1 && r.slug === board[i].slug), `${desk.rows.length} rows`);
t('the desk opens on the example row', desk.example.rank === desk.rows[11].rank && desk.example.slug === desk.rows[11].slug && desk.example.days.length === desk.start.hold_days + 1, `row ${desk.example.rank}, ${desk.example.days.length} days`);
t('every desk row\u2019s verdict is the formula at the desk\u2019s levers', desk.rows.every((r) => JSON.stringify(r.verdict) === JSON.stringify(formula.deskVerdict({ slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl_usd, change_7d: board.find((b) => b.slug === r.slug).change_7d, age_days: board.find((b) => b.slug === r.slug).age_days }, desk.start))), 'recomputed every row');
t('the board\u2019s verdict is the desk at the row\u2019s own levers', board.every((r) => {
  const v = formula.deskVerdict({ ...r }, {});
  const b = r.farm_verdict;
  return b.claim_usd === v.claim_usd && b.gas_usd === v.gas_usd && b.net_usd === v.net_usd && b.hours === v.hours && b.net_per_hour === v.net_per_hour && b.ratio === v.ratio && b.tier === v.tier;
}), 'claim, gas, net, hours, net per hour, ratio and tier');
const days = desk.example.days;
t('the day table runs 0..hold, one line a day', days.every((d, i) => d.day === i) && days[0].day === 0 && days[days.length - 1].day === desk.start.hold_days, `${days.length} days`);
t('the day table deposits on day 0 and withdraws on the last day', days[0].action === 'deposit' && days[days.length - 1].action === 'withdraw', days[0].action + ' .. ' + days[days.length - 1].action);
t('every weekly gas charge lands on a week boundary or the withdraw', days.every((d) => d.gas_usd === 0 || d.day === 0 || d.day % 7 === 0 || d.day === desk.start.hold_days), 'day 0, days 7k and the last day');
t('the day table\u2019s gas adds up to its verdict', days[days.length - 1].gas_cum_usd === desk.rows[11].verdict.gas_usd, `$${days[days.length - 1].gas_cum_usd} = $${desk.rows[11].verdict.gas_usd}`);
t('the claim rises every day and ends at the verdict', days.every((d, i) => i === 0 || d.claim_cum_usd >= days[i - 1].claim_cum_usd) && Math.abs(days[days.length - 1].claim_cum_usd - desk.rows[11].verdict.claim_usd) <= 0.01, `ends ${days[days.length - 1].claim_cum_usd}`);
t('the day table\u2019s net is the claim minus the gas every day', days.every((d) => Math.abs(d.net_cum_usd - (d.claim_cum_usd - d.gas_cum_usd)) <= 0.01), 'checked every day');
t('the desk totals add up over its rows', desk.totals.rows === desk.rows.length && Math.abs(desk.totals.claim_usd - desk.rows.reduce((s, r) => s + r.verdict.claim_usd, 0)) <= 0.05 && Math.abs(desk.totals.gas_usd - desk.rows.reduce((s, r) => s + r.verdict.gas_usd, 0)) <= 0.05 && desk.totals.net_usd === r2(desk.totals.claim_usd - desk.totals.gas_usd), `claim $${desk.totals.claim_usd}, gas $${desk.totals.gas_usd}`);
t('the desk\u2019s tier counts add up to its rows', desk.by_tier.worth + desk.by_tier.thin + desk.by_tier.skip === desk.rows.length, `${desk.by_tier.worth} worth, ${desk.by_tier.thin} thin, ${desk.by_tier.skip} skip`);
t('the board row\u2019s farm pill uses the same verdict as the desk', board.every((r) => {
  const v = formula.deskVerdict(r, {});
  return ['worth', 'thin', 'skip'].includes(v.tier) && v.ratio === r.farm_verdict.ratio;
}), 'checked every row');
t('the desk day sums run to the longest row\u2019s horizon', desk.days.length === Math.max(...desk.rows.map((r) => r.verdict.hold_days)) + 1 && desk.days.every((d, i) => d.day === i), `${desk.days.length} days`);
t('the claim multiple is capped', desk.rows.every((r) => r.verdict.claim_multiple <= formula.FARM_MULTIPLE_CAP), `cap ${formula.FARM_MULTIPLE_CAP}x, max ${Math.max(...desk.rows.map((r) => r.verdict.claim_multiple)).toFixed(4)}x`);
const deskCsvText = deskCsv(desk);
t('the desk\u2019s CSV is a header and one line a day', deskCsvText.split('\n').length === desk.days.length + 2 && deskCsvText.startsWith('day,week,rows,claim_cum_usd,gas_cum_usd,net_cum_usd\n'), `${desk.days.length} day lines`);
t('the CSV quotes a cell with a comma and defuses a formula', formula.csv(['a', 'b'], [['x,y', '=1+1']]) === 'a,b\n"x,y",\'=1+1\n', 'quoted and prefixed with a quote');
t('the desk is deterministic', JSON.stringify(desk) === JSON.stringify(buildRadar(snapshot).radar.desk), 'two runs, same numbers');
t('data.js carries the desk\u2019s record', data.desk.levers.capital_usd.length === desk.levers.capital_usd.length && data.desk.start.capital_usd === desk.start.capital_usd && data.desk.start.hold_days === desk.start.hold_days && data.desk.example.days.length === desk.start.hold_days + 1 && data.desk.days.length === desk.days.length && data.desk.totals.claim_usd === desk.totals.claim_usd, `$${data.desk.start.capital_usd}, ${data.desk.start.hold_days} days, ${data.desk.example.days.length} example days, claim $${data.desk.totals.claim_usd}`);
t('board.json\u2019s desk carries the example days, not every row\u2019s', desk.example.days.length === desk.start.hold_days + 1 && !('days' in desk.rows[0]), `example ${desk.example.days.length} days, rows carry their verdict only`);

// ---- the ledger
const led = radar.ledger;
const bySlug = new Map(snapshot.protocols.map((x) => [x.slug, x]));
t('the ledger accounts for every protocol in the snapshot exactly once', led.rows.length === snapshot.protocols.length && led.universe === snapshot.protocols.length && new Set(led.rows.map((r) => r.slug)).size === led.universe, `${led.rows.length} lines, ${led.universe} protocols`);
t('the ledger\u2019s counts add up to the snapshot\u2019s own length', led.complete && led.counts.reduce((s, c) => s + c.count, 0) === led.accounted && led.accounted === led.universe, led.counts.map((c) => c.count).join(' + ') + ' = ' + led.accounted);
t('every ledger line has exactly one stated disposition', led.rows.every((r) => led.counts.filter((c) => c.id === r.disposition).length === 1), led.counts.map((c) => c.id).join(', '));
t('the ledger\u2019s board lines are the board, with its ranks', led.rows.filter((r) => r.disposition === 'board').length === board.length && board.every((r) => led.rows.some((x) => x.slug === r.slug && x.rank === r.rank)), `${board.length} rows`);
t('a rank is exactly the board\u2019s mark', led.rows.every((r) => (r.disposition === 'board') === (r.rank !== null)), 'rank on board lines only');
t('the live lines record a token and the board lines do not', led.rows.every((r) => {
  const x = bySlug.get(r.slug);
  const pre = x.mcap_usd === null && x.gecko_id === null && x.symbol === null;
  return r.disposition === 'live' ? !pre : r.disposition === 'board' ? pre : true;
}), 'live = token, board = no token');
t('the ledger is deterministic', JSON.stringify(led) === JSON.stringify(buildRadar(snapshot).radar.ledger), 'two runs, same numbers');
t('data.js carries the ledger', data.ledger.rows.length === led.rows.length && data.ledger.universe === led.universe && data.ledger.counts.length === led.counts.length && data.ledger.complete === led.complete, `${data.ledger.rows.length} lines`);

// ---- the refusals
const tieBoard = buildRadar(parseSnapshot(JSON.stringify({
  as_of: '2026-11-14', source: 'selftest', floor_usd: 50_000_000,
  protocols: [p('twin-a', 1e7), p('twin-b', 1e7), p('twin-c', 1e7)],
  watchlist: ['twin-a', 'twin-b', 'twin-c']
}))).board;
t('the tie nudge keeps values strictly falling', tieBoard.length === 3 && tieBoard[0].implied_value_usd > tieBoard[1].implied_value_usd && tieBoard[1].implied_value_usd > tieBoard[2].implied_value_usd,
  tieBoard.map((r) => r.implied_value_usd).join(' > '));
const flat = board.map((r) => ({ ...r, implied_value_usd: 7 }));
t('a board of one shared value is refused', boardIssue(flat, snapshot) !== null, boardIssue(flat, snapshot));
const missing = board.filter((r) => !snapshot.watchlist.includes(r.slug));
t('a board missing the watchlist is refused', boardIssue(missing, snapshot) !== null, boardIssue(missing, snapshot));

process.stdout.write(`selftest: ${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
