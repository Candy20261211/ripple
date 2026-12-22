# RIPPLE — Pre-Mortem for Jira

Forge app for the Codegeist 2026 submission (Apps for Software Teams).

**Try it in your Jira:** <https://v.gd/Zoaslj> — the install link for the public
Sharing distribution of the app (site admin required, Jira Cloud).

This repository is the exact source of the build that is deployed to production
(v2.51.0) and installed at `mushroom-kingdom.atlassian.net` and two clean demo sites.
No configuration or credentials are included.

## Testing instructions — try it in your Jira (about one minute)

1. Open <https://v.gd/Zoaslj> and pick your Jira site (you need to be a site admin;
   the app asks for only `read:jira-work` and `read:jira-user`).
2. In Jira go to **Apps → RIPPLE — Pre-Mortem for Jira**, or open any issue and look at
   the **RIPPLE** panel on the right.
3. A fresh site has no "blocks" links yet, so the panel offers **See a sample ripple →**.
   Click it: eleven issues, five layers, five commitments broken, the worst chain
   highlighted end to end, and three plans side by side (keep the plan / add people /
   cut scope), each with days and cost. The banner says it is sample data; nothing is
   written to your Jira.
4. Then type the key of any issue that has "blocks" links and press Enter. Reads go
   through the Forge proxy as the signed-in user, so you only see issues you already
   have permission to see.

App ID (Developer Console): `94db3624-a616-41f8-a786-083a8e0aca65` — demo video (57 s):
<https://youtu.be/tKk6KiIu2Zw>

## How this meets the technology requirement

RIPPLE is built on Atlassian's Forge platform and integrates with Jira Cloud — the only
Atlassian product, and the only system, it reads from.

- **Forge platform:** one app with two Forge modules (`jira:issuePanel`,
  `jira:globalPage`, Custom UI) and a Forge resolver (`src/index.js`); built and
  deployed with the Forge CLI.
- **Jira data only:** every read goes through the Forge proxy
  (`api.asUser().requestJira()` with the `route` tag) against Jira Cloud REST API v3 —
  issue links, assignees, due dates, status categories, estimates. Nothing else.
- **Runs on Atlassian:** no outbound network calls, no external service, no model call
  at runtime; the cascade is computed deterministically inside the resolver. The
  production version is eligible for the Runs on Atlassian program.

## Screenshots

| Full-page view (built-in sample) | A plan selected |
| --- | --- |
| ![Full-page view of the sample ripple](docs/screenshot-fullpage.png) | ![Plan A selected](docs/screenshot-sample.png) |

Both are the shipped UI (v2.51.0) on the built-in 11-issue sample
(`See a sample ripple →`), light theme — the same view the demo video shows.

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
