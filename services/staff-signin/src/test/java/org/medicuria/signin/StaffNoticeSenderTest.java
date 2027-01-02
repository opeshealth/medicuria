package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/** The words of a notice and the call to the notification service, against a small local server. Invented names only. */
class StaffNoticeSenderTest {
  static final UUID MESSAGE = UUID.randomUUID(), ACCOUNT = UUID.randomUUID(), PERSON = UUID.randomUUID();
  static StaffNoticeSender.Notice notice(String kind, int count, String approver, String request, String outcome, String reason) {
    return new StaffNoticeSender.Notice(MESSAGE, UUID.randomUUID(), PERSON, kind, ACCOUNT, count, approver, request, outcome, "Awa Essai", "Paul Test", "Maternité", "Nurse", "Infirmier(ère)", reason);
  }

  @Test void theApproverReadsWhoAsksForWhomWhichJobAndWhere() {
    var fr = StaffNoticeSender.text(notice("REQUEST", 1, "HUMAN_RESOURCES", "ACCOUNT", null, null), true);
    assertEquals("Compte du personnel à approuver : Awa Essai", fr.title());
    assertEquals("Paul Test demande votre approbation pour Awa Essai.\nFonction : Infirmier(ère)\nService : Maternité", fr.body());
    assertEquals("/workforce/hr/accounts/" + ACCOUNT, fr.link());
    assertEquals("/workforce/hr/accounts", StaffNoticeSender.text(notice("REQUEST", 129, "HUMAN_RESOURCES", "ACCOUNT", null, null), false).link());
    assertEquals("129 staff accounts to approve", StaffNoticeSender.text(notice("REQUEST", 129, "HUMAN_RESOURCES", "ACCOUNT", null, null), false).title());
    assertEquals("/workforce/access/workforce-accounts", StaffNoticeSender.text(notice("REQUEST", 1, "SECOND_ADMINISTRATOR", "JOB", null, null), false).link());
    assertTrue(StaffNoticeSender.text(notice("DECISION", 1, "HUMAN_RESOURCES", "ACCOUNT", "REFUSED", "Contrat non signé"), true).body().endsWith("Motif : Contrat non signé"));
  }

  @Test void humanResourcesReadWhoEndedWhichJobAndWhy() {
    var en = StaffNoticeSender.text(notice("ENDED", 1, "HUMAN_RESOURCES", "JOB", "ENDED", "Moved to another ward"), false);
    assertEquals("Job ended: Awa Essai", en.title());
    assertEquals("Paul Test ended a job of Awa Essai.\nJob: Nurse\nDepartment: Maternité\nReason: Moved to another ward", en.body());
    assertEquals("/workforce/hr/accounts/" + ACCOUNT, en.link());
    var fr = StaffNoticeSender.text(notice("ENDED", 1, "HUMAN_RESOURCES", "JOB", "ENDED", "Mutation"), true);
    assertEquals("Fonction terminée : Awa Essai", fr.title());
    assertTrue(fr.body().startsWith("Paul Test a mis fin à une fonction de Awa Essai.") && fr.body().endsWith("Motif : Mutation"));
  }

  @Test void theReviewerReadsWhoUsedTheEmergencyAccessAndByWhenToReviewIt() {
    var zone = java.time.ZoneId.of("Africa/Douala");
    java.util.function.BiFunction<String, Integer, StaffNoticeSender.Notice> of = (stage, count) -> new StaffNoticeSender.Notice(MESSAGE, UUID.randomUUID(), PERSON, "EMERGENCY_REVIEW", null, count, null, stage, null, "Awa Essai",
        null, null, null, null, null, java.time.Instant.parse("2026-12-23T15:00:00Z"));
    var en = StaffNoticeSender.text(of.apply("DUE", 1), false, zone);
    assertEquals("Emergency access to review", en.title());
    assertEquals("The emergency access used by Awa Essai has ended and waits for your review.\nReview it by: 23/12/2026 16:00", en.body());
    assertEquals("/workforce/access/emergency-access-review", en.link());
    assertEquals("Examen d’un accès d’urgence en retard", StaffNoticeSender.text(of.apply("LATE", 1), true, zone).title());
    assertEquals("3 accès d’urgence à examiner", StaffNoticeSender.text(of.apply("DUE", 3), true, zone).title());
  }

  @Test void theAdministratorReadsThatItIsTimeToReviewAllAccess() {
    java.util.function.Function<String, StaffNoticeSender.Notice> of = months -> new StaffNoticeSender.Notice(MESSAGE, UUID.randomUUID(), PERSON, "ACCESS_REVIEW", null, 1, null, "DUE", null, null,
        null, null, null, null, months);
    var fr = StaffNoticeSender.text(of.apply("6"), true, java.time.ZoneOffset.UTC);
    assertEquals("Il est temps de revoir tous les accès", fr.title());
    assertTrue(fr.body().startsWith("Tous les accès sont revus tous les 6 mois."), fr.body());
    assertEquals("/workforce/access/access-reviews-and-revocation", fr.link());
    assertTrue(StaffNoticeSender.text(of.apply("1"), false, java.time.ZoneOffset.UTC).body().startsWith("All access is reviewed every month."));
  }

