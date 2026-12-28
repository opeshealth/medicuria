package org.medicuria.signin;

import java.time.Clock;
import java.util.UUID;

/**
 * Runs the staff sign-in pages on Spring Boot (SignInApplication). Everything hospital- or deployment-specific comes from the environment, provisioned as
 * service secrets (never in code):
 * MEDICURIA_SIGNIN_JDBC_URL, _DB_USER, _DB_PASSWORD, _CELL (the hospital's cell id), _RETURN_URL (the issuer's https return
 * address), _REDEEM_SECRET (shared with the issuer, 32+ characters), _TRUST_FORWARDED (1 behind the hospital's reverse
 * proxy), _ATTEMPTS_PER_MINUTE (default 20), _PORT (default 8095), _BASE_PATH (where the browser reaches the pages, for example
 * /staff-signin behind the edge; default the root).
 * Optional: _PHARMACY_WITNESS_JOBS (job accounts that may witness a controlled medicine at the pharmacy; WitnessJobs) and _PERSONAS_FILE.
 * Notices about staff accounts to the notification service (StaffNoticeSender): MEDICURIA_SIGNIN_NOTICES_BASE_URL (unset: off), _TOKEN_ENDPOINT,
 * _CLIENT_ID, _CLIENT_SECRET_FILE, _AUDIENCE, _CA_FILE.
 * Staff administration (StaffTokenGate): MEDICURIA_SIGNIN_STAFF_ISSUER, _STAFF_AUDIENCE (the operations audience) and _STAFF_CA_FILE; unset: refused.
 * Demo stack only: {@code seed-demo <personas.txt> <handout>} gives each synthetic persona an account (see DemoAccounts).
 */
public final class SignInMain {
  private SignInMain() {}

  public static void main(String[] args) throws Exception {
    String url = need("MEDICURIA_SIGNIN_JDBC_URL"), user = need("MEDICURIA_SIGNIN_DB_USER"), pw = need("MEDICURIA_SIGNIN_DB_PASSWORD");
    UUID cell = UUID.fromString(need("MEDICURIA_SIGNIN_CELL"));
    var store = new CredentialStore(CredentialStore.scoped(() -> JdbcSource.open(url, user, pw, 0), cell), new SecretHasher());
    // A SUSPENDED or CLOSED workforce account cannot sign in or unlock (identity database; unreadable = sign-in as before).
    var accountStatus = AccountStatusReader.fromEnvironment();
    if (accountStatus != null) store.withAccountStatus(accountStatus);
    if (args.length == 3 && args[0].equals("seed-demo")) {
      // Demo stack only: seed-demo <issuer personas.txt> <handout file>. Appends one line per new account: staff ID|persona|label|one-time password.
      var made = DemoAccounts.seed(store, cell, java.nio.file.Files.readAllLines(java.nio.file.Path.of(args[1])), "NEW",
          java.util.List.of(System.getenv().getOrDefault("MEDICURIA_SIGNIN_DEMO_PASSWORD_ONLY", "itadmin").split(",")));
      var out = new StringBuilder();
      for (var m : made) out.append(m.staffId()).append('|').append(m.personaKey()).append('|').append(m.label()).append('|').append(m.oneTimePassword()).append(System.lineSeparator());
      java.nio.file.Files.writeString(java.nio.file.Path.of(args[2]), out, java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND);
      System.out.println("demo sign-in accounts created: " + made.size());
      return;
    }
    var config = new SignInServer.Config(cell, need("MEDICURIA_SIGNIN_RETURN_URL"),
        need("MEDICURIA_SIGNIN_REDEEM_SECRET"), "1".equals(System.getenv("MEDICURIA_SIGNIN_TRUST_FORWARDED")),
        Integer.parseInt(System.getenv().getOrDefault("MEDICURIA_SIGNIN_ATTEMPTS_PER_MINUTE", "20")),
        System.getenv().getOrDefault("MEDICURIA_SIGNIN_BASE_PATH", ""),
        // The web server's back-channel secret for the screen lock; unset leaves the lock-screen addresses off.
        System.getenv().getOrDefault("MEDICURIA_SIGNIN_UNLOCK_SECRET", ""));
    var server = new SignInServer(store, config, Clock.systemUTC());
    server.withWitnessJobs(WitnessJobs.fromEnvironment(new StaffAdminController(server), server::cell).chosenBy(() -> new AdminSettingsStore(store.connections()).witnessJobs(server.cell())));
    var staffTokens = StaffTokenVerifier.fromEnvironment(System.getenv());
    if (staffTokens == null) System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "staff administration is off: MEDICURIA_SIGNIN_STAFF_ISSUER and _STAFF_AUDIENCE are not set");
    server.withStaffTokens(staffTokens);
    server.withModulesReadSecret(System.getenv("MEDICURIA_SIGNIN_MODULES_READ_SECRET"));
    int port = server.start("0.0.0.0", Integer.parseInt(System.getenv().getOrDefault("MEDICURIA_SIGNIN_PORT", "8095")));
    System.out.println("staff-signin listening on " + port);
    wakeDatabase("sign-in", () -> JdbcSource.open(url, user, pw, 0).close());
    if (accountStatus != null) wakeDatabase("identity", accountStatus::wake);
    StaffNoticeSender.startFromEnvironment(server::cell, new StaffAdminController(server), store);
    AdministrationSettingsSync.start(server::cell, new StaffAdminController(server), store);
  }

  interface Waking { void open() throws java.sql.SQLException; }
  /**
   * Opens one connection in the background as soon as the pages are up, so that the first person to sign in after an update does not wait for it. No
   * statement is sent. A database that does not answer is one line in the log: sign-in runs on and the pool keeps trying by itself (JdbcSource).
   */
  static Thread wakeDatabase(String which, Waking database) {
    return Thread.ofVirtual().name("database-wake-up-" + which).start(() -> {
      try { database.open(); }
      catch (java.sql.SQLException | RuntimeException e) {
        System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "database wake-up (" + which + "): no connection yet (" + e.getClass().getSimpleName() + "), the pool keeps trying");
      }
    });
  }

  private static String need(String name) {
    String v = System.getenv(name);
    if (v == null || v.isBlank()) throw new IllegalStateException("missing setting " + name);
    return v;
  }
}
