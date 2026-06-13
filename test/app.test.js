import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { openDatabase } from "../src/db.js";
import { recordCheck } from "../src/monitor.js";
import { createApp } from "../src/server.js";

async function withDatabase(fn) {
  const dir = await mkdtemp(join(tmpdir(), "miniuptime-"));
  const dbPath = join(dir, "test.sqlite");
  const db = openDatabase(dbPath);
  try {
    await fn(db);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test("openDatabase creates schema and seeds the default targets", async () => {
  await withDatabase((db) => {
    const targets = db.prepare("select url from targets order by url").all();

    assert.deepEqual(
      targets.map((target) => target.url),
      ["https://nodebird.com", "https://zerocho.com"],
    );
  });
});

test("recordCheck stores checks and logs down/up transitions", async () => {
  await withDatabase((db) => {
    const target = db.prepare("select id from targets where url = ?").get("https://zerocho.com");

    recordCheck(db, target.id, {
      status: "up",
      statusCode: 200,
      responseTimeMs: 120,
      errorMessage: null,
      checkedAt: "2026-06-13T10:00:00.000Z",
    });
    recordCheck(db, target.id, {
      status: "down",
      statusCode: 500,
      responseTimeMs: 430,
      errorMessage: "HTTP 500",
      checkedAt: "2026-06-13T10:01:00.000Z",
    });
    recordCheck(db, target.id, {
      status: "up",
      statusCode: 200,
      responseTimeMs: 1100,
      errorMessage: null,
      checkedAt: "2026-06-13T10:02:00.000Z",
    });

    const checks = db.prepare("select status, status_code, response_time_ms from checks order by id").all().map((row) => ({ ...row }));
    assert.deepEqual(checks, [
      { status: "up", status_code: 200, response_time_ms: 120 },
      { status: "down", status_code: 500, response_time_ms: 430 },
      { status: "up", status_code: 200, response_time_ms: 1100 },
    ]);

    const alerts = db.prepare("select type, message from alert_logs order by id").all();
    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].type, "down");
    assert.match(alerts[0].message, /zerocho\.com.*down/i);
    assert.equal(alerts[1].type, "up");
    assert.match(alerts[1].message, /zerocho\.com.*recovered/i);
  });
});

test("GET /api/dashboard returns targets with latest state and 30 history entries", async () => {
  await withDatabase(async (db) => {
    const target = db.prepare("select id from targets where url = ?").get("https://nodebird.com");
    for (let index = 0; index < 35; index += 1) {
      recordCheck(db, target.id, {
        status: index % 2 === 0 ? "up" : "down",
        statusCode: index % 2 === 0 ? 200 : 0,
        responseTimeMs: index === 34 ? 1001 : 100 + index,
        errorMessage: index % 2 === 0 ? null : "timeout",
        checkedAt: new Date(Date.UTC(2026, 5, 13, 10, index, 0)).toISOString(),
      });
    }

    const app = createApp({ db, runAllChecks: async () => [] });
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const response = await fetch(`http://127.0.0.1:${port}/api/dashboard`);
      assert.equal(response.status, 200);
      const payload = await response.json();

      const nodebird = payload.targets.find((item) => item.url === "https://nodebird.com");
      assert.equal(nodebird.status, "up");
      assert.equal(nodebird.statusCode, 200);
      assert.equal(nodebird.responseTimeMs, 1001);
      assert.equal(nodebird.history.length, 30);
      assert.equal(nodebird.history.at(-1).responseTimeMs, 1001);
      assert.ok(Array.isArray(payload.alerts));
    } finally {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
