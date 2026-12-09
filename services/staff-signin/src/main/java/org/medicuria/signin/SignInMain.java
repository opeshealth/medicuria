package org.medicuria.signin;

import java.sql.DriverManager;
import java.time.Clock;
import java.util.UUID;

/**
 * Runs the staff sign-in pages. Everything hospital- or deployment-specific comes from the environment, provisioned as
 * service secrets (never in code):
 * MEDICURIA_SIGNIN_JDBC_URL, _DB_USER, _DB_PASSWORD, _CELL (the hospital's cell id), _RETURN_URL (the issuer's https return
 * address), _REDEEM_SECRET (shared with the issuer, 32+ characters), _TRUST_FORWARDED (1 behind the hospital's reverse
 * proxy), _ATTEMPTS_PER_MINUTE (default 20), _PORT (default 8095).
 */
public final class SignInMain {
  private SignInMain() {}

  public static void main(String[] args) throws Exception {
    String url = need("MEDICURIA_SIGNIN_JDBC_URL"), user = need("MEDICURIA_SIGNIN_DB_USER"), pw = need("MEDICURIA_SIGNIN_DB_PASSWORD");
    var store = new CredentialStore(() -> DriverManager.getConnection(url, user, pw), new SecretHasher());
    var config = new SignInServer.Config(UUID.fromString(need("MEDICURIA_SIGNIN_CELL")), need("MEDICURIA_SIGNIN_RETURN_URL"),
        need("MEDICURIA_SIGNIN_REDEEM_SECRET"), "1".equals(System.getenv("MEDICURIA_SIGNIN_TRUST_FORWARDED")),
        Integer.parseInt(System.getenv().getOrDefault("MEDICURIA_SIGNIN_ATTEMPTS_PER_MINUTE", "20")));
    int port = new SignInServer(store, config, Clock.systemUTC()).start("0.0.0.0", Integer.parseInt(System.getenv().getOrDefault("MEDICURIA_SIGNIN_PORT", "8095")));
    System.out.println("staff-signin listening on " + port);
  }

  private static String need(String name) {
    String v = System.getenv(name);
    if (v == null || v.isBlank()) throw new IllegalStateException("missing setting " + name);
    return v;
  }
}
