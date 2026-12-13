"""Offline release transport tests; no GitHub credentials, uploads or TTS."""
from contextlib import contextmanager, redirect_stdout
import io
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import Mock, patch
import copy
import hashlib
import os
import subprocess

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
import github_release as RELEASE

spec = importlib.util.spec_from_file_location("audio_publisher", SCRIPTS / "audio/publish-release.py")
AUDIO = importlib.util.module_from_spec(spec)
spec.loader.exec_module(AUDIO)


class FakeGitHub:
    """Real staged bytes, entirely in-memory remote operations."""
    def __init__(self, directory):
        self.files = [Path(directory) / name for name in ["01.mp3", "audio-release.json"]]
        for file in self.files:
            file.write_bytes(file.name.encode("utf-8"))
        self.expected = {file.name: {"bytes": file.stat().st_size, "sha256": hashlib.sha256(file.read_bytes()).hexdigest()} for file in self.files}
        self.remote = None
        self.calls = []

    def lookup(self, tag):
        return copy.deepcopy(self.remote)

    def record(self, name):
        record = self.expected[name]
        return {"name": name, "state": "uploaded", "size": record["bytes"], "digest": "sha256:" + record["sha256"]}

    def command(self, *args):
        self.calls.append(args)
        if args[1] == "create":
            self.remote = {"body": "managed", "draft": True, "assets": []}
        elif args[1] == "upload":
            assert "--clobber" not in args
            for file in args[5:]:
                name = Path(file).name
                if any(asset["name"] == name for asset in self.remote["assets"]):
                    raise RuntimeError("Attachment already exists")
                self.remote["assets"].append(self.record(name))
        elif args[1] == "edit":
            self.remote["draft"] = False

    @contextmanager
    def stage(self):
        yield [str(file) for file in self.files]

    def validate(self, remote):
        RELEASE.validate_assets(remote, self.expected)

    def publish(self, **overrides):
        args = dict(repository="test/repo", tag="audio-test", target="commit", title="Audio", notes="Notes", marker="managed",
                    lookup=self.lookup, validate=self.validate, stage=self.stage, command=self.command)
        args.update(overrides)
        return RELEASE.publish_release(**args)


