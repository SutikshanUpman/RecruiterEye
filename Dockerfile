# Small official Python 3.10 image.
FROM python:3.10-slim

# Print logs right away and skip writing .pyc files inside the container.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Install Python packages first so Docker reuses this layer when code changes.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy only the app code. Pass .env at runtime with: docker run --env-file .env
COPY backend ./backend

EXPOSE 8000

# Use the host's PORT env var when deployed (defaults to 8000 locally).
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
