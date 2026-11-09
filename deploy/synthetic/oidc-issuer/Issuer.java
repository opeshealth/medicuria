import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import java.io.FileInputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * SYNTHETIC OIDC issuer for deploy/synthetic only. It serves discovery and the public JWKS, and an authorization-code + PKCE sign-in for the SYNTHETIC
 * staff listed in the stack's personas file. It knows no real identities and asks for no credentials: a page labelled synthetic lists the personas of
 * this throw-away stack, and the code it issues is single-use and bound to the PKCE challenge. Keys are generated per stack; nothing is committed.
 */
public final class Issuer {
  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  private record Persona(String key, String label, String sub, String tenant, String facility, String cell, String aud, String profile, List<String> perms) {}
  private record Grant(Persona p, String challenge, String redirect) {}
  private static final Map<String, Grant> CODES = new ConcurrentHashMap<>();
  private static String issuer, kid, clientId, redirectUri;
  private static PrivateKey key;
  private static Map<String, Persona> personas;

  private static String read(String path) throws IOException { return Files.readString(Path.of(path), StandardCharsets.UTF_8).strip(); }
  private static String esc(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace("\"", "&quot;"); }
  private static String q(String s) { return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }

  private static void send(HttpExchange x, int code, String type, String body) throws IOException {
    byte[] b = body.getBytes(StandardCharsets.UTF_8);
    x.getResponseHeaders().set("Content-Type", type);
    x.getResponseHeaders().set("Cache-Control", "no-store");
    x.sendResponseHeaders(code, b.length);
    try (var out = x.getResponseBody()) { out.write(b); }
    x.close();
  }
  private static void json(HttpExchange x, int code, String body) throws IOException { send(x, code, "application/json", body); }

  private static Map<String, String> form(String raw) {
    Map<String, String> m = new LinkedHashMap<>();
    if (raw != null && !raw.isEmpty()) for (String part : raw.split("&")) {
      int i = part.indexOf('=');
      if (i > 0) m.put(URLDecoder.decode(part.substring(0, i), StandardCharsets.UTF_8), URLDecoder.decode(part.substring(i + 1), StandardCharsets.UTF_8));
    }
    return m;
  }

  private static String challenge(String verifier) throws Exception {
    return B64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
  }

