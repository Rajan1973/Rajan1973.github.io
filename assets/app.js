/* NIFTY & BEYOND — unified reader.
   Vanilla, no build step. Hash routing so GitHub Pages needs no rewrites.
   Data: data/reports.json (daily briefs) + data/sectors.json (sector desk scaffold).
   The daily report and the RRG app are embedded in-place via iframe. No market data
   is read in this shell — every number lives inside the linked report / RRG app. */

'use strict';

const state = {
  reports: [],
  sectors: [],
  catalysts: [],                                    // data/catalysts.json (stock catalyst briefings)
  snapshot: null,                                   // data/sector-snapshot.json (stock returns per review)
  desk: { quarter: null, sector: 'all', stock: '' }, // Sector research filters; quarter null = newest
  siteBase: 'https://rajan1973.github.io/',   // canonical public home of the reports (external links)
  embedBase: 'https://rajan1973.github.io/',  // where the report iframe pulls from (see resolveEmbedBase)
  bloggerUrl: 'https://nifty-vanakkam.blogspot.com',
  quarter: 'Q1 FY27',
  route: { name: 'home', param: null },
  search: { open: false, q: '', sel: 0 },
  archive: { q: '', kind: 'all', layout: 'cards' },
  ready: false,
  sidebarCollapsed: false,
  error: null,
};

