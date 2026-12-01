"""Deploys the OCR and ML services to Hugging Face Spaces (free CPU, Docker) - Member 2.

Run from the repository root, after `.venv\\Scripts\\hf.exe auth login` (Write token):
    .venv\\Scripts\\python deploy\\hf_deploy.py upload     # create the Spaces (if needed) and upload code
    .venv\\Scripts\\python deploy\\hf_deploy.py secrets    # NEW shared service key + Gemini key + Supabase secrets

Secrets are never printed or written to disk outside gitignored places:
- MEDTRAIL_SERVICE_KEY: a new random key, set as a secret on BOTH Spaces and in Supabase.
- GEMINI_API_KEY: read from ai-ml-service/.env and set as a secret on the ML Space only.
- Supabase gets OCR_SERVICE_URL, ML_SERVICE_URL, USE_MOCK_OCR=false via a temporary
  file that is deleted straight away.
The Space code is public (free plan); it contains no secrets and only synthetic example data.
"""

from __future__ import annotations

import os
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[1]
api = HfApi()
OWNER = api.whoami()["name"]

SPACES = {
    "ocr": {
        "name": "medtrail-ocr",
        "folder": ROOT / "ocr-service",
        "allow": ["Dockerfile", "requirements.txt", "app/*.py", "rules/*.csv"],
        "title": "MedTrail OCR", "emoji": "🧾",
        "about": "Lab-report OCR and duplicate test checker for MedTrail (college project, synthetic data only).",
    },
    "ml": {
        "name": "medtrail-ml",
        "folder": ROOT / "ai-ml-service",
        "allow": ["Dockerfile", "requirements-service.txt", "src/**/*.py", "models/*.joblib", "models/*.json",
                  "datasets/synthetic_patients/*.json"],
        "title": "MedTrail ML", "emoji": "🩺",
        "about": "Risk screening estimates and grounded summaries for MedTrail (college project, synthetic data only).",
    },
}


def repo_id(key: str) -> str:
    return f"{OWNER}/{SPACES[key]['name']}"


def url(key: str) -> str:
    return f"https://{OWNER.lower()}-{SPACES[key]['name']}.hf.space"


def space_readme(s: dict) -> str:
    return f"""---
title: {s['title']}
emoji: {s['emoji']}
colorFrom: blue
colorTo: green
sdk: docker
app_port: 7860
pinned: false
short_description: {s['about'][:60]}
---

# {s['title']}

{s['about']}

- Outputs are decision aids, **not diagnoses**. Never upload real patient records.
- All analysis endpoints need the `X-Service-Key` header; only the MedTrail backend has it.
- `GET /health` is open. Source and documentation: the MedTrail project repository.
"""


def upload() -> None:
    for key, s in SPACES.items():
        rid = repo_id(key)
        api.create_repo(rid, repo_type="space", space_sdk="docker", private=False, exist_ok=True)
        api.upload_folder(repo_id=rid, repo_type="space", folder_path=s["folder"], allow_patterns=s["allow"],
                          ignore_patterns=["**/__pycache__/**", "*.pyc", ".env"],
                          commit_message="Deploy MedTrail service")
        api.upload_file(repo_id=rid, repo_type="space", path_or_fileobj=space_readme(s).encode("utf-8"),
                        path_in_repo="README.md", commit_message="Space card")
        print(f"uploaded {rid}  ->  {url(key)}")


def read_env_value(path: Path, name: str) -> str | None:
    if not path.exists():
        return None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip().startswith(f"{name}="):
            value = line.split("=", 1)[1].strip().strip('"').strip("'")
            return value or None
    return None


def set_secrets() -> None:
    key = secrets.token_hex(32)
    for k in SPACES:
        api.add_space_secret(repo_id(k), "MEDTRAIL_SERVICE_KEY", key,
                             description="Shared with the MedTrail Supabase Edge Functions")
    gemini = read_env_value(ROOT / "ai-ml-service" / ".env", "GEMINI_API_KEY")
    if gemini:
        api.add_space_secret(repo_id("ml"), "GEMINI_API_KEY", gemini, description="Gemini free tier")
    print(f"Space secrets set (service key on both; Gemini key on ML: {'yes' if gemini else 'NOT FOUND'})")

    # Supabase secrets through a temporary file that is removed at once
    fd, tmp = tempfile.mkstemp(suffix=".env")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(f"MEDTRAIL_SERVICE_KEY={key}\nOCR_SERVICE_URL={url('ocr')}\n"
                    f"ML_SERVICE_URL={url('ml')}\nUSE_MOCK_OCR=false\n")
        npx = "npx.cmd" if os.name == "nt" else "npx"
        done = subprocess.run([npx, "supabase", "secrets", "set", "--env-file", tmp, "--yes"],
                              cwd=ROOT / "backend", capture_output=True, text=True)
        print("Supabase secrets:", "set" if done.returncode == 0 else f"FAILED ({done.returncode})")
        if done.returncode != 0:
            print(done.stderr[-500:].replace(key, "<hidden>"))
    finally:
        os.remove(tmp)


if __name__ == "__main__":
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    if action == "upload":
        upload()
    elif action == "secrets":
        set_secrets()
    else:
        print(__doc__)
