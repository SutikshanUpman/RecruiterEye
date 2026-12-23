"use strict";

// Page 3 (/history): Live searchable SQLite archive of saved reviews.
const { el, makeEl, plural, isValidResponse, animateNumber, buildRepoCard, animateBars } = RE_UI;

const searchInput = el("history-search");
const historyList = el("history-list");
const historyEmpty = el("history-empty");
const historyEmptyMsg = el("history-empty-msg");
const viewerPanel = el("viewer-panel");

let allItems = [];
let activeId = null;
let viewerData = null;
let viewerKeyword = "";

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

function renderViewerCards() {
  const container = el("viewer-reviews-list");
  container.textContent = "";
  for (const repo of viewerData.reviews) {
    if (repo && typeof repo === "object") container.appendChild(buildRepoCard(repo, viewerKeyword));
  }
  animateBars(container);
}

async function openSaved(item) {
  try {
    const response = await fetch(`/reviews/${item.id}`);
    const payload = await response.json().catch(() => null);
    if (!response.ok || !isValidResponse(payload)) {
      historyEmptyMsg.textContent = "Could not load that saved review. Try refreshing the page.";
      historyEmpty.hidden = false;
      return;
    }

    activeId = item.id;
    viewerData = payload;
    viewerKeyword = "";
    renderList();

    el("viewer-username").textContent = payload.username;
    el("viewer-counts").textContent = [
      `${plural(payload.repos_fetched, "repo", "repos")} fetched`,
      `${payload.repos_scored} scored`,
      `${payload.reviews.length} reviewed`,
    ].join(" · ");

    const params = new URLSearchParams({ username: item.username, job_input: item.job_input });
    el("rerun-link").href = `/?${params.toString()}`;

    const kwList = el("viewer-keywords-list");
    kwList.textContent = "";
    const keywords = payload.keywords.filter((k) => typeof k === "string" && k.trim());
    for (const kw of keywords) {
      const cleanKw = kw.trim();
      const li = makeEl("li");
      const chip = makeEl("button", "chip-btn", cleanKw);
      chip.type = "button";
      chip.setAttribute("aria-pressed", "false");
      chip.addEventListener("click", () => {
        viewerKeyword = viewerKeyword === cleanKw ? "" : cleanKw;
        for (const other of kwList.querySelectorAll?.(".chip-btn") || []) {
          const active = other.textContent === viewerKeyword;
          other.classList.toggle("selected", active);
          other.setAttribute("aria-pressed", String(active));
        }
        renderViewerCards();
      });
      li.appendChild(chip);
      kwList.appendChild(li);
    }
    el("viewer-keywords-block").hidden = keywords.length === 0;

    renderViewerCards();
    viewerPanel.hidden = false;
    if (typeof viewerPanel.scrollIntoView === "function") {
      viewerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch {
    historyEmptyMsg.textContent = "Connection error while loading the saved review.";
    historyEmpty.hidden = false;
  }
}

function renderList() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = allItems.filter(
    (item) =>
      !query ||
      item.username.toLowerCase().includes(query) ||
      item.job_input.toLowerCase().includes(query)
  );

  historyList.textContent = "";
  if (filtered.length === 0) {
    historyEmptyMsg.textContent = allItems.length === 0
      ? "No saved reviews yet. Run your first review to see it here."
      : `No saved reviews match "${searchInput.value.trim()}".`;
    historyEmpty.hidden = false;
    return;
  }
  historyEmpty.hidden = true;

  for (const item of filtered) {
    const li = makeEl("li");
    const btn = makeEl("button", `history-btn${item.id === activeId ? " active" : ""}`);
    btn.type = "button";

    const main = makeEl("span", "history-main");
    const shortJob = item.job_input.length > 80 ? `${item.job_input.slice(0, 80)}…` : item.job_input;
    main.append(makeEl("span", "history-user", item.username), makeEl("span", "history-job", shortJob));

    const dateStr = formatDate(item.created_at);
    const metaLabel = [plural(item.review_count, "review", "reviews"), dateStr].filter(Boolean).join(" · ");
    btn.append(main, makeEl("span", "history-meta", metaLabel));
    btn.addEventListener("click", () => void openSaved(item));

    li.appendChild(btn);
    historyList.appendChild(li);
  }
}

async function loadArchive() {
  try {
    const response = await fetch("/reviews");
    const items = response.ok ? await response.json().catch(() => null) : null;
    allItems = Array.isArray(items) ? items : [];
  } catch {
    allItems = [];
  }

  // Stats strip count-up animation se update hota hai.
  animateNumber(el("stat-runs"), allItems.length);
  animateNumber(el("stat-profiles"), new Set(allItems.map((i) => i.username.toLowerCase())).size);
  animateNumber(el("stat-repos"), allItems.reduce((sum, i) => sum + (Number(i.review_count) || 0), 0));

  renderList();
}

searchInput.addEventListener("input", renderList);
el("close-viewer-btn").addEventListener("click", () => {
  viewerPanel.hidden = true;
  activeId = null;
  renderList();
});

void loadArchive();
