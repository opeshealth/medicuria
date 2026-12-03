"""One silent TLS client must not stop the synthetic issuer answering discovery for everyone else. Throwaway key, loopback only."""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "deploy/synthetic/oidc-issuer/Issuer.java"
PROBE = r"""
import com.sun.net.httpserver.*;import java.io.*;import java.net.*;import java.nio.file.*;import java.security.*;import javax.net.ssl.*;
public final class StalledClientProbe {
 public static void main(String[] a){try{probe(a);}catch(Exception e){e.printStackTrace();System.exit(1);}}
 private static void probe(String[] a)throws Exception {
  char[] pass="throwaway".toCharArray();KeyStore ks=KeyStore.getInstance("PKCS12");
  try(var in=new FileInputStream(a[0])){ks.load(in,pass);}
  var kmf=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());kmf.init(ks,pass);
  var tmf=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tmf.init(ks);
  SSLContext tls=SSLContext.getInstance("TLS");tls.init(kmf.getKeyManagers(),tmf.getTrustManagers(),null);
  var listen=Class.forName("Issuer").getDeclaredMethod("listen",int.class,SSLContext.class);listen.setAccessible(true);
  HttpsServer server=(HttpsServer)listen.invoke(null,0,tls);
  server.createContext("/.well-known/openid-configuration",x->{x.sendResponseHeaders(200,-1);x.close();});server.start();
  int port=server.getAddress().getPort();
  // A browser preconnect: the TLS handshake completes and no request follows.
  SSLSocket idle=(SSLSocket)tls.getSocketFactory().createSocket("localhost",port);idle.startHandshake();Thread.sleep(500);
  var c=(HttpsURLConnection)URI.create("https://localhost:"+port+"/.well-known/openid-configuration").toURL().openConnection();
  c.setSSLSocketFactory(tls.getSocketFactory());c.setConnectTimeout(5000);c.setReadTimeout(5000);
  System.out.print(c.getResponseCode());System.out.flush();System.exit(0);
 }
}
"""


class IssuerConcurrencyTest(unittest.TestCase):
    def test_discovery_answers_while_another_client_is_silent(self):
        home = os.environ.get("JAVA_HOME", "")
        exe = ".exe" if os.name == "nt" else ""
        javac = Path(home) / ("bin/javac" + exe) if home else shutil.which("javac")
        if not javac or not Path(javac).is_file():
            raise RuntimeError("JDK 25 is required; set JAVA_HOME")
        tool = lambda name: str(Path(javac).parent / (name + exe))
        with tempfile.TemporaryDirectory(prefix="medicuria-issuer-tls-") as work:
            store = str(Path(work) / "tls.p12")
            subprocess.run([tool("keytool"), "-genkeypair", "-alias", "t", "-keyalg", "RSA", "-keysize", "2048", "-dname", "CN=localhost",
                            "-ext", "san=dns:localhost", "-ext", "bc:c", "-keystore", store, "-storetype", "PKCS12", "-storepass", "throwaway"],
                           check=True, capture_output=True)
            pem = str(Path(work) / "t.pem")
            subprocess.run([tool("keytool"), "-exportcert", "-rfc", "-alias", "t", "-file", pem, "-keystore", store, "-storepass", "throwaway"], check=True, capture_output=True)
            subprocess.run([tool("keytool"), "-importcert", "-noprompt", "-alias", "ca", "-file", pem, "-keystore", store, "-storepass", "throwaway"], check=True, capture_output=True)
            (Path(work) / "StalledClientProbe.java").write_text(PROBE, encoding="utf-8")
            subprocess.run([str(javac), "-encoding", "UTF-8", "-d", work, str(SOURCE), str(Path(work) / "StalledClientProbe.java")], check=True, capture_output=True)
            run = subprocess.run([tool("java"), "-cp", work, "StalledClientProbe", store], capture_output=True, text=True, timeout=60)
            self.assertEqual((run.returncode, run.stdout), (0, "200"), run.stderr[:600])


if __name__ == "__main__":
    unittest.main()
