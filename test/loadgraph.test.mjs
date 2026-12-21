import { loadGraph } from '../src/fetch.js';
import { toNode, computeRipple } from '../src/engine.js';

/**
 * Fake Jira that exercises what the old single `project = "X"` JQL got wrong:
 *  - depth: a 300-issue chain must stop at 5 hops, not be dragged in whole
 *  - width: a fan-out bigger than the budget must stop at the cap and say so
 *  - cross-project: a chain that leaves the project must survive past the first hop
 *  - refused key / missing focus: must not throw and must not retry into a storm
 *  - pagination: pages are walked with nextPageToken
 */
let calls = 0;
const link = (key, dir) => ({ key, type: 'blocks', dir });
const issue = (key, links = [], due = '2026-12-20') => ({
  key,
  fields: {
    summary: key + ' summary',
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    assignee: { displayName: 'Dev ' + key, accountId: 'acc-' + key },
    duedate: due,
    priority: { name: 'High' },
    timeoriginalestimate: 28800,
    issuelinks: links.map((l) =>
      l.dir === 'out'
        ? { type: { name: 'Blocks' }, outwardIssue: { key: l.key } }
        : { type: { name: 'Blocks' }, inwardIssue: { key: l.key } }
    ),
  },
});

const db = new Map();
// chain: PAY-1 -> ... -> PAY-300
for (let i = 1; i <= 300; i++) {
  db.set('PAY-' + i, issue('PAY-' + i, i < 300 ? [link('PAY-' + (i + 1), 'out')] : []));
}
// a refused key hanging off PAY-3
db.set('PAY-3', issue('PAY-3', [link('PAY-4', 'out'), link('SEC-1', 'in')]));
// cross-project chain: X-1 -> X-2 -> OPS-7 -> WEB-3
db.set('X-1', issue('X-1', [link('X-2', 'out')]));
db.set('X-2', issue('X-2', [link('OPS-7', 'out')]));
db.set('OPS-7', issue('OPS-7', [link('WEB-3', 'out')]));
db.set('WEB-3', issue('WEB-3', []));
// wide fan-out: ROOT-1 -> 60 F-* -> 5 G-* each
const fans = [];
for (let i = 1; i <= 60; i++) {
  const kids = [];
  for (let j = 1; j <= 5; j++) {
    const gk = `G${i}-${j}`;
    db.set(gk, issue(gk, []));
    kids.push(link(gk, 'out'));
  }
  db.set('F-' + i, issue('F-' + i, kids));
  fans.push(link('F-' + i, 'out'));
}
db.set('ROOT-1', issue('ROOT-1', fans));

const search = async (jql, { maxResults, nextPageToken }) => {
  calls++;
  const keys = [...jql.matchAll(/([A-Z][A-Z0-9_]*-\d+)/g)].map((m) => m[1]);
  const found = keys.map((k) => db.get(k)).filter(Boolean);
  const start = nextPageToken ? Number(nextPageToken) : 0;
  const page = found.slice(start, start + maxResults);
  const next = start + maxResults < found.length ? String(start + maxResults) : undefined;
  return { issues: page, nextPageToken: next };
};

const assert = (cond, msg) => {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exitCode = 1;
  } else console.log('ok -', msg);
};

const main = async () => {
  // 1. depth stops at 5
  const a = await loadGraph({ search }, 'PAY-1');
  assert(a.focusFound, 'focus found');
  assert(a.stats.issues === 6, `stops at 5 layers: 1 focus + 5 downstream (got ${a.stats.issues})`);
  assert(a.stats.layers === 5, `layers=5 (got ${a.stats.layers})`);
  assert(!a.issues.some((i) => i.key === 'PAY-300'), 'does not drag in the whole 300-issue chain');

  // 2. refused key does not break the graph
  const b = await loadGraph({ search }, 'PAY-1');
  const out = computeRipple(b.issues.map(toNode), 'PAY-1', { kind: 'delay', days: 3 });
  assert(!out.empty && out.plans.length === 3, 'a refused key in the graph still yields three plans');
  assert(out.affected.some((x) => x.key === 'PAY-2'), 'a refused neighbor does not affect other nodes');

  // 3. cross-project survives past the first hop
  const c = await loadGraph({ search }, 'X-1');
  const ck = c.issues.map((i) => i.key);
  assert(ck.includes('OPS-7'), 'cross-project second hop reached');
  assert(ck.includes('WEB-3'), 'cross-project third hop reached');
  const co = computeRipple(c.issues.map(toNode), 'X-1', { kind: 'delay', days: 3 });
  assert(co.affected.some((x) => x.key === 'WEB-3'), 'cross-project node participates in delay propagation');

  // 4. width budget
  const d = await loadGraph({ search }, 'ROOT-1');
  assert(d.stats.issues === 240, `width stops at the 240 cap (got ${d.stats.issues})`);
  assert(d.stats.capped === true, 'clearly marked capped when truncated');

  // 5. pagination walked
  const before = calls;
  await loadGraph({ search }, 'PAY-295', { maxIssues: 400 });
  assert(calls - before >= 2, 'pages past nextPageToken when one page is not enough');

  // 6. missing focus
  const e = await loadGraph({ search }, 'NOPE-1');
  assert(e.focusFound === false, 'says false when the focus does not exist, no made-up graph');
  assert(e.stats.requests === 1, 'asks only once when the focus is refused');

  // 7. no links
  db.set('SOLO-1', issue('SOLO-1', []));
  const f = await loadGraph({ search }, 'SOLO-1');
  assert(f.issues.length === 1 && f.stats.layers === 0, 'only itself when there are no links');

  console.log(`\nrequests=${calls}`);
};

main();
