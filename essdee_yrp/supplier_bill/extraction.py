import base64
import io
import json
import mimetypes
import os

import frappe
from frappe import _
from frappe_tools.i2a.extract import _read_file
from frappe_tools.i2a.providers import call_model

INSTRUCTION_FILE = "grn_extraction.json"
PDF_RENDER_DPI = 150
MAX_PAGE_PIXELS = 2000


def load_instructions() -> dict:
	"""Model, page limit and prompt from the app's instruction file."""
	path = os.path.join(os.path.dirname(__file__), INSTRUCTION_FILE)
	with open(path) as handle:
		config = json.load(handle)
	config["prompt"] = "\n".join(config["prompt"])
	return config


def get_page_parts(content: bytes, file_name: str, max_pages: int | None = None) -> list[dict]:
	"""One JPEG image part per bill page; a PDF is rendered page by page."""
	if (mimetypes.guess_type(file_name or "")[0] or "") == "application/pdf":
		images = _render_pdf_pages(content, max_pages)
	else:
		images = [_downscaled_jpeg(content)]
	return [
		{
			"type": "image_url",
			"image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(image).decode()},
		}
		for image in images
	]


def _render_pdf_pages(content: bytes, max_pages: int | None) -> list[bytes]:
	import fitz

	document = fitz.open(stream=content, filetype="pdf")
	pages = list(document)[: max_pages or None]
	matrix = fitz.Matrix(PDF_RENDER_DPI / 72, PDF_RENDER_DPI / 72)
	return [_downscaled_jpeg(page.get_pixmap(matrix=matrix).tobytes("png")) for page in pages]


def _downscaled_jpeg(content: bytes) -> bytes:
	from PIL import Image, ImageOps

	image = ImageOps.exif_transpose(Image.open(io.BytesIO(content))).convert("RGB")
	image.thumbnail((MAX_PAGE_PIXELS, MAX_PAGE_PIXELS))
	buffer = io.BytesIO()
	image.save(buffer, format="JPEG", quality=85)
	return buffer.getvalue()


def read_bill_content(content: bytes, file_name: str) -> dict:
	"""Ask the instruction file's model for the supplier and GRN numbers on a bill."""
	instructions = load_instructions()
	pages = get_page_parts(content, file_name, instructions.get("max_pages"))
	messages = [
		{"role": "system", "content": instructions["prompt"]},
		{"role": "user", "content": [{"type": "text", "text": "Read this supplier bill."}, *pages]},
	]
	reply = call_model(
		instructions["ai_model"], messages, json_mode=True, purpose="Supplier Bill GRN Extraction"
	)
	data = reply.get("data")
	if not isinstance(data, dict):
		frappe.throw(_("The AI model did not return the bill details."))
	return {
		"supplier_name": str(data.get("supplier_name") or "").strip(),
		"supplier_gstin": str(data.get("supplier_gstin") or "").strip().upper(),
		"grn_numbers": [str(number) for number in data.get("grn_numbers") or [] if number],
	}


def read_supplier_bill(file_url: str) -> dict:
	content, _mime = _read_file(file_url)
	return read_bill_content(content, file_url.split("?")[0])
