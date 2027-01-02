package org.medicuria.signin;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/**
 * Hands the notices about staff accounts (identity database, staff_notices; staff_account_approval_v1.sql) to the notification service: the
 * person who approves hears that a request waits, the administrator who prepared it hears the answer with its reason, and Human Resources hear
 * that a job was ended (staff_administrator_authority_v1.sql). The reviewers of emergency accesses hear that a review waits, and once more when
 * it is late (break_glass_review_notice_v1.sql). The administrators hear when it is time to review all access (administration_settings_v1.sql).
 *
 * <p>The notice is written in the transaction of the request or decision. Here it is leased, sent outside any transaction and marked; the
 * message id is the command id at M37, so a repeat after a lost answer makes no second message. Nothing depends on the delivery: the waiting
 * list reads the requests themselves. Off unless MEDICURIA_SIGNIN_NOTICES_BASE_URL is set.
 */
final class StaffNoticeSender {
  /** One message: the words come from facts, the address from kind and approver. No secret and nothing about a patient. For ACCESS, account is the access request. */
  record Notice(UUID message, UUID facility, UUID recipient, String kind, UUID account, int count, String approver, String request, String outcome,
      String person, String sender, String department, String jobsEn, String jobsFr, String reason, Instant deadline) {
    /** A message about a staff account: it has no deadline. */
    Notice(UUID message, UUID facility, UUID recipient, String kind, UUID account, int count, String approver, String request, String outcome,
        String person, String sender, String department, String jobsEn, String jobsFr, String reason) {
      this(message, facility, recipient, kind, account, count, approver, request, outcome, person, sender, department, jobsEn, jobsFr, reason, null);
    }
  }
  record Text(String title, String body, String link) {}
  /** What the notification service answered. */
  enum Answer { DELIVERED, REFUSED, UNREACHABLE }
  /** What the hospital chose on the pages that own these two values. Null for one that cannot be read or was never chosen. */
  record Hospital(String language, ZoneId zone) {}
  interface Channel {
    Answer send(Notice n, Text text, String locale) throws InterruptedException;
    default Hospital hospital(UUID facility) throws InterruptedException { return new Hospital(null, null); }
  }

  private static final System.Logger LOG = System.getLogger("medicuria.signin");
  static final int BATCH = 25, LEASE_SECONDS = 120, RETRY_SECONDS = 60;
  private final java.util.function.Supplier<UUID> cell;
  private final StaffAdminController identity;
  /** Used while the hospital's profile cannot be read. */
  private final java.util.function.Supplier<String> language;
  /** The same for the hospital's own time, which the deadline of a review is written in. */
  private final java.util.function.Supplier<ZoneId> zone;
  private final Channel channel;

  StaffNoticeSender(java.util.function.Supplier<UUID> cell, StaffAdminController identity, java.util.function.Supplier<String> language, java.util.function.Supplier<ZoneId> zone, Channel channel) {
    this.cell = cell; this.identity = identity; this.language = language; this.zone = zone; this.channel = channel;
  }

  // ---- words -----------------------------------------------------------------------------------------------------------------

