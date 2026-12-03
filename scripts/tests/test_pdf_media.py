"""PDF media stays print-sharp (300 DPI) without embedding multi-megabyte raw originals."""
import base64
import io
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from urllib.parse import unquote

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from handbook.drawn import pdf_document, pdf_image_uri


def noisy_image(path: Path, fmt: str, size: tuple[int, int], mode: str = "RGB", **save_kwargs) -> Path:
    channels = 4 if mode == "RGBA" else 3
    image = Image.frombytes(mode, size, os.urandom(size[0] * size[1] * channels))
    image.save(path, fmt, **save_kwargs)
    return path


def decode_data_uri(uri: str) -> tuple[str, bytes]:
    match = re.match(r"data:([^;]+);base64,(.+)$", uri)
    assert match is not None, uri[:60]
    return match.group(1), base64.b64decode(match.group(2))


class PdfMediaTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_large_jpeg_is_downsampled_to_target_print_box_without_modifying_source(self):
        source = noisy_image(self.root / "photo.jpg", "JPEG", (3200, 2400), quality=95)
        original = source.read_bytes()
        mime, data = decode_data_uri(pdf_image_uri(source.as_uri(), 600, 450))
        self.assertEqual(mime, "image/jpeg")
        with Image.open(io.BytesIO(data)) as image:
            self.assertEqual(image.size, (600, 450))
        self.assertLess(len(data), len(original) / 4)
        self.assertEqual(source.read_bytes(), original)

    def test_webp_converts_opaque_to_jpeg_and_transparent_to_png(self):
        opaque_webp = noisy_image(self.root / "photo.webp", "WEBP", (1200, 900), quality=85)
        mime, data = decode_data_uri(pdf_image_uri(opaque_webp.as_uri(), 600, 450))
        self.assertEqual(mime, "image/jpeg")
        with Image.open(io.BytesIO(data)) as image:
            self.assertEqual(image.size, (600, 450))

        transparent_webp = self.root / "cutout.webp"
        img = Image.new("RGBA", (800, 600), (0, 128, 255, 0))
        img.paste((255, 0, 0, 200), (100, 100, 700, 500))
        img.save(transparent_webp, "WEBP")
        mime_t, data_t = decode_data_uri(pdf_image_uri(transparent_webp.as_uri(), 400, 300))
        self.assertEqual(mime_t, "image/png")
        with Image.open(io.BytesIO(data_t)) as image:
            self.assertEqual(image.mode, "RGBA")
            self.assertEqual(image.size, (400, 300))

    def test_cover_mode_crops_to_target_aspect_without_upscaling(self):
        cover = noisy_image(self.root / "cover.jpg", "JPEG", (4000, 3000), quality=95)
        mime, data = decode_data_uri(pdf_image_uri(cover.as_uri(), 1240, 1754, cover=True))
        self.assertEqual(mime, "image/jpeg")
        with Image.open(io.BytesIO(data)) as image:
            self.assertEqual(image.size, (1240, 1754))

    def test_pdf_document_optimizes_cover_and_figure_images(self):
        cover = noisy_image(self.root / "cover.jpg", "JPEG", (3000, 2250), quality=95)
        webp = noisy_image(self.root / "photo.webp", "WEBP", (1600, 1200), quality=85)
        html = f"""<!doctype html>
<html><head><style>
@page {{ size: A4; margin: 20mm 16mm; }}
.cover-sheet {{ width: 210mm; height: 297mm; background-size: cover; background-position: center; }}
figure.figure--small {{ max-width: 70mm; }}
figure img {{ display: block; width: 100%; height: auto; }}
</style></head><body>
<section class="cover-sheet" style="background-image: url('{cover.as_uri()}')"><h1>Cover</h1></section>
<figure class="figure figure--small"><img src="{webp.as_uri()}" alt="Test"/></figure>
</body></html>"""
        doc, final = pdf_document(html)
        self.assertTrue(doc.write_pdf().startswith(b"%PDF"))
        self.assertNotIn(cover.as_uri(), final)
        self.assertNotIn(webp.as_uri(), final)
        svg_match = re.search(r"data:image/svg\+xml,([^\"']+)", final)
        self.assertIsNotNone(svg_match)
        svg = unquote(svg_match.group(1))
        self.assertIn("data:image/jpeg;base64,", svg)


if __name__ == "__main__":
    unittest.main()
