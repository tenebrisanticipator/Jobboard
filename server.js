// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import {
  DEFAULT_SAVED_PATH,
  addSavedId,
  loadSavedIds,
  removeSavedId,
  resolveSavedJobs,
  writeSavedIds,
} from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error("Request body is too large");
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    const err = new Error("Request body is required");
    err.statusCode = 400;
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("Request body must be valid JSON");
    err.statusCode = 400;
    throw err;
  }
}

export function createApp({
  jobsPath = new URL("./jobs.json", import.meta.url),
  savedPath = DEFAULT_SAVED_PATH,
} = {}) {
  // Serialize mutations so rapid concurrent Save/Remove clicks do not overwrite each other.
  let writeQueue = Promise.resolve();
  function runSerialized(task) {
    const next = writeQueue.then(task, task);
    writeQueue = next.catch(() => {});
    return next;
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs(jobsPath);
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, savedIds] = await Promise.all([loadJobs(jobsPath), loadSavedIds(savedPath)]);
        return sendJson(res, 200, resolveSavedJobs(jobs, savedIds));
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        const body = await readJsonBody(req);
        const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
        if (!jobId) {
          return sendJson(res, 400, { error: "jobId is required and must be a non-empty string" });
        }

        const jobs = await loadJobs(jobsPath);
        const job = findJob(jobs, jobId);
        if (!job) {
          return sendJson(res, 404, { error: `Unknown job id: ${jobId}` });
        }

        const result = await runSerialized(async () => {
          const savedIds = await loadSavedIds(savedPath);
          const { ids, added } = addSavedId(savedIds, jobId);
          if (added) {
            await writeSavedIds(ids, savedPath);
          }
          return { added };
        });

        return sendJson(res, result.added ? 201 : 200, job);
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        let jobId = "";
        try {
          jobId = decodeURIComponent(url.pathname.slice("/api/saved/".length)).trim();
        } catch {
          return sendJson(res, 400, { error: "Invalid jobId encoding" });
        }
        if (!jobId) {
          return sendJson(res, 400, { error: "jobId is required" });
        }

        const result = await runSerialized(async () => {
          const savedIds = await loadSavedIds(savedPath);
          const { ids, removed } = removeSavedId(savedIds, jobId);
          if (removed) {
            await writeSavedIds(ids, savedPath);
          }
          return { removed };
        });

        if (!result.removed) {
          return sendJson(res, 404, { error: `Saved job not found: ${jobId}` });
        }

        return sendJson(res, 200, { removed: jobId });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err?.statusCode) {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
