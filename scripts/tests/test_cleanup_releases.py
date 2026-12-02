"""Offline tests for post-deploy release cleanup."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("cleanup_releases", ROOT / "scripts/cleanup_releases.py")
CLEANUP = importlib.util.module_from_spec(spec)
spec.loader.exec_module(CLEANUP)


class CleanupReleasesTest(unittest.TestCase):
    def test_plan_cleanup_keeps_active_published_and_unmanaged_removes_old_and_stray_drafts(self):
        releases = [
            {"id": 1, "tag_name": "brand-2026-12-02", "draft": False, "body": "Brand inventory SHA-256: aaa"},
            {"id": 2, "tag_name": "brand-2026-11-24", "draft": False, "body": "Brand inventory SHA-256: bbb"},
            {"id": 3, "tag_name": "audio-2026-12-02a", "draft": True, "body": "Audio inventory SHA-256: ccc"},
            {"id": 4, "tag_name": "audio-2026-12-02a", "draft": False, "body": "Audio inventory SHA-256: ccc"},
            {"id": 5, "tag_name": "audio-2026-11-25", "draft": False, "body": "Audio inventory SHA-256: ddd"},
            {"id": 6, "tag_name": "v1.0.0", "draft": False, "body": "Manual release"},
        ]
        to_delete, tags = CLEANUP.plan_cleanup(releases, {"brand": "brand-2026-12-02", "audio": "audio-2026-12-02a"})
        self.assertEqual([r["id"] for r in to_delete], [2, 3, 5])
        self.assertEqual(tags, {"brand-2026-11-24", "audio-2026-11-25"})

    def test_cleanup_deletes_by_id_and_ignores_missing_tag_refs(self):
        rest_pages = [[
            {"id": 10, "tag_name": "audio-2026-12-02a", "draft": False, "body": "Audio inventory SHA-256: ccc"},
            {"id": 11, "tag_name": "audio-2026-12-02", "draft": False, "body": "Audio inventory SHA-256: old"},
        ]]
        calls = []

        def fake_gh(*args):
            calls.append(args)
            if args[:2] == ("api", "repos/test/repo/releases?per_page=100"):
                return json.dumps(rest_pages)
            if args[:2] == ("release", "list"):
                return json.dumps([
                    {"tagName": "audio-2026-12-02a", "isDraft": False},
                    {"tagName": "audio-2026-12-02", "isDraft": False},
                    {"tagName": "audio-2026-12-02a", "isDraft": True},
                ])
            if args[:3] == ("release", "view", "audio-2026-12-02a"):
                return json.dumps({"databaseId": 12})
            if args == ("api", "repos/test/repo/releases/12"):
                return json.dumps({"id": 12, "tag_name": "audio-2026-12-02a", "draft": True, "body": "Audio inventory SHA-256: ccc"})
            return ""

        tag_deletes = []

        def fake_run(cmd, **kwargs):
            tag_deletes.append(cmd)
            return subprocess.CompletedProcess(cmd, 1, "", "gh: Reference does not exist (HTTP 422)")

        deleted, tags = CLEANUP.cleanup_releases(
            "test/repo",
            {"brand": "brand-2026-12-02", "audio": "audio-2026-12-02a"},
            command=fake_gh,
            run=fake_run,
        )
        self.assertEqual([r["id"] for r in deleted], [11, 12])
        self.assertEqual(tags, {"audio-2026-12-02"})
        self.assertIn(("api", "--method", "DELETE", "repos/test/repo/releases/11"), calls)
        self.assertIn(("api", "--method", "DELETE", "repos/test/repo/releases/12"), calls)
        self.assertEqual(len(tag_deletes), 1)
        self.assertIn("repos/test/repo/git/refs/tags/audio-2026-12-02", tag_deletes[0])


if __name__ == "__main__":
    unittest.main()