  private static Map<String, Persona> loadPersonas(String file) throws IOException {
    Map<String, Persona> out = new LinkedHashMap<>();
    for (String line : Files.readAllLines(Path.of(file), StandardCharsets.UTF_8)) {
      if (line.isBlank() || line.startsWith("#")) continue;
      String[] f = line.split("\\|", -1);
      if (f.length != 9) throw new IOException("bad persona line");
      out.put(f[0], new Persona(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8].isEmpty() ? List.of() : List.of(f[8].split(","))));
    }
    return out;
  }

  private static String mint(Persona p) throws Exception {
    long now = Instant.now().getEpochSecond(), exp = now + 900;
    String jti = UUID.randomUUID().toString().replace("-", "");
    String header, payload;
    if (p.profile.equals("clinical")) {
      header = "{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":" + q(kid) + "}";
      payload = "{\"iss\":" + q(issuer) + ",\"aud\":" + q(p.aud) + ",\"sub\":" + q(p.sub) + ",\"tenant_id\":" + q(p.tenant) + ",\"facility_id\":" + q(p.facility)
          + ",\"jti\":" + q(jti) + ",\"iat\":" + now + ",\"nbf\":" + now + ",\"exp\":" + exp + ",\"auth_time\":" + now + ",\"mfa\":true,\"synthetic\":true}";
    } else {
      List<String> ps = new ArrayList<>();
      for (String v : p.perms) ps.add(q(v));
      header = "{\"alg\":\"RS256\",\"typ\":\"JWT\",\"kid\":" + q(kid) + "}";
      payload = "{\"iss\":" + q(issuer) + ",\"aud\":[" + q(p.aud) + "],\"sub\":" + q(p.sub) + ",\"synqoria_cell\":" + q(p.cell) + ",\"synqoria_facility\":" + q(p.facility)
          + ",\"synqoria_permissions\":[" + String.join(",", ps) + "],\"synqoria_grant_expires\":" + (now + 600) + ",\"synqoria_grant_revision\":1,\"jti\":" + q(jti)
          + ",\"iat\":" + now + ",\"nbf\":" + now + ",\"exp\":" + exp + ",\"auth_time\":" + now + ",\"synthetic\":true}";
    }
    String input = B64.encodeToString(header.getBytes(StandardCharsets.UTF_8)) + "." + B64.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
    Signature s = Signature.getInstance("SHA256withRSA");
    s.initSign(key);
    s.update(input.getBytes(StandardCharsets.US_ASCII));
    return input + "." + B64.encodeToString(s.sign());
  }

  private static void authorize(HttpExchange x) throws IOException {
    String m = x.getRequestMethod();
    if (m.equals("GET")) {
      var q = form(x.getRequestURI().getRawQuery());
      if (!clientId.equals(q.get("client_id")) || !redirectUri.equals(q.get("redirect_uri")) || !"code".equals(q.get("response_type"))
          || !"S256".equals(q.get("code_challenge_method")) || q.get("code_challenge") == null) { send(x, 400, "text/plain", "invalid synthetic authorization request"); return; }
      StringBuilder h = new StringBuilder("<!doctype html><html lang=en><meta charset=utf-8><title>Synthetic sign-in</title><h1>SYNTHETIC TEST SIGN-IN</h1><p>Throw-away stack. No real identities. Choose a synthetic staff member:</p>");
      for (Persona p : personas.values()) {
        h.append("<form method=post action=\"").append(issuer).append("/authorize\"><input type=hidden name=persona value=\"").append(esc(p.key)).append("\">");
        for (var e : q.entrySet()) h.append("<input type=hidden name=\"").append(esc(e.getKey())).append("\" value=\"").append(esc(e.getValue())).append("\">");
        h.append("<button type=submit data-persona=\"").append(esc(p.key)).append("\">").append(esc(p.label)).append("</button></form>");
      }
      send(x, 200, "text/html; charset=utf-8", h.toString());
      return;
    }
    if (!m.equals("POST")) { send(x, 405, "text/plain", "method"); return; }
    var f = form(new String(x.getRequestBody().readNBytes(16384), StandardCharsets.UTF_8));
    Persona p = personas.get(f.get("persona"));
    if (p == null || !redirectUri.equals(f.get("redirect_uri")) || !clientId.equals(f.get("client_id"))) { send(x, 400, "text/plain", "invalid"); return; }
    byte[] raw = new byte[32];
    new java.security.SecureRandom().nextBytes(raw);
    String code = B64.encodeToString(raw);
    CODES.put(code, new Grant(p, f.get("code_challenge"), f.get("redirect_uri")));
    x.getResponseHeaders().set("Location", f.get("redirect_uri") + "?code=" + URLEncoder.encode(code, StandardCharsets.UTF_8) + "&state=" + URLEncoder.encode(f.get("state"), StandardCharsets.UTF_8));
    x.sendResponseHeaders(303, -1);
    x.close();
  }

  private static void token(HttpExchange x) throws IOException {
    try {
      if (!x.getRequestMethod().equals("POST")) { json(x, 405, "{\"error\":\"method\"}"); return; }
      var f = form(new String(x.getRequestBody().readNBytes(16384), StandardCharsets.UTF_8));
      Grant g = f.get("code") == null ? null : CODES.remove(f.get("code"));
      if (g == null || !"authorization_code".equals(f.get("grant_type")) || !clientId.equals(f.get("client_id")) || !g.redirect.equals(f.get("redirect_uri"))
          || f.get("code_verifier") == null || !challenge(f.get("code_verifier")).equals(g.challenge)) { json(x, 400, "{\"error\":\"invalid_grant\"}"); return; }
      json(x, 200, "{\"access_token\":" + q(mint(g.p)) + ",\"token_type\":\"Bearer\",\"expires_in\":900}");
    } catch (Exception e) { json(x, 500, "{\"error\":\"server_error\"}"); }
  }

  public static void main(String[] args) throws Exception {
    String dir = "/run/synqoria/";
    issuer = read(dir + "issuer_url");
    kid = read(dir + "jwk_kid");
    clientId = read(dir + "client_id");
    redirectUri = read(dir + "redirect_uri");
    personas = loadPersonas(dir + "personas.txt");
    key = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Files.readAllBytes(Path.of(dir + "signing.pk8"))));
    char[] pass = read(dir + "tls.pass").toCharArray();
    KeyStore ks = KeyStore.getInstance("PKCS12");
    try (var in = new FileInputStream(dir + "tls.p12")) { ks.load(in, pass); }
    KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
    kmf.init(ks, pass);
    SSLContext tls = SSLContext.getInstance("TLS");
    tls.init(kmf.getKeyManagers(), null, null);

    String discovery = "{\"issuer\":" + q(issuer) + ",\"jwks_uri\":" + q(issuer + "/jwks") + ",\"subject_types_supported\":[\"public\"],"
        + "\"id_token_signing_alg_values_supported\":[\"RS256\"],\"response_types_supported\":[\"code\"],\"code_challenge_methods_supported\":[\"S256\"],"
        + "\"grant_types_supported\":[\"authorization_code\"],\"authorization_endpoint\":" + q(issuer + "/authorize") + ",\"token_endpoint\":" + q(issuer + "/token") + "}";
    String jwks = "{\"keys\":[{\"kty\":\"RSA\",\"use\":\"sig\",\"alg\":\"RS256\",\"kid\":" + q(kid) + ",\"e\":\"AQAB\",\"n\":" + q(read(dir + "jwk_n")) + "}]}";

    HttpsServer server = HttpsServer.create(new InetSocketAddress(443), 0);
    server.setHttpsConfigurator(new HttpsConfigurator(tls));
    server.createContext("/.well-known/openid-configuration", x -> json(x, 200, discovery));
    server.createContext("/jwks", x -> json(x, 200, jwks));
    server.createContext("/healthz", x -> json(x, 200, "{\"status\":\"ok\",\"synthetic\":true}"));
    server.createContext("/authorize", Issuer::authorize);
    server.createContext("/token", Issuer::token);
    server.start();
    System.err.println("SYNTHETIC OIDC issuer listening: " + issuer + " (synthetic personas only, no real identities)");
  }
}
