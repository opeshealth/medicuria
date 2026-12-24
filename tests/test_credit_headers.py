"""The credit line tool: where the line goes, what is left alone, and that a second run changes nothing."""
import ast
import hashlib
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import credit_headers as tool  # noqa: E402

LINE = tool.CREDIT.encode()


class Placement(unittest.TestCase):
    def check(self, suffix, before, after):
        self.assertEqual(tool.with_credit(before, suffix), after)
        self.assertEqual(tool.with_credit(after, suffix), after, "a second run changes nothing")

    def test_first_line_by_default(self):
        self.check(".java", b"package a;\n", b"// " + LINE + b"\npackage a;\n")
        self.check(".java", b"/** Module. */\npackage a;\n", b"// " + LINE + b"\n/** Module. */\npackage a;\n")
        self.check(".css", b'@import "a.css";\n', b"/* " + LINE + b' */\n@import "a.css";\n')

    def test_go_credit_is_not_package_documentation(self):
        self.check(".go", b"//go:build linux\n\npackage a\n", b"// " + LINE + b"\n\n//go:build linux\n\npackage a\n")

    def test_shebang_encoding_and_docstring(self):
        source = b'#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\n"""Doc."""\nfrom __future__ import annotations\n'
        out = tool.with_credit(source, ".py")
        self.assertEqual(out.split(b"\n")[:3], [b"#!/usr/bin/env python3", b"# -*- coding: utf-8 -*-", b"# " + LINE])
        self.assertEqual(ast.get_docstring(ast.parse(out)), "Doc.")
        compile(out, "x.py", "exec")
        self.check(".sh", b"#!/bin/sh\nset -e\n", b"#!/bin/sh\n# " + LINE + b"\nset -e\n")

    def test_directives_stay_first(self):
        for directive in (b'"use client";', b"'use server'", b'"use client"; // why'):
            self.check(".tsx", directive + b"\nimport a from 'a';\n", directive + b"\n// " + LINE + b"\nimport a from 'a';\n")
        self.check(".cjs", b'#!/usr/bin/env node\n"use strict";\nx();\n', b'#!/usr/bin/env node\n"use strict";\n// ' + LINE + b"\nx();\n")

    def test_never_inside_a_statement_that_shares_the_directive_line(self):
        source = b'"use client";import {\n a} from "a";\n'
        self.check(".tsx", source, b"// " + LINE + b"\n" + source)

    def test_charset_stays_first(self):
        self.check(".css", b'@charset "utf-8";\n@import "a";\n', b'@charset "utf-8";\n/* ' + LINE + b' */\n@import "a";\n')

    def test_line_ends_and_byte_order_mark_are_kept(self):
        self.check(".ts", b"a();\r\nb();\r\n", b"// " + LINE + b"\r\na();\r\nb();\r\n")
        self.check(".ps1", tool.BOM + b"Get-Item\n", tool.BOM + b"# " + LINE + b"\nGet-Item\n")
        self.assertNotIn(b"\r", tool.with_credit(b"a();\nb();\n", ".ts"))
        self.check(".sh", b"#!/bin/sh", b"#!/bin/sh\n# " + LINE + b"\n")


class Skipping(unittest.TestCase):
    def reason(self, name, data=b"code\n", recorded=(), committed=None):
        return tool.skip_reason(name, data, set(recorded), committed)

    def test_kinds_left_alone(self):
        for name in ("services/a/db/migration/V1__a.sql", "deploy/a.yaml", "a.json", "a.png", "docs/a.mjs", "evidence/a.py",
                     "tests/fixtures/a.mjs", "a/next-env.d.ts", "a/spec.generated.ts", "a/catalog_generated.go"):
            self.assertIsNotNone(self.reason(name), name)
        self.assertEqual(self.reason("a.ts", b"// Generated from a drawing.\n"), "generated")
        self.assertEqual(self.reason("a.ts", b"/* Icons, MIT licence */\n"), "names another licence or owner")
        self.assertIsNone(self.reason("a.py", b'"""Checks the generated list."""\n'))
        self.assertIsNone(self.reason("services/a/src/main/java/a/package-info.java"))

    def test_recorded_hash(self):
        lf = hashlib.sha256(b"a\nb\n").hexdigest()
        self.assertEqual(self.reason("a.ts", b"a\nb\n", [lf]), "hash recorded in the repository")
        self.assertEqual(self.reason("a.ts", b"a\r\nb\r\n", [lf]), "hash recorded in the repository")
        self.assertEqual(self.reason("a.ts", b"edited\n", [lf], b"a\nb\n"), "hash recorded in the repository")


class Repository(unittest.TestCase):
    def test_dry_run_write_and_second_run(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            files = {"a.ts": b"a();\n", "b.py": b"x = 1\n", "pinned.ts": b"p();\n", "c.sql": b"select 1;\n"}
            files["list.txt"] = hashlib.sha256(files["pinned.ts"]).hexdigest().encode() + b"  pinned.ts\n"
            for name, data in files.items():
                (root / name).write_bytes(data)
            # Never the repository of the caller: a GIT_DIR left in the shell would send this trial commit into it.
            env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
            git = lambda *a: subprocess.run(["git", "-c", "core.autocrlf=false", "-c", "user.name=t", "-c", "user.email=t@example.invalid", *a], env=env,
                                            cwd=root, check=True, capture_output=True)
            git("init", "-q"), git("add", "."), git("commit", "-qm", "t")
            (root / "pinned.ts").write_bytes(b"p(); // open edit\n")

            missing, present, skipped = tool.run(root)
            self.assertEqual((missing, present), (["a.ts", "b.py"], 0))
            self.assertEqual(skipped["hash recorded in the repository"], ["pinned.ts"])
            self.assertEqual((root / "a.ts").read_bytes(), files["a.ts"], "a dry run writes nothing")

            tool.run(root, write=True)
            first = {n: (root / n).read_bytes() for n in files}
            self.assertIn(LINE, first["a.ts"])
            self.assertEqual(first["c.sql"], files["c.sql"])
            self.assertEqual(tool.run(root, write=True)[:2], ([], 2))
            self.assertEqual({n: (root / n).read_bytes() for n in files}, first)


if __name__ == "__main__":
    unittest.main()
