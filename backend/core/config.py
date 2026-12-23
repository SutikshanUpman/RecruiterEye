import os
from dotenv import load_dotenv

# Local .env file se saari keys environment variables mein load karta hai.
load_dotenv()

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")

# Optional PayPal Sandbox credentials (sirf demo checkout ke liye; real paisa nahi).
PAYPAL_CLIENT_ID = os.getenv("PAYPAL_CLIENT_ID")
PAYPAL_CLIENT_SECRET = os.getenv("PAYPAL_CLIENT_SECRET")
