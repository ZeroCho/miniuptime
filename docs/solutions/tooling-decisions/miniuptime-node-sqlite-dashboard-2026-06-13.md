---
title: MiniUptime Node SQLite Dashboard
date: 2026-06-13
category: docs/solutions/tooling-decisions
module: MiniUptime
problem_type: tooling_decision
component: database
severity: low
applies_when:
  - "Building a small VPS-friendly Node.js dashboard with persistent local state"
  - "Avoiding native npm SQLite dependencies is more valuable than supporting older Node versions"
tags: [nodejs, sqlite, vps, dashboard, testing]
---

# MiniUptime Node SQLite Dashboard

## Context

MiniUptime needed a small site monitoring dashboard that could run locally or on a VPS, create its SQLite database on first launch, seed default targets, record every check, and keep a simple responsive UI. The repo started empty, so the main choice was whether to add an npm SQLite package or use modern Node built-ins.

## Guidance

For this shape of project, Node 25 with `node:sqlite` is enough. Keep the app dependency-free: use `node:http` for the server, `node:sqlite` for storage, static HTML/CSS/JS for the dashboard, and `node --test` for behavior tests.

This keeps VPS deployment simple:

```json
{
  "scripts": {
    "start": "node src/server.js",
    "check": "node src/check-now.js",
    "test": "node --test"
  },
  "engines": {
    "node": ">=25.0.0"
  }
}
```

The persistent boundary should be explicit:

- `src/db.js` owns schema creation, seed data, and dashboard reads.
- `src/monitor.js` owns URL checks, check recording, and up/down transition alerts.
- `src/server.js` owns HTTP routes and static file serving.
- `public/` owns the mobile-friendly dashboard.

## Why This Matters

Skipping npm database dependencies avoids native module install failures on small VPSes and keeps first-run setup predictable. The tradeoff is a hard Node 25 requirement and an experimental warning from `node:sqlite`. That tradeoff is acceptable for a small self-hosted tool when README deployment notes make the version requirement explicit.

The split also makes the important behavior testable without hitting real external sites. Tests can open a temporary SQLite file, call `recordCheck`, and run the API server with a fake `runAllChecks` function.

## When to Apply

- Use this for small self-hosted dashboards where local SQLite is the persistence layer.
- Use this when the app needs low deployment friction more than broad Node LTS compatibility.
- Avoid this if the production target must stay on older Node LTS releases; use a maintained SQLite package then.

## Examples

Test transition behavior at the database boundary:

```js
recordCheck(db, target.id, {
  status: "down",
  statusCode: 500,
  responseTimeMs: 430,
  errorMessage: "HTTP 500",
  checkedAt: "2026-06-13T10:01:00.000Z",
});
```

Then assert persisted checks and alert logs, rather than testing only UI rendering.

## Related

- [README.md](/README.md)
- [src/db.js](/src/db.js)
- [src/monitor.js](/src/monitor.js)
- [test/app.test.js](/test/app.test.js)
