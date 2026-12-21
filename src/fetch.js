/**
 * Graph loader — no Forge import, no IO. It takes a tiny `io` object so the exact same
 * code runs inside the app resolver (asUser → asApp) and inside the diagnostic app (asApp).
 *
 * Why BFS by key instead of one `project = "X"` JQL:
 *  1. A project query silently stops at the page size. On a real 2,000-issue project the
 *     graph would be truncated and the ripple would be quietly wrong — the worst kind of bug.
 *  2. Links that point at another project only came back one hop deep (the old backfill ran
 *     once, on the first batch), so multi-project ripple under-reported.
 *  3. We need the neighbourhood of one issue, not the whole project. Fewer issues, fewer
 *     requests, same answer.
 *
 * io = {
 *   search(jql, {maxResults, nextPageToken}) -> Promise<{issues: [{key, fields}], nextPageToken?}>
 * }
 */

export const FIELDS =
  'summary,status,assignee,duedate,priority,timeoriginalestimate,timeestimate,issuelinks,parent';

export const MAX_DEPTH = 5;
export const MAX_ISSUES = 240;
const CHUNK = 40;   // keys per `key in (...)` query
const PAGE = 100;   // results per page

const KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;

const chunks = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/** Collect the blocking neighbourhood of focusKey, layer by layer, up to maxDepth layers. */
export async function loadGraph(io, focusKey, opts = {}) {
  const maxDepth = opts.maxDepth || MAX_DEPTH;
  const maxIssues = opts.maxIssues || MAX_ISSUES;

  const byKey = new Map();   // key -> {key, fields}
  const missing = new Set(); // tried, refused or gone — never asked twice
  const stats = { requests: 0, issues: 0, layers: 0, capped: false };

  async function pull(keys) {
    const want = [...new Set(keys)].filter(
      (k) => KEY_RE.test(k) && !byKey.has(k) && !missing.has(k)
    );
    for (const chunk of chunks(want, CHUNK)) {
      let token = null;
      do {
        const data = await io.search(`key in (${chunk.join(', ')})`, {
          maxResults: PAGE,
          nextPageToken: token,
        });
        stats.requests++;
        for (const i of (data && data.issues) || []) {
          byKey.set(i.key, { key: i.key, fields: i.fields || {} });
        }
        token = data && data.nextPageToken;
      } while (token);
      for (const k of chunk) if (!byKey.has(k)) missing.add(k);
    }
  }

  await pull([focusKey]);
  if (!byKey.has(focusKey)) {
    return { issues: [], stats, focusFound: false };
  }

  let frontier = [focusKey];
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    const next = [];
    for (const k of frontier) {
      const node = byKey.get(k);
      if (!node) continue;
      for (const l of node.fields.issuelinks || []) {
        const kk = (l.outwardIssue && l.outwardIssue.key) || (l.inwardIssue && l.inwardIssue.key);
        if (kk && !byKey.has(kk) && !missing.has(kk) && !next.includes(kk)) next.push(kk);
      }
    }
    if (!next.length) break;

    const room = maxIssues - byKey.size;
    if (room <= 0) {
      stats.capped = true;
      break;
    }
    if (next.length > room) stats.capped = true;
    const batch = next.slice(0, room);

    await pull(batch);
    frontier = batch.filter((k) => byKey.has(k));
    stats.layers = d;
  }

  stats.issues = byKey.size;
  return { issues: [...byKey.values()], stats, focusFound: true };
}
