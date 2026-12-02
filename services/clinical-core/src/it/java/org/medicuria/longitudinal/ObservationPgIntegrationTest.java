package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * MEGA-600 M06 observations and vitals on a REAL disposable PostgreSQL 18.6 as the restricted runtime role (R002 overlay).
 * Drives the EXISTING ObservationActions / EncounterActions / ClinicalCaseCore / LongitudinalJdbcPersistence; nothing is reimplemented.
 * Synthetic data only. The shared aggregate's persistence is also covered by the M04 PR's LongitudinalPgIntegrationTest.
 */
final class ObservationPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "kms-test";}public SecretKey activeKey(){return KEY;}public SecretKey resolve(String id){return KEY;}};

 private final UUID NURSE=UUID.randomUUID(),CHECKER=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private static final Set<String> ALL=Set.of("encounter.write","encounter.assign","encounter.discharge.authorize","observation.write","observation.verify","observation.invalidate","observation.read");
 private final Actor nurse=new Actor(NURSE,ALL),checker=new Actor(CHECKER,ALL);
 private Actor without(UUID id,String cap){Set<String> c=new HashSet<>(ALL);c.remove(cap);return new Actor(id,c);}
 private final ClinicalCaseCore core=new ClinicalCaseCore(new LongitudinalJdbcPersistence(source(),KEYS));
 private int tick=0;
 private static final String MEASURED="2026-10-31T08:59:00Z";

 private void activate()throws SQLException{
  Instant now=Instant.now();
  var id=new TrustedAccessContext(scope.tenant(),scope.facility(),NURSE,Set.of("encounter.provision"),Set.of(scope.patient()));
  var proof=new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),NURSE,scope.patient(),now.minusSeconds(10),now.plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
  TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(id,proof,scope,now);
  enc("encounter.checkin",Map.of());enc("encounter.activate",Map.of());
 }
 private long revision()throws SQLException{return count("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",scope.encounter());}
 private long count(String sql,Object...args)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private Command cmd()throws SQLException{return new Command(UUID.randomUUID(),revision(),Instant.parse("2026-10-31T09:00:00Z").plusSeconds(++tick));}
 private void enc(String op,Map<String,String> arg)throws SQLException{EncounterActions.run(core,scope,nurse,cmd(),op,arg);}
 private void obs(Actor who,String op,Map<String,String> arg)throws SQLException{ObservationActions.run(core,scope,who,cmd(),op,arg);}
 private State load(){State[] out=new State[1];new LongitudinalJdbcPersistence(source(),KEYS).transaction(scope,tx->{out[0]=tx.loadLocked();return null;});return out[0];}
 private static Map<String,String> num(UUID id,String code,String value,String unit,String measuredAt){
  return Map.of("observationId",id.toString(),"code",code,"value",value,"unit",unit,"measuredAt",measuredAt);
 }
 private static Map<String,String> only(UUID id){return Map.of("observationId",id.toString());}
 private void verified(UUID id,String value)throws SQLException{
  obs(nurse,"observation.capture_numeric",num(id,"local:pulse",value,"/min",MEASURED));obs(nurse,"observation.request_verification",only(id));obs(checker,"observation.verify",only(id));
 }

 @Test void captureVerificationAndRejectionNeedAnIndependentVerifierWithTheCapability()throws Exception{
  ready();activate();UUID id=UUID.randomUUID(),bad=UUID.randomUUID();
  obs(nurse,"observation.capture_numeric",num(id,"local:pulse","82","/min",MEASURED));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.verify",only(id)),"a measurement must be requested for verification first");
  obs(nurse,"observation.request_verification",only(id));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.verify",only(id)),"nobody verifies their own measurement");
  assertThrows(SecurityException.class,()->obs(without(CHECKER,"observation.verify"),"observation.verify",only(id)),"the verify capability is required");
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_device",Map.of("observationId",id.toString(),"device","pulse-oximeter-7")),"a pending measurement can no longer be edited");
  obs(checker,"observation.verify",only(id));
  assertEquals(Observation.Status.VERIFIED,load().observations.get(id).status);assertEquals(CHECKER,load().observations.get(id).verifier);
  obs(nurse,"observation.capture_numeric",num(bad,"local:pulse","200","/min",MEASURED));obs(nurse,"observation.request_verification",only(bad));
  obs(checker,"observation.reject",Map.of("observationId",bad.toString(),"reason","Probe was not attached"));
  Observation rejected=load().observations.get(bad);assertEquals(Observation.Status.REJECTED,rejected.status);assertEquals("200",rejected.value,"a rejected value is kept, never silently dropped");
 }

 @Test void invalidMeasurementsAreRefusedAndNothingIsPersistedForThem()throws Exception{
  ready();activate();long before=revision();
  for(String value:List.of("abc","NaN","Infinity","-Infinity",""))
   assertThrows(RuntimeException.class,()->obs(nurse,"observation.capture_numeric",num(UUID.randomUUID(),"local:pulse",value,"/min",MEASURED)),"value '"+value+"'");
  assertThrows(RuntimeException.class,()->obs(nurse,"observation.capture_numeric",num(UUID.randomUUID(),"local:pulse","82","/min","not-a-time")),"an unparsable measurement time");
  assertThrows(RuntimeException.class,()->obs(nurse,"observation.capture_numeric",Map.of("observationId",UUID.randomUUID().toString(),"code","local:pulse","value","82")),"missing fields");
  assertThrows(RuntimeException.class,()->obs(nurse,"observation.capture_numeric",Map.of("observationId",UUID.randomUUID().toString(),"code","local:pulse","value","82","unit","/min","measuredAt",MEASURED,"extra","x")),"unknown fields");
  UUID dup=UUID.randomUUID();obs(nurse,"observation.capture_numeric",num(dup,"local:pulse","82","/min",MEASURED));long afterOne=revision();
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.capture_numeric",num(dup,"local:pulse","99","/min",MEASURED)),"a duplicate observation id is refused");
  assertEquals(afterOne,revision());assertEquals("82",load().observations.get(dup).value);
  assertEquals(before+1,afterOne,"only the single valid capture advanced the revision");
  assertEquals(afterOne,count("SELECT count(*) FROM medicuria_longitudinal_events_quarantine WHERE encounter_id=?",scope.encounter()));
 }

 @Test void aCorrectionKeepsTheOriginalAndTheLineageIsReconstructable()throws Exception{
  ready();activate();UUID first=UUID.randomUUID(),second=UUID.randomUUID(),third=UUID.randomUUID();
  verified(first,"82");
  obs(nurse,"observation.capture_correction",Map.of("observationId",second.toString(),"priorId",first.toString(),"code","local:pulse","value","83","unit","/min","measuredAt","2026-10-31T09:04:00Z"));
  assertEquals(Observation.Status.CORRECTED,load().observations.get(first).status);assertEquals("82",load().observations.get(first).value,"the original value is never overwritten");
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.verify_correction",only(second)),"a correction is still pending verification");
  obs(nurse,"observation.request_verification",only(second));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.verify_correction",only(second)),"the author cannot verify their own correction");
  obs(checker,"observation.verify_correction",only(second));
  assertThrows(SecurityException.class,()->obs(nurse,"observation.capture_correction",Map.of("observationId",third.toString(),"priorId",UUID.randomUUID().toString(),"code","local:pulse","value","84","unit","/min","measuredAt",MEASURED)),"a correction needs an existing prior");
  assertThrows(RuntimeException.class,()->obs(nurse,"observation.capture_correction",Map.of("observationId",third.toString(),"priorId",second.toString(),"code","local:temperature","value","37","unit","Cel","measuredAt",MEASURED)),"a correction keeps the same code");
  State s=load();
  List<Observation> lineage=ObservationActions.correctionLineage(s,scope,nurse,second);
  assertEquals(List.of(first,second),lineage.stream().map(o->o.id).toList(),"lineage from the correction reveals its predecessor");
  assertEquals(2,ObservationActions.correctionLineage(s,scope,nurse,first).size());
  assertTrue(auditValid(s));
 }

 @Test void invalidationNeedsItsCapabilityAndAReasonAndKeepsTheRecord()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();verified(id,"82");
  assertThrows(SecurityException.class,()->obs(without(NURSE,"observation.invalidate"),"observation.invalidate",Map.of("observationId",id.toString(),"reason","wrong patient")));
  assertThrows(RuntimeException.class,()->obs(nurse,"observation.invalidate",Map.of("observationId",id.toString())),"a reason is required");
  obs(nurse,"observation.invalidate",Map.of("observationId",id.toString(),"reason","Measured on the wrong patient"));
  Observation o=load().observations.get(id);assertEquals(Observation.Status.INVALIDATED,o.status);assertEquals("82",o.value);
  assertEquals("Measured on the wrong patient",o.invalidationReason);
 }

 @Test void measurementTimeAndRecordingTimeAreDistinctAndTheTimelineIsOrdered()throws Exception{
  ready();activate();UUID late=UUID.randomUUID(),early=UUID.randomUUID(),middle=UUID.randomUUID();
  obs(nurse,"observation.capture_numeric",num(late,"local:pulse","90","/min","2026-10-31T08:59:30Z"));
  obs(nurse,"observation.capture_numeric",num(early,"local:pulse","80","/min","2026-10-31T08:50:00Z"));
  obs(nurse,"observation.capture_numeric",num(middle,"local:pulse","85","/min","2026-10-31T08:55:00Z"));
  obs(nurse,"observation.capture_numeric",num(UUID.randomUUID(),"local:temperature","37.0","Cel","2026-10-31T08:56:00Z"));
  State s=load();
  assertEquals(List.of(early,middle,late),ObservationActions.timeline(s,scope,nurse,"local:pulse",10).stream().map(o->o.id).toList(),"ordered by measurement time, not by entry order");
  assertEquals(1,ObservationActions.timeline(s,scope,nurse,"local:pulse",1).size());
  assertThrows(IllegalArgumentException.class,()->ObservationActions.timeline(s,scope,nurse,"local:pulse",0));
  assertThrows(IllegalArgumentException.class,()->ObservationActions.timeline(s,scope,nurse,"local:pulse",501));
  assertThrows(SecurityException.class,()->ObservationActions.timeline(s,scope,without(NURSE,"observation.read"),"local:pulse",10));
  assertThrows(SecurityException.class,()->ObservationActions.timeline(s,new Scope(scope.tenant(),scope.facility(),UUID.randomUUID(),scope.encounter()),nurse,"local:pulse",10),"another patient's scope");
  // recording time (the command time chain) is a different clock from the measurement time stored in the snapshot
  try(Connection c=admin();PreparedStatement p=c.prepareStatement("SELECT occurred_at FROM medicuria_longitudinal_events_quarantine WHERE encounter_id=? AND action='observation.capture_numeric' ORDER BY revision LIMIT 1")){
   p.setObject(1,scope.encounter());try(ResultSet r=p.executeQuery()){r.next();Instant recorded=r.getTimestamp(1).toInstant();
    assertTrue(recorded.isAfter(Instant.parse("2026-10-31T08:59:30Z")),"the audit records when it was entered");assertEquals(Instant.parse("2026-10-31T08:59:30Z"),load().observations.get(late).measuredAt);}}
 }

 @Test void observationSetsCompleteOnlyWhenEveryMemberIsVerified()throws Exception{
  ready();activate();UUID set=UUID.randomUUID(),a=UUID.randomUUID(),b=UUID.randomUUID();
  verified(a,"82");obs(nurse,"observation.capture_numeric",num(b,"local:respiratory-rate","16","/min",MEASURED));
  obs(nurse,"observation.create_set",Map.of("setId",set.toString()));
  obs(nurse,"observation.join_set",Map.of("setId",set.toString(),"observationId",a.toString()));obs(nurse,"observation.join_set",Map.of("setId",set.toString(),"observationId",b.toString()));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.complete_set",Map.of("setId",set.toString())),"a set with an unverified member cannot be completed");
  obs(nurse,"observation.request_verification",only(b));obs(checker,"observation.verify",only(b));
  obs(nurse,"observation.complete_set",Map.of("setId",set.toString()));
  assertTrue(load().verifiedSets.contains(set));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.join_set",Map.of("setId",set.toString(),"observationId",UUID.randomUUID().toString())),"a completed set is closed");
 }

 @Test void measurementsAreRefusedBeforeActivationAndAfterClosureAndTheirTextIsEncrypted()throws Exception{
  ready();Instant now=Instant.now();
  var id=new TrustedAccessContext(scope.tenant(),scope.facility(),NURSE,Set.of("encounter.provision"),Set.of(scope.patient()));
  var proof=new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),NURSE,scope.patient(),now.minusSeconds(10),now.plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
  TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(id,proof,scope,now);
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.capture_numeric",num(UUID.randomUUID(),"local:pulse","82","/min",MEASURED)),"no measurement before the encounter is active");
  enc("encounter.checkin",Map.of());enc("encounter.activate",Map.of());enc("encounter.assign_clinician",Map.of("clinicianId",NURSE.toString()));
  UUID kept=UUID.randomUUID();verified(kept,"4711.5");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE position(convert_to('4711.5','UTF8') in encrypted_snapshot)>0"),"clinical values are ciphertext");
  enc("encounter.submit_discharge_plan",Map.of("plan","Synthetic clinician-authored discharge plan"));
  EncounterActions.run(core,scope,checker,cmd(),"encounter.authorize_discharge",Map.of("authority","Verified responsible clinician attestation"));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.capture_numeric",num(UUID.randomUUID(),"local:pulse","82","/min",MEASURED)),"no new measurement after closure");
  assertEquals(Observation.Status.VERIFIED,load().observations.get(kept).status);
 }

 /** Documents CURRENT behaviour that confirms two gaps: units are free text (no UCUM check) and no reference range or critical flag exists. */
 @Test void confirmedGapsUnitsAreFreeTextAndThereIsNoRangeOrCriticalLogic()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();
  obs(nurse,"observation.capture_numeric",num(id,"local:pulse","9999","banana",MEASURED));
  Observation o=load().observations.get(id);
  assertEquals("banana",o.unit,"no UCUM unit validation exists");
  assertEquals(Observation.Status.CAPTURED,o.status,"an absurd value raises no flag, escalation or automatic diagnosis");
  assertTrue(Arrays.stream(Observation.class.getDeclaredFields()).noneMatch(f->f.getName().toLowerCase().contains("range")||f.getName().toLowerCase().contains("critical")),"no reference-range or critical-result field exists");
 }
}
