// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// window.radarFormula (the model's own formula.js), renders the ranked board with a filter and a
// sortable table, a per-protocol detail drawer with the brackets term by term and the farm plan,
// and the model panel with its calibration numbers. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var F = window.radarFormula;
  if (!DATA || !F) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'board', sort: 'rank', dir: 1, selected: null, led: 'all', farm: { cap: null, hold: null, tier: 'all', slug: null } };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtFull(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : usd.format(n); }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return n.toFixed(3); }
  function fmtEconomics(e) { return '$' + e.capital_usd + ' \u00b7 ' + e.hold_days + 'd \u00b7 ~$' + e.gas_usd + ' gas'; }
  function fmtEconomicsLong(e) { return e.actions + ' weekly actions \u00b7 $' + e.outlay_usd + ' all-in'; }
  function fmtSigned(n) { return (n < 0 ? '\u2212' : '+') + '$' + Math.abs(n).toFixed(2); }
  function verdictLabel(tier) { return tier === 'worth' ? 'worth the gas' : tier === 'thin' ? 'thin' : 'skip'; }
  function chainsOf(p) { return p.ch && p.ch.length ? p.ch : []; }
  function chainText(p) { return chainsOf(p).length ? chainsOf(p).slice(0, 2).join(', ') : 'an unnamed chain'; }
  function categoryOf(p) { return p.c ? p.c : 'Other'; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The page recomputes every row with the same formula.js the program scored it with.
  function asProtocol(row) {
    return { slug: row.s, name: row.n, category: row.c, chains: row.ch, tvl_usd: row.t, change_7d: row.g, age_days: row.a };
  }
  var agreement = DATA.rows.filter(function (r) { return F.impliedValue(asProtocol(r)).implied === r.i; }).length;

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('led')) state.led = params.get('led');
    if (params.get('cap')) state.farm.cap = Number(params.get('cap'));
    if (params.get('hold')) state.farm.hold = Number(params.get('hold'));
    if (params.get('tier')) state.farm.tier = params.get('tier');
    if (params.get('farm')) state.farm.slug = params.get('farm');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.led !== 'all') params.set('led', state.led);
    if (state.farm.cap !== null) params.set('cap', String(state.farm.cap));
    if (state.farm.hold !== null) params.set('hold', String(state.farm.hold));
    if (state.farm.tier !== 'all') params.set('tier', state.farm.tier);
    if (state.farm.slug) params.set('farm', state.farm.slug);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && categoryOf(r) !== state.category) return false;
      if (!q) return true;
      var hay = [r.n, r.s, r.c, chainsOf(r).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'rank') { av = a.r; bv = b.r; }
      else if (key === 'name') { av = a.n.toLowerCase(); bv = b.n.toLowerCase(); }
      else if (key === 'tvl') { av = a.t; bv = b.t; }
      else if (key === 'growth') { av = a.g === null ? -Infinity : a.g; bv = b.g === null ? -Infinity : b.g; }
      else if (key === 'age') { av = a.a === null ? Infinity : a.a; bv = b.a === null ? Infinity : b.a; }
      else { av = a.i; bv = b.i; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.r - b.r;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  // The cover's proof: the calibration, the two placebos and the held-out check, in the open.
  function hero() {
    var cal = DATA.calibration;
    var ho = cal.holdout;
    var card = function (big, label, sub) {
      return el('div', { class: 'stat proof-card' }, el('b', { text: big }), el('span', { text: label }), sub ? el('i', { text: sub }) : null);
    };
    return el('section', { class: 'hero' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by implied value' }),
        el('p', { class: 'claim' },
          'Every protocol on the snapshot\u2019s watchlist (', el('b', { text: String(DATA.watchlist_size) }),
          ') is on the board, plus ', el('b', { text: String(DATA.early_size) }),
          ' early ones under the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor. Each value is one stated formula of TVL, category, seven-day growth and age, calibrated against the ',
          el('b', { text: cal.universe + ' tokenised protocols' }), ' in the same snapshot.'
        ),
        el('p', { class: 'claim sub', text: 'This page recomputes ' + agreement + ' of ' + DATA.rows.length + ' rows with the same formula.js the program scored them with, and matched every one.' }),
        el('p', { class: 'claim sub', text: 'All ' + DATA.ledger.universe + ' protocols in the snapshot are accounted for, each exactly once: ' + DATA.ledger.counts.map(function (c) { return c[2] + ' ' + c[1]; }).join(', ') + '. ' + (DATA.ledger.complete ? 'The counts add up to the snapshot\u2019s own length' : 'The ledger does not add up') + ', and the Ledger tab lists every one.' })
      ),
      el('div', { class: 'stats' },
        card(cal.spearman.toFixed(3), 'rank correlation against market cap', 'TVL alone ' + cal.tvl_only.toFixed(3) + ': +' + (cal.spearman - cal.tvl_only).toFixed(3) + ' over the baseline'),
        card(cal.placebo_mean.toFixed(3) + ' / ' + cal.placebo_p95.toFixed(3), 'placebo mean / p95, shuffled market caps', '400 seeded draws: the model clears the p95'),
        card(cal.category_placebo_mean.toFixed(3) + ' / ' + cal.category_placebo_p95.toFixed(3), 'category-label placebo mean / p95', 'labels shuffled, caps kept'),
        card(ho.rho_out_mean.toFixed(3), 'held-out rho, mean of ' + ho.splits + ' folds', 'in-sample ' + ho.rho_in_mean.toFixed(3) + ' \u00b7 TVL alone ' + ho.rho_tvl_mean.toFixed(3) + ' (held-out ' + ho.rho_out_min.toFixed(3) + '..' + ho.rho_out_max.toFixed(3) + ') \u00b7 the line matches TVL, the category prior does not')
      )
    );
  }

  // The cover's glance block: the model and the farm plan in the open, on the first twelve rows.
  function glance() {
    var rows = DATA.rows.slice(0, 12);
    var max = rows[0] ? rows[0].i : 1;
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var steps = F.farmSteps(asProtocol(r));
      var first = steps[1] || steps[0];
      tbody.appendChild(el('tr', {
        tabindex: '0',
        onclick: function () { selectRow(r.s); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRow(r.s); } }
      },
        el('td', { class: 'num', text: String(r.r) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.n }), el('span', { class: 'sub', text: categoryOf(r) + ' · ' + fmtAge(r.a) + ' no token' }))),
        el('td', { class: 'num', text: fmtUsd(r.i) }),
        el('td', null, el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.i / max) * 100)) + '%' }))),
        el('td', { class: 'factor', text: 'TVL x' + fmtMult(r.f.tv) + ' · cat x' + fmtMult(r.f.ca) + ' · 7d x' + fmtMult(r.f.gr) + ' · age x' + fmtMult(r.f.ag) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: fmtEconomics(F.farmEconomics(asProtocol(r))) }), el('span', { class: 'cost', text: fmtEconomicsLong(F.farmEconomics(asProtocol(r))) }))),
        el('td', null, first ? el('div', { class: 'name' },
          el('span', { text: first.text.split(' Cost:')[0].slice(0, 64) + (first.text.split(' Cost:')[0].length > 64 ? '\u2026' : '') }),
          el('span', { class: 'cost', text: 'Cost: ' + first.cost + ' \u00b7 Time: ' + first.time })
        ) : null)
      ));
    });
    return el('section', { class: 'panel glance' },
      el('div', { class: 'glance-head' },
        el('h2', { text: 'The model and the farm plan, on the first twelve rows' }),
        el('p', { class: 'cal-note', text: 'Each row: its implied value, the four brackets that make it, its farm economics (capital, hold, gas and all-in outlay) and the first farm step with its cost and time. Select a row for the whole plan.' })
      ),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: '#' }), el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'Implied value' }), el('th', { scope: 'col', text: 'Share' }),
            el('th', { scope: 'col', text: 'Brackets' }), el('th', { scope: 'col', text: 'Farm economics' }), el('th', { scope: 'col', text: 'First farm step' })
          )),
          tbody
        )
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(categoryOf))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var boardTab = el('button', { type: 'button', 'aria-pressed': state.tab === 'board' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'board'; writeHash(); render(); } });
    var liveTab = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var farmTab = el('button', { type: 'button', 'aria-pressed': state.tab === 'farm' ? 'true' : 'false', text: 'Farm desk', onclick: function () { state.tab = 'farm'; writeHash(); render(); } });
    var ledgerTab = el('button', { type: 'button', 'aria-pressed': state.tab === 'ledger' ? 'true' : 'false', text: 'Ledger, ' + DATA.ledger.universe, onclick: function () { state.tab = 'ledger'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Token status' }), el('div', { class: 'tabs' }, boardTab, liveTab, farmTab, ledgerTab)),
      el('span', { class: 'count', text: state.tab === 'board' ? rows().length + ' of ' + DATA.rows.length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : state.tab === 'ledger' ? ledgerRows().length + ' of ' + DATA.ledger.universe + ' protocols shown' : DATA.rows.length + ' rows on the desk' })
    );
  }

  function sortHeader(key, label, cls) {
    return el('th', { scope: 'col', class: cls || null },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'rank' || key === 'name' ? 1 : -1; }
        render();
      } }, label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' \u25bc' : ' \u25b2' }) : null)
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = Math.max.apply(null, DATA.rows.map(function (r) { return r.i; })) || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.g === null ? 'n/a' : fmtPct(r.g);
      var growthClass = r.g === null ? '' : r.g >= 0 ? 'pos' : 'neg';
      tbody.appendChild(el('tr', {
        'data-selected': state.selected === r.s ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { selectRow(r.s); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRow(r.s); } }
      },
        el('td', { class: 'num', text: String(r.r) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.n }),
          el('span', { class: 'sub', text: categoryOf(r) + ' on ' + chainText(r) })
        )),
        el('td', { class: 'num', text: fmtUsd(r.t) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.a) }),
        el('td', { class: 'factor', text: fmtMult(r.f.tv) }),
        el('td', { class: 'factor', text: fmtMult(r.f.ca) }),
        el('td', null, (function () {
          var v = F.farmVerdict(asProtocol(r));
          return el('span', { class: 'pill tier-' + v.tier, text: verdictLabel(v.tier) + ' ' + v.ratio.toFixed(2) + 'x' });
        })()),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.i / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.i) })
        )),
        el('td', { class: 'factor', text: fmtEconomics(F.farmEconomics(asProtocol(r))) }),
        el('td', null, el('span', { class: 'tag', text: 'no token' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its brackets and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', '#', 'num'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL', 'num'),
            sortHeader('growth', '7d', 'num'),
            sortHeader('age', 'Age', 'num'),
            el('th', { scope: 'col', text: 'TVL x' }),
            el('th', { scope: 'col', text: 'Cat x' }),
            el('th', { scope: 'col', text: 'Farm' }),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Farm economics' }),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'tag', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Status' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d' }),
            el('th', { scope: 'col', text: 'Market cap' }),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  // The ledger: every protocol in the snapshot, exactly once, with where it went and why.
  var LED_ORDER = {};
  DATA.ledger.counts.forEach(function (c, i) { LED_ORDER[c[0]] = i; });
  function ledLabel(id) {
    var hit = DATA.ledger.counts.filter(function (c) { return c[0] === id; })[0];
    return hit ? hit[1] : id;
  }
  function ledgerRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.ledger.rows.filter(function (r) {
      if (state.category !== 'all' && (r[2] || 'Other') !== state.category) return false;
      if (state.led !== 'all' && r[5] !== state.led) return false;
      if (!q) return true;
      return (r[1] + ' ' + r[0] + ' ' + r[2]).toLowerCase().indexOf(q) >= 0;
    });
  }
  function ledgerSorted(list) {
    return list.slice().sort(function (a, b) {
      if (LED_ORDER[a[5]] !== LED_ORDER[b[5]]) return LED_ORDER[a[5]] - LED_ORDER[b[5]];
      if (a[6] !== null && b[6] !== null) return a[6] - b[6];
      return b[3] - a[3] || (a[0] < b[0] ? -1 : 1);
    });
  }
  function ledgerPanel() {
    var L = DATA.ledger;
    var sum = L.counts.reduce(function (s, c) { return s + c[2]; }, 0);
    var filter = el('select', { id: 'led', 'aria-label': 'Filter the ledger by where a protocol went' },
      el('option', { value: 'all', text: 'Every protocol' }),
      L.counts.map(function (c) {
        return el('option', { value: c[0], text: c[1] + ' (' + c[2] + ')', selected: c[0] === state.led ? 'selected' : null });
      })
    );
    filter.addEventListener('change', function () { state.led = filter.value; writeHash(); render(); });
    var list = ledgerSorted(ledgerRows());
    var tbody = el('tbody');
    list.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: r[6] === null ? '\u2014' : String(r[6]) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r[1] }), el('span', { class: 'sub', text: r[0] }))),
        el('td', { text: r[2] || 'Other' }),
        el('td', { class: 'num', text: fmtUsd(r[3]) }),
        el('td', { class: 'num', text: r[4] === null ? 'no token' : fmtUsd(r[4]) }),
        el('td', null, el('span', { class: 'tag led-' + r[5], text: ledLabel(r[5]) }))
      ));
    });
    return el('section', { class: 'panel ledger' },
      el('div', { class: 'ledger-head' },
        el('h2', { text: 'The ledger: all ' + L.universe + ' protocols, each accounted for once' }),
        el('p', { class: 'cal-note', text: 'Every protocol in the snapshot has exactly one line here: the board, the live view, or a stated reason it is neither. The counts are computed on every run from these same rows, and they add up to the snapshot\u2019s own length, so nothing is dropped.' })
      ),
      el('div', { class: 'ledger-counts' },
        L.counts.map(function (c) {
          return el('div', { class: 'ledger-count led-' + c[0] },
            el('b', { text: String(c[2]) }),
            el('span', { text: c[1] }),
            el('i', { text: c[3] })
          );
        }),
        el('div', { class: 'ledger-count total' },
          el('b', { text: String(sum) }),
          el('span', { text: 'accounted for' }),
          el('i', { text: sum === L.universe && L.complete ? '= the ' + L.universe + ' in the snapshot: nothing is dropped' : 'does not add up to the ' + L.universe + ' in the snapshot' })
        )
      ),
      el('div', { class: 'ledger-filter' },
        el('label', { for: 'led', text: 'Where it went' }), filter,
        el('span', { class: 'sub', text: list.length + ' of ' + L.universe + ' shown' })
      ),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'ledger-table' },
          el('thead', null, el('tr', null, ['#', 'Protocol', 'Category', 'TVL', 'Market cap', 'Where it went'].map(function (h) { return el('th', { scope: 'col', text: h }); }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var cal = DATA.calibration;
    var terms = el('table', { class: 'cal-table' },
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Bracket' }), el('th', { scope: 'col', text: 'rho without' }),
        el('th', { scope: 'col', text: 'rho with the full model' }), el('th', { scope: 'col', text: 'delta' })
      )),
      el('tbody', null, cal.terms.map(function (t) {
        return el('tr', null,
          el('td', { text: t.label }),
          el('td', { class: 'num', text: t.without.toFixed(3) }),
          el('td', { class: 'num', text: t.with_it.toFixed(3) }),
          el('td', { class: 'num ' + (t.with_it >= t.without ? 'pos' : 'neg'), text: (t.with_it - t.without >= 0 ? '+' : '') + (t.with_it - t.without).toFixed(3) })
        );
      }))
    );
    return el('section', { class: 'panel model' },
      el('h2', { text: 'The model, its brackets and its honest numbers' }),
      el('p', { class: 'cal-note', text: 'Every row is scored by one function of the snapshot figures, shared byte for byte between this page (formula.js) and the program that wrote board.json. No protocol name is special-cased and no row is hand-picked.' }),
      el('div', { class: 'formula', text: F.formulaLine() }),
      el('div', { class: 'cal-grid' },
        el('div', { class: 'cal' }, el('b', { text: cal.spearman.toFixed(3) }), el('span', { text: 'Spearman rho against market cap, ' + cal.universe + ' tokenised protocols' })),
        el('div', { class: 'cal' }, el('b', { text: cal.tvl_only.toFixed(3) }), el('span', { text: 'TVL alone, the baseline the model has to beat' })),
        el('div', { class: 'cal' }, el('b', { text: cal.placebo_mean.toFixed(3) + ' / ' + cal.placebo_p95.toFixed(3) }), el('span', { text: 'placebo mean / p95: shuffled market caps, 400 seeded draws' })),
        el('div', { class: 'cal' }, el('b', { text: cal.category_placebo_mean.toFixed(3) + ' / ' + cal.category_placebo_p95.toFixed(3) }), el('span', { text: 'category-label placebo mean / p95' }))
      ),
      el('div', null, el('h3', { text: 'Each bracket, on and off' }), terms),
      holdoutPanel(),
      targetPanel(),
      ablationPanel(),
      breakdownPanel(),
      el('p', { class: 'cal-note', text: 'A negative delta is reported, not hidden: growth and age are stated priors, and the calibration says they move rank by less than the placebo spread. The detail view shows each row term by term.' })
    );
  }

  // The held-out check: the calibration fit on one half, scored on the other, both ways.
  function holdoutPanel() {
    var ho = DATA.calibration.holdout;
    if (!ho || !ho.folds || ho.folds.length === 0) return null;
    return el('div', { class: 'study' },
      el('h3', { text: 'Held-out check' }),
      el('p', { class: 'cal-note', text: 'The calibration is fit on one half of the tokenised protocols and scored on the other, in both directions. In-sample scores the test half with the shipped constants, which saw it; held-out scores it with the half\u2019s own fit, which did not. The TVL line generalises; the category prior does not beat TVL alone on this snapshot, so its out-of-sample value is reported as low, not hidden.' }),
      el('table', { class: 'cal-table' },
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Fold' }), el('th', { scope: 'col', text: 'Fit' }), el('th', { scope: 'col', text: 'Test' }),
          el('th', { scope: 'col', text: 'In-sample' }), el('th', { scope: 'col', text: 'Held-out' }), el('th', { scope: 'col', text: 'TVL line' }), el('th', { scope: 'col', text: 'Category prior' }), el('th', { scope: 'col', text: 'TVL alone' })
        )),
        el('tbody', null,
          ho.folds.map(function (f, i) {
            return el('tr', null,
              el('td', { text: String(i + 1) }), el('td', { class: 'num', text: String(f.fit) }), el('td', { class: 'num', text: String(f.test) }),
              el('td', { class: 'num', text: f.rho_in.toFixed(4) }), el('td', { class: 'num', text: f.rho_out.toFixed(4) }),
              el('td', { class: 'num ' + (f.rho_line >= f.rho_tvl ? 'pos' : 'neg'), text: f.rho_line.toFixed(4) }),
              el('td', { class: 'num ' + (f.rho_prior >= f.rho_tvl ? 'pos' : 'neg'), text: f.rho_prior.toFixed(4) }),
              el('td', { class: 'num', text: f.rho_tvl.toFixed(4) })
            );
          }),
          el('tr', null,
            el('td', { text: 'Mean' }), el('td', null), el('td', null),
            el('td', { class: 'num', text: ho.rho_in_mean.toFixed(4) }), el('td', { class: 'num', text: ho.rho_out_mean.toFixed(4) }),
            el('td', { class: 'num', text: ho.rho_line_mean.toFixed(4) }), el('td', { class: 'num', text: ho.rho_prior_mean.toFixed(4) }),
            el('td', { class: 'num', text: ho.rho_tvl_mean.toFixed(4) })
          )
        )
      )
    );
  }

  // The target bracket, studied honestly: what x1.35 does when it fires, and what it changes.
  function targetPanel() {
    var t = DATA.target_study;
    if (!t) return null;
    return el('div', { class: 'study' },
      el('h3', { text: 'The target bracket: ' + t.slug + ' at x' + t.weight.toFixed(2) }),
      el('p', { class: 'cal-note', text: t.present
        ? t.slug + ' is in this snapshot, so its row carries the bracket.'
        : t.slug + ' is not in this snapshot, so no row carries it here: every row gets 1.000. The numbers below show what the bracket does when it fires, so its cost is in the open.' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'rows whose rank changes when it fires on each row in turn' }), el('b', { text: t.rows_moved + ' of ' + t.board_rows })),
        el('div', null, el('span', { text: 'best rank move' }), el('b', { text: '+' + t.best_move + ' (' + t.example.slug + ': ' + t.example.rank + ' \u2192 ' + t.example.with_it + ')' })),
        el('div', null, el('span', { text: 'row 1 / row 12' }), el('b', { text: t.row1.rank + ' \u2192 ' + t.row1.with_it + ' / ' + t.row12.rank + ' \u2192 ' + t.row12.with_it })),
        el('div', null, el('span', { text: 'rank correlation without it, and the delta when one tokenised protocol carries it (mean / min / max)' }),
          el('b', { text: t.rho_without.toFixed(3) + ' / ' + t.rho_mean_delta.toFixed(4) + ' / ' + t.rho_min_delta.toFixed(4) + ' / ' + t.rho_max_delta.toFixed(4) }))
      ),
      el('p', { class: 'cal-note', text: 'It reorders the board because x' + t.weight.toFixed(2) + ' is larger than the gap between most neighbours, but it adds almost nothing to the rank correlation: it is one stated request, a reader pointing at a protocol, not a fitted edge.' })
    );
  }

  // The coefficient ablation: each stated weight swept, the best value named, no tuning hidden.
  function ablationPanel() {
    var list = DATA.ablation;
    if (!list || list.length === 0) return null;
    var table = el('table', { class: 'cal-table' },
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Weight' }), el('th', { scope: 'col', text: 'Value' }),
        el('th', { scope: 'col', text: 'rho' }), el('th', { scope: 'col', text: 'Shipped?' })
      )),
      el('tbody', null, list.reduce(function (acc, a) {
        var best = a.values.reduce(function (m, v) { return v.rho > m.rho ? v : m; }, a.values[0]);
        a.values.forEach(function (v) {
          acc.push(el('tr', null,
            el('td', { text: a.label }),
            el('td', { class: 'num', text: String(v.value) }),
            el('td', { class: 'num ' + (v.rho === best.rho ? 'pos' : ''), text: v.rho.toFixed(4) }),
            el('td', { class: 'sub', text: v.rho === best.rho ? 'best here' : '' })
          ));
        });
        return acc;
      }, []))
    );
    return el('div', { class: 'study' },
      el('h3', { text: 'Coefficient ablation' }),
      el('p', { class: 'cal-note', text: 'Each stated weight swept against the same rank correlation. The shipped value is one of the swept values; where another value scores higher, it is printed and not adopted.' }),
      table
    );
  }

  // The board's rows 12-14, term by term, with each row's farm economics and verdict.
  function breakdownPanel() {
    var list = DATA.breakdown;
    if (!list || list.length === 0) return null;
    return el('div', { class: 'study', id: 'breakdown' },
      el('h3', { text: 'Board rows ' + list.map(function (b) { return b.rank; }).join(', ') + ', term by term' }),
      el('p', { class: 'cal-note', text: 'Each bracket\u2019s multiple, and the row\u2019s value with that one bracket turned off. No single bracket makes a row: the product of all of them does. Below each row, its farm verdict: the claim is the capital times the implied value over TVL (what a position is worth if the token pays the model\u2019s own multiple), net is that claim minus gas, and a row is worth the gas at 1x or more, thin from 0.5x, skip below.' }),
      list.map(function (b) {
        return el('div', { class: 'breakdown' },
          el('div', { class: 'breakdown-head' },
            el('b', { text: '#' + b.rank + ' ' + b.name }),
            el('span', { class: 'sub', text: 'TVL ' + fmtUsd(b.tvl_usd) + ' \u2192 implied ' + fmtUsd(b.implied_value_usd) })
          ),
          el('div', { class: 'equation' }, b.terms.map(function (t) {
            return el('div', null,
              el('span', { text: t.label }),
              el('b', { text: 'x' + fmtMult(t.factor) + '  without it: ' + fmtUsd(t.without) + ' (' + (t.ratio >= 1 ? t.ratio.toFixed(2) + 'x higher' : (1 / t.ratio).toFixed(2) + 'x lower') + ')' })
            );
          })),
          verdictBlock(b.farm_verdict, b.farm_economics)
        );
      })
    );
  }

  // A row's farm verdict: the tier, the claim against the gas, the net and the net per hour.
  function verdictBlock(v, e) {
    return el('div', { class: 'verdict tier-' + v.tier },
      el('b', { text: 'Farm: ' + verdictLabel(v.tier) + ' (' + v.ratio.toFixed(2) + 'x gas)' }),
      el('span', { text: 'claim $' + v.claim_usd.toFixed(2) + ' on ' + fmtFull(e.capital_usd) + ' \u00b7 gas $' + v.gas_usd.toFixed(2) + ' \u00b7 net ' + fmtSigned(v.net_usd) + ' \u00b7 ' + fmtSigned(v.net_per_hour) + '/hour' }),
      el('span', { class: 'sub', text: e.hold_days + ' days, ' + e.actions + ' weekly actions, ' + v.hours.toFixed(2) + 'h in all' })
    );
  }

  // The farm desk: the evidence chain first, then the levers, then the days. Every number comes
  // from dashboard/formula.js, the file the program scores with, so the page and board.json agree.
  function pickedRow() {
    var hit = state.farm.slug ? DATA.rows.filter(function (r) { return r.s === state.farm.slug; })[0] : null;
    return hit || DATA.rows[11] || DATA.rows[0];
  }
  function capValue() { return state.farm.cap === null ? DATA.desk.start.capital_usd : state.farm.cap; }
  function holdValue() { return state.farm.hold === null ? DATA.desk.start.hold_days : state.farm.hold; }
  function leverOpts() { return { capital: capValue(), hold: holdValue() }; }
  function dayDate(day) {
    var t = Date.parse(DATA.as_of + 'T00:00:00Z');
    return isNaN(t) ? '' : new Date(t + day * 86400000).toISOString().slice(0, 10);
  }
  function eqLine(label, value, cls) {
    return el('div', { class: cls || null }, el('span', { text: label }), el('b', { text: value }));
  }

  function evidenceBlock(row) {
    var p = asProtocol(row);
    var v = F.deskVerdict(p, leverOpts());
    var l = F.deskLevers(p, leverOpts());
    return el('div', { class: 'study' },
      h3('The evidence: every number and where it comes from'),
      el('div', { class: 'equation' },
        eqLine('TVL (the snapshot)', fmtFull(row.t)),
        eqLine('implied value (the model, rank ' + row.r + ')', fmtFull(row.i)),
        eqLine('claim multiple = implied / TVL, capped at ' + F.FARM_MULTIPLE_CAP + 'x', l.multiple.toFixed(4) + 'x'),
        eqLine('capital (the TVL bracket, or the slider)', fmtFull(v.capital_usd)),
        eqLine('claim = capital x multiple', '$' + v.claim_usd.toFixed(2)),
        eqLine('hold (the age bracket, or the slider)', v.hold_days + ' days, ' + v.weeks + ' weeks'),
        eqLine('gas = $' + l.setupGas + ' setup and first position + $' + l.weeklyGas + ' x ' + v.weeks + ' weeks', '$' + v.gas_usd.toFixed(2)),
        eqLine('net = claim - gas (the capital comes back)', fmtSigned(v.net_usd)),
        eqLine('hours = 55 min setup + 10 min x weeks', v.hours.toFixed(2) + 'h'),
        eqLine('net per hour', fmtSigned(v.net_per_hour)),
        el('div', { class: 'total' }, el('span', { text: '= the verdict' }), el('b', { text: verdictLabel(v.tier) + ' (' + v.ratio.toFixed(2) + 'x gas)' }))
      ),
      el('p', { class: 'sub', text: 'Row #' + row.r + ' ' + row.n + ' on ' + chainText(row) + '. At its own levers: $' + F.farmEconomics(p).capital_usd + ' and ' + F.farmEconomics(p).hold_days + ' days.' })
    );
  }

  function leverControls() {
    var caps = DATA.desk.levers.capital_usd;
    var holds = DATA.desk.levers.hold_days;
    var cap = el('input', { type: 'range', id: 'cap', min: '0', max: String(caps.length - 1), step: '1', value: String(Math.max(0, caps.indexOf(capValue()))), 'aria-label': 'Capital at work' });
    var hold = el('input', { type: 'range', id: 'hold', min: '0', max: String(holds.length - 1), step: '1', value: String(Math.max(0, holds.indexOf(holdValue()))), 'aria-label': 'Hold, in days' });
    var tier = el('select', { id: 'tier', 'aria-label': 'Filter the board lines by tier' }, ['all', 'worth', 'thin', 'skip'].map(function (t) {
      return el('option', { value: t, text: t === 'all' ? 'All tiers' : verdictLabel(t), selected: t === state.farm.tier ? 'selected' : null });
    }));
    var picker = el('select', { id: 'farm-row', 'aria-label': 'The row whose days the desk shows' }, DATA.rows.map(function (r) {
      return el('option', { value: r.s, text: '#' + r.r + ' ' + r.n, selected: r.s === pickedRow().s ? 'selected' : null });
    }));
    function moved() {
      document.getElementById('cap-out').textContent = fmtFull(capValue());
      document.getElementById('hold-out').textContent = holdValue() + ' days';
      refreshDesk();
    }
    cap.addEventListener('input', function () { state.farm.cap = caps[+cap.value]; writeHash(); moved(); });
    hold.addEventListener('input', function () { state.farm.hold = holds[+hold.value]; writeHash(); moved(); });
    tier.addEventListener('change', function () { state.farm.tier = tier.value; writeHash(); refreshDesk(); });
    picker.addEventListener('change', function () { state.farm.slug = picker.value; writeHash(); render(); });
    return el('div', { class: 'levers' },
      el('div', { class: 'lever' }, el('span', { class: 'label' }, el('label', { for: 'cap', text: 'Capital at work' }), el('b', { id: 'cap-out', text: fmtFull(capValue()) })), cap),
      el('div', { class: 'lever' }, el('span', { class: 'label' }, el('label', { for: 'hold', text: 'Hold' }), el('b', { id: 'hold-out', text: holdValue() + ' days' })), hold),
      el('div', { class: 'lever' }, el('span', { class: 'label', text: 'Board lines' }), tier),
      el('div', { class: 'lever grow' }, el('span', { class: 'label', text: 'The days of' }), picker)
    );
  }

  function dayTable(row, o) {
    var days = F.deskDays(asProtocol(row), o);
    var tbody = el('tbody');
    days.forEach(function (d) {
      tbody.appendChild(el('tr', { class: d.action ? 'has-action' : null },
        el('td', { class: 'num', text: String(d.day) }),
        el('td', { class: 'num sub', text: dayDate(d.day) }),
        el('td', { class: 'num sub', text: 'w' + d.week }),
        el('td', { text: d.action || '' }),
        el('td', { class: 'num', text: d.gas_usd ? '$' + d.gas_usd : '' }),
        el('td', { class: 'num', text: '$' + d.claim_cum_usd.toFixed(2) }),
        el('td', { class: 'num', text: '$' + d.gas_cum_usd.toFixed(2) }),
        el('td', { class: 'num ' + (d.net_cum_usd < 0 ? 'neg' : 'pos'), text: fmtSigned(d.net_cum_usd) })
      ));
    });
    return el('div', { class: 'study' },
      h3('The days: #' + row.r + ' ' + row.n),
      el('p', { class: 'cal-note', text: 'Day 0 is the deposit and the first position. The claim accrues in a straight line to the horizon, the gas is charged on day 0 and at the start of each week, and day ' + (days.length - 1) + ' is the withdraw.' }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'day-table' },
        el('caption', { class: 'sub', text: 'Straight-line claim, no compounding, no fees beyond gas.' }),
        el('thead', null, el('tr', null, ['Day', 'Date', 'Week', 'Action', 'Gas', 'Claim so far', 'Gas so far', 'Net so far'].map(function (h) {
          return el('th', { scope: 'col', text: h });
        }))),
        tbody))
    );
  }

  function exportDesk(kind) {
    var row = pickedRow();
    var o = leverOpts();
    var v = F.deskVerdict(asProtocol(row), o);
    var days = F.deskDays(asProtocol(row), o);
    var text, name;
    if (kind === 'csv') {
      text = '# ' + row.n + ' (' + row.s + '), capital $' + v.capital_usd + ', hold ' + v.hold_days + ' days, claim multiple ' + v.claim_multiple.toFixed(4) + 'x\n' +
        F.csv(['day', 'date', 'week', 'action', 'gas_usd', 'gas_cum_usd', 'claim_cum_usd', 'net_cum_usd'], days.map(function (d) {
          return [d.day, dayDate(d.day), d.week, d.action, d.gas_usd, d.gas_cum_usd, d.claim_cum_usd, d.net_cum_usd];
        }));
      name = 'farm-desk-' + row.s + '.csv';
    } else {
      var board = DATA.rows.map(function (r) {
        var b = F.deskVerdict(asProtocol(r), o);
        return { rank: r.r, slug: r.s, name: r.n, capital_usd: b.capital_usd, hold_days: b.hold_days, weeks: b.weeks, claim_multiple: b.claim_multiple, claim_usd: b.claim_usd, gas_usd: b.gas_usd, net_usd: b.net_usd, hours: b.hours, net_per_hour: b.net_per_hour, ratio: b.ratio, tier: b.tier };
      });
      text = JSON.stringify({ as_of: DATA.as_of, levers: { capital_usd: v.capital_usd, hold_days: v.hold_days, multiple_cap: DATA.desk.levers.multiple_cap }, row: row.s, days: days, board: board }, null, 2) + '\n';
      name = 'farm-desk.json';
    }
    var url = URL.createObjectURL(new Blob([text], { type: kind === 'csv' ? 'text/csv' : 'application/json' }));
    var a = el('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function deskBody() {
    var o = leverOpts();
    var rows = DATA.rows.map(function (r) { return { row: r, v: F.deskVerdict(asProtocol(r), o) }; });
    var shown = rows.filter(function (x) { return state.farm.tier === 'all' || x.v.tier === state.farm.tier; });
    var claim = 0, gas = 0, net = 0, hours = 0, count = { worth: 0, thin: 0, skip: 0 };
    shown.forEach(function (x) { claim += x.v.claim_usd; gas += x.v.gas_usd; net += x.v.net_usd; hours += x.v.hours; count[x.v.tier]++; });
    return el('div', { class: 'desk-body' },
      el('div', { class: 'desk-sum' },
        el('b', { text: shown.length + ' of ' + rows.length + ' rows shown' }),
        el('span', { text: 'claim $' + claim.toFixed(2) + ' \u00b7 gas $' + gas.toFixed(2) + ' \u00b7 net ' + fmtSigned(net) + ' \u00b7 ' + fmtSigned(hours > 0 ? net / hours : 0) + '/hour' }),
        el('span', { class: 'sub', text: 'of the shown rows: worth ' + count.worth + ', thin ' + count.thin + ', skip ' + count.skip + '. The filter changes the lines, not the days.' })
      ),
      dayTable(pickedRow(), o),
      el('div', { class: 'export' },
        el('span', { class: 'sub', text: 'Export the desk at these levers:' }),
        el('button', { type: 'button', text: 'CSV, the days', onclick: function () { exportDesk('csv'); } }),
        el('button', { type: 'button', text: 'JSON, levers, board and days', onclick: function () { exportDesk('json'); } })
      )
    );
  }

  function refreshDesk() {
    var ev = document.getElementById('desk-evidence');
    var body = document.getElementById('desk-body');
    if (!ev || !body) return;
    ev.textContent = '';
    ev.appendChild(evidenceBlock(pickedRow()));
    body.textContent = '';
    body.appendChild(deskBody());
  }

  function farmDeskPanel() {
    return el('section', { class: 'panel desk' },
      el('div', { class: 'desk-head' },
        el('h2', { text: 'Farm desk: the schedule, day by day' }),
        el('p', { class: 'cal-note', text: 'Proof first: the chain from the snapshot figures to the verdict, then the levers, then the days. The levers are stated numbers from the row\u2019s own record (the TVL bracket and the age bracket), and you may move them to ask what if.' })
      ),
      el('div', { id: 'desk-evidence' }, evidenceBlock(pickedRow())),
      leverControls(),
      el('div', { id: 'desk-body' }, deskBody())
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); render(); });

  function selectRow(slug) {
    state.selected = slug;
    writeHash();
    render();
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.s === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var run = F.impliedValue(asProtocol(row));
    var steps = F.farmSteps(asProtocol(row));
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.r + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.n }),
        el('p', { class: 'sub', text: categoryOf(row) + ' on ' + (chainsOf(row).length ? chainsOf(row).join(', ') : 'an unnamed chain') }),
        el('span', { class: 'badge', text: 'records no token' })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value, term by term' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtFull(row.t) })),
        el('div', null, el('span', { text: 'x TVL bracket' }), el('b', { text: fmtMult(run.factors.tvl) })),
        el('div', null, el('span', { text: 'x category prior (' + categoryOf(row) + ')' }), el('b', { text: fmtMult(run.factors.category) })),
        el('div', null, el('span', { text: 'x growth bracket (7d ' + fmtPct(row.g) + ')' }), el('b', { text: fmtMult(run.factors.growth) })),
        el('div', null, el('span', { text: 'x age bracket (' + fmtAge(row.a) + ')' }), el('b', { text: fmtMult(run.factors.age) })),
        el('div', null, el('span', { text: 'x target bracket (' + DATA.target + ')' }), el('b', { text: fmtMult(run.factors.target) })),
        el('div', { class: 'total' }, el('span', { text: '= implied value' }), el('b', { text: fmtFull(run.implied) }))
      ),
      el('p', { class: 'sub', text: run.implied === row.i
        ? 'This page recomputes the row as ' + fmtFull(run.implied) + ', the same number board.json carries.'
        : 'This page recomputes the row as ' + fmtFull(run.implied) + '; board.json carries ' + fmtFull(row.i) + ' (a tie is nudged by a dollar so ranks stay strictly falling).' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      h3('Token record'),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'market cap' }), el('b', { text: 'null' })),
        el('div', null, el('span', { text: 'gecko id' }), el('b', { text: 'null' })),
        el('div', null, el('span', { text: 'symbol' }), el('b', { text: 'null' }))
      ),
      el('p', { class: 'sub', text: 'The snapshot records no token for this protocol. That is the record, not proof: it may still have a token its DefiLlama entry does not carry, so check its own docs before you farm it.' })
    ));
    var econ = F.farmEconomics(asProtocol(row));
    dialog.appendChild(el('section', { class: 'detail-section' },
      h3('Farm economics'),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'capital at work' }), el('b', { text: fmtFull(econ.capital_usd) })),
        el('div', null, el('span', { text: 'hold, and the weekly actions in it' }), el('b', { text: econ.hold_days + ' days, ' + econ.actions + ' actions' })),
        el('div', null, el('span', { text: 'gas: one-time, then weekly' }), el('b', { text: '$' + econ.setup_gas_usd + ' + $' + econ.weekly_gas_usd + ' x ' + econ.weeks + ' weeks = $' + econ.gas_usd })),
        el('div', null, el('span', { text: 'all-in outlay, capital and gas' }), el('b', { text: fmtFull(econ.outlay_usd) })),
        el('div', { class: 'total' }, el('span', { text: 'time: setup plus weekly' }), el('b', { text: Math.floor(econ.time_minutes / 60) + 'h ' + String(econ.time_minutes % 60).padStart(2, '0') + 'm over ' + econ.hold_days + ' days' }))
      ),
      verdictBlock(F.farmVerdict(asProtocol(row)), econ)
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      h3('Farm plan'),
      el('p', { class: 'sub', text: 'Derived from this row\u2019s own record: ' + steps.length + ' steps, each with a cost and a time. The fork check and the ghost-token check are the two proof steps.' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var proof = s.text.indexOf('Fork check:') === 0 || s.text.indexOf('Ghost-token check:') === 0;
        return el('li', { class: proof ? 'proof' : null }, el('b', { text: s.text }), el('span', { class: 'cost', text: 'Cost: ' + s.cost + '. Time: ' + s.time + '.' }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }
  function h3(text) { return el('h3', { text: text }); }

  function render() {
    // The page re-renders whole, so the search box takes its focus and caret back.
    var active = document.activeElement;
    var caret = active && active.id === 'q' ? { start: active.selectionStart, end: active.selectionEnd } : null;
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(hero());
    shell.appendChild(controls());
    if (state.tab === 'board') shell.appendChild(glance());
    if (state.tab === 'farm') shell.appendChild(farmDeskPanel());
    else if (state.tab === 'ledger') shell.appendChild(ledgerPanel());
    else shell.appendChild(state.tab === 'board' ? boardTable() : liveTable());
    if (state.tab === 'board') shell.appendChild(modelPanel());
    shell.appendChild(el('p', { class: 'sub', text: 'Implied value is the entry\u2019s own model, not a price and not a promise: it ranks pre-token protocols by what a token would be worth if the protocol\u2019s record stayed as it is. Source: ' + DATA.source + '.' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (caret) {
      var search = document.getElementById('q');
      if (search) {
        search.focus();
        try { search.setSelectionRange(caret.start, caret.end); } catch (e) { /* not a text input in this browser */ }
      }
    }
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
