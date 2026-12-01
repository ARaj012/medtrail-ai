"""File -> text lines (Member 4).

Digital PDF  -> pdfplumber copies the text (exact, confidence 1.0).
Scanned PDF  -> each page is rendered as an image, then handled like a photo.
Photo / scan -> OpenCV clean-up (grayscale, enlarge, denoise, deskew, threshold)
               -> Tesseract OCR -> words grouped into lines with an average confidence.
"""

from __future__ import annotations

import io

import cv2
import numpy as np
import pdfplumber
import pytesseract
from PIL import Image, ImageOps

from .parse import Line

MAX_PAGES = 5
MIN_DIGITAL_CHARS = 40          # fewer characters than this = a scanned PDF
TESSERACT_CONFIG = "--oem 1 --psm 6"   # LSTM engine, one uniform block of text (table rows)


class UnsupportedFile(ValueError):
    pass


def file_kind(data: bytes) -> str:
    """Detects the type from the first bytes (not from the file name, which can lie)."""
    if data.startswith(b"%PDF"):
        return "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    raise UnsupportedFile("Only PDF, JPG and PNG files are accepted.")


# ---------------------------------------------------------------------------
# Image clean-up
# ---------------------------------------------------------------------------
def _deskew(binary: np.ndarray) -> np.ndarray:
    """Straightens a slightly rotated page (up to 15 degrees) using the angle of the text pixels."""
    coords = np.column_stack(np.where(binary < 128))
    if len(coords) < 100:
        return binary
    angle = cv2.minAreaRect(coords.astype(np.float32))[-1]
    if angle > 45:
        angle -= 90
    if abs(angle) < 0.3 or abs(angle) > 15:
        return binary
    h, w = binary.shape
    matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(binary, matrix, (w, h), flags=cv2.INTER_CUBIC, borderValue=255)


TARGET_WIDTH = 2400


def preprocess(image: Image.Image) -> np.ndarray:
    """Chosen by experiment on the synthetic set (see docs/ocr_accuracy.md):
    background normalisation + Otsu beat adaptive threshold, plain grey and plain Otsu on photos."""
    image = ImageOps.exif_transpose(image).convert("RGB")      # phone photos: respect rotation tag
    gray = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2GRAY)
    if gray.shape[1] < TARGET_WIDTH:                            # small images: enlarge for Tesseract
        scale = TARGET_WIDTH / gray.shape[1]
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    background = cv2.medianBlur(gray, 51)                      # the paper without the text
    even = cv2.divide(gray, background, scale=255)             # removes shadows / uneven light
    _, binary = cv2.threshold(even, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return _deskew(binary)


def ocr_image(image: Image.Image) -> list[Line]:
    data = pytesseract.image_to_data(preprocess(image), config=TESSERACT_CONFIG,
                                     output_type=pytesseract.Output.DICT)
    rows: dict[tuple[int, int, int], list[tuple[str, float]]] = {}
    for i, word in enumerate(data["text"]):
        word = word.strip()
        conf = float(data["conf"][i])
        if not word or conf < 0:
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        rows.setdefault(key, []).append((word, conf))
    lines = []
    for key in sorted(rows):
        words = [(w, c) for w, c in rows[key] if w.strip("|")]     # drop table border marks
        if not words:
            continue
        lines.append(Line(" ".join(w for w, _ in words),
                          round(sum(c for _, c in words) / len(words) / 100, 2),
                          [round(c / 100, 2) for _, c in words]))
    return lines


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
def extract_lines(data: bytes) -> tuple[list[Line], str]:
    """Returns (lines, method) where method is 'pdf_text', 'pdf_ocr' or 'image_ocr'."""
    kind = file_kind(data)
    if kind == "pdf":
        try:
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                pages = pdf.pages[:MAX_PAGES]
                text = "\n".join((p.extract_text(layout=False) or "") for p in pages)
                if len(text.strip()) >= MIN_DIGITAL_CHARS:
                    return [Line(t) for t in text.splitlines() if t.strip()], "pdf_text"
                lines: list[Line] = []
                for page in pages:
                    lines += ocr_image(page.to_image(resolution=300).original)
                return lines, "pdf_ocr"
        except UnsupportedFile:
            raise
        except Exception as err:  # broken or password-protected PDF
            raise UnsupportedFile("The PDF could not be opened.") from err
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except Exception as err:
        raise UnsupportedFile("The image could not be opened.") from err
    return ocr_image(image), "image_ocr"
