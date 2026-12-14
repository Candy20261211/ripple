import { computeRipple } from '../src/engine.js';

// Real shape: payment refactor delay → integration → test → release → launch campaign
const mk = (key, summary, due, assignee, links = []) => ({
  key, summary, status: 'In Progress', statusCat: 'indeterminate',
  assignee, assigneeId: 'x', dueDate: due, priority: 'Medium',
  estimateDays: 3,
  links,
});

const nodes = [
  mk('PAY-12', 'Payment gateway refactor', '2026-12-16', 'M. Chen', [
    { key: 'PAY-18', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-18', 'Order service integration', '2026-12-18', 'L. Li', [
    { key: 'PAY-12', type: 'is blocked by', dir: 'in', blocked: true },
    { key: 'PAY-25', type: 'blocks', dir: 'out', blocked: true },
    { key: 'PAY-26', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-25', 'Regression test', '2026-12-16', 'W. Wang', [
    { key: 'PAY-31', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-26', 'Load & capacity test', '2026-12-21', null, []),
  mk('PAY-31', 'v2 release', '2026-12-22', 'May', [
    { key: 'PAY-40', type: 'blocks', dir: 'out', blocked: true },
  ]),
  mk('PAY-40', 'Launch campaign', '2026-12-23', 'May', []),
  mk('OPS-3', 'Unrelated ops check', '2027-01-10', 'M. Chen', []),
];

const r = computeRipple(nodes, 'PAY-12', { kind: 'delay', days: 3 });
console.log('empty?', r.empty);
console.log('focus:', r.focus);
console.log('affected:');
for (const a of r.affected) console.log(`  ${a.key} d=${a.depth} shift=+${a.shiftDays}d slack=${a.slackDays} breach=${a.breachDays} ${a.breached ? 'BREACH' : ''} ${a.summary}`);
console.log('chains:', r.chains.map((c) => c.path.join('→') + ' +' + c.totalShift));
console.log('plans:');
for (const p of r.plans) console.log(`  ${p.id} ${p.name} delay=${p.delayDays}d breach=${p.breaches} people=${p.extraPersonDays} | ${p.risk}`);

// assertions
const keys = r.affected.map((a) => a.key);
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok -', m); };
assert(keys.includes('PAY-31'), 'reaches layer 3 (v2 release)');
assert(!keys.includes('OPS-3'), 'unrelated tasks stay out of the graph');
assert(r.affected.some((a) => a.breached), 'tasks with insufficient slack are flagged breached');
assert(new Set(keys).size === keys.length, 'no duplicate nodes');
assert(r.plans.length === 3, 'three plans');
assert(r.plans.every((p) => typeof p.delayDays === 'number'), 'every plan has a concrete delay in days');
assert(r.plans[1].delayDays < r.plans[0].delayDays, 'plan B (add people) slips less than A');
assert(Array.isArray(r.plans[2].cut) && r.plans[2].cut.length > 0, 'plan C has an explicit cut list');
