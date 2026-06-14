"""
OCR / text-extraction service.

Supports:
  - PDF files via PyMuPDF (fitz)
  - Image files (PNG, JPG, JPEG, TIFF) via pytesseract (with graceful fallback)
"""

import logging
import os
from pathlib import Path

logger = logging.getLogger(__name__)

# Supported extensions
_PDF_EXTENSIONS = {".pdf"}
_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".tiff", ".tif"}


def extract_text(file_path: str) -> dict:
    """Extract text from a document file.

    Args:
        file_path: Absolute or relative path to the document.

    Returns:
        A dict with keys:
            - ``text``   (str): The extracted plain text.
            - ``pages``  (int): Number of pages processed.
            - ``method`` (str): Extraction method used (e.g. ``pymupdf``, ``tesseract``).
            - ``error``  (str | None): Error message if extraction partially failed.
    """
    file_path = str(file_path)
    ext = Path(file_path).suffix.lower()

    if not os.path.exists(file_path):
        return {
            "text": "",
            "pages": 0,
            "method": "none",
            "error": f"File not found: {file_path}",
        }

    if ext in _PDF_EXTENSIONS:
        return _extract_from_pdf(file_path)
    elif ext in _IMAGE_EXTENSIONS:
        return _extract_from_image(file_path)
    else:
        return {
            "text": "",
            "pages": 0,
            "method": "none",
            "error": f"Unsupported file extension: {ext}",
        }


# ---------------------------------------------------------------------------
# PDF extraction (PyMuPDF / fitz)
# ---------------------------------------------------------------------------

def _extract_from_pdf(file_path: str) -> dict:
    """Extract text from all pages of a PDF using PyMuPDF."""
    try:
        import fitz  # PyMuPDF
    except ImportError:
        return {
            "text": "",
            "pages": 0,
            "method": "pymupdf",
            "error": "PyMuPDF (fitz) is not installed. Run: pip install pymupdf",
        }

    try:
        doc = fitz.open(file_path)
        pages_text: list[str] = []
        for page_num in range(len(doc)):
            page = doc.load_page(page_num)
            page_text = page.get_text("text")
            if page_text.strip():
                pages_text.append(page_text)

        page_count = len(doc)
        doc.close()

        combined = "\n\n--- Page Break ---\n\n".join(pages_text)

        return {
            "text": combined,
            "pages": page_count,
            "method": "pymupdf",
            "error": None,
        }
    except Exception as exc:
        logger.exception("PDF extraction failed for %s", file_path)
        return {
            "text": "",
            "pages": 0,
            "method": "pymupdf",
            "error": f"PDF extraction error: {exc}",
        }


# ---------------------------------------------------------------------------
# Image extraction (pytesseract with fallback)
# ---------------------------------------------------------------------------

def _extract_from_image(file_path: str) -> dict:
    """Extract text from an image via pytesseract OCR."""
    try:
        import pytesseract
        from PIL import Image
    except ImportError:
        return {
            "text": "",
            "pages": 1,
            "method": "tesseract",
            "error": (
                "pytesseract and/or Pillow are not installed. "
                "Run: pip install pytesseract pillow"
            ),
        }

    try:
        image = Image.open(file_path)
        text = pytesseract.image_to_string(image)
        return {
            "text": text,
            "pages": 1,
            "method": "tesseract",
            "error": None,
        }
    except Exception as exc:
        logger.exception("Image OCR failed for %s", file_path)
        return {
            "text": "",
            "pages": 1,
            "method": "tesseract",
            "error": f"Image OCR error: {exc}",
        }
