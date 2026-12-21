// UI strings: English by default (judges use English); Chinese behind ?lang=zh
const DICT = {
  en: {
    sub: 'Project Ripple — see the blast radius before you change anything',
    keyPlaceholder: 'Issue key, e.g. PAY-12',
    runBtn: 'Trace',
    btnDelay: 'Delay by 3 days',
    btnOwner: 'Owner pulled away',
    btnScope: 'Add a requirement',
    lgFocus: 'This change',
    lgRisk: 'Commitment broken',
    lgOk: 'Absorbed',
    lgChain: 'Worst chain',
    emptyKey: 'Type an issue key (top right) — RIPPLE walks its dependency chain outward.',
    tracing: 'Walking the dependency chain…',
    failed: 'Ripple failed: ',
    notInGraph: 'This issue is not in any dependency graph — link it with “blocks” / “is blocked by” first.',
    jiraError: 'Could not read Jira: ',
    noIssues: 'This project has no traceable issues yet.',
    noLinks: 'RIPPLE traces “blocks” links — this issue has none open downstream yet. Link it to work still in progress, then reopen.',
    soloPlan: 'Nothing downstream to price: no open blockers attached, so every plan costs 0 days.',
    readOf: (n, q, capped) => `Read ${n} issue${n === 1 ? '' : 's'} from Jira in ${q} quer${q === 1 ? 'y' : 'ies'}${capped ? ' · graph capped at 240 issues' : ''}`,
    owner: 'Owner',
    due: 'Due',
    downstream: 'Downstream affected',
    units: '',
    plan: 'PLAN',
    daysSlip: 'days slip',
    brokenCommitments: 'broken commitments',
    extraEffort: 'Extra effort',
    personDays: 'person-days',
    longestChain: 'Longest chain',
    total: 'total',
    noChain: 'Only one layer downstream — nothing deeper to chain.',
    start: 'start',
    layer: 'L',
    dayShort: 'd',
    breachWord: 'broken',
    unassigned: 'Unassigned',
    noDue: 'none',
    sampleBtn: 'See a sample ripple →',
    sampleNote: 'SAMPLE PROJECT — demo graph bundled with the app, not read from your Jira.',
    backToMine: 'Back to my issue',
    sampleFoot: (n, e) => `Sample data: ${n} issues, ${e} "blocks" links, dates relative to today`,
    sampleLink: 'try a sample',
  },
  zh: {
    sub: '项目涟漪 · 改之前先算清连锁后果',
    keyPlaceholder: '任务号，例如 ECHO-1',
    runBtn: '推演',
    btnDelay: '延期 3 天',
    btnOwner: '负责人被抽走',
    btnScope: '加一个需求',
    lgFocus: '这次改的',
    lgRisk: '承诺顶破',
    lgOk: '能吃下',
    lgChain: '最狠的一条连锁',
    emptyKey: '在右上角填一个任务号（例如 ECHO-1），沿它的依赖链往外推演。',
    tracing: '正在沿依赖链推演…',
    failed: '推演失败：',
    notInGraph: '这个任务不在依赖图里（没有任何 issue link）。先给它挂上 blocks / is blocked by 再看。',
    jiraError: '读 Jira 失败：',
    noIssues: '这个项目里没有可推演的任务。',
    noLinks: '这个任务下游没有未完成的 blocks 链接。挂一条还在做的任务，再打开面板。',
    soloPlan: '下游没有未完成任务：没有还在做的 blocks 链接，三条方案都只花 0 天。',
    readOf: (n, q, capped) => `从 Jira 读了 ${n} 个任务、${q} 次查询${capped ? '（图已截断在 240 个任务）' : ''}`,
    owner: '负责人',
    due: '截止',
    downstream: '下游受影响',
    units: '个',
    plan: '方案',
    daysSlip: '天延迟',
    brokenCommitments: '个顶破',
    extraEffort: '额外人力',
    personDays: '人天',
    longestChain: '最长连锁',
    total: '累计',
    noChain: '下游只有一层，没有更深的连锁。',
    start: '起点',
    layer: '第',
    dayShort: '天',
    breachWord: '顶破',
    unassigned: '未指派',
    noDue: '无',
    sampleBtn: '看一条样例涟漪 →',
    sampleNote: '样例项目 — 这是 app 自带的演示图，不是从你的 Jira 读的。',
    backToMine: '回到我的任务',
    sampleFoot: (n, e) => `样例数据：${n} 个任务、${e} 条 blocks 链接，日期按今天往后排`,
    sampleLink: '看样例',
  },
};

export function lang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'zh' || q === 'en') return q;
  // English by default — judges read English. Chinese is opt-in via ?lang=zh.
  return 'en';
}

const L = () => DICT[lang()] || DICT.en;

export function t(key) {
  const d = L();
  return d[key] == null ? key : d[key];
}

// layer label format: "第3层 +6天" (zh) / "L3 +6d" (en)
export function layerLabel(depth, shiftDays, breached) {
  const d = L();
  const isZh = lang() === 'zh';
  const head = depth === 0 ? d.start : isZh ? `第${depth}层 +${shiftDays}${d.dayShort}` : `L${depth} +${shiftDays}${d.dayShort}`;
  return breached ? `${head} · ${d.breachWord}` : head;
}

export function statusLabel(name, cat) {
  if (lang() === 'zh') return name || '';
  const m = { new: 'To Do', indeterminate: 'In Progress', done: 'Done' };
  return m[cat] || name || '';
}
