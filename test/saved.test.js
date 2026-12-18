import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";
import { loadJobs } from "../lib/jobs.js";
import {
  addSavedId,
  loadSavedIds,
  removeSavedId,
  resolveSavedJobs,
  writeSavedIds,
} from "../lib/saved.js";

async function withTempServer(fn) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-test-"));
  const savedPath = join(dir, "saved.json");
  const server = createApp({ savedPath });

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fn({ baseUrl, savedPath, dir });
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}

test("loadSavedIds returns an empty list when the file does not exist", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-unit-"));
  try {
    const ids = await loadSavedIds(join(dir, "missing.json"));
    assert.deepEqual(ids, []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("saved ID helpers keep unique entries, remove entries, and skip stale IDs", async () => {
  const first = addSavedId([], "j1");
  assert.equal(first.added, true);
  assert.deepEqual(first.ids, ["j1"]);

  const duplicate = addSavedId(first.ids, "j1");
  assert.equal(duplicate.added, false);
  assert.deepEqual(duplicate.ids, ["j1"]);

  const second = addSavedId(duplicate.ids, "j3");
  assert.deepEqual(second.ids, ["j1", "j3"]);

  const jobs = await loadJobs();
  const resolved = resolveSavedJobs(jobs, ["j1", "deleted-id", "j3"]);
  assert.deepEqual(resolved.map((j) => j.id), ["j1", "j3"]);

  const removed = removeSavedId(second.ids, "j1");
  assert.equal(removed.removed, true);
  assert.deepEqual(removed.ids, ["j3"]);

  const missingRemove = removeSavedId(removed.ids, "nope");
  assert.equal(missingRemove.removed, false);
  assert.deepEqual(missingRemove.ids, ["j3"]);
});

test("writeSavedIds persists deduplicated IDs to disk", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-write-"));
  const savedPath = join(dir, "saved.json");
  try {
    await writeSavedIds(["j2", "j2", "j5"], savedPath);
    assert.deepEqual(await loadSavedIds(savedPath), ["j2", "j5"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("API saves, lists, deduplicates, persists, and removes saved jobs", async () => {
  await withTempServer(async ({ baseUrl, savedPath }) => {
    // Initially empty.
    let res = await fetch(`${baseUrl}/api/saved`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);

    // Save a valid job.
    res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j2" }),
    });
    assert.equal(res.status, 201);
    const saved = await res.json();
    assert.equal(saved.id, "j2");
    assert.equal(saved.company, "Kite Learning");

    // Saving the same job again keeps a single copy.
    res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j2" }),
    });
    assert.equal(res.status, 200);

    // Save a second job.
    res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j6" }),
    });
    assert.equal(res.status, 201);

    // List contains both jobs, with j2 only once.
    res = await fetch(`${baseUrl}/api/saved`);
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).map((j) => j.id), ["j2", "j6"]);

    // Persistence check using a fresh server instance against the same JSON file.
    const restartedServer = createApp({ savedPath });
    await new Promise((resolve) => restartedServer.listen(0, resolve));
    try {
      const restartedUrl = `http://127.0.0.1:${restartedServer.address().port}`;
      const afterRestart = await fetch(`${restartedUrl}/api/saved`);
      assert.equal(afterRestart.status, 200);
      assert.deepEqual((await afterRestart.json()).map((j) => j.id), ["j2", "j6"]);
    } finally {
      restartedServer.closeAllConnections?.();
      await new Promise((resolve) => restartedServer.close(resolve));
    }

    // Remove a saved job.
    res = await fetch(`${baseUrl}/api/saved/j2`, { method: "DELETE" });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { removed: "j2" });

    // Removing again returns 404.
    res = await fetch(`${baseUrl}/api/saved/j2`, { method: "DELETE" });
    assert.equal(res.status, 404);
    assert.ok((await res.json()).error);

    // Only j6 remains.
    res = await fetch(`${baseUrl}/api/saved`);
    assert.deepEqual((await res.json()).map((j) => j.id), ["j6"]);
  });
});

test("API returns clear errors for unknown job IDs and bad requests", async () => {
  await withTempServer(async ({ baseUrl }) => {
    // Unknown job ID.
    let res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "does-not-exist" }),
    });
    assert.equal(res.status, 404);
    assert.match((await res.json()).error, /unknown job id/i);

    // Missing jobId.
    res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /jobId/i);

    // Malformed JSON.
    res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /valid JSON/i);

    // Saved list is still empty.
    res = await fetch(`${baseUrl}/api/saved`);
    assert.deepEqual(await res.json(), []);
  });
});
