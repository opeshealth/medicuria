package org.medicuria.laboratory;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/** Shared synthetic fixture of the M11 PostgreSQL tests: one tenant, two facilities, scoped runtime connections. Synthetic, obviously non-clinical codes only. */
final class LabFixture {
 static final String AUTH_REF = "SYNTHETIC-M11-AUTHORIZATION-0001";
 static final Set<String> ALL = Set.of("lab:order", "lab:specimen", "lab:result_enter", "lab:result_submit", "lab:verify", "lab:amend", "lab:release", "lab:critical_ack",
  "lab:critical_sweep", "lab:config_propose", "lab:config_review", "lab:read");
 final UUID cell = UUID.randomUUID(), tenant = UUID.randomUUID(), fac = UUID.randomUUID(), fac2 = UUID.randomUUID();
 final Map<String, String> env = new java.util.concurrent.ConcurrentHashMap<>();
 final LabModuleGate gate = new LabModuleGate(env::get);

 LabFixture() {
  env.put(LabModuleGate.ENABLED_ENV, "true");
  env.put(LabModuleGate.AUTHORIZATION_REF_ENV, AUTH_REF);
 }
 static boolean enabled() { return "1".equals(System.getenv("MEDICURIA_CC_PG_TEST")); }
 static String env(String k) { return System.getenv(k); }
 static Connection admin() throws SQLException { return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"), env("MEDICURIA_CC_TEST_ADMIN_USER"), env("MEDICURIA_CC_TEST_ADMIN_PASSWORD")); }
 static Connection runtime() throws SQLException { return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"), env("MEDICURIA_CC_TEST_DB_USER"), env("MEDICURIA_CC_TEST_DB_PASSWORD")); }

 void seed() throws SQLException {
  try (Connection c = admin()) {
   exec(c, "INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')", cell);
   exec(c, "INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')", tenant, cell);
   exec(c, "INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')", tenant, cell, fac, "LB1-" + fac);
   exec(c, "INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')", tenant, cell, fac2, "LB2-" + fac2);
   // These suites exercise the laboratory's own Accept step: order-flow settings (V498) off. LabOrderFlowPgIntegrationTest covers the default.
   for (UUID f : List.of(fac, fac2)) exec(c, "INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,1,gen_random_uuid(),false,false,'TEST_MANUAL_PATH',gen_random_uuid(),now())", tenant, f);
  }
 }
 static void exec(Connection c, String sql, Object... a) throws SQLException {
  try (PreparedStatement s = c.prepareStatement(sql)) { for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]); s.executeUpdate(); }
 }
 static long count(String sql, Object... a) throws SQLException {
  try (Connection c = admin(); PreparedStatement s = c.prepareStatement(sql)) {
   for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]);
   try (ResultSet r = s.executeQuery()) { r.next(); return r.getLong(1); }
  }
 }
 static String scalar(String sql, Object... a) throws SQLException {
  try (Connection c = admin(); PreparedStatement s = c.prepareStatement(sql)) {
   for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]);
   try (ResultSet r = s.executeQuery()) { return r.next() ? r.getString(1) : null; }
  }
 }
 TrustedAccessContext ctx(UUID actor, String... caps) { return ctx(fac, actor, caps); }
 TrustedAccessContext ctx(UUID facility, UUID actor, String... caps) {
  Set<String> all = new HashSet<>(caps.length == 0 ? ALL : Set.of(caps));
  all.add(LabKernel.FACILITY);
  return new TrustedAccessContext(tenant, facility, actor, all, Set.of());
 }
 LabKernel kernel(TrustedAccessContext a) { return new LabKernel(scoped(a), gate); }
 BedOccupancyJdbc.Connections scoped(TrustedAccessContext a) {
  return () -> { Connection c = runtime(); c.setAutoCommit(false); ScopedDbTransaction.bind(c, a); return c; };
 }
 /** A runtime-role connection scoped as the actor, for direct-SQL attack tests. Caller closes. */
 Connection direct(TrustedAccessContext a) throws SQLException { Connection c = runtime(); c.setAutoCommit(false); ScopedDbTransaction.bind(c, a); return c; }

 UUID patient() {
  UUID p = UUID.randomUUID();
  try (Connection c = admin()) { exec(c, "INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)", tenant, p, fac); }
  catch (SQLException e) { throw new IllegalStateException(e); }
  return p;
 }
 void registerPractitioner(UUID id) {
  var registrar = ctx(UUID.randomUUID(),"authority:record");
  new org.medicuria.facility.PractitionerRegistryJdbc(scoped(registrar)).practitioner(registrar,UUID.randomUUID(),
    new org.medicuria.facility.PractitionerRegistryJdbc.Practitioner(id,"Synthetic receiving clinician","SYN_CLINICIAN"));
 }
 void qualifyVerifier(UUID facility, UUID practitioner) throws SQLException {
  try (Connection c = admin()) {
   exec(c, "INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,'LAB_RESULT_VERIFIER','SYNTHETIC-EVIDENCE-0001',now() - interval '1 day',?,now())",
    tenant, facility, UUID.randomUUID(), UUID.randomUUID(), practitioner, UUID.randomUUID());
  }
 }

 /** Proposes (by maker) and activates (by checker) one configuration row. Returns its id. */
 UUID configure(UUID maker, UUID checker, String kind, LabConfigService.Proposal p) {
  var proposer = ctx(maker);
  UUID id = new LabConfigService(kernel(proposer)).propose(proposer, UUID.randomUUID(), kind, p, Instant.now()).id();
  var reviewer = ctx(checker);
  new LabConfigService(kernel(reviewer)).review(reviewer, UUID.randomUUID(), id, true, null, Instant.now());
  return id;
 }
 /** The two one-person choices (V1221), changed through the settings service as an administrator does. */
 void onePerson(UUID manager, Boolean mayReceive, Boolean mayApprove) {
  var a = ctx(manager);
  var s = new LabSettingsService(kernel(a));
  s.change(a, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null, new LabSettingsService.OnePerson(mayReceive, mayApprove), "HOSPITAL_POLICY",
   (Integer) s.view(a).get("version"), Instant.now());
 }
 static LabConfigService.Proposal test(String code, String specimenType) {
  return test(code, specimenType, List.of("SYN-A1"));
 }
 static LabConfigService.Proposal test(String code, String specimenType, List<String> analytes) {
  return new LabConfigService.Proposal(code, null, null, null, "Synthetic test " + code, "urn:synthetic:terminology", "SYN-" + code, specimenType, null, null, null, null, "SYNTHETIC-SOURCE-0001", analytes);
 }
 static LabConfigService.Proposal interval(String test, String analyte, String unit, String lo, String hi) {
  return new LabConfigService.Proposal(test, analyte, unit, null, null, null, null, null, lo, hi, null, null, "SYNTHETIC-SOURCE-0002", null);
 }
 static LabConfigService.Proposal reason(String code) {
  return new LabConfigService.Proposal(null, null, null, code, "Synthetic reason", null, null, null, null, null, null, null, "SYNTHETIC-SOURCE-0003", null);
 }
 static LabConfigService.Proposal timer(int seconds) {
  return new LabConfigService.Proposal(null, null, null, null, null, null, null, null, null, null, seconds, "SYNTHETIC_ROLE", "SYNTHETIC-SOURCE-0004", null);
 }

 /** One accepted, collected and received specimen for a fresh order of the given test. */
 record Received(UUID patient, UUID order, UUID specimen, String accession) {}
 Received receivedSpecimen(UUID clinician, UUID labTech, String... testCodes) throws SQLException {
  UUID patient = patient();
  var oc = ctx(clinician);
  UUID order = new LabOrderService(kernel(oc)).createOrder(oc, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of(testCodes), null, null), Instant.now()).id();
  var lc = ctx(labTech);
  var svc = new LabOrderService(kernel(lc));
  svc.accept(lc, UUID.randomUUID(), order, Instant.now());
  String[] sp = specimenOf(order);
  svc.collect(lc, UUID.randomUUID(), UUID.fromString(sp[0]), new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now());
  // receipt is a second technician's check (separation of duties: the collector cannot receive their own specimen)
  var bench = ctx(UUID.randomUUID());
  new LabOrderService(kernel(bench)).receive(bench, UUID.randomUUID(), UUID.fromString(sp[0]), sp[1], true, Instant.now());
  return new Received(patient, order, UUID.fromString(sp[0]), sp[1]);
 }
 static String[] specimenOf(UUID order) throws SQLException {
  try (Connection c = admin(); PreparedStatement s = c.prepareStatement("SELECT specimen_id::text, accession_no FROM lab_specimens WHERE order_id=? ORDER BY created_at LIMIT 1")) {
   s.setObject(1, order);
   try (ResultSet r = s.executeQuery()) { r.next(); return new String[]{r.getString(1), r.getString(2)}; }
  }
 }
 static LabResultService.Entry quantity(String test, String analyte, String value, String unit) {
  return new LabResultService.Entry(test, analyte, "QUANTITY", value, unit, null, Instant.now().minusSeconds(1));
 }
 static String refusal(Runnable r) {
  AtomicReference<String> code = new AtomicReference<>("NO_REFUSAL");
  try { r.run(); } catch (LabKernel.Refused e) { code.set(e.code()); }
  return code.get();
 }
}
