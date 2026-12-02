#!/usr/bin/env python3
"""Remove superseded brand and audio GitHub Releases after deployment."""
from __future__ import annotations

import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from github_release import gh

BRAND_MARKER = "Brand inventory SHA-256:"
AUDIO_MARKER = "Audio inventory SHA-256:"


def active_release_tags(root: Path = ROOT) -> dict[str, str | None]:
    """Return the active brand and audio release tags for this checkout."""
    brand_dir = root / "design/scripts"
    sys.path.insert(0, str(brand_dir))
    spec = importlib.util.spec_from_file_location("brand_release", brand_dir / "brand_release.py")
    brand_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(brand_module)
    brand_tag = brand_module.inventory()["tag"]

    audio_file = root / "audio/release.json"
    audio_tag = json.loads(audio_file.read_text(encoding="utf-8")).get("tag") if audio_file.is_file() else None
    return {"brand": brand_tag, "audio": audio_tag}


def repository_name(root: Path = ROOT) -> str:
    audio_file = root / "audio/release.json"
    if audio_file.is_file():
        return json.loads(audio_file.read_text(encoding="utf-8"))["repository"]
    brand_dir = root / "design/scripts"
    sys.path.insert(0, str(brand_dir))
    spec = importlib.util.spec_from_file_location("brand_release", brand_dir / "brand_release.py")
    brand_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(brand_module)
    return brand_module.REPOSITORY


def classify_release(release: dict) -> str | None:
    body = release.get("body") or ""
    if BRAND_MARKER in body:
        return "brand"
    if AUDIO_MARKER in body:
        return "audio"
    return None


def list_all_releases(repository: str, command=gh) -> list[dict]:
    """Fetch all REST releases plus any draft/missing releases visible via `gh release list`."""
    pages = json.loads(command("api", f"repos/{repository}/releases?per_page=100", "--paginate", "--slurp"))
    by_id = {release["id"]: release for page in pages for release in page}
    seen_pairs = {(release.get("tag_name"), bool(release.get("draft"))) for release in by_id.values()}
    listed = json.loads(command("release", "list", "--repo", repository, "--limit", "1000", "--json", "tagName,isDraft"))
    for entry in listed:
        pair = (entry["tagName"], bool(entry["isDraft"]))
        if pair in seen_pairs:
            continue
        release_id = json.loads(command("release", "view", entry["tagName"], "--repo", repository, "--json", "databaseId"))["databaseId"]
        if release_id not in by_id:
            by_id[release_id] = json.loads(command("api", f"repos/{repository}/releases/{release_id}"))
    return list(by_id.values())


def plan_cleanup(releases: list[dict], active_tags: dict[str, str | None]) -> tuple[list[dict], set[str]]:
    """Select managed releases and orphaned git tags to remove."""
    to_delete_releases: list[dict] = []
    kept_tags: set[str] = set()
    for release in releases:
        kind = classify_release(release)
        if kind is None:
            continue
        target_tag = active_tags.get(kind)
        if target_tag is None:
            continue
        if not release.get("draft") and release.get("tag_name") == target_tag:
            kept_tags.add(target_tag)
        else:
            to_delete_releases.append(release)
    protected_tags = kept_tags | {tag for tag in active_tags.values() if tag}
    to_delete_tags = {
        release["tag_name"]
        for release in to_delete_releases
        if release.get("tag_name") and release["tag_name"] not in protected_tags
    }
    return to_delete_releases, to_delete_tags


def cleanup_releases(repository: str, active_tags: dict[str, str | None], *,
                     command=gh, run=subprocess.run, dry_run: bool = False) -> tuple[list[dict], set[str]]:
    releases = list_all_releases(repository, command=command)
    to_delete_releases, to_delete_tags = plan_cleanup(releases, active_tags)
    if dry_run:
        return to_delete_releases, to_delete_tags
    for release in to_delete_releases:
        command("api", "--method", "DELETE", f"repos/{repository}/releases/{release['id']}")
    for tag in sorted(to_delete_tags):
        result = run(
            ["gh", "api", "--method", "DELETE", f"repos/{repository}/git/refs/tags/{quote(tag, safe='')}"],
            text=True, encoding="utf-8", capture_output=True,
        )
        if result.returncode != 0 and "HTTP 404" not in result.stderr and "Reference does not exist" not in result.stderr:
            raise RuntimeError(result.stderr)
    return to_delete_releases, to_delete_tags


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Report releases and tags that would be deleted")
    args = parser.parse_args()
    repository = repository_name()
    active_tags = active_release_tags()
    releases, tags = cleanup_releases(repository, active_tags, dry_run=args.dry_run)
    prefix = "Would delete" if args.dry_run else "Deleted"
    print(f"Active releases: brand={active_tags['brand']} audio={active_tags['audio']}")
    if not releases and not tags:
        print("No old releases to remove.")
        return 0
    for release in releases:
        kind = "draft" if release.get("draft") else "release"
        print(f"{prefix} {kind} {release['tag_name']} (id {release['id']})")
    for tag in sorted(tags):
        print(f"{prefix} tag {tag}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
