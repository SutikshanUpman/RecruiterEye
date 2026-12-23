import os
from dotenv import load_dotenv

# Local .env file se saari keys environment variables mein load karta hai.
load_dotenv()

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
