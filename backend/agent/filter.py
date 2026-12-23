from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def filter_repos(repos: list[dict], keywords: list[str], top_n: int = 4) -> list[dict]:
    """Ranks repos by TF-IDF cosine similarity to keywords and returns top_n."""
    if not repos or not keywords:
        return repos[:top_n]

    # Repo name, README aur file paths ko milake ek searchable text document banao.
    texts = [f"{r['name']} {r['readme']} {' '.join(r['structure'])}" for r in repos]
    query = " ".join(keywords)

    vectorizer = TfidfVectorizer(stop_words="english")
    analyze = vectorizer.build_analyzer()
    # Agar sirf stop words hain to TfidfVectorizer crash (ValueError) na kare, isliye pehle check.
    if not any(analyze(text) for text in texts + [query]):
        for repo in repos[:top_n]:
            repo["relevance"] = 0.0
        return repos[:top_n]

    # Repos + query ko ek saath fit karo; aakhiri row (matrix[-1]) query vector hoti hai.
    matrix = vectorizer.fit_transform(texts + [query])
    scores = cosine_similarity(matrix[-1], matrix[:-1])[0]

    ranked = sorted(zip(scores, repos), key=lambda pair: pair[0], reverse=True)
    result = []
    for score, repo in ranked[:top_n]:
        repo["relevance"] = round(float(score), 3)
        result.append(repo)
    return result


if __name__ == "__main__":
    from backend.agent.keywords import get_keywords
    from backend.github_api.fetch import fetch_profile

    repos = fetch_profile("SutikshanUpman")
    keywords = get_keywords("AI Engineer working with Python, FastAPI, RAG, LLMs, Docker")
    for r in filter_repos(repos, keywords):
        print(r["relevance"], r["name"])
