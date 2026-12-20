import os
from dotenv import load_dotenv

# Load variables from a local .env file into the process environment.
load_dotenv()

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
