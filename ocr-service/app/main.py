"""MedTrail OCR + duplicate-checker service (Member 4).

GET  /health             open, no data
POST /ocr/extract        X-Service-Key required. multipart: file (PDF/JPG/PNG), optional report_date
POST /duplicates/check   X-Service-Key required. JSON, see app/duplicates.py

Request bodies and files are never logged or stored.
"""

from __future__ import annotations

import hmac
import logging
import os

from fastapi import Depends, FastAPI, File, Form, Header, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from .duplicates import DuplicateRequest, check
from .extract import UnsupportedFile, extract_lines
from .parse import parse_lines

MAX_FILE_BYTES = 10 * 1024 * 1024   # same limit as the Supabase "reports" bucket
log = logging.getLogger("medtrail.ocr")

app = FastAPI(title="MedTrail OCR and duplicate checker", version="0.1.0")


class ServiceError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


@app.exception_handler(ServiceError)
async def _service_error(_: Request, err: ServiceError):
    return JSONResponse({"error": err.code, "message": err.message}, status_code=err.status)


@app.exception_handler(RequestValidationError)
async def _invalid(_: Request, err: RequestValidationError):
    details = [{"field": ".".join(str(p) for p in e["loc"]), "problem": e["msg"]} for e in err.errors()]
    return JSONResponse({"error": "invalid_input", "message": "The request does not match the format.",
                         "details": details}, status_code=422)


@app.exception_handler(Exception)
async def _unexpected(_: Request, err: Exception):
    log.error("internal_error %s", type(err).__name__)   # no request data in logs
    return JSONResponse({"error": "internal_error", "message": "Something went wrong."}, status_code=500)


def require_service_key(x_service_key: str | None = Header(default=None)) -> None:
    expected = os.environ.get("MEDTRAIL_SERVICE_KEY", "")
    if not expected:   # fail closed: a missing secret must never open the service
        raise ServiceError(503, "not_configured", "The service key is not configured on the server.")
    if not x_service_key or not hmac.compare_digest(x_service_key, expected):
        raise ServiceError(401, "unauthorised", "Missing or wrong X-Service-Key.")


@app.get("/health")
def health():
    return {"status": "ok", "service": "medtrail-ocr", "key_configured": bool(os.environ.get("MEDTRAIL_SERVICE_KEY"))}


@app.post("/ocr/extract", dependencies=[Depends(require_service_key)])
async def ocr_extract(file: UploadFile = File(...), report_date: str | None = Form(default=None),
                      report_id: str | None = Form(default=None)):
    data = await file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise ServiceError(413, "file_too_large", "The file is larger than 10 MB.")
    if not data:
        raise ServiceError(400, "empty_file", "The file is empty.")
    try:
        # OCR is slow CPU work (40-50 s for a photo on Render's free 0.1 CPU). Running it in a
        # worker thread keeps the server free to answer /health; otherwise Render's 5-second
        # health check fails and the service is restarted in the middle of the job (HTTP 502).
        lines, method = await run_in_threadpool(extract_lines, data)
    except UnsupportedFile as err:
        raise ServiceError(415, "unsupported_file", str(err)) from err
    result = parse_lines(lines, report_date_hint=report_date)
    result["method"] = method
    return result


@app.post("/duplicates/check", dependencies=[Depends(require_service_key)])
def duplicates_check(request: DuplicateRequest):
    return check(request)
