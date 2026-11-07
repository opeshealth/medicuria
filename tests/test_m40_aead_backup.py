"""Real AES-GCM encryption/decryption with synthetic backup fixtures, no live KMS data."""
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest
import uuid

from tools.m40_encrypt_backup_artifact import (
    CHUNK_BYTES, MAGIC, Rejected, decrypt, encrypt,
)
from tools.m40_verify_backup_artifact import verify


class M40EnvelopeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="m40-aead-ci-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.backup = self.root / "synthetic.dump"
        self.key_file = self.root / "data-key"
        self.other_key = self.root / "other-key"
        self.encrypted = self.root / "ciphertext.aead"
        self.restored = self.root / "restored.dump"
        self.plaintext = os.urandom(CHUNK_BYTES + 301)
        self.backup.write_bytes(self.plaintext)
        self.key_file.write_bytes(os.urandom(32))
        self.other_key.write_bytes(os.urandom(32))
        self.cell = str(uuid.uuid4())
        self.facility = str(uuid.uuid4())
        self.backup_id = str(uuid.uuid4())
        self.key_ref = "kms:synthetic-ci/backup-datakey-1"
        self.digest = hashlib.sha256(self.plaintext).hexdigest()

    def _encrypt(self):
        return encrypt(self.backup, self.encrypted, self.key_file,
                       self.cell, self.facility, self.backup_id, self.key_ref)

    def _decrypt(self, **overrides):
        args = dict(
            source_path=self.encrypted,
            output_path=self.restored,
            key_path=self.key_file,
            cell=self.cell,
            facility=self.facility,
            backup=self.backup_id,
            key_ref=self.key_ref,
            expected_sha256=self.digest,
            expected_size=len(self.plaintext),
        )
        args.update(overrides)
        return decrypt(**args)

    def _tamper(self, pos: int):
        data = bytearray(self.encrypted.read_bytes())
        data[pos] ^= 0x4A
        self.encrypted.write_bytes(data)

    def test_round_trip_real_aes256gcm_then_existing_independent_digest_verifier(self):
        result = self._encrypt()
        self.assertTrue(result["encrypted"])
        self.assertEqual(result["algorithm"], "AES-256-GCM")
        self.assertEqual(result["plaintextSha256"], self.digest)
        self.assertTrue(self.encrypted.read_bytes().startswith(MAGIC))
        self.assertNotIn(self.plaintext[:50], self.encrypted.read_bytes())
        self.assertEqual(stat.S_IMODE(self.encrypted.stat().st_mode), 0o600)
        restored = self._decrypt()
        self.assertTrue(restored["restored"])
        self.assertEqual(self.restored.read_bytes(), self.plaintext)
        self.assertEqual(stat.S_IMODE(self.restored.stat().st_mode), 0o600)
        self.assertTrue(verify(self.restored, self.digest, len(self.plaintext))["verified"])

    def test_wrong_key_rejects_without_promoting_any_plaintext(self):
        self._encrypt()
        with self.assertRaisesRegex(Rejected, "envelope_authentication_failed"):
            self._decrypt(key_path=self.other_key)
        self.assertFalse(self.restored.exists())
        self.assertEqual(list(self.root.glob(".m40-staging-*")), [])

    def test_corrupt_authenticated_ciphertext_rejected_no_plaintext(self):
        self._encrypt()
        self._tamper(-30)
        with self.assertRaisesRegex(Rejected, "envelope_authentication_failed"):
            self._decrypt()
        self.assertFalse(self.restored.exists())

    def test_corrupt_gcm_tag_rejected_no_plaintext(self):
        self._encrypt()
        self._tamper(-1)
        with self.assertRaisesRegex(Rejected, "envelope_authentication_failed"):
            self._decrypt()
        self.assertFalse(self.restored.exists())

    def test_modified_bound_header_is_never_authenticated(self):
        self._encrypt()
        data = self.encrypted.read_bytes()
        replacement = data.replace(self.cell.encode(), str(uuid.uuid4()).encode(), 1)
        self.assertNotEqual(data, replacement)
        self.encrypted.write_bytes(replacement)
        with self.assertRaisesRegex(Rejected, "catalogue_envelope_mismatch"):
            self._decrypt()
        self.assertFalse(self.restored.exists())

    def test_wrong_cell_facility_backup_id_and_key_reference_all_fail_closed(self):
        self._encrypt()
        for bad in (
            {"cell": str(uuid.uuid4())},
            {"facility": str(uuid.uuid4())},
            {"backup": str(uuid.uuid4())},
            {"key_ref": "kms:synthetic-ci/other-backup"},
        ):
            with self.subTest(case=bad), self.assertRaisesRegex(Rejected, "catalogue_envelope_mismatch"):
                self._decrypt(**bad)
            self.assertFalse(self.restored.exists())

    def test_wrong_trusted_catalogue_digest_and_size_never_promote_plaintext(self):
        self._encrypt()
        with self.assertRaisesRegex(Rejected, "catalogue_envelope_mismatch"):
            self._decrypt(expected_sha256="0" * 64)
        with self.assertRaisesRegex(Rejected, "catalogue_envelope_mismatch"):
            self._decrypt(expected_size=len(self.plaintext) + 1)
        self.assertFalse(self.restored.exists())

    def test_truncated_payload_and_bogus_magic_never_promote_plaintext(self):
        self._encrypt()
        original = self.encrypted.read_bytes()
        self.encrypted.write_bytes(original[:-8])
        with self.assertRaisesRegex(Rejected, "invalid_envelope_size"):
            self._decrypt()
        self.encrypted.write_bytes(b"BAD!" + original[4:])
        with self.assertRaisesRegex(Rejected, "invalid_envelope"):
            self._decrypt()
        self.assertFalse(self.restored.exists())

    def test_existing_destination_is_never_overwritten(self):
        self._encrypt()
        original = self.encrypted.read_bytes()
        with self.assertRaisesRegex(Rejected, "output_already_exists"):
            self._encrypt()
        self.assertEqual(self.encrypted.read_bytes(), original)
        self.restored.write_text("existing-content", encoding="utf-8")
        with self.assertRaisesRegex(Rejected, "output_already_exists"):
            self._decrypt()
        self.assertEqual(self.restored.read_text(), "existing-content")

    def test_symlink_inputs_and_key_files_are_refused(self):
        self._encrypt()
        link = self.root / "source-link"
        link.symlink_to(self.backup)
        with self.assertRaisesRegex(Rejected, "source_unavailable"):
            encrypt(link, self.root / "new-output", self.key_file,
                    self.cell, self.facility, self.backup_id, self.key_ref)
        keylink = self.root / "key-link"
        keylink.symlink_to(self.key_file)
        with self.assertRaisesRegex(Rejected, "source_unavailable"):
            self._decrypt(key_path=keylink)
        self.assertFalse(self.restored.exists())

    def test_empty_backup_and_invalid_key_length_reject(self):
        self.backup.write_bytes(b"")
        with self.assertRaisesRegex(Rejected, "backup_source_unstable"):
            self._encrypt()
        self.backup.write_bytes(self.plaintext)
        self.key_file.write_bytes(b"short")
        with self.assertRaisesRegex(Rejected, "invalid_key_length"):
            self._encrypt()
        self.assertFalse(self.encrypted.exists())

    def test_cli_prints_only_privacy_safe_evidence_no_secret_or_path(self):
        program = Path(__file__).resolve().parents[1] / "tools" / "m40_encrypt_backup_artifact.py"
        process = subprocess.run([
            sys.executable, str(program), "encrypt", "--source", str(self.backup),
            "--output", str(self.encrypted), "--key-file", str(self.key_file),
            "--cell-id", self.cell, "--facility-id", self.facility,
            "--backup-id", self.backup_id, "--key-ref", self.key_ref,
        ], capture_output=True, text=True)
        self.assertEqual(process.returncode, 0, process.stderr)
        verdict = json.loads(process.stdout)
        self.assertTrue(verdict["encrypted"])
        self.assertNotIn(str(self.backup), process.stdout)
        self.assertNotIn(str(self.key_file), process.stdout)
        self.assertNotIn(self.key_ref, process.stdout)
        self.assertNotIn(self.cell, process.stdout)
        process2 = subprocess.run([
            sys.executable, str(program), "decrypt", "--source", str(self.encrypted),
            "--output", str(self.restored), "--key-file", str(self.other_key),
            "--cell-id", self.cell, "--facility-id", self.facility,
            "--backup-id", self.backup_id, "--key-ref", self.key_ref,
            "--expected-sha256", self.digest, "--expected-size", str(len(self.plaintext)),
        ], capture_output=True, text=True)
        self.assertEqual(process2.returncode, 2)
        self.assertEqual(json.loads(process2.stdout)["reason"], "envelope_authentication_failed")
        self.assertFalse(self.restored.exists())
        self.assertNotIn(str(self.backup), process2.stdout)


if __name__ == "__main__":
    unittest.main()