  @Test void oneMessageIsSentWithItsOwnIdAndEveryFailureIsTriedAgain() throws Exception {
    var status = new AtomicInteger(201); var tokens = new AtomicInteger(); List<String> bodies = Collections.synchronizedList(new ArrayList<>());
    var web = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    web.createContext("/token", x -> {
      tokens.incrementAndGet();
      String form = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
      byte[] out = "{\"access_token\":\"aaa.bbb.ccc\",\"expires_in\":300}".getBytes(StandardCharsets.UTF_8);
      x.sendResponseHeaders(form.contains("client_secret=test%2Bvalue") ? 200 : 401, out.length); x.getResponseBody().write(out); x.close();
    });
    web.createContext("/api/v1/operations/connectors/M37/compose", x -> {
      bodies.add(x.getRequestHeaders().getFirst("Authorization") + " " + new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
      byte[] out = "{\"error\":\"idempotency_result_superseded\"}".getBytes(StandardCharsets.UTF_8);
      x.sendResponseHeaders(status.get(), out.length); x.getResponseBody().write(out); x.close();
    });
    web.start();
    try {
      URI base = URI.create("http://127.0.0.1:" + web.getAddress().getPort());
      var channel = new StaffNoticeSender.Http(base, base.resolve("/token"), "client", "test+value", "ops", HttpClient.newHttpClient());
      var n = notice("REQUEST", 1, "HUMAN_RESOURCES", "ACCOUNT", null, null); var t = StaffNoticeSender.text(n, true);
      assertEquals(StaffNoticeSender.Answer.DELIVERED, channel.send(n, t, "fr"));
      String sent = bodies.get(0);
      assertTrue(sent.startsWith("Bearer aaa.bbb.ccc ") && sent.contains("\"staff:" + PERSON + "\"") && sent.contains(MESSAGE.toString()) && sent.contains("/workforce/hr/accounts/" + ACCOUNT) && sent.contains("Maternité"), sent);
      Map<Integer, StaffNoticeSender.Answer> want = new LinkedHashMap<>();
      want.put(409, StaffNoticeSender.Answer.DELIVERED); want.put(422, StaffNoticeSender.Answer.REFUSED); want.put(403, StaffNoticeSender.Answer.UNREACHABLE); want.put(503, StaffNoticeSender.Answer.UNREACHABLE);
      for (var e : want.entrySet()) { status.set(e.getKey()); assertEquals(e.getValue(), channel.send(n, t, "fr"), "answer " + e.getKey()); }
      assertEquals(1, tokens.get(), "the token is kept while it is valid");
      var wrong = new StaffNoticeSender.Http(base, base.resolve("/token"), "client", "other", "ops", HttpClient.newHttpClient());
      assertEquals(StaffNoticeSender.Answer.UNREACHABLE, wrong.send(n, t, "fr"));
    } finally { web.stop(0); }
    assertEquals(StaffNoticeSender.Answer.UNREACHABLE, new StaffNoticeSender.Http(URI.create("http://127.0.0.1:1"), URI.create("http://127.0.0.1:1/token"), "c", "s", "a", HttpClient.newHttpClient())
        .send(notice("REQUEST", 1, "HUMAN_RESOURCES", "ACCOUNT", null, null), new StaffNoticeSender.Text("t", "b", "/workforce/hr/accounts"), "fr"));
  }

  /** Language and time zone belong to the hospital profile and the appointments; the stored values stand in only when those cannot be read. */
  @Test void theLanguageAndTheTimeZoneComeFromTheirOwners() throws Exception {
    var status = new AtomicInteger(200); var asked = new AtomicInteger();
    var body = new java.util.concurrent.atomic.AtomicReference<>("{\"configured\":true,\"values\":{\"address\":\"\\\"defaultLanguage\\\":\\\"fr\\\"\",\"defaultLanguage\":\"en\"},\"timeZone\":\"Africa/Lagos\"}");
    var web = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    web.createContext("/token", x -> {
      byte[] out = "{\"access_token\":\"aaa.bbb.ccc\",\"expires_in\":300}".getBytes(StandardCharsets.UTF_8);
      x.sendResponseHeaders(200, out.length); x.getResponseBody().write(out); x.close();
    });
    web.createContext("/api/v1/operations/M29/facility-profile", x -> {
      asked.incrementAndGet();
      byte[] out = body.get().getBytes(StandardCharsets.UTF_8);
      x.sendResponseHeaders(status.get(), out.length); x.getResponseBody().write(out); x.close();
    });
    web.start();
    try {
      URI base = URI.create("http://127.0.0.1:" + web.getAddress().getPort()); UUID facility = UUID.randomUUID();
      java.util.function.Supplier<StaffNoticeSender.Http> fresh = () -> new StaffNoticeSender.Http(base, base.resolve("/token"), "c", "s", "ops", HttpClient.newHttpClient());
      var channel = fresh.get(); var chosen = new StaffNoticeSender.Hospital("en", java.time.ZoneId.of("Africa/Lagos"));
      assertEquals(chosen, channel.hospital(facility)); assertEquals(chosen, channel.hospital(facility));
      assertEquals(1, asked.get(), "not read for every message");
      body.set("{\"configured\":false,\"values\":{\"defaultLanguage\":\"en\"},\"timeZone\":null}");
      assertEquals(new StaffNoticeSender.Hospital(null, null), fresh.get().hospital(facility), "a profile nobody filled in chose nothing");
      status.set(403);
      assertEquals(new StaffNoticeSender.Hospital(null, null), fresh.get().hospital(facility));
    } finally { web.stop(0); }
  }

  /** More access for some days: the approver opens the list of access requests, the administrator who asked reads the answer. */
  @Test void anAccessRequestIsAskedForAndAnsweredInWords() {
    var ask = StaffNoticeSender.text(notice("REQUEST", 1, "HUMAN_RESOURCES", "ACCESS", null, "Covers the night shift"), false);
    assertEquals("Access request to approve: Awa Essai", ask.title());
    assertEquals("Paul Test asks for your approval.\nReason: Covers the night shift", ask.body());
    assertEquals("/workforce/hr/list/access", ask.link());
    // The answer, and a request a second administrator decides, open that request and not Onboarding, by a link that M37 takes (OperationWorkflow.staffPage).
    String request = "/workforce/access/account-onboarding-and-verification?record=" + ACCOUNT;
    assertEquals(request, StaffNoticeSender.text(notice("DECISION", 1, "HUMAN_RESOURCES", "ACCESS", "APPROVED", null), false).link());
    assertEquals(request, StaffNoticeSender.text(notice("REQUEST", 1, "SECOND_ADMINISTRATOR", "ACCESS", null, null), false).link());
    assertEquals("Demande d’accès : demande approuvée, Awa Essai", StaffNoticeSender.text(notice("DECISION", 1, "HUMAN_RESOURCES", "ACCESS", "APPROVED", null), true).title());
  }

  /** An account to open again or a changed job (access_decisions_v1.sql): who asks, who is concerned, and the answer with its reason. */
  @Test void aChangeOfAnAccountIsAskedForAndAnsweredInWords() {
    var ask = StaffNoticeSender.text(notice("REQUEST", 1, "HUMAN_RESOURCES", "REACTIVATE", null, "Back from leave"), false);
    assertEquals("Reactivation to approve: Awa Essai", ask.title());
    assertEquals("Paul Test asks for your approval.\nReason: Back from leave", ask.body());
    assertEquals("/workforce/hr/accounts", ask.link());
    var no = StaffNoticeSender.text(notice("DECISION", 1, "HUMAN_RESOURCES", "CHANGE_JOB", "REFUSED", "Contrat non signé"), true);
    assertEquals("Changement de fonction ou de service : demande refusée, Awa Essai", no.title());
    assertEquals("Paul Test a répondu.\nMotif : Contrat non signé", no.body());
    assertEquals("Reactivation: 3 requests to approve", StaffNoticeSender.text(notice("REQUEST", 3, "SECOND_ADMINISTRATOR", "REACTIVATE", null, null), false).title());
  }

  @Test void whoStandsInForTheDirectorReadsTheDaysAndTheDecisions() {
    java.util.function.Function<String, StaffNoticeSender.Notice> of = outcome -> new StaffNoticeSender.Notice(MESSAGE, UUID.randomUUID(), PERSON, "DECISION", ACCOUNT, 1, null, "STAND_IN", outcome, "Awa Essai", "Paul Test",
        "02/01/2027 - 09/01/2027", "Leave, Purchases", "Congés, Achats", "Synthetic absence");
    var own = StaffNoticeSender.text(of.apply("NAMED"), false);
    assertEquals("You stand in for the director", own.title());
    assertTrue(own.body().contains("From - to: 02/01/2027 - 09/01/2027\nDecisions: Leave, Purchases\nReason: Synthetic absence"), own.body());
    assertEquals("Awa Essai remplace le directeur", StaffNoticeSender.text(of.apply("NAMED_OTHER"), true).title());
    assertEquals("Vous ne remplacez plus le directeur", StaffNoticeSender.text(of.apply("ENDED"), true).title());
    assertEquals("Stand-in for the director to confirm: Awa Essai", StaffNoticeSender.text(of.apply("ASKED_OTHER"), false).title());
  }
}
