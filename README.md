# RIPPLE — Project Ripple

**The pre-mortem strategist for Jira.**

Before a team changes any decision — reassigning an owner, slipping a date, adding scope — RIPPLE computes the chain of consequences that ripples downstream, then lays out three ways to absorb it, so the team picks with the cost in front of them.

## The one-line pitch

grokbot tells you it already blew up. RIPPLE tells you where it will blow up, by how many days, and how to avoid it — *before you press "save"*.

## What it does

Three capabilities, in one Forge app:

1. **Decision propagation** — Feed it one change (delay a task, reassign an owner, add scope). It traces which tasks, teams and delivery commitments get hit.
2. **Chain tracking** — It follows the blast radius up to 5 layers deep: module slip → integration slip → test slip → release slip.
3. **Counterfactual comparison** — Three plans side by side, each with real numbers: **A** keep the plan, **B** add people in parallel, **C** cut scope. The PM picks with the cost visible.

## How it works (and why it's trustworthy)

RIPPLE is a **deterministic rule engine**, not a black-box model. Every number on screen can be traced back to one rule and one dependency edge.

- **Edges**: only hard `blocks` / `is blocked by` links enter the graph. Soft `relates to` links are deliberately excluded — they mean "related", not "blocked", and forcing a date onto them would be false precision.
- **Propagation**: breadth-first search, max **5 layers**. Each layer crossed adds **+1 day** of integration/rework. An unassigned parent swallows +1 more day (handoff cost).
- **Slack**: `due date − today`, or a written assumption of **14 days** when a task has no due date.
- **Breach**: `max(0, cumulative delay − slack)`. A commitment "breaks" only when the delay exceeds its slack — never on a guess.
- **Change types**: delay (default 3 days) · remove owner (4 days) · add scope (5 days).

The three plans are computed from the same graph:

- **A — Keep the plan**: the worst slip, and how many commitments break.
- **B — Add people**: run the critical path in parallel, halving the slip (delay × 0.55), at the cost of extra person-days.
- **C — Cut scope**: drop the single downstream branch that reduces the delay the most, and show exactly which tasks leave the release.

No probability, no noise, no LLM "reasoning" — the numbers are checkable. If a predicted breach is wrong, you can point at the exact edge and the exact +1 that caused it.

## Why Forge / why in Jira

RIPPLE runs as an Atlassian **Forge** app inside Jira, because the raw material of a project decision — issue links, owners, due dates, estimates — only exists there. It reads **Jira data only** (`read:jira-work` + `read:jira-user`) and never calls an external service — zero egress, so customer data never leaves the site.

- `jira:issuePanel` — the panel on every issue.
- `jira:globalPage` — a full-screen view; the ripple flows left-to-right by layer depth.

## Demo — the butterfly effect, visible

Change one task in Jira. The impact graph ripples outward in real time — each node lands with its slip in days, breach nodes flagged in red, the worst chain traced in gold. Then the three plans A / B / C appear side by side with their cost, and the PM picks.

## Tech

- Atlassian Forge, `nodejs22.x` runtime
- Deterministic engine (`src/engine.js`), pure functions with unit tests
- Reads Jira via `api.asUser().requestJira('/rest/api/3/search/jql')`
- English-first UI

## Team

Lynx Team.
