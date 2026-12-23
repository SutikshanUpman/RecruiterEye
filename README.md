<div align="center">

# RecruiterEye

**See your GitHub the way a recruiter does, before they do.**

Enter a GitHub username and a target role or job description. RecruiterEye picks your most relevant repositories, scores them, and writes a blunt review of what stands out and what to fix.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Render-137333?style=flat-square)](https://recruitereye.onrender.com/)
![Python 3.10](https://img.shields.io/badge/Python-3.10-1f1f1f?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-1f1f1f?style=flat-square&logo=fastapi&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-History-5e5e5e?style=flat-square&logo=sqlite&logoColor=white)
![pytest](https://img.shields.io/badge/pytest-68_passed-137333?style=flat-square)

**[Open Live App →](https://recruitereye.onrender.com/)** · [Progress](#progress) · [How it works](#how-it-works) · [Quick start](#quick-start) · [API](#api) · [Tests](#tests)

*(Free Render tier may take ~30–60 seconds to wake up after being idle.)*

</div>

---

## Progress

| Part | Status | Notes |
| :--- | :--- | :--- |
| **Backend pipeline** (`POST /review`) | ✅ Done | 5-step funnel with validation and safe errors (`404` / `422` / `502` / `503` / `504`). |
| **SQLite history** (`GET /reviews`) | ✅ Done | Saves non-empty reviews automatically using built-in `sqlite3`. |
| **Minimal Web UI** (`/`) | ✅ Built | Pure-white, zero-blue UI with live form, states, and **Recent reviews** list. Manual desktop/mobile QA still pending. |
| **Tests & live check** | ✅ Passing | **68/68** `pytest` tests + **13/13** JS UI checks + live GitHub/Groq/SQLite & file-picker checks (23 Dec 2026). |
| **Repo fetch & file selection** | ✅ Done | Reuses PyGithub repo object once per repo; explicit test/config/minified skips, entry-point priority, truncation markers, and evidence-grounded prompt. |
| **Docker, CI & Live Deploy** | ✅ Live | Deployed via Docker on [Render](https://recruitereye.onrender.com/) (`/health` and `/` return `200`); GitHub Actions runs `pytest` and publishes to `ghcr.io`. |
| **Later (v2+)** | ⏸ Deferred | Live review-accuracy eval suite, `Next.js` + `Vitest`, LangGraph, RAG, chatbot, Razorpay. |

---

## How it works

Cheap steps run first on all repos; the stronger model runs last on only the top 1–2.

1. **Fetch** pinned repos via GitHub GraphQL (falls back to non-fork public repos), with README, file list, and up to 30 commits.
2. **Keywords** extracted from the job input via Groq `gpt-oss-20b` (1–15 skills).
3. **Filter** repos against those keywords with TF-IDF + cosine similarity (keeps top **4**).
4. **Score** `commit_history`, `structure`, and `readme` from `1–10` each via `gpt-oss-20b` (total `/30`).
5. **Review** the top **2** repos (`60%` quality + `40%` relevance), reading up to **3** source files (`2,000` chars max each) with `gpt-oss-120b`.

```mermaid
flowchart TD
    UI["Web UI (/)"] --> API["FastAPI: POST /review"]
    API --> Fetch["GitHub API: pinned or non-fork repos"]
    Fetch --> Empty{"Any repos?"}
    Empty -->|No| Zero["200: empty result (no LLM calls)"]
    Empty -->|Yes| KW["Groq gpt-oss-20b: extract keywords"]
    KW --> Filter["TF-IDF: top 4 repos"]
    Filter --> Score["Groq gpt-oss-20b: score 1-10 x 3"]
    Score --> Pick["Pick top 2 (60% quality + 40% relevance)"]
    Pick --> Review["GitHub files (3 x 2000 chars) + gpt-oss-120b"]
    Review --> Save["SQLite: save review history"]
    Save --> Out["200: JSON response + UI cards"]

    Fetch -.-> Err["404 / 422 / 502 / 503 / 504 safe error"]
    KW -.-> Err
    Score -.-> Err
    Review -.-> Err

    classDef neutral fill:#fafafa,stroke:#c2c2c2,color:#1f1f1f,stroke-width:1px;
    classDef dark fill:#1f1f1f,stroke:#1f1f1f,color:#ffffff,stroke-width:1px;
    classDef good fill:#e6f4ea,stroke:#137333,color:#137333,stroke-width:1px;
    classDef bad fill:#fce8e6,stroke:#b3261e,color:#b3261e,stroke-width:1px;

    class UI,Fetch,Empty,Zero,KW,Filter,Score,Pick,Review,Save neutral;
    class API dark;
    class Out good;
    class Err bad;
```

---

## Project structure

```text
recruitereye/
├── backend/
│   ├── main.py          # FastAPI app: /, /static, /health
│   ├── core/            # .env config and ReviewError
│   ├── github_api/      # GitHub GraphQL & REST helpers (fetch.py)
│   ├── agent/           # llm, keywords, filter, scorer, reviewer
│   ├── db/              # SQLite history store (store.py)
│   ├── routers/         # /review and /reviews endpoints
│   └── web/             # Minimal white-themed UI (index.html, styles.css, form.js)
├── tests/               # Mocked unit, API, history, and web UI tests
├── .github/workflows/   # CI tests + Docker publish to GHCR
├── Dockerfile
├── render.yaml          # One-click Render Docker Blueprint
├── .dockerignore
├── .env.example
└── requirements.txt
```

---

## Quick start

### Local (Windows CMD)

```cmd
cd /d X:\AI-Projects\recruitereye
conda create -n recruitereye python=3.10 -y
conda activate recruitereye
python -m pip install -r requirements.txt
copy .env.example .env
```

Add your `GITHUB_TOKEN` and `GROQ_API_KEY` to `.env`, then start the server:

```cmd
python -m uvicorn backend.main:app --reload
```

- **App UI:** `http://127.0.0.1:8000/`
- **Swagger Docs:** `http://127.0.0.1:8000/docs`
- **Health Check:** `http://127.0.0.1:8000/health`

### Docker (optional)

With Docker Desktop running (mount a volume so saved SQLite reviews persist across container restarts):

```cmd
docker build -t recruitereye .
docker run --rm --env-file .env -v recruitereye-data:/app/backend/data -p 8000:8000 recruitereye
```

### Deploy a live URL (Render — recommended)

GitHub Pages only serves static files, so it cannot run Python/FastAPI or keep API keys private. GitHub Actions automatically runs tests and publishes the Docker image to GitHub Container Registry (`ghcr.io/sutikshanupman/recruitereye:latest`) on every push to `main`.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SutikshanUpman/RecruiterEye)

1. Click **Deploy to Render** (uses [`render.yaml`](render.yaml) and [`Dockerfile`](Dockerfile)).
2. Paste your `GITHUB_TOKEN` and `GROQ_API_KEY` when Render prompts for them (never commit `.env`).
3. Wait for the first build to pass `/health`, then open your `https://recruitereye.onrender.com` URL.

*(On Render's free tier, the service sleeps when idle and SQLite history resets on redeploys/restarts. Upgrade with a persistent disk mounted at `/app/backend/data` if you want saved reviews kept permanently.)*

---

## API

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Returns `{"status":"ok"}` (no API keys required). |
| `POST /review` | Runs the full pipeline and saves non-empty results to SQLite. |
| `GET /reviews` | Lists up to 10 most recent saved reviews. |
| `GET /reviews/{id}` | Reloads a saved review without calling GitHub or Groq (`404` if missing). |

Example request (`username`: 1–39 valid GitHub characters, no URL; `job_input`: 1–3000 characters):

```cmd
curl.exe -X POST http://127.0.0.1:8000/review ^
  -H "Content-Type: application/json" ^
  -d "{\"username\":\"SutikshanUpman\",\"job_input\":\"Backend developer using Python and FastAPI\"}"
```

| Status | Meaning |
| :---: | :--- |
| `422` | Invalid username or job description |
| `404` | GitHub user/repo or saved review not found |
| `502` | Upstream failure or invalid model output |
| `503` | Missing/invalid server credentials or rate limit |
| `504` | Upstream request timed out |

> [!NOTE]
> **Sampling limit:** Each review inspects up to **3 source files** (`2,000` chars max each), README headings/intro text, and recent commits. It is not a full-repo audit — verify findings against your code.

---

## Tests

```cmd
python -B -m pytest -q -p no:cacheprovider
```

- **68 mocked `pytest` tests** pass (pure helpers, explicit file picking, GitHub repo reuse, truncation markers & `401` errors, Groq `401` errors, full `/review` pipeline, evidence-grounded prompt, SQLite history with isolated temp DB, web UI routes & zero-blue CSS). *(1 existing Starlette `TestClient` warning.)*
- **JS syntax & 13 controlled UI state checks** pass (`node --check backend/web/form.js`).
- **Live checks (23 Dec 2026):** real GitHub + Groq `POST /review` returned `200` (`6` fetched, `4` scored, `2` reviewed: `RecruiterEye 26/30`, `expenditure_tracker 20/30`), and saved review history verified via SQLite (`GET /reviews`).

---

<div align="center">

**Sutikshan Upman** · B.Tech CSE, IIIT Nagpur · [LinkedIn](https://linkedin.com/in/SutikshanUpman) · [GitHub](https://github.com/SutikshanUpman)

</div>
