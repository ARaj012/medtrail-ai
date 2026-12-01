"""/health must keep answering while a slow OCR job runs (Render restarts a service whose
health check takes longer than 5 seconds)."""
import asyncio
import io
import time

import httpx
import pytest
from PIL import Image

import app.main as main


@pytest.mark.anyio
async def test_health_answers_while_ocr_is_busy(monkeypatch):
    monkeypatch.setenv("MEDTRAIL_SERVICE_KEY", "k" * 40)

    def slow_extract(data):            # stands in for a 40-second OCR on a tiny CPU
        time.sleep(2.0)
        return [], "image_ocr"
    monkeypatch.setattr(main, "extract_lines", slow_extract)

    buf = io.BytesIO()
    Image.new("RGB", (10, 10), "white").save(buf, format="PNG")
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        ocr = asyncio.create_task(client.post("/ocr/extract", headers={"X-Service-Key": "k" * 40},
                                              files={"file": ("x.png", buf.getvalue(), "image/png")}))
        await asyncio.sleep(0.3)        # OCR is now running
        start = time.perf_counter()
        health = await client.get("/health")
        waited = time.perf_counter() - start
        assert health.status_code == 200
        assert waited < 0.5, f"/health waited {waited:.2f} s for the OCR job"
        assert (await ocr).status_code == 200


@pytest.fixture
def anyio_backend():
    return "asyncio"
