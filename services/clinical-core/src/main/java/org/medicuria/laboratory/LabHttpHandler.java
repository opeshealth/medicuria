package org.medicuria.laboratory;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 laboratory HTTP adapter. GATED BUILD (Issue #71): disabled by default. Every route answers 503 {@code module_not_authorized} unless BOTH
 * {@code MEDICURIA_M11_ENABLED=true} and {@code MEDICURIA_M11_AUTHORIZATION_REF} are configured (see {@link LabModuleGate}); the check runs before
 * authentication and before any body is read. Opt-in: production OIDC/DB wiring is the integration lead's, as for the other clinical-core adapters.
 * Scope (tenant, facility, actor, capabilities) comes only from the verified bearer; tenant/facility/actor/role headers and any scope field in a body are refused.
 * Bodies are closed JSON (unknown or duplicate members refused), at most 8 KiB, UTF-8 verified. Authority API families (Architecture v2.1): POST orders
 * (event lab.order.requested), POST results/{id}/verifications (lab.result.verified), POST results/{id}/amendments (lab.result.amended).
 * Base path: /api/v1/clinical/lab
 */
public final class LabHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 static final String U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 static final String BASE = "/api/v1/clinical/lab";
 private static final int MAX_BODY = 8192;

 private record Out(int status, Object body) {}
 private record Ctx(TrustedAccessContext a, Matcher m, Map<String, Object> body, Instant now, LabKernel k) {
  UUID id(int g) { return UUID.fromString(m.group(g)); }
 }
 private interface Op { Out run(Ctx x); }
 private record Route(String method, Pattern pattern, Set<String> required, Set<String> optional, Op op) {}

 private final BearerAdmission bearer;
 private final ScopedConnections connections;
 private final Clock clock;
 private final LabModuleGate gate;
 private final List<Route> routes = new ArrayList<>();

 public LabHttpHandler(BearerAdmission bearer, ScopedConnections connections, Clock clock, LabModuleGate gate) {
  this.bearer = Objects.requireNonNull(bearer);
  this.connections = Objects.requireNonNull(connections);
  this.clock = Objects.requireNonNull(clock);
  this.gate = Objects.requireNonNull(gate);
  define();
 }

 // ------------------------------------------------------------------ what the composition root adds (both optional, set once at start-up)
 /** Age and sex of patients the caller may already see, by patient; the root answers it from the patient module, so no laboratory code reads those tables. */
 @FunctionalInterface public interface PatientFacts { Map<UUID, Map<String, Object>> of(TrustedAccessContext a, Set<UUID> patients, Instant now); }
 private volatile java.util.function.Function<TrustedAccessContext, java.time.ZoneId> zone = a -> java.time.ZoneOffset.UTC;
 private volatile PatientFacts facts;
 /** The hospital's time zone decides which day it is in the reports, tiles and control summary. Without it they count UTC days, as before. */
 public LabHttpHandler inZone(java.util.function.Function<TrustedAccessContext, java.time.ZoneId> facilityZone) { this.zone = Objects.requireNonNull(facilityZone); return this; }
 public LabHttpHandler withPatientFacts(PatientFacts source) { this.facts = Objects.requireNonNull(source); return this; }
 private volatile org.medicuria.workflowrules.ServicePayment.Billing billing = org.medicuria.workflowrules.ServicePayment.UNCONFIGURED;
 /** Billing's answer whether the ordered tests are paid (V1249). Without it no sample waits for a payment. */
 public LabHttpHandler withServicePayment(org.medicuria.workflowrules.ServicePayment.Billing source) { this.billing = Objects.requireNonNull(source); return this; }
 private volatile LabSettingsService.JobHolders jobHolders;
 /** Who holds which job, from the identity database (any_job_held). Without it a list of validating jobs that nobody holds cannot be refused. */
 public LabHttpHandler withJobHolders(LabSettingsService.JobHolders source) { this.jobHolders = Objects.requireNonNull(source); return this; }
 private java.time.ZoneId zone(Ctx x) { return zone.apply(x.a()); }
 /** Adds administrativeSex, ageYears and ageEstimated to rows that name a patient. The rows were already limited to the caller's patients; without a source they stay as they are. */
 private List<Map<String, Object>> people(Ctx x, List<Map<String, Object>> rows) {
  PatientFacts source = facts;
  if (source == null || rows.isEmpty()) return rows;
  Set<UUID> patients = new HashSet<>();
  for (var row : rows) if (row.get("patientId") != null) patients.add(UUID.fromString(String.valueOf(row.get("patientId"))));
  var found = source.of(x.a(), patients, x.now());
  for (var row : rows) { var p = row.get("patientId") == null ? null : found.get(UUID.fromString(String.valueOf(row.get("patientId")))); if (p != null) row.putAll(p); }
  return rows;
 }
 @SuppressWarnings("unchecked") private Out orders(Ctx x, String status, UUID patient) {
  var page = new LabOrderService(x.k()).listOrdersPage(x.a(), status, patient);
  people(x, (List<Map<String, Object>>) page.get("orders"));
  new LabOrderService(x.k(), billing).putPayment(x.a(), (List<Map<String, Object>>) page.get("orders"));
  return new Out(200, page);
 }
 private static Instant optInstant(Map<String, Object> b, String k) { return b.get(k) == null ? null : instant(b, k); }
 private static int version(Map<String, Object> b) { Integer v = optInt(b, "expectedVersion"); if (v == null) throw new IllegalArgumentException("expectedVersion"); return v; }

 // ------------------------------------------------------------------ body helpers
 private static UUID uuid(Object v) { if (!(v instanceof String s) || !s.matches(U)) throw new IllegalArgumentException("uuid"); return UUID.fromString(s); }
 private static UUID optUuid(Map<String, Object> b, String k) { return b.get(k) == null ? null : uuid(b.get(k)); }
 private static String text(Map<String, Object> b, String k) { if (!(b.get(k) instanceof String s)) throw new IllegalArgumentException(k); return s; }
 private static String optText(Map<String, Object> b, String k) { Object v = b.get(k); if (v == null) return null; if (!(v instanceof String s)) throw new IllegalArgumentException(k); return s; }
 /** lab.manualEntryWhenQcFailed: one of its three words. The second person who finishes a wish sends what every check sends, true for the loose value: here ALLOWED. */
 private static String manualQc(Map<String, Object> b) { return Boolean.TRUE.equals(b.get("manualEntryWhenQcFailed")) ? "ALLOWED" : optText(b, "manualEntryWhenQcFailed"); }
 private static boolean bool(Map<String, Object> b, String k) { if (!(b.get(k) instanceof Boolean v)) throw new IllegalArgumentException(k); return v; }
 private static Boolean optBool(Map<String, Object> b, String k) { return b.get(k) == null ? null : (Boolean) bool(b, k); }
 private static Integer optInt(Map<String, Object> b, String k) {
  Object v = b.get(k);
  if (v == null) return null;
  if (!(v instanceof Long l) || l < 0 || l > Integer.MAX_VALUE) throw new IllegalArgumentException(k);
  return (int) (long) l;
 }
 @SuppressWarnings("unchecked") private static List<String> list(Map<String, Object> b, String k) { if (!(b.get(k) instanceof List<?> l)) throw new IllegalArgumentException(k); return (List<String>) l; }
 private static Instant instant(Map<String, Object> b, String k) { try { return Instant.parse(text(b, k)); } catch (java.time.DateTimeException e) { throw new IllegalArgumentException(k); } }
 private static UUID command(Map<String, Object> b) { return uuid(b.get("commandId")); }
 private static Set<String> s(String... v) { return Set.of(v); }
 private static LabResultService.Entry entry(Map<String, Object> b) {
  return new LabResultService.Entry(text(b, "testCode"), text(b, "analyteCode"), text(b, "valueKind"), text(b, "value"), optText(b, "unit"), optText(b, "methodCode"), instant(b, "observedAt"), optText(b, "analyzerCode"), optText(b, "paperSheet"), optText(b, "manualQcReason"));
 }
 private static LabReportService.Lineage lineage(Map<String, Object> b) {
  return new LabReportService.Lineage(optUuid(b, "m31DocumentId"), optInt(b, "m31DocumentVersion"), optText(b, "m31ContentDigest"));
 }
 private static Out created(Result r) { return new Out(r.replayed() ? 200 : 201, Map.of("id", r.id().toString(), "replay", r.replayed())); }
 private record Result(UUID id, boolean replayed) {}
 private static Result res(LabKernel.Result r) { return new Result(r.id(), r.replayed()); }

 private void get(String path, Op op) { routes.add(new Route("GET", Pattern.compile("^" + BASE + path + "$"), Set.of(), Set.of(), op)); }
 private void post(String path, Set<String> required, Set<String> optional, Op op) {
  Set<String> req = new HashSet<>(required);
  req.add("commandId");
  routes.add(new Route("POST", Pattern.compile("^" + BASE + path + "$"), req, optional, op));
 }

 private static Out expectedWork(Ctx x, LabExpectedResultService.View view, UUID after) {
  var items = new LabExpectedResultService(x.k()).worklist(x.a(), x.now(), view, after);
  return new Out(200, Map.of("items", items));
 }
 private static Out expectedChange(Ctx x, LabExpectedResultService.Action action) {
  var b = x.body();
  Integer revision = optInt(b, "revision");
  if (revision == null) throw new IllegalArgumentException("revision");
  var change = new LabExpectedResultService.Change(action, revision, optUuid(b,"recipientId"),
   b.containsKey("dueAt") ? instant(b,"dueAt") : null, optText(b,"policyRef"), optText(b,"outcome"));
  return created(res(new LabExpectedResultService(x.k()).change(x.a(), command(b), x.id(1), change, x.now())));
 }

 /** The table of routes: address, required and optional fields, service call. Being in this table gives no right: each service checks the caller itself. */
 private void define() {
  // ---- governed configuration (ships empty)
  get("/config/([A-Z_]{4,30})", x -> new Out(200, Map.of("versions", new LabConfigService(x.k()).list(x.a(), x.m().group(1)))));
  Set<String> cfgOpt = s("testCode", "analyteCode", "unit", "reasonCode", "display", "terminologySystem", "terminologyCode", "specimenTypeCode", "lowerBound", "upperBound", "timerSeconds", "escalateToRoleCode", "requiredAnalytes", "sectionCode", "readyInMinutes", "containerText", "volumeMl", "collectionNote", "appliesToSex", "ageFromDays", "ageToDays", "includesLower", "includesUpper");
  post("/config/([A-Z_]{4,30})", s("sourceRef"), cfgOpt, x -> {
   Map<String, Object> b = x.body();
   var p = new LabConfigService.Proposal(optText(b, "testCode"), optText(b, "analyteCode"), optText(b, "unit"), optText(b, "reasonCode"), optText(b, "display"), optText(b, "terminologySystem"),
    optText(b, "terminologyCode"), optText(b, "specimenTypeCode"), optText(b, "lowerBound"), optText(b, "upperBound"), optInt(b, "timerSeconds"), optText(b, "escalateToRoleCode"), text(b, "sourceRef"), b.containsKey("requiredAnalytes") ? list(b, "requiredAnalytes") : null,
     optText(b, "sectionCode"), optInt(b, "readyInMinutes"), optText(b, "containerText"), optText(b, "volumeMl"), optText(b, "collectionNote"),
     optText(b, "appliesToSex"), optInt(b, "ageFromDays"), optInt(b, "ageToDays"), optBool(b, "includesLower"), optBool(b, "includesUpper"));
   return created(res(new LabConfigService(x.k()).propose(x.a(), command(b), x.m().group(1), p, x.now())));
  });
  post("/config/versions/(" + U + ")/review", s("decision"), s("note"), x -> {
   String decision = text(x.body(), "decision");
   if (!decision.equals("ACTIVATE") && !decision.equals("REJECT")) throw new IllegalArgumentException("decision");
   return created(res(new LabConfigService(x.k()).review(x.a(), command(x.body()), x.id(1), decision.equals("ACTIVATE"), optText(x.body(), "note"), x.now())));
  });
  post("/config/versions/(" + U + ")/retire", s(), s(), x -> created(res(new LabConfigService(x.k()).retire(x.a(), command(x.body()), x.id(1), x.now()))));
  // Propose to retire, approved by a different person (V1178).
  get("/config/standard-critical-limits", x -> new Out(200, new LabStandardLimits(x.k()).offer(x.a())));
  get("/config/retirements", x -> new Out(200, new LabConfigService(x.k()).retirements(x.a())));
  post("/config/versions/(" + U + ")/retirement", s("sourceRef"), s("note"), x ->
   created(res(new LabConfigService(x.k()).proposeRetirement(x.a(), command(x.body()), x.id(1), text(x.body(), "sourceRef"), optText(x.body(), "note"), x.now()))));
  post("/config/retirements/(" + U + ")/review", s("decision"), s("note"), x -> {
   String decision = text(x.body(), "decision");
   if (!decision.equals("APPROVE") && !decision.equals("REJECT")) throw new IllegalArgumentException("decision");
   return created(res(new LabConfigService(x.k()).reviewRetirement(x.a(), command(x.body()), x.id(1), decision.equals("APPROVE"), optText(x.body(), "note"), x.now())));
  });

  // ---- hospital order-flow settings (V498): read and changed by the administrator who holds clinical:order_flow_settings. They cover the
  // laboratory and imaging hand-off; they live on this handler because the laboratory order is the first to read them.
  get("/order-flow-settings", x -> {
   x.k().guard(x.a(), org.medicuria.orderflow.OrderFlowSettings.CHANGE);
   return new Out(200, x.k().tx(org.medicuria.orderflow.OrderFlowSettings::view));
  });
  post("/order-flow-settings", s("labAutoAccept", "imagingWalkIn", "reasonCode"), s("version", "triageSecondCheck"), x -> {
   Map<String, Object> b = x.body();
   x.k().guard(x.a(), org.medicuria.orderflow.OrderFlowSettings.CHANGE);
   Integer seenInt = optInt(b, "version");
   Long seen = seenInt == null ? null : Long.valueOf(seenInt);
   try {
    var o = x.k().tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, x.a(), command(b), seen, bool(b, "labAutoAccept"), bool(b, "imagingWalkIn"),
      b.containsKey("triageSecondCheck") ? Boolean.valueOf(bool(b, "triageSecondCheck")) : null, text(b, "reasonCode"), x.now()));
    return new Out(o.waiting() ? 202 : o.replayed() ? 200 : 201, Map.of("version", o.version(), "replayed", o.replayed(), "waiting", o.waiting()));
   } catch (org.medicuria.orderflow.OrderFlowSettings.Refused e) { throw new LabKernel.Refused("stale_revision".equals(e.code()) ? "stale_version" : e.code()); }
  });

  // ---- slice 1: orders and specimen identity
  post("/orders", s("patientId", "priority", "tests"), s("encounterId", "indication", "collectionConstraints", "requestingUnit", "outsideDoctorName", "outsideDoctorPhone"), x -> {
   Map<String, Object> b = x.body();
   // A paper request of an outside doctor has its own visit, for the laboratory only; every other order names the visit it belongs to.
   boolean paper = b.get("outsideDoctorName") != null;
   if (paper && b.get("encounterId") != null) throw new IllegalArgumentException("encounterId");
   var o = new LabOrderService.NewOrder(uuid(b.get("patientId")), paper ? LabOrderService.laboratoryVisit(command(b)) : uuid(b.get("encounterId")), text(b, "priority"), list(b, "tests"), optText(b, "indication"), optText(b, "collectionConstraints"), optText(b, "requestingUnit"), optText(b, "outsideDoctorName"), optText(b, "outsideDoctorPhone"));
   return created(res(new LabOrderService(x.k()).createOrder(x.a(), command(b), o, x.now())));
  });
  get("/orders", x -> orders(x, null, null));
  get("/orders/status/([A-Z_]{4,30})", x -> orders(x, x.m().group(1), null));
  get("/patients/(" + U + ")/orders", x -> orders(x, null, x.id(1)));
  get("/orders/(" + U + ")", x -> {
   var orders = new LabOrderService(x.k(), billing);
   var o = orders.orderDetail(x.a(), x.id(1));
   orders.putPayment(x.a(), List.of(o));
   return new Out(200, o);
  });
  // expectedVersion (optional): the version of the order / specimen the user acted on; a row changed since is refused with stale_version (409).
  post("/orders/(" + U + ")/accept", s(), s("expectedVersion"), x -> created(res(new LabOrderService(x.k()).accept(x.a(), command(x.body()), x.id(1), optInt(x.body(), "expectedVersion"), x.now()))));
  // Patient call (lab:specimen): callOutcome CALLED or NO_ANSWER while the order's specimen is awaited; recorded, never a status change.
  post("/orders/(" + U + ")/return", s("reasonCode"), s("note", "expectedVersion"), x -> created(res(new LabOrderService(x.k()).returnToDoctor(x.a(), command(x.body()), x.id(1), text(x.body(), "reasonCode"), optText(x.body(), "note"), optInt(x.body(), "expectedVersion"), x.now()))));
  post("/orders/(" + U + ")/call", s("callOutcome"), s("expectedVersion"), x -> created(res(new LabOrderService(x.k()).call(x.a(), command(x.body()), x.id(1), text(x.body(), "callOutcome"), optInt(x.body(), "expectedVersion"), x.now()))));
  post("/orders/(" + U + ")/cancel", s("reasonCode"), s("expectedVersion"), x -> created(res(new LabOrderService(x.k()).cancel(x.a(), command(x.body()), x.id(1), text(x.body(), "reasonCode"), optInt(x.body(), "expectedVersion"), x.now()))));

  // Clinical follow-up is owned by an individual. Each GET returns up to 100 rows ordered by itemId.
  get("/expected-results", x -> expectedWork(x, LabExpectedResultService.View.ALL, null));
  get("/expected-results/after/(" + U + ")", x -> expectedWork(x, LabExpectedResultService.View.ALL, x.id(1)));
  get("/expected-results/overdue", x -> expectedWork(x, LabExpectedResultService.View.OVERDUE, null));
  get("/expected-results/overdue/after/(" + U + ")", x -> expectedWork(x, LabExpectedResultService.View.OVERDUE, x.id(1)));
  get("/expected-results/assigned", x -> expectedWork(x, LabExpectedResultService.View.ASSIGNED, null));
  get("/expected-results/assigned/after/(" + U + ")", x -> expectedWork(x, LabExpectedResultService.View.ASSIGNED, x.id(1)));
  get("/expected-results/offered", x -> expectedWork(x, LabExpectedResultService.View.OFFERED, null));
  get("/expected-results/offered/after/(" + U + ")", x -> expectedWork(x, LabExpectedResultService.View.OFFERED, x.id(1)));
  post("/expected-results/(" + U + ")/plan", s("revision","dueAt","policyRef"), s(), x -> expectedChange(x, LabExpectedResultService.Action.PLAN));
  post("/expected-results/(" + U + ")/offer", s("revision","recipientId"), s(), x -> expectedChange(x, LabExpectedResultService.Action.OFFER));
  post("/expected-results/(" + U + ")/accept", s("revision"), s(), x -> expectedChange(x, LabExpectedResultService.Action.ACCEPT));
  post("/expected-results/(" + U + ")/decline", s("revision"), s(), x -> expectedChange(x, LabExpectedResultService.Action.DECLINE));
  post("/expected-results/(" + U + ")/chase", s("revision","outcome"), s(), x -> expectedChange(x, LabExpectedResultService.Action.CHASE));

  // ---- slice 2: collection, receipt, rejection
  post("/specimens/(" + U + ")/collect", s("identifiersVerified", "labelReadback", "containerCode", "collectedAt"), s("expectedVersion", "comment", "paymentOverrideReason"), x -> {
   Map<String, Object> b = x.body();
   var col = new LabOrderService.Collection(list(b, "identifiersVerified"), text(b, "labelReadback"), text(b, "containerCode"), instant(b, "collectedAt"), optText(b, "comment"));
   return created(res(new LabOrderService(x.k(), billing).collect(x.a(), command(b), x.id(1), col, optInt(b, "expectedVersion"), optText(b, "paymentOverrideReason"), x.now())));
  });
  post("/specimens/(" + U + ")/receive", s("labelReadback", "conditionAcceptable"), s("expectedVersion"), x ->
   created(res(new LabOrderService(x.k()).receive(x.a(), command(x.body()), x.id(1), text(x.body(), "labelReadback"), bool(x.body(), "conditionAcceptable"), optInt(x.body(), "expectedVersion"), x.now()))));
  post("/specimens/(" + U + ")/reject", s("reasonCode"), s("note", "expectedVersion"), x ->
   created(res(new LabOrderService(x.k()).reject(x.a(), command(x.body()), x.id(1), text(x.body(), "reasonCode"), optText(x.body(), "note"), optInt(x.body(), "expectedVersion"), x.now()))));
  // The awaited sample will not come: its tests are closed with a reason and the rest of the order goes on (V1510).
  post("/specimens/(" + U + ")/close", s("reasonCode"), s("note", "expectedVersion"), x ->
   created(res(new LabOrderService(x.k()).closeSample(x.a(), command(x.body()), x.id(1), text(x.body(), "reasonCode"), optText(x.body(), "note"), optInt(x.body(), "expectedVersion"), x.now()))));
  get("/worklist", x -> new Out(200, Map.of("specimens", people(x, new LabOrderService(x.k()).worklist(x.a())))));

  // ---- slice 3: result entry, inbound submission contract, verification
  Set<String> entryReq = s("testCode", "analyteCode", "valueKind", "value", "observedAt"), entryOpt = s("unit", "methodCode", "analyzerCode");
  Set<String> submitOpt = new HashSet<>(entryOpt);
  submitOpt.add("machineNote");
  // Copied from a paper sheet after a power cut (V1398): only what a person types carries it, never a message of an analyser.
  Set<String> paperOpt = new HashSet<>(entryOpt);
  paperOpt.add("paperSheet");
  // Why a value is typed by hand although the control of its analyser has failed (lab.manualEntryWhenQcFailed, V1643): only a person gives it.
  // One add for each set: tools/gen_m11_openapi.py reads the sets in this shape.
  Set<String> typedOpt = new HashSet<>(paperOpt);
  typedOpt.add("manualQcReason");
  Set<String> amendOpt = new HashSet<>(entryOpt);
  amendOpt.add("manualQcReason");
  post("/specimens/(" + U + ")/results", entryReq, typedOpt, x -> created(res(new LabResultService(x.k()).enter(x.a(), command(x.body()), x.id(1), entry(x.body()), x.now()))));
  routes.add(new Route("POST", Pattern.compile("^" + BASE + "/results/submissions$"), s("sourceSystem", "sourceMessageId", "accessionNo", "testCode", "analyteCode", "valueKind", "value", "observedAt"), submitOpt, x -> {
   Map<String, Object> b = x.body();
   var sub = new LabResultService.Submission(text(b, "sourceSystem"), text(b, "sourceMessageId"), text(b, "accessionNo"), entry(b), optText(b, "machineNote"));
   var done = new LabAnalyserInboxService(x.k()).submit(x.a(), sub, x.now());
   return new Out(done.result().replayed() ? 200 : 201, Map.of("id", done.result().id().toString(), "replay", done.result().replayed(), "held", done.held()));
  }));
  // Messages whose sample number is unknown (V1179): matched to a sample by a person who says how they checked, or closed with a reason.
  get("/analyser-messages", x -> new Out(200, new LabAnalyserInboxService(x.k()).messages(x.a())));
  get("/analyser-connections", x -> new Out(200, new LabAnalyserInboxService(x.k()).connections(x.a(), zone(x), x.now())));
  post("/analyser-messages/(" + U + ")/match", s("accessionNo", "checkedHow"), s(), x ->
   created(res(new LabAnalyserInboxService(x.k()).match(x.a(), command(x.body()), x.id(1), text(x.body(), "accessionNo"), text(x.body(), "checkedHow"), x.now()))));
  post("/analyser-messages/(" + U + ")/reject", s("reasonCode"), s(), x ->
   created(res(new LabAnalyserInboxService(x.k()).reject(x.a(), command(x.body()), x.id(1), text(x.body(), "reasonCode"), x.now()))));
  post("/results/(" + U + ")/supersede", entryReq, typedOpt, x -> created(res(new LabResultService(x.k()).supersede(x.a(), command(x.body()), x.id(1), entry(x.body()), x.now()))));
  post("/results/(" + U + ")/verifications", s("decision"), s("note"), x ->
   created(res(new LabResultService(x.k()).verify(x.a(), command(x.body()), x.id(1), text(x.body(), "decision"), optText(x.body(), "note"), x.now()))));
  // Analyser result accepted by one person; another verifies it (V1167).
  post("/results/(" + U + ")/accept", s(), s("note", "criticalToldTo"), x ->
   created(res(new LabResultService(x.k()).accept(x.a(), command(x.body()), x.id(1), optText(x.body(), "note"), optText(x.body(), "criticalToldTo"), x.now()))));
  // A person marks a result critical (V1356): a result in words is never compared with a limit.
  post("/results/(" + U + ")/critical", s("reason"), s(), x -> created(res(new LabCriticalService(x.k()).mark(x.a(), command(x.body()), x.id(1), text(x.body(), "reason"), x.now()))));
  Set<String> amendReq = new HashSet<>(entryReq);
  amendReq.add("reasonCode");
  post("/results/(" + U + ")/amendments", amendReq, amendOpt, x ->
   created(res(new LabResultService(x.k()).amend(x.a(), command(x.body()), x.id(1), entry(x.body()), text(x.body(), "reasonCode"), x.now()))));
  get("/orders/(" + U + ")/results", x -> new Out(200, new LabResultService(x.k()).forOrder(x.a(), x.id(1))));
  // The first result of each named order in one read: a list of orders never asks once per row.
  get("/results/first/([0-9a-f,-]{36,739})", x -> new Out(200, Map.of("results", new LabResultService(x.k()).firstOfOrders(x.a(), x.m().group(1)))));
  get("/results/(" + U + ")", x -> new Out(200, new LabResultService(x.k()).forResult(x.a(), x.id(1))));
  // What waits for a second person, with values and corrections of released reports.
  get("/results/pending", x -> new Out(200, Map.of("results", people(x, new LabResultService(x.k()).pending(x.a())))));
  get("/results/submissions", x -> new Out(200, Map.of("submissions", people(x, new LabResultService(x.k()).pendingSubmissions(x.a())))));

  // ---- slice 4: critical results (H05); delivery and escalation are M37's
  get("/critical", x -> new Out(200, Map.of("notifications", new LabCriticalService(x.k()).list(x.a(), false))));
  get("/orders/(" + U + ")/critical", x -> new Out(200, Map.of("notifications", new LabCriticalService(x.k()).ofOrder(x.a(), x.id(1)))));
  get("/critical/open", x -> new Out(200, Map.of("notifications", new LabCriticalService(x.k()).list(x.a(), true))));
  post("/critical/(" + U + ")/attempts", s("methodCode", "outcomeCode"), s("reachedStaffId"), x ->
   created(res(new LabCriticalService(x.k()).recordAttempt(x.a(), command(x.body()), x.id(1), text(x.body(), "methodCode"), text(x.body(), "outcomeCode"), optUuid(x.body(), "reachedStaffId"), x.now()))));
  post("/critical/(" + U + ")/acknowledge", s("readBackConfirmed"), s("note", "methodCode", "reachedStaffId"), x ->
   created(res(new LabCriticalService(x.k()).acknowledge(x.a(), command(x.body()), x.id(1), bool(x.body(), "readBackConfirmed"), optText(x.body(), "note"), optText(x.body(), "methodCode"), optUuid(x.body(), "reachedStaffId"), x.now()))));
  routes.add(new Route("POST", Pattern.compile("^" + BASE + "/critical/sweep$"), s("commandId"), s(), x -> created(res(new LabCriticalService(x.k()).sweep(x.a(), command(x.body()), x.now())))));
  get("/critical/sweep/last", x -> new Out(200, new LabCriticalService(x.k()).lastSweep(x.a())));

  // ---- slice 5: report release and amendment (M31 lineage by reference)
  Set<String> m31 = s("m31DocumentId", "m31DocumentVersion", "m31ContentDigest");
  post("/orders/(" + U + ")/report", s(), m31, x -> created(res(new LabReportService(x.k()).release(x.a(), command(x.body()), x.id(1), lineage(x.body()), x.now()))));
  get("/orders/(" + U + ")/reports", x -> new Out(200, Map.of("reports", new LabReportService(x.k()).forOrder(x.a(), x.id(1)))));
  Set<String> amendReportOpt = new HashSet<>(m31);
  amendReportOpt.add("note");
  post("/reports/(" + U + ")/amendments", s("reasonCode"), amendReportOpt, x ->
   created(res(new LabReportService(x.k()).amend(x.a(), command(x.body()), x.id(1), text(x.body(), "reasonCode"), optText(x.body(), "note"), lineage(x.body()), x.now()))));
  // Closed-loop: the clinician records that they read this released report version (W5-02). Never inferred from opening the screen.
  post("/reports/(" + U + ")/acknowledge", s(), s("note"), x ->
   created(res(new LabReportService(x.k()).acknowledge(x.a(), command(x.body()), x.id(1), optText(x.body(), "note"), x.now()))));
  // ---- drawn pages (V512): quality control, the analyzer registry and equipment log, the drawn reports, laboratory settings
  get("/qc-runs", x -> new Out(200, Map.of("runs", new LabQcService(x.k()).list(x.a()))));
  post("/qc-runs", s("analyzerCode", "controlLevel", "observedAt"), s("controlLot", "measuredValue", "targetValue", "tolerance", "unit", "qcOutcome", "note", "actionTaken"), x -> {
   Map<String, Object> b = x.body();
   var run = new LabQcService.Run(text(b, "analyzerCode"), text(b, "controlLevel"), optText(b, "controlLot"), optText(b, "measuredValue"),
    optText(b, "targetValue"), optText(b, "tolerance"), optText(b, "unit"), optText(b, "qcOutcome"), instant(b, "observedAt"), optText(b, "note"), optText(b, "actionTaken"));
   return created(res(new LabQcService(x.k()).record(x.a(), command(b), run, x.now())));
  });
  post("/qc-levels/retire", s("analyzerCode", "controlLevel", "reason"), s(), x -> created(res(new LabQcService(x.k()).retireLevel(x.a(), command(x.body()),
   text(x.body(), "analyzerCode"), text(x.body(), "controlLevel"), text(x.body(), "reason"), x.now()))));
  get("/analyzers", x -> new Out(200, Map.of("analyzers", new LabEquipmentService(x.k()).list(x.a()))));
  post("/analyzers", s("analyzerCode", "display"), s("location", "nextServiceOn"), x -> {
   Map<String, Object> b = x.body();
   return created(res(new LabEquipmentService(x.k()).register(x.a(), command(b), text(b, "analyzerCode"), text(b, "display"), optText(b, "location"), optText(b, "nextServiceOn"), x.now())));
  });
  post("/analyzers/(" + U + ")/fault", s("usable"), s("note"), x -> created(res(new LabEquipmentService(x.k()).fault(x.a(), command(x.body()), x.id(1), bool(x.body(), "usable"), optText(x.body(), "note"), x.now()))));
  post("/analyzers/(" + U + ")/service", s(), s("note", "nextServiceOn"), x -> created(res(new LabEquipmentService(x.k()).serviceDone(x.a(), command(x.body()), x.id(1), optText(x.body(), "note"), optText(x.body(), "nextServiceOn"), x.now()))));
  post("/analyzers/(" + U + ")/return", s(), s("note"), x -> created(res(new LabEquipmentService(x.k()).returnToService(x.a(), command(x.body()), x.id(1), optText(x.body(), "note"), x.now()))));
  get("/reports/today", x -> new Out(200, new LabAggregateService(x.k()).summary(x.a(), "TODAY", zone(x), x.now())));
  get("/reports/week", x -> new Out(200, new LabAggregateService(x.k()).summary(x.a(), "WEEK", zone(x), x.now())));
  get("/reports/month", x -> new Out(200, new LabAggregateService(x.k()).summary(x.a(), "MONTH", zone(x), x.now())));
  // From, To and Section of the drawn reports. Paths only: this adapter takes no query string. Dates are hospital days, both included.
  get("/reports/range/([0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}-[0-9]{2}-[0-9]{2})", x -> new Out(200, new LabAggregateService(x.k()).range(x.a(), x.m().group(1), null, zone(x), x.now())));
  get("/reports/range/([0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}-[0-9]{2}-[0-9]{2})/([A-Za-z0-9_-]{1,64})", x -> new Out(200, new LabAggregateService(x.k()).range(x.a(), x.m().group(1), x.m().group(2), zone(x), x.now())));
  get("/day-figures", x -> new Out(200, new LabAggregateService(x.k()).dayFigures(x.a(), zone(x), x.now())));
  // ---- V1178: the daily control plan and the laboratory's own task list
  get("/qc-summary", x -> new Out(200, new LabQcPlanService(x.k()).summary(x.a(), zone(x), x.now())));
  post("/qc-plan", s("analyzerCode", "controlLevel", "daily", "expectedVersion"), s("controlName", "targetValue", "tolerance", "unit"), x -> {
   Map<String, Object> b = x.body();
   var plan = new LabQcPlanService.Plan(text(b, "analyzerCode"), text(b, "controlLevel"), bool(b, "daily"), optText(b, "controlName"), optText(b, "targetValue"), optText(b, "tolerance"), optText(b, "unit"));
   return created(res(new LabQcPlanService(x.k()).change(x.a(), command(b), plan, version(b), x.now())));
  });
  get("/tasks", x -> new Out(200, new LabTaskService(x.k()).list(x.a(), x.now())));
  post("/tasks", s("what", "taskKind", "priority"), s("note", "dueAt", "assigneeId"), x -> {
   Map<String, Object> b = x.body();
   return created(res(new LabTaskService(x.k()).create(x.a(), command(b), text(b, "what"), text(b, "taskKind"), text(b, "priority"), optText(b, "note"), optInstant(b, "dueAt"), optUuid(b, "assigneeId"), x.now())));
  });
  // Without assigneeId the task goes back to "Not assigned".
  post("/tasks/(" + U + ")/assign", s("expectedVersion"), s("assigneeId", "dueAt"), x ->
   created(res(new LabTaskService(x.k()).assign(x.a(), command(x.body()), x.id(1), optUuid(x.body(), "assigneeId"), optInstant(x.body(), "dueAt"), version(x.body()), x.now()))));
  post("/tasks/(" + U + ")/progress", s("progress", "expectedVersion"), s(), x ->
   created(res(new LabTaskService(x.k()).progress(x.a(), command(x.body()), x.id(1), text(x.body(), "progress"), version(x.body()), x.now()))));
  // ---- send-outs to outside laboratories (V620): the outside laboratory register and the send-out record
  get("/outside-labs", x -> new Out(200, Map.of("outsideLabs", new LabSendoutService(x.k()).labs(x.a()))));
  post("/outside-labs", s("name"), s("testsDone", "telephone"), x ->
   created(res(new LabSendoutService(x.k()).proposeLab(x.a(), command(x.body()), text(x.body(), "name"), optText(x.body(), "testsDone"), optText(x.body(), "telephone"), x.now()))));
  post("/outside-labs/(" + U + ")/approve", s(), s(), x -> created(res(new LabSendoutService(x.k()).approveLab(x.a(), command(x.body()), x.id(1), x.now()))));
  post("/outside-labs/(" + U + ")/retire", s(), s(), x -> created(res(new LabSendoutService(x.k()).retireLab(x.a(), command(x.body()), x.id(1), x.now()))));
  get("/sendouts", x -> new Out(200, Map.of("sendouts", new LabSendoutService(x.k()).list(x.a()))));
  post("/sendouts", s("orderId", "testText", "outsideLabId", "reasonCode"), s("testCode", "resultDueOn", "quotedPrice"), x -> {
   Map<String, Object> b = x.body();
   return created(res(new LabSendoutService(x.k()).create(x.a(), command(b), uuid(b.get("orderId")), text(b, "testText"), optText(b, "testCode"), uuid(b.get("outsideLabId")), text(b, "reasonCode"),
    optText(b, "resultDueOn"), optText(b, "quotedPrice"), x.now())));
  });
  post("/sendouts/(" + U + ")/dispatch", s("courierName", "transportTemperature"), s("containerCount"), x ->
   created(res(new LabSendoutService(x.k()).dispatch(x.a(), command(x.body()), x.id(1), text(x.body(), "courierName"), text(x.body(), "transportTemperature"), optInt(x.body(), "containerCount"), x.now()))));
  post("/sendouts/(" + U + ")/result", s("resultText"), s("theirReportNo", "reportDocumentId"), x ->
   created(res(new LabSendoutService(x.k()).recordResult(x.a(), command(x.body()), x.id(1), text(x.body(), "resultText"), optText(x.body(), "theirReportNo"), optUuid(x.body(), "reportDocumentId"), x.now()))));
  post("/sendouts/(" + U + ")/review", s("reportMatches"), s("comment"), x ->
   created(res(new LabSendoutService(x.k()).review(x.a(), command(x.body()), x.id(1), bool(x.body(), "reportMatches"), optText(x.body(), "comment"), x.now()))));
  // The answer does not match: back to "Sent" with a note.
  post("/sendouts/(" + U + ")/return", s("note"), s(), x ->
   created(res(new LabSendoutService(x.k()).returnAnswer(x.a(), command(x.body()), x.id(1), text(x.body(), "note"), x.now()))));
  post("/sendouts/(" + U + ")/cancel", s("reason"), s(), x ->
   created(res(new LabSendoutService(x.k()).cancel(x.a(), command(x.body()), x.id(1), text(x.body(), "reason"), x.now()))));
  get("/lab-settings", x -> new Out(200, new LabSettingsService(x.k(), jobHolders).view(x.a())));
  // The version seen is required, as version (laboratory Settings page) or expectedVersion (the administration settings form).
  post("/lab-settings", s("statTurnaroundMinutes", "qcStopOnFail", "reasonCode"), s("version", "expectedVersion", "analyserSecondPerson", "phoneAcknowledgement",
    "resultReleaseRoles", "retireSecondPerson", "urgentTurnaroundMinutes", "showSampleTypesTab", "showEquipmentAdministration", "showControlRunTable", "settingsVisibleTo", "stockRequestsPage", "reagentStoreCategories", "managerMayValidate", "emptyLinesAllowed", "samePersonMayReceive", "managerMayApproveOwnProposal", "paperRequestCallSecondPerson", "outsideLabSecondPerson", "ownResultValidationAllowed", "criticalEscalationMinutes", "manualEntryWhenQcFailed", "validatorJobs"), x -> {
   Map<String, Object> b = x.body();
   Integer minutes = optInt(b, "statTurnaroundMinutes"), version = optInt(b, b.containsKey("version") ? "version" : "expectedVersion");
   if (minutes == null || version == null) throw new IllegalArgumentException("lab-settings");
   var department = new LabSettingsService.Department(optText(b, "resultReleaseRoles"), optBool(b, "retireSecondPerson"), optInt(b, "urgentTurnaroundMinutes"), optBool(b, "showSampleTypesTab"),
    optBool(b, "showEquipmentAdministration"), optBool(b, "showControlRunTable"), optText(b, "settingsVisibleTo"), optText(b, "stockRequestsPage"), b.get("reagentStoreCategories") == null ? null : list(b, "reagentStoreCategories"));
   var done = new LabSettingsService(x.k(), jobHolders).change(x.a(), command(b), minutes, bool(b, "qcStopOnFail"), optBool(b, "analyserSecondPerson"), optBool(b, "phoneAcknowledgement"), department, optBool(b, "managerMayValidate"), optBool(b, "emptyLinesAllowed"),
    new LabSettingsService.OnePerson(optBool(b, "samePersonMayReceive"), optBool(b, "managerMayApproveOwnProposal"), optBool(b, "paperRequestCallSecondPerson"), optBool(b, "outsideLabSecondPerson")),
    new LabSettingsService.ResultSafety(optBool(b, "ownResultValidationAllowed"), optInt(b, "criticalEscalationMinutes"), manualQc(b)),
    b.get("validatorJobs") == null ? null : list(b, "validatorJobs"), text(b, "reasonCode"), version, x.now());
   // 202: a check would be taken away; another person makes the same change (V1590).
   return new Out(done.waiting() ? 202 : done.replayed() ? 200 : 201, Map.of("id", done.id().toString(), "replay", done.replayed(), "waiting", done.waiting()));
  });
 }

 // ------------------------------------------------------------------ JSON rendering
 private static String json(String s) {
  if (s == null) return "null";
  StringBuilder b = new StringBuilder("\"");
  for (int k = 0; k < s.length(); k++) {
   char c = s.charAt(k);
   switch (c) {
    case '"' -> b.append("\\\"");
    case '\\' -> b.append("\\\\");
    case '\n' -> b.append("\\n");
    case '\r' -> b.append("\\r");
    case '\t' -> b.append("\\t");
    default -> { if (c < 0x20) b.append(String.format("\\u%04x", (int) c)); else b.append(c); }
   }
  }
  return b.append('"').toString();
 }
 private static String render(Object o) {
  if (o == null) return "null";
  if (o instanceof Map<?, ?> m) {
   StringBuilder b = new StringBuilder("{");
   boolean f = true;
   for (var e : m.entrySet()) { if (!f) b.append(','); f = false; b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue())); }
   return b.append('}').toString();
  }
  if (o instanceof Collection<?> l) {
   StringBuilder b = new StringBuilder("[");
   boolean f = true;
   for (var e : l) { if (!f) b.append(','); f = false; b.append(render(e)); }
   return b.append(']').toString();
  }
  if (o instanceof Number || o instanceof Boolean) return o.toString();
  return json(o.toString());
 }

 /** The HTTP status of each refusal; an unknown code is 503. */
 static int statusFor(String code) {
  switch (code) {
   case "module_not_authorized": return 503;
   case "permission_denied": case "forbidden": case "separation_of_duties": case "verifier_not_qualified": case "not_recipient": case "supervisor_required": case "manager_validation_off": case "validator_job_required": case "self_grant_refused": case "not_assignee": return 403;
   case "not_found": return 404;
   case "command_id_reused": case "conflict": case "command_in_progress": case "result_already_entered": case "result_already_verified": case "amendment_pending":
   case "specimen_exists": case "proposal_pending": case "already_decided": case "report_already_exists": case "source_message_conflict": case "specimen_state": case "specimen_closed": case "only_sample": case "specimen_has_results":
   case "payment_required": case "payment_price_missing": case "order_state": case "result_state": case "notification_closed": case "patient_merged": case "patient_deceased": case "config_not_proposed": case "config_not_active":
   case "self_review_refused": case "second_person_required": case "self_receipt_refused": case "results_incomplete": case "no_verified_amendment": case "acceptance_required": case "phone_ack_off": case "report_superseded": case "qc_failed": case "manual_entry_qc_refused": case "analyzer_out_of_service": case "stale_version": case "sendout_state": case "outside_lab_not_active": case "report_mismatch": case "retirement_proposal_required": case "task_state": case "message_state": case "list_too_long": return 409;
   case "panel_definition_required": case "analyte_not_in_panel": case "configuration_empty": case "test_not_configured": case "reason_not_configured": case "test_not_ordered": case "specimen_not_received": case "condition_not_acceptable":
   case "read_back_required": case "receiver_required": case "constraint_violation": case "critical_notification_missing": case "label_mismatch":
   case "analyzer_not_registered": case "manual_entry_reason_required": case "invalid_qc": case "qc_level_planned": case "invalid_equipment": case "invalid_settings": case "invalid_period": case "send_change_alone": case "validator_jobs_without_holder": return 422;
   default: return code.startsWith("invalid_") ? 422 : 503;
  }
 }
 private static void send(HttpExchange x, int status, String body, UUID id) throws IOException { ClinicalResponse.send(x, status, body, id); }

 /** An unknown address or method is refused before the module gate, and the gate stands before the sign-in and the body. */
 @Override public void handle(HttpExchange x) throws IOException {
  UUID rid = UUID.randomUUID();
  try {
   var uri = x.getRequestURI();
   if (uri.getRawFragment() != null || uri.getRawQuery() != null || uri.getRawPath() == null) { send(x, 404, ClinicalResponse.problem(404, "not_found"), rid); return; }
   String path = uri.getRawPath(), method = x.getRequestMethod();
   Route route = null;
   Matcher m = null;
   boolean pathKnown = false;
   for (Route r : routes) {
    Matcher mm = r.pattern().matcher(path);
    if (!mm.matches()) continue;
    pathKnown = true;
    if (r.method().equals(method)) { route = r; m = mm; break; }
   }
   if (!pathKnown) { send(x, 404, ClinicalResponse.problem(404, "not_found"), rid); return; }
   if (route == null) { send(x, 405, ClinicalResponse.problem(405, "method_not_allowed"), rid); return; }
   // build-dark gate: before authentication, before reading any body
   if (!gate.enabled()) { send(x, 503, ClinicalResponse.problem(503, "module_not_authorized"), rid); return; }
   boolean read = method.equals("GET");
   var h = x.getRequestHeaders();
   for (String n : List.of("Origin", "Cookie", "Expect", "Transfer-Encoding", "X-HTTP-Method-Override", "X-Tenant-Id", "X-Facility-Id", "X-Patient-Id", "X-Actor-Id", "X-Role", "X-Capabilities", "X-Forwarded-User"))
    if (h.containsKey(n)) { send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid); return; }
   var accept = h.get("Accept");
   if (accept != null && (accept.size() != 1 || !Set.of("application/json", "*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))) { send(x, 406, ClinicalResponse.problem(406, "not_acceptable"), rid); return; }
   if (!read) {
    var ct = h.get("Content-Type");
    var len = h.get("Content-Length");
    if (ct == null || ct.size() != 1 || !"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))) { send(x, 415, ClinicalResponse.problem(415, "unsupported_media_type"), rid); return; }
    if (len == null || len.size() != 1 || !len.get(0).matches("[1-9][0-9]{0,3}")) { send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid); return; }
   } else if (h.containsKey("Content-Type") || (h.containsKey("Content-Length") && !"0".equals(h.getFirst("Content-Length")))) { send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid); return; }
   Instant now = clock.instant();
   Optional<TrustedAccessContext> identity = bearer.admit(h, now);
   if (identity.isEmpty()) { send(x, 401, ClinicalResponse.problem(401, "authentication_required"), rid); return; }
   TrustedAccessContext a = identity.get();
   Map<String, Object> body = Map.of();
   if (!read) {
    byte[] raw = x.getRequestBody().readNBytes(MAX_BODY + 1);
    if (raw.length > MAX_BODY || raw.length != Integer.parseInt(h.getFirst("Content-Length"))) { send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid); return; }
    try { body = LabJson.parse(raw); } catch (RuntimeException e) { send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid); return; }
    if (!body.keySet().containsAll(route.required()) || !union(route.required(), route.optional()).containsAll(body.keySet())) { send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid); return; }
   }
   try {
    LabKernel kernel = new LabKernel(connections.forActor(a), gate);
    Out out = route.op().run(new Ctx(a, m, body, now, kernel));
    send(x, out.status(), render(out.body()), rid);
   } catch (LabKernel.Refused r) {
    int st = statusFor(r.code());
    send(x, st, ClinicalResponse.problem(st, r.code()), rid);
   } catch (IllegalArgumentException e) {
    send(x, 400, ClinicalResponse.problem(400, "invalid_request"), rid);
   }
  } catch (org.medicuria.persistence.RecordReasonRequired ask) { send(x, 409, ask.problem(), rid);
  } catch (RuntimeException e) {org.medicuria.http.FailureLog.logFailure(e); send(x, 503, ClinicalResponse.problem(503, "unavailable"), rid); }
 }

 private static Set<String> union(Set<String> a, Set<String> b) { Set<String> u = new HashSet<>(a); u.addAll(b); return u; }

}
