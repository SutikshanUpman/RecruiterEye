"use strict";

// Page 2 (/how-it-works): Interactive pipeline stage explorer + cost lab.
const STAGES = [
  {
    title: "01 · Fetch GitHub Profile",
    meta: ["backend/github_api/fetch.py", "GraphQL + REST", "30 commits cap", "1 repo fetch / repo"],
    desc: "Pulls your owned pinned repositories first via GitHub GraphQL (case-insensitive owner check), or falls back to non-fork public repos if none are pinned. Fetches each PyGithub repo object once and reuses it across README, file tree, and commits. Missing READMEs (404) and empty repos (409) become blank data instead of crashing.",
  },
  {
    title: "02 · Extract Job Keywords",
    meta: ["backend/agent/keywords.py", "openai/gpt-oss-20b", "1–15 skills", "~0.92s measured"],
    desc: "Turns the target role or job description into a clean, lowercase, deduplicated list of 1–15 technical keywords. Rejects blank or oversized responses with a safe 502 error so bad model output never corrupts downstream ranking.",
  },
  {
    title: "03 · TF-IDF Filter",
    meta: ["backend/agent/filter.py", "scikit-learn", "0 LLM tokens", "Top 4 kept"],
    desc: "Combines each repo's name, README, and file paths into a single document and computes TF-IDF cosine similarity against the extracted keywords. Keeps only the top 4 repos for LLM scoring — guarding against empty vocabularies when only stop words remain.",
  },
  {
    title: "04 · Score Presentation",
    meta: ["backend/agent/scorer.py", "openai/gpt-oss-20b", "1–10 × 3 (total /30)", "~0.73s/call avg"],
    desc: "Asks the fast 20b model to rate commit_history, structure, and readme as strict integers from 1 to 10. Rejects booleans (since bool subclasses int in Python), strings, missing/extra keys, and invalid JSON.",
  },
  {
    title: "05 · Rank & Deep Review",
    meta: ["backend/agent/reviewer.py", "openai/gpt-oss-120b", "Top 2 repos", "3 files × 2,000 chars"],
    desc: "Selects the top 2 repos using 60% quality score + 40% normalized relevance. Skips test directories, configs, minified bundles, and boilerplate to prefer real entry points, appends explicit truncation markers past 2,000 chars, and asks the 120b model for a structured 3-part review under 250 words.",
  },
];

// Real measured costs per 1,000 runs from SutikshanUpman's 6 pinned repos (23 Dec 2026).
const COST_PER_1000 = {
  ours: 3.55,
  single: 4.58,
  raw: 8.25,
};

const { el, makeEl } = RE_UI;

function showStage(index) {
  const stage = STAGES[index];
  if (!stage) return;
  el("stage-title").textContent = stage.title;
  el("stage-desc").textContent = stage.desc;

  const meta = el("stage-meta");
  meta.textContent = "";
  for (const badge of stage.meta) meta.appendChild(makeEl("span", "meta-pill", badge));

  for (const tab of document.querySelectorAll?.(".stage-tab") || []) {
    const active = Number(tab.dataset.stage) === index;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  }
}

for (const tab of document.querySelectorAll?.(".stage-tab") || []) {
  tab.addEventListener("click", () => showStage(Number(tab.dataset.stage)));
}

const slider = el("runs-slider");
function updateCostLab() {
  const runs = Number(slider.value) || 1000;
  const factor = runs / 1000;
  const ours = COST_PER_1000.ours * factor;
  const single = COST_PER_1000.single * factor;
  const raw = COST_PER_1000.raw * factor;

  el("runs-readout").textContent = `${runs.toLocaleString()} runs`;
  el("cost-ours").textContent = `$${ours.toFixed(2)}`;
  el("cost-single").textContent = `$${single.toFixed(2)}`;
  el("cost-raw").textContent = `$${raw.toFixed(2)}+`;

  // Bars hamesha raw baseline ke relative scale hote hain taaki visual gap clear dikhe.
  el("bar-ours").style.width = `${(ours / raw) * 100}%`;
  el("bar-single").style.width = `${(single / raw) * 100}%`;
  el("bar-raw").style.width = "100%";

  el("lab-savings").textContent =
    `At ${runs.toLocaleString()} runs on paid rates, the 2-model funnel saves $${(single - ours).toFixed(2)} vs. 120b-only (-22.5%) and at least $${(raw - ours).toFixed(2)} vs. raw 6-repo metadata (before reading any source code).`;
}

if (slider) {
  slider.addEventListener("input", updateCostLab);
  updateCostLab();
}

showStage(0);

// --- Optional PayPal Sandbox demo (no real money) ---
const ppStatus = el("paypal-status-text");
const ppCreateBtn = el("paypal-create-btn");
const ppApproveLink = el("paypal-approve-link");
const ppCaptureBtn = el("paypal-capture-btn");
const ppResult = el("paypal-result");
let activeOrderId = null;

function showPaypalFeedback(text, isGood = false) {
  if (!ppResult) return;
  ppResult.className = `game-feedback${isGood ? " is-good" : " is-bad"}`;
  ppResult.textContent = text;
  ppResult.hidden = false;
}

async function initPaypalDemo() {
  if (!ppStatus || !ppCreateBtn) return;
  try {
    const res = await fetch("/payments/status");
    const data = res.ok ? await res.json().catch(() => null) : null;
    if (!data?.configured) {
      ppStatus.textContent = "Sandbox keys are not set yet. Add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in .env or Render to enable this demo.";
      ppCreateBtn.disabled = true;
      return;
    }
    ppStatus.textContent = `Connected in Sandbox mode (${data.amount} ${data.currency} test order). Create an order, approve it with a PayPal test buyer, then capture it.`;
    ppCreateBtn.disabled = false;
  } catch {
    ppStatus.textContent = "Could not check PayPal Sandbox status right now.";
  }
}

if (ppCreateBtn) {
  ppCreateBtn.addEventListener("click", async () => {
    ppCreateBtn.disabled = true;
    ppApproveLink.hidden = true;
    ppCaptureBtn.hidden = true;
    try {
      const res = await fetch("/payments/create-order", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.order_id) {
        showPaypalFeedback(data?.detail || "Could not create Sandbox order.");
        return;
      }
      activeOrderId = data.order_id;
      const safeUrl = RE_UI.safeHttpUrl(data.approve_url);
      if (safeUrl) {
        ppApproveLink.href = safeUrl;
        ppApproveLink.hidden = false;
      }
      ppCaptureBtn.hidden = false;
      showPaypalFeedback(`Order ${activeOrderId} created (${data.status}). Approve it in Sandbox, then click Capture order.`, true);
    } catch {
      showPaypalFeedback("Network error while creating Sandbox order.");
    } finally {
      ppCreateBtn.disabled = false;
    }
  });
}

if (ppCaptureBtn) {
  ppCaptureBtn.addEventListener("click", async () => {
    if (!activeOrderId) return;
    ppCaptureBtn.disabled = true;
    try {
      const res = await fetch(`/payments/capture-order/${encodeURIComponent(activeOrderId)}`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showPaypalFeedback(data?.detail || "Could not capture Sandbox order.");
        return;
      }
      showPaypalFeedback(`Order ${data.order_id} status: ${data.status} (Sandbox mode — no real money charged).`, data.status === "COMPLETED");
    } catch {
      showPaypalFeedback("Network error while capturing Sandbox order.");
    } finally {
      ppCaptureBtn.disabled = false;
    }
  });
}

void initPaypalDemo();
