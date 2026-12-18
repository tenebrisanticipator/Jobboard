const jobsList = document.getElementById("jobs");
const jobsEmpty = document.getElementById("jobs-empty");
const savedList = document.getElementById("saved-jobs");
const savedEmpty = document.getElementById("saved-empty");
const savedCount = document.getElementById("saved-count");
const errorBanner = document.getElementById("error");
const search = document.getElementById("search");

let currentJobs = [];
let savedJobs = [];

function showError(message = "") {
  errorBanner.textContent = message;
  errorBanner.classList.toggle("hidden", !message);
}

function createJobInfo(job) {
  const info = document.createElement("div");
  info.className = "job-info";

  const title = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = job.title;
  title.append(strong, ` at ${job.company}`);

  const meta = document.createElement("div");
  meta.className = "job-meta";
  meta.textContent = `${job.location} · Rs ${job.stipend.toLocaleString("en-IN")} a month`;

  info.append(title, meta);
  return info;
}

function renderJobs() {
  const savedIds = new Set(savedJobs.map((j) => j.id));
  jobsList.innerHTML = "";
  jobsEmpty.classList.toggle("hidden", currentJobs.length > 0);

  for (const job of currentJobs) {
    const li = document.createElement("li");
    const isSaved = savedIds.has(job.id);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "save-btn";
    button.textContent = isSaved ? "Saved" : "Save";
    button.disabled = isSaved;
    button.setAttribute("aria-label", isSaved ? `${job.title} is saved` : `Save ${job.title}`);
    button.addEventListener("click", () => saveJob(job.id));

    li.append(createJobInfo(job), button);
    jobsList.append(li);
  }
}

function renderSaved() {
  savedList.innerHTML = "";
  savedCount.textContent = String(savedJobs.length);
  savedEmpty.classList.toggle("hidden", savedJobs.length > 0);

  for (const job of savedJobs) {
    const li = document.createElement("li");

    const button = document.createElement("button");
    button.type = "button";
    button.className = "remove-btn";
    button.textContent = "Remove";
    button.setAttribute("aria-label", `Remove ${job.title} from saved jobs`);
    button.addEventListener("click", () => removeJob(job.id));

    li.append(createJobInfo(job), button);
    savedList.append(li);
  }
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadSaved() {
  savedJobs = await fetchJson("/api/saved");
  renderSaved();
  renderJobs();
}

async function showJobs(query = "") {
  currentJobs = await fetchJson(`/api/jobs?q=${encodeURIComponent(query)}`);
  renderJobs();
}

async function saveJob(jobId) {
  showError("");
  try {
    await fetchJson("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    await loadSaved();
  } catch (err) {
    showError(err.message);
  }
}

async function removeJob(jobId) {
  showError("");
  try {
    await fetchJson(`/api/saved/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
    });
    await loadSaved();
  } catch (err) {
    showError(err.message);
  }
}

search.addEventListener("input", () => {
  showError("");
  showJobs(search.value).catch((err) => showError(err.message));
});

async function init() {
  try {
    await Promise.all([showJobs(), loadSaved()]);
  } catch (err) {
    showError(err.message);
  }
}

init();
