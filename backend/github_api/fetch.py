import time

import requests
from github import Auth, Github, GithubException

from backend.core.errors import ReviewError

REQUEST_TIMEOUT_SECONDS = 15
DEFAULT_COMMIT_LIMIT = 30
DEFAULT_FILE_CHAR_LIMIT = 2000

gh = None


def _get_token() -> str:
    # Lazy import isliye rakha hai taaki /health aur tests bina .env ke chal sakein.
    from backend.core.config import GITHUB_TOKEN

    if not GITHUB_TOKEN:
        raise ReviewError("GitHub is not configured on the server.", 503)
    return GITHUB_TOKEN


def get_github() -> Github:
    """Returns a lazily initialized PyGithub client with no SDK retries."""
    global gh
    if gh is None:
        gh = Github(auth=Auth.Token(_get_token()), timeout=REQUEST_TIMEOUT_SECONDS, retry=0)
    return gh


def get_repos(username: str) -> list[dict]:
    """Returns the user's non-fork repositories as [{"name", "url"}]."""
    user = get_github().get_user(username)
    return [{"name": r.name, "url": r.html_url} for r in user.get_repos() if not r.fork]


def get_pinned(username: str) -> list[dict]:
    """Returns the user's owned pinned repos via GraphQL as [{"name", "url"}]."""
    query = """
    query($login: String!) {
      user(login: $login) {
        pinnedItems(first: 6, types: REPOSITORY) {
          nodes { ... on Repository { name url owner { login } } }
        }
      }
    }
    """
    response = requests.post(
        "https://api.github.com/graphql",
        json={"query": query, "variables": {"login": username}},
        headers={"Authorization": f"Bearer {_get_token()}"},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    response.raise_for_status()

    try:
        data = response.json()
        errors = data.get("errors") or []
        if errors:
            types = {e.get("type") for e in errors}
            if "RATE_LIMITED" in types:
                raise ReviewError("GitHub rate limit reached. Please try again later.", 503)
            if "NOT_FOUND" in types:
                raise ReviewError("GitHub user not found.", 404)
            raise ReviewError("GitHub could not fetch pinned repositories.")

        user = data["data"]["user"]
        if user is None:
            raise ReviewError("GitHub user not found.", 404)

        nodes = user["pinnedItems"]["nodes"]
        if not isinstance(nodes, list):
            raise ValueError("Invalid pinned repositories")

        # Sirf usi user ke owned repos rakho (login check case-insensitive hai).
        return [
            {"name": node["name"], "url": node["url"]}
            for node in nodes
            if node["owner"]["login"].lower() == username.lower()
        ]
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise ReviewError("GitHub returned an invalid profile response.") from exc


def _resolve_repo(username: str, repo_name: str, repo=None):
    """Uses an already-fetched PyGithub repo object when available."""
    return repo if repo is not None else get_github().get_repo(f"{username}/{repo_name}")


def get_readme(username: str, repo_name: str, repo=None) -> str:
    """Returns the README text of a repo, or "" if missing or non-UTF-8."""
    repo = _resolve_repo(username, repo_name, repo)
    try:
        return repo.get_readme().decoded_content.decode("utf-8")
    except GithubException as exc:
        if exc.status == 404:
            return ""
        raise
    except UnicodeDecodeError:
        return ""


def get_structure(username: str, repo_name: str, repo=None) -> list[str]:
    """Returns all file (blob) paths in a repo, or [] if the repo is empty."""
    repo = _resolve_repo(username, repo_name, repo)
    try:
        tree = repo.get_git_tree(repo.default_branch, recursive=True)
        return [item.path for item in tree.tree if item.type == "blob"]
    except GithubException as exc:
        # GitHub empty repo (zero commits) pe 409 deta hai — use real error mat mano.
        if exc.status == 409:
            return []
        raise


def get_commits(username: str, repo_name: str, limit: int = DEFAULT_COMMIT_LIMIT, repo=None) -> list[dict]:
    """Returns up to `limit` latest commits as [{"message", "date"}]."""
    repo = _resolve_repo(username, repo_name, repo)
    try:
        return [
            {
                "message": c.commit.message.split("\n")[0],
                "date": c.commit.author.date.isoformat(),
            }
            for c in repo.get_commits()[:limit]
        ]
    except GithubException as exc:
        if exc.status == 409:
            return []
        raise


def get_file(username: str, repo_name: str, path: str, limit: int = DEFAULT_FILE_CHAR_LIMIT, repo=None) -> str:
    """Returns up to `limit` characters of a file (marked if truncated), or "" if unreadable."""
    repo = _resolve_repo(username, repo_name, repo)
    try:
        text = repo.get_contents(path).decoded_content.decode("utf-8")
        if len(text) > limit:
            return f"{text[:limit]}\n... [truncated at {limit} chars]"
        return text
    except GithubException as exc:
        if exc.status == 404:
            return ""
        raise
    except UnicodeDecodeError:
        return ""


def fetch_profile(username: str) -> list[dict]:
    """Fetches pinned repos (or non-fork repos if none are pinned) with metadata."""
    repos = get_pinned(username) or get_repos(username)
    for repo in repos:
        # Ek hi baar repo object fetch karo, taaki 3 metadata calls mein extra API hit na ho.
        repo_obj = get_github().get_repo(f"{username}/{repo['name']}")
        repo["readme"] = get_readme(username, repo["name"], repo=repo_obj)
        repo["structure"] = get_structure(username, repo["name"], repo=repo_obj)
        repo["commits"] = get_commits(username, repo["name"], repo=repo_obj)
    return repos


if __name__ == "__main__":
    start = time.time()
    data = fetch_profile("SutikshanUpman")
    for r in data:
        print(r["name"], "|", len(r["readme"]), "chars |", len(r["structure"]), "files |", len(r["commits"]), "commits")
    print(len(data), "repos in", round(time.time() - start), "seconds")
