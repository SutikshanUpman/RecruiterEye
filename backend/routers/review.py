import groq
import requests
from fastapi import APIRouter, HTTPException
from github import GithubException
from pydantic import BaseModel, Field, field_validator

from backend.agent.filter import filter_repos
from backend.agent.keywords import get_keywords
from backend.agent.reviewer import pick_top, review_repo
from backend.agent.scorer import score_all
from backend.core.errors import ReviewError
from backend.db.store import get_review, list_reviews, save_review
from backend.github_api.fetch import fetch_profile

router = APIRouter(tags=["reviews"])

# Funnel limits: pehle cheap model aur TF-IDF, big model sirf top 2 repos pe.
TOP_FILTERED_REPOS = 4
TOP_REVIEWED_REPOS = 2


class ReviewRequest(BaseModel):
    username: str = Field(
        min_length=1,
        max_length=39,
        pattern=r"^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$",
        description="GitHub username, without a profile URL.",
    )
    job_input: str = Field(
        min_length=1,
        max_length=3000,
        description="Job description or job role to review the repositories against.",
    )

    @field_validator("username", "job_input", mode="before")
    @classmethod
    def strip_whitespace(cls, value):
        return value.strip() if isinstance(value, str) else value


class RepositoryReview(BaseModel):
    name: str
    url: str
    relevance: float
    scores: dict[str, int | float]
    total: float
    review: str


class ReviewResponse(BaseModel):
    username: str
    keywords: list[str]
    repos_fetched: int
    repos_scored: int
    reviews: list[RepositoryReview]


def _github_http_error(status: int | None, exc: Exception) -> HTTPException:
    # Raw GitHub error text user ko nahi dikhana, sirf safe aur clear HTTP message dena hai.
    if status == 401:
        return HTTPException(503, "GitHub authentication failed. Check the server's GITHUB_TOKEN.")
    if status == 404:
        return HTTPException(404, "GitHub user or repository not found.")
    if status in (403, 429):
        return HTTPException(503, "GitHub access is unavailable or rate limited. Please try again later.")
    return HTTPException(502, "GitHub could not complete the request.")


@router.post("/review", response_model=ReviewResponse)
def review_profile(request: ReviewRequest) -> ReviewResponse:
    """Rank and score relevant repositories, then deeply review up to two."""
    try:
        return run_review(request)
    except ReviewError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    except (groq.APITimeoutError, requests.Timeout) as exc:
        raise HTTPException(504, "An upstream service timed out. Please try again.") from exc
    except groq.RateLimitError as exc:
        raise HTTPException(503, "Groq rate limit reached. Please try again later.") from exc
    except groq.AuthenticationError as exc:
        raise HTTPException(503, "Groq authentication failed. Check the server's GROQ_API_KEY.") from exc
    except groq.APIError as exc:
        raise HTTPException(502, "Groq could not complete the review. Please try again.") from exc
    except GithubException as exc:
        raise _github_http_error(exc.status, exc) from exc
    except requests.RequestException as exc:
        status = exc.response.status_code if exc.response is not None else None
        raise _github_http_error(status, exc) from exc


def run_review(request: ReviewRequest) -> ReviewResponse:
    # 1. Pinned repos lao; agar pinned nahi hain to non-fork public repos lao.
    repos = fetch_profile(request.username)
    if not repos:
        # Koi repo hi nahi mila to faltu LLM call karke quota waste mat karo.
        return ReviewResponse(
            username=request.username,
            keywords=[],
            repos_fetched=0,
            repos_scored=0,
            reviews=[],
        )

    # 2–4. Cheap funnel: 20b se keywords, TF-IDF se top 4, phir 20b se scoring.
    keywords = get_keywords(request.job_input)
    filtered = filter_repos(repos, keywords, top_n=TOP_FILTERED_REPOS)
    scored = score_all(filtered)

    # 5. Expensive step: sirf top 2 repos pe 120b model se deep review.
    selected = pick_top(scored, n=TOP_REVIEWED_REPOS)
    reviews = [
        RepositoryReview(
            name=repo["name"],
            url=repo["url"],
            relevance=repo.get("relevance", 0),
            scores=repo["scores"],
            total=repo["total"],
            review=review_repo(request.username, repo, request.job_input),
        )
        for repo in selected
    ]
    result = ReviewResponse(
        username=request.username,
        keywords=keywords,
        repos_fetched=len(repos),
        repos_scored=len(scored),
        reviews=reviews,
    )
    if reviews:
        save_review(request.username, request.job_input, result.model_dump())
    return result


@router.get("/reviews")
def recent_reviews() -> list[dict]:
    """Lists up to 10 most recent saved reviews from SQLite."""
    return list_reviews()


@router.get("/reviews/{review_id}", response_model=ReviewResponse)
def read_review(review_id: int) -> dict:
    """Loads one saved review from SQLite without calling GitHub or Groq."""
    saved = get_review(review_id)
    if saved is None:
        raise HTTPException(404, "Saved review not found.")
    return saved
