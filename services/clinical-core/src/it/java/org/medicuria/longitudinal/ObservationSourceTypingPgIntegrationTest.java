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
import org.medicuria.observation.ObservationAdmissionGuard;
import org.medicuria.observation.ObservationPorts.DeviceClaim;
import org.medicuria.observation.ObservationPorts.DeviceStatus;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M06 typed observation provenance (DEVICE_VERIFIED / MANUAL_ENTRY / PATIENT_REPORTED) on a REAL PostgreSQL 18.6 as the restricted runtime
 * role. Drives the existing ObservationActions and the encrypted case aggregate; nothing is reimplemented. Synthetic data only.
 */
final class ObservationSourceTypingPgIntegrationTest {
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
 private final ClinicalCaseCore core=new ClinicalCaseCore(new LongitudinalJdbcPersistence(source(),KEYS));
 private final ObservationAdmissionGuard guard=new ObservationAdmissionGuard(null,null,(tenant,facility,ref)->
   scope.tenant().equals(tenant)&&scope.facility().equals(facility)&&ref.equals("pulse-oximeter-7")
     ?DeviceStatus.REGISTERED_ACTIVE:DeviceStatus.UNKNOWN);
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
 private long revision()throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){s.setObject(1,scope.encounter());try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private Command cmd()throws SQLException{return new Command(UUID.randomUUID(),revision(),Instant.parse("2026-10-31T09:00:00Z").plusSeconds(++tick));}
 private void enc(String op,Map<String,String> arg)throws SQLException{EncounterActions.run(core,scope,nurse,cmd(),op,arg);}
 private void obs(Actor who,String op,Map<String,String> arg)throws SQLException{ObservationActions.run(core,scope,who,cmd(),op,arg,
   o->guard.requireVerifiedDevice(new DeviceClaim(scope.tenant(),scope.facility(),scope.patient(),o.device,o.code,o.unit,o.measuredAt)),in->{});}
 private State load(){State[] out=new State[1];new LongitudinalJdbcPersistence(source(),KEYS).transaction(scope,tx->{out[0]=tx.loadLocked();return null;});return out[0];}
 private void capture(UUID id)throws SQLException{
  obs(nurse,"observation.capture_numeric",Map.of("observationId",id.toString(),"code","local:pulse","value","82","unit","/min","measuredAt",MEASURED));
 }
 private static Map<String,String> src(UUID id,String s){return Map.of("observationId",id.toString(),"source",s);}
 private static Map<String,String> dev(UUID id){return Map.of("observationId",id.toString(),"device","pulse-oximeter-7");}
 private static Map<String,String> only(UUID id){return Map.of("observationId",id.toString());}

 @Test void aDeviceVerifiedSourceNeedsADeviceAndTheDeviceCannotBeDroppedBeforeVerification()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();capture(id);
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_source",src(id,"DEVICE_VERIFIED:oximeter")),"no device attached yet");
  obs(nurse,"observation.attach_device",dev(id));
  obs(nurse,"observation.attach_source",src(id,"DEVICE_VERIFIED:oximeter"));
  assertEquals("DEVICE_VERIFIED",ObservationActions.sourceType(load().observations.get(id)));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_device",
    Map.of("observationId",id.toString(),"device","another-device")));
  assertEquals("pulse-oximeter-7",load().observations.get(id).device);
  obs(nurse,"observation.request_verification",only(id));obs(checker,"observation.verify",only(id));
  assertEquals(Observation.Status.VERIFIED,load().observations.get(id).status);
 }

 @Test void manualAndPatientReportedValuesCannotClaimADevice()throws Exception{
  ready();activate();UUID manual=UUID.randomUUID(),reported=UUID.randomUUID();capture(manual);capture(reported);
  obs(nurse,"observation.attach_source",src(manual,"MANUAL_ENTRY"));
  obs(nurse,"observation.attach_source",src(reported,"PATIENT_REPORTED:home cuff, patient-read"));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_device",dev(manual)));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_device",dev(reported)));
  assertTrue(load().observations.get(manual).device==null||load().observations.get(manual).device.isEmpty());
  assertEquals("PATIENT_REPORTED",ObservationActions.sourceType(load().observations.get(reported)));
  obs(nurse,"observation.request_verification",only(reported));obs(checker,"observation.verify",only(reported));
  assertEquals("PATIENT_REPORTED",ObservationActions.sourceType(load().observations.get(reported)),"verification does not change provenance");
 }

 @Test void existingDeviceReferenceCannotBeRelabeledAsAManualOrPatientReportedSource()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();capture(id);
  obs(nurse,"observation.attach_device",dev(id));
  long before=revision();
  for(String source:List.of("MANUAL_ENTRY","PATIENT_REPORTED:fixture")){
   assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_source",src(id,source)));
  }
  assertEquals(before,revision());
  assertEquals("UNTYPED",ObservationActions.sourceType(load().observations.get(id)));
 }

 @Test void provenanceIsSetOnceAndLegacyUntypedSourcesStillWork()throws Exception{
  ready();activate();UUID id=UUID.randomUUID(),legacy=UUID.randomUUID();capture(id);capture(legacy);
  obs(nurse,"observation.attach_source",src(id,"MANUAL_ENTRY"));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_source",src(id,"PATIENT_REPORTED")),"provenance cannot be rewritten");
  assertEquals("MANUAL_ENTRY",ObservationActions.sourceType(load().observations.get(id)));
  obs(nurse,"observation.attach_source",src(legacy,"nurse-verified-manual"));
  assertEquals("UNTYPED",ObservationActions.sourceType(load().observations.get(legacy)));
  obs(nurse,"observation.attach_device",dev(legacy));
  assertEquals("pulse-oximeter-7",load().observations.get(legacy).device,"untyped legacy sources keep the old behaviour");
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.add_metadata",Map.of("observationId",id.toString(),"key","evidence-source","metadata","DEVICE_VERIFIED")),"the provenance key cannot be forged through metadata");
 }

 @Test void aCorrectionCarriesItsOwnProvenance()throws Exception{
  ready();activate();UUID id=UUID.randomUUID(),fix=UUID.randomUUID();capture(id);
  obs(nurse,"observation.attach_source",src(id,"MANUAL_ENTRY"));obs(nurse,"observation.request_verification",only(id));obs(checker,"observation.verify",only(id));
  obs(nurse,"observation.capture_correction",Map.of("observationId",fix.toString(),"priorId",id.toString(),"code","local:pulse","value","83","unit","/min","measuredAt","2026-10-31T09:04:00Z"));
  assertThrows(IllegalStateException.class,()->obs(nurse,"observation.attach_source",src(fix,"DEVICE_VERIFIED")),"the correction has no device of its own");
  obs(nurse,"observation.attach_device",dev(fix));obs(nurse,"observation.attach_source",src(fix,"DEVICE_VERIFIED"));
  assertEquals("MANUAL_ENTRY",ObservationActions.sourceType(load().observations.get(id)),"the corrected value keeps its original provenance");
  assertEquals("DEVICE_VERIFIED",ObservationActions.sourceType(load().observations.get(fix)));
 }
}
