"""Publication front-matter checks; no PDF renderer or browser required."""

import importlib.util
import os
from datetime import UTC, datetime
from pathlib import Path
import re
import sys
import unittest
from unittest.mock import patch
import json

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))


def load_builder(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts/bin" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


PDF = load_builder("build-pdf")
EPUB = load_builder("build-epub")
from handbook.book import publication_dates
from handbook import book as handbook
TITLE = 'Toolbox & "City" Changers'
WORK = {
    "title": TITLE,
    "subtitle": "A handbook by partner organisations",
    "creator": "CREATOR LINE MUST NOT APPEAR",
    "publisher": "PUBLISHER LINE MUST NOT APPEAR",
    "contributor": "Alice Example, Bob & Co",
    "designer": "Bernhard Hayden",
    "date": "2026-12-29",
    "modified": "2026-12-29",
}
FILES = ["0-0-cover", "0-1-titlepage"]


class FrontmatterTest(unittest.TestCase):
    def test_bad_edition_overrides_inherit_project_dates_before_ordering(self):
        editions = {
            "en": {"date": "29.12.2026", "modified": None},
            "de": {"date": "", "modified": "2027-01-02"},
            "sl": {"date": "2027-01-03", "modified": "2027-02-29"},
        }
        with patch.object(handbook, "DATA") as data, patch.object(handbook, "PROJECT_DATA") as project:
            data.read_text.return_value = json.dumps(editions)
            project.read_text.return_value = json.dumps(WORK)
            with self.assertWarnsRegex(UserWarning, "Ignoring invalid date"):
                works = handbook.load_works.__wrapped__()
        title = handbook.title_page_details_html("en", works["en"], str)
        self.assertIn("29\u00a0December\u00a02026", title)
        opf = EPUB.EpubBook("en", works["en"], Path("unused.epub")).opf_document()
        self.assertIn("<dc:date>2026-12-29</dc:date>", opf)
        self.assertIn('dcterms:modified">2026-12-29T00:00:00Z', opf)
        self.assertEqual(publication_dates("de", works["de"]), [
            ("Veröffentlicht am", "29. Dezember 2026"), ("Aktualisiert am", "2. Januar 2027"),
        ])
        with self.assertWarnsRegex(UserWarning, "before publication"):
            self.assertEqual(publication_dates("sl", works["sl"]), [("Objavljeno", "3. januar 2027")])

    def test_epub_dates(self):
        for fields, expected in [
            ({}, "1970-01-01T00:00:00Z"),
            ({"date": "", "modified": ""}, "1970-01-01T00:00:00Z"),
            ({"date": "2026-12-29"}, "2026-12-29T00:00:00Z"),
            ({"modified": "2027-01-02"}, "2027-01-02T00:00:00Z"),
            ({"date": "2026-12-29", "modified": "2027-01-02"}, "2027-01-02T00:00:00Z"),
        ]:
            with self.subTest(fields=fields), patch.dict(os.environ, SOURCE_DATE_EPOCH="0"):
                book = EPUB.EpubBook("en", {"title": TITLE, **fields}, Path("unused.epub"))
                opf = book.opf_document()
                self.assertIn(f'<meta property="dcterms:modified">{expected}</meta>', opf)
                self.assertEqual("<dc:date>" in opf, bool(fields.get("date")))

    def test_undated_epub_uses_current_utc_time_without_epoch(self):
        with patch.dict(os.environ, SOURCE_DATE_EPOCH=""):
            start = datetime.now(UTC).replace(microsecond=0)
            opf = EPUB.EpubBook("en", {"title": TITLE}, Path("unused.epub")).opf_document()
            timestamp = re.search(r'dcterms:modified">([^<]+)', opf)[1]
            self.assertTrue(start <= datetime.fromisoformat(timestamp) <= datetime.now(UTC))

    def test_invalid_dates_do_not_break_title_pages_or_leak_into_epub_metadata(self):
        for fields, published, modified in [
            ({"date": "29.12.2026"}, None, "1970-01-01"),
            ({"date": "20261229", "modified": "2026-12-30"}, None, "2026-12-30"),
            ({"modified": "2026-02-29"}, None, "1970-01-01"),
            ({"date": "2024-02-29", "modified": "30.12.2026"}, "2024-02-29", "2024-02-29"),
            ({"date": "2024-02-29", "modified": "2023-01-01"}, "2024-02-29", "2024-02-29"),
        ]:
            with self.subTest(fields=fields), patch.dict(os.environ, SOURCE_DATE_EPOCH="0"):
                with self.assertWarnsRegex(UserWarning, "Ignoring"):
                    dates = publication_dates("en", fields)
                self.assertEqual(dates, [("Published on", "29 February 2024")] if published else [])
                book = EPUB.EpubBook("en", {"title": TITLE, **fields}, Path("unused.epub"))
                with self.assertWarnsRegex(UserWarning, "Ignoring"):
                    opf = book.opf_document()
                self.assertIn(f'<meta property="dcterms:modified">{modified}T00:00:00Z</meta>', opf)
                self.assertEqual(re.findall(r"<dc:date>(.*?)</dc:date>", opf), [published] if published else [])

    def test_revision_keeps_the_release_date(self):
        for lang, label, revision in [
            ("de", "Aktualisiert am", "3. März 2027"),
            ("de-x-einfach", "Aktualisiert am", "3. März 2027"),
            ("sl", "Posodobljeno", "3. marec 2027"),
            ("en", "Updated on", "3 March 2027"),
        ]:
            with self.subTest(lang=lang):
                original = publication_dates(lang, WORK)
                self.assertEqual(len(original), 1)
                revised = publication_dates(lang, {**WORK, "modified": "2027-03-03"})
                self.assertEqual(revised, original + [(label, revision)])

    def test_partner_assets_resolve_and_are_packaged(self):
        book = EPUB.EpubBook("en", WORK, Path("unused.epub"))
        partners = json.loads((ROOT / "src/data/partners.json").read_text())
        for partner in partners:
            name = Path(partner["src"]).name
            with self.subTest(name=name):
                source = ROOT / "src/assets/site" / name
                self.assertEqual(PDF.image_uri(name), source.as_uri())
                self.assertEqual(book.add_image(name), f"images/{name}")
                self.assertIn(source.resolve().as_posix(), book.images)

    def check_markup(self, cover, title):
        self.assertNotIn("handbook-mascot", cover)
        self.assertNotIn("handbook-lockup", cover)
        self.assertIn("<h1>", cover)
        self.assertNotIn("handbook-mascot", title)
        self.assertEqual(title.count("<h1"), 1)
        self.assertIn('class="handbook-lockup"', title)
        self.assertIn("logo-lockup.png", title)
        self.assertIn('alt="Toolbox &amp; &quot;City&quot; Changers"', title)
        heading = re.search(r"<h1\b[^>]*>(.*?)</h1>", title, re.S).group(1)
        self.assertTrue(heading.strip().startswith("<img"))
        self.assertIn('class="title-page-details"', title)
        self.assertIn('/co-funded-eu-en.png"', title)
        self.assertLess(title.index('This project has been funded with support'), title.index('/cc.svg'))
        self.assertIn('This website reflects the views only of the authors', title)
        self.assertIn('/cc.svg"', title)
        self.assertIn('/by.svg"', title)
        self.assertIn('>CC BY 4.0</a> Wir machen Wien, Changing Cities &amp; Prostorož.', title.replace("\u00a0", " "))
        self.assertIn('class="title-page-partners"', title)
        for organisation in ["Wir machen Wien", "Changing Cities", "Prostorož"]:
            self.assertIn(f'alt="{organisation}"', title)
        self.assertIn("Alice\u00a0Example, Bob\u00a0&amp;\u00a0Co", title)
        self.assertIn('class="title-page-label">Contributors</span>', title)
        self.assertIn('class="title-page-label">Design</span><br />Bernhard\u00a0Hayden', title)
        self.assertIn('Published on</span><br />29\u00a0December\u00a02026', title)
        self.assertNotIn("Updated on", title)
        self.assertNotIn(WORK["creator"], title)
        self.assertNotIn(WORK["publisher"], title)
        self.assertNotIn(WORK["subtitle"], title)
        self.assertLess(title.index("title-page-heading"), title.index("title-page-details"))

    def test_pdf_cover_and_title_page(self):
        with patch.multiple(PDF,
                            load_works=lambda: {"en": WORK},
                            chapter_lists=lambda _: (FILES, []),
                            front_opener=lambda _: "",
                            cover_resolution_warning=lambda _: None,
                            image_uri=lambda name: f"file:///fixtures/{name}",
                            print_css=lambda: "",
                            pdf_notes_mode=lambda: "footnotes"):
            document = PDF.build_document("en")
        sections = re.findall(r"<section\b[^>]*>(.*?)</section>", document, re.S)
        self.check_markup(*sections)

    def test_epub_cover_and_title_page(self):
        book = EPUB.EpubBook("en", WORK, Path("unused.epub"))
        with patch.multiple(EPUB,
                            chapter_lists=lambda _: (FILES, []),
                            front_opener=lambda _: "",
                            katex_font_files=lambda: []), \
             patch.object(book, "add_font"), \
             patch.object(book, "add_image", side_effect=lambda name: f"images/{name}"):
            book.build_chapters()
        self.check_markup(*(chapter["body"] for chapter in book.chapters))


if __name__ == "__main__":
    unittest.main()
