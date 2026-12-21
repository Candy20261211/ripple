import { computeRipple } from '../src/engine.js';

// Real shape: payment rework delay -> integration -> test -> release -> marketing launch
const mk = (key, summary, due, assignee, links = []) => ({
  key, summary, status: 'In Progress', statusCat: 'indeterminate',
  assignee, assigneeId: 'x', dueDate: due, priority: 'Medium',
  estimateDays: 3,
  links,
});

const nodes = [
  mk('PAY-12', 'Payment Gateway Rework', '2026-12-16', 'Zhang', [
    { key: 'PAY-18', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-18', 'Order Service Integration', '2026-12-18', 'Li', [
    { key: 'PAY-12', type: 'is blocked by', dir: 'in', blocked: true },
    { key: 'PAY-25', type: 'blocks', dir: 'out', blocked: true },
    { key: 'PAY-26', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-25', 'Regression Test', '2026-12-16', 'Wang', [
    { key: 'PAY-31', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-26', 'Load Testing', '2026-12-21', null, []),
  mk('PAY-31', 'v2 Release', '2026-12-22', 'May', [
    { key: 'PAY-40', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-40', 'Marketing Launch', '2026-12-23', 'May', []),
  mk('OPS-3', 'Unrelated Ops Check', '2027-01-10', 'Zhang', []),
];

const r = computeRipple(nodes, 'PAY-12', { kind: 'delay', days: 3 });
console.log('empty?', r.empty);
console.log('focus:', r.focus);
console.log('affected:');
for (const a of r.affected) console.log(`  ${a.key} d=${a.depth} shift=+${a.shiftDays}d slack=${a.slackDays} breach=${a.breachDays} ${a.breached ? 'BREACH' : ''} ${a.summary}`);
console.log('chains:', r.chains.map((c) => c.path.join(' -> ') + ' +' + c.totalShift));
console.log('plans:');
for (const p of r.plans) console.log(`  ${p.id} ${p.name} delay=${p.delayDays}d breach=${p.breaches} people=${p.extraPersonDays} | ${p.risk}`);

// assertions
const keys = r.affected.map((a) => a.key);
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok -', m); };
assert(keys.includes('PAY-31'), 'reached layer 3 (v2 release)');
assert(!keys.includes('OPS-3'), 'unrelated task stays out of the graph');
assert(r.affected.some((a) => a.breached), 'task without enough slack is flagged breached');
assert(new Set(keys).size === keys.length, 'no duplicate nodes');
assert(r.plans.length === 3, 'three plans');
assert(r.plans.every((p) => typeof p.delayDays === 'number'), 'every plan has a concrete delay in days');
assert(r.plans[1].delayDays < r.plans[0].delayDays, 'plan B (add people) really slips less than A');
assert(Array.isArray(r.plans[2].cut) && r.plans[2].cut.length > 0, 'plan C has an explicit cut list');

// --- closed ("Done") work is not a commitment: it cannot slip, and it cannot carry a delay ---
{
  const iso = (off) => {
    const d = new Date();
    d.setUTCHours(12, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + off);
    return d.toISOString().slice(0, 10);
  };
  const node = (key, dueOff, cat, status, links) => ({
    key, summary: key, status, statusCat: cat, assignee: 'X', assigneeId: 'x',
    dueDate: iso(dueOff), priority: 'Medium', estimateDays: 3, links,
  });
  const g = [
    node('A', 10, 'indeterminate', 'In Progress', [
      { key: 'B', type: 'blocks', dir: 'out' }, { key: 'C', type: 'blocks', dir: 'out' },
    ]),
    node('B', -5, 'done', 'Done', [{ key: 'C', type: 'blocks', dir: 'out' }]),
    node('C', 1, 'new', 'To Do', []),
  ];
  const rd = computeRipple(g, 'A', { kind: 'delay', days: 3 });
  const kd = rd.affected.map((a) => a.key);
  assert(!kd.includes('B'), 'a Done issue is not priced as a broken commitment');
  assert(kd.includes('C') && kd.length === 1, 'only the open downstream task is affected');
  assert(rd.plans[0].breaches === 1, 'breach count ignores the Done issue');
  assert(!rd.nodes.some((n) => n.key === 'B'), 'Done issue is not drawn as an affected node');
  assert(!rd.edges.some((e) => e.from === 'B' || e.to === 'B'), 'no edges through the Done issue');
  // a Done chain end stops the ripple: A -> B(done) only
  const g2 = [
    node('A', 10, 'indeterminate', 'In Progress', [{ key: 'B', type: 'blocks', dir: 'out' }]),
    node('B', -5, 'done', 'Done', [{ key: 'C', type: 'blocks', dir: 'out' }]),
    node('C', -1, 'new', 'To Do', []),
  ];
  const rd2 = computeRipple(g2, 'A', { kind: 'delay', days: 3 });
  assert(rd2.affected.length === 0 && rd2.plans[0].breaches === 0, 'delay does not walk through finished work');
}
