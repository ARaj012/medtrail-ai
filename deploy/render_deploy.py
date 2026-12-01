"""Deploys the OCR and ML services to Render (FREE web services, Singapore) - Member 2.

Images (public, no secrets inside) are on Docker Hub:
    docker.io/anupamraj012/medtrail-ocr:<tag>, docker.io/anupamraj012/medtrail-ml:<tag>

Run from the repository root:
    .venv\\Scripts\\python deploy\\render_deploy.py create     # create both services + set Supabase secrets
    .venv\\Scripts\\python deploy\\render_deploy.py status     # show URLs and deploy state
    .venv\\Scripts\\python deploy\\render_deploy.py release ocr 1.1   # switch a service to a new image tag

Reads RENDER_API_KEY from deploy/.env (gitignored) and GEMINI_API_KEY from ai-ml-service/.env.
A NEW random MEDTRAIL_SERVICE_KEY is generated and stored ONLY as an environment variable on
both Render services and as a Supabase secret. No secret is ever printed.
If Render answers 402 (payment required) the script stops: the project budget is Rs 0.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = "https://api.render.com/v1"
DOCKER_USER = "anupamraj012"
TAG = os.environ.get("MEDTRAIL_IMAGE_TAG", "1.0")
REGION = "singapore"
SERVICES = {"ocr": "medtrail-ocr", "ml": "medtrail-ml"}


def env_value(path: Path, name: str) -> str | None:
    if not path.exists():
        return None
    m = re.search(rf"^{name}=(.*)$", path.read_text(encoding="utf-8"), re.M)
    return m.group(1).strip().strip("'\"") or None if m else None


RENDER_KEY = env_value(ROOT / "deploy" / ".env", "RENDER_API_KEY")
if not RENDER_KEY:
    sys.exit("RENDER_API_KEY not found in deploy/.env")


def call(method: str, path: str, body: dict | None = None, attempts: int = 4):
    """One Render API call. Dropped connections (unstable internet) are retried; HTTP errors are not."""
    for attempt in range(1, attempts + 1):
        req = urllib.request.Request(f"{API}{path}", method=method,
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": f"Bearer {RENDER_KEY}", "Accept": "application/json",
                                              "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            if e.code == 402:
                sys.exit("STOPPED: Render asks for payment information (402). Budget is Rs 0, nothing more was done.")
            raise SystemExit(f"Render API error {e.code} on {method} {path}: {msg}")
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
            if attempt == attempts:
                raise SystemExit(f"Network problem talking to Render ({type(e).__name__}); nothing was changed. "
                                 "Check the internet connection and run the command again.")
            print(f"  network problem ({type(e).__name__}), retrying in {5 * attempt} s ...")
            time.sleep(5 * attempt)


def owner_id() -> str:
    owners = call("GET", "/owners?limit=5")
    return owners[0]["owner"]["id"]


def existing() -> dict[str, dict]:
    found = {}
    for item in call("GET", "/services?limit=50") or []:
        s = item["service"]
        if s["name"] in SERVICES.values():
            found[s["name"]] = s
    return found


def create() -> None:
    have = existing()
    if have:
        sys.exit(f"Already exist: {', '.join(have)}. Nothing created (delete them in the dashboard to recreate).")
    owner = owner_id()
    service_key = secrets.token_hex(32)
    gemini = env_value(ROOT / "ai-ml-service" / ".env", "GEMINI_API_KEY")
    urls = {}
    for kind, name in SERVICES.items():
        env = [{"key": "MEDTRAIL_SERVICE_KEY", "value": service_key}, {"key": "PORT", "value": "10000"}]
        if kind == "ml" and gemini:
            env.append({"key": "GEMINI_API_KEY", "value": gemini})
        body = {
            "type": "web_service", "name": name, "ownerId": owner,
            "image": {"ownerId": owner, "imagePath": f"docker.io/{DOCKER_USER}/{name}:{TAG}"},
            "envVars": env,
            "serviceDetails": {"runtime": "image", "plan": "free", "region": REGION,
                               "healthCheckPath": "/health", "numInstances": 1},
        }
        result = call("POST", "/services", body)
        service = result["service"]
        urls[kind] = service["serviceDetails"]["url"]
        print(f"created {name}: plan={service['serviceDetails'].get('plan')} url={urls[kind]}")
    print("Gemini key on ML service:", "yes" if gemini else "NOT FOUND (template summaries only)")

    fd, tmp = tempfile.mkstemp(suffix=".env")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(f"MEDTRAIL_SERVICE_KEY={service_key}\nOCR_SERVICE_URL={urls['ocr']}\n"
                    f"ML_SERVICE_URL={urls['ml']}\nUSE_MOCK_OCR=false\n")
        npx = "npx.cmd" if os.name == "nt" else "npx"
        done = subprocess.run([npx, "supabase", "secrets", "set", "--env-file", tmp, "--yes"],
                              cwd=ROOT / "backend", capture_output=True, text=True)
        print("Supabase secrets:", "set" if done.returncode == 0 else f"FAILED ({done.returncode})")
        if done.returncode != 0:
            print((done.stdout + done.stderr)[-400:].replace(service_key, "<hidden>"))
    finally:
        os.remove(tmp)


def release() -> None:
    """release <ocr|ml> <tag>: point the service at docker.io/<user>/<name>:<tag> and redeploy.
    Push the image first:  docker push anupamraj012/medtrail-ocr:<tag>"""
    if len(sys.argv) != 4 or sys.argv[2] not in SERVICES:
        sys.exit("usage: render_deploy.py release <ocr|ml> <tag>")
    name, tag = SERVICES[sys.argv[2]], sys.argv[3]
    service = existing().get(name)
    if not service:
        sys.exit(f"{name} does not exist; run 'create' first")
    owner = owner_id()
    call("PATCH", f"/services/{service['id']}",
         {"image": {"ownerId": owner, "imagePath": f"docker.io/{DOCKER_USER}/{name}:{tag}"}})
    deploy = call("POST", f"/services/{service['id']}/deploys", {})
    print(f"{name}: image tag {tag}, deploy {deploy.get('id', '?')} started ({deploy.get('status', '?')})")


def status() -> None:
    for name, s in existing().items():
        deploys = call("GET", f"/services/{s['id']}/deploys?limit=1") or []
        state = deploys[0]["deploy"]["status"] if deploys else "none"
        print(f"{name}: plan={s['serviceDetails'].get('plan')} suspended={s['suspended']} "
              f"deploy={state} url={s['serviceDetails'].get('url')}")


if __name__ == "__main__":
    {"create": create, "status": status, "release": release}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: print(__doc__))()
