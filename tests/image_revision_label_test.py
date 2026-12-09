"""Every image built from this repository carries the commit it was built from (independent review 2026-12-09 report 10).

The final stage of each Dockerfile declares ARG MEDICURIA_REVISION and labels the image org.opencontainers.image.revision with it, so a running
container can be tied to a commit with `docker inspect`. Build with --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD); without it the label
reads "unknown", which an acceptance run must refuse. Run: python tests/image_revision_label_test.py
"""
from __future__ import annotations

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def dockerfiles():
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    return [p for p in out if re.search(r"(^|/)Dockerfile(\.[a-z]+)?$", p) and not p.endswith(".dockerignore")]


class ImageRevisionLabel(unittest.TestCase):
    def test_every_final_stage_labels_its_revision(self):
        files = dockerfiles()
        self.assertGreater(len(files), 20)
        for path in files:
            with self.subTest(path=path):
                text = (ROOT / path).read_text(encoding="utf-8")
                final = re.split(r"(?im)^FROM\s", text)[-1]
                self.assertRegex(final, r"(?m)^ARG MEDICURIA_REVISION=unknown$")
                self.assertRegex(final, r"(?m)^LABEL org\.opencontainers\.image\.revision=\$MEDICURIA_REVISION")


if __name__ == "__main__":
    unittest.main()
