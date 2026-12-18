# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /api/saved` lists saved jobs, `POST /api/saved` saves a job, `DELETE /api/saved/:jobId` removes a saved job, and `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: reading, writing, and updating saved job IDs in `saved.json`.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## What I built

Added saved jobs so students can bookmark roles and keep them across page reloads and server restarts:

- **Backend API (`server.js`, `lib/saved.js`)**
  - `GET /api/saved` returns the full job objects for saved jobs, in the order they were saved.
  - `POST /api/saved` accepts `{ "jobId": "..." }`, validates the JSON body and job ID, returns `400` for bad input, `404` for an unknown job ID, `201` when newly saved, and `200` without duplicating if already saved.
  - `DELETE /api/saved/:jobId` removes a saved job and returns `404` if it isn't in the saved list.
  - Saves are persisted to `saved.json` using atomic write-and-rename, and mutations are serialized through a simple promise queue so rapid concurrent requests don't overwrite each other.
- **Frontend (`public/index.html`, `public/app.js`)**
  - Added a **Save** button on each job card (switches to a disabled **Saved** state once saved).
  - Added a **Saved jobs** section on the same page with a count badge, empty state message, and a **Remove** button on each saved job.
  - Added a visible error banner if any API call fails.
- **Tests (`test/saved.test.js`)**
  - Unit tests for `lib/saved.js` (missing file handling, deduplication, removal, stale ID filtering, disk writes).
  - API integration tests using an isolated temp directory (initial empty list, save, duplicate save, persistence across a fresh server instance, remove, unknown job ID `404`, missing `jobId` `400`, malformed JSON `400`).

### One decision I made and why

I stored only an array of **job IDs** in `saved.json` (instead of copying full job objects) and joined them with `jobs.json` on `GET /api/saved`. That way, if a job's title, location, or stipend changes in `jobs.json`, the saved list stays up to date automatically, and any removed job ID is skipped cleanly instead of causing a crash.

### What I would do next

- Add per-user saved lists (e.g. via a lightweight session cookie or auth) so different students don't share one global `saved.json`.
- Move storage to SQLite if the job board grows beyond a small demo, and add a CI workflow to run `npm test` on every push.

### Tool disclosure

I used AI tools while building this project. Here is what I used and for what:


**Tools used**
- Gemini: For /api/saved routes in server.js and intial public/ index.html and app.js.
- Claude : for color suggstions as well as animation suggestions


**What I did myself**
- Written the lib/saved.js and test/saved.test.js fully 
- Enhanced the index.html code with the colours suggested by claude while writting the whole code my self 
- I read, ran and understood all the code before submitting it, and I can explain any part of it.

**Not used**
- No external libraries were added: the project has no dependencies and no `node_modules`.
