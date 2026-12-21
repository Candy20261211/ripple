/**
 * RIPPLE engine — pure functions, no Forge / no IO.
 * Everything here is arithmetic that can be traced back to the dependency chain.
 */

export const LAG_DAYS = 1;          // each dependency layer crossed adds 1 day of integration/rework
export const NO_DATE_SLACK = 14;    // tasks with no due date get 14 days of slack (assumption, surfaced in output)

const norm = (s) => (s || '').toString().trim();

/** Plan copy: English by default (for judges); Chinese kept behind ?lang=zh */
const STR = {
  en: {
    aName: 'Keep the plan', aTag: 'Ship on the current schedule',
    aRiskBreach: (b, w) => `${b} commitment${b === 1 ? '' : 's'} break${b === 1 ? 's' : ''}, worst slip ${w} day${w === 1 ? '' : 's'}`,
    aRiskSafe: (kind) => (kind === 'removeOwner'
      ? 'No commitment breaks, but the unowned work keeps sitting with the short-staffed owner'
      : 'No commitment breaks: the existing slack absorbs the slip'),
    bName: 'Add people', bTag: 'Halve the slip by running in parallel',
    bRisk: () => 'New hires produce ~50% for the first 3 days; thin handover notes cost another 1-2 days',
    cName: 'Cut scope', cNone: 'nothing downstream to cut',
    cTag: (keys, n) => `Out of this release: ${keys}`,
    cRisk: (k, s, n) => (n === 0
      ? `${k} “${s}” leaves this release — the acceptance scope needs re-sign-off`
      : `${k} “${s}” and ${n} downstream task${n === 1 ? '' : 's'} leave this release — the acceptance scope needs re-sign-off`),
    cRiskNone: () => 'No branch can be cut — only A or B is left',
    asm: [
      `+${LAG_DAYS} day of rework per dependency layer crossed`,
      'Tasks with no due date are treated as 14 days of slack',
      'Effort priced at 3 person-days per affected task; Add people costs half of that',
    ],
  },
  zh: {
    aName: '原计划', aTag: '照现在的排期走',
    aRiskBreach: (b, w) => `${b} 个承诺会被顶破，最多顶破 ${w} 天`,
    aRiskSafe: (kind) => (kind === 'removeOwner'
      ? '不顶破承诺，但没人接的活会继续挂在缺人的人身上'
      : '不顶破承诺：现有松量吃得下这次延期'),
    bName: '补人并行', bTag: '把延迟压回去一半',
    bRisk: () => '新人前 3 天净产出打对折，交接文档不齐会再丢 1-2 天',
    cName: '砍范围', cNone: '没有可砍的下游',
    cTag: (keys) => `本版不做 ${keys}`,
    cRisk: (k, s, n) => `${k}「${s}」及其下游 ${n} 个任务移出本版，验收范围要客户重新签字`,
    cRiskNone: () => '没有可砍的支线，只能往 A/B 走',
    asm: [
      `每跨一层依赖 +${LAG_DAYS} 天联调/返工`,
      '没有截止日的任务按 14 天松量算',
      '每个受影响任务按 3 人天算；补人方案按其中一半计',
    ],
  },
};

const str = (change) => STR[(change && change.lang) === 'zh' ? 'zh' : 'en'];

/** Normalize a raw Jira issue into a graph node */
export function toNode(issue) {
  const f = issue.fields || {};
  const links = [];
  for (const l of f.issuelinks || []) {
    const type = norm(l.type && l.type.name).toLowerCase();
    if (l.outwardIssue) links.push({ key: l.outwardIssue.key, type, dir: 'out' });
    if (l.inwardIssue) links.push({ key: l.inwardIssue.key, type, dir: 'in' });
  }
  const estSec = f.timeoriginalestimate || f.timeestimate || 0;
  return {
    key: issue.key,
    summary: norm(f.summary),
    status: norm(f.status && f.status.name),
    statusCat: norm(f.status && f.status.statusCategory && f.status.statusCategory.key),
    assignee: f.assignee ? norm(f.assignee.displayName) : null,
    assigneeId: f.assignee ? f.assignee.accountId : null,
    dueDate: f.duedate || null,
    priority: norm(f.priority && f.priority.name) || 'Medium',
    estimateDays: estSec ? Math.max(1, Math.round(estSec / 28800)) : null,
    links,
  };
}

