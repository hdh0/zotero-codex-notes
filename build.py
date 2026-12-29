"""Build a Zotero XPI and a matching GitHub Releases update feed."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
SCRIPTS = ("core.js", "markdown.js", "cli.js", "jobs.js", "settings.js", "main.js")
MANIFEST = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
ZOTERO = MANIFEST["applications"]["zotero"]
VERSION = MANIFEST["version"]
VERSION_RE = re.compile(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8").rstrip() + "\n"


def bootstrap() -> str:
    return "\n".join(read_text(SRC / name) for name in SCRIPTS)


def numbers(value: str) -> tuple[int, ...]:
    if not VERSION_RE.fullmatch(value):
        raise ValueError("Expected version MAJOR.MINOR.PATCH")
    return tuple(map(int, value.split(".")))


def release_version(base: str, all_tags: list[str], head_tags: list[str]) -> str:
    """Respect explicit bumps. A rerun reuses the same commit's release."""
    def versions(tags):
        return [numbers(t[1:]) for t in tags if t.startswith("v") and VERSION_RE.fullmatch(t[1:])]

    current = versions(head_tags)
    previous = versions(all_tags)
    declared = numbers(base)
    if current:
        target = max(current)
    elif not previous or declared > max(previous):
        target = declared
    else:
        major, minor, patch = max(previous)
        target = (major, minor, patch + 1)
    return ".".join(map(str, target))


def git_tags(*args: str) -> list[str]:
    return subprocess.check_output(["git", "tag", "--list", *args], cwd=ROOT, text=True).splitlines()


def package(path: Path, code: str, version: str = VERSION) -> None:
    numbers(version)
    subprocess.run(["node", "--check", "-"], input=code.encode("utf-8"), check=True)
    entries = {
        "manifest.json": json.dumps(dict(MANIFEST, version=version), indent=2, ensure_ascii=False) + "\n",
        "icon.svg": read_text(SRC / "icon.svg"),
        "bootstrap.js": code,
        "LICENSE": read_text(ROOT / "LICENSE"),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(path, "w") as archive:
        for name, text in entries.items():
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, text.encode("utf-8"), compress_type=ZIP_DEFLATED)
    with ZipFile(path) as archive:
        if archive.testzip() is not None or set(archive.namelist()) != set(entries):
            raise RuntimeError("Invalid XPI")
        if json.loads(archive.read("manifest.json"))["version"] != version:
            raise RuntimeError("XPI version does not match the release")
    print(f"Built {path.name} ({path.stat().st_size} bytes)")


def build(version: str, folder: Path) -> Path:
    numbers(version)
    path = folder / f"Codex-Paper-Notes-{version}.xpi"
    package(path, bootstrap(), version)
    release = f"{MANIFEST['homepage_url']}/releases/download/v{version}/{path.name}"
    entry = {
        "version": version,
        "update_link": release,
        "update_hash": "sha512:" + hashlib.sha512(path.read_bytes()).hexdigest(),
        "applications": {
            "zotero": {k: ZOTERO[k] for k in ("strict_min_version", "strict_max_version")}
        },
    }
    feed = {"addons": {ZOTERO["id"]: {"updates": [entry]}}}
    (folder / "updates.json").write_bytes((json.dumps(feed, indent=2) + "\n").encode("utf-8"))
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group()
    choice.add_argument("--version", help="Set an explicit MAJOR.MINOR.PATCH")
    choice.add_argument("--release", action="store_true", help="Use the full Git tag history")
    parser.add_argument("--github-output", type=Path, help="Write Actions step outputs")
    args = parser.parse_args()
    if args.release:
        version = release_version(VERSION, git_tags(), git_tags("--points-at", "HEAD"))
    else:
        version = args.version or VERSION
    path = build(version, ROOT / "dist")
    if args.github_output:
        with args.github_output.open("a", encoding="utf-8") as f:
            f.write(f"tag=v{version}\nasset=dist/{path.name}\n")


if __name__ == "__main__":
    main()
