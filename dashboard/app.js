// Token Radar, radar-3 dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol detail view with the model's
// own inputs, the protocol's farm plan and its comparables, plus the fitted model itself.
// No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', watchOnly: false, tab: 'pre-token', sort: 'rank', dir: 1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (n === null || n === undefined || !isFinite(n)) ? 'n/a' : 'x' + n.toFixed(2); }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row) {
    return Math.max(1, Math.round(row.base_fit_value_usd * row.growth_multiplier * row.maturity_multiplier * row.breadth_multiplier));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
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

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('w') === '1') state.watchOnly = true;
    if (params.get('tab') === 'live') state.tab = 'live';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.watchOnly) params.set('w', '1');
    if (state.tab === 'live') params.set('tab', 'live');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'mult') { av = a.combined_multiplier; bv = b.combined_multiplier; }
      else if (key === 'implied') { av = a.implied_value_usd; bv = b.implied_value_usd; }
      else { av = a.rank; bv = b.rank; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version })),
        el('span', null, 'Fit R² ', el('b', { text: DATA.fit.r_squared.toFixed(2) }))
      )
    );
  }

  function lede() {
    var top5 = DATA.rows.slice(0, 5);
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', null,
          'The watchlist is the floor: every protocol with at least ',
          el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M' }),
          ' of TVL and no token on record. The early radar adds ',
          el('b', { text: String(DATA.early_size) }),
          ' more pre-token protocols below that floor, every one the snapshot holds that passes the rankable rule. Implied value comes from the snapshot\u2019s own tokenized protocols, fitted, not guessed — and it is a model, not a promise.'
        )
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { class: 'good', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Fit: log(mcap) on log(TVL), n = ' + DATA.fit.n }), el('b', { text: 'R² ' + DATA.fit.r_squared.toFixed(2) })),
        el('div', { class: 'top5' },
          el('h3', { text: 'Top 5 by implied value' }),
          el('ol', null, top5.map(function (r) {
            return el('li', null,
              el('button', { type: 'button', text: '#' + r.rank + ' ' + r.name, onclick: function () { openDetail(r.slug); } }),
              el('span', { text: fmtUsd(r.implied_value_usd) })
            );
          }))
        )
      )
    );
  }

  function modelStrip() {
    var b = DATA.backtest;
    var winner = null;
    if (b && b.candidates) {
      for (var i = 0; i < b.candidates.length; i++) {
        if (b.candidates[i].name === b.winner) winner = b.candidates[i];
      }
    }
    return el('section', { class: 'strip', 'aria-label': 'The model in one line' },
      el('div', { class: 'strip-item' }, el('span', { text: 'Model ' }), el('b', { text: DATA.model_version }), el('span', { text: '  log(mcap) = ' + DATA.fit.intercept.toFixed(2) + ' + ' + DATA.fit.slope.toFixed(2) + ' x log(TVL)' })),
      el('div', { class: 'strip-item' }, el('span', { text: 'R² ' }), el('b', { text: DATA.fit.r_squared.toFixed(2) }), el('span', { text: ', n = ' + DATA.fit.n })),
      winner ? el('div', { class: 'strip-item' }, el('span', { text: 'Out-of-sample log-RMSE ' }), el('b', { text: winner.five_split_mean_log_rmse.toFixed(2) }), el('span', { text: ' (5-split mean) — the plain fit beats 15 candidates' })) : null,
      el('div', { class: 'strip-item' }, el('span', { text: 'Growth, category-age and multiplier weights were tested and dropped: none beat the plain fit across five splits.' }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var watch = el('input', { type: 'checkbox', id: 'watch-only', checked: state.watchOnly ? 'checked' : null });
    watch.addEventListener('change', function () { state.watchOnly = watch.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('label', { class: 'check', for: 'watch-only' }, watch, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' \u2193' : ' \u2191' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search, the watchlist toggle or another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.watchOnly = false; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var multTitle = 'category x' + r.category_multiplier.toFixed(2) + ' · growth x' + r.growth_multiplier.toFixed(2) + ' · maturity x' + r.maturity_multiplier.toFixed(2) + ' · breadth x' + r.breadth_multiplier.toFixed(2);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('div', null, el('b', { text: r.name }), r.watchlist ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', title: multTitle, text: fmtMult(r.combined_multiplier) }),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, farm plan and comparables.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('mult', 'Model ×'),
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
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. The top 24 by market cap, set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // TVL against implied value, log scales: one dot per pre-token row, the fitted line through
  // them, and the live-token protocols' actual market caps for contrast. The pre-token dots sit
  // exactly on the line — implied value comes from TVL alone — while the live dots scatter
  // around it, which is what the R² 0.19 looks like. Pure inline SVG, built as markup
  // (no namespace literal, no network).
  function scatter() {
    var rows = DATA.rows;
    var live = DATA.live || [];
    var xs = rows.map(function (r) { return Math.log10(Math.max(1, r.tvl_usd)); });
    var ys = rows.map(function (r) { return Math.log10(Math.max(1, r.implied_value_usd)); });
    live.forEach(function (r) {
      xs.push(Math.log10(Math.max(1, r.tvl_usd)));
      ys.push(Math.log10(Math.max(1, r.mcap_usd || 1)));
    });
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs));
    var y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    var W = 660, H = 280, L = 58, R = 36, T = 12, B = 34;
    var px = function (x) { return L + (x - x0) / (x1 - x0) * (W - L - R); };
    var py = function (y) { return T + (1 - (y - y0) / (y1 - y0)) * (H - T - B); };
    var f2 = function (n) { return Math.round(n * 100) / 100; };
    function tickFmt(v) {
      if (v >= 9) return '$' + Math.round(Math.pow(10, v - 9)) + 'B';
      if (v >= 6) return '$' + Math.round(Math.pow(10, v - 6)) + 'M';
      return '$' + Math.round(Math.pow(10, v - 3)) + 'K';
    }
    var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var parts = ['<svg viewBox="0 0 ' + W + ' ' + H + '" class="scatter" role="img" aria-label="Scatter of TVL against implied value for pre-token rows and actual market cap for live-token protocols, log scales, with the fitted line">'];
    var gx;
    for (gx = x0; gx <= x1; gx++) {
      parts.push('<line x1="' + f2(px(gx)) + '" y1="' + T + '" x2="' + f2(px(gx)) + '" y2="' + (H - B) + '" class="grid"/>');
      parts.push('<text x="' + f2(px(gx)) + '" y="' + (H - B + 18) + '" class="axis" text-anchor="middle">' + tickFmt(gx) + '</text>');
    }
    var gy;
    for (gy = y0; gy <= y1; gy++) {
      parts.push('<line x1="' + L + '" y1="' + f2(py(gy)) + '" x2="' + (W - R) + '" y2="' + f2(py(gy)) + '" class="grid"/>');
      parts.push('<text x="' + (L - 8) + '" y="' + f2(py(gy) + 4) + '" class="axis" text-anchor="end">' + tickFmt(gy) + '</text>');
    }
    parts.push('<text x="' + f2((L + W - R) / 2) + '" y="' + (H - 4) + '" class="axis-label" text-anchor="middle">TVL (log scale)</text>');
    parts.push('<text x="0" y="0" class="axis-label" text-anchor="middle" transform="translate(14 ' + f2((T + H - B) / 2) + ') rotate(-90)">Implied value (log scale)</text>');
    // The fitted line: log10(implied) = (a + b * ln TVL) / ln 10.
    var f = DATA.fit;
    var ln10 = Math.log(10);
    var yAt = function (lx) { return (f.intercept + f.slope * lx * ln10) / ln10; };
    parts.push('<line x1="' + f2(px(x0)) + '" y1="' + f2(py(yAt(x0))) + '" x2="' + f2(px(x1)) + '" y2="' + f2(py(yAt(x1))) + '" class="fit-line"/>');
    rows.forEach(function (r, i) {
      parts.push('<circle cx="' + f2(px(xs[i])) + '" cy="' + f2(py(ys[i])) + '" r="3" class="' + (r.watchlist ? 'dot watch' : 'dot') + '"><title>' + esc('#' + r.rank + ' ' + r.name + ' — TVL ' + fmtUsd(r.tvl_usd) + ', implied ' + fmtUsd(r.implied_value_usd)) + '</title></circle>');
    });
    live.forEach(function (r) {
      parts.push('<circle cx="' + f2(px(Math.log10(Math.max(1, r.tvl_usd)))) + '" cy="' + f2(py(Math.log10(Math.max(1, r.mcap_usd || 1)))) + '" r="3.5" class="dot live"><title>' + esc(r.name + ' (live token) — TVL ' + fmtUsd(r.tvl_usd) + ', market cap ' + fmtUsd(r.mcap_usd)) + '</title></circle>');
    });
    parts.push('</svg>');
    return el('div', { class: 'scatter-wrap' },
      el('h3', { text: 'TVL against implied value — every row, log scales' }),
      el('div', { html: parts.join('') }),
      el('p', { class: 'note', text: 'Teal and amber dots are the ' + rows.length + ' pre-token rows (amber: watchlist): they sit exactly on the fitted line, because implied value comes from TVL alone. The white dots are the ' + live.length + ' live-token protocols\u2019 actual market caps — their scatter around the line is what R² ' + DATA.fit.r_squared.toFixed(2) + ' looks like: TVL explains about a fifth of a token\u2019s market cap, so the ranking is a rough estimate, not a price.' })
    );
  }

  function modelPanel() {
    var fit = DATA.fit;
    var m = DATA.model;
    var bt = DATA.backtest;
    var btRows = (bt && bt.candidates ? bt.candidates : []).map(function (c) {
      var win = bt.winner === c.name;
      return el('tr', { class: win ? 'winner' : null },
        el('td', null, el('b', { text: c.name }), win ? el('span', { class: 'badge', text: 'SHIPPED' }) : null),
        el('td', { class: 'num', text: c.slug_log_rmse.toFixed(2) }),
        el('td', { class: 'num', text: c.time_log_rmse.toFixed(2) }),
        el('td', { class: 'num', text: c.five_split_mean_log_rmse.toFixed(2) }),
        el('td', { class: 'num', text: ((c.slug_mape + c.time_mape) / 2 * 100).toFixed(0) + '%' })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'note', text: 'One function scores every row, fitted from the snapshot\u2019s own tokenized protocols. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'log(mcap) = ', el('b', { text: fit.intercept.toFixed(2) }), ' + ', el('b', { text: fit.slope.toFixed(2) }), ' x log(TVL)   ·   R² = ', el('b', { text: fit.r_squared.toFixed(2) }), ', n = ', el('b', { text: String(fit.n) }),
        el('br'),
        'implied = round( exp(', el('b', { text: fit.intercept.toFixed(2) }), ' + ', el('b', { text: fit.slope.toFixed(2) }), ' x log(TVL) ) )   —   every multiplier is x1.00 in ', el('b', { text: DATA.model_version }), ': the backtest below set them to one.'
      ),
      scatter(),
      el('div', { class: 'model-cols' },
        el('div', null,
          el('h3', { text: 'What the fit means' }),
          el('p', { class: 'note', text: 'TVL explains only about a fifth of a token\u2019s market cap (R² ' + fit.r_squared.toFixed(2) + '), so the ranking is a rough estimate: a protocol twice as large in TVL is typically worth about 2^' + fit.slope.toFixed(2) + ' = ' + Math.pow(2, fit.slope).toFixed(2) + 'x as much, all else equal. radar-2 added shrunk category effects and growth, maturity and breadth multipliers on top of this fit; v3 tried fitted growth and category-age signals as well. The best of them won the two headline splits narrowly but lost the other three, and its fitted growth coefficient was implausible, so the plain fit stays — the table proves it instead of asserting a richer model. Age is the time since the protocol was first listed; an unlisted age uses ' + m.unknown_age_days + ' days. This is an estimate, not a price.' })
        ),
        el('div', null,
          el('h3', { text: 'Backtest: out-of-sample error (log-RMSE)' }),
          el('div', { class: 'cat-table' },
            el('table', null,
              el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Candidate' }), el('th', { scope: 'col', text: 'Slug split' }), el('th', { scope: 'col', text: 'Time split' }), el('th', { scope: 'col', text: '5-split mean' }), el('th', { scope: 'col', text: 'MAPE' }))),
              el('tbody', null, btRows)
            )
          ),
          el('p', { class: 'note', text: 'Five deterministic splits of the ' + (bt ? bt.n : fit.n) + ' tokenized protocols: every 2nd protocol by slug held out; the older half by listing date training while the newer half tests; every 3rd by slug held out; the newer half training while the older half tests; and the slug split swapped. Each candidate is fitted on the train split only and scored on its test split. Lower is better; the winner is the lowest 5-split mean, so a candidate that wins two splits by luck and loses the other three does not ship. The grid-searched weights were picked on the train split, so their test error stays honest.' })
        )
      ),
      el('p', { class: 'note' },
        el('b', { text: 'Coverage: ' }), DATA.watchlist_size + ' of ' + DATA.watchlist_size + ' watchlist protocols are on the board. ',
        el('b', { text: 'Provenance: ' }), 'snapshot ' + DATA.as_of + ', ' + DATA.source + '; watchlist floor $' + Math.round(DATA.floor_usd / 1e6) + 'M; 758 protocols in the snapshot, ' + DATA.board_size + ' rankable.'
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function whyLine(row, other) {
    var tvlRatio = other.tvl_usd / row.tvl_usd;
    var multRatio = other.combined_multiplier / row.combined_multiplier;
    var side = other.rank < row.rank ? 'Ranks above this row: ' : 'Ranks below this row: ';
    if (Math.abs(Math.log(tvlRatio)) >= Math.abs(Math.log(multRatio))) {
      return side + 'its TVL is ' + fmtUsd(other.tvl_usd) + ' against ' + fmtUsd(row.tvl_usd) + '.';
    }
    return side + 'its model multiple is x' + other.combined_multiplier.toFixed(2) + ' against x' + row.combined_multiplier.toFixed(2) + '.';
  }

  function comparables(row) {
    var same = DATA.rows.filter(function (r) { return r.slug !== row.slug && r.category === row.category; });
    same.sort(function (a, b) { return Math.abs(Math.log(a.implied_value_usd) - Math.log(row.implied_value_usd)) - Math.abs(Math.log(b.implied_value_usd) - Math.log(row.implied_value_usd)); });
    var list = same.slice(0, 5);
    if (list.length === 0) return null;
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'Comparables in ' + (row.category || 'the same category') }),
      el('p', { class: 'sub', text: 'Nearest by implied value, same category. Select one to open it.' }),
      el('ul', { class: 'comps' }, list.map(function (r) {
        return el('li', null, el('button', { type: 'button', onclick: function () { openDetail(r.slug); } },
          el('span', { text: '#' + r.rank + ' ' + r.name }),
          el('span', { text: fmtUsd(r.implied_value_usd) + ' · TVL ' + fmtUsd(r.tvl_usd) + ' · x' + r.combined_multiplier.toFixed(2) }),
          el('span', { class: 'why', text: whyLine(row, r) })));
      }))
    );
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var recomputed = impliedOf(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · Watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · TVL ' + fmtUsd(row.tvl_usd) })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value — the model\u2019s working' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Base fit exp(a + b·log TVL + category)' }), el('b', { class: 'num', text: fmtUsd(row.base_fit_value_usd) })),
        el('div', null, el('span', { text: 'Category effect (' + (row.category || 'no category') + ')' }), el('b', { class: 'num', text: (row.category_effect >= 0 ? '+' : '') + row.category_effect.toFixed(2) + ' log → x' + row.category_multiplier.toFixed(2) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) + ' → x' + row.growth_multiplier.toFixed(2) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) + ' → x' + row.maturity_multiplier.toFixed(2) })),
        el('div', null, el('span', { text: 'Chains (' + (row.chains ? row.chains.length : 0) + ')' }), el('b', { class: 'num', text: 'x' + row.breadth_multiplier.toFixed(2) })),
        el('div', null, el('span', { text: 'Combined multiplier' }), el('b', { class: 'num', text: 'x' + row.combined_multiplier.toFixed(2) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num good', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': log(mcap) = ' + DATA.fit.intercept.toFixed(2) + ' + ' + DATA.fit.slope.toFixed(2) + ' x log(TVL), R² ' + DATA.fit.r_squared.toFixed(2) + '. Every multiplier is x1.00: the backtest (16 candidates, five splits) found no multiplier that improved out-of-sample error. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — ' + row.farm_steps.length + ' steps' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    var comps = comparables(row);
    if (comps) dialog.appendChild(comps);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(modelStrip());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
