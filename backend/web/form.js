"use strict";

// --- Constants ---
const REQUEST_TIMEOUT_MS = 120000;
const SCORE_ORDER = ["commit_history", "structure", "readme"];
const SCORE_LABELS = {
  commit_history: "Commit history",
  structure: "Structure",
  readme: "README",
};
const ERROR_TITLES = {
  422: "Please check your input",
  404: "GitHub profile or repository not found",
  503: "Service temporarily unavailable",
  504: "The review timed out",
  502: "Upstream service error",
};

// --- DOM references ---
const el = (id) => document.getElementById(id);
const form = el("review-form");
const usernameInput = el("username");
const jobInput = el("job-input");
const jobCount = el("job-count");
const submitBtn = el("submit-btn");
const submitSpinner = el("submit-spinner");
const submitLabel = el("submit-label");
const formStatus = el("form-status");

const loadingPanel = el("loading-panel");
const errorPanel = el("error-panel");
const emptyPanel = el("empty-panel");
const resultsPanel = el("results-panel");
const historyPanel = el("history-panel");
const historyList = el("history-list");

let isSubmitting = false;

// --- Small DOM & formatting helpers ---
function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const formatNum = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const scoreTone = (value, max) => (value / max >= 0.8 ? "good" : value / max >= 0.5 ? "mid" : "bad");

