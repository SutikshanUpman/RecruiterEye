import json

from backend.agent.llm import ask_llm
from backend.core.errors import ReviewError

JUNK_PATHS = ("__pycache__", ".ipynb_checkpoints", "node_modules", ".DS_Store")
EXPECTED_SCORE_KEYS = {"commit_history", "structure", "readme"}
MAX_PATHS = 50
MAX_README_CHARS = 1500
MAX_COMMIT_MESSAGES = 15


def summarize_commits(commits: list[dict]) -> str:
    """Turns recent commit metadata into a single factual summary line."""
    if not commits:
        return "no commits"
    dates = sorted(c["date"][:10] for c in commits)
    messages = "; ".join(c["message"] for c in commits[:MAX_COMMIT_MESSAGES])
    return f"{len(commits)} latest commits between {dates[0]} and {dates[-1]}. Messages: {messages}"


def clean_structure(paths: list[str]) -> list[str]:
    """Drops generated/noisy paths and keeps at most MAX_PATHS entries."""
    kept = [p for p in paths if not any(junk in p for junk in JUNK_PATHS)]
    return kept[:MAX_PATHS]


def score_repo(repo: dict) -> dict[str, int]:
    """Asks the cheap LLM to score commit_history, structure, and readme (1–10)."""
    prompt = (
        "You are a recruiter reviewing a GitHub repo. Rate each item from 1 to 10.\n"
        "- commit_history: steady, meaningful commits over time (not one upload, not messages like 'update')\n"
        "- structure: organised folders, config, tests, looks like a real project\n"
        "- readme: explains what it does and how to run it, clear\n"
        'Reply with JSON only, no other text, like: {"commit_history": 7, "structure": 5, "readme": 8}\n\n'
        f"Repo: {repo['name']}\n"
        f"Commits: {summarize_commits(repo['commits'])}\n"
        f"Files: {', '.join(clean_structure(repo['structure']))}\n"
        f"README (first {MAX_README_CHARS} chars): {repo['readme'][:MAX_README_CHARS]}"
    )
    reply = ask_llm(prompt)

    # Model kabhi extra text ya ```json fences laga deta hai, isliye { se } tak slice karte hain.
    start, end = reply.find("{"), reply.rfind("}") + 1
    try:
        scores = json.loads(reply[start:end])
    except json.JSONDecodeError as exc:
        raise ReviewError("The model returned invalid repository scores. Please try again.") from exc

    # Python mein bool bhi int ka subclass hai (True == 1), isliye `type(v) is not int` zaroori hai.
    if (
        not isinstance(scores, dict)
        or set(scores) != EXPECTED_SCORE_KEYS
        or any(type(v) is not int or not 1 <= v <= 10 for v in scores.values())
    ):
        raise ReviewError("The model returned invalid repository scores. Please try again.")
    return scores


def score_all(repos: list[dict]) -> list[dict]:
    """Scores each repo, stores `scores` and `total`, and sorts highest first."""
    for repo in repos:
        scores = score_repo(repo)
        repo["scores"] = scores
        repo["total"] = sum(scores.values())
    return sorted(repos, key=lambda r: r["total"], reverse=True)


if __name__ == "__main__":
    from backend.agent.filter import filter_repos
    from backend.agent.keywords import get_keywords
    from backend.github_api.fetch import fetch_profile

    repos = fetch_profile("SutikshanUpman")
    keywords = get_keywords("AI Engineer working with Python, FastAPI, RAG, LLMs, Docker")
    for r in score_all(filter_repos(repos, keywords)):
        print(r["total"], r["name"], r["scores"])
