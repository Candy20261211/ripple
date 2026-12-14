import { invoke } from '@forge/bridge';
import { t, lang, layerLabel, statusLabel } from './i18n.js';

const state = {
  change: { kind: 'delay', days: 3, lang: lang() },
  issueKey: null,
  data: null,
  busy: false,
};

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
    if (pre) $('keyinput').value = pre;
    kb.hidden = !state.dev && !!state.issueKey;
    kb.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = ($('keyinput').value || '').trim().toUpperCase();
      if (!v) return;
      state.issueKey = v;
      state.projectKey = v.split('-')[0];
      run();
    });
  }

  await run();
  window.addEventListener('resize', () => {
    if (state.data) render(state.data);
  });
  const btns = document.querySelectorAll('#ctrls button');
  btns.forEach((b) =>
    b.addEventListener('click', () => {
      btns.forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      state.change = { kind: b.dataset.kind, days: 3, lang: lang() };
      run();
    })
  );
}

async function run() {
  if (state.busy) return;
  state.busy = true;
  if (!state.dev && !state.issueKey) {
    $('focus').innerHTML = '';
    $('graph').innerHTML = `<div class="empty">${t('emptyKey')}</div>`;
    $('plans').innerHTML = '';
    $('foot').textContent = '';
    state.busy = false;
    return;
  }
  $('graph').innerHTML = `<div class="empty">${t('tracing')}</div>`;
  try {
    const data = state.dev
      ? devSample(state.change.kind)
      : await invoke('getRipple', { change: state.change, issueKey: state.issueKey });
    state.data = data;
    render(data);
  } catch (e) {
    // opened outside Forge (local check / demo fallback): read the same engine output
    try {
      render(devSample(state.change.kind));
    } catch (e2) {
      $('graph').innerHTML = `<div class="empty">${t('failed')}${esc(e2 && e2.message ? e2.message : e2)}</div>`;
    }
  }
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
    const msg = why === 'focus-not-in-graph'
      ? t('notInGraph')
      : why === 'jira-error' ? `${t('jiraError')}${esc(d.message || '')}`
      : t('noIssues');
    $('focus').innerHTML = '';
    $('graph').innerHTML = `<div class="empty">${msg}</div>`;
    $('plans').innerHTML = '';
    $('foot').textContent = '';
    return;
  }

  const f = d.focus;
  $('focus').innerHTML = `
    <div class="k">${esc(f.key)} · ${esc(statusLabel(f.status, f.statusCat))}</div>
    <div class="s">${esc(f.summary)}</div>
    <div class="m">${t('owner')}: ${esc(f.assignee || t('unassigned'))} &nbsp; ${t('due')}: ${esc(f.dueDate || t('noDue'))} &nbsp; ${t('downstream')}: ${d.affected.length}</div>`;

  // a real site with no dependency links yet: say so instead of drawing one lonely box
  if (!d.affected.length) {
    $('graph').innerHTML = `<div class="empty">${t('noLinks')}</div>`;
    $('plans').innerHTML = '';
    $('foot').innerHTML = t('soloPlan');
    return;
  }

  $('graph').innerHTML = renderGraph(d);

  const worst = (p) => p;
  const cards = d.plans.map((p, i) => {
    const cls = 'plan' + (i === 1 ? ' pick' : '');
    return `<div class="${cls}">
      <h3>${t('plan')} ${p.id}</h3>
      <div class="name">${esc(p.name)}</div>
      <div class="tag">${esc(p.tag)}</div>
      <div class="big">${p.delayDays}<small>${t('daysSlip')}</small></div>
      <div class="row">${t('brokenCommitments')} ${p.breaches}</div>
      <div class="row">${t('extraEffort')} ${p.extraPersonDays} ${t('personDays')}</div>
      <div class="risk">${esc(p.risk)}</div>
    </div>`;
  });
  $('plans').innerHTML = cards.join('');

  const chainLine = d.chains.length
    ? `${t('longestChain')}: ${d.chains[0].path.join(' → ')} (${t('total')} +${d.chains[0].totalShift}${t('dayShort')})`
    : t('noChain');
  $('foot').innerHTML = `${esc(chainLine)}<br>${d.assumptions.map(esc).join('　·　')}`;
}

function renderGraph(d) {
  const host = $('graph');
  const availW = Math.max(320, Math.round(host.clientWidth || 380));
  const wide = availW >= 700; // full-page: ripple spreads horizontally outward

  const layers = new Map();
  for (const n of d.nodes) {
    const k = n.depth == null ? 9 : n.depth;
    if (!layers.has(k)) layers.set(k, []);
    layers.get(k).push(n);
  }
  const keys = [...layers.keys()].sort((a, b) => a - b);
  const perCol = wide ? 6 : 4;
  const rows = keys.map((k) => {
    const all = layers.get(k).sort(
      (a, b) => (b.breached ? 1 : 0) - (a.breached ? 1 : 0) || b.shiftDays - a.shiftDays
    );
    const cap = k === 0 ? 1 : perCol;
    return { k, shown: all.slice(0, cap), more: Math.max(0, all.length - cap) };
  });

  // worst chain: highlight it end to end
  const hottest = (d.chains && d.chains[0] && d.chains[0].path) || [];
  const hotEdge = new Set();
  const hotNode = new Set(hottest);
  for (let i = 0; i < hottest.length - 1; i++) hotEdge.add(`${hottest[i]}>${hottest[i + 1]}`);

  const PAD = 12, NH = 30, NW = wide ? 196 : 132, GAP = wide ? 16 : 62;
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
      if (r.more) out.push(`<text x="${cx}" y="${y + 12}" text-anchor="middle" class="meta">+${r.more}</text>`);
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

  const edges = [];
  for (const e of d.edges) {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) continue;
    let path;
    if (wide) {
      const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2;
      const mx = (x1 + x2) / 2;
      path = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
    } else {
      const x1 = a.x + NW / 2, y1 = a.y + NH, x2 = b.x + NW / 2, y2 = b.y;
      const my = (y1 + y2) / 2;
      path = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
    }
    const hot = (d.nodes.find((n) => n.key === e.to) || {}).breached;
    const chain = hotEdge.has(`${e.from}>${e.to}`);
    edges.push(`<path class="edge${hot ? ' hot' : ''}${chain ? ' chain' : ''}" d="${path}"/>`);
  }

  let delay = 0;
  const nodes = [];
  rows.forEach((r) => {
    r.shown.forEach((nd) => {
      const p = pos.get(nd.key);
      if (!p) return;
      const cls = nd.depth === 0 ? 'focus' : nd.breached ? 'risk' : 'ok';
      const cap = wide ? 22 : 15;
      const label = (nd.summary || '').length > cap ? nd.summary.slice(0, cap) + '…' : (nd.summary || nd.key);
      const style = `style="animation-delay:${(delay += 90)}ms"`;
      const dl = layerLabel(nd.depth, nd.shiftDays, nd.breached);
      nodes.push(`<g class="node ${cls}${hotNode.has(nd.key) ? ' chainpath' : ''} arrive" ${style}>
        <rect x="${p.x}" y="${p.y}" width="${NW}" height="${NH}" rx="6"/>
        <text x="${p.x + 8}" y="${p.y + 13}">${esc(nd.key)} · ${esc(label)}</text>
        <text class="meta" x="${p.x + 8}" y="${p.y + 25}">${esc(dl)}</text>
      </g>`);
    });
  });

  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin meet">${edges.join('')}${nodes.join('')}${out.join('')}</svg>`;
}

boot();
