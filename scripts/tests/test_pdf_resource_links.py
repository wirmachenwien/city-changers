"""Public resource downloads include their URLs in printed PDF notes."""
import importlib.util
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from handbook.book import LANGS, markdown_to_html

spec = importlib.util.spec_from_file_location("build-pdf", ROOT / "scripts/bin/build-pdf.py")
PDF = importlib.util.module_from_spec(spec)
spec.loader.exec_module(PDF)


class PdfResourceLinksTest(unittest.TestCase):
    def test_resource_urls_are_printed_in_every_notes_mode_and_language(self):
        source = '[Slideshow](/resources/slides.pdf)\n\n- [Materials](/resources/materials.pdf "Download")'
        for base in ("/", "/handbook/"):
            config = {"site": "https://example.org/", "base": base}
            public_base = "https://example.org" + base.rstrip("/")
            for mode in ("page-footnotes", "chapter-footnotes", "book-footnotes"):
                for lang in LANGS:
                    with self.subTest(base=base, mode=mode, lang=lang), \
                         patch.object(PDF, "load_config", return_value=config), \
                         patch.object(PDF, "pdf_notes_mode", return_value=mode), \
                         patch.object(PDF, "BOOK_FOOTNOTES", []):
                        converted = PDF.convert_mdx(source, lang)
                        self.assertEqual(converted.count('class="footnote-call"'), 2)
                        for filename in ("slides.pdf", "materials.pdf"):
                            url = f"{public_base}/resources/{filename}"
                            self.assertIn(f"]({url})", converted)
                            if mode == "book-footnotes":
                                self.assertIn(url, [note[2] for note in PDF.BOOK_FOOTNOTES])
                            else:
                                self.assertIn(f"</span> {url}", converted)
                            self.assertIn(f'href="{url}"', markdown_to_html(converted, lang))

    def test_images_and_other_relative_links_are_unchanged(self):
        source = '![Preview](/resources/preview.png)\n\n[Chapter](/chapters/start)'
        converted = PDF.convert_mdx(source, "en")
        self.assertIn(source, converted)
        self.assertNotIn('class="footnote-call"', converted)


if __name__ == "__main__":
    unittest.main()
