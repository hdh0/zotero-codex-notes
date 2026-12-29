"""Build a reproducible Zotero XPI using only Node.js and Python's standard library."""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
SCRIPTS = ("core.js", "cli.js", "jobs.js", "main.js")
MANIFEST = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
ZOTERO = MANIFEST["applications"]["zotero"]
VERSION = MANIFEST["version"]
FILENAME = f"Codex-Paper-Notes-{VERSION}.xpi"


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8").rstrip() + "\n"


def bootstrap() -> str:
    return "\n".join(read_text(SRC / name) for name in SCRIPTS)


def package(path: Path, code: str) -> None:
    subprocess.run(["node", "--check", "-"], input=code.encode("utf-8"), check=True)
    entries = {
        "manifest.json": read_text(SRC / "manifest.json"),
        "icon.svg": read_text(SRC / "icon.svg"),
        "bootstrap.js": code,
        "LICENSE": read_text(ROOT / "LICENSE"),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    # Normalize timestamps, permissions and ZIP metadata across clean checkouts.
    with ZipFile(path, "w") as archive:
        for name, text in entries.items():
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, text.encode("utf-8"), compress_type=ZIP_DEFLATED)
    with ZipFile(path) as archive:
        if archive.testzip() is not None or set(archive.namelist()) != set(entries):
            raise RuntimeError("Package integrity check failed")
    print(f"Built {path.name} ({path.stat().st_size} bytes)")


def update_feed() -> str:
    release = f"{MANIFEST['homepage_url']}/releases/download/v{VERSION}/{FILENAME}"
    entry = {
        "version": VERSION,
        "update_link": release,
        "applications": {
            "zotero": {k: ZOTERO[k] for k in ("strict_min_version", "strict_max_version")}
        },
    }
    feed = {"addons": {ZOTERO["id"]: {"updates": [entry]}}}
    return json.dumps(feed, indent=2, ensure_ascii=False) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-feed", action="store_true", help="Regenerate updates.json")
    parser.add_argument("--check-feed", action="store_true", help="Check version and asset URL")
    args = parser.parse_args()
    feed = ROOT / "updates.json"
    if args.update_feed:
        feed.write_bytes(update_feed().encode("utf-8"))
    if args.check_feed and read_text(feed) != update_feed():
        parser.error("Stale updates.json. Run python build.py --update-feed.")
    package(ROOT / "dist" / FILENAME, bootstrap())


if __name__ == "__main__":
    main()