  /** An emergency access that ended and waits for its review; LATE when the deadline has passed. */
  private static Text review(Notice n, boolean fr, ZoneId zone) {
    boolean late = "LATE".equals(n.request());
    String who = n.person() == null ? (fr ? "un membre du personnel" : "a member of staff") : n.person();
    String until = n.deadline() == null ? "" : DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(zone).format(n.deadline());
    String link = "/workforce/access/emergency-access-review";
    if (n.count() > 1) return new Text(fr ? n.count() + (late ? " examens d’accès d’urgence en retard" : " accès d’urgence à examiner") : n.count() + (late ? " emergency access reviews are late" : " emergency accesses to review"),
        fr ? n.count() + " accès d’urgence sont terminés et attendent un examen." + (late ? " Leur délai est dépassé." : "") : n.count() + " emergency accesses have ended and wait for a review." + (late ? " Their deadline has passed." : ""), link);
    return new Text(fr ? late ? "Examen d’un accès d’urgence en retard" : "Accès d’urgence à examiner" : late ? "Emergency access review is late" : "Emergency access to review",
        (fr ? "L’accès d’urgence utilisé par " + who + " est terminé et attend votre examen." : "The emergency access used by " + who + " has ended and waits for your review.")
            + (until.isEmpty() ? "" : fr ? (late ? "\nÀ examiner avant le (dépassé) : " : "\nÀ examiner avant le : ") + until : (late ? "\nIt was due by: " : "\nReview it by: ") + until), link);
  }
  /** The months between two reviews of all access have passed; the reason carries their number. */
  private static Text accessReview(Notice n, boolean fr) {
    // Decisions whose picked jobs nobody holds any more (picked_jobs_v1.sql): once a day. The decisions stand in the jobs.
    if ("PICKS_EMPTY".equals(n.request())) {
      String which = Objects.requireNonNullElse(fr ? n.jobsFr() : n.jobsEn(), "");
      return new Text(fr ? "Des décisions n’ont plus personne" : "Decisions are left without anybody",
          fr ? "Personne n’occupe actuellement un des postes choisis pour : " + which + ".\nAttribuez un de ces postes à quelqu’un, ou choisissez un autre poste dans les paramètres. Ce message revient chaque jour jusque-là."
              : "Nobody holds one of the jobs picked for: " + which + ".\nGive somebody one of these jobs, or pick another job in the settings. This message comes back every day until then.",
          "/workforce/access/workforce-accounts");
    }
    boolean one = "1".equals(n.reason());
    return new Text(fr ? "Il est temps de revoir tous les accès" : "Time to review all access",
        fr ? (one ? "Tous les accès sont revus chaque mois. " : "Tous les accès sont revus tous les " + n.reason() + " mois. ") + "Ouvrez la revue des accès et vérifiez pour chaque personne que ses accès sont encore justes."
            : (one ? "All access is reviewed every month. " : "All access is reviewed every " + n.reason() + " months. ") + "Open the access review and check for each person that the access is still right.",
        "/workforce/access/access-reviews-and-revocation");
  }
  static Text text(Notice n, boolean fr, ZoneId zone) { return "EMERGENCY_REVIEW".equals(n.kind()) ? review(n, fr, zone) : "ACCESS_REVIEW".equals(n.kind()) ? accessReview(n, fr) : text(n, fr); }
  /** Title, body and link of a notice in the reader's language. Several waiting requests become one message with their number. */
  static Text text(Notice n, boolean fr) {
    boolean many = n.count() > 1, job = "JOB".equals(n.request());
    String by = n.sender() == null ? (fr ? "Un administrateur" : "An administrator") : n.sender();
    if ("REACTIVATE".equals(n.request()) || "CHANGE_JOB".equals(n.request()) || "ACCESS".equals(n.request())) return change(n, fr, by);
    if ("STAND_IN".equals(n.request())) return standIn(n, fr, by);
    String jobs = Objects.requireNonNullElse(fr ? n.jobsFr() : n.jobsEn(), "");
    String where = n.department() == null ? "" : (fr ? "\nService : " : "\nDepartment: ") + n.department();
    if ("REQUEST".equals(n.kind())) {
      // Human Resources open the request on their own page; another administrator on the accounts page, which lists it first.
      String link = "HUMAN_RESOURCES".equals(n.approver()) ? "/workforce/hr/accounts" + (many ? "" : "/" + n.account()) : "/workforce/access/workforce-accounts";
      if (many) return new Text(fr ? n.count() + (job ? " fonctions à approuver" : " comptes du personnel à approuver") : n.count() + (job ? " jobs to approve" : " staff accounts to approve"),
          fr ? by + " demande votre approbation pour " + n.count() + (job ? " fonctions." : " comptes du personnel.") : by + " asks for your approval of " + n.count() + (job ? " jobs." : " staff accounts."), link);
      return new Text(fr ? (job ? "Fonction à approuver : " : "Compte du personnel à approuver : ") + n.person() : (job ? "Job to approve: " : "Staff account to approve: ") + n.person(),
          (fr ? by + " demande votre approbation pour " + n.person() + ".\nFonction : " + jobs : by + " asks for your approval for " + n.person() + ".\nJob: " + jobs) + where, link);
    }
    // A job was ended: Human Resources open the person's account and read who did it and why.
    if ("ENDED".equals(n.kind())) return new Text((fr ? "Fonction terminée : " : "Job ended: ") + n.person(),
        (fr ? by + " a mis fin à une fonction de " + n.person() + ".\nFonction : " + jobs : by + " ended a job of " + n.person() + ".\nJob: " + jobs) + where
            + (n.reason() == null ? "" : (fr ? "\nMotif : " : "\nReason: ") + n.reason()), "/workforce/hr/accounts/" + n.account());
    String link = "/workforce/access/workforce-accounts";
    boolean yes = "APPROVED".equals(n.outcome());
    if (many) return new Text(fr ? n.count() + (job ? " fonctions approuvées" : " comptes du personnel approuvés") : n.count() + (job ? " jobs approved" : " staff accounts approved"),
        (fr ? by + " a approuvé " + n.count() + (job ? " fonctions." : " comptes du personnel.") : by + " approved " + n.count() + (job ? " jobs." : " staff accounts."))
            + (job ? "" : fr ? "\nRemettez maintenant les mots de passe à usage unique." : "\nNow hand over the one-time passwords."), link);
    String title = fr ? (job ? "Fonction " + (yes ? "approuvée : " : "refusée : ") : "Compte " + (yes ? "approuvé : " : "refusé : ")) + n.person()
        : (job ? "Job " : "Account ") + (yes ? "approved: " : "refused: ") + n.person();
    String body = (fr ? by + (yes ? " a approuvé" : " a refusé") + " la demande pour " + n.person() + ".\nFonction : " + jobs
        : by + (yes ? " approved" : " refused") + " the request for " + n.person() + ".\nJob: " + jobs)
        + (n.reason() == null ? "" : (fr ? "\nMotif : " : "\nReason: ") + n.reason())
        + (yes && !job ? fr ? "\nRemettez maintenant le mot de passe à usage unique." : "\nNow hand over the one-time password." : "");
    return new Text(title, body, link);
  }
  /** Standing in for the hospital director (director_stand_in_v1.sql): asked for, named, refused or ended. The days stand in the department, the decisions in the jobs. */
  private static Text standIn(Notice n, boolean fr, String by) {
    boolean own = n.outcome() != null && !n.outcome().endsWith("_OTHER");
    String what = n.outcome() == null ? "" : n.outcome().replace("_OTHER", ""), who = n.person() == null ? (fr ? "un membre du personnel" : "a member of staff") : n.person();
    String link = own ? "/workforce/my-profile" : "/workforce/analytics/director";
    String more = n.count() > 1 ? "" : (fr ? "\nDu - au : " : "\nFrom - to: ") + Objects.requireNonNullElse(n.department(), "") + (fr ? "\nDécisions : " : "\nDecisions: ") + Objects.requireNonNullElse(fr ? n.jobsFr() : n.jobsEn(), "")
        + (n.reason() == null ? "" : (fr ? "\nMotif : " : "\nReason: ") + n.reason());
    return switch (what) {
      case "ASKED" -> new Text(fr ? "Remplacement du directeur à confirmer : " + who : "Stand-in for the director to confirm: " + who,
          (fr ? by + " demande votre confirmation." : by + " asks for your confirmation.") + more, link);
      case "REFUSED" -> new Text(fr ? "Remplacement du directeur refusé : " + who : "Stand-in for the director refused: " + who, (fr ? by + " a refusé." : by + " refused.") + more, link);
      case "ENDED" -> new Text(own ? fr ? "Vous ne remplacez plus le directeur" : "You no longer stand in for the director" : fr ? "Remplacement du directeur terminé : " + who : "Standing in for the director ended: " + who,
          (fr ? by + " y a mis fin. Le directeur décide de nouveau." : by + " ended it. The director decides again.") + more, link);
      default -> new Text(own ? fr ? "Vous remplacez le directeur" : "You stand in for the director" : fr ? who + " remplace le directeur" : who + " stands in for the director",
          (own ? fr ? "Ces jours-là, vous décidez à la place du directeur. Si une page n’apparaît pas encore, déconnectez-vous puis reconnectez-vous."
              : "On these days you decide for the director. If a page is not there yet, sign out and sign in again." : fr ? by + " l’a désigné(e)." : by + " named this person.") + more, link);
    };
  }
  /** A suspended account to open again, a change of job or department (access_decisions_v1.sql), or more access for some days: asked for, then answered. */
  private static Text change(Notice n, boolean fr, String by) {
    boolean ask = "REQUEST".equals(n.kind()), open = "REACTIVATE".equals(n.request()), more = "ACCESS".equals(n.request()), yes = "APPROVED".equals(n.outcome());
    // An access request has its own list, for Human Resources and for the administrators. The administrators' list shares its address with
    // Onboarding: the request's id opens the list (AdminItScreen.tsx). M37 refuses a link with ?view=, and a refused notice is never sent again.
    boolean hr = ask && "HUMAN_RESOURCES".equals(n.approver());
    String link = more ? hr ? "/workforce/hr/list/access" : "/workforce/access/account-onboarding-and-verification?record=" + n.account() : hr ? "/workforce/hr/accounts" : "/workforce/access/workforce-accounts";
    String what = more ? fr ? "Demande d’accès" : "Access request" : fr ? open ? "Réactivation" : "Changement de fonction ou de service" : open ? "Reactivation" : "Change of job or department";
    if (n.count() > 1) return new Text(what + (fr ? " : " : ": ") + n.count() + (fr ? ask ? " demandes à approuver" : " réponses" : ask ? " requests to approve" : " answers"),
        fr ? ask ? by + " demande votre approbation." : by + " a répondu à vos demandes." : ask ? by + " asks for your approval." : by + " answered your requests.", link);
    String state = fr ? ask ? " à approuver : " : yes ? " : demande approuvée, " : " : demande refusée, " : ask ? " to approve: " : yes ? ": request approved, " : ": request refused, ";
    return new Text(what + state + n.person(), (fr ? ask ? by + " demande votre approbation." : by + " a répondu." : ask ? by + " asks for your approval." : by + " answered.")
        + (n.reason() == null ? "" : (fr ? "\nMotif : " : "\nReason: ") + n.reason()), link);
  }
  private static String cut(String s, int max) { return s.length() <= max ? s : s.substring(0, max - 1) + "…"; }

