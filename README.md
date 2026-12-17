# RecruiterEye

See your GitHub the way a recruiter does, before they do.

Paste a GitHub username and a job description (or job role). RecruiterEye picks your most relevant repositories, scores them, and writes an honest review of what stands out and what to fix.

> Work in progress — built phase by phase.

---

## Progress

| Area | Status | Details |
| --- | --- | --- |
| **Backend API (`POST /review`, `/health`)** | **Done** | Sequential pipeline implemented with input validation and upstream error handling (`404` / `422` / `502` / `503` / `504`). |
| **Automated tests (`tests/`)** | **Done** | **55/55** mocked tests passing locally (15 Dec 2026, 1 Starlette `TestClient` warning). |
| **Live integration check** | **Done (1 run)** | Verified GitHub + Groq end-to-end on 13 Nov 2026 (6 repos fetched, 4 scored, 2 reviewed). |
| **Minimal Web UI (`backend/web/`)** | **In progress (Step 1/3)** | `/` serves a responsive form preview with local validation. **Next:** retheme to pure-white monochrome (no blue) and wire to `POST /review`. |
| **Persistence, caching & packaging** | **Planned** | Add `SQLite` (review history and keyword/score caching) and `Docker`. |
| **Review accuracy & evaluation (`eval/`)** | **Deferred** | Live runs can make unsupported claims from partial file samples (3 files × 2000 chars); needs better file picking and evidence checks. |
| **Future (v2+)** | **Deferred** | Optional `Next.js` + `Vitest` UI upgrade, resume link parsing, embedding filter, LangGraph, ChromaDB (RAG), follow-up chatbot, Razorpay. |

### UI milestone breakdown (current focus)
- [x] **Step 1:** Responsive input form served at `/` with client-side validation (preview only; does not call `/review` yet).
- [ ] **Step 2:** Retheme `/` to pure-white, zero-blue Google-style UI and wire `POST /review` (loading, results, empty, and error states).
- [ ] **Step 3:** Browser visual/interaction QA and one live end-to-end review through `/`.

### Remaining backend cleanup (before v2)
- Reuse the GitHub repo object across metadata helpers in `backend/github_api/fetch.py` and make scoring weights/limits named constants.
- Replace broad substring skips in `backend/agent/reviewer.py::pick_code_files()` with explicit exclusions and representative file priorities.
- Add a fixture-based example and small evaluation set in `eval/` to verify review claims against actual repo files.

---

## How it works

RecruiterEye runs a sequential funnel inside `POST /review` — cheap filters first, stronger LLM only on the top 1–2 repos:

1. **Fetch:** pinned repos (or all non-fork repos if none are pinned) with README, file tree, and up to 30 latest commits.
2. **Keywords:** `gpt-oss-20b` extracts 10–15 technical keywords from the job input.
3. **Filter:** TF-IDF + cosine similarity ranks repos against keywords and keeps up to **4**.
4. **Score:** `gpt-oss-20b` scores `commit_history`, `structure`, and `readme` (1–10 each, total `/30`).
5. **Review:** selects up to **2** repos (`60%` quality + `40%` normalized relevance), reads up to **3** source files (`2000` chars max each), and writes the review via `gpt-oss-120b`.

```mermaid
flowchart TD
    Input["GitHub username + job description or role"] --> API["FastAPI: POST /review"]
    API --> Validate{"Valid input?"}
    Validate -->|No| Invalid["422: validation error"]
    Validate -->|Yes| Fetch["GitHub API: pinned or non-fork repos<br/>README, file tree, latest commits"]
    Fetch --> HasRepos{"Eligible repos?"}
    HasRepos -->|No| Empty["200: empty results (no LLM calls)"]
    HasRepos -->|Yes| Keywords["Groq gpt-oss-20b: extract job keywords"]
    Keywords --> Filter["TF-IDF: keep top 4 relevant repos"]
    Filter --> Score["Groq gpt-oss-20b: score commits, structure, README (1-10)"]
    Score --> Select["Select top 2 (60% quality + 40% relevance)"]
    Select --> Code["GitHub API: up to 3 source files/repo (2000 chars each)"]
    Code --> Review["Groq gpt-oss-120b: generate recruiter review"]
    Review --> Output["200: JSON response (keywords, counts, scores, reviews)"]

    Fetch -.-> Errors["404 / 502 / 503 / 504 with detail message"]
    Keywords -.-> Errors
    Score -.-> Errors
    Code -.-> Errors
    Review -.-> Errors
```

---

## Tech stack

- **Current:** Python, FastAPI (REST APIs), Groq (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`), scikit-learn (TF-IDF), PyGithub, pytest, vanilla HTML/CSS/JS (`backend/web/`), Git/GitHub.
- **Planned:** Pure-white monochrome UI in `backend/web/` (optional upgrade to `Next.js` + `Vitest`), `SQLite` (history/caching), `Docker`.
- **Deferred (v2+):** LangGraph, PostgreSQL, ChromaDB (RAG), follow-up chatbot, Razorpay.

## Project structure

```text
recruitereye/
├── backend/
│   ├── main.py          # FastAPI app, /, /static, /health
│   ├── core/            # config (.env) and ReviewError
│   ├── github_api/      # GitHub REST & GraphQL client
│   ├── agent/           # llm, keywords, filter, scorer, reviewer
│   ├── routers/         # POST /review endpoint & validation
│   ├── web/             # Step 1 input page (index.html, styles.css, form.js)
│   ├── db/              # planned (SQLite)
│   └── rag/             # deferred (v2+)
├── tests/               # mocked pure-function, GitHub error, and API tests
├── .env.example
└── requirements.txt
```

---

## Setup (Windows CMD)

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

- Health check: `curl.exe http://127.0.0.1:8000/health` → `{"status":"ok"}` (no API keys required).
- UI preview (Step 1 local validation only): `http://127.0.0.1:8000/`
- Live API testing: `http://127.0.0.1:8000/docs`

---

## API (`POST /review`)

Request body (`username` 1–39 valid GitHub chars, `job_input` 1–3000 chars, both trimmed):

```cmd
curl.exe -X POST http://127.0.0.1:8000/review -H "Content-Type: application/json" -d "{\"username\":\"SutikshanUpman\",\"job_input\":\"Backend developer using Python and FastAPI\"}"
```

- Returns `username`, `keywords`, `repos_fetched`, `repos_scored`, and `reviews` (`name`, `url`, `relevance`, `scores`, `total`, `review`).
- Empty eligible profiles return `200` with empty lists/zero counts and make no LLM calls.
- Upstream failures abort the request rather than returning partial reviews (`422` invalid input, `404` user/repo not found, `502` upstream/model output error, `503` missing config or rate limit, `504` timeout).
- **Sampling caveat:** reviews inspect up to 3 files (2000 chars each), not the whole repository — verify findings against the source code.

---

## Tests

```cmd
python -B -m pytest -q -p no:cacheprovider
```

Or run just the API tests: `python -B -m pytest tests/test_review_api.py -v -p no:cacheprovider`.

All tests use mocked GitHub/Groq calls and fake config (no `.env` or network access). The full suite passed **55 tests** on 15 December 2026 (with 1 Starlette `TestClient` deprecation warning).

---

## Author

**Sutikshan Upman**, B.Tech CSE, IIIT Nagpur

[LinkedIn](https://linkedin.com/in/SutikshanUpman) · [GitHub](https://github.com/SutikshanUpman)
