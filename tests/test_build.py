"""Version selection and release artifacts. No API access or credentials needed."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build  # noqa: E402


class TestVersion(unittest.TestCase):
    def test_initial_release(self):
        self.assertEqual(build.release_version("1.0.1", ["draft", "v0.2-rc1"], []), "1.0.1")

    def test_automatic_patch(self):
        self.assertEqual(build.release_version("1.0.1", ["v1.0.9", "v1.0.10"], []), "1.0.11")

    def test_explicit_bump(self):
        self.assertEqual(build.release_version("1.1.0", ["v1.0.11"], []), "1.1.0")

    def test_rerun_same_commit(self):
        self.assertEqual(build.release_version("1.0.1", ["v1.1.2", "v1.1.3"], ["v1.1.2"]), "1.1.2")

    def test_unsafe_version(self):
        for value in ["1.0", "1.01.2", "v1.2.3", "1.2.3\nextra", "../file", "1.2.3-beta"]:
            with self.assertRaises(ValueError):
                build.numbers(value)


class TestPackage(unittest.TestCase):
    def test_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            artifact = build.build("1.2.34", dest)
            before = artifact.read_bytes()
            with ZipFile(artifact) as z:
                self.assertEqual(set(z.namelist()), {"manifest.json", "bootstrap.js", "icon.svg", "LICENSE"})
                meta = json.loads(z.read("manifest.json"))
                self.assertEqual(meta["version"], "1.2.34")
                self.assertEqual(z.read("bootstrap.js").decode(), build.bootstrap())
                self.assertNotIn("testHelper", z.read("bootstrap.js").decode())
                self.assertNotIn("eForceQuit", z.read("bootstrap.js").decode())
            profile = meta["applications"]["zotero"]
            self.assertEqual(profile["update_url"], meta["homepage_url"] + "/releases/latest/download/updates.json")
            feed = json.loads((dest / "updates.json").read_text(encoding="utf-8"))
            entry, = feed["addons"][profile["id"]]["updates"]
            self.assertEqual(entry["version"], meta["version"])
            self.assertTrue(entry["update_link"].endswith("/v1.2.34/" + artifact.name))
            self.assertEqual(entry["update_hash"], "sha512:" + hashlib.sha512(before).hexdigest())
            self.assertEqual(before, build.build("1.2.34", dest).read_bytes())


if __name__ == "__main__":
    unittest.main()