  // ---- one round -------------------------------------------------------------------------------------------------------------

  /** Sends what is due; returns how many messages were delivered. */
  int run() throws SQLException, InterruptedException {
    List<Notice> due = new ArrayList<>();
    UUID c = cell.get();
    identity.inTx(c, db -> {
      try (var s = db.prepareStatement("SELECT e->>'message',e->>'facility',e->>'recipient',e->>'kind',COALESCE(f->>'access',e->>'account'),e->>'count',f->>'approver',f->>'request',f->>'outcome',"
          + "f->>'person',f->>'sender',f->>'department',"
          + "(SELECT string_agg((j->>'en')||CASE WHEN (j->>'head')::boolean THEN ' (head of department)' ELSE '' END,', ') FROM jsonb_array_elements(f->'jobs') j),"
          + "(SELECT string_agg((j->>'fr')||CASE WHEN (j->>'head')::boolean THEN ' (chef de service)' ELSE '' END,', ') FROM jsonb_array_elements(f->'jobs') j),"
          + "f->>'reason',f->>'deadline' FROM jsonb_array_elements(medicuria_identity.staff_notices_lease(?,?,?)) e CROSS JOIN LATERAL (SELECT e->'facts'->0 AS f) x")) {
        s.setObject(1, c); s.setInt(2, BATCH); s.setInt(3, LEASE_SECONDS);
        try (var r = s.executeQuery()) {
          while (r.next()) due.add(new Notice(UUID.fromString(r.getString(1)), UUID.fromString(r.getString(2)), UUID.fromString(r.getString(3)), r.getString(4), r.getString(5) == null ? null : UUID.fromString(r.getString(5)),
              Integer.parseInt(r.getString(6)), r.getString(7), r.getString(8), r.getString(9), r.getString(10), r.getString(11), r.getString(12), r.getString(13), r.getString(14), r.getString(15),
              r.getString(16) == null ? null : Instant.parse(r.getString(16))));
        }
      }
      return "";
    });
    if (due.isEmpty()) return 0;
    int sent = 0;
    for (var n : due) {
      Hospital h = channel.hospital(n.facility());
      String locale = "en".equals(h.language() == null ? language.get() : h.language()) ? "en" : "fr";
      var t = text(n, locale.equals("fr"), h.zone() == null ? zone.get() : h.zone());
      Answer a = channel.send(n, new Text(cut(t.title(), 200), cut(t.body(), 2000), t.link()), locale);
      if (a == Answer.DELIVERED) sent++;
      identity.inTx(c, db -> {
        try (var s = db.prepareStatement("SELECT medicuria_identity.staff_notices_done(?,?,?,?,?)")) {
          s.setObject(1, c); s.setObject(2, n.message()); s.setString(3, a == Answer.DELIVERED ? null : a.name()); s.setBoolean(4, a == Answer.REFUSED); s.setInt(5, RETRY_SECONDS);
          s.executeQuery().close();
        }
        return "";
      });
    }
    return sent;
  }

