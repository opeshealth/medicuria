package org.medicuria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M01 cross-module patient reference integrity (V030) and PatientExistence on a REAL PostgreSQL 18.6, restricted runtime role. */
final class PatientReferenceIntegrityPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> CAPS=Set.of("patient:register","patient:read","patient:identity-review","patient:merge-request","patient:merge-decide");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now();

 /**
  * Tables that carry a bare patient_id with NO foreign key to patient_master_index. Every entry is a QUARANTINED
  * M02/M03/M04-M06 persistence draft (no runtime grants of their own in V012-V022) owned by another module. A new
  * table with a bare patient_id must either reference patient_master_index or be added here with a reason in review.
  */
 private static final Set<String> KNOWN_UNBOUND=Set.of(
  "patient_master_index", // the root itself
  "medicuria_appointment_idempotency_quarantine","medicuria_appointment_reservations_quarantine",
  "medicuria_longitudinal_cases_quarantine","medicuria_longitudinal_delivery_quarantine","medicuria_longitudinal_events_quarantine",
  "medicuria_longitudinal_inbox_cursor_quarantine","medicuria_longitudinal_inbox_quarantine","medicuria_longitudinal_outbox_quarantine",
  "medicuria_longitudinal_receipts_quarantine","medicuria_triage_cases_quarantine","medicuria_triage_events_quarantine",
  "medicuria_triage_outbox_quarantine","medicuria_triage_secure_cases_quarantine","medicuria_triage_secure_events_quarantine",
  "medicuria_triage_secure_outbox_quarantine","medicuria_triage_secure_receipts_quarantine",
  // The index of the triage case store above (open cases per patient): bound when those tables are, never before, so the index
  // cannot refuse a case the store accepted.
  "medicuria_triage_open_patients",
  // V1280: who did each step of a triage case. Every row is bound by a foreign key to its event of the case store above and inherits its patient.
  "triage_command_audit",
  // V1388: the emergency mark of a triage case. Bound by a foreign key to the case store above and inherits its patient.
  "triage_emergency_changes",
  // V1140: the portal CARE_TEAM_READ choice arrives from the portal outbox relay and must be stored even before (or without) a local
  // index row, or a withdrawal could be lost; the chart-opening audit inherits the choice's patient. Bound when the relay maps ids.
  "portal_care_team_choices","chart_openings_against_portal_choice");

 private void exec(Connection c,String sql,Object...args)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.executeUpdate();}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"F1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"F2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"F3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private RegistrationJdbc.Connections scopedFor(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var draft=new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scopedFor(a)).create(a,cmd,true,true,true,false,now).state());
  return cmd.patientId();
 }

 @Test void everyBarePatientIdTableIsEitherBoundOrAnExplicitlyKnownQuarantineDraft()throws Exception{
  ready();
  Set<String> unbound=new TreeSet<>();
  try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery(
   "SELECT c.relname FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
   +"WHERE a.attname='patient_id' AND c.relkind='r' AND n.nspname='public' AND NOT EXISTS (SELECT 1 FROM pg_constraint k "
   +"WHERE k.conrelid=c.oid AND k.contype='f' AND k.confrelid='patient_master_index'::regclass AND a.attnum=ANY(k.conkey))")){
   while(r.next())unbound.add(r.getString(1));
  }
  Set<String> unexpected=new TreeSet<>(unbound);unexpected.removeAll(KNOWN_UNBOUND);
  assertTrue(unexpected.isEmpty(),"patient_id without a patient_master_index foreign key and not a known quarantine draft: "+unexpected);
  Set<String> stale=new TreeSet<>(KNOWN_UNBOUND);stale.removeAll(unbound);
  assertTrue(stale.isEmpty(),"allow-list entry now bound or dropped, remove it: "+stale);
 }

 @Test void reviewDecisionsCannotReferenceAnUnknownOrForeignTenantPatient()throws Exception{
  ready();fixtures();var reg=who(tenant,fac,CAPS);UUID p=register(reg,"Ada Lovelace");
  String ins="INSERT INTO patient_registration_review_decisions(tenant_id,facility_id,review_id,reviewer_id,registrar_id,candidate_id,candidate_revision,command_id,patient_id,fingerprint_hmac,outcome,decided_at,expires_at,key_id,mac) "
   +"VALUES(?,?,?,?,?,?,1,?,?,?,'NO_UNRESOLVED_MATCH',now(),now()+interval '1 hour','k1',?)";
  byte[] h=new byte[32];
  try(Connection c=admin()){
   assertThrows(SQLException.class,()->exec(c,ins,tenant,fac,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),h,h),"unknown patient");
   assertThrows(SQLException.class,()->exec(c,ins,tenant2,fac3,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),p,h,h),"patient of another tenant");
   exec(c,ins,tenant,fac,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),p,h,h);
  }
 }

 @Test void existenceIsScopedAndRevealsNothingAcrossFacilityOrTenant()throws Exception{
  ready();fixtures();var reg=who(tenant,fac,CAPS);UUID p=register(reg,"Grace Hopper");
  var own=new PatientExistence(scopedFor(reg));
  assertEquals(PatientExistence.Status.ACTIVE,own.check(reg,p).status());
  assertEquals(PatientExistence.Status.ABSENT,own.check(reg,UUID.randomUUID()).status());
  var otherFac=who(tenant,fac2,CAPS);
  assertEquals(PatientExistence.Status.ABSENT,new PatientExistence(scopedFor(otherFac)).check(otherFac,p).status(),"another facility cannot learn the patient exists");
  var otherTenant=who(tenant2,fac3,CAPS);
  assertEquals(PatientExistence.Status.ABSENT,new PatientExistence(scopedFor(otherTenant)).check(otherTenant,p).status());
  var noRead=who(tenant,fac,Set.of("patient:register"));
  var e=assertThrows(PatientIdentityJdbc.Refused.class,()->new PatientExistence(scopedFor(noRead)).check(noRead,p));
  assertEquals("permission_denied",e.code());
  assertThrows(PatientIdentityJdbc.Refused.class,()->own.check(reg,null));
 }

 @Test void mergedPatientIsReportedAsMergedNotSilentlyFollowed()throws Exception{
  ready();fixtures();var reg=who(tenant,fac,CAPS);UUID src=register(reg,"Dup One"),tgt=register(reg,"Dup Two");
  var maker=who(tenant,fac,CAPS);var checker=who(tenant,fac,CAPS);
  var id1=new PatientIdentityJdbc(scopedFor(maker));UUID req=UUID.randomUUID();
  id1.requestMerge(maker,UUID.randomUUID(),req,src,tgt,"evidence-ref-0001",now);
  new PatientIdentityJdbc(scopedFor(checker)).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",now);
  var r=new PatientExistence(scopedFor(reg)).check(reg,src);
  assertEquals(PatientExistence.Status.MERGED,r.status());assertEquals(tgt,r.mergedInto());
  assertEquals(PatientExistence.Status.ACTIVE,new PatientExistence(scopedFor(reg)).check(reg,tgt).status());
 }
}