/** blocker -> blocked edges */
export function buildEdges(nodes) {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const edges = [];
  const seen = new Set();
  for (const n of nodes) {
    for (const l of n.links) {
      if (!byKey.has(l.key)) continue;
      // Jira reports type.name "Blocks" on both sides; direction comes from outward/inward
      const t = l.type;
      if (t !== 'blocks' && t !== 'is blocked by') continue;
      const [from, to] = l.dir === 'out' ? [n.key, l.key] : [l.key, n.key];
      if (!from || !to) continue;
      const id = `${from}>${to}`;
      if (seen.has(id)) continue;
      seen.add(id);
      edges.push({ from, to });
    }
  }
  return edges;
}

/** BFS from focus along the blocked direction, up to maxDepth */
export function rippleLayers(nodes, edges, focusKey, maxDepth = 5) {
  const out = new Map(); // from -> [to]
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push(e.to);
  }
  const depth = new Map([[focusKey, 0]]);
  const parents = new Map([[focusKey, []]]);
  let frontier = [focusKey];
  for (let d = 1; d <= maxDepth; d++) {
    const next = [];
    for (const k of frontier) {
      for (const t of out.get(k) || []) {
        if (depth.has(t)) {
          parents.get(t).push(k);
          continue;
        }
        depth.set(t, d);
        parents.set(t, [k]);
        next.push(t);
      }
    }
    if (!next.length) break;
    frontier = next;
  }
  // cycles: a node already in depth can still be pointed to by others — backfill parents
  for (const e of edges) {
    if (depth.has(e.to) && parents.has(e.to) && !parents.get(e.to).includes(e.from)) {
      parents.get(e.to).push(e.from);
    }
  }
  return { depth, parents };
}

const dayOf = (d) => 86400000;

/** Slack in days from today to dueDate (date-only arithmetic, so the answer does not
 *  depend on the hour of the day or the viewer's timezone) */
export function slackDays(dueDate, today = new Date()) {
  if (!dueDate) return NO_DATE_SLACK;
  const due = Date.UTC(+dueDate.slice(0, 4), +dueDate.slice(5, 7) - 1, +dueDate.slice(8, 10));
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.max(0, Math.round((due - t) / dayOf(new Date())));
}

/**
 * Propagation: given a change, compute each downstream task's cumulative delay.
 * change = { kind: 'delay'|'removeOwner'|'addScope', days?: number, key: focusKey }
 */
export function propagate(nodes, edges, focusKey, change) {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const { depth, parents } = rippleLayers(nodes, edges, focusKey, 5);
  const initial = change.kind === 'delay' ? (change.days || 3)
    : change.kind === 'removeOwner' ? 4
    : change.kind === 'addScope' ? 5 : 3;

  const shift = new Map([[focusKey, initial]]);
  const order = [...depth.keys()].filter((k) => k !== focusKey).sort((a, b) => depth.get(a) - depth.get(b));
  for (const k of order) {
    let best = 0;
    for (const p of parents.get(k) || []) {
      if (!shift.has(p)) continue;
      const own = byKey.get(p) && byKey.get(p).assignee ? 0 : 1; // unassigned task: the handoff itself eats another day
      best = Math.max(best, shift.get(p) + LAG_DAYS + own);
    }
    if (best) shift.set(k, best);
  }

  const affected = [...shift.entries()]
    .filter(([k]) => k !== focusKey)
    .map(([k, s]) => {
      const n = byKey.get(k) || { key: k, summary: '', status: '', dueDate: null };
      const slack = slackDays(n.dueDate);
      return {
        key: k,
        summary: n.summary,
        status: n.status,
        assignee: n.assignee,
        dueDate: n.dueDate,
        depth: depth.get(k),
        shiftDays: s,
        slackDays: slack,
        breachDays: Math.max(0, s - slack),
        breached: s > slack,
      };
    })
    .sort((a, b) => a.depth - b.depth || b.shiftDays - a.shiftDays);

  const paths = longestChains(nodes, edges, focusKey, shift, depth)
    .filter((p) => p.path.length >= 3)
    .slice(0, 4);

  return { initial, affected, paths, depth, shift };
}

/** Longest 2-3 layer chains, backing the "integration slip -> test slip -> release slip" narrative */
function longestChains(nodes, edges, focusKey, shift, depth) {
  const out = new Map();
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push(e.to);
  }
  const res = [];
  const walk = (path) => {
    const last = path[path.length - 1];
    const kids = (out.get(last) || []).filter((k) => depth.has(k) && !path.includes(k));
    if (!kids.length) {
      if (path.length > 1) res.push({ path, totalShift: shift.get(last) || 0 });
      return;
    }
    for (const k of kids) walk([...path, k]);
  };
  walk([focusKey]);
  return res.sort((a, b) => b.totalShift - a.totalShift || b.path.length - a.path.length);
}

