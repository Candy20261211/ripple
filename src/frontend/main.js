import { invoke } from '@forge/bridge';
import { t, lang, layerLabel, statusLabel } from './i18n.js';
import { computeRipple } from '../engine.js';
import { sampleNodes, SAMPLE_FOCUS } from '../sample.js';

const state = {
  change: { kind: 'delay', days: 3, lang: lang() },
  issueKey: null,
  data: null,
  sample: false,
  busy: false,
  again: false,
  seq: 0,
};

const wantsSample = () => new URLSearchParams(location.search).get('demo') === '1';

// The built-in demo graph, computed in the browser: no resolver round trip, no cold start,
// and it still works if the user has no permission to read the issue in front of them.
function sampleData() {
  const d = computeRipple(sampleNodes(), SAMPLE_FOCUS, state.change);
  return { ...d, sample: true };
}

const sampleBtn = (cls = '') =>
  `<button type="button" class="samplebtn ${cls}" data-sample="1">${t('sampleBtn')}</button>`;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

const withTimeout = (p, ms, label) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout:${label}`)), ms))]);

function applyI18n() {
  document.documentElement.lang = lang();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  const inp = $('keyinput');
  if (inp) inp.placeholder = t('keyPlaceholder');
  const lg = $('legend');
  if (lg) {
    lg.innerHTML = [
      ['focus', 'lgFocus'], ['risk', 'lgRisk'], ['ok', 'lgOk'], ['chain', 'lgChain'],
    ].map(([c, k]) => `<span><i class="lg ${c}"></i>${t(k)}</span>`).join('');
  }
}

async function boot() {
  applyI18n();
  try {
    const mod = await import('@forge/bridge');
    const ctx = await withTimeout(mod.view.getContext(), 1500, 'context');
    const ext = (ctx && ctx.extension) || {};
    state.issueKey =
      (ext.issue && ext.issue.key) ||
      new URLSearchParams(location.search).get('issueKey') ||
      null;
    state.projectKey =
      (ext.project && ext.project.key) ||
      (state.issueKey ? state.issueKey.split('-')[0] : null);
  } catch (e) {
    // not inside the Forge iframe (local check / demo fallback)
    state.dev = true;
    state.projectKey = state.projectKey || null;
  }

  // the full-page view has no issue context: offer a key input
  const kb = $('keybox');
  if (kb) {
    const pre = new URLSearchParams(location.search).get('issueKey');
    if (pre) {
      $('keyinput').value = pre;
      state.issueKey = state.issueKey || pre.toUpperCase();
    }
    kb.hidden = !state.dev && !!state.issueKey;
    kb.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = ($('keyinput').value || '').trim().toUpperCase();
      if (!v) return;
      state.issueKey = v;
      state.projectKey = v.split('-')[0];
      state.sample = false;
      run();
    });
  }

  // one click, no setup: any judge can see the product working before linking anything
  document.addEventListener('click', (ev) => {
    const b = ev.target && ev.target.closest ? ev.target.closest('[data-sample],[data-back]') : null;
    if (!b) return;
    ev.preventDefault();
    if (b.hasAttribute('data-sample')) {
      state.sample = true;
      state.seq += 1; // drop any resolver answer still in flight
      render(sampleData());
    } else {
      state.sample = false;
      state.data = null;
      run();
    }
  });

  // click a plan card to spotlight it (gold border); click again to clear
  document.addEventListener('click', (ev) => {
    const card = ev.target && ev.target.closest ? ev.target.closest('.plan') : null;
    if (!card) return;
    const was = card.classList.contains('pick');
    document.querySelectorAll('#plans .plan').forEach((p) => p.classList.remove('pick'));
    if (!was) card.classList.add('pick');
  });

  if (wantsSample()) state.sample = true;

  await run();
  window.addEventListener('resize', () => {
    if (state.sample) {
      render(sampleData());
      return;
    }
    if (state.data) render(state.data);
  });
  const btns = document.querySelectorAll('#ctrls button');
  btns.forEach((b) =>
    b.addEventListener('click', () => {
      btns.forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      state.change = { kind: b.dataset.kind, days: 3, lang: lang() };
      if (state.sample) render(sampleData());
      else run();
    })
  );
}

async function run() {
  if (state.sample) {
    render(sampleData());
    return;
  }
  // A click that lands while a resolver call is in flight (v2.51.0): remember it and
  // rerun when the answer lands. Dropping it left the new button lit over the old numbers.
  if (state.busy) {
    state.again = true;
    return;
  }
  state.busy = true;
  do {
    state.again = false;
    const token = ++state.seq;
    if (!state.dev && !state.issueKey) {
      $('focus').innerHTML = '';
      $('graph').innerHTML = `<div class="empty">${t('emptyKey')}${sampleBtn()}</div>`;
      $('plans').innerHTML = '';
      $('foot').textContent = '';
      break;
    }
    $('graph').innerHTML = `<div class="empty">${t('tracing')}</div>`;
    try {
      const data = state.dev
        ? devSample(state.change.kind)
        : await invoke('getRipple', { change: state.change, issueKey: state.issueKey });
      if (token !== state.seq || state.sample || state.again) continue; // superseded by a newer click
      state.data = data;
      render(data);
    } catch (e) {
      if (token !== state.seq || state.sample || state.again) continue;
      // Local check / demo: the harness injects sample data; in real Forge a
      // failure must surface as an error, not "this project has no tasks" (v2.11.0 fix, 2026-12-13).
      const injected = devSample(state.change.kind);
      let shown = false;
      if (wantsSample() || injected) {
        try {
          render(wantsSample() ? sampleData() : injected);
          shown = true;
        } catch (e2) {
          shown = false;
        }
      }
      if (!shown) {
        $('focus').innerHTML = '';
        $('graph').innerHTML = `<div class="empty">${t('failed')}${esc(e && e.message ? e.message : e)}${sampleBtn()}</div>`;
        $('plans').innerHTML = '';
        $('foot').textContent = '';
      }
    }
  } while (state.again);
  state.busy = false;
}

// self-check / demo fallback: devsite's sample.js injects the sample, no network
function devSample(kind) {
  const all = window.__RIPPLE_SAMPLE__ || {};
  return all[kind] || all.delay;
}

function render(d) {
  if (!d || d.empty) {
    const why = d && d.reason ? d.reason : 'no-data';
    const msg = why.startsWith('focus-not')
      ? t('notInGraph')
      : why === 'jira-error' ? `${t('jiraError')}${esc(d.message || '')}`
      : t('noIssues');
    $('focus').innerHTML = '';
    $('graph').innerHTML = `<div class="empty">${msg}${sampleBtn()}</div>`;
    $('plans').innerHTML = '';
    $('foot').textContent = '';
    return;
  }

  const f = d.focus;
  const banner = d.sample
    ? `<div class="banner">${esc(t('sampleNote'))}${
        state.issueKey ? ` <a href="#" data-back="1">${esc(t('backToMine'))}</a>` : ''
      }</div>`
    : '';
  $('focus').innerHTML = `${banner}
    <div class="k">${esc(f.key)} · ${esc(statusLabel(f.status, f.statusCat))}</div>
    <div class="s">${esc(f.summary)}</div>
    <div class="m">${t('owner')}: ${esc(f.assignee || t('unassigned'))} &nbsp; ${t('due')}: ${esc(f.dueDate || t('noDue'))} &nbsp; ${t('downstream')}: ${d.affected.length}</div>`;

  // a real site with no dependency links yet: say so instead of drawing one lonely box
  if (!d.affected.length) {
    $('graph').innerHTML = `<div class="empty">${t('noLinks')}${sampleBtn()}</div>`;
    $('plans').innerHTML = '';
    $('foot').innerHTML = t('soloPlan');
    return;
  }

  $('graph').innerHTML = renderGraph(d);

  const worst = (p) => p;
  const cards = d.plans.map((p, i) => {
    const cls = 'plan plan-' + p.id.toLowerCase() + (i === 1 ? ' pick' : '');
    return `<div class="${cls}">
      <div class="top">
        <div class="ttl"><h3>${t('plan')} ${p.id}</h3><div class="name">${esc(p.name)}</div></div>
        <div class="big">${p.delayDays}<small>${t('daysSlip')}</small></div>
      </div>
      <div class="tag">${esc(p.tag)}</div>
      <div class="row">${t('brokenCommitments')} ${p.breaches} · ${t('extraEffort')} ${p.extraPersonDays} ${t('personDays')}</div>
      <div class="risk">${esc(p.risk)}</div>
    </div>`;
  });
  $('plans').innerHTML = cards.join('');

  const chainLine = d.chains.length
    ? `${t('longestChain')}: ${d.chains[0].path.join(' → ')} (${t('total')} +${d.chains[0].totalShift}${t('dayShort')})`
    : t('noChain');
  const prov = d.stats
    ? `${esc(t('readOf')(d.stats.issues, d.stats.requests, d.stats.capped))}`
    : d.sample ? esc(t('sampleFoot')(d.nodes.length, d.edges.length)) : '';
  const sampleLink = d.sample ? '' : ` <a href="#" class="quiet" data-sample="1">${esc(t('sampleLink'))}</a>`;
  $('foot').innerHTML = `${esc(chainLine)}<br>${d.assumptions.map(esc).join('　·　')}${
    prov ? `<br><span class="prov">${prov}${sampleLink}</span>` : sampleLink
  }`;
}

function renderGraph(d) {
  const host = $('graph');
  const availW = Math.max(320, Math.round(host.clientWidth || 380));
  const wide = availW >= 1200; // full-page: ripple spreads horizontally outward

  const layers = new Map();
  for (const n of d.nodes) {
    const k = n.depth == null ? 9 : n.depth;
    if (!layers.has(k)) layers.set(k, []);
    layers.get(k).push(n);
  }
  const keys = [...layers.keys()].sort((a, b) => a - b);
  // Narrow (issue panel): columns are bounded by width, and a "+N" marker needs a column too.
  // 92 = 88px minimum box + 4px gap; beyond 4 columns we drop boxes instead of shrinking them.
  const PAD = 12;
  const narrowCols = Math.max(1, Math.min(4, Math.floor((availW - PAD * 2) / 92)));
  const rows = keys.map((k) => {
    const all = layers.get(k).sort(
      (a, b) => (b.breached ? 1 : 0) - (a.breached ? 1 : 0) || b.shiftDays - a.shiftDays
    );
    let cap;
    if (k === 0) cap = 1;
    else if (wide) cap = 6;
    else cap = all.length > narrowCols ? Math.max(1, narrowCols - 1) : narrowCols;
    return { k, shown: all.slice(0, cap), more: Math.max(0, all.length - cap) };
  });

  // worst chain: highlight it end to end
  const hottest = (d.chains && d.chains[0] && d.chains[0].path) || [];
  const hotEdge = new Set();
  const hotNode = new Set(hottest);
  for (let i = 0; i < hottest.length - 1; i++) hotEdge.add(`${hottest[i]}>${hottest[i + 1]}`);

  // Narrow (issue panel, 320–560px): a fixed 184px box made same-layer nodes collide
  // (3 across at 388px overlapped by 63px). Size the box to the widest row instead.
  const maxRow = Math.max(1, ...rows.map((r) => r.shown.length + (r.more ? 1 : 0)));
  // wide: box + font scale with the page width (a 1230px panel and a 2500px screen look nothing alike)
  const wideColW = (availW - PAD * 2) / Math.max(1, keys.length);
  const NW = wide
    ? Math.max(150, Math.min(460, Math.floor(wideColW) - 60))
    : Math.max(88, Math.min(184, Math.floor((availW - PAD * 2) / maxRow) - 8));
  const NFS = wide ? Math.max(13, Math.min(28, Math.round(NW / 13.4))) : 10;
  // wide: the graph is the hero — ~half the viewport tall, tall boxes, open gaps
  const maxColRows = Math.max(1, ...rows.map((r) => r.shown.length + (r.more ? 1 : 0)));
  const heroH = wide ? Math.max(320, Math.round(innerHeight * (innerHeight < 960 ? 0.43 : innerHeight < 1300 ? 0.385 : 0.44))) : 0;
  const slot = wide ? Math.max(NFS * 4.6, (heroH - PAD * 2) / maxColRows) : 0;
  const NH = wide ? Math.round(slot * 0.72) : 56;
  const GAP = wide ? Math.round(slot - NH) : 92;
  const T1 = wide ? Math.round(NFS * 1.5) : 13;
  const T2 = wide ? Math.round(NH - NFS * 0.55) : 25;
  const pos = new Map();
  const out = [];

  let W, H;
  if (wide) {
    // column = layer depth; each column stacks vertically
    const colW = Math.max(NW + 26, (availW - PAD * 2) / Math.max(1, keys.length));
    const maxRows = Math.max(1, ...rows.map((r) => r.shown.length + (r.more ? 1 : 0)));
    W = availW;
    H = PAD * 2 + maxRows * (NH + GAP);
    rows.forEach((r, ci) => {
      const cx = PAD + colW * (ci + 0.5);
      const n = r.shown.length + (r.more ? 1 : 0);
      const total = n * NH + (n - 1) * GAP;
      let y = PAD + Math.max(0, (H - PAD * 2 - total) / 2);
      r.shown.forEach((nd) => {
        pos.set(nd.key, { x: cx - NW / 2, y });
        y += NH + GAP;
      });
      if (r.more) out.push(`<text x="${cx}" y="${y + T1}" text-anchor="middle" class="meta">+${r.more}</text>`);
    });
  } else {
    const step = (availW - PAD * 2) / 1;
    W = availW;
    H = PAD * 2 + rows.length * GAP;
    rows.forEach((r, ri) => {
      const y = PAD + ri * GAP + 6;
      const n = r.shown.length + (r.more ? 1 : 0);
      const each = (availW - PAD * 2) / Math.max(1, n);
      r.shown.forEach((nd, i) => {
        const cx = PAD + each * (i + 0.5);
        pos.set(nd.key, { x: cx - NW / 2, y });
      });
      if (r.more) {
        const cx = PAD + each * (r.shown.length + 0.5);
        out.push(`<text x="${cx}" y="${y + 18}" text-anchor="middle" class="meta">+${r.more}</text>`);
      }
      void step;
    });
  }

  const edges = [], chainEdges = [];
  for (const e of d.edges) {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) continue;
    let path;
    if (wide) {
      const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x - 5, y2 = b.y + NH / 2;
      const mx = (x1 + x2) / 2;
      path = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
    } else {
      const x1 = a.x + NW / 2, y1 = a.y + NH, x2 = b.x + NW / 2, y2 = b.y - 5;
      const my = (y1 + y2) / 2;
      path = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
    }
    const hot = (d.nodes.find((n) => n.key === e.to) || {}).breached;
    const chain = hotEdge.has(`${e.from}>${e.to}`);
    (chain ? chainEdges : edges).push(`<path class="edge${hot ? ' hot' : ''}${chain ? ' chain' : ''}" d="${path}"${chain ? ' marker-end="url(#ahc)"' : ''}/>`);
  }

  let delay = 0;
  const nodes = [];
  rows.forEach((r) => {
    r.shown.forEach((nd) => {
      const p = pos.get(nd.key);
      if (!p) return;
      const cls = nd.depth === 0 ? 'focus' : nd.breached ? 'risk' : 'ok';
      const cap = wide
        ? Math.max(6, Math.floor((NW - 16) / (NFS * 0.52)) - String(nd.key).length - 3)
        : Math.max(3, Math.min(13, Math.floor((NW - 14) / 5.6) - String(nd.key).length - 4));
      const label = (nd.summary || '').length > cap ? (nd.summary || '').slice(0, cap) + '…' : (nd.summary || nd.key);
      const style = `style="animation-delay:${(delay += 90)}ms"`;
      const dl = layerLabel(nd.depth, nd.shiftDays, nd.breached);
      nodes.push(`<g class="node ${cls}${hotNode.has(nd.key) ? ' chainpath' : ''} arrive" ${style}>
        <rect x="${p.x}" y="${p.y}" width="${NW}" height="${NH}" rx="6"/>
        <text x="${p.x + 8}" y="${p.y + T1}">${esc(nd.key)} · ${esc(label)}</text>
        <text class="meta" x="${p.x + 8}" y="${p.y + T2}">${esc(dl)}</text>
      </g>`);
    });
  });

  const allEdges = edges.concat(chainEdges);
  const defs = `<defs><marker id="ahc" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#c08a45"/></marker></defs>`;
  return `<svg class="${wide ? '' : 'compact'}${chainEdges.length ? ' has-chain' : ''}" style="--nfs:${NFS}px" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin meet">${defs}${allEdges.join('')}${nodes.join('')}${out.join('')}</svg>`;
}

boot();