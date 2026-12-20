"""Check the locally built wheel with Python 3.10+ and uv, without network access."""

from email.parser import BytesParser
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
import venv
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
FILES = {
    "jarbird_receipts": (
        "__init__.py", "receipts.py", "test_receipts.py",
        "synthetic-jarbird.jsonl", "synthetic-openrouter.jsonl",
    ),
    "jarbird_reprice": (
        "__init__.py", "reprice.py", "test_reprice.py", "rates.json", "example.csv",
        "usage_jsonl.py", "test_usage_jsonl.py", "example-usage.jsonl",
    ),
}


class WheelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        wheels = list((ROOT / "dist").glob("jarbird_receipts-*-py3-none-any.whl"))
        if len(wheels) != 1:
            raise RuntimeError("Build one fresh wheel with uv build in a clean checkout.")
        cls.wheel = wheels[0]
        directory = TemporaryDirectory(prefix="jarbird wheel ")
        cls.addClassCleanup(directory.cleanup)
        cls.work = Path(directory.name)
        env = cls.work / "env"
        venv.EnvBuilder(with_pip=False).create(env)
        cls.bin = env / ("Scripts" if os.name == "nt" else "bin")
        cls.python = cls.bin / ("python.exe" if os.name == "nt" else "python")
        subprocess.run([
            "uv", "pip", "install", "--offline", "--no-index", "--no-deps",
            "--python", cls.python, cls.wheel,
        ], cwd=cls.work, check=True, timeout=60)

    def test_contents(self):
        with ZipFile(self.wheel) as archive:
            info = self.wheel.name.removesuffix("-py3-none-any.whl") + ".dist-info/"
            names = archive.namelist()
            payload = [name for name in names if not name.startswith(info)]
            expected = [f"{pkg}/{name}" for pkg, files in FILES.items() for name in files]
            self.assertCountEqual(payload, expected)
            meta = BytesParser().parsebytes(archive.read(info + "METADATA"))
            self.assertEqual(meta["Requires-Python"], ">=3.10")
            self.assertIsNone(meta["Requires-Dist"])
            self.assertEqual(archive.read(info + "licenses/LICENSE"), (ROOT / "LICENSE").read_bytes())

    def test_installed_self_checks(self):
        subprocess.run([
            self.python, "-I", "-B", "-m", "unittest",
            "jarbird_receipts.test_receipts", "jarbird_reprice.test_reprice",
            "jarbird_reprice.test_usage_jsonl",
        ], cwd=self.work, check=True, timeout=60)

    def command(self, name, *args, fail=False, stdin=""):
        exe = self.bin / (name + ".exe" if os.name == "nt" else name)
        proc = subprocess.run([exe, *args], cwd=self.work, input=stdin, text=True, capture_output=True, timeout=10)
        if fail:
            self.assertNotEqual(proc.returncode, 0)
            self.assertEqual(proc.stdout, "")
            self.assertNotIn("private-marker", proc.stderr)
            self.assertNotIn("Traceback", proc.stderr)
        else:
            self.assertEqual(proc.returncode, 0, proc.stderr)
        return proc.stdout

    def test_demos_are_labeled_and_separate(self):
        data = json.loads(self.command("jarbird-receipts", "--demo"))
        self.assertIs(data["synthetic"], True)
        self.assertEqual(data["comparison"], "matched OpenRouter charges")
        self.assertEqual(data["difference_usd"], "-0.00003")
        output = self.command("jarbird-reprice", "--demo")
        self.assertIn("Synthetic", output)
        self.assertIn("+0.0099726934", output)
        for name in ("jarbird-receipts", "jarbird-reprice"):
            self.command(name, fail=True)
            self.command(name, "--demo", "usage.csv", fail=True)
            self.command(name, "--demo", "--expect", "2", fail=True)
        self.command("jarbird-receipts", "--demo", "--openrouter", "x", fail=True)

    def test_stdin_agrees_with_usage_demo(self):
        data = (ROOT / "examples/openrouter-csv/example-usage.jsonl").read_text(encoding="utf-8")
        demo = self.command("jarbird-usage", "--demo")
        self.assertIn("Synthetic", demo)
        self.assertIn("+0.0099726934", demo)
        run = self.command("jarbird-usage", "--expect", "2", "--confirmed-5m", stdin=data)
        self.assertEqual(demo.split("\n", 1)[1], run)
        self.command("jarbird-usage", "--expect", "2", stdin=data, fail=True)
        self.command("jarbird-usage", "--expect", "3", "--confirmed-5m",
                     stdin=data + "private-marker\n", fail=True)

    def test_user_files_from_another_directory(self):
        def copy(source):
            path = self.work / ("résumé " + Path(source).name)
            lines = (ROOT / "examples" / source).read_bytes().splitlines()
            path.write_bytes(b"\xef\xbb\xbf" + b"\r\n".join(lines) + b"\r\n")
            return path.name

        jb = copy("receipt-audit/synthetic-jarbird.jsonl")
        other = copy("receipt-audit/synthetic-openrouter.jsonl")
        csv = copy("openrouter-csv/example.csv")
        result = json.loads(self.command("jarbird-receipts", jb, "--expect", "2"))
        self.assertNotIn("synthetic", result)
        self.assertEqual(result["difference_usd"], "0.000228")
        pair = json.loads(self.command("jarbird-receipts", jb, "--openrouter", other))
        self.assertFalse(pair["lower_cost"])
        self.assertIn("+0.0099726934", self.command("jarbird-reprice", csv, "--expect", "2"))
        for name, file in (("jarbird-receipts", jb), ("jarbird-reprice", csv)):
            self.command(name, file, "--expect", "3", fail=True)
            with (self.work / file).open("ab") as f:
                f.write(b"private-marker\r\n")
            self.command(name, file, fail=True)


if __name__ == "__main__":
    unittest.main()
