from backend.agent.llm import HEAVY_MODEL, ask_llm
from backend.agent.scorer import clean_structure, summarize_commits
from backend.github_api.fetch import get_file

CODE_EXT = (".py", ".js", ".ts", ".java", ".cpp", ".go")
SKIP = ("test", "__init__", "setup", "config")

# Selection balances repo quality (60%) and normalized job relevance (40%).
QUALITY_WEIGHT = 0.6
RELEVANCE_WEIGHT = 0.4
MAX_TOTAL_SCORE = 30
MAX_README_HEADINGS = 15
MAX_README_PREVIEW_CHARS = 1000
MAX_JOB_INPUT_CHARS = 3000


def pick_top(repos: list[dict], n: int = 2) -> list[dict]:
    """Picks the top n repos using quality score and normalized job relevance."""
    top_relevance = max((r.get("relevance", 0) for r in repos), default=0) or 1

    def combined_score(repo: dict) -> float:
        quality = QUALITY_WEIGHT * repo.get("total", 0) / MAX_TOTAL_SCORE
        relevance = RELEVANCE_WEIGHT * repo.get("relevance", 0) / top_relevance
        return quality + relevance

    return sorted(repos, key=combined_score, reverse=True)[:n]


def pick_code_files(paths: list[str], n: int = 3) -> list[str]:
    """Picks up to n shallow source files, skipping tests and boilerplate."""
    candidates = [
        path
        for path in paths
        if path.endswith(CODE_EXT) and not any(word in path.lower() for word in SKIP)
    ]
    # Prefer shallower paths because entry points usually live near the root.
    candidates.sort(key=lambda path: path.count("/"))
    return candidates[:n]


def readme_headings(readme: str) -> list[str]:
    """Returns up to MAX_README_HEADINGS markdown heading lines from a README."""
    return [line.strip() for line in readme.splitlines() if line.startswith("#")][:MAX_README_HEADINGS]


def review_repo(username: str, repo: dict, job_input: str) -> str:
    """Asks the heavy LLM for a concise recruiter-style review of one repo."""
    # Fetch only non-empty snippets so blank files are never sent as code.
    snippets = []
    for path in pick_code_files(repo["structure"]):
        content = get_file(username, repo["name"], path)
        if content.strip():
            snippets.append(f"--- {path} ---\n{content}")
    code = "\n\n".join(snippets)

    prompt = (
        "You are a senior technical recruiter reviewing a candidate's GitHub repo "
        "for the supplied job description or role. Be honest and specific, no flattery.\n"
        "Write under 250 words in exactly three parts:\n"
        "1. What a recruiter would notice first\n"
        "2. Red flags\n"
        "3. Top 3 fixes, most important first\n"
        "Only call something missing if it is absent from the data below. "
        "The README text is cut short, so use its section list to judge it. "
        "If unsure, say it is not visible. "
        "Comment on the code quality if code is shown. "
        "If no code is shown, say the review is based on README and structure only.\n\n"
        f"Job description or role: {job_input[:MAX_JOB_INPUT_CHARS]}\n\n"
        f"Repo: {repo['name']}\n"
        f"Scores (1-10): {repo.get('scores', {})}\n"
        f"Commits: {summarize_commits(repo['commits'])}\n"
        f"Files: {', '.join(clean_structure(repo['structure']))}\n"
        f"README section titles: {readme_headings(repo['readme'])}\n"
        f"README start (first {MAX_README_PREVIEW_CHARS} chars): {repo['readme'][:MAX_README_PREVIEW_CHARS]}\n\n"
        f"Code:\n{code or '(none)'}"
    )
    return ask_llm(prompt, HEAVY_MODEL)


if __name__ == "__main__":
    from backend.agent.filter import filter_repos
    from backend.agent.keywords import get_keywords
    from backend.agent.scorer import score_all
    from backend.github_api.fetch import fetch_profile

    repos = fetch_profile("SutikshanUpman")
    job_input = "AI Engineer working with Python, FastAPI, RAG, LLMs, Docker"
    keywords = get_keywords(job_input)
    best = pick_top(score_all(filter_repos(repos, keywords)))
    print("picked:", [r["name"] for r in best])
    print(review_repo("SutikshanUpman", best[0], job_input))
