# MedTrail ML/AI service (Member 5). Runs locally with Docker and on Hugging Face Spaces
# (Docker SDK, port 7860). Secrets (GEMINI_API_KEY, MEDTRAIL_SERVICE_KEY) come from the
# environment / Space secrets, never from the image.
FROM python:3.14-slim

# XGBoost needs the OpenMP runtime
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Hugging Face Spaces runs containers as user 1000
RUN useradd -m -u 1000 app
WORKDIR /home/app/service

COPY requirements-service.txt .
RUN pip install --no-cache-dir -r requirements-service.txt

# Only what the API needs: code, trained models and the three synthetic example patients
COPY --chown=app:app src ./src
COPY --chown=app:app models ./models
COPY --chown=app:app datasets/synthetic_patients/*.json ./datasets/synthetic_patients/
USER app

# Summary cache in a writable temporary folder
ENV MEDTRAIL_CACHE_DIR=/tmp/medtrail-summary-cache \
    PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn src.api.main:app --host 0.0.0.0 --port ${PORT}"]
