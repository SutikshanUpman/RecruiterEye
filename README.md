<div align="center">

# RecruiterEye

**See your GitHub the way a recruiter does, before they do.**

Paste a GitHub username and a job description (or just a role). RecruiterEye picks your most relevant repositories, scores them, and writes an honest review of what stands out and what to fix.

![Python](https://img.shields.io/badge/Python-3.10-1f1f1f?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-1f1f1f?style=flat-square&logo=fastapi&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-gpt--oss_20b_%2F_120b-5e5e5e?style=flat-square)
![Tests](https://img.shields.io/badge/pytest-58_passed-137333?style=flat-square)
![UI](https://img.shields.io/badge/Web_UI-Step_2_%2F_3-8c4f00?style=flat-square)

[Progress](#progress) · [How it works](#how-it-works) · [Tech stack](#tech-stack) · [Quick start](#quick-start-windows-cmd) · [API](#api-post-review) · [Tests](#tests)

</div>

---

> **Work in progress** — built phase by phase to stay small, explainable, and easy to read.

## Progress

```text
Backend API (POST /review)   [██████████] 100%  Done
Automated Tests              [██████████] 100%  58/58 pytest + 12/12 UI state checks
Minimal Web UI (/)           [███████░░░]  67%  Step 2/3 done — browser QA pending
Persistence / Packaging      [░░░░░░░░░░]   0%  Planned (SQLite, Docker)
Review Accuracy Eval         [░░░░░░░░░░]   0%  Deferred (eval/)
```

| Area | Status | Summary |
| :--- | :--- | :--- |
| **Backend API** (`POST /review`, `/health`) | **Done** | Sequential 5-step funnel with validation and safe error mapping (`404` / `422` / `502` / `503` / `504`). |
| **Automated tests** (`tests/`) | **Done** | **58/58** mocked pytest tests passing (20 Dec 2026) + **12/12** controlled JS UI state checks. |
| **Live API check** | **Done (1 run)** | Verified GitHub + Groq end-to-end on 13 Nov 2026 (6 fetched, 4 scored, 2 reviewed). |
| **Minimal Web UI** (`backend/web/`) | **Step 2 / 3** | Pure-white, zero-blue monochrome UI wired to `POST /review` with loading, empty, error, retry, and XSS-safe rendering. |
| **Browser QA & live UI run** | **Open** | Manual desktop/mobile visual inspection + one live review from `/`. |
| **Persistence & packaging** | **Planned** | `SQLite` (review history and keyword/score caching) and `Docker`. |
| **Review accuracy & v2+** | **Deferred** | Evidence-backed evaluation (`eval/`), optional `Next.js` + `Vitest`, LangGraph, RAG, chatbot, Razorpay. |

### Current milestone: Minimal Web UI
- [x] **Step 1:** Responsive input form served at `/` with client-side validation.
- [x] **Step 2:** Pure-white, zero-blue monochrome design wired to `POST /review` (loading skeleton, duplicate-submit guard, results, empty, error/retry, and safe DOM rendering).
- [ ] **Step 3:** Visual/interaction QA on desktop and mobile widths, plus one live end-to-end review through `/`.

<details>
<summary><strong>Remaining backend cleanup (before v2)</strong></summary>

- Reuse the PyGithub repository object across metadata helpers in `backend/github_api/fetch.py`.
- Replace broad substring skips in `backend/agent/reviewer.py::pick_code_files()` with explicit exclusions and representative file priorities.
- Add a fixture-based example and small evidence-checking evaluation set in `eval/`.

</details>

---

## How it works

RecruiterEye works like a **funnel**: cheap steps run first on all repos; the stronger model runs last on only the top 1–2 repos.

| Step | Stage | Method / Model | Cap |
| :---: | :--- | :--- | :--- |
| **1** | **Fetch** | GitHub GraphQL (pinned) → REST fallback (non-fork) | Up to 30 latest commits / repo |
| **2** | **Keywords** | Groq `gpt-oss-20b` | 1–15 technical keywords |
| **3** | **Filter** | `scikit-learn` TF-IDF + cosine similarity | Top **4** relevant repos |
| **4** | **Score** | Groq `gpt-oss-20b` (`commit_history`, `structure`, `readme`) | Integers **1–10** (total `/30`) |
| **5** | **Review** | Groq `gpt-oss-120b` (`60%` quality + `40%` relevance) | Top **2** repos, 3 files × 2,000 chars |

```mermaid
flowchart TD
    Input["GitHub username + job description or role"] --> API["FastAPI: POST /review"]
    API --> Validate{"Valid input?"}
    Validate -->|No| Invalid["422: validation error"]
    Validate -->|Yes| Fetch["GitHub API: pinned or non-fork repos\nREADME, file tree, latest commits"]
    Fetch --> HasRepos{"Eligible repos?"}
    HasRepos -->|No| Empty["200: empty result (no LLM calls)"]
    HasRepos -->|Yes| Keywords["Groq gpt-oss-20b: extract job keywords"]
    Keywords --> Filter["TF-IDF: keep top 4 relevant repos"]
    Filter --> Score["Groq gpt-oss-20b: score commits, structure, README"]
    Score --> Select["Select top 2 (60% quality + 40% relevance)"]
    Select --> Code["GitHub API: up to 3 source files (2,000 chars each)"]
    Code --> Review["Groq gpt-oss-120b: write recruiter review"]
    Review --> Output["200: JSON response (keywords, counts, scores, reviews)"]

    Fetch -.-> Errors["404 / 502 / 503 / 504 with safe detail message"]
    Keywords -.-> Errors
    Score -.-> Errors
    Code -.-> Errors
    Review -.-> Errors

    classDef neutral fill:#fafafa,stroke:#c2c2c2,color:#1f1f1f,stroke-width:1px;
    classDef dark fill:#1f1f1f,stroke:#1f1f1f,color:#ffffff,stroke-width:1px;
    classDef good fill:#e6f4ea,stroke:#137333,color:#137333,stroke-width:1px;
    classDef bad fill:#fce8e6,stroke:#b3261e,color:#b3261e,stroke-width:1px;

    class Input,Fetch,Keywords,Filter,Score,Select,Code,Review,Empty,Validate,HasRepos neutral;
    class API dark;
    class Output good;
    class Invalid,Errors bad;
```

---

## Tech stack

| Layer | Current | Planned / Deferred |
| :--- | :--- | :--- |
| **Backend & API** | Python 3.10, FastAPI (REST APIs), PyGithub, `requests` | — |
| **LLM & Ranking** | Groq (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`), scikit-learn (TF-IDF) | Embedding filter, LangGraph, ChromaDB (RAG) *(v2+)* |
| **Web UI** | Vanilla HTML / CSS / JS (`backend/web/`, pure-white monochrome) | Optional `Next.js` + `Vitest` upgrade *(v2+)* |
| **Data & Infra** | Git / GitHub, `.env` via `python-dotenv` | `SQLite` (history/caching), `Docker` *(next)* · PostgreSQL, Razorpay *(v2+)* |
| **Testing** | `pytest`, `httpx` (`TestClient`), Node.js syntax/DOM checks | Evidence-backed evaluation set (`eval/`) |

## Project structure

```text
recruitereye/
├── backend/
│   ├── main.py          # FastAPI app, /, /static, /health
│   ├── core/            # .env config and ReviewError
│   ├── github_api/      # GitHub GraphQL (pinned) & REST client
│   ├── agent/           # llm, keywords, filter, scorer, reviewer
│   ├── routers/         # POST /review validation, orchestration, error mapping
│   ├── web/             # Minimal pure-white UI (index.html, styles.css, form.js)
│   ├── db/              # Planned: SQLite history & caching
│   └── rag/             # Deferred: RAG guidelines
├── tests/               # Mocked unit, GitHub error, API, and web UI tests
├── .env.example
└── requirements.txt
```

---

## Quick start (Windows CMD)

```cmd
cd /d X:\AI-Projects\recruitereye
conda create -n recruitereye python=3.10 -y
conda activate recruitereye
python -m pip install -r requirements.txt
copy .env.example .env
```

Edit `.env` to add your own `GITHUB_TOKEN` and `GROQ_API_KEY`, then start the server:

```cmd
python -m uvicorn backend.main:app --reload
```

| Endpoint | URL | Purpose |
| :--- | :--- | :--- |
| **Web UI** | `http://127.0.0.1:8000/` | Pure-white single-page app wired to `POST /review` |
| **Health** | `http://127.0.0.1:8000/health` | Returns `{"status":"ok"}` (no API keys required) |
| **API Docs** | `http://127.0.0.1:8000/docs` | Interactive Swagger UI |

---

## API (`POST /review`)

<details>
<summary><strong>Example <code>curl.exe</code> request</strong></summary>

```cmd
curl.exe -X POST http://127.0.0.1:8000/review ^
  -H "Content-Type: application/json" ^
  -d "{\"username\":\"SutikshanUpman\",\"job_input\":\"Backend developer using Python and FastAPI\"}"
```

</details>

- **Input:** `username` (1–39 chars, valid GitHub handle, no URL) and `job_input` (1–3000 chars, trimmed, non-empty).
- **Response (`200`):** `username`, `keywords`, `repos_fetched`, `repos_scored`, and `reviews` (`name`, `url`, `relevance`, `scores`, `total`, `review`).
- **Empty profile (`200`):** returns empty lists and zero counts without making any LLM calls.

| Status | Meaning |
| :---: | :--- |
| `422` | Invalid username or job description |
| `404` | GitHub user or repository not found |
| `502` | Upstream service error or invalid model output |
| `503` | Missing API keys, rate limit, or GitHub access unavailable |
| `504` | Upstream request timed out |

> [!NOTE]
> **Limited source sample:** Reviews inspect up to **3 source files** (2,000 characters max each), README headings/opening text, and recent commit metadata. Treat results as a starting point and verify findings against the repository before acting on them.

---

## Tests

```cmd
python -B -m pytest -q -p no:cacheprovider
```

Run just the API or web tests:
- `python -B -m pytest tests/test_review_api.py -v -p no:cacheprovider`
- `python -B -m pytest tests/test_web_ui.py -v -p no:cacheprovider`

| Check | Result | Scope |
| :--- | :--- | :--- |
| `pytest` full suite | **58 passed** *(1 warning)* | Pure helpers, GitHub error mapping, `POST /review` pipeline, web UI routes & zero-blue CSS (mocked, no network). |
| JS syntax & state checks | **12 passed** | Validation, loading lock, XSS/`javascript:` URL safety, empty states, HTTP/network/timeout errors, reset. |
| Live API run *(13 Nov 2026)* | **1 run succeeded** | Real GitHub + Groq run (6 fetched, 4 scored, 2 reviewed). Also exposed occasional unsupported claims from partial sampling. |
| Browser visual QA | **Pending** | Desktop/mobile check and one live review from `/` remain open. |

*(The single pytest warning is Starlette's `TestClient` deprecation notice about `httpx`.)*

---

<div align="center">

**Sutikshan Upman** · B.Tech CSE, IIIT Nagpur

[LinkedIn](https://linkedin.com/in/SutikshanUpman) · [GitHub](https://github.com/SutikshanUpman)

</div>
