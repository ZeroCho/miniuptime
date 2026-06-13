const TIMEOUT_MS = Number.parseInt(process.env.CHECK_TIMEOUT_MS || "5000", 10);

export async function runAllChecks(db) {
  const targets = db.prepare("SELECT id, url FROM targets ORDER BY id").all();
  const results = [];
  for (const target of targets) {
    const result = await checkTarget(target.url);
    recordCheck(db, target.id, result);
    results.push({ targetId: target.id, url: target.url, ...result });
  }
  return results;
}

export async function checkTarget(url) {
  const started = performance.now();
  const checkedAt = new Date().toISOString();

  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "user-agent": "MiniUptime/0.1",
      },
    });
    const responseTimeMs = Math.round(performance.now() - started);
    return {
      status: response.ok ? "up" : "down",
      statusCode: response.status,
      responseTimeMs,
      errorMessage: response.ok ? null : `HTTP ${response.status}`,
      checkedAt,
    };
  } catch (error) {
    const responseTimeMs = Math.round(performance.now() - started);
    return {
      status: "down",
      statusCode: 0,
      responseTimeMs,
      errorMessage: error.name === "TimeoutError" ? "timeout" : error.message,
      checkedAt,
    };
  }
}

export function recordCheck(db, targetId, result) {
  const previous = db
    .prepare("SELECT url, current_status AS currentStatus FROM targets WHERE id = ?")
    .get(targetId);
  if (!previous) {
    throw new Error(`Unknown target id: ${targetId}`);
  }

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO checks
        (target_id, status, status_code, response_time_ms, error_message, checked_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      targetId,
      result.status,
      result.statusCode,
      result.responseTimeMs,
      result.errorMessage,
      result.checkedAt,
    );

    db.prepare(
      `UPDATE targets
       SET current_status = ?,
           last_status_code = ?,
           last_response_time_ms = ?,
           last_checked_at = ?
       WHERE id = ?`,
    ).run(result.status, result.statusCode, result.responseTimeMs, result.checkedAt, targetId);

    if (previous.currentStatus === "up" && result.status === "down") {
      insertAlert(db, targetId, "down", `${previous.url} is down (${result.errorMessage || "check failed"})`, result.checkedAt);
    }
    if (previous.currentStatus === "down" && result.status === "up") {
      insertAlert(db, targetId, "up", `${previous.url} recovered`, result.checkedAt);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function insertAlert(db, targetId, type, message, createdAt) {
  db.prepare("INSERT INTO alert_logs (target_id, type, message, created_at) VALUES (?, ?, ?, ?)").run(
    targetId,
    type,
    message,
    createdAt,
  );
}
