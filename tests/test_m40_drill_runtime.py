"""Operator recovery checks; the successful PostgreSQL restore runs in the same CI workflow."""
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import time
import unittest
from unittest.mock import patch

from tools import m40_pitr_drill as drill


def reply(output=b""):
    return subprocess.CompletedProcess([], 0, stdout=output, stderr=b"")


class RecoveryOperatorTests(unittest.TestCase):
    def setUp(self):
        self.stack = drill.Stack("a" * 32)

    def test_real_subprocess_terminates_at_deadline_without_disclosing_arguments(self):
        original = subprocess.run

        def stalled(command, **options):
            self.assertEqual(command, ["docker", "version", "synthetic-private-argument"])
            return original([sys.executable, "-c", "import time; time.sleep(30)"], **options)

        started = time.monotonic()
        with patch.object(drill.subprocess, "run", side_effect=stalled):
            with self.assertRaisesRegex(drill.DrillFailed, "^docker_version_timed_out$"):
                self.stack.docker("version", "synthetic-private-argument", timeout=0.25)
        self.assertLess(time.monotonic() - started, 8)

    def test_inspection_failure_is_not_reported_as_a_stopped_database(self):
        with patch.object(drill.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, b"", b"private")):
            with self.assertRaisesRegex(drill.DrillFailed, "^docker_inspect_exit_1$"):
                self.stack.running("fixture")

    def test_cleanup_only_removes_owned_resources_and_confirms_absence(self):
        cid = "c" * 64
        name = self.stack.prefix + "-primary"
        volume = self.stack.prefix + "-primary-data"
        responses = [reply(f"{cid} {name}\n".encode()), reply(f"{volume}\n".encode()),
                     reply(), reply(), reply(), reply()]
        with patch.object(self.stack, "docker", side_effect=responses) as docker:
            self.stack.cleanup()
        args = [call.args for call in docker.call_args_list]
        self.assertEqual(args[2:4], [("rm", "--force", "--volumes", cid), ("volume", "rm", volume)])
        self.assertEqual(args[:2], args[-2:])
        for listing in args[:2]:
            self.assertIn("label=" + self.stack.label, listing)
        self.assertEqual(self.stack.cleanup_state, "verified")

    def test_cleanup_rejects_foreign_resource_name_even_under_requested_label(self):
        cid = "c" * 64
        for containers, volumes in [(f"{cid} unrelated\n", ""), ("", "other-volume\n")]:
            with self.subTest(containers=containers, volumes=volumes):
                with patch.object(self.stack, "docker", side_effect=[reply(containers.encode()), reply(volumes.encode())]) as docker:
                    with self.assertRaisesRegex(drill.DrillFailed, "unexpected_"):
                        self.stack.cleanup()
                self.assertEqual(docker.call_count, 2)
                self.assertEqual(self.stack.cleanup_state, "unverified")

    def test_cleanup_refuses_an_invalid_id_and_an_unconfirmed_removal(self):
        for run_id in ("", "*", "--all", "a" * 8):
            with self.assertRaisesRegex(drill.DrillFailed, "invalid_run_id"):
                drill.Stack(run_id)
        volume = (self.stack.prefix + "-data\n").encode()
        with patch.object(self.stack, "docker", side_effect=[reply(), reply(volume), reply(), reply(), reply(volume)]):
            with self.assertRaisesRegex(drill.DrillFailed, "resources_remaining"):
                self.stack.cleanup()
        self.assertEqual(self.stack.cleanup_state, "unverified")

    def test_existing_volume_without_ownership_label_is_refused(self):
        with patch.object(self.stack, "docker", side_effect=[reply(), reply(b"another-run\n")]) as docker:
            with self.assertRaisesRegex(drill.DrillFailed, "volume_ownership_mismatch"):
                self.stack.volume("data")
        self.assertEqual(docker.call_count, 2)

    def test_every_container_starts_on_an_isolated_network_with_its_run_label(self):
        cid = "b" * 64
        with patch.object(self.stack, "docker", return_value=reply(cid.encode())) as docker:
            self.assertEqual(self.stack.start("primary", ["sample:/var/lib/postgresql"]), cid)
        args = docker.call_args.args
        self.assertEqual(args[:7], ("run", "--name", self.stack.prefix + "-primary", "--label",
                                    self.stack.label, "--network", "none"))

    def test_recovery_transmits_files_as_streams_and_retains_wal_names(self):
        captures = []
        def consume(name, *args, stdin):
            self.assertTrue(hasattr(stdin, "fileno"))
            if name.startswith("load-wal-"):
                with tarfile.open(fileobj=stdin, mode="r") as archive:
                    captures.append([(n, archive.extractfile(n).read()) for n in archive.getnames()])
            else:
                captures.append(stdin.read())

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            base, segment = root / "base", root / "wal"
            base.write_bytes(b"base")
            segment.write_bytes(b"wal-content")
            with patch.object(self.stack, "volume", return_value="owned"), patch.object(self.stack, "run", side_effect=consume):
                drill.load_recovery_volume(self.stack, base, {"000000010000000000000003": segment}, "2030-01-01 00:00:00+00")
        self.assertEqual(captures, [[("000000010000000000000003", b"wal-content")], b"base"])

    def test_unconfirmed_create_reports_unverified_until_later_cleanup(self):
        with patch.object(drill.subprocess, "run", side_effect=subprocess.TimeoutExpired(["docker"], 1)):
            with self.assertRaisesRegex(drill.DrillFailed, "timed_out"):
                self.stack.volume("primary-data")
        with patch.object(self.stack, "docker", return_value=reply()):
            with self.assertRaisesRegex(drill.DrillFailed, "reinspect_after_timed_out_create"):
                self.stack.cleanup()
        self.assertEqual(self.stack.cleanup_state, "unverified")
        retry = drill.Stack(self.stack.run_id)
        with patch.object(retry, "docker", return_value=reply()):
            retry.cleanup()
        self.assertEqual(retry.cleanup_state, "verified")

    def test_receipt_retires_a_previous_success_before_probes(self):
        with tempfile.TemporaryDirectory() as directory:
            evidence = Path(directory) / "evidence.json"
            evidence.write_text('{"status":"PASS"}', encoding="utf-8")
            observed = []
            def record():
                observed.append(json.loads(evidence.read_text(encoding="utf-8"))["status"])
                return False
            with (patch.object(sys, "argv", ["drill", "--evidence", str(evidence)]),
                  patch.object(drill, "posix_files_supported", side_effect=record),
                  patch.object(sys, "stdout", new_callable=io.StringIO),
                  patch.object(sys, "stderr", new_callable=io.StringIO)):
                self.assertEqual(drill.main(), 2)
            self.assertEqual(observed, ["RUNNING"])
            self.assertEqual(json.loads(evidence.read_text(encoding="utf-8"))["status"], "REFUSED")

    def test_unsupported_host_refuses_before_provider_or_docker_and_writes_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            evidence = Path(directory) / "evidence.json"
            with patch.object(sys, "argv", ["drill", "--evidence", str(evidence)]), \
                 patch.object(drill, "posix_files_supported", return_value=False), \
                 patch.object(drill, "key_provider_from_env") as keys, patch.object(drill.Stack, "docker") as docker, \
                 patch.object(sys, "stdout", new_callable=io.StringIO), patch.object(sys, "stderr", new_callable=io.StringIO):
                self.assertEqual(drill.main(), 2)
            keys.assert_not_called()
            docker.assert_not_called()
            self.assertEqual(json.loads(evidence.read_text())["cleanup"], "not_needed")
            self.assertEqual(json.loads(evidence.read_text())["reason"], "posix_trusted_files_required")
