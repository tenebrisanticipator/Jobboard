// Reading and writing saved job IDs in a JSON file.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findJob } from "./jobs.js";

export const DEFAULT_SAVED_PATH = new URL("../saved.json", import.meta.url);

function resolveFilePath(path) {
  return path instanceof URL ? fileURLToPath(path) : path;
}

export async function loadSavedIds(path = DEFAULT_SAVED_PATH) {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch (err) {
    if (err?.code === "ENOENT") return [];
    throw err;
  }
}

export async function writeSavedIds(ids, path = DEFAULT_SAVED_PATH) {
  const uniqueIds = [...new Set(ids)];
  const targetPath = resolveFilePath(path);
  await mkdir(dirname(targetPath), { recursive: true });

  // Write to a sibling temp file and rename so a crash mid-write cannot corrupt saved.json.
  const tempPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  await writeFile(tempPath, `${JSON.stringify(uniqueIds, null, 2)}\n`, "utf8");
  await rename(tempPath, targetPath);
  return uniqueIds;
}

/** Return full job objects for saved IDs, preserving save order and skipping stale IDs. */
export function resolveSavedJobs(jobs, savedIds) {
  const result = [];
  for (const id of savedIds) {
    const job = findJob(jobs, id);
    if (job) result.push(job);
  }
  return result;
}

/** Add a jobId if not already present. Pure helper returning the next list and whether it was added. */
export function addSavedId(savedIds, jobId) {
  if (savedIds.includes(jobId)) {
    return { ids: savedIds, added: false };
  }
  return { ids: [...savedIds, jobId], added: true };
}

/** Remove a jobId if present. Pure helper returning the next list and whether it was removed. */
export function removeSavedId(savedIds, jobId) {
  const next = savedIds.filter((id) => id !== jobId);
  return { ids: next, removed: next.length !== savedIds.length };
}
