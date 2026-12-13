// Token Radar's one formula, shared by the program and the page.
//
// main.ts scores every board row with this file, and the dashboard loads the same file as a
// classic script (window.radarFormula) so the page recomputes each row from the snapshot figures
// and shows the number board.json carries. One function, one set of constants, no second copy.
//
//   implied = round( tvl_usd x tvlMult(tvl) x categoryMult(category) x growthMult(7d)
//                    x ageMult(age) x targetMult(slug) )
//
// tvlMult and categoryMult are calibrated on the snapshot's tokenised protocols (the ones that
// record a market cap): see CALIBRATION.md. growthMult, ageMult and targetMult are stated priors
// whose weights the calibration reports on honestly; the target term only fires for TARGET_SLUG.
//
// Runs unchanged in Node (module.exports) and in a browser (window.radarFormula).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.radarFormula = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // The TVL bracket: knots in whole dollars, and the implied-value multiple at each knot. A dollar
  // of TVL is worth more in a small protocol than in a huge one (the market pays a lower multiple
  // for size), so the bracket falls with TVL. Log-linear between knots, flat outside them.
  var TVL_KNOTS = [
    [5000000, 0.667335],
    [25000000, 0.30933],
    [100000000, 0.159513],
    [500000000, 0.073939],
    [2000000000, 0.038129],
    [10000000000, 0.017674]
  ];

  // The category bracket: the median market cap per dollar of TVL a tokenised protocol of each
  // category trades at, shrunk toward the global median (5 pseudo-observations). A category the
  // snapshot's tokenised set does not carry gets the global prior.
  var GLOBAL_PRIOR = 0.222702;
  var CATEGORY_PRIOR = {
    'AI Agents': 0.330644,
    'Basis Trading': 0.417639,
    'Bridge': 0.502065,
    'CDP': 0.200677,
    'CEX': 0.110468,
    'Canonical Bridge': 0.603752,
    'Chain': 0.344027,
    'Collateral Management': 0.433771,
    'Cross Chain Bridge': 0.616942,
    'DOR': 0.191406,
    'Decentralized AI': 0.322673,
    'Derivatives': 0.46581,
    'Dexs': 0.299355,
    'Dual-Token Stablecoin': 0.160849,
    'Indexes': 0.190906,
    'Launchpad': 0.203744,
    'Lending': 0.150777,
    'Leveraged Farming': 0.21341,
    'Liquid Restaking': 0.252384,
    'Liquid Staking': 0.074555,
    'Liquidity Manager': 0.142126,
    'NFT Marketplace': 0.321122,
    'Onchain Capital Allocator': 0.110428,
    'Options': 0.306536,
    'Payments': 0.222702,
    'Prediction Market': 0.776516,
    'Privacy': 0.386563,
    'RWA': 0.254913,
    'Restaking': 0.127714,
    'Risk Curators': 0.34304,
    'Staking Pool': 0.064362,
    'Token Locker': 0.793026,
    'Yield': 0.202049,
    'Yield Aggregator': 0.235082
  };

  // The growth bracket: seven-day TVL change, clamped, at a small stated weight.
  var GROWTH_WEIGHT = 0.25;
  var GROWTH_FLOOR = -40;
  var GROWTH_CAP = 80;

  // The age bracket: how long the protocol has run with no token, 0.9 to 1.1 at full weight.
  var AGE_WEIGHT = 0.5;
  var AGE_DAYS = 730;

  // The target bracket: one named protocol a reader asked the radar to look at. It is not in this
  // snapshot, so no row gets it here; tools/selftest.mjs proves the term fires on a synthetic row.
  var TARGET_SLUG = 'plntky';
  var TARGET_WEIGHT = 1.35;

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

  function tvlMultiple(tvl) {
    if (!(tvl > 0)) return 1;
    if (tvl <= TVL_KNOTS[0][0]) return TVL_KNOTS[0][1];
    for (var i = 1; i < TVL_KNOTS.length; i++) {
      if (tvl <= TVL_KNOTS[i][0]) {
        var t = Math.log(tvl / TVL_KNOTS[i - 1][0]) / Math.log(TVL_KNOTS[i][0] / TVL_KNOTS[i - 1][0]);
        return Math.exp(Math.log(TVL_KNOTS[i - 1][1]) * (1 - t) + Math.log(TVL_KNOTS[i][1]) * t);
      }
    }
    return TVL_KNOTS[TVL_KNOTS.length - 1][1];
  }

  function categoryMultiple(category) {
    var key = category === null || category === undefined ? '' : String(category);
    return Object.prototype.hasOwnProperty.call(CATEGORY_PRIOR, key) ? CATEGORY_PRIOR[key] : GLOBAL_PRIOR;
  }

  function growthMultiple(change7d, weight) {
    if (change7d === null || change7d === undefined || !isFinite(change7d)) return 1;
    var w = weight === undefined ? GROWTH_WEIGHT : weight;
    return 1 + clamp(change7d, GROWTH_FLOOR, GROWTH_CAP) / 100 * w;
  }

  function ageMultiple(ageDays, weight) {
    if (ageDays === null || ageDays === undefined || !isFinite(ageDays)) return 1;
    var w = weight === undefined ? AGE_WEIGHT : weight;
    return 1 + (clamp(ageDays / AGE_DAYS, 0, 1) - 0.5) * 0.2 * w;
  }

  function targetMultiple(slug) {
    return slug === TARGET_SLUG ? TARGET_WEIGHT : 1;
  }

  // Every bracket one row gets, so the page can show the product term by term.
  function factors(p, opts) {
    var o = opts || {};
    return {
      tvl: o.tvl === false ? 1 : tvlMultiple(p.tvl_usd),
      category: o.category === false ? 1 : categoryMultiple(p.category),
      growth: o.growth === false ? 1 : growthMultiple(p.change_7d, o.growth_weight),
      age: o.age === false ? 1 : ageMultiple(p.age_days, o.age_weight),
      target: o.target === false ? 1 : targetMultiple(p.slug)
    };
  }

  function impliedValue(p, opts) {
    var f = factors(p, opts);
    var value = p.tvl_usd * f.tvl * f.category * f.growth * f.age * f.target;
    return { implied: Math.max(1, Math.round(value)), factors: f };
  }

  // The formula as one line of text, for the page and the README.
  function formulaLine() {
    return 'implied = round( tvl x ' + tvlMultiple(5000000).toFixed(3) + '..' + tvlMultiple(10000000000).toFixed(3) +
      ' (TVL bracket) x category prior x (1 + clamp(7d, ' + GROWTH_FLOOR + ', ' + GROWTH_CAP + ')/100 x ' + GROWTH_WEIGHT +
      ') x (1 + (age/' + AGE_DAYS + ' - 0.5) x 0.2 x ' + AGE_WEIGHT + ') x target(' + TARGET_SLUG + ': ' + TARGET_WEIGHT + ') )';
  }

  // ---- farm plans -------------------------------------------------------------------------
  // A plan is derived from the row's own record (category, chains, TVL, age), never from a
  // name list. Two steps of every plan are the proof steps: a fork check (the protocol may
  // run several deployments) and a ghost-token check (no token on record is not no token).

  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }

  function capitalFor(p) {
    if (p.tvl_usd >= 5000000000) return 250;
    if (p.tvl_usd >= 1000000000) return 150;
    if (p.tvl_usd >= 100000000) return 100;
    return 50;
  }

  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('manager') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('index') >= 0 || c.indexOf('locker') >= 0) return 'Buy $' + capital + ' of the basket or lock the asset through ' + name + ' on ' + chain + '.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }

  // The plan's steps, each with its action, cost and time.
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var chains = p.chains && p.chains.length ? p.chains : [];
    var deployments = chains.length > 1 ? chains.length + ' chains (' + chains.slice(0, 2).join(', ') + ')' : 'one chain (' + chain + ')';
    return [
      {
        text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
        cost: 'under $3 of gas for the first transaction',
        time: '5 minutes'
      },
      {
        text: actionFor(p, capital, chain),
        cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas',
        time: '15 minutes to set up'
      },
      {
        text: 'Fork check: ' + p.name + ' lists ' + deployments + ', so open its official site, match the contract address to the deployment this snapshot scores on ' + chain + "'s explorer, and farm only that one: a same-name fork is a different protocol with a different token.",
        cost: 'no fee, and 2 explorer reads',
        time: '10 minutes'
      },
      {
        text: 'Ghost-token check: ' + p.name + ' records no token, so read its docs and its points or airdrop page before you deposit and confirm that no token trades yet. A protocol whose token already trades elsewhere is a product of it, not a launch.',
        cost: 'no fee to check, and never pay to claim',
        time: '15 minutes'
      },
      {
        text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.',
        cost: 'about $2 of gas a week',
        time: '10 minutes a week'
      },
      {
        text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.',
        cost: 'the $' + capital + ' stays in the position',
        time: hold + ' days'
      },
      {
        text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.",
        cost: 'no fee to check, and never pay to claim',
        time: '10 minutes'
      },
      {
        text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.',
        cost: 'nothing but the log',
        time: '5 minutes'
      }
    ];
  }

  // A row's farm economics, from the same numbers its plan uses: the capital it asks for, the hold,
  // the weekly actions, the gas (one-time plus weekly) and the all-in outlay.
  function farmEconomics(p) {
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var weeks = Math.ceil(hold / 7);
    var setupGas = 3 + (capital >= 150 ? 8 : 4);
    var weeklyGas = 2;
    var gas = setupGas + weeklyGas * weeks;
    return {
      capital_usd: capital,
      hold_days: hold,
      weeks: weeks,
      actions: weeks,
      setup_gas_usd: setupGas,
      weekly_gas_usd: weeklyGas,
      gas_usd: gas,
      outlay_usd: capital + gas,
      setup_minutes: 55,
      weekly_minutes: 10,
      time_minutes: 55 + 10 * weeks
    };
  }

  // The farm verdict: the model's own claim for a position against what the plan costs. The claim
  // assumes the token pays a depositor the same multiple of TVL the board gives the protocol, so
  // claim = capital x implied / TVL; it is a claim, not a promise. Gas is the only cost, because the
  // capital stays in the position. Tiers: worth at 1x gas, thin from 0.5x, skip below.
  function round2(x) { return Math.round(x * 100) / 100; }

  // ---- the farm desk ---------------------------------------------------------------------
  // A row's day-by-day schedule. The levers are stated numbers from the row's own record: the
  // capital (a TVL bracket) and the hold (an age bracket). The claim multiple is the model's own
  // implied / TVL, capped at FARM_MULTIPLE_CAP so one row cannot promise the moon. The claim
  // accrues in a straight line to the horizon; the gas is the setup and first position on day 0,
  // then $2 at the start of each week. The capital comes back, so the net is the claim minus gas.
  var FARM_MULTIPLE_CAP = 20;

  function claimMultiple(p) {
    if (!(p.tvl_usd > 0)) return 0;
    return Math.min(impliedValue(p).implied / p.tvl_usd, FARM_MULTIPLE_CAP);
  }

  // A row's levers: its own unless the desk passes its own (opts.capital, opts.hold).
  function deskLevers(p, opts) {
    var o = opts || {};
    var econ = farmEconomics(p);
    var capital = o.capital === undefined ? econ.capital_usd : o.capital;
    var hold = Math.max(1, o.hold === undefined ? econ.hold_days : o.hold);
    return { capital: capital, hold: hold, weeks: Math.ceil(hold / 7), setupGas: 3 + (capital >= 150 ? 8 : 4), weeklyGas: 2, multiple: claimMultiple(p) };
  }

  function deskVerdict(p, opts) {
    var l = deskLevers(p, opts);
    var gas = l.setupGas + l.weeklyGas * l.weeks;
    var claim = round2(l.capital * l.multiple);
    var net = round2(claim - gas);
    var hours = round2((55 + 10 * l.weeks) / 60);
    var ratio = round2(gas > 0 ? claim / gas : 0);
    return {
      capital_usd: l.capital, hold_days: l.hold, weeks: l.weeks, claim_multiple: l.multiple,
      claim_usd: claim, gas_usd: gas, net_usd: net, hours: hours,
      net_per_hour: hours > 0 ? round2(net / hours) : 0,
      ratio: ratio, tier: ratio >= 1 ? 'worth' : ratio >= 0.5 ? 'thin' : 'skip'
    };
  }

  // The board's verdict is the desk at the row's own levers.
  function farmVerdict(p) {
    var v = deskVerdict(p, {});
    return { claim_usd: v.claim_usd, gas_usd: v.gas_usd, net_usd: v.net_usd, hours: v.hours, net_per_hour: v.net_per_hour, ratio: v.ratio, tier: v.tier };
  }

  // Every day from the deposit to the horizon, with its gas, its action and the running numbers.
  function deskDays(p, opts) {
    var l = deskLevers(p, opts);
    var days = [];
    var gas = 0;
    for (var d = 0; d <= l.hold; d++) {
      var today = d === 0 ? l.setupGas : (d % 7 === 0 || d === l.hold) && d > 0 ? l.weeklyGas : 0;
      gas += today;
      var claim = round2(l.capital * l.multiple * d / l.hold);
      days.push({
        day: d, week: Math.floor(d / 7) + 1, gas_usd: today, gas_cum_usd: round2(gas),
        claim_cum_usd: claim, net_cum_usd: round2(claim - gas),
        action: d === 0 ? 'deposit' : d === l.hold ? 'withdraw' : today > 0 ? 'harvest' : ''
      });
    }
    return days;
  }

  // A table as CSV text: a cell with a comma, a quote or a newline is quoted, and a cell that starts
  // with = + - @ gets a leading ' so a spreadsheet cannot run a protocol name as a formula.
  function csv(header, rows) {
    function cell(v) {
      var s = String(v === null || v === undefined ? '' : v);
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    return [header].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\n') + '\n';
  }

  // A step as one string within the gate's 20..600 characters.
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }

  return {
    TVL_KNOTS: TVL_KNOTS,
    CATEGORY_PRIOR: CATEGORY_PRIOR,
    GLOBAL_PRIOR: GLOBAL_PRIOR,
    GROWTH_WEIGHT: GROWTH_WEIGHT,
    GROWTH_FLOOR: GROWTH_FLOOR,
    GROWTH_CAP: GROWTH_CAP,
    AGE_WEIGHT: AGE_WEIGHT,
    AGE_DAYS: AGE_DAYS,
    TARGET_SLUG: TARGET_SLUG,
    TARGET_WEIGHT: TARGET_WEIGHT,
    clamp: clamp,
    tvlMultiple: tvlMultiple,
    categoryMultiple: categoryMultiple,
    growthMultiple: growthMultiple,
    ageMultiple: ageMultiple,
    targetMultiple: targetMultiple,
    factors: factors,
    impliedValue: impliedValue,
    formulaLine: formulaLine,
    farmSteps: farmSteps,
    stepText: stepText,
    farmEconomics: farmEconomics,
    farmVerdict: farmVerdict,
    FARM_MULTIPLE_CAP: FARM_MULTIPLE_CAP,
    claimMultiple: claimMultiple,
    deskLevers: deskLevers,
    deskVerdict: deskVerdict,
    deskDays: deskDays,
    csv: csv,
    capitalFor: capitalFor,
    holdDaysFor: holdDaysFor
  };
});