  // ---- the notification service ----------------------------------------------------------------------------------------------

  /** Client credentials of this service's own principal (m37:create only), then POST connectors/M37/compose. */
  static final class Http implements Channel {
    private static final Pattern TOKEN = Pattern.compile("\"access_token\"\\s*:\\s*\"([A-Za-z0-9._~+/=-]{1,16000})\""), EXPIRES = Pattern.compile("\"expires_in\"\\s*:\\s*([0-9]{1,9})");
    private static final Pattern CHOSEN = Pattern.compile("\"configured\"\\s*:\\s*true"), LANGUAGE = Pattern.compile("\"defaultLanguage\"\\s*:\\s*\"(en|fr)\""),
        ZONE = Pattern.compile("\"timeZone\"\\s*:\\s*\"([A-Za-z0-9_+/-]{1,64})\"");
    /** The profile carries the logo, so it is not read for every message; a new language or time zone is followed within a minute. */
    static final Duration KEEP = Duration.ofMinutes(1), AGAIN = Duration.ofMinutes(1);
    private Hospital hospital; private UUID hospitalFacility; private Instant hospitalUntil = Instant.EPOCH;
    private final URI base, tokenEndpoint;
    private final String clientId, clientSecret, audience;
    private final HttpClient http;
    private String token; private UUID tokenFacility; private Instant tokenUntil = Instant.EPOCH;
    Http(URI base, URI tokenEndpoint, String clientId, String clientSecret, String audience, HttpClient http) {
      this.base = base; this.tokenEndpoint = tokenEndpoint; this.clientId = clientId; this.clientSecret = clientSecret; this.audience = audience; this.http = http;
    }
    private static String enc(String v) { return URLEncoder.encode(v, StandardCharsets.UTF_8); }
    /** A service token for one facility, kept until shortly before it ends. Null when the issuer gives none. */
    private String bearer(UUID facility) throws IOException, InterruptedException {
      if (token != null && facility.equals(tokenFacility) && Instant.now().isBefore(tokenUntil)) return token;
      token = null;
      String form = "grant_type=client_credentials&client_id=" + enc(clientId) + "&client_secret=" + enc(clientSecret) + "&audience=" + enc(audience) + "&medicuria_facility=" + facility;
      var r = http.send(HttpRequest.newBuilder(tokenEndpoint).timeout(Duration.ofSeconds(5)).header("Content-Type", "application/x-www-form-urlencoded")
          .POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
      var t = TOKEN.matcher(r.body()); var e = EXPIRES.matcher(r.body());
      if (r.statusCode() != 200 || !t.find() || !e.find()) return null;
      token = t.group(1); tokenFacility = facility; tokenUntil = Instant.now().plusSeconds(Math.max(0, Math.min(Long.parseLong(e.group(1)) - 30, 600)));
      return token;
    }
    /** The language of the hospital's profile and the time zone of its appointments, from one address that every member of the hospital may read. */
    @Override public Hospital hospital(UUID facility) throws InterruptedException {
      if (facility.equals(hospitalFacility) && Instant.now().isBefore(hospitalUntil)) return hospital;
      hospital = new Hospital(null, null); hospitalFacility = facility; hospitalUntil = Instant.now().plus(AGAIN);
      try {
        String bearer = bearer(facility);
        if (bearer == null) return hospital;
        var r = http.send(HttpRequest.newBuilder(base.resolve("/api/v1/operations/M29/facility-profile")).timeout(Duration.ofSeconds(10))
            .header("Authorization", "Bearer " + bearer).header("Accept", "application/json").build(), HttpResponse.BodyHandlers.ofString());
        if (r.statusCode() != 200) return hospital;
        var language = LANGUAGE.matcher(r.body()); var zone = ZONE.matcher(r.body());
        hospital = new Hospital(CHOSEN.matcher(r.body()).find() && language.find() ? language.group(1) : null, zone.find() ? ZoneId.of(zone.group(1)) : null);
        hospitalUntil = Instant.now().plus(KEEP);
      } catch (IOException | RuntimeException e) { LOG.log(System.Logger.Level.DEBUG, "the hospital profile was not read (" + e.getClass().getSimpleName() + ")"); }
      return hospital;
    }
    /**
     * DELIVERED also when the message id was taken before. REFUSED is for a message that would never be accepted. Everything else is UNREACHABLE and is
     * tried again.
     */
    public Answer send(Notice n, Text text, String locale) throws InterruptedException {
      try {
        String bearer = bearer(n.facility());
        if (bearer == null) return Answer.UNREACHABLE;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("recipientRef", "staff:" + n.recipient()); body.put("title", text.title()); body.put("body", text.body()); body.put("severity", "MEDIUM");
        body.put("locale", locale); body.put("commandId", n.message().toString()); body.put("link", text.link());
        var r = http.send(HttpRequest.newBuilder(base.resolve("/api/v1/operations/connectors/M37/compose")).timeout(Duration.ofSeconds(10))
            .header("Authorization", "Bearer " + bearer).header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(EmergencyAccessOverviewController.json(body))).build(), HttpResponse.BodyHandlers.ofString());
        int s = r.statusCode();
        // 409: this message id was taken before (a lost answer, then changed words): the person has the message.
        if (s == 200 || s == 201 || (s == 409 && r.body().contains("idempotency"))) return Answer.DELIVERED;
        if (s == 401) token = null;
        return s == 400 || s == 422 ? Answer.REFUSED : Answer.UNREACHABLE;
      } catch (IOException | RuntimeException e) { return Answer.UNREACHABLE; }
    }
  }