function safeHttpUrl(raw) {
  // Only allow http(s) links so values like javascript:... can never become clickable.
  try {
    const url = new URL(String(raw));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function scrollToPanel(panel) {
  if (typeof panel.scrollIntoView !== "function") return;
  const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  panel.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

// --- Validation ---
function validationMessage(input) {
  const value = input.value.trim();
  if (input === usernameInput) {
    if (!value) return "Enter your GitHub username.";
    if (value.length > 39 || !/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(value)) {
      return "Use a GitHub username of up to 39 letters, numbers, or single hyphens between words. Leave out the profile URL.";
    }
    return "";
  }
  if (!value) return "Enter a job title or job description.";
  return value.length > 3000 ? "Keep the job description within 3000 characters." : "";
}

function setFieldError(input, message) {
  const errorEl = el(input === usernameInput ? "username-error" : "job-error");
  errorEl.textContent = message;
  errorEl.hidden = !message;
  input.setAttribute("aria-invalid", String(Boolean(message)));
  return !message;
}

function updateCounter() {
  jobCount.textContent = `${jobInput.value.length} / 3000`;
}

// --- State panels ---
function hidePanels() {
  loadingPanel.hidden = errorPanel.hidden = emptyPanel.hidden = resultsPanel.hidden = true;
}

function setLoading(loading, targetUsername) {
  isSubmitting = loading;
  usernameInput.disabled = jobInput.disabled = submitBtn.disabled = loading;
  submitSpinner.hidden = !loading;
  submitLabel.textContent = loading ? "Reviewing…" : "Review my GitHub";
  form.setAttribute("aria-busy", String(loading));

  if (loading) {
    hidePanels();
    el("loading-username").textContent = targetUsername;
    loadingPanel.hidden = false;
    formStatus.textContent = `Reviewing ${targetUsername}. This usually takes 10 to 30 seconds.`;
  } else {
    loadingPanel.hidden = true;
  }
}

function showError(title, detail) {
  hidePanels();
  el("error-title").textContent = title;
  el("error-detail").textContent = detail;
  errorPanel.hidden = false;
  formStatus.textContent = `${title}. ${detail}`;
  scrollToPanel(errorPanel);
}

function showEmpty(data) {
  hidePanels();
  const title = data.repos_fetched === 0 ? "No eligible repositories found" : "No reviews generated";
  const detail =
    data.repos_fetched === 0
      ? `No public pinned or non-fork repositories were found for "${data.username}". Check the username spelling or visibility and try again.`
      : `Fetched ${plural(data.repos_fetched, "repository", "repositories")} and scored ${data.repos_scored}, but no repository reviews were returned.`;
  el("empty-title").textContent = title;
  el("empty-detail").textContent = detail;
  emptyPanel.hidden = false;
  formStatus.textContent = `${title}.`;
  scrollToPanel(emptyPanel);
}

// --- Safe API error parsing ---
function isValidResponse(data) {
  return (
    Boolean(data) &&
    typeof data === "object" &&
    typeof data.username === "string" &&
    Array.isArray(data.keywords) &&
    Number.isFinite(data.repos_fetched) &&
    Number.isFinite(data.repos_scored) &&
    Array.isArray(data.reviews)
  );
}

function extractErrorMessage(payload, status) {
  if (typeof payload?.detail === "string" && payload.detail.trim()) {
    return payload.detail.trim();
  }
  // FastAPI returns 422 errors as a list of { loc, msg } objects.
  if (Array.isArray(payload?.detail) && payload.detail.length > 0) {
    const parts = [];
    for (const item of payload.detail) {
      const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null;
      const msg = typeof item?.msg === "string" ? item.msg.trim() : "";
      if (!msg) continue;
      if (field === "username") setFieldError(usernameInput, msg);
      if (field === "job_input") setFieldError(jobInput, msg);
      parts.push(field ? `${field}: ${msg}` : msg);
    }
    if (parts.length > 0) return parts.join(" ");
  }
  if (status === 422) return "Enter a valid GitHub username and a job description between 1 and 3000 characters.";
  if (status === 404) return "Double-check the GitHub username and try again.";
  if (status === 503) return "GitHub or Groq is unavailable or rate limited right now. Please try again later.";
  if (status === 504) return "GitHub or Groq took too long to respond. Please try again.";
  return "Something went wrong while running the review. Please try again.";
}

// --- Safe Markdown-lite renderer (DOM nodes only, never HTML strings) ---
function appendInline(parent, text) {
  let cursor = 0;
  for (const match of text.matchAll(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
    if (match.index > cursor) {
      parent.appendChild(document.createTextNode(text.slice(cursor, match.index)));
    }
    const token = match[0];
    const isBold = token.startsWith("**");
    parent.appendChild(makeEl(isBold ? "strong" : "code", "", token.slice(isBold ? 2 : 1, isBold ? -2 : -1)));
    cursor = match.index + token.length;
  }
  if (cursor < text.length) {
    parent.appendChild(document.createTextNode(text.slice(cursor)));
  }
}

function headingText(line) {
  const md = line.match(/^#{1,4}\s+(.*)$/);
  if (md) return md[1].replace(/^\*\*(.*)\*\*$/, "$1");
  const bold = line.match(/^\*\*([^*]+)\*\*:?$/);
  if (bold && bold[1].length <= 80) return bold[1];
  const section = line.match(/^[1-3]\.\s+(?:what a recruiter|red flags|top\s+\d+\s+fixes).*$/i);
  return section && line.length <= 80 ? line : null;
}

function buildReviewBody(text) {
  const body = makeEl("div", "review-body");
  const raw = typeof text === "string" ? text.replace(/\r\n/g, "\n").trim() : "";
  if (!raw) {
    body.appendChild(makeEl("p", "review-paragraph", "No written review was returned for this repository."));
    return body;
  }

  let list = null;
  let listTag = null;
  const closeList = () => {
    if (list) body.appendChild(list);
    list = listTag = null;
  };
  const addListItem = (tag, content) => {
    if (listTag !== tag) {
      closeList();
      list = makeEl(tag, "review-list");
      listTag = tag;
    }
    const li = makeEl("li");
    appendInline(li, content);
    list.appendChild(li);
  };

  for (const rawLine of raw.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    const heading = headingText(line);
    if (heading) {
      closeList();
      const h4 = makeEl("h4", "review-heading");
      appendInline(h4, heading);
      body.appendChild(h4);
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      addListItem("ul", bullet[1]);
      continue;
    }
    const numbered = line.match(/^\d+\.\s+(.*)$/);
    if (numbered) {
      addListItem("ol", numbered[1]);
      continue;
    }
    closeList();
    const p = makeEl("p", "review-paragraph");
    appendInline(p, line);
    body.appendChild(p);
  }
  closeList();
  return body;
}

// --- Result cards ---
function buildScoreGrid(scores) {
  const grid = makeEl("div", "score-grid");
  if (!scores || typeof scores !== "object") return grid;

  const keys = [
    ...SCORE_ORDER.filter((k) => Object.hasOwn(scores, k)),
    ...Object.keys(scores).filter((k) => !SCORE_ORDER.includes(k)),
  ];
  for (const key of keys) {
    if (!Number.isFinite(scores[key])) continue;
    const labelText = Object.hasOwn(SCORE_LABELS, key) ? SCORE_LABELS[key] : key.replace(/_/g, " ");
    const clamped = Math.max(0, Math.min(10, scores[key]));
    const tone = scoreTone(clamped, 10);

    const top = makeEl("div", "score-top");
    top.append(makeEl("span", "score-label", labelText), makeEl("span", "score-value", `${formatNum(scores[key])} / 10`));

    const track = makeEl("div", "score-track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${labelText} score`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "10");
    track.setAttribute("aria-valuenow", formatNum(clamped));

    const fill = makeEl("div", `score-fill fill-${tone}`);
    fill.style.width = `${clamped * 10}%`;
    track.appendChild(fill);

    const item = makeEl("div", "score-item");
    item.append(top, track);
    grid.appendChild(item);
  }
  return grid;
}

function buildRepoCard(repo) {
  const card = makeEl("article", "repo-card");
  const header = makeEl("div", "repo-header");
  const heading = makeEl("div", "repo-heading");
  const title = makeEl("h3", "repo-name");
  const name = typeof repo.name === "string" && repo.name.trim() ? repo.name.trim() : "Repository";
  const url = safeHttpUrl(repo.url);

  const makeLink = (href, text) => {
    const a = makeEl("a", "", text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  };
  title.appendChild(url ? makeLink(url, name) : document.createTextNode(name));

  const meta = makeEl("div", "repo-meta");
  if (Number.isFinite(repo.relevance)) {
    meta.appendChild(makeEl("span", "", `Relevance: ${repo.relevance.toFixed(2)}`));
  }
  if (url) {
    if (meta.childNodes.length) {
      const dot = makeEl("span", "", "·");
      dot.setAttribute("aria-hidden", "true");
      meta.appendChild(dot);
    }
    meta.appendChild(makeLink(url, "View on GitHub"));
  }
  heading.append(title, meta);

  const total = Number.isFinite(repo.total) ? repo.total : 0;
  header.append(heading, makeEl("div", `total-badge tone-${scoreTone(total, 30)}`, `${formatNum(total)} / 30`));
  card.appendChild(header);

  const grid = buildScoreGrid(repo.scores);
  if (grid.childNodes.length) card.appendChild(grid);
  card.appendChild(buildReviewBody(repo.review));
  return card;
}

function renderResults(data) {
  hidePanels();
  el("results-username").textContent = data.username;
  el("results-counts").textContent = [
    `${plural(data.repos_fetched, "repo", "repos")} fetched`,
    `${data.repos_scored} scored`,
    `${data.reviews.length} reviewed`,
  ].join(" · ");

  const keywordsList = el("keywords-list");
  keywordsList.textContent = "";
  const keywords = data.keywords.filter((k) => typeof k === "string" && k.trim());
  for (const kw of keywords) keywordsList.appendChild(makeEl("li", "chip", kw.trim()));
  el("keywords-block").hidden = keywords.length === 0;

  const reviewsList = el("reviews-list");
  reviewsList.textContent = "";
  for (const repo of data.reviews) {
    if (repo && typeof repo === "object") reviewsList.appendChild(buildRepoCard(repo));
  }

  resultsPanel.hidden = false;
  formStatus.textContent = `Review complete for ${data.username}. Showing ${plural(data.reviews.length, "repository review", "repository reviews")}.`;
  scrollToPanel(resultsPanel);
}

// --- Submit flow ---
async function submitReview() {
  if (isSubmitting) return;

  // 1. Trim and validate before making a network call.
  usernameInput.value = usernameInput.value.trim();
  jobInput.value = jobInput.value.trim();
  updateCounter();

  const userOk = setFieldError(usernameInput, validationMessage(usernameInput));
  const jobOk = setFieldError(jobInput, validationMessage(jobInput));
  if (!userOk || !jobOk) {
    (userOk ? jobInput : usernameInput).focus();
    return;
  }

  // 2. Call POST /review with a client-side timeout.
  const targetUser = usernameInput.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  setLoading(true, targetUser);

  try {
    const response = await fetch("/review", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username: targetUser, job_input: jobInput.value }),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null);

    // 3. Route the response to error, empty, or results view.
    if (!response.ok) {
      showError(ERROR_TITLES[response.status] || "Could not complete the review", extractErrorMessage(payload, response.status));
      return;
    }
    if (!isValidResponse(payload)) {
      showError("Unexpected server response", "RecruiterEye returned data in an unexpected format. Please try again.");
      return;
    }
    if (payload.repos_fetched === 0 || payload.reviews.length === 0) {
      showEmpty(payload);
      return;
    }
    renderResults(payload);
    void loadHistory();
  } catch (err) {
    if (err?.name === "AbortError") {
      showError("The review timed out", "The request took longer than expected. Please try again.");
    } else {
      showError("Connection error", "Could not reach the RecruiterEye server. Make sure it is running and try again.");
    }
  } finally {
    clearTimeout(timer);
    setLoading(false, targetUser);
  }
}

// --- Event wiring ---
for (const input of [usernameInput, jobInput]) {
  input.addEventListener("blur", () => setFieldError(input, validationMessage(input)));
  input.addEventListener("input", () => {
    formStatus.textContent = "";
    if (input.getAttribute("aria-invalid") === "true") setFieldError(input, validationMessage(input));
  });
}

jobInput.addEventListener("input", updateCounter);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  void submitReview();
});
el("retry-btn").addEventListener("click", () => void submitReview());
el("edit-btn").addEventListener("click", () => {
  errorPanel.hidden = true;
  usernameInput.focus();
});
el("empty-reset-btn").addEventListener("click", () => {
  emptyPanel.hidden = true;
  usernameInput.value = "";
  setFieldError(usernameInput, "");
  usernameInput.focus();
});
el("new-review-btn").addEventListener("click", () => {
  resultsPanel.hidden = true;
  formStatus.textContent = "";
  usernameInput.focus();
  usernameInput.select();
});

// --- Saved review history (SQLite) ---
async function openSavedReview(item) {
  if (isSubmitting) return;
  try {
    const response = await fetch(`/reviews/${item.id}`);
    const payload = await response.json().catch(() => null);
    if (!response.ok || !isValidResponse(payload)) {
      showError("Could not open saved review", "The saved review could not be loaded. Please try again.");
      return;
    }
    usernameInput.value = item.username;
    jobInput.value = item.job_input;
    setFieldError(usernameInput, "");
    setFieldError(jobInput, "");
    updateCounter();
    renderResults(payload);
  } catch {
    showError("Connection error", "Could not reach the RecruiterEye server to load the saved review.");
  }
}

async function loadHistory() {
  if (!historyPanel || !historyList) return;
  try {
    const response = await fetch("/reviews");
    const items = response.ok ? await response.json().catch(() => null) : null;
    if (!Array.isArray(items) || items.length === 0) {
      historyPanel.hidden = true;
      return;
    }

    historyList.textContent = "";
    for (const item of items) {
      const li = makeEl("li");
      const btn = makeEl("button", "history-btn");
      btn.type = "button";

      const main = makeEl("span", "history-main");
      const shortJob = item.job_input.length > 60 ? `${item.job_input.slice(0, 60)}…` : item.job_input;
      main.append(makeEl("span", "history-user", item.username), makeEl("span", "history-job", shortJob));

      const meta = makeEl("span", "history-meta", plural(item.review_count, "review", "reviews"));
      btn.append(main, meta);
      btn.addEventListener("click", () => void openSavedReview(item));

      li.appendChild(btn);
      historyList.appendChild(li);
    }
    historyPanel.hidden = false;
  } catch {
    historyPanel.hidden = true;
  }
}

updateCounter();
void loadHistory();
