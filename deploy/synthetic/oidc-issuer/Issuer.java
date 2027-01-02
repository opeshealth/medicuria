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
import java.security.interfaces.RSAPublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.math.BigInteger;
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
import java.util.concurrent.Executors;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * SYNTHETIC OIDC issuer for deploy/synthetic only. It serves discovery and the public JWKS, and an authorization-code + PKCE sign-in for the SYNTHETIC
 * staff listed in the stack's personas file. It knows no real identities and asks for no credentials: a page labelled synthetic lists the personas of
 * this throw-away stack, and the code it issues is single-use and bound to the PKCE challenge. Keys are generated per stack; nothing is committed.
 *
 * Hospital mode (MEDICURIA_PROFILE=hospital, docs/spec/09-operations.md) is for real patients: staff sign in on the staff pages only, no account opens
 * without its password, the signing key is another one than in test mode (init/hospital-mode.sh), and the tokens no longer say that the data is invented.
 */
public final class Issuer {
  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  /**
   * revision and until: the workforce grant behind the rights. A persona of the file has the fixed revision 1 and no end.
   * jobs: the codes of the approved jobs running now (JOB_PHARMACIST), from the same answer as the rights; empty when the person has none.
   */
  private record Persona(String key, String label, String sub, String tenant, String facility, String cell, Map<String, List<String>> entitlements, long revision, long until, List<String> jobs) {
    Persona(String key, String label, String sub, String tenant, String facility, String cell, Map<String, List<String>> entitlements, long revision, long until) {
      this(key, label, sub, tenant, facility, cell, entitlements, revision, until, List.of());
    }
    Persona(String key, String label, String sub, String tenant, String facility, String cell, Map<String, List<String>> entitlements) {
      this(key, label, sub, tenant, facility, cell, entitlements, 1, Long.MAX_VALUE);
    }
  }
  private record ServiceClient(String id, String secret, String aud, String cell, String facility, List<String> perms, String sub, String tenant) {}
  /**
   * A service that exchanges the token of the person it is serving for a token of one other service (RFC 8693), the production design of M13 asking M08. It names the
   * only audience its subject token may carry and the only audience it may ask for. The claims of the new token still come from the persona file.
   */
  private record ExchangeClient(String id, String secret, String subjectAudience, List<String> targetAudiences) {}
  /** role: the demo sign-in card the visitor chose (presentation only: it picks the menu, never a permission), or null. */
  private record Grant(Persona p, String challenge, String redirect, String client, String role, String how, long expiresAt) {}
  /** The web server fetches the session with the code at once. */
  private static final long CODE_MILLIS = 60_000;
  /** Most sign-ins under way at one time, far above a whole hospital signing in together; then the oldest gives way, so nobody new is refused. */
  private static final int MOST_WAITING = 5_000;
  private static <T> void makeRoom(Map<String, T> waiting, java.util.function.ToLongFunction<T> ends) {
    long now = System.currentTimeMillis();
    waiting.values().removeIf(v -> ends.applyAsLong(v) < now);
    while (waiting.size() >= MOST_WAITING) {
      var oldest = waiting.entrySet().stream().min(java.util.Comparator.comparingLong(e -> ends.applyAsLong(e.getValue())));
      if (oldest.isEmpty()) return;
      waiting.remove(oldest.get().getKey());
    }
  }
  /** What a sign-in request may carry at most in one value that is kept until the person has signed in. */
  private static boolean tooLong(String v) { return v != null && v.length() > 1024; }
  /**
   * How a sign-in was made, written into the session token as medicuria_sign_in: "password" after the staff sign-in pages, "reviewer" for a job account
   * the web server opened for a reviewer. A job account opened by anybody (the default) carries no such claim, so it never counts as either.
   */
  private static final String BY_PASSWORD = "password", BY_REVIEWER = "reviewer";
  /**
   * Who may open a job account without a password (MEDICURIA_DEMO_LOGIN_FOR, the same variable as the web server's): everyone when it is absent or says
   * so; any other value means reviewers only. Then this address opens one only with the web server's signed request, and account buttons are off.
   */
  private static boolean reviewersOnly = reviewersOnly(System.getenv("MEDICURIA_DEMO_LOGIN_FOR"));
  private static boolean reviewersOnly(String who) { return who != null && !who.equals("everyone"); }
  /**
   * The web server's signed request (apps/web/lib/app-shell/reviewer-proof.mjs, demoTicket): "end in epoch seconds.signature", made with the web
   * client's secret over every value that decides who signs in and where the code goes. Bound to one attempt by its state and PKCE challenge.
   */
  private static boolean demoTicketOk(Map<String, String> q, String secret, long now) {
    String ticket = q.get("demo_ticket");
    if (ticket == null || secret == null || secret.length() < 32 || !ticket.matches("[0-9]{1,12}\\.[A-Za-z0-9_-]{43}")) return false;
    String end = ticket.substring(0, ticket.indexOf('.'));
    if (Long.parseLong(end) <= now) return false;
    try {
      var mac = javax.crypto.Mac.getInstance("HmacSHA256");
      mac.init(new javax.crypto.spec.SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      String text = String.join("\n", "medicuria-demo-ticket-v1", end, q.getOrDefault("login_hint", ""), q.getOrDefault("demo_role", ""), q.getOrDefault("client_id", ""),
          q.getOrDefault("redirect_uri", ""), q.getOrDefault("state", ""), q.getOrDefault("code_challenge", ""));
      return same(B64.encodeToString(mac.doFinal(text.getBytes(StandardCharsets.UTF_8))), ticket.substring(ticket.indexOf('.') + 1));
    } catch (java.security.GeneralSecurityException e) { return false; }
  }
  /** A public native client: no secret, one exact redirect, and only the listed service audiences. */
  private record MobileClient(String id, String redirect, List<String> audiences) {}
  private static final Map<String, Grant> CODES = new ConcurrentHashMap<>();
  /**
   * Staff sign-in (spec docs/specs/SPEC-staff-id-and-pin.md, slice 5). When staff_signin_url is set, /authorize sends the person to the
   * staff sign-in pages (staff ID with password or PIN) instead of the persona page; the pages send them back to /staff-signin-return
   * with a one-time code, redeemed here over the back channel. The persona whose subject equals the account's user_ref signs in; its
   * grants still come only from the persona file. A person who is not in the file (a staff member added on screen) gets the rights the
   * sign-in service computes from their approved, running jobs, asked for again at every token (staffMember). Persona buttons and login_hint stay available only when demo_personas is "1".
   */
  private static String staffSigninUrl, staffSigninInternalUrl, staffSigninSecret;
  private static boolean demoPersonas = true;
  /** Real patients. Set once at the start (hospitalOn), never by a request. */
  private static boolean hospital = false;
  /** The same list as TEST_SWITCHES in apps/web/lib/deployment-mode.mjs: any of them beside hospital mode refuses the start. */
  private static final String[] TEST_SWITCHES = {"MEDICURIA_TEST_DEPLOYMENT", "MEDICURIA_SYNTHETIC_DATA_ACK", "MEDICURIA_DEMO_LOGIN", "MEDICURIA_SYNTHETIC_IN_PROCESS",
      "MEDICURIA_SYNTHETIC_DEMO_TITLES", "MEDICURIA_SYNTHETIC_DEMO_PERSONAS", "MEDICURIA_SYNTHETIC_JOB_CLINICIANS", "MEDICURIA_DEMO_IMPORT_V4"};
  /** The key ids init/hospital-mode.sh gives. A key made for test mode is never used for real patients, and the other way round. */
  private static final String HOSPITAL_KID = "hospital-issuer-[0-9a-f]{12}";
  private static void hospitalOn() { hospital = true; demoPersonas = false; reviewersOnly = true; }
  /** Why this service may not start with these settings and this key, naming settings and never values; null when it may. */
  private static String hospitalRefusal(Map<String, String> env, String kid, boolean staffPages) {
    if (!"hospital".equals(env.get("MEDICURIA_PROFILE"))) return kid.matches(HOSPITAL_KID) ? "the signing key was made for hospital mode, and MEDICURIA_PROFILE is not hospital" : null;
    for (String k : TEST_SWITCHES) if (!List.of("", "0", "false").contains(env.getOrDefault(k, "").strip())) return k + " belongs to a test installation";
    String ref = env.getOrDefault("MEDICURIA_HOSPITAL_AUTHORIZATION_REF", "");
    if (!ref.matches("[A-Za-z0-9][A-Za-z0-9:/_.-]{7,127}") || ref.matches("(?i).*(SYNTHETIC|NOT-AUTHORI[SZ]ED).*")) return "MEDICURIA_HOSPITAL_AUTHORIZATION_REF is missing or not a reference";
    try {
      if (java.time.LocalDate.parse(env.getOrDefault("MEDICURIA_HOSPITAL_AUTHORIZATION_DATE", "")).isAfter(java.time.LocalDate.now(java.time.ZoneOffset.UTC).plusDays(1))) return "MEDICURIA_HOSPITAL_AUTHORIZATION_DATE is still to come";
    } catch (java.time.DateTimeException e) { return "MEDICURIA_HOSPITAL_AUTHORIZATION_DATE is missing or not a date (YYYY-MM-DD)"; }
    if (env.getOrDefault("MEDICURIA_HOSPITAL_AUTHORIZATION_JOB", "").strip().length() < 2) return "MEDICURIA_HOSPITAL_AUTHORIZATION_JOB is missing";
    if (!kid.matches(HOSPITAL_KID)) return "the signing key is the one of test mode; run init/hospital-mode.sh";
    return staffPages ? null : "the staff sign-in pages are not set up, and there is no other way to sign in";
  }
  /** Tokens of a test installation say that the data is invented. Those of a hospital do not carry the claim: clinical-core refuses it in hospital mode. */
  private static String mark() { return hospital ? "" : ",\"synthetic\":true"; }
  /** The logins with which a test installation puts invented data in are closed in hospital mode. */
  private static boolean usableClient(String id) { return !hospital || !id.contains("-seed-"); }
  private record Pending(String challenge, String redirect, String client, String state, long expiresAt) {}
  private static final Map<String, Pending> PENDING = new ConcurrentHashMap<>();
  /** Outcome of a staff sign-in return: a grant for a persona, or a refusal reason (expired, code, no_access). */
  private record Finish(Persona persona, Pending pending, String refusal) {
    @Override public String toString() { return persona != null ? "GRANT " + persona.key + " " + pending.redirect + " " + pending.state : "REFUSED " + refusal; }
  }
  private static String issuer, kid, clientId, clientSecret, clinicalAudience, redirectUri;
  private static Map<String, ServiceClient> serviceClients;
  private static RSAPublicKey publicKey;
  private static PrivateKey key;
  private static Map<String, Persona> personas;
  private static Map<String, MobileClient> mobileClients = Map.of();
  private static Map<String, ExchangeClient> exchangeClients = Map.of();
  private static boolean knownRedirect(String client, String redirect) {
    if (clientId.equals(client)) return redirectUri.equals(redirect);
    MobileClient m = client == null ? null : mobileClients.get(client);
    return m != null && m.redirect.equals(redirect);
  }

  private static String read(String path) throws IOException { return Files.readString(Path.of(path), StandardCharsets.UTF_8).strip(); }
  private static String esc(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace("\"", "&quot;"); }
  private static String q(String s) { return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }

  private static void send(HttpExchange x, int code, String type, String body) throws IOException {
    byte[] b = body.getBytes(StandardCharsets.UTF_8);
    x.getResponseHeaders().set("Content-Type", type);
    x.getResponseHeaders().set("Cache-Control", "no-store");
    // The pages here are plain text and links with their own style: no script, no picture from elsewhere, never inside another page.
    x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
    x.getResponseHeaders().set("Referrer-Policy", "no-referrer");
    x.getResponseHeaders().set("X-Frame-Options", "DENY");
    x.getResponseHeaders().set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'");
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
      if (f.length != 7) throw new IOException("bad persona line");
      out.put(f[0], new Persona(f[0], f[1], f[2], f[3], f[4], f[5], entitlements(f[6])));
    }
    return out;
  }
  /**
   * persona_jobs.txt beside the personas file (init/job-accounts.sh): key|JOB_CODE, for the accounts that stand for one job. Without the file, or for a
   * line that is not in this form, the account names no job; nobody is kept from signing in for it.
   */
  private static Map<String, Persona> withJobs(Map<String, Persona> people, Path file) throws IOException {
    if (!Files.exists(file)) return people;
    Map<String, Persona> out = new LinkedHashMap<>(people);
    for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
      String[] f = line.split("\\|", -1);
      Persona p = f.length == 2 && JOB.matcher(f[1]).matches() ? out.get(f[0]) : null;
      if (p != null) out.put(f[0], new Persona(p.key, p.label, p.sub, p.tenant, p.facility, p.cell, p.entitlements, p.revision, p.until, List.of(f[1])));
    }
    return out;
  }
  private static Map<String, List<String>> entitlements(String text) throws IOException {
    Map<String, List<String>> ent = new LinkedHashMap<>();
    for (String pair : text.split(";")) {
      int eq = pair.indexOf('=');
      if (eq < 1) throw new IOException("bad entitlement");
      ent.put(pair.substring(0, eq), pair.length() == eq + 1 ? List.of() : List.of(pair.substring(eq + 1).split(",")));
    }
    return Map.copyOf(ent);
  }

  /** Asks the sign-in service for one person's rights; returns its answer line, or null. Replaced in tests. */
  private static java.util.function.UnaryOperator<String> staffRights = Issuer::entitlementsOverBackChannel;
  private static final java.util.regex.Pattern ID = java.util.regex.Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  private static final java.util.regex.Pattern PERMISSION = java.util.regex.Pattern.compile("[a-z][a-z0-9_.:-]{1,95}");
  /** A job code and the most a token names: the form the pharmacy and the clinical service accept. */
  private static final java.util.regex.Pattern JOB = java.util.regex.Pattern.compile("[A-Z][A-Z0-9_]{2,47}");
  private static final int MOST_JOBS = 20;

  /** The person with this subject: from the personas file, unchanged; otherwise a staff member with an approved job running now; otherwise null (no access). */
  private static Persona person(String sub) {
    if (sub == null) return null;
    for (Persona p : personas.values()) if (p.sub.equals(sub)) return p;
    return staffMember(sub);
  }
  /**
   * menu|name|subject|tenant|facility|cell|audience=permission,...;...|grant revision|end in epoch seconds[|JOB_CODE,...], from the approved jobs in the
   * identity database. The last field comes only from a sign-in service that knows the question jobs=1; an older one leaves it out. Nothing is kept: every sign-in and every token asks again, so a suspension or an ended job stops the next token. An answer that is
   * missing, for somebody else, malformed or already over means no access; no right is ever filled in here.
   */
  private static Persona staffMember(String sub) {
    if (!ID.matcher(sub).matches()) return null;
    try {
      String line = staffRights.apply(sub);
      if (line == null) return null;
      String[] f = line.strip().split("\\|", -1);
      if (f.length != 9 && f.length != 10 || !f[2].equals(sub) || f[0].isBlank() || f[1].isBlank()) return null;
      for (int i = 3; i <= 5; i++) if (!ID.matcher(f[i]).matches()) return null;
      Map<String, List<String>> rights = entitlements(f[6]);
      for (List<String> held : rights.values()) for (String p : held) if (!PERMISSION.matcher(p).matches()) return null;
      long revision = Long.parseLong(f[7]), until = Long.parseLong(f[8]);
      if (revision < 1 || until <= Instant.now().getEpochSecond()) return null;
      List<String> jobs = f.length == 9 || f[9].isEmpty() ? List.of() : List.of(f[9].split(",", -1));
      if (jobs.size() > MOST_JOBS || new java.util.HashSet<>(jobs).size() != jobs.size()) return null;
      for (String job : jobs) if (!JOB.matcher(job).matches()) return null;
      return new Persona(f[0], f[1], sub, f[3], f[4], f[5], rights, revision, until, jobs);
    } catch (Exception e) {
      System.err.println("staff rights unreadable: " + e.getClass().getSimpleName());
      return null;
    }
  }
  /** Back channel to the sign-in service with the redeem secret; null unless it answers 200. */
  private static String entitlementsOverBackChannel(String sub) {
    if (staffSigninInternalUrl == null || staffSigninSecret == null) return null;
    try {
      var req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(staffSigninInternalUrl + "/internal/entitlements"))
          .timeout(java.time.Duration.ofSeconds(5)).header("Authorization", "Bearer " + staffSigninSecret).header("Content-Type", "application/x-www-form-urlencoded")
          .POST(java.net.http.HttpRequest.BodyPublishers.ofString("user_ref=" + sub + "&jobs=1")).build();
      var res = BACK_CHANNEL.send(req, java.net.http.HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      return res.statusCode() == 200 ? res.body() : null;
    } catch (Exception e) {
      System.err.println("staff rights call failed: " + e.getClass().getSimpleName());
      return null;
    }
  }
  private static final java.net.http.HttpClient BACK_CHANNEL = java.net.http.HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(3)).build();

  // ---- modules the hospital switched off -------------------------------------------------------------------------------------
  /**
   * What the sign-in service answers at /internal/modules-off. off: beginnings of permissions to take away, by service. kept: longer beginnings
   * inside them that belong to a module that is on (medication:administer is another module than the rest of medication:).
   */
  private record ModulesOff(long version, Map<String, List<String>> off, Map<String, List<String>> kept) {
    /** The rules of one audience as one text, "lab: !medication:administer"; null when nothing is taken away there. */
    String rules(String aud) {
      String service = aud.equals(clinicalAudience) ? "clinical" : aud.substring(aud.lastIndexOf('-') + 1);
      // The catalogue says "integrations", the audience ends in "integration".
      if (!off.containsKey(service)) service += "s";
      if (!off.containsKey(service)) return null;
      StringBuilder text = new StringBuilder(String.join(" ", off.get(service)));
      for (String k : kept.getOrDefault(service, List.of())) text.append(" !").append(k);
      return text.toString();
    }
    List<String> left(String aud, List<String> held) {
      String rules = rules(aud);
      if (rules == null) return held;
      List<String> left = new ArrayList<>();
      for (String p : held) {
        String owner = null;
        for (String r : rules.split(" ")) {
          String start = r.startsWith("!") ? r.substring(1) : r;
          if (p.startsWith(start) && (owner == null || start.length() > (owner.startsWith("!") ? owner.length() - 1 : owner.length()))) owner = r;
        }
        if (owner == null || owner.startsWith("!")) left.add(p);
      }
      return left;
    }
  }
  private static final ModulesOff NOTHING_OFF = new ModulesOff(-1, Map.of(), Map.of());
  private static final long MODULES_KEPT_MILLIS = 5_000;
  private static volatile ModulesOff modulesOff = NOTHING_OFF;
  /** When the last question was sent (System.nanoTime), and whether it was answered. */
  private record AskedModules(long at, boolean answered) {}
  private static volatile AskedModules modulesAsked;
  private static final java.util.concurrent.locks.ReentrantLock ASKING_MODULES = new java.util.concurrent.locks.ReentrantLock();
  /** Asks the sign-in service for the list; its JSON answer, or null. Replaced in tests. */
  private static java.util.function.Supplier<String> modulesQuestion = Issuer::modulesOverBackChannel;
  private static String modulesOverBackChannel() {
    if (staffSigninInternalUrl == null || staffSigninSecret == null) return null;
    try {
      var req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(staffSigninInternalUrl + "/internal/modules-off"))
          .timeout(java.time.Duration.ofSeconds(2)).header("Authorization", "Bearer " + staffSigninSecret).GET().build();
      var res = BACK_CHANNEL.send(req, java.net.http.HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      return res.statusCode() == 200 ? res.body() : null;
    } catch (Exception e) { return null; }
  }
  /**
   * The list in force, at most five seconds old. atLeast: a version the web server has seen; a list older than that is asked for again at once.
   * Without an answer the last known list stays, and at the start nothing is off: a sign-in service that is away takes nobody's rights.
   */
  private static ModulesOff modules(long atLeast) {
    if (staffSigninInternalUrl == null) return NOTHING_OFF;
    long came = System.nanoTime();
    if (goodEnough(came, atLeast)) return modulesOff;
    ASKING_MODULES.lock();
    try {
      // A question sent after this request came in answers it too, so a crowd waits for one question and not each for its own.
      if (modulesAsked != null && modulesAsked.at - came > 0 || goodEnough(System.nanoTime(), atLeast)) return modulesOff;
      long sent = System.nanoTime();
      ModulesOff answer = readModules(modulesQuestion.get());
      if (answer == null) System.err.println("the list of switched-off modules could not be read; the last known one stays");
      else modulesOff = answer;
      modulesAsked = new AskedModules(sent, answer != null);
      return modulesOff;
    } finally { ASKING_MODULES.unlock(); }
  }
  /** After a question without an answer nobody asks again for five seconds, whatever version is wanted: signing in must not wait for it each time. */
  private static boolean goodEnough(long now, long atLeast) {
    AskedModules last = modulesAsked;
    return last != null && now - last.at < MODULES_KEPT_MILLIS * 1_000_000 && (!last.answered || modulesOff.version >= atLeast);
  }
  private static final String BEGINNING = "\"[a-z][a-z0-9_.:-]{1,95}\"", LISTS = "\\{(?:\"[a-z]{2,40}\":\\[(?:" + BEGINNING + "(?:," + BEGINNING + ")*)?\\],?)*\\}";
  private static final java.util.regex.Pattern MODULES = java.util.regex.Pattern.compile("\\{\"version\":([0-9]{1,15}),\"off\":\\[[A-Z0-9\",]*\\],\"prefixes\":(" + LISTS + "),\"kept\":(" + LISTS + ")\\}");
  /** Null for an answer of any other shape: half a list is never used. */
  private static ModulesOff readModules(String json) {
    var m = json == null ? null : MODULES.matcher(json.strip());
    return m == null || !m.matches() ? null : new ModulesOff(Long.parseLong(m.group(1)), lists(m.group(2)), lists(m.group(3)));
  }
  private static Map<String, List<String>> lists(String json) {
    Map<String, List<String>> out = new LinkedHashMap<>();
    var m = java.util.regex.Pattern.compile("\"([a-z]+)\":\\[([^\\]]*)\\]").matcher(json);
    while (m.find()) if (!m.group(2).isEmpty()) out.put(m.group(1), List.of(m.group(2).replace("\"", "").split(",")));
    return Map.copyOf(out);
  }
  /** A service token for a person: as mint, without the rights of switched-off modules. Background services use mint and keep theirs. */
  private static String mintForPerson(Persona p, String aud, long signedIn, ModulesOff now) throws Exception {
    if (aud.equals(clinicalAudience)) return clinical(p, aud, signedIn, now.rules(aud));
    Map<String, List<String>> held = new LinkedHashMap<>(p.entitlements);
    held.put(aud, now.left(aud, p.entitlements.get(aud)));
    return mint(new Persona(p.key, p.label, p.sub, p.tenant, p.facility, p.cell, held, p.revision, p.until, p.jobs), aud, signedIn);
  }
  /** For a caller that named a version: the version of the list the token was made with. When it is older, the caller must not keep the token long. */
  private static String madeWith(long asked, ModulesOff now) { return asked < 0 ? "" : ",\"modules_version\":" + Math.max(0, now.version); }
  /** Only from callers with a secret of their own (the web server, also for the staff phones, and services); a phone could otherwise force a question each time. */
  private static long modulesVersion(Map<String, String> f) {
    String v = f.get("modules_version");
    return v != null && v.matches("[0-9]{1,15}") ? Long.parseLong(v) : -1;
  }

  /** The web session token: audience is the web client, so no service accepts it. It only proves the sign-in to this issuer's exchange endpoint.
   * medicuria_persona (and medicuria_role, the chosen demo card) let the web pick the role menu; they grant nothing. Only this token carries them:
   * service tokens keep each service's exact claim contract. A renewed token keeps the sign-in's own sid and auth_time and never runs past end. */
  private static String session(Persona p, String client, String role, String sid, long signedIn, long end, String how) throws Exception { return session(p, client, role, sid, signedIn, end, how, null); }
  /** openedBy: the reviewer who opened this job account on a phone; the session is then good only while that person's own account is (sessionRefused). */
  private static String session(Persona p, String client, String role, String sid, long signedIn, long end, String how, String openedBy) throws Exception {
    long now = Instant.now().getEpochSecond();
    return sign("{\"alg\":\"RS256\",\"typ\":\"JWT\",\"kid\":" + q(kid) + "}", "{\"iss\":" + q(issuer) + ",\"aud\":" + q(client) + ",\"sub\":" + q(p.sub) + ",\"name\":" + q(p.label)
        + ",\"medicuria_persona\":" + q(p.key) + (role == null ? "" : ",\"medicuria_role\":" + q(role)) + (how == null ? "" : ",\"medicuria_sign_in\":" + q(how)) + (openedBy == null ? "" : ",\"opened_by\":" + q(openedBy)) + ",\"jti\":" + q(jti()) + ",\"sid\":" + q(sid)
        + (end == Long.MAX_VALUE ? "" : ",\"session_end\":" + end) + ",\"iat\":" + now + ",\"nbf\":" + now + ",\"exp\":" + Math.min(now + 900, Math.min(p.until, end)) + ",\"auth_time\":" + signedIn + "" + mark() + "}");
  }
  private static String session(Persona p, String client, String role, String sid, long signedIn, long end) throws Exception { return session(p, client, role, sid, signedIn, end, null); }
  /** The first token of a new sign-in. */
  private static String session(Persona p, String client, String role) throws Exception { return firstSession(p, client, role, null); }
  private static String firstSession(Persona p, String client, String role, String how) throws Exception {
    return session(p, client, role, jti(), Instant.now().getEpochSecond(), Long.MAX_VALUE, how);
  }
  /**
   * ,"medicuria_jobs":["JOB_PHARMACIST"] for the services that read it: the pharmacy, the clinical service, the audit service, the health programmes,
   * clinical content and offline work; otherwise nothing, and nothing for a person without a job. The request never says a job.
   */
  private static String jobsClaim(String aud, List<String> jobs) {
    if (jobs.isEmpty() || !aud.equals(clinicalAudience) && !aud.endsWith("-pharmacy") && !aud.endsWith("-audit") && !aud.endsWith("-programmes") && !aud.endsWith("-content") && !aud.endsWith("-offline")) return "";
    return ",\"medicuria_jobs\":[" + jobs.stream().map(Issuer::q).collect(java.util.stream.Collectors.joining(",")) + "]";
  }
  private static String jti() { return UUID.randomUUID().toString().replace("-", ""); }
  private static String platform(String aud, String sub, String cell, String facility, List<String> perms) throws Exception { return platform(aud, sub, cell, facility, perms, null, 1, Long.MAX_VALUE, Instant.now().getEpochSecond(), List.of()); }
  /** tenant, when given, is the issuer's mapping of this cell to clinical-core's tenant; M13 needs it to exchange the token for M08. */
  private static String platform(String aud, String sub, String cell, String facility, List<String> perms, String tenant, long revision, long until, long signedIn, List<String> jobs) throws Exception {
    long now = Instant.now().getEpochSecond();
    List<String> ps = new ArrayList<>();
    for (String v : perms) ps.add(q(v));
    return sign("{\"alg\":\"RS256\",\"typ\":\"JWT\",\"kid\":" + q(kid) + "}", "{\"iss\":" + q(issuer) + ",\"aud\":[" + q(aud) + "],\"sub\":" + q(sub) + ",\"medicuria_cell\":" + q(cell) + ",\"medicuria_facility\":" + q(facility) + (tenant == null ? "" : ",\"tenant_id\":" + q(tenant))
        + ",\"medicuria_permissions\":[" + String.join(",", ps) + "]" + jobsClaim(aud, jobs) + ",\"medicuria_grant_expires\":" + Math.min(now + 600, until) + ",\"medicuria_grant_revision\":" + revision + ",\"jti\":" + q(jti())
        + ",\"iat\":" + now + ",\"nbf\":" + now + ",\"exp\":" + Math.min(now + 900, until) + ",\"auth_time\":" + signedIn + "" + mark() + "}");
  }
  /** A token for exactly one service, in that service's own claim contract. The claims come from the issuer's persona file or the person's approved jobs, never from the request. */
  private static String mint(Persona p, String aud) throws Exception { return mint(p, aud, Instant.now().getEpochSecond()); }
  /** signedIn: when the person signed in, said to every service. mfa is false: a staff ID with a password or PIN is one factor, and the token says so. */
  private static String mint(Persona p, String aud, long signedIn) throws Exception {
    if (!aud.equals(clinicalAudience)) return platform(aud, p.sub, p.cell, p.facility, p.entitlements.get(aud), p.tenant, p.revision, p.until, signedIn, p.jobs);
    return clinical(p, aud, signedIn, null);
  }
  /**
   * clinical-core reads the person's permissions from its own roster, so the token cannot leave them out: it names what to take away. The claim is
   * there only while a clinical module is off, because clinical-core refuses a token with a claim it does not know.
   */
  private static String clinical(Persona p, String aud, long signedIn, String modulesOff) throws Exception {
    long now = Instant.now().getEpochSecond();
    return sign("{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":" + q(kid) + "}", "{\"iss\":" + q(issuer) + ",\"aud\":" + q(aud) + ",\"sub\":" + q(p.sub) + ",\"tenant_id\":" + q(p.tenant) + ",\"facility_id\":" + q(p.facility)
        + ",\"jti\":" + q(jti()) + ",\"iat\":" + now + ",\"nbf\":" + now + ",\"exp\":" + Math.min(now + 900, p.until) + ",\"auth_time\":" + signedIn + ",\"mfa\":false" + (modulesOff == null ? "" : ",\"medicuria_modules_off\":" + q(modulesOff)) + jobsClaim(aud, p.jobs) + "" + mark() + "}");
  }
  private static String sign(String header, String payload) throws Exception {
    String input = B64.encodeToString(header.getBytes(StandardCharsets.UTF_8)) + "." + B64.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
    Signature s = Signature.getInstance("SHA256withRSA");
    s.initSign(key);
    s.update(input.getBytes(StandardCharsets.US_ASCII));
    return input + "." + B64.encodeToString(s.sign());
  }


  /** Presentation only: exact existing persona keys; authentication and grants still come from the unchanged persona file. */
  private static String accountPicker(Map<String, String> query) {
    String[][] featured = {
      {"clinician", "Doctor", "Médecin", "Clinical workspace", "Espace clinique"},
      {"nurseplanner", "Nurse", "Personnel infirmier", "Nursing care and planning", "Soins infirmiers et planification"},
      {"pharmacist", "Pharmacist", "Pharmacien", "Pharmacy work", "Travail de pharmacie"},
      {"labtech", "Laboratory technician", "Technicien de laboratoire", "Specimens and laboratory work", "Échantillons et travail de laboratoire"},
      {"billing", "Accountant · billing officer", "Comptable · facturation", "Existing billing and payment-capture access", "Accès existant à la facturation et à l’encaissement"},
      {"itadmin", "Platform administrator", "Administration de la plateforme", "Read-only service health, backups and recovery", "Consultation de l’état des services, sauvegardes et reprise"}
    };
    StringBuilder html = new StringBuilder("""
      <!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Medicuria · Choose a job / Choisir un poste</title>
      <style>*{box-sizing:border-box}body{margin:0;background:#f7f5f0;color:#172b4d;font:20px/1.5 system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:48px 24px}h1{font-size:34px;line-height:1.2;margin:12px 0 16px;font-weight:650}h2{font-size:24px;margin:0 0 20px}p{margin:8px 0}.brand{font-weight:700;letter-spacing:.06em;color:#073656}.notice{padding:20px 24px;border:1px solid #a8b3bb;border-radius:8px;background:#fff;margin:28px 0}.accounts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}form{margin:0;min-width:0}.account{font:inherit;color:#172b4d;background:#fff;border:1px solid #9daab3;border-radius:8px;padding:24px;text-align:left;width:100%;min-height:160px;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;gap:8px;overflow-wrap:anywhere}.account strong{font-size:20px;color:#073656;font-weight:650}.account .fr{color:#475569}.account .scope{font-size:20px;margin-top:8px}.account:hover{border-color:#073656}.account:focus-visible,summary:focus-visible{outline:3px solid #1664d4;outline-offset:4px}details{margin-top:32px;border-top:1px solid #cbd2d5;padding-top:24px}summary{font-size:20px;cursor:pointer;min-height:48px;padding:8px 0}details .accounts{margin-top:20px}.other{min-height:96px}footer{margin-top:32px;color:#475569}footer p{font-size:20px}@media(max-width:600px){main{padding:28px 16px}h1{font-size:30px}.account{padding:20px;min-height:140px}.notice{padding:20px}}</style></head><body><main>
      <p class="brand">Medicuria</p><h1>Choose a job<br><span lang="fr">Choisir un poste</span></h1>
      <div class="notice" role="note"><strong>Shared job accounts · Comptes de poste partagés</strong><p>These accounts are not personal. Choosing one does not change its permissions.</p><p lang="fr">Ces comptes ne sont pas personnels. Votre choix ne change pas leurs autorisations.</p></div>
      <section aria-labelledby="featured-heading"><h2 id="featured-heading">Work accounts / <span lang="fr">Comptes de travail</span></h2><div class="accounts">
      """);
    List<String> displayed = new ArrayList<>();
    for (String[] card : featured) {
      Persona persona = personas.get(card[0]);
      if (persona == null) continue;
      displayed.add(persona.key);
      appendAccountForm(html, query, persona, "<strong>" + esc(card[1]) + "</strong><span class=\"fr\" lang=\"fr\">" + esc(card[2]) + "</span><span class=\"scope\">" + esc(card[3]) + "<br><span lang=\"fr\">" + esc(card[4]) + "</span></span>", false);
    }
    html.append("</div></section><details><summary>More existing accounts / <span lang=\"fr\">Autres comptes existants</span></summary><div class=\"accounts\">");
    for (Persona persona : personas.values()) if (!displayed.contains(persona.key)) appendAccountForm(html, query, persona, esc(persona.label), true);
    return html.append("</div></details><footer><p>All actions remain subject to the selected account’s existing access and hospital configuration.</p><p lang=\"fr\">Chaque action reste soumise aux accès existants du compte choisi et à la configuration de l’établissement.</p></footer></main></body></html>").toString();
  }

  private static void appendAccountForm(StringBuilder html, Map<String, String> query, Persona persona, String label, boolean other) {
    html.append("<form method=\"post\" action=\"").append(esc(issuer)).append("/authorize\"><input type=\"hidden\" name=\"persona\" value=\"").append(esc(persona.key)).append("\">");
    for (var entry : query.entrySet()) html.append("<input type=\"hidden\" name=\"").append(esc(entry.getKey())).append("\" value=\"").append(esc(entry.getValue())).append("\">");
    html.append("<button type=\"submit\" class=\"account").append(other ? " other" : "").append("\" data-persona=\"").append(esc(persona.key)).append("\">").append(label).append("</button></form>");
  }

  private static void authorize(HttpExchange x) throws IOException {
    String m = x.getRequestMethod();
    if (m.equals("GET")) {
      var q = form(x.getRequestURI().getRawQuery());
      if (!knownRedirect(q.get("client_id"), q.get("redirect_uri")) || !"code".equals(q.get("response_type"))
          || !"S256".equals(q.get("code_challenge_method")) || q.get("code_challenge") == null || tooLong(q.get("code_challenge")) || tooLong(q.get("state"))) { send(x, 400, "text/plain", "invalid authorization request"); return; }
      // login_hint names one persona of this stack, chosen on the web demo panel. It selects who signs in, never what they may do: claims still come from the persona file.
      String hint = q.get("login_hint");
      if (hint != null && !demoPersonas) { send(x, 400, "text/plain", "persona sign-in is switched off; sign in with your staff ID"); return; }
      if (hint != null && reviewersOnly && !demoTicketOk(q, clientSecret, Instant.now().getEpochSecond())) { send(x, 403, "text/plain", "persona sign-in is for reviewers only; sign in with your staff ID"); return; }
      if (hint != null) {
        Persona hinted = personas.get(hint);
        if (hinted == null || q.get("state") == null) { send(x, 400, "text/plain", "invalid login_hint"); return; }
        // demo_role: the card chosen on the web demo panel, a plain slug; anything else is ignored.
        String role = q.get("demo_role");
        issueCode(x, hinted, q.get("code_challenge"), q.get("redirect_uri"), q.get("state"), q.get("client_id"), role != null && role.matches("[a-z][a-z-]{0,47}") ? role : null, reviewersOnly ? BY_REVIEWER : null);
        return;
      }
      String handoff = startStaffSignin(q);
      if (handoff != null) {
        x.getResponseHeaders().set("Location", handoff);
        x.sendResponseHeaders(303, -1);
        x.close();
        return;
      }
      if (reviewersOnly) { send(x, 503, "text/plain", "staff sign-in is not set up and persona sign-in is for reviewers only"); return; }
      send(x, 200, "text/html; charset=utf-8", accountPicker(q));
      return;
    }
    if (!demoPersonas) { send(x, 400, "text/plain", "persona sign-in is switched off; sign in with your staff ID"); return; }
    if (reviewersOnly) { send(x, 403, "text/plain", "persona sign-in is for reviewers only; sign in with your staff ID"); return; }
    if (!m.equals("POST")) { send(x, 405, "text/plain", "method"); return; }
    var f = form(new String(x.getRequestBody().readNBytes(16384), StandardCharsets.UTF_8));
    Persona p = personas.get(f.get("persona"));
    if (p == null || !knownRedirect(f.get("client_id"), f.get("redirect_uri")) || tooLong(f.get("code_challenge")) || tooLong(f.get("state"))) { send(x, 400, "text/plain", "invalid"); return; }
    issueCode(x, p, f.get("code_challenge"), f.get("redirect_uri"), f.get("state"), f.get("client_id"), null, null);
  }

  /** Remembers the validated authorization request under an opaque key and returns where to send the person, or null when staff sign-in is off. */
  private static String startStaffSignin(Map<String, String> q) {
    if (staffSigninUrl == null) return null;
    long now = System.currentTimeMillis();
    makeRoom(PENDING, Pending::expiresAt);
    byte[] raw = new byte[32];
    new java.security.SecureRandom().nextBytes(raw);
    String key = B64.encodeToString(raw);
    PENDING.put(key, new Pending(q.get("code_challenge"), q.get("redirect_uri"), q.get("client_id"), q.get("state"), now + 600_000));
    String lang = q.getOrDefault("ui_locales", "").toLowerCase().startsWith("fr") ? "fr" : "en";
    return staffSigninUrl + "/start?state=" + key + "&lang=" + lang;
  }

  /** Turns a sign-in return into a persona grant. redeem(code, secret) returns the sign-in service's JSON answer, or null when the code is refused. */
  private static Finish finishStaffSignin(String code, String state, java.util.function.BiFunction<String, String, String> redeem) {
    Pending p = state == null ? null : PENDING.remove(state);
    if (p == null || p.expiresAt < System.currentTimeMillis()) return new Finish(null, null, "expired");
    String answer = code == null ? null : redeem.apply(code, staffSigninSecret);
    if (answer == null) return new Finish(null, null, "code");
    String userRef = claim(answer, "user_ref");
    Persona persona = person(userRef);
    return persona != null ? new Finish(persona, p, null) : new Finish(null, null, "no_access");
  }

  /** Back channel to the sign-in service; null unless it answers 200. */
  private static String redeemOverBackChannel(String code, String secret) {
    try {
      var req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(staffSigninInternalUrl + "/internal/redeem"))
          .timeout(java.time.Duration.ofSeconds(5)).header("Authorization", "Bearer " + secret).header("Content-Type", "application/x-www-form-urlencoded")
          .POST(java.net.http.HttpRequest.BodyPublishers.ofString("code=" + URLEncoder.encode(code, StandardCharsets.UTF_8))).build();
      var res = java.net.http.HttpClient.newHttpClient().send(req, java.net.http.HttpResponse.BodyHandlers.ofString());
      return res.statusCode() == 200 ? res.body() : null;
    } catch (Exception e) {
      System.err.println("staff sign-in redeem failed: " + e.getClass().getSimpleName());
      return null;
    }
  }

  private static void staffSigninReturn(HttpExchange x) throws IOException {
    if (!x.getRequestMethod().equals("GET") || staffSigninUrl == null) { send(x, 404, "text/plain", "not found"); return; }
    var q = form(x.getRequestURI().getRawQuery());
    Finish f = finishStaffSignin(q.get("code"), q.get("state"), Issuer::redeemOverBackChannel);
    if (f.persona() != null) { issueCode(x, f.persona(), f.pending().challenge(), f.pending().redirect(), f.pending().state(), f.pending().client(), null, BY_PASSWORD); return; }
    String body = switch (f.refusal()) {
      case "no_access" -> "Your staff account has no access to Medicuria yet. Ask the IT administrator. / Votre compte d’agent n’a pas encore accès à Medicuria. Demandez à l’administrateur informatique.";
      default -> "This sign-in has expired. Go back to Medicuria and sign in again. / Cette connexion a expiré. Revenez à Medicuria et connectez-vous à nouveau.";
    };
    send(x, f.refusal().equals("no_access") ? 403 : 400, "text/plain; charset=utf-8", body);
  }

  /** The single-use, PKCE-bound authorization code, returned to the registered redirect URI. */
  private static void issueCode(HttpExchange x, Persona p, String challenge, String redirect, String state, String client, String role, String how) throws IOException {
    byte[] raw = new byte[32];
    new java.security.SecureRandom().nextBytes(raw);
    String code = B64.encodeToString(raw);
    makeRoom(CODES, Grant::expiresAt);
    CODES.put(code, new Grant(p, challenge, redirect, client, role, how, System.currentTimeMillis() + CODE_MILLIS));
    x.getResponseHeaders().set("Location", redirect + "?code=" + URLEncoder.encode(code, StandardCharsets.UTF_8) + "&state=" + URLEncoder.encode(state, StandardCharsets.UTF_8));
    x.sendResponseHeaders(303, -1);
    x.close();
  }

  private static boolean same(String a, String b) { return a != null && b != null && MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8)); }
  private static String claim(String json, String name) {
    var m = java.util.regex.Pattern.compile("\"" + name + "\":\"([^\"]*)\"").matcher(json);
    return m.find() ? m.group(1) : null;
  }
  private static long number(String json, String name) {
    var m = java.util.regex.Pattern.compile("\"" + name + "\":([0-9]+)").matcher(json);
    return m.find() ? Long.parseLong(m.group(1)) : 0;
  }
  /** Verifies a session token this issuer minted and returns its persona, or null. */
  private static Persona sessionPersona(String token, String client) throws Exception {
    String body = sessionClaims(token, client);
    return body == null ? null : person(claim(body, "sub"));
  }
  /** The claims of a running session token this issuer minted for this client, or null. */
  private static String sessionClaims(String token, String client) throws Exception {
    String body = signedClaims(token, client);
    return body == null || number(body, "exp") <= Instant.now().getEpochSecond() ? null : body;
  }
  /** The same whether it has ended or not: only for ending a sign-in, never for opening or giving anything. */
  private static String signedClaims(String token, String client) throws Exception {
    String[] part = token == null ? new String[0] : token.split("\\.");
    if (part.length != 3) return null;
    Signature v = Signature.getInstance("SHA256withRSA");
    v.initVerify(publicKey);
    v.update((part[0] + "." + part[1]).getBytes(StandardCharsets.US_ASCII));
    if (!v.verify(Base64.getUrlDecoder().decode(part[2]))) return null;
    String body = new String(Base64.getUrlDecoder().decode(part[1]), StandardCharsets.UTF_8);
    if (!issuer.equals(claim(body, "iss")) || !client.equals(claim(body, "aud"))) return null;
    return body;
  }

  // ---- renewal of a running session ------------------------------------------------------------------------------------------
  /** The grant type of a renewal: the web server hands in the running session token and gets the next short one. */
  private static final String RENEWAL = "urn:medicuria:params:oauth:grant-type:session-renewal";
  /** A token is this old at most, in seconds, when the person last used the screen: a used one is renewed before. The idle time is counted from there. */
  private static final long USED_UNTIL = 600;
  /** Longest sign-in in hours on a stack without the staff sign-in service, which otherwise answers with the hospital's setting. */
  private static final int DEFAULT_SESSION_HOURS = 12;
  /** Tells the sign-in service one form of a one-click sign-in; true when it was written down. Replaced in tests. */
  private static java.util.function.Predicate<String> oneClickRecord = Issuer::oneClickOverBackChannel;
  private static boolean oneClickOverBackChannel(String form) {
    try {
      var req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(staffSigninInternalUrl + "/internal/session-start"))
          .timeout(java.time.Duration.ofSeconds(5)).header("Authorization", "Bearer " + staffSigninSecret).header("Content-Type", "application/x-www-form-urlencoded")
          .POST(java.net.http.HttpRequest.BodyPublishers.ofString(form)).build();
      return BACK_CHANNEL.send(req, java.net.http.HttpResponse.BodyHandlers.discarding()).statusCode() == 200;
    } catch (Exception e) { return false; }
  }
  /** Tells the sign-in service that a reviewer opened a job; its JSON answer, or null when it does not answer 200. Replaced in tests. */
  private static java.util.function.UnaryOperator<String> openingRecord = Issuer::openingOverBackChannel;
  private static String openingOverBackChannel(String form) {
    try {
      var req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(staffSigninInternalUrl + "/internal/session-start"))
          .timeout(java.time.Duration.ofSeconds(5)).header("Authorization", "Bearer " + staffSigninSecret).header("Content-Type", "application/x-www-form-urlencoded")
          .POST(java.net.http.HttpRequest.BodyPublishers.ofString(form)).build();
      var res = BACK_CHANNEL.send(req, java.net.http.HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      return res.statusCode() == 200 ? res.body() : null;
    } catch (Exception e) { return null; }
  }
  /**
   * A job account opened with one click never passes the sign-in pages, which write every other sign-in to the sign-in audit; it is told to the same
   * audit here, for the activity log. In the background and three times at most: a sign-in service that is away must not keep a person out.
   */
  private static void recordOneClick(String sub, String sid) {
    if (sid == null) return;
    String form = "user_ref=" + URLEncoder.encode(sub, StandardCharsets.UTF_8) + "&session_id=" + URLEncoder.encode(sid, StandardCharsets.UTF_8);
    Thread.ofVirtual().start(() -> {
      try {
        for (int i = 0; i < 3; i++) {
          if (oneClickRecord.test(form)) return;
          Thread.sleep(2000L * (i + 1));
        }
      } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
      System.err.println("a one-click sign-in was not written to the sign-in audit");
    });
  }
  /** Asks the sign-in service whether a session may go on: takes the form, returns its JSON answer, or null when it does not answer 200. Replaced in tests. */
  private static java.util.function.UnaryOperator<String> sessionCheck = Issuer::sessionCheckOverBackChannel;
  private static String sessionCheckOverBackChannel(String form) {
    try {
      var req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(staffSigninInternalUrl + "/internal/session-check"))
          .timeout(java.time.Duration.ofSeconds(5)).header("Authorization", "Bearer " + staffSigninSecret).header("Content-Type", "application/x-www-form-urlencoded")
          .POST(java.net.http.HttpRequest.BodyPublishers.ofString(form)).build();
      var res = BACK_CHANNEL.send(req, java.net.http.HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      return res.statusCode() == 200 ? res.body() : null;
    } catch (Exception e) {
      System.err.println("session check failed: " + e.getClass().getSimpleName());
      return null;
    }
  }
  /**
   * The next token of a running session, or a refusal word. Nothing is kept here and the old token is not spent, so tabs that renew at the same
   * moment each get a good token of the same sign-in. Every renewal asks the sign-in service about the account again:
   *   access_denied            the account or this session may not go on; the web ends the session now
   *   temporarily_unavailable  no answer; nothing is renewed and the running token ends at its own time
   *   invalid_grant            no running session, or no rights now; nothing is renewed
   * A token that ran out while the device slept is renewed too, but only within the hospital's own idle time and after the same check.
   */
  private static String renew(String token, String client) throws Exception {
    String body = sessionClaims(token, client);
    boolean rested = body == null;
    if (rested) body = signedClaims(token, client);
    // Without the sign-in service nobody knows the hospital's idle time, so nothing goes on after its end.
    if (body == null || rested && staffSigninUrl == null) return "invalid_grant";
    // A token from before this change has no sid: its own id names the session.
    String sub = claim(body, "sub"), sid = claim(body, "sid") == null ? claim(body, "jti") : claim(body, "sid"), role = claim(body, "medicuria_role"), how = claim(body, "medicuria_sign_in");
    long signedIn = number(body, "auth_time"), hours = DEFAULT_SESSION_HOURS;
    if (sub == null || sid == null || signedIn == 0) return "invalid_grant";
    // Reviewers only: a job account somebody opened without a password before the change is not carried on; it ends with its short token.
    if (reviewersOnly && !BY_PASSWORD.equals(how) && !BY_REVIEWER.equals(how)) return "access_denied";
    if (staffSigninUrl != null) {
      String answer = sessionCheck.apply("user_ref=" + URLEncoder.encode(sub, StandardCharsets.UTF_8) + "&session_id=" + URLEncoder.encode(sid, StandardCharsets.UTF_8) + "&signed_in_at=" + signedIn);
      if (answer == null) return "temporarily_unavailable";
      if (answer.contains("\"allowed\":false")) return "access_denied";
      hours = number(answer, "maxHours");
      if (!answer.contains("\"allowed\":true") || hours < 1) return "temporarily_unavailable";
      if (rested && Instant.now().getEpochSecond() > number(body, "iat") + number(answer, "idleMinutes") * 60 + USED_UNTIL) return "access_denied";
      // Somebody without a sign-in account can only have come in by the job buttons, and only while these are on.
      if (!answer.contains("\"known\":true") && !(demoPersonas && personas.values().stream().anyMatch(p -> p.sub.equals(sub)))) return "access_denied";
    }
    long end = signedIn + hours * 3600;
    if (end <= Instant.now().getEpochSecond()) return "access_denied";
    // Two job accounts may stand for one person: the one that signed in stays.
    Persona named = personas.get(claim(body, "medicuria_persona")), p = named != null && named.sub.equals(sub) ? named : person(sub);
    return p == null ? "invalid_grant" : session(p, client, role, sid, signedIn, end, how);
  }
  private record Asked(long until, java.util.concurrent.FutureTask<Boolean> refused) {}
  private static final Map<String, Asked> ASKED = new ConcurrentHashMap<>();
  /** How long one answer about a session is used again: a page asks for tokens of many services at once. */
  private static final long ASKED_MILLIS = 15_000;
  private static final long ASK_WAIT_MILLIS = 1_500;
  /** Whether the sign-in service says this running session may not go on, as at a renewal. No answer in time refuses nobody: the token's own end still holds. */
  private static boolean sessionRefused(String token, String client) throws Exception {
    String body = staffSigninUrl == null ? null : sessionClaims(token, client);
    if (body == null) return false;
    String sub = claim(body, "sub"), sid = claim(body, "sid") == null ? claim(body, "jti") : claim(body, "sid");
    long signedIn = number(body, "auth_time"), now = System.currentTimeMillis();
    if (sub == null || sid == null || signedIn == 0) return false;
    if (ENDED.containsKey(sid)) return true;
    String rest = "&session_id=" + URLEncoder.encode(sid, StandardCharsets.UTF_8) + "&signed_in_at=" + signedIn, by = claim(body, "opened_by");
    ASKED.values().removeIf(a -> a.until < now);
    // Both questions leave at once; a job opened by a reviewer goes on only while the reviewer may.
    Asked own = ask("user_ref=" + URLEncoder.encode(sub, StandardCharsets.UTF_8) + rest, now), opener = by == null ? null : ask("user_ref=" + URLEncoder.encode(by, StandardCharsets.UTF_8) + rest, now);
    return refused(own) || opener != null && refused(opener);
  }
  private static Asked ask(String form, long now) {
    Asked fresh = new Asked(now + ASKED_MILLIS, new java.util.concurrent.FutureTask<>(() -> {
      String answer = sessionCheck.apply(form);
      return answer != null && answer.contains("\"allowed\":false");
    }));
    Asked kept = ASKED.putIfAbsent(form, fresh);
    if (kept == null) { kept = fresh; Thread.startVirtualThread(fresh.refused); }
    return kept;
  }
  private static boolean refused(Asked kept) throws InterruptedException {
    try { return kept.refused.get(ASK_WAIT_MILLIS, java.util.concurrent.TimeUnit.MILLISECONDS); }
    catch (java.util.concurrent.TimeoutException | java.util.concurrent.ExecutionException e) { return false; }
  }
  /** When the person of this checked session signed in; now for a token that does not say. */
  private static long signedInAt(String token, String client) throws Exception {
    String body = sessionClaims(token, client);
    long at = body == null ? 0 : number(body, "auth_time");
    return at > 0 ? at : Instant.now().getEpochSecond();
  }
  /** Only the web server, with its secret, may renew; a phone app or a service may not. */
  private static void renewal(HttpExchange x, Map<String, String> f) throws Exception {
    if (!same(f.get("client_id"), clientId) || !same(f.get("client_secret"), clientSecret)) { json(x, 401, "{\"error\":\"invalid_client\"}"); return; }
    String next = renew(f.get("subject_token"), clientId);
    if (next.indexOf('.') < 0) { json(x, next.equals("access_denied") ? 403 : next.equals("invalid_grant") ? 400 : 503, "{\"error\":" + q(next) + "}"); return; }
    long left = number(new String(Base64.getUrlDecoder().decode(next.split("\\.")[1]), StandardCharsets.UTF_8), "exp") - Instant.now().getEpochSecond();
    json(x, 200, "{\"access_token\":" + q(next) + ",\"token_type\":\"Bearer\",\"expires_in\":" + Math.max(0, left) + "}");
  }

  // ---- a reviewer's change of job on a phone ---------------------------------------------------------------------------------
  /**
   * The five reviewer accounts (deploy/synthetic/init/job-accounts.sh) may open the job accounts on the staff phone app, as on the web page. A phone
   * keeps no cookie and has no secret, so the issuer itself gives it a pass: a signed paper that says "this reviewer signed in with their own
   * password", for this app only, for half an hour at most, and only once: each answer brings the next pass. It is no session: no service exchange accepts
   * it. Each use asks the sign-in service about the reviewer's own account again, and nothing is opened before the sign-in audit has answered that it wrote
   * down which reviewer opened which job. After a restart of the issuer the passes given before are worth nothing: the reviewer types the PIN again.
   * One sign-in gives one first pass, and only a pass opens a job: a copied session token starts no second row of passes. Signing out on the phone (`end`)
   * ends every pass and every open job of that sign-in here; if this issuer restarts just then, a job session given before still ends within 15 minutes.
   * When the reviewer is blocked, no pass and no exchange is answered any more. A service token given just before goes on to its own end: 15 minutes at
   * most, and the 15 seconds one answer of the sign-in service is used again. Only while that service gives no answer in time does an exchange go on
   * without it, until the job session's own end: together at most 30 minutes.
   */
  private static final String JOB_SWITCH = "urn:medicuria:params:oauth:grant-type:job-switch";
  private static final java.util.regex.Pattern REVIEWER = java.util.regex.Pattern.compile("hospitalreviewer[2-5]?");
  /** The accounts made one for each job (init/job-accounts.sh); no other account can be opened, whatever rights it holds. */
  private static final java.util.regex.Pattern JOB_ACCOUNT = java.util.regex.Pattern.compile("job[a-z0-9]+");
  private static final int PASS_SECONDS = 1800;
  private static final String THIS_RUN = jti();
  /** The sign-ins (sid) ended from a phone, and those that had their first pass, each with the second after which the hospital lets no sign-in go on. */
  private static final Map<String, Long> ENDED = new java.util.concurrent.ConcurrentHashMap<>(), FIRST_PASS = new java.util.concurrent.ConcurrentHashMap<>();
  /** An hour longer than the longest sign-in a hospital can choose (m33.session.maxHours: 24 at most). */
  private static final long SIGN_IN_OVER = 25 * 3600;
  /** A used pass is remembered a minute past its end: a question still under way when it ended must find it used. */
  private static final int USED_LONGER = 60;
  /** Passes already used, with the second they are forgotten. */
  private static final Map<String, Long> USED_PASSES = new java.util.concurrent.ConcurrentHashMap<>();
  private static String switchAudience(String client) { return issuer + "/job-switch/" + THIS_RUN + "/" + client; }
  /** `open` is the job the pass was given with: asking for the same one again only makes its short session longer. */
  private static String pass(MobileClient app, Persona reviewer, String sid, long signedIn, long end, String open) throws Exception {
    long now = Instant.now().getEpochSecond();
    return sign("{\"alg\":\"RS256\",\"typ\":\"JWT\",\"kid\":" + q(kid) + "}", "{\"iss\":" + q(issuer) + ",\"aud\":" + q(switchAudience(app.id)) + ",\"sub\":" + q(reviewer.sub) + ",\"medicuria_persona\":" + q(reviewer.key)
        + ",\"open\":" + q(open) + ",\"jti\":" + q(jti()) + ",\"sid\":" + q(sid) + ",\"iat\":" + now + ",\"nbf\":" + now + ",\"exp\":" + Math.min(end, now + PASS_SECONDS) + ",\"auth_time\":" + signedIn + "" + mark() + "}");
  }
  /**
   * Without `job`: the pass, for the reviewer's own running session. With `job`: a session of that job account for the pass, or of the reviewer's own
   * account, then a space and the next pass. With `end`: the sign-in of this pass, also a used or ended one, or of the reviewer's own session is over;
   * the word "ended". Otherwise a refusal word.
   */
  private static String jobSwitch(Map<String, String> f) throws Exception {
    MobileClient app = f.get("client_id") == null ? null : mobileClients.get(f.get("client_id"));
    if (app == null) return "invalid_client";
    if (f.get("end") != null) return endSignIn(f.get("subject_token"), app);
    String job = f.get("job"), body = job == null ? sessionClaims(f.get("subject_token"), app.id) : sessionClaims(f.get("subject_token"), switchAudience(app.id));
    if (body == null) return "invalid_grant";
    String sub = claim(body, "sub"), sid = claim(body, "sid"), key = claim(body, "medicuria_persona");
    Persona reviewer = key == null || !REVIEWER.matcher(key).matches() ? null : personas.get(key);
    if (!demoPersonas || reviewer == null || !reviewer.sub.equals(sub) || sid == null || job == null && !BY_PASSWORD.equals(claim(body, "medicuria_sign_in"))) return "access_denied";
    long signedIn = number(body, "auth_time"), hours = DEFAULT_SESSION_HOURS, now = Instant.now().getEpochSecond();
    if (staffSigninUrl != null) {
      String answer = sessionCheck.apply("user_ref=" + URLEncoder.encode(sub, StandardCharsets.UTF_8) + "&session_id=" + URLEncoder.encode(sid, StandardCharsets.UTF_8) + "&signed_in_at=" + signedIn);
      if (answer == null) return "temporarily_unavailable";
      hours = number(answer, "maxHours");
      if (!answer.contains("\"allowed\":true") || !answer.contains("\"known\":true") || hours < 1) return "access_denied";
    }
    long end = signedIn + hours * 3600;
    if (signedIn == 0 || end <= now) return "access_denied";
    if (ENDED.containsKey(sid)) return "invalid_grant";
    if (job == null) {
      FIRST_PASS.values().removeIf(until -> until <= now);
      return FIRST_PASS.putIfAbsent(sid, signedIn + SIGN_IN_OVER) != null ? "invalid_grant" : pass(app, reviewer, sid, signedIn, end, key);
    }
    boolean own = job.equals(key);
    Persona p = own ? reviewer : personas.get(job);
    // Only job accounts that may use this app: never another reviewer or an older account, and never a patient (init/mobile-gateway.sh gives no patient this right).
    if (p == null || !own && !JOB_ACCOUNT.matcher(job).matches() || app.audiences.stream().noneMatch(a -> p.entitlements.getOrDefault(a, List.of()).contains("mobile:gateway"))) return "invalid_target";
    USED_PASSES.values().removeIf(until -> until <= Instant.now().getEpochSecond());
    if (USED_PASSES.putIfAbsent(claim(body, "jti"), number(body, "exp") + USED_LONGER) != null) return "invalid_grant";
    if (staffSigninUrl != null && !own && !job.equals(claim(body, "open"))) {
      String written = openingRecord.apply("opened_account=" + URLEncoder.encode(p.sub, StandardCharsets.UTF_8) + "&session_id=" + URLEncoder.encode(sid, StandardCharsets.UTF_8)
          + "&opened_by=" + URLEncoder.encode(sub, StandardCharsets.UTF_8) + "&opening_id=" + jti());
      // A sign-in service from before this change would write the job account as the one who came in, and that record can never be corrected. It knows no
      // opened_account, so it refuses and writes nothing. Whatever is answered, nothing opens without the word that the record names the reviewer.
      if (written == null || !written.contains("\"opened_by\":true")) {
        USED_PASSES.remove(claim(body, "jti"));
        return "temporarily_unavailable";
      }
    }
    String opened = session(p, app.id, null, sid, signedIn, end, own ? BY_PASSWORD : BY_REVIEWER, own ? null : sub), next = pass(app, reviewer, sid, signedIn, end, job);
    // Signed out while this was asked: the answer belongs to nobody.
    return ENDED.containsKey(sid) ? "invalid_grant" : opened + " " + next;
  }
  /** Asks nobody and works for a blocked account too: it only takes away. */
  private static String endSignIn(String token, MobileClient app) throws Exception {
    String body = signedClaims(token, switchAudience(app.id));
    if (body == null) body = signedClaims(token, app.id);
    String sid = body == null ? null : claim(body, "sid"), key = body == null ? null : claim(body, "medicuria_persona");
    if (sid == null || key == null || !REVIEWER.matcher(key).matches()) return "invalid_grant";
    long now = Instant.now().getEpochSecond();
    ENDED.values().removeIf(until -> until <= now);
    ENDED.put(sid, number(body, "auth_time") + SIGN_IN_OVER);
    return "ended";
  }
  private static void jobSwitch(HttpExchange x, Map<String, String> f) throws Exception {
    String next = jobSwitch(f);
    if (next.equals("ended")) { json(x, 200, "{\"ended\":true}"); return; }
    if (next.indexOf('.') < 0) { json(x, next.equals("invalid_client") ? 401 : next.equals("access_denied") ? 403 : next.equals("temporarily_unavailable") ? 503 : 400, "{\"error\":" + q(next) + "}"); return; }
    String[] both = next.split(" ");
    long left = number(new String(Base64.getUrlDecoder().decode(both[0].split("\\.")[1]), StandardCharsets.UTF_8), "exp") - Instant.now().getEpochSecond();
    json(x, 200, "{\"access_token\":" + q(both[0]) + (both.length < 2 ? "" : ",\"next_pass\":" + q(both[1])) + ",\"token_type\":" + (f.get("job") == null ? "\"N_A\"" : "\"Bearer\"") + ",\"expires_in\":" + Math.max(0, left) + "}");
  }

  /** The persona behind a service token this issuer minted for exactly the given audience (the subject token of a service-to-service exchange), or null. */
  private static Persona servicePersona(String token, String audience) throws Exception {
    String[] part = token == null ? new String[0] : token.split("\\.");
    if (part.length != 3) return null;
    Signature v = Signature.getInstance("SHA256withRSA");
    v.initVerify(publicKey);
    v.update((part[0] + "." + part[1]).getBytes(StandardCharsets.US_ASCII));
    if (!v.verify(Base64.getUrlDecoder().decode(part[2]))) return null;
    String body = new String(Base64.getUrlDecoder().decode(part[1]), StandardCharsets.UTF_8);
    if (!issuer.equals(claim(body, "iss")) || number(body, "exp") <= Instant.now().getEpochSecond()) return null;
    if (!body.contains("\"aud\":[" + q(audience) + "]")) return null;
    return person(claim(body, "sub"));
  }
  /** When the person of this service token (already checked by servicePersona) signed in; now for a token that does not say. */
  private static long signedInOf(String token) {
    long at = number(new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]), StandardCharsets.UTF_8), "auth_time");
    return at > 0 ? at : Instant.now().getEpochSecond();
  }
  private static void exchange(HttpExchange x, Map<String, String> f) throws Exception {
    ExchangeClient service = f.get("client_id") == null ? null : exchangeClients.get(f.get("client_id"));
    if (service != null) {
      if (!same(f.get("client_secret"), service.secret)) { json(x, 401, "{\"error\":\"invalid_client\"}"); return; }
      if (!"urn:ietf:params:oauth:token-type:access_token".equals(f.get("subject_token_type"))) { json(x, 400, "{\"error\":\"invalid_request\"}"); return; }
      Persona who = servicePersona(f.get("subject_token"), service.subjectAudience);
      if (who == null) { json(x, 400, "{\"error\":\"invalid_grant\"}"); return; }
      String target = f.get("audience");
      if (target == null || !service.targetAudiences.contains(target) || !who.entitlements.containsKey(target)) { json(x, 400, "{\"error\":\"invalid_target\"}"); return; }
      long seen = modulesVersion(f);
      ModulesOff now = modules(seen);
      String made = mintForPerson(who, target, signedInOf(f.get("subject_token")), now);
      json(x, 200, "{\"access_token\":" + q(made) + madeWith(seen, now) + ",\"issued_token_type\":\"urn:ietf:params:oauth:token-type:access_token\",\"token_type\":\"Bearer\",\"expires_in\":" + lasts(made) + "}");
      return;
    }
    MobileClient mobile = f.get("client_id") == null ? null : mobileClients.get(f.get("client_id"));
    if (mobile == null && (!same(f.get("client_id"), clientId) || !same(f.get("client_secret"), clientSecret))) { json(x, 401, "{\"error\":\"invalid_client\"}"); return; }
    if (mobile != null && !mobile.audiences.contains(f.get("audience"))) { json(x, 400, "{\"error\":\"invalid_target\"}"); return; }
    if (!"urn:ietf:params:oauth:token-type:access_token".equals(f.get("subject_token_type"))) { json(x, 400, "{\"error\":\"invalid_request\"}"); return; }
    Persona p = sessionPersona(f.get("subject_token"), f.get("client_id"));
    if (p == null || sessionRefused(f.get("subject_token"), f.get("client_id"))) { json(x, 400, "{\"error\":\"invalid_grant\"}"); return; }
    String aud = f.get("audience");
    if (aud == null || !p.entitlements.containsKey(aud)) { json(x, 400, "{\"error\":\"invalid_target\"}"); return; }
    long seen = mobile == null ? modulesVersion(f) : -1;
    ModulesOff now = modules(seen);
    json(x, 200, "{\"access_token\":" + q(mintForPerson(p, aud, signedInAt(f.get("subject_token"), f.get("client_id")), now)) + madeWith(seen, now) + ",\"issued_token_type\":\"urn:ietf:params:oauth:token-type:access_token\",\"token_type\":\"Bearer\",\"expires_in\":900}");
  }
  /** Seconds a service token is good for. The rights in it can end before the token itself; a caller told the longer time is refused for the last minutes. */
  private static long lasts(String token) {
    String body = new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]), StandardCharsets.UTF_8);
    long end = Long.MAX_VALUE;
    var m = java.util.regex.Pattern.compile("\"(?:exp|medicuria_grant_expires)\":([0-9]{1,15})").matcher(body);
    while (m.find()) end = Math.min(end, Long.parseLong(m.group(1)));
    return Math.max(0, end - Instant.now().getEpochSecond());
  }
  private static void clientCredentials(HttpExchange x, Map<String, String> f) throws Exception {
    String id = f.get("client_id"), secret = f.get("client_secret");
    // client_secret_basic for the workers, client_secret_post for the others.
    String header = x.getRequestHeaders().getFirst("Authorization");
    if (id == null && header != null && header.startsWith("Basic ")) {
      String[] pair = new String(Base64.getDecoder().decode(header.substring(6)), StandardCharsets.UTF_8).split(":", 2);
      if (pair.length == 2) { id = URLDecoder.decode(pair[0], StandardCharsets.UTF_8); secret = URLDecoder.decode(pair[1], StandardCharsets.UTF_8); }
    }
    ServiceClient client = id == null ? null : serviceClients.get(id);
    if (client == null || !same(secret, client.secret)) { json(x, 401, "{\"error\":\"invalid_client\"}"); return; }
    if (!client.aud.equals(f.get("audience")) || !client.facility.equals(f.get("medicuria_facility"))) { json(x, 400, "{\"error\":\"invalid_target\"}"); return; }
    String sub = client.sub != null ? client.sub : UUID.nameUUIDFromBytes(client.id.getBytes(StandardCharsets.UTF_8)).toString();
    // clinical-core has its own claim contract (a tenant, no permissions: its roster says what the service may do), so its clients name the tenant (field 8).
    if (client.aud.equals(clinicalAudience) && client.tenant == null) { json(x, 400, "{\"error\":\"invalid_target\"}"); return; }
    String token = client.aud.equals(clinicalAudience)
        ? mint(new Persona(client.id, client.id, sub, client.tenant, client.facility, client.cell, Map.of(client.aud, client.perms), 1, Long.MAX_VALUE), client.aud)
        : platform(client.aud, sub, client.cell, client.facility, client.perms);
    json(x, 200, "{\"access_token\":" + q(token) + ",\"token_type\":\"Bearer\",\"expires_in\":" + lasts(token) + "}");
  }
  private static void token(HttpExchange x) throws IOException {
    try {
      if (!x.getRequestMethod().equals("POST")) { json(x, 405, "{\"error\":\"method\"}"); return; }
      var f = form(new String(x.getRequestBody().readNBytes(16384), StandardCharsets.UTF_8));
      String grant = f.get("grant_type");
      if ("urn:ietf:params:oauth:grant-type:token-exchange".equals(grant)) { exchange(x, f); return; }
      if (RENEWAL.equals(grant)) { renewal(x, f); return; }
      if (JOB_SWITCH.equals(grant)) { jobSwitch(x, f); return; }
      if ("client_credentials".equals(grant)) { clientCredentials(x, f); return; }
      Grant g = f.get("code") == null ? null : CODES.remove(f.get("code"));
      if (g == null || g.expiresAt < System.currentTimeMillis() || !"authorization_code".equals(grant) || !g.client.equals(f.get("client_id")) || !g.redirect.equals(f.get("redirect_uri"))
          || f.get("code_verifier") == null || !challenge(f.get("code_verifier")).equals(g.challenge)) { json(x, 400, "{\"error\":\"invalid_grant\"}"); return; }
      String first = firstSession(g.p, g.client, g.role, g.how);
      if (staffSigninUrl != null && !BY_PASSWORD.equals(g.how)) recordOneClick(g.p.sub, claim(sessionClaims(first, g.client), "sid"));
      json(x, 200, "{\"access_token\":" + q(first) + ",\"token_type\":\"Bearer\",\"expires_in\":900}");
    } catch (Exception e) { json(x, 500, "{\"error\":\"server_error\"}"); }
  }

  /** One thread per exchange. The default executor serves every connection on one thread, so a browser preconnect that sends no request blocked discovery for all services. */
  private static HttpsServer listen(int port, SSLContext tls) throws IOException {
    HttpsServer server = HttpsServer.create(new InetSocketAddress(port), 0);
    server.setHttpsConfigurator(new HttpsConfigurator(tls));
    server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
    return server;
  }

  public static void main(String[] args) throws Exception {
    String dir = "/run/medicuria/";
    issuer = read(dir + "issuer_url");
    kid = read(dir + "jwk_kid");
    String refusal = hospitalRefusal(System.getenv(), kid, Files.exists(Path.of(dir + "staff_signin_url")));
    if (refusal != null) { System.err.println("REFUSED to start: " + refusal); System.exit(1); }
    if ("hospital".equals(System.getenv("MEDICURIA_PROFILE"))) hospitalOn();
    clientId = read(dir + "client_id");
    clientSecret = read(dir + "client_secret");
    clinicalAudience = read(dir + "clinical_audience");
    Map<String, ServiceClient> clients = new LinkedHashMap<>();
    for (String line : Files.readAllLines(Path.of(dir + "service_clients"), StandardCharsets.UTF_8)) {
      if (line.isBlank()) continue;
      String[] sc = line.split("\\|", -1);
      if (usableClient(sc[0])) clients.put(sc[0], new ServiceClient(sc[0], sc[1], sc[2], sc[3], sc[4], List.of(sc[5].split(",")), sc.length > 6 && !sc[6].isBlank() ? sc[6] : null, sc.length > 7 && !sc[7].isBlank() ? sc[7] : null));
    }
    serviceClients = Map.copyOf(clients);
    publicKey = (RSAPublicKey) KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(new BigInteger(1, Base64.getUrlDecoder().decode(read(dir + "jwk_n"))), BigInteger.valueOf(65537)));
    redirectUri = read(dir + "redirect_uri");
    personas = withJobs(loadPersonas(dir + "personas.txt"), Path.of(dir + "persona_jobs.txt"));
    if (Files.exists(Path.of(dir + "staff_signin_url"))) {
      staffSigninUrl = read(dir + "staff_signin_url");
      staffSigninInternalUrl = read(dir + "staff_signin_internal_url");
      staffSigninSecret = read(dir + "staff_signin_redeem_secret");
      demoPersonas = !hospital && Files.exists(Path.of(dir + "demo_personas")) && read(dir + "demo_personas").equals("1");
    }
    Map<String, MobileClient> mc = new LinkedHashMap<>();
    if (Files.exists(Path.of(dir + "mobile_clients"))) for (String line : Files.readAllLines(Path.of(dir + "mobile_clients"), StandardCharsets.UTF_8)) {
      String[] c = line.split("\\|", -1);
      if (c.length == 3) mc.put(c[0], new MobileClient(c[0], c[1], List.of(c[2].split(","))));
    }
    mobileClients = Map.copyOf(mc);
    // Optional: id|secret|subject audience|target audiences (comma-separated). Absent on a stack that never exchanged service to service.
    Map<String, ExchangeClient> ex = new LinkedHashMap<>();
    if (Files.exists(Path.of(dir + "exchange_clients"))) for (String line : Files.readAllLines(Path.of(dir + "exchange_clients"), StandardCharsets.UTF_8)) {
      String[] c = line.split("\\|", -1);
      if (c.length == 4 && !c[0].isBlank()) ex.put(c[0], new ExchangeClient(c[0], c[1], c[2], List.of(c[3].split(","))));
    }
    exchangeClients = Map.copyOf(ex);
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
        + "\"grant_types_supported\":[\"authorization_code\",\"urn:ietf:params:oauth:grant-type:token-exchange\",\"client_credentials\"," + q(RENEWAL) + "," + q(JOB_SWITCH) + "],\"authorization_endpoint\":" + q(issuer + "/authorize") + ",\"token_endpoint\":" + q(issuer + "/token") + "}";
    String jwks = "{\"keys\":[{\"kty\":\"RSA\",\"use\":\"sig\",\"alg\":\"RS256\",\"kid\":" + q(kid) + ",\"e\":\"AQAB\",\"n\":" + q(read(dir + "jwk_n")) + "}]}";

    HttpsServer server = listen(443, tls);
    server.createContext("/.well-known/openid-configuration", x -> json(x, 200, discovery));
    server.createContext("/jwks", x -> json(x, 200, jwks));
    server.createContext("/healthz", x -> json(x, 200, "{\"status\":\"ok\"" + mark() + "}"));
    server.createContext("/authorize", Issuer::authorize);
    server.createContext("/staff-signin-return", Issuer::staffSigninReturn);
    server.createContext("/token", Issuer::token);
    server.start();
    System.err.println(hospital ? "OIDC issuer listening in hospital mode: " + issuer + " (staff sign-in pages only)" : "SYNTHETIC OIDC issuer listening: " + issuer + " (synthetic personas only, no real identities)");
  }
}
