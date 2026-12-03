"""Exercise the M24 gate listener over real TLS with disposable site and handset keys."""
import base64
import datetime as dt
import http.client
import ipaddress
import os
from pathlib import Path
import secrets
import shutil
import socket
import ssl
import subprocess
import tempfile
import time
import unittest
import uuid

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization as ser
from cryptography.hazmat.primitives.asymmetric import ec, ed25519
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID


def certificate(label, signer=None, usage=None):
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, label)])
    now = dt.datetime.now(dt.timezone.utc)
    builder = (x509.CertificateBuilder().subject_name(name)
               .issuer_name(signer[1].subject if signer else name)
               .public_key(key.public_key()).serial_number(x509.random_serial_number())
               .not_valid_before(now - dt.timedelta(minutes=1))
               .not_valid_after(now + dt.timedelta(days=1))
               .add_extension(x509.BasicConstraints(ca=not signer, path_length=None), critical=True)
               .add_extension(x509.KeyUsage(
                   digital_signature=signer is not None, content_commitment=False,
                   key_encipherment=False, data_encipherment=False, key_agreement=False,
                   key_cert_sign=signer is None, crl_sign=signer is None,
                   encipher_only=None, decipher_only=None), critical=True)
               .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
               .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(
                   signer[0].public_key() if signer else key.public_key()), critical=False))
    if usage:
        builder = builder.add_extension(x509.ExtendedKeyUsage([usage]), critical=False)
    if usage == ExtendedKeyUsageOID.SERVER_AUTH:
        builder = builder.add_extension(x509.SubjectAlternativeName(
            [x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
    return key, builder.sign(signer[0] if signer else key, hashes.SHA256())


class GateWitnessTest(unittest.TestCase):
    origin = "https://workforce.synthetic.test"

    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parents[1]
        sources = root / "services/hr-payroll-core/src/main/java/org/medicuria/hr/gate"
        home = os.environ.get("JAVA_HOME")
        java = str(Path(home) / "bin/java") if home else shutil.which("java")
        javac = str(Path(home) / "bin/javac") if home else shutil.which("javac")
        tmp = tempfile.TemporaryDirectory(prefix="m24-gate-tls-")
        cls.addClassCleanup(tmp.cleanup)
        work = Path(tmp.name)
        ca = certificate("Disposable facility CA")
        server = certificate("Gate listener", ca, ExtendedKeyUsageOID.SERVER_AUTH)
        station = certificate("Enrolled attendant handset", ca, ExtendedKeyUsageOID.CLIENT_AUTH)
        unrelated = certificate("Unenrolled handset", ca, ExtendedKeyUsageOID.CLIENT_AUTH)
        password = secrets.token_hex(20)
        enc = ser.BestAvailableEncryption(password.encode())
        (work/"server.p12").write_bytes(pkcs12.serialize_key_and_certificates(
            b"server", server[0], server[1], [ca[1]], enc))
        (work/"trust.p12").write_bytes(pkcs12.serialize_java_truststore(
            [pkcs12.PKCS12Certificate(ca[1], b"facility")], enc))
        signing = ed25519.Ed25519PrivateKey.generate()
        cls.signer = signing.public_key()
        (work/"sign.der").write_bytes(signing.private_bytes(ser.Encoding.DER, ser.PrivateFormat.PKCS8, ser.NoEncryption()))
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            cls.port = probe.getsockname()[1]
        cls.gate_id = str(uuid.uuid4())
        cls.poster = "Medicuria:GATE:1:" + cls.gate_id
        config = work/"witness.properties"
        config.write_text("\n".join([
            f"webOrigin={cls.origin}", "allowedClientNetworks=127.0.0.1/32", "bindAddress=127.0.0.1",
            f"port={cls.port}", "tlsKeyStore=server.p12", "terminalTrustStore=trust.p12", "signingKeyDer=sign.der",
            f"gate.{cls.gate_id}=NORTH", f"terminal.{station[1].fingerprint(hashes.SHA256()).hex()}=NORTH"
        ]), encoding="ascii")
        cls.contexts = {}
        for label, identity in [("staff", None), ("attendant", station), ("unregistered", unrelated)]:
            ctx = ssl.create_default_context(cadata=ca[1].public_bytes(ser.Encoding.PEM).decode())
            ctx.verify_flags |= ssl.VERIFY_X509_STRICT
            if identity:
                (work/"client.crt").write_bytes(identity[1].public_bytes(ser.Encoding.PEM))
                (work/"client.key").write_bytes(identity[0].private_bytes(ser.Encoding.PEM, ser.PrivateFormat.PKCS8, enc))
                ctx.load_cert_chain(work/"client.crt", work/"client.key", password=password)
            cls.contexts[label] = ctx
        subprocess.run([javac, "-d", str(work), *map(str, sources.glob("*.java"))], check=True)
        proc = subprocess.Popen([java, "-cp", str(work), "org.medicuria.hr.gate.GateWitness", str(config)],
                                cwd=work, env={**os.environ, "MEDICURIA_GATE_STORE_PASSWORD": password})
        def stop():
            proc.terminate()
            proc.wait(timeout=10)
        cls.addClassCleanup(stop)
        nonce = secrets.token_hex(32)
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError("Gate listener exited before accepting TLS")
            try:
                if cls.post("/network", nonce) == (200, nonce):
                    break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError("Gate listener did not become ready")

    @classmethod
    def post(cls, path, body, *, identity="staff", web=False, source="127.0.0.1", headers=None):
        conn = http.client.HTTPSConnection("127.0.0.1", cls.port, context=cls.contexts[identity],
                                           timeout=5, source_address=(source, 0))
        try:
            conn.request("POST", path, body=body, headers={**({"Origin": cls.origin} if web else {}), **(headers or {})})
            res = conn.getresponse()
            return res.status, res.read().decode()
        finally:
            conn.close()

    def assert_proof(self, response, nonce, expected_gate):
        status, proof = response
        self.assertEqual(status, 200)
        gate, epoch, encoded = proof.split(".")
        self.assertEqual(gate, expected_gate)
        self.assertLess(abs(int(time.time())-int(epoch)), 15)
        signature = base64.urlsafe_b64decode(encoded + "==")
        message = f"MEDICURIA-M24-GATE-V1\n{nonce}\n{gate}\n{epoch}".encode("ascii")
        self.signer.verify(signature, message)
        with self.assertRaises(InvalidSignature):
            self.signer.verify(signature, message.replace(nonce.encode(), secrets.token_hex(32).encode()))

    def setUp(self):
        self.nonce = secrets.token_hex(32)

    def test_network_echo_without_attendance(self):
        self.assertEqual(self.post("/network", self.nonce), (200, self.nonce))
        self.assertEqual(self.post("/network", self.nonce, web=True), (200, self.nonce))
        self.assertEqual(self.post("/network", self.nonce+"."+self.poster)[0], 400)

    def test_personal_phone_scans_registered_poster_without_client_certificate(self):
        for web in (True, False):
            with self.subTest(web=web):
                self.assert_proof(self.post("/attest", self.nonce+"."+self.poster, web=web), self.nonce, self.gate_id)

    def test_poster_must_be_registered_and_have_exact_format(self):
        unknown = "Medicuria:GATE:1:" + str(uuid.uuid4())
        self.assertEqual(self.post("/attest", self.nonce+"."+unknown)[0], 403)
        for scan in [self.poster[:-1], self.poster+"a", self.poster.replace("GATE", "BADGE"), "https://unused.invalid"]:
            with self.subTest(scan=scan):
                self.assertEqual(self.post("/attest", self.nonce+"."+scan)[0], 400)

    def test_attendant_proof_requires_enrolled_client_certificate(self):
        self.assertEqual(self.post("/attest", self.nonce)[0], 403)
        self.assertEqual(self.post("/attest", self.nonce, identity="unregistered")[0], 403)
        for web in (True, False):
            with self.subTest(web=web):
                self.assert_proof(self.post("/attest", self.nonce, identity="attendant", web=web), self.nonce, "T_NORTH")

    def test_facility_network_and_browser_origin_enforced_for_both_paths(self):
        for path, body, who in [("/network", self.nonce, "staff"), ("/attest", self.nonce+"."+self.poster, "staff"),
                                ("/attest", self.nonce, "attendant")]:
            with self.subTest(path=path, who=who):
                self.assertEqual(self.post(path, body, identity=who, source="127.0.0.2",
                                           headers={"X-Forwarded-For":"127.0.0.1"})[0], 403)
                self.assertEqual(self.post(path, body, identity=who,
                                           headers={"Origin":"https://other.synthetic.test"})[0], 403)

    def test_bad_challenge_and_query_are_denied(self):
        self.assertEqual(self.post("/attest", "x"*64+"."+self.poster)[0], 400)
        self.assertEqual(self.post("/attest", self.nonce+"x", identity="attendant")[0], 400)
        self.assertEqual(self.post("/attest?gate=NORTH", self.nonce, identity="attendant")[0], 404)


if __name__ == "__main__":
    unittest.main()
