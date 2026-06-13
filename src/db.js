import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DEFAULT_TARGETS = ["https://zerocho.com", "https://nodebird.com"];

export function openDatabase(dbPath = process.env.DB_PATH || "data/miniuptime.sqlite") {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  migrate(db);
  seedTargets(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL UNIQUE,
      current_status TEXT NOT NULL DEFAULT 'unknown',
      last_status_code INTEGER,
      last_response_time_ms INTEGER,
      last_checked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_id INTEGER NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('up', 'down')),
      status_code INTEGER,
      response_time_ms INTEGER,
      error_message TEXT,
      checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alert_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_id INTEGER NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('up', 'down')),
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_checks_target_checked ON checks(target_id, checked_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_alert_logs_created ON alert_logs(created_at DESC, id DESC);
  `);
}

function seedTargets(db) {
  const insert = db.prepare("INSERT OR IGNORE INTO targets (url) VALUES (?)");
  for (const url of DEFAULT_TARGETS) {
    insert.run(url);
  }
}

export function getDashboard(db) {
  const targets = db
    .prepare(
      `SELECT
        id,
        url,
        current_status AS status,
        last_status_code AS statusCode,
        last_response_time_ms AS responseTimeMs,
        last_checked_at AS lastCheckedAt
      FROM targets
      ORDER BY id`,
    )
    .all();

  const historyQuery = db.prepare(
    `SELECT status, status_code AS statusCode, response_time_ms AS responseTimeMs, checked_at AS checkedAt
     FROM (
       SELECT status, status_code, response_time_ms, checked_at, id
       FROM checks
       WHERE target_id = ?
       ORDER BY checked_at DESC, id DESC
       LIMIT 30
     )
     ORDER BY checked_at ASC, id ASC`,
  );

  const alerts = db
    .prepare(
      `SELECT alert_logs.type, alert_logs.message, alert_logs.created_at AS createdAt, targets.url
       FROM alert_logs
       JOIN targets ON targets.id = alert_logs.target_id
       ORDER BY alert_logs.created_at DESC, alert_logs.id DESC
       LIMIT 20`,
    )
    .all();

  return {
    targets: targets.map((target) => ({
      ...target,
      history: historyQuery.all(target.id),
    })),
    alerts,
  };
}
