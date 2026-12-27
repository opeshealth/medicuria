package org.medicuria.registration;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 to M02: the relay claims only patient.identity.proofs_revoked under the restricted dispatcher role and hands each one to the scheduling service with
 * the event id as Idempotency-Key and inbox id. M02 is an in-memory double with the published answer (the real M02 side is
 * SchedulingLocalProofIntegrationTest in scheduling-core). Synthetic data only.
 */
final class PatientProofRevocationRelayPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection dispatcher()throws SQLException{
  String user=env("MEDICURIA_CC_TEST_DISPATCHER_USER"),password=env("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD");
  Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),user==null?"medicuria_outbox_dispatcher":user,password==null?"cc-ci-only":password);
  c.setAutoCommit(false);return c;
 }
 private static void exec(Connection c,String sql,Object...args)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.executeUpdate();}}
 private static String one(String sql,Object...args)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),patient=UUID.randomUUID();
 private final List<Map<String,Object>> sent=new ArrayList<>();private final List<UUID> keys=new ArrayList<>();
 private boolean down;private Instant now=Instant.now().plusSeconds(1);
 private final ServiceReader m02=new ServiceReader(){
  @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("the relay never reads");}
  @Override public Reply command(TrustedAccessContext a,String path,UUID key,Map<String,Object> body){
   assertEquals("/api/v1/scheduling/patient-proofs/revocations",path);assertEquals(fac,a.facilityId());
   if(down)throw new SafetyRefused("unavailable");
   sent.add(body);keys.add(key);return new Reply(200,Map.of("status","REVOKED","revoked",1));
  }
 };
 private UUID event(String type)throws SQLException{
  UUID id=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'patient',?,2,?,1,?,'{}'::jsonb)",tenant,fac,id,patient,type,UUID.randomUUID());}
  return id;
 }
 private void round(){now=now.plusSeconds(600);PatientProofRevocationRelay.runner(m02,PatientProofRevocationRelayPgIntegrationTest::dispatcher,Clock.fixed(now,ZoneOffset.UTC)).runOnce();}

 @Test void onlyTheRevocationIsClaimedAnOutageKeepsItPendingAndTheEventIdIsTheKey()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  try(Connection c=admin()){
   exec(c,"UPDATE clinical_outbox SET delivered_at=now() WHERE delivered_at IS NULL AND dead_lettered_at IS NULL"); // events of earlier tests are not ours
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"R1-"+fac);
  }
  UUID other=event("patient.demographics.updated"),revoked=event(PatientProofRevocationRelay.EVENT);
  down=true;round();
  assertTrue(sent.isEmpty());
  assertNull(one("SELECT delivered_at FROM clinical_outbox WHERE event_id=?",revoked));assertNull(one("SELECT dead_lettered_at FROM clinical_outbox WHERE event_id=?",revoked));
  assertEquals("M02_UNAVAILABLE",one("SELECT last_error_class FROM clinical_outbox WHERE event_id=?",revoked));
  down=false;round();
  assertEquals(List.of(Map.of("patientRef",patient.toString(),"reason","IDENTITY_CHANGED","sourceEventId",revoked.toString())),sent);
  assertEquals(List.of(revoked),keys,"the outbox event id is the Idempotency-Key");
  assertNotNull(one("SELECT delivered_at FROM clinical_outbox WHERE event_id=?",revoked));
  assertNull(one("SELECT delivered_at FROM clinical_outbox WHERE event_id=?",other),"another patient event stays pending for its own consumer");
  assertEquals("0",one("SELECT delivery_attempts FROM clinical_outbox WHERE event_id=?",other));
  round();assertEquals(1,sent.size(),"a delivered event is not sent again");
 }
 /** A death, and a mark taken back, go to scheduling and then to the portal. Without a portal scheduling still hears of both. */
 @Test void theDeathMarkReachesThePortalToo()throws Exception{
  List<Map<String,Object>> marks=new ArrayList<>();boolean[] away={true};
  ServiceReader portal=new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("the relay never reads");}
   @Override public Reply command(TrustedAccessContext a,String path,UUID key,Map<String,Object> body){
    assertEquals("/api/v1/portal/patient-deaths",path);assertEquals(key.toString(),body.get("sourceEventId"));
    if(away[0])throw new SafetyRefused("unavailable");
    marks.add(body);return new Reply(200,Map.of("status","RECORDED"));
   }
  };
  var relay=new PatientProofRevocationRelay(m02,portal);
  UUID dead=UUID.randomUUID(),back=UUID.randomUUID();
  var death=new org.medicuria.events.ClinicalOutboxDispatcher.Event(tenant,fac,dead,"patient_death",patient,1,PatientProofRevocationRelay.DEATH,1,dead,"{}",1);
  var corrected=new org.medicuria.events.ClinicalOutboxDispatcher.Event(tenant,fac,back,"patient_death",patient,2,PatientProofRevocationRelay.DEATH_CORRECTED,1,back,"{}",1);
  assertThrows(org.medicuria.events.ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(death));
  away[0]=false;relay.publish(death);relay.publish(corrected);
  assertEquals(List.of(Map.of("patientRef",patient.toString(),"revision",1L,"deceased",true,"sourceEventId",dead.toString()),
   Map.of("patientRef",patient.toString(),"revision",2L,"deceased",false,"sourceEventId",back.toString())),marks);
  assertEquals(List.of("DECEASED","DECEASED","DEATH_CORRECTED"),sent.stream().map(x->x.get("reason")).toList(),"the death, its repeat, and the correction");
  new PatientProofRevocationRelay(m02,null).publish(corrected);
  assertEquals("DEATH_CORRECTED",sent.getLast().get("reason"),"reception books again also where there is no portal");assertEquals(back,keys.getLast());assertEquals(2,marks.size());
 }
 /** Theatre, the blood bank and transport hear of a death; without an answer the event waits and the repeat carries the same id. */
 @Test void theDeathReachesTheOperationsService()throws Exception{
  List<Map<String,Object>> facts=new ArrayList<>();List<UUID> ids=new ArrayList<>();boolean[] away={true};
  ServiceReader operations=new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("the relay never reads");}
   @Override public Reply command(TrustedAccessContext a,String path,UUID key,Map<String,Object> body){
    assertEquals("/api/v1/operations/patient-facts",path);ids.add(key);
    if(away[0])throw new SafetyRefused("unavailable");
    facts.add(body);return new Reply(200,Map.of("status","RECORDED"));
   }
  };
  var relay=new PatientProofRevocationRelay(m02,null,operations);UUID dead=UUID.randomUUID(),back=UUID.randomUUID();
  var death=new org.medicuria.events.ClinicalOutboxDispatcher.Event(tenant,fac,dead,"patient_death",patient,1,PatientProofRevocationRelay.DEATH,1,dead,"{}",1);
  assertThrows(org.medicuria.events.ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(death));
  away[0]=false;relay.publish(death);
  relay.publish(new org.medicuria.events.ClinicalOutboxDispatcher.Event(tenant,fac,back,"patient_death",patient,2,PatientProofRevocationRelay.DEATH_CORRECTED,1,back,"{}",1));
  assertEquals(List.of("DECEASED","DEATH_CORRECTED"),facts.stream().map(x->x.get("kind")).toList());assertEquals(List.of(dead,dead,back),ids);
 }
}
