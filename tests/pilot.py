"""Exercise the extension in an isolated Zotero profile on Windows."""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from build import ROOT, ZOTERO, bootstrap, package  # noqa: E402


def write_sample(path):
    c = Canvas(str(path))
    for page in (1, 2):
        c.drawString(50, 775, "Testing the note generator on a synthetic two-page paper")
        if page == 2:
            c.drawString(50, 740, "42 red circles were visible on the second page of the document.")
        for i in range(12):
            c.drawString(50, 685 - i * 30, f"Local PDF text retrieval on a synthetic document, line {i}.")
        c.showPage()
    c.save()


def run(root, app, node):
    profile, data, tmp = (root / d for d in ("profile", "testdata", "tmp"))
    for d in (profile, data, tmp):
        d.mkdir()
    prefs = {
        "extensions.zotero.useDataDir": True,
        "extensions.zotero.dataDir": str(data),
        "extensions.zotero.firstRun2": False,
        "extensions.zotero.firstRunGuidance": False,
        "extensions.zotero.sync.autoSync": False,
        "extensions.zotero.httpServer.enabled": False,
        "extensions.zoteroWinWordIntegration.skipInstallation": True,
        "extensions.zoteroOpenOfficeIntegration.skipInstallation": True,
        "extensions.autoDisableScopes": 14,
        "extensions.enabledScopes": 1,
        "extensions.update.enabled": False,
        "extensions.zotero.automaticSnapshots": False,
        "extensions.zotero.automaticTags": False,
        "extensions.zotero.translators.autoUpdate": False,
        "app.update.enabled": False,
        "browser.shell.checkDefaultBrowser": False,
        "datareporting.healthreport.uploadEnabled": False,
    }
    (profile / "user.js").write_text(
        "".join(f'user_pref("{k}", {json.dumps(v)});\n' for k, v in prefs.items()),
        encoding="utf-8",
    )
    settings = {
        "testDir": str(data),
        "testNode": node,
        "testHelper": str(HERE / "local-fixture.cjs"),
    }
    prelude = "".join(f"const {key} = {json.dumps(value)};\n" for key, value in settings.items())
    code = bootstrap() + prelude + (HERE / "harness.js").read_text(encoding="utf-8")
    package(profile / "extensions" / (ZOTERO["id"] + ".xpi"), code)
    write_sample(data / "sample.pdf")
    env = dict(os.environ, MOZ_HEADLESS="1", MOZ_NO_REMOTE="1", MOZ_CRASHREPORTER_DISABLE="1",
               TMP=str(tmp), TEMP=str(tmp))
    cmd = [str(app), "-no-remote", "-profile", str(profile), "-datadir", str(data), "-headless"]
    subprocess.run(cmd, cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, timeout=75, check=True,
                   creationflags=subprocess.CREATE_NO_WINDOW)
    report = json.loads((data / "testlog.json").read_text(encoding="utf-8"))
    passed = (
        report.get("step") == "done"
        and len(report.get("menus", [])) == 2
        and report.get("menuLabel") == "Codex 论文笔记"
        and len(report.get("actions", [])) == 9
        and report["calls"] == report["afterRepeat"] == report["generated"] == 1
        and all(report[k] for k in ("retried", "failedSafely", "paused", "unmatchedSkipped",
                                    "escaped", "pageLink", "child", "custom", "editor", "markdown"))
    )
    if not passed:
        raise RuntimeError(f"Test failed at {report.get('step')}: {report.get('error', report.get('events'))}")
    print("PASS", report["zotero"], report["cli"].splitlines()[0], report["events"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    default = Path(os.getenv("ProgramFiles", "C:/Program Files")) / "Zotero" / "zotero.exe"
    parser.add_argument("--zotero", type=Path, default=default)
    args = parser.parse_args()
    node = shutil.which("node.exe")
    if os.name != "nt" or not args.zotero.is_file() or not node:
        parser.error("Windows, Node.js and Zotero 10 are required. Pass --zotero if needed.")
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="smoke-", dir=dist, ignore_cleanup_errors=True) as td:
        run(Path(td), args.zotero.resolve(), node)


if __name__ == "__main__":
    main()
