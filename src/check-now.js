import { openDatabase } from "./db.js";
import { runAllChecks } from "./monitor.js";

const db = openDatabase();
try {
  const results = await runAllChecks(db);
  for (const result of results) {
    console.log(
      `${result.url} ${result.status} status=${result.statusCode} response=${result.responseTimeMs}ms checkedAt=${result.checkedAt}`,
    );
  }
} finally {
  db.close();
}