class ReleaseTest(unittest.TestCase):
    def test_allow_stale_is_verify_only(self):
        for options in [{}, {"publish": True}]:
            with self.subTest(options=options), self.assertRaisesRegex(ValueError, "only permitted with --verify"):
                AUDIO.run(allow_stale=True, **options)

    def test_date_tags_use_the_same_day_ordinal_and_reject_invalid_editions(self):
        for kind in ["audio", "brand"]:
            for revision, suffix in [(0, ""), (1, "a"), (2, "b"), (26, "z"), (27, "aa")]:
                self.assertEqual(RELEASE.dated_release_tag(kind, {"date": "2026-11-13", "revision": revision}), f"{kind}-2026-11-13{suffix}")
            self.assertEqual(RELEASE.dated_release_tag(kind, {"date": "2026-11-14"}), f"{kind}-2026-11-14")
            for edition in [{"date": "2026-02-30"}, {"date": "20261113"}, {"date": "bad"}, {"date": "2026-11-13", "revision": -1}, {"date": "2026-11-13", "revision": 1.5}, {"date": "2026-11-13", "revision": True}]:
                with self.subTest(kind=kind, edition=edition), self.assertRaises(ValueError):
                    RELEASE.dated_release_tag(kind, edition)

    def test_published_release_reuse_does_not_stage_or_upload(self):
        validate, stage, gh = Mock(), Mock(), Mock()
        remote = {"body": "managed", "draft": False}
        result = RELEASE.publish_release(repository="test/repo", tag="audio-test", target="commit", title="Audio", notes="Notes",
                                         marker="managed", lookup=Mock(return_value=remote), validate=validate, stage=stage, command=gh)
        self.assertFalse(result)
        validate.assert_called_once_with(remote)
        stage.assert_not_called()
        gh.assert_not_called()

    def test_draft_is_uploaded_verified_then_published(self):
        with tempfile.TemporaryDirectory() as directory:
            github = FakeGitHub(directory)
            def validate(remote):
                self.assertTrue(remote["draft"])
                github.validate(remote)
            self.assertTrue(github.publish(validate=validate))
            self.assertEqual([args[1] for args in github.calls], ["create", "upload", "edit"])
            self.assertIn("--draft", github.calls[0])
            self.assertIn("--latest=false", github.calls[0])
            self.assertIn("--draft=false", github.calls[-1])
            self.assertIn("--latest=false", github.calls[-1])

    def test_failed_validation_never_publishes_and_unknown_releases_are_protected(self):
        with tempfile.TemporaryDirectory() as directory:
            for remote in [{"body": "managed", "draft": True, "assets": []}, {"body": "someone else's release", "draft": False}]:
                github = FakeGitHub(directory)
                github.remote = remote
                with self.assertRaises(ValueError):
                    github.publish(validate=Mock(side_effect=ValueError("bad")))
                self.assertFalse(any(args[1] == "edit" for args in github.calls))

    def test_exact_attachment_checksums_and_sizes(self):
        expected = {"01.mp3": {"bytes": 10, "sha256": "abc"}}
        good = {"assets": [{"name": "01.mp3", "size": 10, "digest": "sha256:abc"}]}
        RELEASE.validate_assets(good, expected)
        for remote in [None, {"assets": []}, {"assets": good["assets"] * 2}, {"assets": [{"name": "01.mp3", "size": 11, "digest": "sha256:abc"}]}]:
            with self.assertRaises(ValueError):
                RELEASE.validate_assets(remote, expected)

    def test_resumed_draft_uploads_only_missing_verified_attachments(self):
        with tempfile.TemporaryDirectory() as directory:
            github = FakeGitHub(directory)
            github.remote = {"body": "managed", "draft": True, "assets": [github.record("01.mp3")]}
            github.publish()
            upload = next(args for args in github.calls if args[1] == "upload")
            self.assertEqual([Path(file).name for file in upload[5:]], ["audio-release.json"])
            self.assertNotIn("--clobber", upload)

    def test_inventory_mismatch_names_missing_and_unexpected_attachments(self):
        with self.assertRaisesRegex(ValueError, r"missing=\['missing.mp3'\].*unexpected=\['extra.mp3'\].*duplicates=0"):
            RELEASE.validate_assets({"assets": [{"name": "extra.mp3"}]}, {"missing.mp3": {}})

    def test_resume_requires_manual_deletion_of_unfinished_attachments(self):
        for state in ["starter", "uploading", None]:
            with self.subTest(state=state), tempfile.TemporaryDirectory() as directory:
                github = FakeGitHub(directory)
                asset = {**github.record("01.mp3"), "state": state}
                github.remote = {"body": "managed", "draft": True, "assets": [asset]}
                before = copy.deepcopy(github.remote)
                with patch.object(RELEASE, "validate_assets") as validate:
                    with self.assertRaisesRegex(ValueError, "01.mp3.*manually delete.*resuming"):
                        github.publish()
                    validate.assert_not_called()
                self.assertEqual(github.calls, [])
                self.assertEqual(github.remote, before)

    def test_draft_mismatches_are_never_deleted_or_replaced(self):
        with tempfile.TemporaryDirectory() as directory:
            for mutation in ["size", "digest", "unexpected", "duplicate"]:
                github = FakeGitHub(directory)
                asset = github.record("01.mp3")
                if mutation == "size":
                    asset["size"] += 1
                elif mutation == "digest":
                    asset["digest"] = "sha256:bad"
                elif mutation == "unexpected":
                    asset["name"] = "other.mp3"
                assets = [asset, asset] if mutation == "duplicate" else [asset]
                github.remote = {"body": "managed", "draft": True, "assets": assets}
                with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                    github.publish()
                self.assertEqual(github.calls, [])

    def test_cross_machine_publication_during_staging_is_reused_without_upload(self):
        with tempfile.TemporaryDirectory() as directory:
            github = FakeGitHub(directory)
            github.remote = {"body": "managed", "draft": True, "assets": []}
            @contextmanager
            def stage():
                github.remote.update(draft=False, assets=[github.record(file.name) for file in github.files])
                yield [str(file) for file in github.files]
            self.assertFalse(github.publish(stage=stage))
            self.assertEqual(github.calls, [])

    def test_cross_machine_upload_race_never_clobbers_and_reuses_only_valid_publications(self):
        with tempfile.TemporaryDirectory() as directory:
            for complete in [True, False]:
                github = FakeGitHub(directory)
                github.remote = {"body": "managed", "draft": True, "assets": []}
                def command(*args):
                    self.assertEqual(args[1], "upload")
                    self.assertNotIn("--clobber", args)
                    github.remote.update(draft=False, assets=[github.record(file.name) for file in github.files] if complete else [])
                    raise RuntimeError("Concurrent upload")
                if complete:
                    self.assertFalse(github.publish(command=command))
                else:
                    with self.assertRaises(ValueError):
                        github.publish(command=command)

    def test_publication_lock_covers_lookup_staging_validation_and_publication_and_releases_after_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            github = FakeGitHub(directory)
            def assert_locked():
                with self.assertRaises(RuntimeError), RELEASE.publication_lock("test/repo", "audio-test"):
                    self.fail("Overlapping publisher acquired the lock")
            def lookup(tag):
                assert_locked()
                return github.lookup(tag)
            @contextmanager
            def stage():
                assert_locked()
                yield [str(file) for file in github.files]
            def command(*args):
                assert_locked()
                github.command(*args)
            def validate(remote):
                assert_locked()
                github.validate(remote)
            github.publish(lookup=lookup, stage=stage, command=command, validate=validate)
            with RELEASE.publication_lock("test/repo", "audio-test"):
                pass
            github.remote = None
            with self.assertRaises(ValueError):
                github.publish(validate=Mock(side_effect=ValueError("failed validation")))
            with RELEASE.publication_lock("test/repo", "audio-test"):
                pass

    def test_publication_locks_are_shared_across_checkouts_and_recover_after_process_exit(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"XDG_CACHE_HOME": directory}):
            script = f"import sys;sys.path.insert(0,{str(SCRIPTS)!r});from github_release import publication_lock;\nwith publication_lock('test/repo','audio-test'): print('locked')"
            with RELEASE.publication_lock("test/repo", "audio-test"):
                result = subprocess.run([sys.executable, "-c", script], cwd=directory, capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Another publisher", result.stderr)
            result = subprocess.run([sys.executable, "-c", script], cwd=directory, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            crash = script.replace("print('locked')", "__import__('os')._exit(7)")
            self.assertEqual(subprocess.run([sys.executable, "-c", crash], cwd=directory).returncode, 7)
            with RELEASE.publication_lock("test/repo", "audio-test"):
                pass

    def test_range_check_verifies_start_and_middle_and_rejects_full_responses(self):
        asset = {"download": "https://example.com/test.mp3", "bytes": 10, "releaseAsset": "test.mp3"}
        def response(start):
            value = Mock(status=206, headers={"Content-Range": f"bytes {start}-{start}/10"})
            value.read.return_value = b"x"
            value.__enter__ = Mock(return_value=value)
            value.__exit__ = Mock(return_value=False)
            return value
        with patch.object(AUDIO, "urlopen", side_effect=[response(0), response(5)]) as fetch:
            AUDIO.range_check(asset)
            self.assertEqual([call.args[0].headers["Range"] for call in fetch.call_args_list], ["bytes=0-0", "bytes=5-5"])
        bad = response(0)
        bad.status = 200
        with patch.object(AUDIO, "urlopen", return_value=bad), self.assertRaises(ValueError):
            AUDIO.range_check(asset)

    def test_unstaged_or_untracked_edition_blocks_publishing(self):
        with patch.object(AUDIO, "checked", side_effect=["", "?? audio/release.json"]), self.assertRaisesRegex(ValueError, "Commit the reviewed"):
            AUDIO.require_committed()

    def test_committed_guard_checks_the_configured_cover_not_a_fixed_asset(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "audio").mkdir()
            (root / "covers").mkdir()
            def git(*args):
                return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
            def configure(cover):
                (root / "audio/config.json").write_text(json.dumps({"metadata": {"cover": cover}}), encoding="utf-8")
            def commit(*paths):
                git("add", "--", *paths)
                git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "--quiet", "-m", "fixture")
            git("init", "--quiet")
            for name in ["release.json", "published.json"]:
                (root / "audio" / name).write_text("{}", encoding="utf-8")
            cover = root / "covers/a cover.png"
            cover.write_bytes(b"committed fixture")
            configure("covers/a cover.png")
            commit("audio", "covers")
            with patch.object(AUDIO, "ROOT", root):
                self.assertEqual(AUDIO.require_committed(), git("rev-parse", "HEAD"))
                cover.write_bytes(b"dirty fixture")
                with self.assertRaisesRegex(ValueError, "Commit the reviewed"):
                    AUDIO.require_committed()
                git("add", "--", "covers/a cover.png")
                with self.assertRaisesRegex(ValueError, "Commit the reviewed"):
                    AUDIO.require_committed()
                commit("covers/a cover.png")
                alternate = root / "covers/alternate.png"
                alternate.write_bytes(b"alternate fixture")
                configure("covers/alternate.png")
                commit("audio/config.json", "covers/alternate.png")
                self.assertEqual(AUDIO.require_committed(), git("rev-parse", "HEAD"))
                alternate.write_bytes(b"uncommitted alternate")
                with self.assertRaisesRegex(ValueError, "Commit the reviewed"):
                    AUDIO.require_committed()
                alternate.write_bytes(b"alternate fixture")
                for name in ["untracked.png", "ignored.png"]:
                    configure(f"covers/{name}")
                    (root / "covers" / name).write_bytes(b"not committed")
                    if name == "ignored.png":
                        (root / ".gitignore").write_text("covers/ignored.png\n", encoding="utf-8")
                        commit("audio/config.json", ".gitignore")
                    else:
                        commit("audio/config.json")
                    with self.subTest(cover=name), self.assertRaises(RuntimeError):
                        AUDIO.require_committed()
                for invalid in ["../outside.png", str(root / "covers/alternate.png")]:
                    configure(invalid)
                    with self.subTest(cover=invalid), self.assertRaisesRegex(ValueError, "repository-relative"):
                        AUDIO.require_committed()

    def test_verify_never_requires_private_staging_or_uploads(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "audio").mkdir()
            release = {"repository": "test/repo", "tag": "audio-test", "edition": {"title": "Moč superblokov"}, "fingerprint": "test", "url": "https://example.com/release", "assets": []}
            metadata = json.dumps(release, ensure_ascii=False).encode("utf-8")
            (root / "audio/release.json").write_bytes(metadata)
            import hashlib
            remote = {"draft": False, "prerelease": False, "body": "Audio inventory SHA-256: test", "assets": [
                {"name": AUDIO.METADATA, "size": len(metadata), "digest": "sha256:" + hashlib.sha256(metadata).hexdigest()}]}
            read_text = Path.read_text
            def read_utf8(path, *args, **kwargs):
                self.assertEqual(kwargs.get("encoding"), "utf-8")
                return read_text(path, *args, **kwargs)
            with patch.object(Path, "read_text", read_utf8), patch.object(AUDIO, "ROOT", root), patch.object(AUDIO, "checked", return_value="valid"), \
                 patch.object(AUDIO, "require_committed", return_value="commit"), patch.object(AUDIO, "find_release", return_value=remote), \
                 patch.object(AUDIO, "publish_release") as publish:
                AUDIO.run(verify=True)
                publish.assert_not_called()
                AUDIO.run(verify=True, allow_stale=True)
                self.assertIn('--allow-stale', AUDIO.checked.call_args.args)
                publish.assert_not_called()

    def test_verify_rejects_complete_or_incomplete_drafts_and_prereleases_before_ranges(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "audio").mkdir()
            release = {"repository": "test/repo", "tag": "audio-test", "edition": {}, "fingerprint": "test", "url": "https://example.com/release", "assets": []}
            metadata = json.dumps(release).encode()
            (root / "audio/release.json").write_bytes(metadata)
            complete = [{"name": AUDIO.METADATA, "size": len(metadata), "digest": "sha256:" + hashlib.sha256(metadata).hexdigest()}]
            with patch.object(AUDIO, "ROOT", root), patch.object(AUDIO, "checked", return_value="valid"), \
                 patch.object(AUDIO, "require_committed", return_value="commit"), patch.object(AUDIO, "find_release", return_value=None), \
                 patch.object(AUDIO, "publish_release") as publish:
                with self.assertRaisesRegex(ValueError, "not publicly available.*rerun PR checks before merging"):
                    AUDIO.run(verify=True, allow_stale=True)
                publish.assert_not_called()
            for assets in [[], complete]:
                for draft, prerelease in [(True, False), (False, True)]:
                    remote = {"draft": draft, "prerelease": prerelease, "body": "Audio inventory SHA-256: test", "assets": assets}
                    with self.subTest(draft=draft, assets=assets), patch.object(AUDIO, "ROOT", root), \
                         patch.object(AUDIO, "checked", return_value="valid"), patch.object(AUDIO, "require_committed", return_value="commit"), \
                         patch.object(AUDIO, "find_release", return_value=remote), patch.object(AUDIO, "range_check") as ranges, \
                         patch.object(AUDIO, "publish_release") as publish:
                        with self.assertRaisesRegex(ValueError, "still a draft/prerelease.*rerun PR checks before merging"):
                            AUDIO.run(verify=True, allow_stale=True)
                        publish.assert_not_called()
                        ranges.assert_not_called()


    def test_publisher_stages_the_verified_public_audio_handoff_not_private_cache(self):
        import hashlib
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "audio").mkdir()
            file = "aaaaaaaaaaaaaaaaaaaa/en/01.mp3"
            source = root / "public/audio" / file
            source.parent.mkdir(parents=True)
            source.write_bytes(b"public media")
            asset = {"file": file, "bytes": source.stat().st_size, "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                     "kind": "mp3", "releaseAsset": "en--01.mp3", "download": "https://example.com/01.mp3"}
            release = {"repository": "test/repo", "tag": "audio-test", "edition": {"title": "Moč superblokov"}, "fingerprint": "test", "url": "https://example.com/release", "assets": [asset]}
            metadata = json.dumps(release).encode()
            (root / "audio/release.json").write_bytes(metadata)
            remote = {"draft": False, "prerelease": False, "body": "Audio inventory SHA-256: test", "assets": [
                {"name": asset["releaseAsset"], "size": asset["bytes"], "digest": "sha256:" + asset["sha256"]},
                {"name": AUDIO.METADATA, "size": len(metadata), "digest": "sha256:" + hashlib.sha256(metadata).hexdigest()}]}

            def publish(**kwargs):
                with kwargs["stage"]() as attachments:
                    self.assertEqual(len(attachments), 2)
                    self.assertEqual(next(Path(p) for p in attachments if p.endswith(AUDIO.METADATA)).read_bytes(), metadata)
                    self.assertEqual(next(Path(p) for p in attachments if p.endswith(".mp3")).read_bytes(), source.read_bytes())
                return True

            def change_inventory():
                # Simulate an inventory change after parsing but before staging.
                (root / "audio/release.json").write_bytes(b'{"assets": []}')
                return "commit"

            with patch.object(AUDIO, "ROOT", root), patch.object(AUDIO, "checked", return_value="valid"), \
                 patch.object(AUDIO, "require_committed", side_effect=change_inventory), patch.object(AUDIO, "find_release", return_value=remote), \
                 patch.object(AUDIO, "range_check"), patch.object(AUDIO, "publish_release", side_effect=publish) as upload:
                AUDIO.run(publish=True)
                upload.assert_called_once()
                self.assertEqual(upload.call_args.kwargs["title"], "City Changers audio")
            self.assertFalse((root / ".cache").exists())

    def test_upload_heartbeat_emits_progress_while_upload_runs_and_stops_cleanly(self):
        output = io.StringIO()
        with redirect_stdout(output):
            with RELEASE._upload_heartbeat("Still uploading 2 attachment(s) to audio-test", interval=0.02):
                time.sleep(0.07)
        lines = output.getvalue().splitlines()
        self.assertGreaterEqual(len(lines), 1)
        self.assertRegex(lines[0], r"^Still uploading 2 attachment\(s\) to audio-test \(\d+s elapsed\)\.\.\.$")


if __name__ == "__main__":
    unittest.main()
