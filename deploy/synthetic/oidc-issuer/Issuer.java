import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import java.io.FileInputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * SYNTHETIC OIDC issuer for deploy/synthetic only: serves discovery and the public JWKS so services can complete OIDC start-up.
 * It holds no signing key and issues no tokens; synthetic tokens are minted offline with SyntheticTestKit.
 */
public final class Issuer {
  private static String read(String path) throws IOException {
    return Files.readString(Path.of(path), StandardCharsets.UTF_8).strip();
  }

  private static void send(HttpExchange x, String body) throws IOException {
    byte[] b = body.getBytes(StandardCharsets.UTF_8);
    x.getResponseHeaders().set("Content-Type", "application/json");
    x.sendResponseHeaders(200, b.length);
    try (var out = x.getResponseBody()) {
      out.write(b);
    }
    x.close();
  }

  public static void main(String[] args) throws Exception {
    String dir = "/run/synqoria/";
    String issuer = read(dir + "issuer_url");
    char[] pass = read(dir + "tls.pass").toCharArray();
    KeyStore ks = KeyStore.getInstance("PKCS12");
    try (var in = new FileInputStream(dir + "tls.p12")) {
      ks.load(in, pass);
    }
    KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
    kmf.init(ks, pass);
    SSLContext tls = SSLContext.getInstance("TLS");
    tls.init(kmf.getKeyManagers(), null, null);

    String discovery = "{\"issuer\":\"" + issuer + "\",\"jwks_uri\":\"" + issuer + "/jwks\",\"subject_types_supported\":[\"public\"],"
        + "\"id_token_signing_alg_values_supported\":[\"RS256\"],\"response_types_supported\":[\"code\"],"
        + "\"authorization_endpoint\":\"" + issuer + "/not-implemented\",\"token_endpoint\":\"" + issuer + "/not-implemented\"}";
    String jwks = "{\"keys\":[{\"kty\":\"RSA\",\"use\":\"sig\",\"alg\":\"RS256\",\"kid\":\"" + read(dir + "jwk_kid")
        + "\",\"e\":\"AQAB\",\"n\":\"" + read(dir + "jwk_n") + "\"}]}";

    HttpsServer server = HttpsServer.create(new InetSocketAddress(443), 0);
    server.setHttpsConfigurator(new HttpsConfigurator(tls));
    server.createContext("/.well-known/openid-configuration", x -> send(x, discovery));
    server.createContext("/jwks", x -> send(x, jwks));
    server.createContext("/healthz", x -> send(x, "{\"status\":\"ok\",\"synthetic\":true}"));
    server.start();
    System.err.println("SYNTHETIC OIDC issuer listening: " + issuer + " (no real identities, no token issuance)");
  }
}
