"use strict";

// Shared helpers for all 3 pages (Review, How it works, History).
// Sirf DOM nodes aur textContent use hota hai — raw HTML strings kabhi nahi.
const RE_UI = (() => {
  const SCORE_ORDER = ["commit_history", "structure", "readme"];
  const SCORE_LABELS = {
    commit_history: "Commit history",
    structure: "Structure",
    readme: "README",
  };

  const el = (id) => document.getElementById(id);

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
    // Sirf http/https links allow karo taaki javascript:... clickable na ban sake.
    try {
      const url = new URL(String(raw));
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
      return null;
    }
  }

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

  function animateNumber(node, target, suffix = "") {
    if (!Number.isFinite(target)) {
      node.textContent = `0${suffix}`;
      return;
    }
    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (reduced || typeof requestAnimationFrame !== "function") {
      node.textContent = `${formatNum(target)}${suffix}`;
      return;
    }
    const start = performance.now();
    const duration = 650;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const value = target * eased;
      node.textContent = `${Number.isInteger(target) ? Math.round(value) : value.toFixed(1)}${suffix}`;
      if (p < 1) requestAnimationFrame(tick);
      else node.textContent = `${formatNum(target)}${suffix}`;
    };
    requestAnimationFrame(tick);
  }

  function appendHighlightedText(parent, text, keyword) {
    if (!keyword) {
      parent.appendChild(document.createTextNode(text));
      return;
    }
    const lowerText = text.toLowerCase();
    const lowerKey = keyword.toLowerCase();
    let idx = 0;
    let found = lowerText.indexOf(lowerKey, idx);
    while (found !== -1) {
      if (found > idx) parent.appendChild(document.createTextNode(text.slice(idx, found)));
      parent.appendChild(makeEl("mark", "kw-hit", text.slice(found, found + keyword.length)));
      idx = found + keyword.length;
      found = lowerText.indexOf(lowerKey, idx);
    }
    if (idx < text.length) parent.appendChild(document.createTextNode(text.slice(idx)));
  }

  function appendInline(parent, text, keyword) {
    let cursor = 0;
    for (const match of text.matchAll(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
      if (match.index > cursor) appendHighlightedText(parent, text.slice(cursor, match.index), keyword);
      const token = match[0];
      const isBold = token.startsWith("**");
      const node = makeEl(isBold ? "strong" : "code");
      appendHighlightedText(node, token.slice(isBold ? 2 : 1, isBold ? -2 : -1), keyword);
      parent.appendChild(node);
      cursor = match.index + token.length;
    }
    if (cursor < text.length) appendHighlightedText(parent, text.slice(cursor), keyword);
  }

  function headingText(line) {
    const md = line.match(/^#{1,4}\s+(.*)$/);
    if (md) return md[1].replace(/^\*\*(.*)\*\*$/, "$1");
    const bold = line.match(/^\*\*([^*]+)\*\*:?$/);
    if (bold && bold[1].length <= 80) return bold[1];
    const section = line.match(/^[1-3]\.\s+(?:what a recruiter|red flags|top\s+\d+\s+fixes).*$/i);
    return section && line.length <= 80 ? line : null;
  }

  function buildReviewBody(text, keyword = "") {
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
      appendInline(li, content, keyword);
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
        appendInline(h4, heading, keyword);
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
      appendInline(p, line, keyword);
      body.appendChild(p);
    }
    closeList();
    return body;
  }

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
      fill.dataset.targetWidth = `${clamped * 10}%`;
      track.appendChild(fill);

      const item = makeEl("div", "score-item");
      item.append(top, track);
      grid.appendChild(item);
    }
    return grid;
  }

  function makeCopyButton(textToCopy) {
    const btn = makeEl("button", "btn-secondary btn-compact", "Copy");
    btn.type = "button";
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(textToCopy);
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = "Copy"; }, 1600);
      } catch {
        btn.textContent = "Copy failed";
        setTimeout(() => { btn.textContent = "Copy"; }, 1600);
      }
    });
    return btn;
  }

  function buildRepoCard(repo, highlightKeyword = "") {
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
    if (Number.isFinite(repo.relevance)) meta.appendChild(makeEl("span", "", `Relevance: ${repo.relevance.toFixed(2)}`));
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
    const badge = makeEl("div", `total-badge tone-${scoreTone(total, 30)}`);
    animateNumber(badge, total, " / 30");

    const badgeGroup = makeEl("div", "repo-badge-group");
    badgeGroup.append(badge, makeCopyButton(`${name} (${formatNum(total)}/30)\n\n${repo.review || ""}`));
    header.append(heading, badgeGroup);
    card.appendChild(header);

    const grid = buildScoreGrid(repo.scores);
    if (grid.childNodes.length) card.appendChild(grid);
    card.appendChild(buildReviewBody(repo.review, highlightKeyword));
    return card;
  }

  function animateBars(root) {
    const fills = root.querySelectorAll ? root.querySelectorAll(".score-fill[data-target-width]") : [];
    const apply = () => {
      for (const fill of fills) fill.style.width = fill.dataset.targetWidth;
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(apply));
    } else {
      apply();
    }
  }

  function initChrome() {
    // Scroll hone pe header pe halka shadow lagta hai aur reveal cards animate hote hain.
    const header = document.querySelector?.(".site-header");
    if (header && typeof window.addEventListener === "function") {
      const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 8);
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
    if (typeof IntersectionObserver !== "undefined" && typeof document.querySelectorAll === "function") {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("visible");
              observer.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.14 }
      );
      for (const node of document.querySelectorAll(".reveal")) observer.observe(node);
    } else if (typeof document.querySelectorAll === "function") {
      for (const node of document.querySelectorAll(".reveal")) node.classList.add("visible");
    }

    // Desktop mouse movement pe floating side cards halka parallax follow karte hain.
    const floaters = document.querySelectorAll ? Array.from(document.querySelectorAll(".floater[data-depth]")) : [];
    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (floaters.length && !reduced && typeof window.addEventListener === "function") {
      window.addEventListener(
        "mousemove",
        (event) => {
          const nx = event.clientX / (window.innerWidth || 1) - 0.5;
          const ny = event.clientY / (window.innerHeight || 1) - 0.5;
          for (const node of floaters) {
            const depth = Number(node.dataset.depth) || 12;
            node.style.transform = `translate3d(${(nx * depth).toFixed(1)}px, ${(ny * depth).toFixed(1)}px, 0)`;
          }
        },
        { passive: true }
      );
    }
  }

  return {
    el,
    makeEl,
    plural,
    formatNum,
    scoreTone,
    safeHttpUrl,
    isValidResponse,
    animateNumber,
    buildRepoCard,
    animateBars,
    initChrome,
  };
})();

RE_UI.initChrome();
