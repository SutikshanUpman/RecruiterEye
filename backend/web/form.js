"use strict";

// Page 1 (/): Interactive Review Workspace logic.
const REQUEST_TIMEOUT_MS = 120000;
const ERROR_TITLES = {
  422: "Please check your input",
  404: "GitHub profile or repository not found",
  503: "Service temporarily unavailable",
  504: "The review timed out",
  502: "Upstream service error",
};

const { el, makeEl, plural, isValidResponse, buildRepoCard, animateBars } = RE_UI;

const form = el("review-form");
const usernameInput = el("username");
const jobInput = el("job-input");
const jobCount = el("job-count");
const charFill = el("char-fill");
const submitBtn = el("submit-btn");
const submitSpinner = el("submit-spinner");
const submitLabel = el("submit-label");
const submitArrow = el("submit-arrow");
const formStatus = el("form-status");

const loadingPanel = el("loading-panel");
const errorPanel = el("error-panel");
const emptyPanel = el("empty-panel");
const resultsPanel = el("results-panel");
const stepperNodes = Array.from(document.querySelectorAll?.(".pipe-step") || []);

let isSubmitting = false;
let stepTimer = null;
let lastPayload = null;
let selectedKeyword = "";

function scrollToPanel(panel) {
  if (typeof panel?.scrollIntoView !== "function") return;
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
  const len = jobInput.value.length;
  jobCount.textContent = `${len} / 3000`;
  if (charFill) {
    charFill.style.width = `${Math.min(100, (len / 3000) * 100)}%`;
    charFill.classList.toggle("near-limit", len > 2600);
  }
}

// --- Animated 5-stage pipeline stepper ---
function setStepperStage(activeIdx) {
  stepperNodes.forEach((node, idx) => {
    node.classList.toggle("done", idx < activeIdx);
    node.classList.toggle("active", idx === activeIdx);
  });
}

function startStepper() {
  let stage = 0;
  setStepperStage(0);
  clearInterval(stepTimer);
  // Real API ek hi response deta hai, isliye stages visual progress dikhate hain.
  stepTimer = setInterval(() => {
    stage = Math.min(4, stage + 1);
    setStepperStage(stage);
  }, 3200);
}

function stopStepper() {
  clearInterval(stepTimer);
  stepTimer = null;
}

// --- State panels ---
function hidePanels() {
  loadingPanel.hidden = errorPanel.hidden = emptyPanel.hidden = resultsPanel.hidden = true;
}

function setLoading(loading, targetUsername) {
  isSubmitting = loading;
  usernameInput.disabled = jobInput.disabled = submitBtn.disabled = loading;
  submitSpinner.hidden = !loading;
  if (submitArrow) submitArrow.hidden = loading;
  submitLabel.textContent = loading ? "Reviewing…" : "Review my GitHub";
  form.setAttribute("aria-busy", String(loading));

  if (loading) {
    hidePanels();
    el("loading-username").textContent = targetUsername;
    loadingPanel.hidden = false;
    startStepper();
    formStatus.textContent = `Reviewing ${targetUsername}. Running the 5-step pipeline.`;
  } else {
    stopStepper();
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
      ? `No public pinned or non-fork repositories were found for "${data.username}". Check spelling or visibility and try again.`
      : `Fetched ${plural(data.repos_fetched, "repository", "repositories")} and scored ${data.repos_scored}, but no reviews were returned.`;
  el("empty-title").textContent = title;
  el("empty-detail").textContent = detail;
  emptyPanel.hidden = false;
  formStatus.textContent = `${title}.`;
  scrollToPanel(emptyPanel);
}

// --- API error extraction ---
function extractErrorMessage(payload, status) {
  if (typeof payload?.detail === "string" && payload.detail.trim()) return payload.detail.trim();
  // FastAPI 422 errors array ke form mein bhejta hai: [{ loc, msg }].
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

// --- Results + interactive keyword highlighting ---
function renderCards(data) {
  const reviewsList = el("reviews-list");
  reviewsList.textContent = "";
  for (const repo of data.reviews) {
    if (repo && typeof repo === "object") reviewsList.appendChild(buildRepoCard(repo, selectedKeyword));
  }
  animateBars(reviewsList);
}

function renderResults(data) {
  hidePanels();
  lastPayload = data;
  selectedKeyword = "";

  el("results-username").textContent = data.username;
  el("results-counts").textContent = [
    `${plural(data.repos_fetched, "repo", "repos")} fetched`,
    `${data.repos_scored} scored`,
    `${data.reviews.length} reviewed`,
  ].join(" · ");

  const keywordsList = el("keywords-list");
  keywordsList.textContent = "";
  const keywords = data.keywords.filter((k) => typeof k === "string" && k.trim());
  for (const kw of keywords) {
    const cleanKw = kw.trim();
    const li = makeEl("li");
    const chip = makeEl("button", "chip-btn", cleanKw);
    chip.type = "button";
    chip.setAttribute("aria-pressed", "false");
    chip.addEventListener("click", () => {
      // Ek keyword chip dobara dabane pe highlight clear ho jata hai.
      selectedKeyword = selectedKeyword === cleanKw ? "" : cleanKw;
      for (const other of keywordsList.querySelectorAll?.(".chip-btn") || []) {
        const active = other.textContent === selectedKeyword;
        other.classList.toggle("selected", active);
        other.setAttribute("aria-pressed", String(active));
      }
      renderCards(lastPayload);
    });
    li.appendChild(chip);
    keywordsList.appendChild(li);
  }
  el("keywords-block").hidden = keywords.length === 0;

  renderCards(data);
  resultsPanel.hidden = false;
  formStatus.textContent = `Review complete for ${data.username}. Showing ${plural(data.reviews.length, "repository review", "repository reviews")}.`;
  scrollToPanel(resultsPanel);
}

// --- Submit flow ---
async function submitReview() {
  if (isSubmitting) return;

  // 1. Request se pehle trim aur client-side validation check karo.
  usernameInput.value = usernameInput.value.trim();
  jobInput.value = jobInput.value.trim();
  updateCounter();

  const userOk = setFieldError(usernameInput, validationMessage(usernameInput));
  const jobOk = setFieldError(jobInput, validationMessage(jobInput));
  if (!userOk || !jobOk) {
    (userOk ? jobInput : usernameInput).focus();
    return;
  }

  // 2. AbortController timeout ke saath POST /review call karo taaki UI hang na ho.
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

    // 3. Response ke hisaab se error, empty ya results card dikhao.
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
    setStepperStage(5);
    renderResults(payload);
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

for (const preset of document.querySelectorAll?.(".preset-chip") || []) {
  preset.addEventListener("click", () => {
    usernameInput.value = preset.dataset.user || "";
    jobInput.value = preset.dataset.job || "";
    setFieldError(usernameInput, "");
    setFieldError(jobInput, "");
    updateCounter();
    usernameInput.focus();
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

// History page ke "Re-run" button se query params pre-fill karo.
if (typeof URLSearchParams === "function" && window.location?.search) {
  const params = new URLSearchParams(window.location.search);
  const preUser = params.get("username");
  const preJob = params.get("job_input");
  if (preUser) usernameInput.value = preUser;
  if (preJob) jobInput.value = preJob;
}

updateCounter();
