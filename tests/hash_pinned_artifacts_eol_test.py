"""Hash-pinned artefacts must be checked out byte for byte, whatever core.autocrlf says.

Independent review 2026-12-09 report 10 W8: with core.autocrlf=true and no .gitattributes the 20 signed M17 package drafts were checked out with CRLF,
their hashes changed and the M17 install and typed-record tests failed on Windows. Run: python tests/hash_pinned_artifacts_eol_test.py
"""
from __future__ import annotations

import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Directories whose files are pinned by hash. Add a directory here and to .gitattributes together.
PINNED = ["registers/m17-package-drafts-v1", "docs/drawings"]


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


class HashPinnedArtifacts(unittest.TestCase):
    def files(self):
        out = [line for d in PINNED for line in git("ls-files", "-s", "--", d).splitlines()]
        self.assertTrue(out, "no pinned files found")
        return [(line.split()[1], line.split("\t", 1)[1]) for line in out]

    def test_pinned_files_are_never_converted(self):
        for _, path in self.files():
            with self.subTest(path=path):
                self.assertIn(f"{path}: text: unset", git("check-attr", "text", "--", path))

    def test_working_tree_bytes_equal_the_committed_bytes(self):
        for blob, path in self.files():
            with self.subTest(path=path):
                self.assertEqual(blob, git("hash-object", "--no-filters", "--", path).strip(), f"{path} differs from the committed bytes; run git add --renormalize")


if __name__ == "__main__":
    unittest.main()
