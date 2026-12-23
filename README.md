<div align="center">

# RecruiterEye

**See your GitHub the way a recruiter does, before they do.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Render-137333?style=flat-square)](https://recruitereye.onrender.com/)
![Python 3.10](https://img.shields.io/badge/Python-3.10-1f1f1f?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-1f1f1f?style=flat-square&logo=fastapi&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-History-5e5e5e?style=flat-square&logo=sqlite&logoColor=white)

**[Open Live App →](https://recruitereye.onrender.com/)** · [How it works](#how-it-works) · [Metrics](#why-2-models) · [Run locally](#run-locally) · [API](#api)

*(₹0 free tier on Render — ~30–60s cold start when idle; saved history resets on restart.)*

</div>

---

## How it works

Enter a GitHub username and target role. Cheap steps filter first; the stronger model runs only on the top 2 repos.

```mermaid
flowchart TD
    UI["Web UI (/, white theme)"] --> API["FastAPI: POST /review"]
    API --> Fetch["GitHub: pinned or non-fork repos (30 commits max)"]
    Fetch --> Empty{"Any repos?"}
    Empty -->|No| Zero["200: empty (0 LLM calls)"]
    Empty -->|Yes| KW["gpt-oss-20b: extract 1-15 skills"]
    KW --> Filter["TF-IDF: keep top 4"]
    Filter --> Score["gpt-oss-20b: score 1-10 x 3"]
    Score --> Pick["Pick top 2 (60% quality + 40% relevance)"]
    Pick --> Review["3 files (2k chars each) + gpt-oss-120b"]
    Review --> Save["SQLite: save history"]
    Save --> Out["200: JSON + UI cards"]

    Fetch -.-> Err["404 / 422 / 502 / 503 / 504"]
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

## Why 2 models?

Measured on one real run (`SutikshanUpman`, **6 pinned repos**, `423` total files) for `"Backend developer using Python and FastAPI"`:

| Setup | Input / Output tokens | Largest single call | LLM speed | Est. cost / 1,000 runs* | Fits Groq 8k TPM free tier? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Our funnel (`TF-IDF` + `20b` + `120b`)** | **8,561** / **2,474** *(measured)* | **2,927** tok | **7.03s** *(0.77s/20b, 1.60s/120b)* | **\$3.55** *(₹0 free tier)* | **Yes** |
| **Same funnel, `120b` only** | 8,561 / 2,474 | 2,927 tok | ~500 tok/s *(vs ~1,000 on 20b)* | \$4.58 *(+29%)* | Yes |
| **Raw 6 repos → `120b` (no funnel)** | **~21,877+** / ~1,449 *(metadata only, 0 code)* | **~21,877+** tok | Single huge prompt | **\$8.25+** *(2.3×+)* | **No (2.7× over limit)** |

*\*Published Groq rates per 1M tokens: `gpt-oss-20b` \$0.17 in / \$0.36 out (~1,000 tok/s); `gpt-oss-120b` \$0.33 in / \$0.71 out (~500 tok/s). Raw 6-repo estimate counts measured `87,509` metadata chars ÷ 4 (`71,095` README + `12,788` paths + `3,626` commits) before reading any source code. Quality vs. a single full-repo pass was not benchmarked.*

**Takeaway:** Splitting work saves **22.5%** vs. running the same funnel on `120b` alone, keeps `20b` calls **~2× faster**, and cuts input tokens **2.6×+** vs. dumping all 6 repos' metadata into `120b` — which is what makes ₹0 free-tier usage possible.

---

## Project structure

```text
recruitereye/
├── backend/
│   ├── main.py          # App entry: /, /how-it-works, /history, /health
│   ├── core/            # .env config & ReviewError
│   ├── github_api/      # GraphQL + REST fetch (reuses repo obj, marks truncation)
│   ├── agent/           # llm, keywords, filter, scorer, reviewer
│   ├── db/              # stdlib sqlite3 history store
│   ├── routers/         # /review, /reviews & /payments (Sandbox) routes
│   └── web/             # 3-page white editorial UI + grain, floaters & mini-game
├── tests/               # Mocked unit, API, history & UI checks
├── .github/workflows/   # CI tests + GHCR Docker build
├── Dockerfile
├── render.yaml
└── requirements.txt
```

---

## Run locally

```cmd
cd /d X:\AI-Projects\recruitereye
conda create -n recruitereye python=3.10 -y && conda activate recruitereye
python -m pip install -r requirements.txt
copy .env.example .env   # add read-only GITHUB_TOKEN + free-tier GROQ_API_KEY
python -m uvicorn backend.main:app --reload
```

Or with Docker: `docker build -t recruitereye . && docker run --rm --env-file .env -v recruitereye-data:/app/backend/data -p 8000:8000 recruitereye`

---

## API

| Endpoint | Purpose |
| :--- | :--- |
| `GET /health` | Liveness check (`{"status":"ok"}`, no keys needed). |
| `POST /review` | Runs the pipeline and saves non-empty reviews. |
| `GET /reviews` | Lists latest 10 saved reviews. |
| `GET /reviews/{id}` | Reloads a saved review without API calls (`404` if missing). |
| `GET /payments/status` | Reports whether optional PayPal Sandbox keys are set. |
| `POST /payments/create-order` | Creates a `$5.00` PayPal Sandbox demo order (no real money). |
| `POST /payments/capture-order/{id}` | Captures an approved Sandbox demo order. |

Errors: `422` bad input · `404` missing · `502` upstream/bad model JSON · `503` missing/bad keys or rate limit · `504` timeout.

> [!NOTE]
> Reviews inspect up to **3 files** (`2,000` chars max each, marked `[truncated]` if longer), README headings/intro, and recent commits — verify findings against the full repo.

---

## Tests

```cmd
python -B -m pytest -q -p no:cacheprovider   # 83 passed (1 Starlette warning)
node --check backend\web\*.js                # common, form, how, history, game OK
```

Live Render verification (`23 Dec 2026`): `/`, `/health`, assets, `POST /review`, and `GET /reviews` all returned `200` *(fine-grained read-only GitHub token + Groq free tier)*.

---

<div align="center">

**Sutikshan Upman** · B.Tech CSE, IIIT Nagpur · [LinkedIn](https://linkedin.com/in/SutikshanUpman) · [GitHub](https://github.com/SutikshanUpman)

</div>