  /** Starts the sender when its settings are present; a failure never stops the sign-in service. */
  static void startFromEnvironment(java.util.function.Supplier<UUID> cell, StaffAdminController identity, CredentialStore store) {
    String base = System.getenv("MEDICURIA_SIGNIN_NOTICES_BASE_URL");
    if (base == null || base.isBlank()) { LOG.log(System.Logger.Level.INFO, "staff account notices are off: MEDICURIA_SIGNIN_NOTICES_BASE_URL is not set"); return; }
    if (!identity.configured()) { LOG.log(System.Logger.Level.WARNING, "staff account notices are off: the identity database is not configured"); return; }
    final Channel channel;
    try {
      String secret = Files.readString(Path.of(System.getenv("MEDICURIA_SIGNIN_NOTICES_CLIENT_SECRET_FILE"))).strip();
      channel = new Http(URI.create(base), URI.create(System.getenv("MEDICURIA_SIGNIN_NOTICES_TOKEN_ENDPOINT")), System.getenv("MEDICURIA_SIGNIN_NOTICES_CLIENT_ID"), secret,
          System.getenv("MEDICURIA_SIGNIN_NOTICES_AUDIENCE"), client(System.getenv("MEDICURIA_SIGNIN_NOTICES_CA_FILE")));
    } catch (Exception e) { LOG.log(System.Logger.Level.WARNING, "staff account notices are off: settings unreadable (" + e.getClass().getSimpleName() + ")"); return; }
    var sender = new StaffNoticeSender(cell, identity, () -> {
      try { return store.defaultLanguage(cell.get()); } catch (Exception e) { return "fr"; }
    }, () -> {
      try { return ZoneId.of(store.timeZone(cell.get())); } catch (Exception e) { return ZoneId.of("Africa/Douala"); }
    }, channel);
    var timer = Executors.newSingleThreadScheduledExecutor(r -> { var t = new Thread(r, "staff-notices"); t.setDaemon(true); return t; });
    timer.scheduleWithFixedDelay(() -> {
      try { sender.run(); }
      catch (InterruptedException e) { Thread.currentThread().interrupt(); }
      catch (Exception e) { LOG.log(System.Logger.Level.WARNING, "staff account notices not sent this time (" + e.getClass().getSimpleName() + ")"); }
    }, 15, 15, TimeUnit.SECONDS);
  }
  /** The hospital's own certificate authority, when its file is given; otherwise the system's. */
  static HttpClient client(String caFile) throws Exception {
    var b = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER);
    if (caFile != null && !caFile.isBlank()) {
      var keys = KeyStore.getInstance(KeyStore.getDefaultType());
      keys.load(null, null);
      int i = 0;
      try (var in = Files.newInputStream(Path.of(caFile))) { for (var cert : CertificateFactory.getInstance("X.509").generateCertificates(in)) keys.setCertificateEntry("ca" + i++, cert); }
      var trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
      trust.init(keys);
      var tls = SSLContext.getInstance("TLS");
      tls.init(null, trust.getTrustManagers(), null);
      b.sslContext(tls);
    }
    return b.build();
  }
}
