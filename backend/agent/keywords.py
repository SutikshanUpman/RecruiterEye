from backend.agent.llm import ask_llm
from backend.core.errors import ReviewError

MAX_JOB_INPUT_CHARS = 3000
MAX_KEYWORDS = 15
MAX_KEYWORD_LENGTH = 100


def get_keywords(job_input: str) -> list[str]:
    """Turns a job description or job role into 1–15 lowercase skill keywords."""
    prompt = (
        "Extract the technical skill keywords a recruiter would look for "
        "from this job description or job role.\n"
        "Rules: return 10 to 15 keywords, lowercase, comma-separated, "
        "no explanation, no numbering.\n\n"
        f"Job input: {job_input[:MAX_JOB_INPUT_CHARS]}"
    )
    reply = ask_llm(prompt)

    # Comma/newline pe todke lowercase karo aur dict.fromkeys se duplicates hatao (order safe rahega).
    raw = [part.strip().lower() for part in reply.replace("\n", ",").split(",")]
    keywords = list(dict.fromkeys(k for k in raw if k))

    if not keywords or len(keywords) > MAX_KEYWORDS or any(len(k) > MAX_KEYWORD_LENGTH for k in keywords):
        raise ReviewError("The model returned invalid skill keywords. Please try again.")
    return keywords


if __name__ == "__main__":
    jd = (
        "AI Engineer Intern using Python, FastAPI, RAG pipelines, ChromaDB, "
        "prompt engineering, Git, Docker, REST APIs, PyTorch, and SQL."
    )
    print(get_keywords(jd))
