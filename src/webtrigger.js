// Public webtrigger: support/privacy page (for the app's Distribution form)
// plus a token-gated health check that runs the real engine against real Jira data.
import api from '@forge/api';
import { toNode, computeRipple } from './engine';

const DIAG_TOKEN = 'a91f4c7e6b2d80f3';
const FIELDS = 'summary,status,assignee,duedate,priority,timeoriginalestimate,timeestimate,issuelinks,parent';
const SUPPORT_EMAIL = 'candydeng468@gmail.com';

async function jiraJson(path) {
  const res = await api.asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Jira ${res.status} on ${path.split('?')[0]}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

async function diag(issueKey, days) {
  const projectKey = issueKey.split('-')[0];
  const jql = `project = "${projectKey}" ORDER BY created ASC`;
  const search = await jiraJson(`/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=200&fields=${FIELDS}`);
  const issues = (search.issues || []).map((i) => ({ key: i.key, fields: i.fields }));
  const nodes = issues.map(toNode);
  const out = computeRipple(nodes, issueKey, { kind: 'delay', days });
  return {
    ok: !out.empty,
    jqlEndpoint: '/rest/api/3/search/jql',
    issuesFetched: issues.length,
    linkCount: nodes.reduce((n, x) => n + x.links.length, 0),
    issueKey,
    result: out.empty ? out : {
      focus: out.focus.key + ' · ' + out.focus.summary,
      nodesInGraph: out.nodes.length,
      maxDepth: out.nodes.reduce((m, n) => Math.max(m, n.depth || 0), 0),
      affected: out.affected.length,
      breached: out.affected.filter((a) => a.breached).length,
      chains: out.chains.length,
      plans: out.plans.map((p) => ({ id: p.id, name: p.name, delayDays: p.delayDays, breaches: p.breaches, extraPersonDays: p.extraPersonDays }))
    }
  };
}

const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>RIPPLE for Jira — Support &amp; Privacy</title>
<style>
 body{font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:760px;margin:56px auto;padding:0 22px;color:#172b4d}
 h1{font-size:26px;margin:0 0 6px} .sub{color:#6b778c;margin:0 0 32px}
 h2{font-size:17px;margin:30px 0 8px} code{background:#f4f5f7;padding:2px 5px;border-radius:3px}
 li{margin:6px 0}
</style></head><body>
<h1>RIPPLE — Pre-Mortem for Jira</h1>
<p class="sub">Support and privacy notice · Codegeist 2026 entry</p>

<h2>What RIPPLE reads</h2>
<p>RIPPLE reads only Jira work item data through the Jira REST API, as the person viewing it (OAuth 2.0 on-behalf-of the user):
summary, status, assignee, due date, priority, estimates, parent and issue links. It does not read comments, attachments,
descriptions or any other content.</p>

<h2>Where the data goes</h2>
<p>Nowhere. RIPPLE runs entirely inside Atlassian's Forge platform. It makes no outbound network calls, keeps no external
server, and stores nothing outside the Jira site. Every analysis is computed on request and returned in the app panel.</p>

<h2>What we store</h2>
<p>Nothing. RIPPLE does not use Forge storage, cookies, analytics or tracking. No personal data is retained after the
panel closes.</p>

<h2>Permissions we ask for</h2>
<ul>
 <li><code>read:jira-work</code> — read issues and links, to build the dependency graph</li>
 <li><code>read:jira-user</code> — show assignee names on the graph</li>
</ul>
<p>RIPPLE never writes to Jira. It cannot edit, transition or delete anything.</p>

<h2>Support</h2>
<p>Questions, bugs or feedback: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></p>

<h2>Changes</h2>
<p>This notice was last updated on 13 December 2026. If the app's data handling changes, this page changes with it.</p>
</body></html>`;

export const handler = async (event) => {
  const qp = event.queryParameters || {};
  const token = (qp.token && qp.token[0]) || '';
  if (qp.diag && token === DIAG_TOKEN) {
    const issueKey = ((qp.issue && qp.issue[0]) || 'ECHO-1').toUpperCase();
    const days = Number((qp.days && qp.days[0]) || 3);
    let body;
    try {
      body = { ranAt: new Date().toISOString(), diag: await diag(issueKey, days) };
    } catch (e) {
      body = { ranAt: new Date().toISOString(), error: String((e && e.message) || e) };
    }
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body, null, 2) };
  }
  return { statusCode: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: HTML };
};
