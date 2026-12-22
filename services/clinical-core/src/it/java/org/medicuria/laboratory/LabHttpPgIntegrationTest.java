package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedSessionAdmission;

/** M11 laboratory adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role. Synthetic identities and codes only. */
final class LabHttpPgIntegrationTest {
 private static final String FLAG = "MEDICURIA_CC_PG_TEST";
 private final LabFixture fx = new LabFixture();
 private final UUID maker = UUID.randomUUID(), checker = UUID.randomUUID(), clinician = UUID.randomUUID(), tech = UUID.randomUUID(), bench = UUID.randomUUID(), verifier = UUID.randomUUID(), reader = UUID.randomUUID(), elsewhere = UUID.randomUUID();
 private final UUID receivingClinician = UUID.randomUUID();
 private HttpServer server;
 private final HttpClient client = HttpClient.newHttpClient();
 private URI base;
 private static String tok(String n) { return "MEDICURIA_LAB_TEST_TOKEN_" + n + "_0123456789"; }

 private void start() throws Exception {
  Assumptions.assumeTrue(LabFixture.enabled(), FLAG);
  fx.seed();
  fx.qualifyVerifier(fx.fac, verifier);
  Map<String, UUID> actors = Map.of(tok("MAKER"), maker, tok("CHECKER"), checker, tok("CLIN"), clinician, tok("TECH"), tech, tok("BENCH"), bench, tok("VER"), verifier, tok("READ"), reader, tok("ELSE"), elsewhere, tok("RECEIVER"), receivingClinician);
  Instant now = Instant.now();
  var session = new TrustedSessionAdmission(t -> {
   UUID a = actors.get(t);
   return a == null ? Optional.empty() : Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer", "medicuria-tests", a, fx.tenant, a.equals(elsewhere) ? fx.fac2 : fx.fac, now.minusSeconds(60), now.plusSeconds(600), true, false));
  }, id -> Optional.of(new TrustedSessionAdmission.Privileges(facilityStaff(caps(id.actor())), Set.of(), true, true)), "synthetic-issuer", "medicuria-tests");
  server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
  server.createContext("/", new LabHttpHandler(new BearerAdmission(session), a -> fx.scoped(a), Clock.systemUTC(), fx.gate));
  server.start();
  base = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
 }
 private static Set<String> facilityStaff(Set<String> caps) { var all = new HashSet<>(caps); all.add(LabKernel.FACILITY); return all; }
 private Set<String> caps(UUID a) {
  if (a.equals(maker)) return Set.of("lab:config_propose", "lab:read");
  if (a.equals(checker)) return Set.of("lab:config_review", "lab:read");
  if (a.equals(clinician) || a.equals(receivingClinician)) return Set.of("lab:order", "lab:read", "lab:critical_ack");
  if (a.equals(tech) || a.equals(bench)) return Set.of("lab:specimen", "lab:result_enter", "lab:read");
  if (a.equals(verifier)) return Set.of("lab:verify", "lab:release", "lab:read");
  return Set.of("lab:read");
 }
 private HttpResponse<String> call(String method, String path, String token, String body) throws Exception {
  var b = HttpRequest.newBuilder(base.resolve("/api/v1/clinical/lab" + path));
  if (token != null) b.header("Authorization", "Bearer " + token);
  if (body == null) b.method(method, HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(), HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json, String key) {
  var m = Pattern.compile("\"" + key + "\":\"?([^\",}\\]]*)").matcher(json);
  return m.find() ? m.group(1) : null;
 }
 private static String cmd() { return "\"commandId\":\"" + UUID.randomUUID() + "\""; }
 private String post(String path, String token, String members, int expected) throws Exception {
  var r = call("POST", path, token, "{" + cmd() + (members.isEmpty() ? "" : "," + members) + "}");
  assertEquals(expected, r.statusCode(), path + " -> " + r.body());
  return r.body();
 }

 @Test void expectedResultCommandsAndOverdueQueueOverAuthenticatedHttp() throws Exception {
  start();
  try {
   fx.registerPractitioner(receivingClinician);
   fx.configure(maker,checker,"TEST",LabFixture.test("SYN-TRACE","SYN-SAMPLE"));
   UUID patient=fx.patient();
   String order=field(post("/orders",tok("CLIN"),"\"patientId\":\""+patient+"\",\"encounterId\":\""+UUID.randomUUID()+"\",\"priority\":\"ROUTINE\",\"tests\":[\"SYN-TRACE\"]",201),"id");
   String initial=call("GET","/expected-results",tok("CLIN"),null).body();
   assertTrue(initial.contains(order) && initial.contains("POLICY_REQUIRED"),initial);
   String item=field(initial,"itemId"), path="/expected-results/"+item;
   post(path+"/plan",tok("CLIN"),"\"revision\":0,\"dueAt\":\""+Instant.now()+"\",\"policyRef\":\"TEST-POLICY-V2\"",201);
   post(path+"/offer",tok("CLIN"),"\"revision\":1,\"recipientId\":\""+receivingClinician+"\"",201);
   assertEquals(403,call("GET","/expected-results/overdue",tok("READ"),null).statusCode());
   assertEquals(401,call("GET","/expected-results",null,null).statusCode());
   assertTrue(call("GET","/expected-results/overdue",tok("RECEIVER"),null).body().contains(item));
   assertTrue(call("GET","/expected-results/offered",tok("RECEIVER"),null).body().contains("\"relationship\":\"OFFERED\""));
   assertEquals("{\"items\":[]}",call("GET","/expected-results/assigned",tok("RECEIVER"),null).body());
   post(path+"/accept",tok("RECEIVER"),"\"revision\":2",201);
   post(path+"/chase",tok("RECEIVER"),"\"revision\":3,\"outcome\":\"CONTACTED_LAB\"",201);
   assertTrue(call("GET","/expected-results/overdue",tok("RECEIVER"),null).body().contains("CONTACTED_LAB"));
   assertEquals("{\"items\":[]}",call("GET","/expected-results",tok("CLIN"),null).body());
   assertEquals("{\"items\":[]}",call("GET","/expected-results/overdue/after/"+item,tok("RECEIVER"),null).body());
   post(path+"/decline",tok("RECEIVER"),"\"revision\":4",403);
  } finally { server.stop(0); }
 }

 @Test void fullLaboratoryFlowOverHttpOnRealPostgres() throws Exception {
  start();
  try {
   // configuration ships empty
   assertEquals("{\"versions\":[]}", call("GET", "/config/TEST", tok("READ"), null).body());
   assertEquals(422, call("POST", "/orders", tok("CLIN"), "{" + cmd() + ",\"patientId\":\"" + fx.patient() + "\",\"encounterId\":\"" + UUID.randomUUID() + "\",\"priority\":\"ROUTINE\",\"tests\":[\"SYN-T1\"]}").statusCode(), "empty configuration refuses");
   String cfg = field(post("/config/TEST", tok("MAKER"), "\"testCode\":\"SYN-T1\",\"display\":\"Synthetic test\",\"requiredAnalytes\":[\"SYN-A1\"],\"terminologySystem\":\"urn:synthetic:terminology\",\"terminologyCode\":\"SYN-1\",\"specimenTypeCode\":\"SYN-SPECIMEN\",\"sourceRef\":\"SYNTHETIC-SOURCE-0001\"", 201), "id");
   post("/config/versions/" + cfg + "/review", tok("MAKER"), "\"decision\":\"ACTIVATE\"", 403);
   post("/config/versions/" + cfg + "/review", tok("CHECKER"), "\"decision\":\"ACTIVATE\"", 201);
   UUID patient = fx.patient();
   String orderBody = "{" + cmd() + ",\"patientId\":\"" + patient + "\",\"encounterId\":\"" + UUID.randomUUID() + "\",\"priority\":\"ROUTINE\",\"tests\":[\"SYN-T1\"]}";
   var created = call("POST", "/orders", tok("CLIN"), orderBody);
   assertEquals(201, created.statusCode(), created.body());
   assertEquals(200, call("POST", "/orders", tok("CLIN"), orderBody).statusCode(), "replay of the same command");
   assertTrue(call("POST", "/orders", tok("CLIN"), orderBody).body().contains("\"replay\":true"));
   String order = field(created.body(), "id");
   post("/orders/" + order + "/accept", tok("TECH"), "", 201);
   var detail = call("GET", "/orders/" + order, tok("READ"), null);
   assertEquals(200, detail.statusCode());
   assertTrue(detail.body().contains("\"status\":\"ACCEPTED\"") && detail.body().contains("AWAITING_COLLECTION"), detail.body());
   String specimen = field(detail.body().substring(detail.body().indexOf("\"specimens\"")), "specimenId"), accession = field(detail.body(), "accessionNo");
   // patient call (V483): recorded with its outcome, shown on the order, refused without the collection capability or with an unknown outcome
   post("/orders/" + order + "/call", tok("TECH"), "\"callOutcome\":\"CALLED\"", 201);
   post("/orders/" + order + "/call", tok("TECH"), "\"callOutcome\":\"SHOUTED\"", 422);
   post("/orders/" + order + "/call", tok("READ"), "\"callOutcome\":\"CALLED\"", 403);
   assertTrue(call("GET", "/orders/" + order, tok("READ"), null).body().contains("\"lastCallOutcome\":\"CALLED\""));
   post("/specimens/" + specimen + "/collect", tok("TECH"), "\"identifiersVerified\":[\"NAME\",\"BIRTH_DATE\"],\"labelReadback\":\"LABAAAAAAAAAA\",\"containerCode\":\"SYN-CONTAINER\",\"collectedAt\":\"" + Instant.now() + "\"", 422);
   post("/specimens/" + specimen + "/collect", tok("TECH"), "\"identifiersVerified\":[\"NAME\",\"BIRTH_DATE\"],\"labelReadback\":\"" + accession + "\",\"containerCode\":\"SYN-CONTAINER\",\"collectedAt\":\"" + Instant.now() + "\"", 201);
   // the hospital asks for a second person (lab.samePersonMayReceive off): the collector's own receipt is refused; a second technician receives
   fx.onePerson(UUID.randomUUID(), false, null);
   assertEquals(409, call("POST", "/specimens/" + specimen + "/receive", tok("TECH"), "{" + cmd() + ",\"labelReadback\":\"" + accession + "\",\"conditionAcceptable\":true}").statusCode(), "the collector cannot receive");
   post("/specimens/" + specimen + "/receive", tok("BENCH"), "\"labelReadback\":\"" + accession + "\",\"conditionAcceptable\":true", 201);
   assertEquals(409, call("POST", "/specimens/" + specimen + "/receive", tok("BENCH"), "{" + cmd() + ",\"labelReadback\":\"" + accession + "\",\"conditionAcceptable\":true}").statusCode(), "second receipt loses");
   assertTrue(call("GET", "/worklist", tok("READ"), null).body().contains(accession));
   String entry = "\"testCode\":\"SYN-T1\",\"analyteCode\":\"SYN-A1\",\"valueKind\":\"QUANTITY\",\"value\":\"5.0\",\"unit\":\"SYN-U\",\"observedAt\":\"" + Instant.now().minusSeconds(2) + "\"";
   String result = field(post("/specimens/" + specimen + "/results", tok("TECH"), entry, 201), "id");
   var listed = call("GET", "/orders/" + order + "/results", tok("READ"), null).body();
   assertTrue(listed.contains("\"interpretation\":\"NOT_EVALUATED\"") && listed.contains("\"deltaCheck\":\"NOT_CONFIGURED\""), listed);
   // the first results of several orders in one read (the home's short lists): one row per order that has a result, nothing for an unknown order, 20 at most
   var first = call("GET", "/results/first/" + order + "," + UUID.randomUUID(), tok("READ"), null);
   assertEquals(200, first.statusCode(), first.body());
   assertTrue(first.body().contains(order) && first.body().contains(result) && first.body().contains("\"unit\":\"SYN-U\""), first.body());
   assertEquals(1, first.body().split("\"orderId\"", -1).length - 1, first.body());
   assertEquals(422, call("GET", "/results/first/" + String.join(",", java.util.stream.Stream.generate(() -> UUID.randomUUID().toString()).limit(19).toList()) + "," + "-".repeat(36), tok("READ"), null).statusCode(), "not an id");
   post("/results/" + result + "/verifications", tok("TECH"), "\"decision\":\"VERIFIED\"", 403);
   post("/results/" + result + "/verifications", tok("VER"), "\"decision\":\"VERIFIED\"", 201);
   post("/results/" + result + "/verifications", tok("VER"), "\"decision\":\"VERIFIED\"", 409);
   String report = field(post("/orders/" + order + "/report", tok("VER"), "", 201), "id");
   assertTrue(call("GET", "/orders/" + order + "/reports", tok("READ"), null).body().contains(report));
   assertEquals(0L, count("SELECT count(*) FROM lab_command_audit WHERE tenant_id=? AND authorization_ref <> ?", fx.tenant, AUTH_REF));
   assertTrue(count("SELECT count(*) FROM lab_command_audit WHERE tenant_id=?", fx.tenant) >= 9);
  } finally { server.stop(0); }
 }

 @Test void disabledUntilBothFlagsAreSetAndNothingIsWrittenMeanwhile() throws Exception {
  start();
  try {
   fx.env.clear();
   for (String[] c : new String[][]{{"GET", "/config/TEST"}, {"GET", "/orders"}, {"GET", "/worklist"}, {"GET", "/critical/open"}})
    for (String t : new String[]{tok("CLIN"), null, "MEDICURIA_BAD_TOKEN_0123456789"}) {
     var r = call(c[0], c[1], t, null);
     assertEquals(503, r.statusCode(), c[1]);
     assertTrue(r.body().contains("module_not_authorized"), r.body());
    }
   String order = "{" + cmd() + ",\"patientId\":\"" + UUID.randomUUID() + "\",\"encounterId\":\"" + UUID.randomUUID() + "\",\"priority\":\"ROUTINE\",\"tests\":[\"SYN-T1\"]}";
   assertEquals(503, call("POST", "/orders", tok("CLIN"), order).statusCode());
   fx.env.put(LabModuleGate.ENABLED_ENV, "true");
   assertEquals(503, call("GET", "/orders", tok("CLIN"), null).statusCode(), "the flag alone is not enough");
   fx.env.clear();
   fx.env.put(LabModuleGate.AUTHORIZATION_REF_ENV, AUTH_REF);
   assertEquals(503, call("GET", "/orders", tok("CLIN"), null).statusCode(), "the reference alone is not enough");
   fx.env.put(LabModuleGate.ENABLED_ENV, "yes");
   assertEquals(503, call("GET", "/orders", tok("CLIN"), null).statusCode(), "only the literal true enables");
   fx.env.put(LabModuleGate.ENABLED_ENV, "true");
   fx.env.put(LabModuleGate.AUTHORIZATION_REF_ENV, "short");
   assertEquals(503, call("GET", "/orders", tok("CLIN"), null).statusCode(), "a malformed reference does not authorise");
   fx.env.put(LabModuleGate.AUTHORIZATION_REF_ENV, AUTH_REF);
   assertEquals(200, call("GET", "/orders", tok("CLIN"), null).statusCode(), "both set: open");
   assertEquals(404, call("GET", "/nothing-here", tok("CLIN"), null).statusCode());
   assertEquals(0L, count("SELECT count(*) FROM lab_orders WHERE tenant_id=?", fx.tenant));
  } finally { server.stop(0); }
 }

 @Test void theBoundaryFailsClosedIdorAndReplayNegatives() throws Exception {
  start();
  try {
   fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
   UUID patient = fx.patient();
   String orderBody = "{" + cmd() + ",\"patientId\":\"" + patient + "\",\"encounterId\":\"" + UUID.randomUUID() + "\",\"priority\":\"ROUTINE\",\"tests\":[\"SYN-T1\"]}";
   assertEquals(401, call("GET", "/orders", null, null).statusCode());
   assertEquals(401, call("GET", "/orders", tok("NOBODY"), null).statusCode());
   assertEquals(401, call("POST", "/orders", tok("NOBODY"), orderBody).statusCode());
   var forged = HttpRequest.newBuilder(base.resolve("/api/v1/clinical/lab/orders")).header("Authorization", "Bearer " + tok("CLIN")).header("X-Tenant-Id", UUID.randomUUID().toString()).GET().build();
   assertEquals(400, client.send(forged, HttpResponse.BodyHandlers.ofString()).statusCode(), "forged tenant header");
   for (String h : List.of("X-Facility-Id", "X-Actor-Id", "X-Role", "X-Capabilities"))
    assertEquals(400, client.send(HttpRequest.newBuilder(base.resolve("/api/v1/clinical/lab/orders")).header("Authorization", "Bearer " + tok("CLIN")).header(h, "x").GET().build(), HttpResponse.BodyHandlers.ofString()).statusCode(), h);
   assertEquals(403, call("POST", "/orders", tok("READ"), orderBody).statusCode(), "wrong role");
   assertEquals(403, call("POST", "/orders", tok("TECH"), orderBody).statusCode(), "wrong role");
   for (String extra : List.of("\"tenantId\":\"" + fx.tenant + "\"", "\"facilityId\":\"" + fx.fac + "\"", "\"orderingClinicianId\":\"" + UUID.randomUUID() + "\"", "\"status\":\"VERIFIED\"", "\"interpretation\":\"WITHIN_REFERENCE\""))
    assertEquals(400, call("POST", "/orders", tok("CLIN"), orderBody.replace("}", "," + extra + "}")).statusCode(), extra);
   assertEquals(400, call("POST", "/orders", tok("CLIN"), "{" + cmd() + "}").statusCode(), "missing members");
   assertEquals(400, call("POST", "/orders", tok("CLIN"), orderBody.replace("\"priority\":\"ROUTINE\"", "\"priority\":\"ROUTINE\",\"priority\":\"STAT\"")).statusCode(), "duplicate member");
   assertEquals(400, call("POST", "/orders", tok("CLIN"), "{" + "x".repeat(9000) + "}").statusCode(), "oversized");
   assertEquals(422, call("POST", "/orders", tok("CLIN"), orderBody.replace("ROUTINE", "WHENEVER")).statusCode(), "closed priority set");
   assertEquals(404, call("GET", "/orders?x=1", tok("CLIN"), null).statusCode(), "no query parameters");
   assertEquals(405, call("DELETE", "/orders", tok("CLIN"), null).statusCode());
   assertEquals(404, call("GET", "/orders/not-a-uuid", tok("CLIN"), null).statusCode());
   var wrongType = HttpRequest.newBuilder(base.resolve("/api/v1/clinical/lab/orders")).header("Authorization", "Bearer " + tok("CLIN")).header("Content-Type", "text/plain").POST(HttpRequest.BodyPublishers.ofString(orderBody)).build();
   assertEquals(415, client.send(wrongType, HttpResponse.BodyHandlers.ofString()).statusCode());
   // a patient that does not exist in scope
   assertEquals(404, call("POST", "/orders", tok("CLIN"), orderBody.replace(patient.toString(), UUID.randomUUID().toString())).statusCode());
   var ok = call("POST", "/orders", tok("CLIN"), orderBody);
   assertEquals(201, ok.statusCode(), ok.body());
   String order = field(ok.body(), "id");
   // another facility sees nothing and changes nothing (IDOR)
   assertEquals(404, call("GET", "/orders/" + order, tok("ELSE"), null).statusCode());
   assertEquals(403, call("POST", "/orders/" + order + "/accept", tok("ELSE"), "{" + cmd() + "}").statusCode(), "no capability (IDOR by capability holders is covered at service level)");
   assertTrue(call("GET", "/orders", tok("ELSE"), null).body().contains("\"orders\":[]"));
   // the same command id with a different body is refused, not silently replayed
   String reused = "{\"commandId\":\"" + UUID.randomUUID() + "\",\"reasonCode\":\"SYN_CANCEL\"}";
   assertEquals(201, call("POST", "/orders/" + order + "/cancel", tok("CLIN"), reused).statusCode());
   assertEquals(200, call("POST", "/orders/" + order + "/cancel", tok("CLIN"), reused).statusCode());
   assertEquals(409, call("POST", "/orders/" + order + "/accept", tok("TECH"), reused.replace(",\"reasonCode\":\"SYN_CANCEL\"", "")).statusCode(), "command id reuse across operations");
   assertEquals(1L, count("SELECT count(*) FROM lab_orders WHERE tenant_id=?", fx.tenant), "only the one legitimate order exists");
  } finally { server.stop(0); }
 }
}
