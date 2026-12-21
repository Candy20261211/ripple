# RIPPLE — Pre-Mortem for Jira

Forge app for the Codegeist 2026 submission (Apps for Software Teams).

**Try it in your Jira:** <https://v.gd/Zoaslj> — the install link for the public
Sharing distribution of the app (site admin required, Jira Cloud).

This repository is the exact source of the build that is deployed to production
(v2.51.0) and installed at `mushroom-kingdom.atlassian.net` and two clean demo sites.
No configuration or credentials are included.

## What it does

Given a Jira issue, RIPPLE walks outward through `blocks` links (5 layers, paged, capped
at 240 issues), simulates one change (delay by three days / owner pulled away / scope
added), and reports which commitments break, how far the slip travels, and three plans
(keep the plan / add people / cut scope) with a day count and cost on each.

## Layout

```
manifest.yml            Forge manifest: jira:issuePanel + jira:globalPage + resolver
src/index.js            resolver entry (route-tagged REST calls, asUser -> asApp fallback)
src/fetch.js            layer-by-layer issue fetch via /rest/api/3/search/jql (paged, capped)
src/engine.js           pure ripple engine: BFS, delay propagation, slack, three plans
src/sample.js           11-issue sample train used by the in-app "See a sample ripple" button
src/frontend/main.js    hand-written DOM UI (no framework), SVG ripple layout, i18n (en default)
src/frontend/i18n.js    en/zh strings (`?lang=zh` switches to Chinese in the browser preview)
static/build/           built bundle + css + html that Forge serves (committed on purpose)
test/                   engine / fetch / sample unit tests + a headless DOM harness
```

## Build and test

```bash
npm ci
npm test          # engine, load-graph and sample suites
npm run build     # esbuild -> static/build/bundle.js
```

`npm run build` reproduces a bundle with

```
md5 74578fe1f53c0dad7284a1ff8a166d3a
```

which is byte-identical to the bundle deployed to production (v2.51.0).

`static/build/` is committed so a fresh clone can be deployed as-is
(`forge deploy`), without running a build first.

## Permissions

Two read-only scopes: `read:jira-work`, `read:jira-user`. The app makes no external
network calls; everything is read through the Forge proxy as the signed-in user, with a
fallback to the app identity when there is no user context.

## Notes

- The diagnostic `src/webtrigger.js` is not part of this repository: it was a temporary
  debugging endpoint and has been deleted from every site.
- The app is currently in Forge *Sharing* state; it is not listed on the Marketplace.

## License

MIT — see `LICENSE`.
