import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { openDatabase, getDashboard } from "./db.js";
import { runAllChecks as defaultRunAllChecks } from "./monitor.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "..", "public");

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
]);

export function createApp({ db = openDatabase(), runAllChecks = () => defaultRunAllChecks(db) } = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

      if (req.method === "GET" && url.pathname === "/api/dashboard") {
        return sendJson(res, 200, getDashboard(db));
      }

      if (req.method === "POST" && url.pathname === "/api/checks/run") {
        const results = await runAllChecks();
        return sendJson(res, 200, { ok: true, results, dashboard: getDashboard(db) });
      }

      if (req.method === "GET") {
        return serveStatic(url.pathname, res);
      }

      sendJson(res, 405, { error: "Method not allowed" });
    } catch (error) {
      sendJson(res, 500, { error: error.message });
    }
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function serveStatic(pathname, res) {
  const route = pathname === "/" ? "/index.html" : pathname;
  const safePath = normalize(decodeURIComponent(route)).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(publicDir, safePath);
  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) {
      throw new Error("Not a file");
    }
    res.writeHead(200, {
      "content-type": MIME_TYPES.get(extname(filePath)) || "application/octet-stream",
      "cache-control": "no-store",
    });
    createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openDatabase();
  const app = createApp({ db });
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  const intervalSeconds = Number.parseInt(process.env.CHECK_INTERVAL_SECONDS || "60", 10);

  app.listen(port, "0.0.0.0", () => {
    console.log(`MiniUptime listening on http://0.0.0.0:${port}`);
  });

  defaultRunAllChecks(db).catch((error) => console.error("Initial check failed:", error));
  setInterval(() => {
    defaultRunAllChecks(db).catch((error) => console.error("Scheduled check failed:", error));
  }, intervalSeconds * 1000).unref();
}
