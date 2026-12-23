package org.medicuria.facility;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M05 structured diagnoses (V025 + R005) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class DiagnosisPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> ALL=Set.of("diagnosis:record","diagnosis:correct","diagnosis:read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now();
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"D1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"D2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"D3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private TrustedAccessContext who(){return who(tenant,fac,ALL);}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private DiagnosisJdbc svc(TrustedAccessContext a){return new DiagnosisJdbc(scoped(a));}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private static DiagnosisJdbc.Entry dx(String code,String certainty,String role){return new DiagnosisJdbc.Entry("ICD-10",code,"Synthetic "+code,certainty,role,null,null);}
 private static void refused(String code,Runnable r){var e=assertThrows(DiagnosisJdbc.Refused.class,r::run);assertEquals(code,e.code());}

 @Test void recordIsCodedClinicianEnteredIdempotentAndAudited()throws Exception{
  ready();fixtures();var a=who();var s=svc(a);UUID enc=UUID.randomUUID(),p=patient(),cmd=UUID.randomUUID();
  var first=s.record(a,cmd,enc,p,dx("J18.9","CONFIRMED","PRIMARY"),now);assertFalse(first.replayed());
  var again=s.record(a,cmd,enc,p,dx("J18.9","CONFIRMED","PRIMARY"),now);assertTrue(again.replayed());assertEquals(first.diagnosisId(),again.diagnosisId());
  assertEquals(1L,count("SELECT count(*) FROM encounter_diagnoses WHERE encounter_id=?",enc));
  assertEquals("CLINICIAN_ENTERED",str("SELECT source FROM encounter_diagnoses WHERE diagnosis_id=?",first.diagnosisId()));
  assertEquals(a.actorId().toString(),str("SELECT recorded_by::text FROM encounter_diagnoses WHERE diagnosis_id=?",first.diagnosisId()));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='diagnosis.recorded'",first.diagnosisId()));
  refused("command_id_reused",()->s.record(a,cmd,enc,p,dx("I10","CONFIRMED","SECONDARY"),now));
  refused("primary_exists",()->s.record(a,UUID.randomUUID(),enc,p,dx("A41.9","CONFIRMED","PRIMARY"),now));
  refused("code_already_recorded",()->s.record(a,UUID.randomUUID(),enc,p,dx("J18.9","PROVISIONAL","SECONDARY"),now));
  assertEquals(1L,count("SELECT count(*) FROM encounter_diagnoses WHERE encounter_id=?",enc),"refusals left nothing behind");
 }

 @Test void aPatientsDiagnosesInForceAreReadOverEveryVisit()throws Exception{
  ready();fixtures();var a=who();var s=svc(a);UUID p=patient(),old=UUID.randomUUID(),today=UUID.randomUUID(),other=patient();
  s.record(a,UUID.randomUUID(),old,p,dx("E11.9","CONFIRMED","PRIMARY"),now.minus(Duration.ofDays(400)));
  s.record(a,UUID.randomUUID(),old,p,dx("A90","RULED_OUT","SECONDARY"),now.minus(Duration.ofDays(400)));
  s.record(a,UUID.randomUUID(),today,p,dx("J06.9","SUSPECTED","PRIMARY"),now);
  s.record(a,UUID.randomUUID(),UUID.randomUUID(),other,dx("I10","CONFIRMED","PRIMARY"),now);
  var reader=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),ALL,Set.of(p));
  var rows=svc(reader).activeOfPatient(reader,p);
  assertEquals(List.of("J06.9","E11.9"),rows.stream().map(r->r.get("code")).toList(),"newest first, an earlier visit's illness stays, a ruled-out one does not");
  assertEquals(old.toString(),rows.get(1).get("encounterId"));
  refused("not_found",()->svc(reader).activeOfPatient(reader,other));
 }

 @Test void inputsAreValidatedAndNothingIsSuggested()throws Exception{
  ready();fixtures();var a=who();var s=svc(a);UUID enc=UUID.randomUUID(),p=patient();
  refused("invalid_diagnosis",()->s.record(a,UUID.randomUUID(),enc,p,new DiagnosisJdbc.Entry("MADE-UP","X1","d","CONFIRMED","PRIMARY",null,null),now));
  refused("invalid_diagnosis",()->s.record(a,UUID.randomUUID(),enc,p,new DiagnosisJdbc.Entry("ICD-10","bad code!","d","CONFIRMED","PRIMARY",null,null),now));
  refused("invalid_icd10_code",()->s.record(a,UUID.randomUUID(),enc,p,dx("Z99.99X","CONFIRMED","PRIMARY"),now));
  UUID apart=UUID.randomUUID();s.record(a,UUID.randomUUID(),apart,p,new DiagnosisJdbc.Entry("ICD-10","A09","Synthetic A09","CONFIRMED","SECONDARY",null,null,null,"ICD-10 WHO 2019"),now);
  assertEquals("ICD-10 WHO 2019",s.lineage(a,apart).getFirst().get("codeVersion"),"the edition the code was chosen from is kept with it");
  refused("invalid_diagnosis",()->s.record(a,UUID.randomUUID(),enc,p,new DiagnosisJdbc.Entry("ICD-10","J18.9"," ","CONFIRMED","PRIMARY",null,null),now));
  refused("invalid_diagnosis",()->s.record(a,UUID.randomUUID(),enc,p,dx("J18.9","LIKELY","PRIMARY"),now));
  refused("invalid_diagnosis",()->s.record(a,UUID.randomUUID(),enc,p,dx("J18.9","CONFIRMED","BOSS"),now));
  var readOnly=who(tenant,fac,Set.of("diagnosis:read"));
  refused("permission_denied",()->svc(readOnly).record(readOnly,UUID.randomUUID(),enc,p,dx("J18.9","CONFIRMED","PRIMARY"),now));
  var recordOnly=who(tenant,fac,Set.of("diagnosis:record"));
  UUID id=s.record(a,UUID.randomUUID(),enc,p,dx("J18.9","CONFIRMED","PRIMARY"),now).diagnosisId();
  refused("permission_denied",()->svc(recordOnly).supersede(recordOnly,UUID.randomUUID(),id,dx("J18.9","PROVISIONAL","PRIMARY"),now));
  refused("permission_denied",()->svc(recordOnly).markEnteredInError(recordOnly,id,"WRONG_PATIENT",now));
  refused("permission_denied",()->svc(recordOnly).lineage(recordOnly,enc));
  refused("not_found",()->s.record(a,UUID.randomUUID(),enc,UUID.randomUUID(),dx("I10","CONFIRMED","SECONDARY"),now));
  assertEquals(1L,count("SELECT count(*) FROM encounter_diagnoses WHERE encounter_id=?",enc));
  assertEquals(0L,count("SELECT count(*) FROM encounter_diagnoses WHERE source<>'CLINICIAN_ENTERED'"));
 }

 @Test void aCorrectionSupersedesAndNeverOverwritesAndAnErrorIsMarkedNotDeleted()throws Exception{
  ready();fixtures();var a=who();var s=svc(a);UUID enc=UUID.randomUUID(),p=patient();
  UUID v1=s.record(a,UUID.randomUUID(),enc,p,dx("J18.9","SUSPECTED","PRIMARY"),now).diagnosisId();
  UUID cmd=UUID.randomUUID();var v2=s.supersede(a,cmd,v1,dx("J18.9","CONFIRMED","PRIMARY"),now);
  assertTrue(s.supersede(a,cmd,v1,dx("J18.9","CONFIRMED","PRIMARY"),now).replayed());
  assertEquals("SUPERSEDED",str("SELECT status FROM encounter_diagnoses WHERE diagnosis_id=?",v1));
  assertEquals("SUSPECTED",str("SELECT certainty FROM encounter_diagnoses WHERE diagnosis_id=?",v1),"the earlier assertion is preserved");
  assertEquals(v1.toString(),str("SELECT supersedes_id::text FROM encounter_diagnoses WHERE diagnosis_id=?",v2.diagnosisId()));
  refused("diagnosis_closed",()->s.supersede(a,UUID.randomUUID(),v1,dx("J18.9","RULED_OUT","PRIMARY"),now));
  assertEquals(1L,count("SELECT count(*) FROM encounter_diagnoses WHERE encounter_id=? AND status='ACTIVE' AND diagnosis_role='PRIMARY'",enc));
  refused("invalid_reason",()->s.markEnteredInError(a,v2.diagnosisId(),"typo",now));
  s.markEnteredInError(a,v2.diagnosisId(),"WRONG_PATIENT",now);
  assertEquals("ENTERED_IN_ERROR",str("SELECT status FROM encounter_diagnoses WHERE diagnosis_id=?",v2.diagnosisId()));
  refused("diagnosis_closed",()->s.markEnteredInError(a,v2.diagnosisId(),"WRONG_PATIENT",now));
  assertEquals(2,s.lineage(a,enc).size(),"full lineage keeps both rows");
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='diagnosis.entered_in_error'",v2.diagnosisId()));
  var ok=s.record(a,UUID.randomUUID(),enc,p,dx("A41.9","CONFIRMED","PRIMARY"),now);
  assertNotNull(ok.diagnosisId(),"after the error is closed a new primary can be recorded");
 }

 @Test void differentialsAreSuspectedAndAttachToALiveDiagnosisOfTheSameEncounter()throws Exception{
  ready();fixtures();var a=who();var s=svc(a);UUID enc=UUID.randomUUID(),other=UUID.randomUUID(),p=patient();
  UUID lead=s.record(a,UUID.randomUUID(),enc,p,dx("R07.4","PROVISIONAL","PRIMARY"),now).diagnosisId();
  var alt=new DiagnosisJdbc.Entry("ICD-10","I21.9","Synthetic MI","SUSPECTED","SECONDARY",lead,null);
  assertNotNull(s.record(a,UUID.randomUUID(),enc,p,alt,now).diagnosisId());
  refused("differential_must_be_suspected",()->s.record(a,UUID.randomUUID(),enc,p,new DiagnosisJdbc.Entry("ICD-10","K21.9","Synthetic GERD","CONFIRMED","SECONDARY",lead,null),now));
  refused("invalid_differential",()->s.record(a,UUID.randomUUID(),other,p,new DiagnosisJdbc.Entry("ICD-10","K21.9","Synthetic GERD","SUSPECTED","SECONDARY",lead,null),now));
  refused("invalid_differential",()->s.record(a,UUID.randomUUID(),enc,p,new DiagnosisJdbc.Entry("ICD-10","K21.9","Synthetic GERD","SUSPECTED","SECONDARY",UUID.randomUUID(),null),now));
 }

 @Test void concurrentPrimaryDiagnosesAdmitExactlyOne()throws Exception{
  ready();fixtures();var a=who();UUID enc=UUID.randomUUID(),p=patient();int n=8;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<n;i++){final int k=i;fs.add(pool.submit(()->{go.await();try{svc(a).record(a,UUID.randomUUID(),enc,p,dx("Z0"+k+".1","CONFIRMED","PRIMARY"),now);return true;}catch(DiagnosisJdbc.Refused e){return false;}}));}
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(1L,count("SELECT count(*) FROM encounter_diagnoses WHERE encounter_id=?",enc));
 }

 @Test void scopeIsolationAndDatabaseProtectionOfTheLedger()throws Exception{
  ready();fixtures();var a=who();UUID enc=UUID.randomUUID(),p=patient();
  UUID id=svc(a).record(a,UUID.randomUUID(),enc,p,dx("J18.9","CONFIRMED","PRIMARY"),now).diagnosisId();
  for(var other:List.of(who(tenant,fac2,ALL),who(tenant2,fac3,ALL))){
   assertTrue(svc(other).lineage(other,enc).isEmpty());
   refused("not_found",()->svc(other).markEnteredInError(other,id,"WRONG_PATIENT",now));
   refused("not_found",()->svc(other).supersede(other,UUID.randomUUID(),id,dx("J18.9","PROVISIONAL","PRIMARY"),now));
   refused("not_found",()->svc(other).record(other,UUID.randomUUID(),enc,p,dx("I10","CONFIRMED","SECONDARY"),now));
  }
  for(String sql:List.of("DELETE FROM encounter_diagnoses","UPDATE encounter_diagnoses SET code='X99'","UPDATE encounter_diagnoses SET certainty='RULED_OUT'","UPDATE encounter_diagnoses SET source='CLINICIAN_ENTERED',status='ACTIVE'")){
   try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);assertThrows(SQLException.class,()->{try(Statement st=c.createStatement()){st.execute(sql);}},sql);}
  }
  assertEquals("J18.9",str("SELECT code FROM encounter_diagnoses WHERE diagnosis_id=?",id));
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE encounter_diagnoses SET code='X99' WHERE diagnosis_id=?",id),"even the owner cannot rewrite content");}
 }
}