const KIND_LABEL = { daily: 'Daily brief', expiry: 'Expiry special', fo: 'F&O analysis', weekly: 'Weekly review' };

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, kids = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v != null) n.setAttribute(k, v);
  }
  for (const kid of [].concat(kids)) if (kid != null) n.append(kid);
  return n;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const join = (base, p) => (/^https?:/i.test(p) ? p : (base === '/' ? '' : base.replace(/\/$/, '')) + '/' + p.replace(/^\//, ''));
// iframe source. In production the app ships in the SAME repo as reports/ and sectors/,
// so on GitHub Pages AND on Vercel these are same-origin ("/reports/…", "/sectors/…") and the
// frame can auto-size. On localhost there is nothing local to serve, so fall back to the
// absolute GitHub Pages URL (cross-origin → the frame keeps its own scrollbar).
const embedUrl = (p) => join(state.embedBase, p);
// canonical public URL — always the real GitHub Pages page, for "open in new tab".
const pageUrl = (p) => join(state.siteBase, p);

function resolveEmbedBase(configured) {
  const host = location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '';
  return local ? state.siteBase : (configured || '/');
}

/* ---------- routing ---------- */
function parseHash() {
  const h = (location.hash || '#/').replace(/^#\/?/, '');
  const [name, param] = h.split('/');
  const known = ['home', 'report', 'rotation', 'sectors', 'catalysts', 'archive'];
  return { name: known.includes(name) ? name : 'home', param: param || null };
}
function go(hash) { location.hash = hash; }
window.addEventListener('hashchange', () => { state.route = parseHash(); render(); window.scrollTo(0, 0); });

/* ---------- data ---------- */
async function boot() {
  state.route = parseHash();
  try { state.sidebarCollapsed = localStorage.getItem('nb-sidebar') === 'collapsed'; } catch (_) { /* storage blocked */ }
  try {
    const [r, s] = await Promise.all([
      fetch('data/reports.json').then((x) => { if (!x.ok) throw new Error('reports.json ' + x.status); return x.json(); }),
      fetch('data/sectors.json').then((x) => { if (!x.ok) throw new Error('sectors.json ' + x.status); return x.json(); }),
    ]);
    state.reports = r.reports || [];
    state.sectors = s.sectors || [];
    state.catalysts = await fetch('data/catalysts.json').then((x) => (x.ok ? x.json() : { catalysts: [] })).then((x) => x.catalysts || []).catch(() => []);
    // optional: the desk still works without the snapshot, just without returns and notes
    state.snapshot = await fetch('data/sector-snapshot.json').then((x) => (x.ok ? x.json() : null)).catch(() => null);
    state.siteBase = r.site_base || state.siteBase;
    state.embedBase = resolveEmbedBase(r.embed_base);
    state.bloggerUrl = r.blogger || state.bloggerUrl;
    state.quarter = s.quarter || state.quarter;
    state.ready = true;
  } catch (e) {
    state.error = e.message || String(e);
  }
  render();
  wireGlobalKeys();
}

/* ---------- shell ---------- */
// stroke icons for the minimised sidebar (24-unit grid, drawn in currentColor)
const ICON = {
  "home": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>",
  "report": "<path d=\"M6 3h8l4 4v14H6z\"/><path d=\"M14 3v4h4M9 12h6M9 16h6\"/>",
  "rotation": "<path d=\"M20 12a8 8 0 0 1-14 5.3\"/><path d=\"M4 12a8 8 0 0 1 14-5.3\"/><path d=\"M18 3v4h-4M6 21v-4h4\"/>",
  "sectors": "<rect x=\"3\" y=\"3\" width=\"7.5\" height=\"7.5\"/><rect x=\"13.5\" y=\"3\" width=\"7.5\" height=\"7.5\"/><rect x=\"3\" y=\"13.5\" width=\"7.5\" height=\"7.5\"/><rect x=\"13.5\" y=\"13.5\" width=\"7.5\" height=\"7.5\"/>",
  "catalysts": "<path d=\"M13 2L4 14h7l-1 8 9-12h-7z\"/>",
  "archive": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"4\"/><path d=\"M5 8v12h14V8M10 12h4\"/>"
};
const svgIcon = (inner) => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';

const NAV = [
  { id: 'home', href: '#/', num: '01', label: "Today's close", count: () => '', icon: 'home' },
  { id: 'report', href: '#/report', num: '02', label: 'Daily report', count: () => String(state.reports.length), icon: 'report' },
  { id: 'rotation', href: '#/rotation', num: '03', label: 'Rotation · RRG', count: () => 'weekly', icon: 'rotation' },
  { id: 'sectors', href: '#/sectors', num: '04', label: 'Sector research', count: () => String(state.sectors.length), icon: 'sectors' },
  { id: 'catalysts', href: '#/catalysts', num: '05', label: 'Stock catalysts', count: () => String(state.catalysts.length), icon: 'catalysts' },
  { id: 'archive', href: '#/archive', num: '06', label: 'Archive', count: () => String(state.reports.length), icon: 'archive' },
];

function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  $('#app').classList.toggle('collapsed', state.sidebarCollapsed);
  const btn = $('.sidebar-toggle');
  const label = state.sidebarCollapsed ? 'Expand sidebar' : 'Minimise sidebar';
  if (btn) { btn.setAttribute('aria-label', label); btn.title = label; }
  try { localStorage.setItem('nb-sidebar', state.sidebarCollapsed ? 'collapsed' : 'expanded'); } catch (_) { /* storage blocked */ }
}

function sidebar() {
  const active = state.route.name;
  const label = state.sidebarCollapsed ? 'Expand sidebar' : 'Minimise sidebar';
  return el('aside', { class: 'sidebar' }, [
    el('div', { class: 'sb-top' }, [
      el('div', { class: 'brand-plate' }, [
        el('img', { src: 'assets/logo.webp', alt: 'Nifty & Beyond — what the index doesn’t tell you', width: '640', height: '463' }),
      ]),
      el('div', { class: 'mono-mark', text: 'N&B', 'aria-hidden': 'true' }),
      el('button', { class: 'sidebar-toggle', type: 'button', 'aria-label': label, title: label, onclick: toggleSidebar,
        html: svgIcon(state.sidebarCollapsed ? '<path d="M9 6l6 6-6 6"/>' : '<path d="M15 6l-6 6 6 6"/>') }),
    ]),
    el('button', { class: 'search-trigger', type: 'button', title: 'Search everything', onclick: () => openSearch() }, [
      el('span', { class: 'k', html: svgIcon('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>') }),
      el('span', { class: 'lbl', text: 'Search everything' }),
      el('span', { class: 'kbd', text: navigator.platform.toLowerCase().includes('mac') ? '⌘K' : 'Ctrl K' }),
    ]),
    el('nav', { class: 'nav' }, NAV.map((n) =>
      el('a', { href: n.href, class: n.id === active ? 'active' : '', title: n.label }, [
        el('span', { class: 'ico', html: svgIcon(ICON[n.icon] || '') }),
        el('span', { class: 'num', text: n.num }),
        el('span', { class: 'lbl', text: n.label }),
        el('span', { class: 'cnt' }, [n.count()]),
      ])
    )),
    el('div', { class: 'sidebar-foot' }, [
      el('div', { class: 'rule' }),
      el('div', { class: 'disc', text: 'Educational and research use only. Not investment advice.' }),
    ]),
  ]);
}

function pageHead(kicker, title, meta) {
  return el('header', { class: 'page-head' }, [
    el('div', { class: 'titles' }, [
      el('div', { class: 'kicker', text: kicker }),
      el('h1', { class: 'page-title', text: title }),
    ]),
    meta ? el('div', { class: 'head-meta' }, meta.map((m) =>
      el('div', {}, [
        el('div', { class: 'lab', text: m.lab }),
        el('div', { class: 'val' + (m.gold ? ' gold' : ''), text: m.val }),
      ])
    )) : null,
  ]);
}

/* ---------- views ---------- */
function render() {
  const root = $('#app');
  root.textContent = '';
  root.classList.toggle('collapsed', state.sidebarCollapsed);

  if (state.error) {
    root.append(sidebar(), el('main', { class: 'main' }, [
      pageHead('NIFTY & BEYOND', 'Something is missing'),
      el('div', { class: 'state-msg', html:
        `Could not load the manifest — <code>${esc(state.error)}</code>.<br>` +
        `Serve this folder over HTTP (not <code>file://</code>): <code>python -m http.server</code> or any static server.` }),
    ]));
    return;
  }
  if (!state.ready) {
    root.append(sidebar(), el('main', { class: 'main' }, [el('div', { class: 'state-msg', text: 'Loading…' })]));
    return;
  }

  const view = { home: viewHome, report: viewReport, rotation: viewRotation, sectors: viewSectors, catalysts: viewCatalysts, archive: viewArchive }[state.route.name];
  root.append(sidebar(), view());
  if (state.search.open) root.append(searchOverlay());
}

function viewHome() {
  const latest = state.reports[0];
  const rest = state.reports.slice(1, 7);
  const main = el('main', { class: 'main' }, [
    pageHead('Post-market intelligence', 'The close, read in full', [
      { lab: 'Latest', val: latest ? latest.date_short : '—' },
      { lab: 'Editions', val: String(state.reports.length), gold: true },
    ]),
    el('div', { class: 'view' }, [
      el('div', { class: 'home-grid' }, [
        el('section', { class: 'hero' }, [
          latest ? el('div', { class: 'hero-latest' }, [
            el('div', { class: 'eyebrow' }, [
              el('span', {}, [el('span', { class: 'live-dot' }), 'Latest edition']),
              el('span', { class: 'badge ' + latest.k, text: latest.kind }),
            ]),
            el('h2', { class: 'hl', text: latest.headline }),
            el('div', { class: 'dateline', text: latest.date_long }),
            el('div', { class: 'chips' }, (latest.tags || []).map((t) => el('span', { class: 'chip', text: t }))),
            el('span', { class: 'cta', text: 'Read the full report →', onclick: () => go('#/report/' + latest.id) }),
          ]) : null,
          el('div', { class: 'hero-side' }, [
            jumpCard('Daily report', 'Every edition, read inside the shell — no tab-hopping.', '#/report', 0),
            jumpCard('Rotation · RRG', 'Live weekly relative-rotation graph for Nifty indices and your own watchlists.', '#/rotation', 1),
            jumpCard('Sector research', (() => {
              const p = state.sectors.filter((s) => s.status === 'published' && s.path).length;
              return p ? p + ' of ' + state.sectors.length + ' ' + state.quarter + ' sector reviews are live.'
                       : state.sectors.length + ' ' + state.quarter + ' sector reviews — wired, awaiting publication.';
            })(), '#/sectors', 2),
          ]),
        ]),
        el('section', {}, [
          el('div', { class: 'sec-row' }, [
            el('h2', { class: 'sec', text: 'Recent editions' }),
            el('a', { href: '#/archive', class: 'hint', text: 'Full archive →' }),
          ]),
          el('div', { class: 'recent' }, rest.map((r, i) =>
            el('a', { href: '#/report/' + r.id, class: 'stagger', style: '--i:' + i }, [
              el('span', { class: 'rd', text: r.date_short }),
              el('span', { class: 'rk k-' + r.k, text: r.kind }),
              el('span', { class: 'rt', text: r.headline }),
              el('span', { class: 'ra', text: '→' }),
            ])
          )),
        ]),
      ]),
    ]),
  ]);
  return main;
}

function jumpCard(title, desc, href, i) {
  return el('div', { class: 'jump stagger', style: '--i:' + (i || 0), onclick: () => go(href) }, [
    el('div', { class: 'jt', text: title }),
    el('div', { class: 'jd', text: desc }),
    el('div', { class: 'arr', text: '↗' }),
  ]);
}

/* Generic embedded-document frame with same-origin auto-height + cross-origin fallback.
   opts.innerScroll: the frame is one viewport tall and scrolls inside itself, so the
   document's own sticky bars (the daily brief's section links) stay on screen, exactly as
   on the standalone page. When the reader scrolls inside it, the page lines the frame up
   with the top of the window so no part of the report is hidden. */
function docFrame(src, titleText, sizedLabel, opts = {}) {
  const frame = el('iframe', { class: 'report-frame' + (opts.innerScroll ? ' inner-scroll' : ''), src, loading: 'eager', title: titleText });
  const hint = el('div', { class: 'frame-hint', text: 'Opens below · scroll within the frame' });
  const fit = () => {
    try {
      const nh = frame.contentDocument.documentElement.scrollHeight;
      if (nh > 400) { frame.style.height = nh + 'px'; frame.style.minHeight = '0'; hint.textContent = sizedLabel; return true; }
    } catch (_) { /* cross-origin */ }
    return false;
  };
  const pinOnScroll = () => {
    try {
      const win = frame.contentWindow;
      // keep section headings clear of the report's sticky link bar when a link is clicked
      const bar = frame.contentDocument.querySelector('.topbar');
      if (bar) {
        const pad = () => { frame.contentDocument.documentElement.style.scrollPaddingTop = (bar.offsetHeight + 8) + 'px'; };
        pad(); win.addEventListener('resize', debounce(pad, 200));
        // the report highlights the current section with a fixed 120px allowance; the bar is
        // taller than that, so re-mark the link from the bar's real height (runs after the
        // report's own handler, so this one wins)
        const doc = frame.contentDocument;
        const links = [...bar.querySelectorAll('a[href^="#"]')];
        const mark = () => {
          let cur = null;
          links.forEach((a) => { const t = doc.getElementById(a.getAttribute('href').slice(1)); if (t && t.getBoundingClientRect().top <= bar.offsetHeight + 24) cur = a; });
          if (cur) links.forEach((a) => a.classList.toggle('active', a === cur));
        };
        win.addEventListener('scroll', mark, { passive: true });
      }
      win.addEventListener('scroll', () => {
        const top = frame.getBoundingClientRect().top;
        if (win.scrollY > 0 && Math.abs(top) > 1) window.scrollTo(0, window.scrollY + top);
      }, { passive: true });
      return true;
    } catch (_) { return false; /* cross-origin */ }
  };
  frame.addEventListener('load', () => {
    if (opts.innerScroll) {
      hint.textContent = pinOnScroll() ? sizedLabel + ' · section links stay on top' : 'Opens below · scroll within the frame · full page ↗';
    } else if (fit()) {
      [300, 900, 2000].forEach((t) => setTimeout(fit, t));
      window.addEventListener('resize', debounce(fit, 200));
    } else {
      hint.textContent = 'Opens below · scroll within the frame · full page ↗';
    }
  });
  return { frame, hint };
}

function viewReport() {
  const id = state.route.param || (state.reports[0] && state.reports[0].id);
  const rep = state.reports.find((r) => r.id === id) || state.reports[0];
  const main = el('main', { class: 'main main-frame' });
  if (!rep) { main.append(el('div', { class: 'state-msg', text: 'No reports in the manifest yet.' })); return main; }

  const select = el('select', { onchange: (e) => go('#/report/' + e.target.value) },
    state.reports.map((r) => el('option', { value: r.id, selected: r.id === rep.id ? 'selected' : null },
      r.date_short + '  ·  ' + r.kind)));

  const { frame, hint } = docFrame(embedUrl(rep.path), 'NIFTY & BEYOND — ' + rep.date_long, 'Report · ' + rep.date_long, { innerScroll: true });

  main.append(
    pageHead('Daily brief', rep.headline, [
      { lab: 'Session', val: rep.date_short },
      { lab: 'Format', val: rep.kind, gold: true },
    ]),
    el('div', { class: 'report-bar' }, [
      select,
      el('span', { class: 'spacer' }),
      el('a', { class: 'linkout', href: pageUrl(rep.path), target: '_blank', rel: 'noopener', text: 'Open on GitHub Pages ↗' }),
      el('a', { class: 'linkout', href: state.bloggerUrl, target: '_blank', rel: 'noopener', text: 'Blogger ↗' }),
    ]),
    hint,
    el('div', { class: 'frame-wrap' }, [frame]),
  );
  return main;
}

function viewRotation() {
  return el('main', { class: 'main' }, [
    pageHead('Relative rotation', 'Where the money is moving', [
      { lab: 'Timeframe', val: 'Weekly' },
      { lab: 'Engine', val: 'v3 · JdK', gold: true },
    ]),
    el('div', { class: 'rrg-note', html:
      'Weekly Relative Rotation Graph — Nifty sectoral and broad-market indices, index constituents, and your own watchlists, measured against a benchmark. ' +
      'A weekly snapshot of the latest completed week, with a five-week trail &mdash; the chart header shows which week. Points are read from a baked dataset, not fetched live; the app does not recompute. ' +
      '<a href="rotation/user-manual.html" target="_blank" rel="noopener">User manual ↗</a> · ' +
      '<a href="rotation/" target="_blank" rel="noopener">Open full-screen ↗</a>' }),
    el('iframe', { class: 'rrg-frame', src: 'rotation/', title: 'India RRG — Relative Rotation', loading: 'eager' }),
  ]);
}

/* ---------- sector research desk: quarter / sector / stock filters + snapshot ---------- */
const pct = (v) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%');
const tone = (v) => (v == null || v === 0 ? '' : v > 0 ? ' up' : ' down');

// newest quarter with data is the default; the selector only offers quarters that have reviews
const qKey = (q) => { const m = String(q || '').match(/Q(\d)\s*FY(\d{2})/i); return m ? Number(m[2]) + Number(m[1]) / 10 : 0; };

function deskQuarter(quarters) {
  const q = state.desk.quarter;
  return q && quarters.includes(q) ? q : (quarters[0] || state.quarter);
}

function snapshotTable(rows) {
  const head = el('tr', {}, ['Sector', 'Stocks', 'POS · NEG · PND (3M)', '1M', '3M', '6M', '1Y', 'Delivered · partial · missed']
    .map((t, i) => el('th', { class: i > 0 ? 'r' : '', text: t })));
  const body = rows.map(({ s, sm }) => {
    if (!sm) {
      return el('tr', { class: 'snap-row none', onclick: () => go('#/sectors/' + s.id) }, [
        el('td', { class: 'snap-name', text: s.name }),
        el('td', { class: 'r', text: '—' }),
        el('td', { colspan: '6', class: 'dim', text: 'No stock-return table in this review yet' }),
      ]);
    }
    const n = sm.covered || 1;
    const bar = el('div', { class: 'bar' }, [
      el('span', { class: 'b-pos', style: 'width:' + (100 * sm.pos3m / n) + '%' }),
      el('span', { class: 'b-neg', style: 'width:' + (100 * sm.neg3m / n) + '%' }),
    ]);
    const counts = el('div', { class: 'bar-counts' }, [
      el('span', { class: 'up', text: sm.pos3m }), ' · ',
      el('span', { class: 'down', text: sm.neg3m }), ' · ',
      el('span', { class: 'dim', text: sm.pnd3m }),
    ]);
    const m = sm.median;
    const v = sm.verdicts;
    return el('tr', { class: 'snap-row', onclick: () => go('#/sectors/' + s.id) }, [
      el('td', { class: 'snap-name', text: s.name }),
      el('td', { class: 'r', text: sm.covered }),
      el('td', {}, [bar, counts]),
      el('td', { class: 'r' + tone(m.mtd), text: pct(m.mtd) }),
      el('td', { class: 'r' + tone(m.r3m), text: pct(m.r3m) }),
      el('td', { class: 'r' + tone(m.r6m), text: pct(m.r6m) }),
      el('td', { class: 'r' + tone(m.r1y), text: pct(m.r1y) }),
      el('td', { class: 'r dim', text: v.del + ' · ' + v.part + ' · ' + v.miss }),
    ]);
  });
  return el('div', { class: 'snap-wrap' }, [el('table', { class: 'snap-table' }, [el('thead', {}, [head]), el('tbody', {}, body)])]);
}

function stockTable(hits) {
  const head = el('tr', {}, ['Sector', 'Results', 'CMP', '1M', '3M', '6M', '1Y'].map((t, i) => el('th', { class: i > 1 ? 'r' : '', text: t })));
  const body = hits.map(({ s, r }) => el('tr', { class: 'snap-row', onclick: () => go('#/sectors/' + s.id) }, [
    el('td', { class: 'snap-name', text: s.name + ' · ' + s.quarter }),
    el('td', { text: r.resultsDate || '—' }),
    el('td', { class: 'r', text: r.cmp == null ? '—' : r.cmp.toLocaleString('en-IN') }),
    el('td', { class: 'r' + tone(r.mtd), text: pct(r.mtd) }),
    el('td', { class: 'r' + tone(r.r3m), text: pct(r.r3m) }),
    el('td', { class: 'r' + tone(r.r6m), text: pct(r.r6m) }),
    el('td', { class: 'r' + tone(r.r1y), text: pct(r.r1y) }),
  ]));
  return el('div', { class: 'snap-wrap' }, [el('table', { class: 'snap-table' }, [el('thead', {}, [head]), el('tbody', {}, body)])]);
}

function viewSectors() {
  if (state.route.param) return viewSectorDoc(state.route.param);
  if (!state.snapshot) return viewSectorsCardsOnly();

  const snap = state.snapshot;
  const desk = state.desk;
  const pubs = state.sectors.filter((s) => s.status === 'published' && s.path);
  const quarters = [...new Set(pubs.map((s) => s.quarter))].sort((a, b) => qKey(b) - qKey(a));
  const q = deskQuarter(quarters);
  const byId = new Map(snap.sectors.map((d) => [d.id, d]));
  // every published review in the quarter appears, even if the snapshot file is behind
  const inQ = pubs.filter((m) => m.quarter === q).map((m) => byId.get(m.id) || {
    id: m.id, name: m.name, quarter: m.quarter, path: m.path, hasReturns: false, summary: null, stocks: [], notes: [],
  });
  const tickers = new Map();
  for (const s of inQ) for (const r of s.stocks) if (r.ticker && !tickers.has(r.ticker)) tickers.set(r.ticker, r.name);

  // filters: sector narrows the table and grid; stock keeps only sectors whose review covers it
  const shown = inQ.filter((s) => (desk.sector === 'all' || s.id === desk.sector) && (!desk.stock || s.stocks.some((r) => r.ticker === desk.stock)));
  const withRet = shown.filter((s) => s.hasReturns);
  const noRet = shown.filter((s) => !s.hasReturns);
  const ranked = withRet.map((s) => ({ s, sm: s.summary }))
    .sort((a, b) => (b.sm.median.r3m ?? -Infinity) - (a.sm.median.r3m ?? -Infinity));
  const hits = desk.stock
    ? shown.map((s) => ({ s, r: s.stocks.find((r) => r.ticker === desk.stock) })).filter((x) => x.r)
    : [];

  const reset = () => { desk.sector = 'all'; desk.stock = ''; };
  const qSeg = el('div', { class: 'seg' }, quarters.map((x, i) => el('button', {
    class: x === q ? 'on' : '',
    onclick: () => { desk.quarter = x; reset(); render(); },
  }, [x + (i === 0 ? ' · latest' : '')])));
  const sectorSel = el('select', { class: 'desk-select', 'aria-label': 'Sector', onchange: (e) => { desk.sector = e.target.value; desk.stock = ''; render(); } },
    [el('option', { value: 'all', text: 'All sectors' })].concat(inQ.map((s) => el('option', { value: s.id, text: s.name, selected: desk.sector === s.id ? 'selected' : null }))));
  const stockSel = el('select', { class: 'desk-select', 'aria-label': 'Stock', onchange: (e) => { desk.stock = e.target.value; render(); } },
    [el('option', { value: '', text: 'All stocks' })].concat([...tickers].sort((a, b) => a[1].localeCompare(b[1]))
      .map(([t, n]) => el('option', { value: t, text: n + ' · ' + t, selected: desk.stock === t ? 'selected' : null }))));
  const filters = el('div', { class: 'desk-bar' }, [qSeg, sectorSel, stockSel,
    el('button', { class: 'desk-reset', onclick: () => { reset(); render(); }, text: 'Reset' })]);

  // notes: curated "included in error" flags and auto-detected template rows
  const notes = shown.flatMap((s) => (s.notes || []).map((n) => ({ s, n })));
  const notesBox = notes.length ? el('div', { class: 'desk-notes' }, [
    el('div', { class: 'dn-head', text: 'Notes on coverage · ' + notes.length }),
    ...notes.map(({ s, n }) => el('div', { class: 'dn-row' }, [
      el('span', { class: 'dn-sector', text: s.name + ' · ' + n.ticker }), el('span', { text: n.note }),
    ])),
  ]) : null;

  const quarterWithRet = inQ.filter((s) => s.hasReturns).length; // whole quarter, not the filtered view
  const coverage = inQ.length - quarterWithRet;
  const lede = q + ': ' + quarterWithRet + ' of ' + inQ.length + ' reviews carry stock-return data' +
    (coverage ? ' — the other ' + coverage + ' have no usable stock-return figures yet; they are listed greyed out below.' : '.');

  const cards = state.sectors.filter((s) => s.quarter === q && (desk.sector === 'all' || s.id === desk.sector)
    && (!desk.stock || shown.some((x) => x.id === s.id)));
  const grid = el('div', { class: 'sector-grid' }, cards.map((s, i) => {
    const published = s.status === 'published' && s.path;
    const card = el('div', { class: 'sector-card stagger' + (published ? ' published' : ''), style: '--i:' + (i % 16) }, [
      el('div', { class: 'sc-top' }, [el('div', { class: 'sc-name', text: s.name }), el('div', { class: 'sc-q', text: s.quarter || state.quarter })]),
      el('div', { class: 'sc-note', text: s.note || '' }),
      el('div', { class: 'sc-foot' }, [
        el('span', { text: published ? 'Published' : 'Review pending' }),
        el('span', { class: 'go', text: published ? 'Open review →' : 'Wired' }),
      ]),
    ]);
    if (published) card.addEventListener('click', () => go('#/sectors/' + s.id));
    return card;
  }));

  const body = [filters, el('p', { class: 'lede', text: lede }), notesBox];
  if (desk.stock) {
    const name = tickers.get(desk.stock) || desk.stock;
    body.push(el('div', { class: 'sec-row' }, [el('h2', { class: 'sec', text: name + ' — across reviews, ' + q }),
      el('span', { class: 'hint', text: hits.length + ' review' + (hits.length === 1 ? '' : 's') })]));
    body.push(hits.length ? stockTable(hits) : el('p', { class: 'lede', text: 'Not covered by any review in this quarter.' }));
  } else if (shown.length) {
    body.push(el('div', { class: 'sec-row' }, [el('h2', { class: 'sec', text: 'Sector snapshot · ' + q }),
      el('span', { class: 'hint', text: 'Ranked by median 3M return · ' + withRet.length + ' of ' + shown.length + ' with data' })]));
    body.push(snapshotTable(ranked.concat(noRet.map((s) => ({ s, sm: null })))));
  }
  body.push(el('div', { class: 'sec-row' }, [el('h2', { class: 'sec', text: 'Reviews' }), el('span', { class: 'hint', text: cards.length + ' shown' })]));
  body.push(grid);

  return el('main', { class: 'main' }, [
    pageHead('Sector earnings reviews', 'Sector research desk', [
      { lab: 'Quarter', val: q },
      { lab: 'Live', val: inQ.length + ' / ' + state.sectors.filter((s) => s.quarter === q).length, gold: true },
    ]),
    el('div', { class: 'view' }, body),
  ]);
}

// fallback when the snapshot file is missing: the plain card ladder, as before
function viewSectorsCardsOnly() {
  const pub = state.sectors.filter((s) => s.status === 'published' && s.path);
  const grid = el('div', { class: 'sector-grid' }, state.sectors.map((s, i) => {
    const published = s.status === 'published' && s.path;
    const card = el('div', { class: 'sector-card stagger' + (published ? ' published' : ''), style: '--i:' + (i % 16) }, [
      el('div', { class: 'sc-top' }, [
        el('div', { class: 'sc-name', text: s.name }),
        el('div', { class: 'sc-q', text: s.quarter || state.quarter }),
      ]),
      el('div', { class: 'sc-note', text: s.note || '' }),
      el('div', { class: 'sc-foot' }, [
        el('span', { text: published ? 'Published' : 'Review pending' }),
        el('span', { class: 'go', text: published ? 'Open review →' : 'Wired' }),
      ]),
    ]);
    if (published) card.addEventListener('click', () => go('#/sectors/' + s.id));
    return card;
  }));

  const lede = pub.length
    ? pub.length + ' of ' + state.sectors.length + ' ' + state.quarter + ' sector reviews are live. Each opens in place; the ladder doubles as the index.'
    : 'No sector review has been published yet. Every sector below is wired to receive one — each review attaches in place as it is generated.';

  return el('main', { class: 'main' }, [
    pageHead('Sector earnings reviews', 'Sector research desk', [
      { lab: 'Quarter', val: state.quarter },
      { lab: 'Live', val: pub.length + ' / ' + state.sectors.length, gold: true },
    ]),
    el('div', { class: 'view' }, [
      el('p', { class: 'lede', text: lede }),
      grid,
    ]),
  ]);
}

/* ---------- stock catalyst briefings: list, then each briefing in place ---------- */
function viewCatalysts() {
  if (state.route.param) return viewCatalystDoc(state.route.param);
  const items = state.catalysts.filter((c) => c.status === 'published' && c.path);
  const grid = el('div', { class: 'sector-grid' }, items.map((c, i) => {
    const card = el('div', { class: 'sector-card published stagger', style: '--i:' + (i % 16) }, [
      el('div', { class: 'sc-top' }, [el('div', { class: 'sc-name', text: c.title }), el('div', { class: 'sc-q', text: c.asOf })]),
      el('div', { class: 'sc-note', text: c.note || '' }),
      el('div', { class: 'sc-foot' }, [el('span', { text: 'Data to ' + (c.dataCutoff || c.asOf) }), el('span', { class: 'go', text: 'Open briefing →' })]),
    ]);
    card.addEventListener('click', () => go('#/catalysts/' + c.id));
    return card;
  }));
  return el('main', { class: 'main' }, [
    pageHead('Stock catalysts', 'Stock catalyst desk', [
      { lab: 'Briefings', val: String(items.length), gold: true },
    ]),
    el('div', { class: 'view' }, [
      el('p', { class: 'lede', text: items.length ? 'Material corporate catalysts for Indian stocks, one living briefing per data cut. Each opens in place.' : 'No catalyst briefing has been published yet.' }),
      grid,
    ]),
  ]);
}

function viewCatalystDoc(id) {
  const c = state.catalysts.find((x) => x.id === id);
  const main = el('main', { class: 'main' });
  if (!c || c.status !== 'published' || !c.path) {
    main.append(pageHead('Stock catalysts', 'Not found'),
      el('div', { class: 'state-msg', html: 'No published briefing for <code>' + esc(id) + '</code>. <a href="#/catalysts">Back to the desk →</a>' }));
    return main;
  }
  // catalysts/ ships inside this app, so the frame is same-origin and auto-sizes
  const { frame, hint } = docFrame(c.path, c.title, c.title + ' · data to ' + (c.dataCutoff || c.asOf));
  main.append(
    pageHead('Stock catalysts', c.title, [
      { lab: 'As of', val: c.asOf },
      { lab: 'Data to', val: c.dataCutoff || c.asOf, gold: true },
    ]),
    el('div', { class: 'report-bar' }, [
      el('a', { class: 'linkout', href: '#/catalysts', text: '← All briefings' }),
      el('span', { class: 'spacer' }),
      el('a', { class: 'linkout', href: pageUrl(c.path), target: '_blank', rel: 'noopener', text: 'Open full page ↗' }),
    ]),
    hint,
    el('div', { class: 'frame-wrap' }, [frame]),
  );
  return main;
}

function viewSectorDoc(id) {
  const s = state.sectors.find((x) => x.id === id);
  const main = el('main', { class: 'main' });
  if (!s || s.status !== 'published' || !s.path) {
    main.append(pageHead('Sector research', 'Not found'),
      el('div', { class: 'state-msg', html: 'No published review for <code>' + esc(id) + '</code>. <a href="#/sectors">Back to the desk →</a>' }));
    return main;
  }
  const published = state.sectors.filter((x) => x.status === 'published' && x.path);
  const select = el('select', { onchange: (e) => go('#/sectors/' + e.target.value) },
    published.map((x) => el('option', { value: x.id, selected: x.id === s.id ? 'selected' : null }, x.name + ' · ' + (x.quarter || state.quarter))));

  // sectors/ ships inside this app (deployed with it), so it is same-origin everywhere
  // incl. localhost — reference it relative and let the frame auto-size.
  const { frame, hint } = docFrame(s.path, (s.title || s.name), s.name + ' · ' + (s.quarter || state.quarter));

  main.append(
    pageHead('Sector earnings review', s.name, [
      { lab: 'Quarter', val: s.quarter || state.quarter },
      { lab: 'Desk', val: 'rajan-sector', gold: true },
    ]),
    el('div', { class: 'report-bar' }, [
      el('a', { class: 'linkout', href: '#/sectors', text: '← All sectors' }),
      select,
      el('span', { class: 'spacer' }),
      el('a', { class: 'linkout', href: pageUrl(s.path), target: '_blank', rel: 'noopener', text: 'Open full page ↗' }),
    ]),
    hint,
    el('div', { class: 'frame-wrap' }, [frame]),
  );
  return main;
}

function viewArchive() {
  const a = state.archive;
  const kinds = [['all', 'All'], ['daily', 'Daily'], ['expiry', 'Expiry'], ['weekly', 'Weekly'], ['fo', 'F&O']];
  const tokens = tokenize(a.q.trim());
  const filtered = state.reports.filter((r) => (a.kind === 'all' || r.k === a.kind) && reportMatches(r, tokens));

  const controls = el('div', { class: 'archive-controls' }, [
    el('div', { class: 'filter-box' }, [
      el('span', { class: 'k', text: '⌕' }),
      el('input', {
        type: 'text', value: a.q, placeholder: 'Filter by date, headline, stock or metric',
        oninput: (e) => { a.q = e.target.value; rerenderArchiveBody(); },
      }),
    ]),
    el('div', { class: 'seg' }, [
      segBtn('Cards', a.layout === 'cards', () => { a.layout = 'cards'; render(); }),
      segBtn('List', a.layout === 'list', () => { a.layout = 'list'; render(); }),
    ]),
    el('div', { class: 'kind-filters' }, kinds.map(([k, lbl]) =>
      el('button', { class: a.kind === k ? 'on' : '', onclick: () => { a.kind = k; render(); }, text: lbl })
    )),
  ]);

  const body = el('div', { id: 'arc-body' });
  fillArchiveBody(body, filtered, a.layout, tokens);

  return el('main', { class: 'main' }, [
    pageHead('Every report published', 'Archive', [
      { lab: 'Editions', val: String(state.reports.length) },
    ]),
    el('div', { class: 'view' }, [controls, body]),
  ]);
}

function segBtn(label, on, onclick) { return el('button', { class: on ? 'on' : '', onclick, text: label }); }

function rerenderArchiveBody() {
  const a = state.archive;
  const tokens = tokenize(a.q.trim());
  const filtered = state.reports.filter((r) => (a.kind === 'all' || r.k === a.kind) && reportMatches(r, tokens));
  const body = $('#arc-body');
  if (body) { body.textContent = ''; fillArchiveBody(body, filtered, a.layout, tokens); }
}

function fillArchiveBody(body, list, layout, tokens) {
  tokens = tokens || [];
  // when a match came only from a mentioned stock (not headline/tags), say so
  const mentionHit = (r) => {
    if (!tokens.length) return null;
    const hit = (r.mentions || []).filter((m) => tokens.some((t) => m.toLowerCase().includes(t)));
    return hit.length ? hit.slice(0, 3).join(', ') : null;
  };
  if (!list.length) { body.append(el('div', { class: 'state-msg', text: 'Nothing matches that filter.' })); return; }
  if (layout === 'cards') {
    body.append(el('div', { class: 'arc-cards' }, list.map((r, i) => {
      const mh = mentionHit(r);
      return el('div', { class: 'arc-card stagger', style: '--i:' + (i % 16), onclick: () => go('#/report/' + r.id) }, [
        el('div', { class: 'ac-head tint-' + r.k }, [
          el('span', { class: 'ac-kind k-' + r.k, text: r.kind }),
          el('span', { class: 'ac-date', text: r.date_short }),
        ]),
        el('div', { class: 'ac-body' }, [
          el('div', { class: 'ac-hl' }, [markMatches(r.headline, tokens)]),
          el('div', { class: 'ac-tags' }, (r.tags || []).slice(0, 4).map((t) => el('span', { class: 'ac-tag' }, [markMatches(t, tokens)]))),
          mh ? el('div', { class: 'ac-mention' }, [markMatches('Mentions ' + mh, tokens)]) : null,
        ]),
      ]);
    })));
  } else {
    body.append(el('div', { class: 'arc-list' }, list.map((r, i) => {
      const mh = mentionHit(r);
      return el('div', { class: 'arc-row stagger', style: '--i:' + (i % 16), onclick: () => go('#/report/' + r.id) }, [
        el('span', { class: 'rd', text: r.date_short }),
        el('span', { class: 'rk k-' + r.k, text: r.kind }),
        el('span', { class: 'rt' }, [markMatches(r.headline, tokens)]),
        el('span', { class: 'rtag' }, [markMatches(mh ? 'Mentions ' + mh : ((r.tags || [])[0] || ''), tokens)]),
        el('span', { class: 'ra', text: '↗' }),
      ]);
    })));
  }
  body.append(el('div', { class: 'arc-count', text: list.length + ' of ' + state.reports.length + ' reports · GitHub Pages' }));
}

/* ---------- search ---------- */
/* Single source of truth for what a report / sector is searchable by — used by
 * BOTH the global ⌘K overlay and the Archive page's own filter box, so a stock
 * ticker or a multi-word query behaves identically wherever you type it. */
function reportHay(r) {
  const ymd = r.id.slice(0, 10).replace(/-/g, '');
  return [r.headline, r.date_long, r.date_short, r.id, ymd, r.kind, ...(r.tags || []), ...(r.mentions || [])]
    .join(' ').toLowerCase();
}
function sectorHay(s) {
  return [s.name, s.title, s.note, 'sector review earnings', ...(s.covers || [])].join(' ').toLowerCase();
}

function buildIndex() {
  const out = [];
  out.push(
    { kind: 'Go', label: "Today's close", meta: 'Home', hay: 'home today close overview dashboard', act: () => go('#/') },
    { kind: 'Go', label: 'Daily report', meta: 'Latest edition', hay: 'daily report brief eod post market close nifty', act: () => go('#/report') },
    { kind: 'Go', label: 'Rotation · RRG', meta: 'Weekly graph', hay: 'rrg rotation relative strength momentum sector rotation graph', act: () => go('#/rotation') },
    { kind: 'Go', label: 'Sector research', meta: 'Earnings reviews', hay: 'sector research earnings review desk', act: () => go('#/sectors') },
    { kind: 'Go', label: 'Stock catalysts', meta: 'Catalyst briefings', hay: 'stock catalyst briefing orders capex funding', act: () => go('#/catalysts') },
    { kind: 'Go', label: 'Archive', meta: 'All reports', hay: 'archive history all reports past editions', act: () => go('#/archive') },
  );
  for (const r of state.reports) {
    out.push({
      kind: r.k === 'fo' ? 'F&O' : r.kind.split(' ')[0],
      label: r.headline, meta: r.date_short + ' · ' + r.kind,
      names: r.mentions || [],
      hay: reportHay(r),
      act: () => go('#/report/' + r.id),
    });
  }
  for (const s of state.sectors) {
    const live = s.status === 'published' && s.path;
    out.push({
      kind: 'Sector', label: s.name,
      meta: (s.quarter || state.quarter) + ' · ' + (live ? 'published' : 'pending'),
      names: s.covers || [],
      hay: sectorHay(s),
      act: () => go(live ? '#/sectors/' + s.id : '#/sectors'),
    });
  }
  return out;
}

function tokenize(s) { return s.toLowerCase().split(/[^a-z0-9&.:+₹%-]+/).filter(Boolean); }

/* AND-match: every query token must appear somewhere in the report's haystack
 * (headline, date, kind, tags, and the stocks it mentions). */
function reportMatches(r, tokens) {
  if (!tokens.length) return true;
  const hay = reportHay(r);
  return tokens.every((t) => hay.includes(t));
}

function scoreItem(item, tokens, phrase) {
  const label = item.label.toLowerCase();
  const meta = item.meta.toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (!item.hay.includes(t)) return -1;           // AND — every token must appear somewhere
    if (label.includes(t)) score += 6;
    else if (meta.includes(t)) score += 3;
    else score += 1;
  }
  if (phrase && item.hay.includes(phrase)) score += 4;
  if (phrase && label.includes(phrase)) score += 6;
  if (item.kind === 'Go') score += 1;
  return score;
}

function openSearch() { state.search = { open: true, q: '', sel: 0 }; render(); setTimeout(() => { const i = $('#search-input'); if (i) i.focus(); }, 0); }
function closeSearch() { state.search.open = false; render(); }

function searchResults() {
  const q = state.search.q.trim().toLowerCase();
  const idx = buildIndex();
  if (!q) return idx.filter((i) => i.kind === 'Go').concat(idx.filter((i) => i.kind !== 'Go').slice(0, 4)).slice(0, 24);
  const tokens = tokenize(q);
  if (!tokens.length) return [];
  const scored = idx
    .map((i) => ({ i, s: scoreItem(i, tokens, q) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 24);
  return scored.map(({ i }) => {
    // surface which listed company matched (sector reviews and daily briefs)
    if (i.names && i.names.length) {
      const hit = [...new Set(i.names.filter((c) => tokens.some((t) => c.toLowerCase().includes(t))))];
      if (hit.length) {
        const verb = i.kind === 'Sector' ? 'covers ' : 'names ';
        return { ...i, meta: i.meta.split(' · ')[0] + ' · ' + verb + hit.slice(0, 3).join(', ') + (hit.length > 3 ? ' +' + (hit.length - 3) : '') };
      }
    }
    return i;
  });
}

/* Build a fragment with query tokens wrapped in <mark>. Longest tokens first so
 * "apollo hosp" highlights "hosp" inside a word already covered by "apollo". */
function markMatches(text, tokens) {
  const frag = document.createDocumentFragment();
  const toks = [...tokens].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!toks.length) { frag.append(text); return frag; }
  const re = new RegExp('(' + toks.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(el('mark', { text: m[0] }));
    last = m.index + m[0].length;
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

function searchOverlay() {
  const hits = searchResults();
  const toks = tokenize(state.search.q.trim());
  if (state.search.sel >= hits.length) state.search.sel = Math.max(0, hits.length - 1);
  const list = el('div', { class: 'search-results' }, hits.map((h, i) =>
    el('div', { class: 'sr' + (i === state.search.sel ? ' sel' : ''), onclick: () => { closeSearch(); h.act(); } }, [
      el('span', { class: 'sr-kind', text: h.kind }),
      el('span', { class: 'sr-label' }, [markMatches(h.label, toks)]),
      el('span', { class: 'sr-meta' }, [markMatches(h.meta, toks)]),
    ])
  ));
  const panel = el('div', { class: 'search-panel', onclick: (e) => e.stopPropagation() }, [
    el('div', { class: 'sp-input' }, [
      el('span', { class: 'k', text: '⌕' }),
      el('input', {
        id: 'search-input', type: 'text', value: state.search.q,
        placeholder: 'Search reports, sectors, screens…', autocomplete: 'off',
        oninput: (e) => { state.search.q = e.target.value; state.search.sel = 0; refreshSearch(); },
        onkeydown: (e) => {
          const n = searchResults().length;
          if (e.key === 'ArrowDown') { e.preventDefault(); state.search.sel = Math.min(n - 1, state.search.sel + 1); refreshSearch(); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); state.search.sel = Math.max(0, state.search.sel - 1); refreshSearch(); }
          else if (e.key === 'Enter') { const h = searchResults()[state.search.sel]; if (h) { closeSearch(); h.act(); } }
        },
      }),
      el('span', { class: 'sp-esc', text: 'ESC', onclick: () => closeSearch() }),
    ]),
    list,
    el('div', { class: 'search-foot', text: (state.search.q ? hits.length + ' matches' : 'Reports, sectors and screens') + ' · enter opens' }),
  ]);
  return el('div', { class: 'overlay', onclick: () => closeSearch() }, [panel]);
}

function refreshSearch() {
  const root = $('#app');
  const old = $('.overlay', root);
  if (old) old.replaceWith(searchOverlay());
  const i = $('#search-input');
  if (i) { i.focus(); const v = i.value; i.value = ''; i.value = v; }
}

function wireGlobalKeys() {
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); state.search.open ? closeSearch() : openSearch(); }
    else if (e.key === 'Escape' && state.search.open) closeSearch();
  });
}

/* ---------- util ---------- */
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

boot();
