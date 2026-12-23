"use strict";

// Mini-game: 4 quick rounds showing what RecruiterEye scores (zero API calls).
const GAME_ROUNDS = [
  {
    role: "Backend Engineer (Python)",
    options: [
      {
        name: "invoice-api",
        bullets: ["42 commits across 3 weeks", "tests/ + Dockerfile + routes/", "README has setup & curl examples"],
        winner: true,
        reason: "Steady commits, real structure, and clear run instructions signal production habits.",
      },
      {
        name: "final-project-v2",
        bullets: ["1 commit: \"final upload\"", "Single app.py file at root", "Empty README"],
        winner: false,
        reason: "A one-shot upload with no docs looks risky to a recruiter scanning quickly.",
      },
    ],
  },
  {
    role: "AI / ML Intern",
    options: [
      {
        name: "ml-notebook-dump",
        bullets: ["2 commits: \"update\"", "untitled.ipynb + node_modules/", "No requirements.txt"],
        winner: false,
        reason: "Junk folders and unnamed notebooks make it hard to verify or run the project.",
      },
      {
        name: "doc-qa-rag",
        bullets: ["18 commits with clear messages", "src/, tests/, requirements.txt", "Explains limits & evaluation"],
        winner: true,
        reason: "Clean layout plus honest limitations stands out immediately over raw notebooks.",
      },
    ],
  },
  {
    role: "Backend Developer",
    options: [
      {
        name: "awesome-backend-links",
        bullets: ["3 commits on one evening", "README.md only (0 code files)", "Great list of resources"],
        winner: false,
        reason: "Recruiters look for actual runnable code, not link lists, when scoring projects.",
      },
      {
        name: "url-shortener",
        bullets: ["24 commits over 2 weeks", "main.py, service.py, test_api.py", "Benchmarks & API table in README"],
        winner: true,
        reason: "Concrete code, tests, and readable docs beat a polished-looking empty repo.",
      },
    ],
  },
  {
    role: "Python + FastAPI Role",
    options: [
      {
        name: "expense-tracker-node",
        bullets: ["Express + Node.js stack", "7 commits all on 1 day", "Solid React UI"],
        winner: false,
        reason: "Great project, but wrong stack and single-day commits hurt job-fit ranking here.",
      },
      {
        name: "fastapi-task-queue",
        bullets: ["Python, FastAPI, Pydantic", "19 commits across 12 days", "Clear validation & pytest suite"],
        winner: true,
        reason: "Direct job-skill match + healthy commit cadence puts it right at the top of the funnel.",
      },
    ],
  },
];

(() => {
  const { el, makeEl } = RE_UI;
  const section = el("recruiter-game");
  const choicesEl = el("game-choices");
  const promptEl = el("game-prompt");
  const roundEl = el("game-round");
  const scoreEl = el("game-score");
  const feedbackEl = el("game-feedback");
  const actionsEl = el("game-actions");
  const nextBtn = el("game-next-btn");
  if (!section || !choicesEl) return;

  let roundIndex = 0;
  let score = 0;
  let locked = false;

  function renderSummary() {
    roundEl.textContent = "Done";
    scoreEl.textContent = `Score: ${score} / ${GAME_ROUNDS.length}`;
    const rank =
      score === GAME_ROUNDS.length
        ? "Staff Recruiter Eye"
        : score >= 3
          ? "Sharp Hiring Manager"
          : "Warming Up — Good Practice";
    promptEl.textContent = `Final verdict: ${rank} (${score}/${GAME_ROUNDS.length}).`;
    choicesEl.textContent = "";
    feedbackEl.className = "game-feedback is-good";
    feedbackEl.textContent = "These are the exact signals RecruiterEye scores: steady commits, clean structure, clear README, and job-role fit.";
    feedbackEl.hidden = false;
    nextBtn.textContent = "Play again";
    actionsEl.hidden = false;
  }

  function renderRound() {
    if (roundIndex >= GAME_ROUNDS.length) {
      renderSummary();
      return;
    }
    locked = false;
    const round = GAME_ROUNDS[roundIndex];
    roundEl.textContent = `${roundIndex + 1} / ${GAME_ROUNDS.length}`;
    scoreEl.textContent = `Score: ${score}`;
    promptEl.textContent = `Target role: ${round.role} — which repo gets shortlisted?`;
    feedbackEl.hidden = true;
    actionsEl.hidden = true;
    nextBtn.textContent = roundIndex === GAME_ROUNDS.length - 1 ? "See result" : "Next round →";

    choicesEl.textContent = "";
    round.options.forEach((opt, idx) => {
      const card = makeEl("button", "game-choice");
      card.type = "button";
      card.appendChild(makeEl("span", "game-repo-name", opt.name));
      const ul = makeEl("ul", "game-bullets");
      for (const line of opt.bullets) ul.appendChild(makeEl("li", "", line));
      card.appendChild(ul);

      card.addEventListener("click", () => {
        if (locked) return;
        locked = true;
        // Click ke baad dono cards lock karke sahi/galat green ya red highlight karo.
        const allCards = Array.from(choicesEl.querySelectorAll?.(".game-choice") || []);
        allCards.forEach((btn, bIdx) => {
          btn.disabled = true;
          if (round.options[bIdx].winner) btn.classList.add("is-correct");
          else if (bIdx === idx) btn.classList.add("is-wrong");
        });
        if (opt.winner) {
          score += 1;
          scoreEl.textContent = `Score: ${score}`;
          feedbackEl.className = "game-feedback is-good";
          feedbackEl.textContent = `Nice pick! ${opt.reason}`;
        } else {
          const right = round.options.find((o) => o.winner);
          feedbackEl.className = "game-feedback is-bad";
          feedbackEl.textContent = `Close — recruiters favor ${right.name}. ${opt.reason}`;
        }
        feedbackEl.hidden = false;
        actionsEl.hidden = false;
      });
      choicesEl.appendChild(card);
    });
  }

  nextBtn.addEventListener("click", () => {
    if (roundIndex >= GAME_ROUNDS.length) {
      roundIndex = 0;
      score = 0;
    } else {
      roundIndex += 1;
    }
    renderRound();
  });

  renderRound();
})();
