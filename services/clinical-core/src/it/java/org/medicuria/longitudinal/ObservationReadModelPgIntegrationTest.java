package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.observation.ObservationAdmissionGuard;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M06 additive read-model fields (source type, replaces, verifier, device) through the real gateway and encrypted aggregate on PostgreSQL 18.6 as the
 * restricted NOBYPASSRLS runtime role, with wrong-role, cross-facility and wrong-patient refusals. Synthetic identifiers and values only.
 */
final class ObservationReadModelPgIntegrationTest {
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
 private static final Set<String> CAPS=Set.of("encounter.write","observation.write","observation.verify","observation.read");
 private static final String CODE="synthetic-code";
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),patient=UUID.randomUUID(),encounter=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),checker=UUID.randomUUID();
 private final Scope scope=new Scope(tenant,fac,patient,encounter);
 private LongitudinalAuthenticatedGateway gw=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS));
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static TrustedClinicalAccessEvidence proof(TrustedAccessContext id,UUID patient,Instant now){
  return new TrustedClinicalAccessEvidence(id.tenantId(),id.facilityId(),id.actorId(),patient,now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,id.capabilities());
 }
 private TrustedAccessContext ctx(UUID actor,UUID facility,Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(tenant,facility,actor,caps,patients);}
 private TrustedAccessContext staff(UUID actor){return ctx(actor,fac,CAPS,Set.of(patient));}
 private long revision()throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){
   s.setObject(1,encounter);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private void send(UUID actor,String op,Map<String,String> in)throws SQLException{
  var who=staff(actor);Instant now=Instant.now().truncatedTo(ChronoUnit.MICROS);
  gw.command(who,proof(who,patient,now),scope,new Command(UUID.randomUUID(),revision(),now),op,in,now);
 }
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"RM1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"RM2-"+fac2);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);
  }
  Instant now=Instant.now();var prov=ctx(nurse,fac,Set.of("encounter.provision"),Set.of(patient));
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(prov,proof(prov,patient,now),scope,now);
  send(nurse,"encounter.checkin",Map.of());send(nurse,"encounter.activate",Map.of());
 }
 private void capture(UUID id,String value,String at)throws SQLException{
  send(nurse,"observation.capture_numeric",Map.of("observationId",id.toString(),"code",CODE,"value",value,"unit","synthetic-unit","measuredAt",at));
 }
 private List<LongitudinalAuthenticatedGateway.ObservationView> page(TrustedAccessContext who){
  Instant now=Instant.now();return gw.observationPage(who,proof(who,patient,now),scope,CODE,null,10,now).rows();
 }
 private List<LongitudinalAuthenticatedGateway.ObservationView> lineage(TrustedAccessContext who,UUID id){
  Instant now=Instant.now();return gw.observationLineage(who,proof(who,patient,now),scope,id,now);
 }

 private void useRegistry(DeviceSourceRegistry registry){
  gw=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS),
    new ObservationAdmissionGuard(null,null,registry),null,org.medicuria.observation.ObservationAlertJdbc::record);
 }

 @Test void deviceClaimsRequireCurrentScopedEvidenceThroughIndependentVerification()throws Exception{
  ready();start();
  UUID id=UUID.randomUUID();
  var only=Map.of("observationId",id.toString());
  var claim=Map.of("observationId",id.toString(),"source","DEVICE_VERIFIED:fixture");
  capture(id,"10",Instant.now().minusSeconds(60).toString());
  send(nurse,"observation.attach_device",Map.of("observationId",id.toString(),"device","synthetic-device"));
  long before=revision();
  var absent=assertThrows(ObservationAdmissionGuard.Refusal.class,()->send(nurse,"observation.attach_source",claim));
  assertEquals("DEVICE_REGISTRY_UNAVAILABLE",absent.reason());
  assertEquals(before,revision());
  DeviceStatus[] status={DeviceStatus.UNKNOWN};
  useRegistry((site,facility,ref)->{
   assertEquals(tenant,site);assertEquals(fac,facility);assertEquals("synthetic-device",ref);
   return status[0];
  });
  var unknown=assertThrows(ObservationAdmissionGuard.Refusal.class,()->send(nurse,"observation.attach_source",claim));
  assertEquals("UNREGISTERED_DEVICE",unknown.reason());
  assertEquals(before,revision());
  status[0]=DeviceStatus.REGISTERED_ACTIVE;
  send(nurse,"observation.attach_source",claim);
  status[0]=DeviceStatus.REVOKED;
  assertThrows(ObservationAdmissionGuard.Refusal.class,()->send(nurse,"observation.request_verification",only));
  assertEquals(before+1,revision());
  status[0]=DeviceStatus.REGISTERED_ACTIVE;
  send(nurse,"observation.request_verification",only);
  useRegistry((site,facility,ref)->{throw new SourceUnavailableException("fixture");});
  assertThrows(ObservationAdmissionGuard.Refusal.class,()->send(checker,"observation.verify",only));
  assertEquals(before+2,revision());
  assertNull(page(staff(checker)).getFirst().verifier());
  useRegistry((site,facility,ref)->DeviceStatus.REGISTERED_ACTIVE);
  send(checker,"observation.verify",only);
  assertEquals(checker,page(staff(checker)).getFirst().verifier());
 }

 @Test void typedSourceVerifierDeviceAndCorrectionLinkAreReadFromTheStoredAggregate()throws Exception{
  ready();useRegistry((site,facility,ref)->site.equals(tenant)&&facility.equals(fac)&&ref.equals("synthetic-device")
    ?DeviceStatus.REGISTERED_ACTIVE:DeviceStatus.UNKNOWN);start();
  UUID first=UUID.randomUUID(),correction=UUID.randomUUID(),untyped=UUID.randomUUID();
  Instant t=Instant.now().truncatedTo(ChronoUnit.SECONDS);
  capture(first,"10",t.minusSeconds(300).toString());
  send(nurse,"observation.attach_device",Map.of("observationId",first.toString(),"device","synthetic-device"));
  send(nurse,"observation.attach_source",Map.of("observationId",first.toString(),"source","DEVICE_VERIFIED:synthetic-free-text-detail"));
  send(nurse,"observation.request_verification",Map.of("observationId",first.toString()));
  send(checker,"observation.verify",Map.of("observationId",first.toString()));
  capture(untyped,"12",t.minusSeconds(200).toString());
  send(nurse,"observation.capture_correction",Map.of("observationId",correction.toString(),"priorId",first.toString(),"code",CODE,"unit","synthetic-unit","value","11","measuredAt",t.minusSeconds(100).toString()));
  send(nurse,"observation.attach_source",Map.of("observationId",correction.toString(),"source","MANUAL_ENTRY"));

  var rows=page(staff(nurse));
  assertEquals(3,rows.size());
  var byId=new HashMap<UUID,LongitudinalAuthenticatedGateway.ObservationView>();rows.forEach(r->byId.put(r.id(),r));
  assertEquals("DEVICE_VERIFIED",byId.get(first).sourceType(),"only the typed head is projected, never the free-text detail");
  assertEquals(checker,byId.get(first).verifier());
  assertEquals("synthetic-device",byId.get(first).device());
  assertEquals("UNTYPED",byId.get(untyped).sourceType());
  assertNull(byId.get(untyped).verifier());
  assertNull(byId.get(untyped).device(),"an absent device is null, not an empty string");
  assertEquals(first,byId.get(correction).replaces());
  assertEquals("MANUAL_ENTRY",byId.get(correction).sourceType());
  var chain=lineage(staff(checker),correction);
  assertEquals(Set.of(first,correction),new HashSet<>(chain.stream().map(LongitudinalAuthenticatedGateway.ObservationView::id).toList()));
  assertTrue(chain.stream().noneMatch(r->String.valueOf(r.sourceType()).contains("synthetic-free-text-detail")));
 }

 @Test void theNewFieldsAreRefusedToWrongRoleOtherFacilityAndUnassignedPatient()throws Exception{
  ready();start();
  UUID id=UUID.randomUUID();capture(id,"10",Instant.now().truncatedTo(ChronoUnit.SECONDS).minusSeconds(60).toString());
  var wrongRole=ctx(nurse,fac,Set.of("encounter.write"),Set.of(patient));
  assertThrows(RuntimeException.class,()->page(wrongRole));
  assertThrows(RuntimeException.class,()->lineage(wrongRole,id));
  var otherFacility=ctx(nurse,fac2,CAPS,Set.of(patient));
  assertThrows(RuntimeException.class,()->page(otherFacility));
  assertThrows(RuntimeException.class,()->lineage(otherFacility,id));
  var unassigned=ctx(nurse,fac,CAPS,Set.of());
  assertThrows(RuntimeException.class,()->page(unassigned));
  assertThrows(RuntimeException.class,()->lineage(unassigned,id));
 }

 @Test void theRuntimeRoleIsRestrictedAndTheCaseTableForcesRowLevelSecurity()throws Exception{
  ready();
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(
    "SELECT r.rolsuper,r.rolbypassrls,c.relforcerowsecurity,pg_get_userbyid(c.relowner)=r.rolname FROM pg_roles r,pg_class c WHERE r.rolname=? AND c.oid='medicuria_longitudinal_cases_quarantine'::regclass")){
   s.setString(1,env("MEDICURIA_CC_TEST_DB_USER"));
   try(ResultSet r=s.executeQuery()){assertTrue(r.next());assertFalse(r.getBoolean(1));assertFalse(r.getBoolean(2));assertTrue(r.getBoolean(3));assertFalse(r.getBoolean(4));}
  }
 }
}