/** Three plans */
export function plans(nodes, edges, focusKey, change) {
  const S = str(change);
  const base = propagate(nodes, edges, focusKey, change);
  const sumEst = base.affected.reduce((s, a) => s + 3, 0); // each affected task estimated at 3 person-days (assumption)
  const worst = base.affected.reduce((m, a) => Math.max(m, a.shiftDays), base.initial);
  const breaches = base.affected.filter((a) => a.breached).length;

  const A = {
    id: 'A', name: S.aName, tag: S.aTag,
    delayDays: worst, breaches, extraPersonDays: 0,
    risk: breaches ? S.aRiskBreach(breaches, Math.max(...base.affected.map((a) => a.breachDays), 0)) : S.aRiskSafe(change.kind),
  };

  const bDelay = Math.max(1, Math.round(worst * 0.55));
  const B = {
    id: 'B', name: S.bName, tag: S.bTag,
    delayDays: bDelay, breaches: base.affected.filter((a) => a.shiftDays * 0.55 > a.slackDays).length,
    extraPersonDays: Math.max(2, Math.round(sumEst * 0.5)),
    risk: S.bRisk(),
  };

  // C: pick the branch whose removal cuts the most delay (with its downstream)
  const cand = base.affected.filter((a) => a.depth >= 2);
  const desc = descendants(nodes, edges, cand.map((c) => c.key));
  const scoreOf = (a) => {
    const doomed = new Set([a.key, ...(desc.get(a.key) || [])]);
    const kept = base.affected.filter((x) => !doomed.has(x.key));
    const worst = kept.reduce((m, x) => Math.max(m, x.shiftDays), base.initial);
    return { doomed, worst, breach: kept.filter((x) => x.breached).length };
  };
  const ranked = cand
    .map((a) => ({ a, ...scoreOf(a) }))
    .sort((x, y) => x.worst - y.worst || y.a.depth - x.a.depth || x.doomed.size - y.doomed.size);
  const pick = ranked[0] || null;
  const cut = pick ? pick.a : null;
  const doomed = pick ? pick.doomed : new Set();
  const cWorst = pick ? pick.worst : base.affected.reduce((m, a) => Math.max(m, a.shiftDays), base.initial);
  const C = {
    id: 'C', name: S.cName, tag: cut ? S.cTag([...doomed].join(' / '), doomed.size) : S.cNone,
    delayDays: cWorst, breaches: pick ? pick.breach : 0,
    extraPersonDays: 0,
    cut: [...doomed],
    risk: cut ? S.cRisk(cut.key, cut.summary, doomed.size - 1) : S.cRiskNone(),
  };

  return { base, list: [A, B, C] };
}

const depthRank = (a) => ({ Low: 0, Lowest: 0, Medium: 1, High: 2, Highest: 3 }[a.priority] ?? 1);

/** All downstream of each key (excluding itself) */
export function descendants(nodes, edges, keys) {
  const out = new Map();
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push(e.to);
  }
  const res = new Map();
  for (const k of keys) {
    const seen = new Set();
    const stack = [...(out.get(k) || [])];
    while (stack.length) {
      const t = stack.pop();
      if (seen.has(t)) continue;
      seen.add(t);
      stack.push(...(out.get(t) || []));
    }
    res.set(k, [...seen]);
  }
  return res;
}

/** Top-level entry: hand the frontend a complete package */
export function computeRipple(nodes, focusKey, change) {
  if (!nodes.length) return { empty: true, focusKey };
  const focus = nodes.find((n) => n.key === focusKey);
  if (!focus) return { empty: true, focusKey, reason: 'focus-not-in-graph' };
  const S = str(change);
  // Work already in a "done" status category cannot slip and cannot carry a delay onward,
  // so it is not a commitment to price (its due date is history, not a promise).
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const closed = (k) => k !== focusKey && !!byKey.get(k) && byKey.get(k).statusCat === 'done';
  const edges = buildEdges(nodes).filter((e) => !closed(e.from) && !closed(e.to));
  const { base, list } = plans(nodes, edges, focusKey, change);
  return {
    empty: false,
    focus: { key: focus.key, summary: focus.summary, status: focus.status, statusCat: focus.statusCat, assignee: focus.assignee, dueDate: focus.dueDate },
    edges,
    nodes: nodes
      .filter((n) => n.key === focusKey || base.depth.has(n.key))
      .map((n) => ({
      key: n.key, summary: n.summary, status: n.status, statusCat: n.statusCat, assignee: n.assignee,
      depth: base.depth.get(n.key) ?? null, shiftDays: base.shift.get(n.key) ?? 0,
      breached: (base.affected.find((a) => a.key === n.key) || {}).breached || false,
    })),
    chains: base.paths,
    affected: base.affected,
    plans: list,
    assumptions: S.asm,
    change,
  };
}
