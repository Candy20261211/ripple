import { computeRipple } from '../src/engine.js';
import { sampleNodes, SAMPLE_FOCUS } from '../src/sample.js';

let pass = 0;
const ok = (cond, msg) => {
  if (!cond) { console.error('FAIL', msg); process.exit(1); }
  pass++; console.log('ok -', msg);
};

const nodes = sampleNodes();

// 1. shape guard: every link points at an issue that exists in the graph
const keys = new Set(nodes.map((n) => n.key));
const dangling = nodes.flatMap((n) => n.links.filter((l) => !keys.has(l.key)).map((l) => `${n.key}>${l.key}`));
ok(dangling.length === 0, `no dangling links (${dangling.join(',') || 'none'})`);

// 2. dates are relative to today, so the demo never goes stale
const today = new Date(); today.setUTCHours(0, 0, 0, 0);
ok(nodes.every((n) => new Date(n.dueDate) > today), 'all sample due dates are in the future');

// 3. the default change must produce a story worth looking at
const d = computeRipple(nodes, SAMPLE_FOCUS, { kind: 'delay', days: 3, lang: 'en' });
ok(!d.empty, 'sample graph produces a non-empty ripple');
ok(d.edges.length >= 10, `sample graph has >=10 blocks edges (got ${d.edges.length})`);
ok(Math.max(...d.nodes.map((n) => n.depth || 0)) === 5, 'sample graph reaches 5 layers deep');
ok(d.plans[0].breaches >= 3, `plan A breaks >=3 commitments (got ${d.plans[0].breaches})`);
ok(d.plans[0].breaches > d.plans[1].breaches, 'adding people lowers the breach count');
ok(d.plans[2].cut && d.plans[2].cut.length > 0, 'cut-scope plan names what leaves the release');
ok(d.chains[0].path.length >= 5, `worst chain is >=5 issues (got ${d.chains[0].path.length})`);

// 4. all three change kinds stay sensible (no empty plans, no NaN)
for (const kind of ['delay', 'removeOwner', 'addScope']) {
  const r = computeRipple(sampleNodes(), SAMPLE_FOCUS, { kind, days: 3, lang: 'en' });
  ok(r.plans.length === 3 && r.plans.every((p) => Number.isFinite(p.delayDays)), `${kind}: three plans, finite days`);
}

console.log(`\n${pass} assertions passed`);
