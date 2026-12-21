import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { toNode, computeRipple } from './engine';
import { FIELDS, loadGraph } from './fetch';

const resolver = new Resolver();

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

const search = (jql, { maxResults, nextPageToken }) =>
  jiraJson(
    nextPageToken
      ? route`/rest/api/3/search/jql?jql=${jql}&maxResults=${maxResults}&fields=${FIELDS}&nextPageToken=${nextPageToken}`
      : route`/rest/api/3/search/jql?jql=${jql}&maxResults=${maxResults}&fields=${FIELDS}`
  );

resolver.define('getRipple', async (req) => {
  const ext = (req.context && req.context.extension) || {};
  const payloadKey = req.payload && req.payload.issueKey;
  const issueKey = (payloadKey || (ext.issue && ext.issue.key) || '').toString().trim().toUpperCase();
  const change = (req.payload && req.payload.change) || { kind: 'delay', days: 3 };

  if (!issueKey) return { empty: true, reason: 'no-issue-context' };

  try {
    const { issues, stats, focusFound } = await loadGraph({ search }, issueKey);
    if (!focusFound) return { empty: true, reason: 'focus-not-found-or-no-access', focusKey: issueKey };

    const nodes = issues.map(toNode);
    const out = computeRipple(nodes, issueKey, change);
    return { ...out, stats };
  } catch (e) {
    return { empty: true, reason: 'jira-error', message: String(e && e.message ? e.message : e) };
  }
});

export const handler = resolver.getDefinitions();
