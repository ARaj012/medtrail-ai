import io

import pytest
from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas

from app.main import app

KEY = "test-key-" + "0" * 40
client = TestClient(app)


@pytest.fixture(autouse=True)
def service_key(monkeypatch):
    monkeypatch.setenv("MEDTRAIL_SERVICE_KEY", KEY)


def make_pdf(lines):
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 800
    for line in lines:
        c.drawString(50, y, line)
        y -= 18
    c.save()
    return buf.getvalue()


REPORT = make_pdf([
    "City Diagnostics Laboratory", "Patient Name: Synthetic Patient A    Phone: 90000 00000",
    "Report Date: 20/10/2026", "HbA1c 6.8 % 4.0 - 5.6", "S. Creatinine 1.1 mg/dL 0.6 - 1.2",
])


def post(data=REPORT, key=KEY, name="r.pdf"):
    headers = {"X-Service-Key": key} if key else {}
    return client.post("/ocr/extract", files={"file": (name, data, "application/pdf")}, headers=headers)


def test_health_is_open():
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_key_required():
    assert post(key=None).status_code == 401
    assert post(key="wrong").status_code == 401


def test_missing_server_key_fails_closed(monkeypatch):
    monkeypatch.delenv("MEDTRAIL_SERVICE_KEY")
    assert post().status_code == 503


def test_extract_digital_pdf():
    r = post()
    assert r.status_code == 200
    out = r.json()
    assert out["method"] == "pdf_text"
    assert out["report_date"] == "2026-10-20" and out["lab_name"] == "City Diagnostics Laboratory"
    got = {t["test_name"]: (t["value"], t["unit"]) for t in out["test_results"]}
    assert got == {"HbA1c": (6.8, "%"), "Serum Creatinine": (1.1, "mg/dL")}
    assert "synthetic patient" not in r.text.lower() and "90000" not in r.text


def test_rejects_other_files():
    assert post(data=b"<html>not a report</html>", name="x.pdf").status_code == 415
    assert post(data=b"").status_code == 400


def test_rejects_large_files():
    assert post(data=b"%PDF" + b"0" * (10 * 1024 * 1024)).status_code == 413
