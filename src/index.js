import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { toNode, computeRipple } from './engine';

const resolver = new Resolver();

const FIELDS = 'summary,status,assignee,duedate,priority,timeoriginalestimate,timeestimate,issuelinks,parent';

// Every requestJira() URL must come from the `route` tag (raw strings throw in the
// Forge runtime). Prefer the acting user so Jira permissions stay honest; if there is
// no user context (or it is refused) fall back to the app identity.
async function jiraJson(path) {
  const opts = { headers: { Accept: 'application/json' } };
  let res;
  try {
    res = await api.asUser().requestJira(path, opts);
    if (res.status === 401 || res.status === 403) {
      res = await api.asApp().requestJira(path, opts);
    }
  } catch (e) {
    res = await api.asApp().requestJira(path, opts);
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Jira ${res.status} on ${String(path).split('?')[0]}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

resolver.define('getRipple', async (req) => {
  const ext = (req.context && req.context.extension) || {};
  const payloadKey = req.payload && req.payload.issueKey;
  const issueKey = (payloadKey || (ext.issue && ext.issue.key) || '').toString().trim().toUpperCase();
  const projectKey = (ext.project && ext.project.key) || (issueKey ? issueKey.split('-')[0] : null);
  const change = (req.payload && req.payload.change) || { kind: 'delay', days: 3 };

  if (!issueKey) return { empty: true, reason: 'no-issue-context' };

  try {
    const jql = `project = "${projectKey || issueKey.split('-')[0]}" ORDER BY created ASC`;
    const search = await jiraJson(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=200&fields=${FIELDS}`
    );

    let issues = (search.issues || []).map((i) => ({ key: i.key, fields: i.fields }));

    // focus missing from results (e.g. cross-project dependency) — fetch it separately
    if (!issues.some((i) => i.key === issueKey)) {
      const one = await jiraJson(route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}`);
      issues = issues.concat([{ key: one.key, fields: one.fields }]);
    }

    // when dependencies live in another project, backfill by key
    const have = new Set(issues.map((i) => i.key));
    const missing = new Set();
    for (const i of issues) {
      for (const l of i.fields.issuelinks || []) {
        const k = (l.outwardIssue && l.outwardIssue.key) || (l.inwardIssue && l.inwardIssue.key);
        if (k && !have.has(k)) missing.add(k);
      }
    }
    for (const k of [...missing].slice(0, 25)) {
      try {
        const one = await jiraJson(route`/rest/api/3/issue/${k}?fields=${FIELDS}`);
        issues.push({ key: one.key, fields: one.fields });
        have.add(k);
      } catch (e) { /* no permission / deleted — skip */ }
    }

    const nodes = issues.map(toNode);
    return computeRipple(nodes, issueKey, change);
  } catch (e) {
    return { empty: true, reason: 'jira-error', message: String(e && e.message ? e.message : e) };
  }
});

export const handler = resolver.getDefinitions();
