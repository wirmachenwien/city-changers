#!/usr/bin/env python3
"""Publish or verify a prepared audio edition; never generate narration.

Like brand-kit releases: content-addressed, checksum-verified, resumable drafts,
never overwrite a publication or replace the latest software release.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from github_release import gh, find_release, validate_assets, publish_release

METADATA = "audio-release.json"


def checked(*args):
    result = subprocess.run(args, cwd=ROOT, text=True, encoding="utf-8", capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr or result.stdout)
    return result.stdout.strip()


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require_committed():
    # A release must describe a committed edition, not an unreviewed local run.
    config = json.loads((ROOT / "audio/config.json").read_text(encoding="utf-8"))
    metadata = config.get("metadata")
    cover = metadata.get("cover") if isinstance(metadata, dict) else None
    if not isinstance(cover, str) or not cover or Path(cover).is_absolute() or ".." in Path(cover).parts:
        raise ValueError("Set a repository-relative audiobook cover path before publishing/verifying a release")
    cover_file = ROOT / cover
    try:
        resolved_cover = cover_file.resolve().relative_to(ROOT.resolve()).as_posix()
    except ValueError as error:
        raise ValueError("Audiobook cover must remain inside the repository") from error
    if not cover_file.is_file():
        raise ValueError("Configured audiobook cover is missing")
    # Check both the configured path and any in-repository symlink target.
    covers = list(dict.fromkeys([Path(cover).as_posix(), resolved_cover]))
    paths = ["audio", "public/audio", "scripts/audio", "src/content/book", "src/content/pages",
             "src/data/glossary.json", "src/data/works.json", "src/data/project.json", "handbook.config.ts", "package.json", "pnpm-lock.yaml", *covers]
    checked("git", "--literal-pathspecs", "ls-files", "--error-unmatch", "--", "audio/release.json", "audio/published.json", *covers)
    if checked("git", "--literal-pathspecs", "status", "--porcelain", "--untracked-files=all", "--", *paths):
        raise ValueError("Commit the reviewed audio inputs, inventory and website artifacts before publishing/verifying a release")
    return checked("git", "rev-parse", "HEAD")


def range_check(asset):
    # Browser cue fetches stay same-origin: CORS is not required for media src.
    for start in (0, asset["bytes"] // 2):
        request = Request(asset["download"], headers={"Range": f"bytes={start}-{start}", "Accept-Encoding": "identity"})
        with urlopen(request, timeout=45) as response:
            if response.status != 206 or response.headers.get("Content-Range") != f"bytes {start}-{start}/{asset['bytes']}" or len(response.read(2)) != 1:
                raise ValueError(f"Audio byte-range delivery failed: {asset['releaseAsset']}")


def run(*, publish=False, verify=False, allow_missing=False, allow_stale=False):
    if allow_stale and not verify:
        raise ValueError('--allow-stale is only permitted with --verify; publication must be current')
    # Offline validation is always first. No GH access when no edition exists.
    args = ["node", "scripts/audio/check-release.mjs"]
    if allow_missing:
        args.append("--allow-missing")
    if allow_stale:
        args.append("--allow-stale")
    print(checked(*args), flush=True)
    inventory_file = ROOT / "audio/release.json"
    if not inventory_file.exists():
        return
    metadata_bytes = inventory_file.read_bytes()
    release = json.loads(metadata_bytes)
    if not (publish or verify):
        total = len(release["assets"])
        print(f"Verifying {total} local attachment(s)...", flush=True)
        for index, asset in enumerate(release["assets"], start=1):
            source = ROOT / "public/audio" / asset["file"]
            if not source.is_file() or source.stat().st_size != asset["bytes"] or digest(source) != asset["sha256"]:
                raise ValueError(f"Missing/corrupt public audio artifact: {asset['file']}; run pnpm run audio:prepare")
            if asset["kind"] == "m4b" or index % 10 == 0 or index == total:
                print(f"Verified local [{index}/{total}] {asset['releaseAsset']}", flush=True)
        print(f"All {total} local attachments verified. No upload performed.", flush=True)
        return
    print("Checking committed inputs and repository state...", flush=True)
    target = require_committed()
    repository, tag = release["repository"], release["tag"]
    expected = {a["releaseAsset"]: a for a in release["assets"]}
    expected[METADATA] = {"bytes": len(metadata_bytes), "sha256": hashlib.sha256(metadata_bytes).hexdigest()}
    marker = f"Audio inventory SHA-256: {release['fingerprint']}"

    def lookup(tag):
        return find_release(repository, tag)

    def validate(remote):
        if remote is None or marker not in (remote.get("body") or ""):
            raise ValueError("Matching managed audio release not found")
        validate_assets(remote, expected)

    @contextmanager
    def stage():
        with tempfile.TemporaryDirectory(prefix="city-changers-audio-") as temporary:
            directory = Path(temporary)
            total = len(release["assets"]) + 1
            total_bytes = sum(asset["bytes"] for asset in release["assets"]) + len(metadata_bytes)
            print(f"Staging {total} audio attachment(s) ({total_bytes / (1024 * 1024):.1f} MiB)...", flush=True)
            for index, asset in enumerate(release["assets"], start=1):
                source = ROOT / "public/audio" / asset["file"]
                if not source.is_file() or source.stat().st_size != asset["bytes"] or digest(source) != asset["sha256"]:
                    raise ValueError(f"Missing/corrupt public artifact: {asset['file']}; run pnpm run audio:prepare locally")
                shutil.copyfile(source, directory / asset["releaseAsset"])
                if asset["kind"] == "m4b" or index % 10 == 0 or index == len(release["assets"]):
                    print(f"Staged [{index}/{total}] {asset['releaseAsset']}", flush=True)
            (directory / METADATA).write_bytes(metadata_bytes)
            print(f"Staged [{total}/{total}] {METADATA}", flush=True)
            yield [str(path) for path in sorted(directory.iterdir())]

    if publish:
        created = publish_release(repository=repository, tag=tag, target=target,
                                  title="City Changers audio",
                                  notes="Complete audio edition: chapter MP3s, language M4Bs, timing cues and public inventory. Publication uses prepared media; this command does not generate narration.",
                                  marker=marker, lookup=lookup, validate=validate, stage=stage)
        print("Published audio release." if created else "Unchanged audio; verified existing release without uploads.", flush=True)
    print(f"Verifying published release {tag}...", flush=True)
    remote = lookup(tag)
    if remote is None:
        raise ValueError(f"Audio release {tag} is not publicly available (missing or private draft). Finish pnpm run audio:release --publish and rerun PR checks before merging; no uploads performed by verification")
    if remote and (remote.get("draft") or remote.get("prerelease")):
        raise ValueError(f"Audio release {tag} is still a draft/prerelease. Finish pnpm run audio:release --publish and rerun PR checks before merging; no uploads performed by verification")
    validate(remote)
    mp3_assets = [a for a in release["assets"] if a["kind"] == "mp3"]
    print(f"Verifying MP3 byte-range delivery for {len(mp3_assets)} track(s)...", flush=True)
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(range_check, asset) for asset in mp3_assets]
        for index, future in enumerate(as_completed(futures), start=1):
            future.result()
            if index % 5 == 0 or index == len(mp3_assets):
                print(f"Verified MP3 byte-range delivery [{index}/{len(mp3_assets)}]", flush=True)
    print(f"Audio release checksums and MP3 byte-range delivery valid: {release['url']}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--publish", action="store_true", help="Upload/resume an immutable release from committed local outputs")
    modes.add_argument("--verify", action="store_true", help="Verify an existing public release and MP3 range support; no uploads")
    parser.add_argument("--allow-missing", action="store_true", help="Allow a checkout without an audio edition (deployment gate)")
    parser.add_argument("--allow-stale", action="store_true", help="Verify integrity of an older edition without requiring current content (verify only)")
    args = parser.parse_args()
    try:
        run(publish=args.publish, verify=args.verify, allow_missing=args.allow_missing, allow_stale=args.allow_stale)
    except (ValueError, RuntimeError, OSError) as error:
        parser.exit(1, f"Audio release: {error}\n")


if __name__ == "__main__":
    main()
