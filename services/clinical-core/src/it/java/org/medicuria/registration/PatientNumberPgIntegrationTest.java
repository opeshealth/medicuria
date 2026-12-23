package org.medicuria.registration;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.registration.api.PatientRecordNumbers;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * V1380, the hospital patient number, on a real PostgreSQL as the restricted runtime role: registrations at the same time, a retry, the settings, a merged
 * record, another facility, and the numbering of the patients who were there before. Made-up patients only.
 */
final class PatientNumberPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static void ready(){Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));}
 private static String in(String url,String database){return url.replaceFirst("^(jdbc:postgresql://[^/]+/)[^?]*","$1"+database);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> CAPS=Set.of("patient:register","patient:identity-review","patient:read","patient:update","patient:merge-request","patient:merge-decide",PatientAttributeService.SEARCH,ReceptionSettings.CHANGE);
 private static final PatientAttributeKeys KEYS=new PatientAttributeKeys(){
  private final SecretKey aes=new SecretKeySpec(new byte[32],"AES");
  public LongitudinalEnvelopeCrypto.KeyResolver envelope(){return new LongitudinalEnvelopeCrypto.KeyResolver(){
   public String activeId(){return "syn-number-1";}public SecretKey activeKey(){return aes;}public SecretKey resolve(String id){return aes;}};}
  public byte[] hmacKey(){byte[] b=new byte[32];Arrays.fill(b,(byte)5);return b;}};

 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}
 private static String text(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private void hospital(Connection c)throws SQLException{
  exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
  exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
  for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"N-"+f);
 }
 private void fixtures()throws SQLException{ready();try(Connection c=admin()){hospital(c);}}
 private TrustedAccessContext who(UUID f){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),CAPS,Set.of());}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private RegistrationJdbc.Result register(TrustedAccessContext a,UUID command){
  var d=new RegistrationDraft("Number Test",LocalDate.of(1990,1,1),null,RegistrationDraft.BirthInformation.KNOWN,"fr",true,RegistrationDraft.AdministrativeSex.FEMALE);
  return new RegistrationJdbc(scoped(a)).create(a,new RegistrationCommand(UUID.randomUUID(),command,UUID.randomUUID(),new byte[32],d,now),true,true,true,false,now);
 }
 private RegistrationJdbc.Result register(TrustedAccessContext a){var r=register(a,UUID.randomUUID());assertEquals(RegistrationJdbc.State.COMMITTED,r.state());return r;}
 private List<Map<String,Object>> find(TrustedAccessContext a,String typed){return new PatientAttributeService(scoped(a),KEYS,50).searchByPatientNumber(a,typed,now);}
 private static List<Object> ids(List<Map<String,Object>> found){return found.stream().map(m->m.get("patientId")).toList();}

 @Test void registrationsAtTheSameTimeNeverShareANumberAndLeaveNoGap()throws Exception{
  fixtures();var a=who(fac);int n=24;
  var pool=Executors.newFixedThreadPool(8);var start=new CountDownLatch(1);
  try{
   List<Future<RegistrationJdbc.Result>> all=new ArrayList<>();
   for(int i=0;i<n;i++)all.add(pool.submit(()->{start.await();return register(a);}));
   start.countDown();
   Set<String> got=new TreeSet<>();for(var f:all)got.add(f.get(60,TimeUnit.SECONDS).patientNumber());
   Set<String> want=new TreeSet<>();for(int i=1;i<=n;i++)want.add("SPH-%07d".formatted(i));
   assertEquals(want,got);
  }finally{pool.shutdownNow();}
 }
 @Test void aRetryReturnsTheSameNumberAndTakesNoNewOne()throws Exception{
  fixtures();var a=who(fac);UUID command=UUID.randomUUID();
  var first=register(a,command);var again=register(a,command);
  assertEquals(RegistrationJdbc.State.REPLAYED,again.state());
  assertEquals("SPH-0000001",first.patientNumber());assertEquals(first.patientNumber(),again.patientNumber());
  assertEquals("SPH-0000002",register(a).patientNumber());
 }
 @Test void aFailedRegistrationTakesNoNumber()throws Exception{
  fixtures();var a=who(fac);
  try(Connection c=scoped(a).open()){
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,UUID.randomUUID(),fac);
   c.rollback();
  }
  assertEquals("SPH-0000001",register(a).patientNumber());
 }
 @Test void aChangedPrefixAppliesToNewPatientsOnlyAndTheCountGoesOn()throws Exception{
  fixtures();var a=who(fac);var before=register(a);var d=ReceptionSettings.DEFAULT;
  ReceptionSettings.change(scoped(a),a,UUID.randomUUID(),new ReceptionSettings(0,d.pointBlocks(),d.pointFloors(),d.pointDepartments(),d.defaultRegistrationLanguage(),
   null,null,null,null,null,Map.of("patientNumberPrefix","PPH","patientNumberDigits","5")),"HOSPITAL_POLICY",now);
  var after=register(a);
  assertEquals("PPH-00002",after.patientNumber());
  try(Connection c=scoped(a).open()){
   assertEquals(Map.of(before.patientId(),"SPH-0000001",after.patientId(),"PPH-00002"),PatientRecordNumbers.of(c,List.of(before.patientId(),after.patientId())));c.rollback();
  }
  assertEquals("invalid_settings",assertThrows(PatientIdentityJdbc.Refused.class,()->ReceptionSettings.change(scoped(a),a,UUID.randomUUID(),new ReceptionSettings(1,d.pointBlocks(),d.pointFloors(),
   d.pointDepartments(),d.defaultRegistrationLanguage(),null,null,null,null,null,Map.of("patientNumberPrefix","sp-h")),"HOSPITAL_POLICY",now)).code());
 }
 @Test void aNumberIsNeverChangedRemovedOrChosen()throws Exception{
  fixtures();var a=who(fac);var p=register(a);
  try(Connection c=admin()){
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_hospital_numbers SET patient_number='SPH-0000999' WHERE patient_id=?",p.patientId()));
   assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_hospital_numbers WHERE patient_id=?",p.patientId()));
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_number_counters SET last_value=last_value-1 WHERE facility_id=?",fac));
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_number_counters SET last_value=500 WHERE facility_id=?",fac));
  }
  assertEquals("SPH-0000002",register(a).patientNumber());
 }
 @Test void theNumberIsFoundHoweverItIsTypedAndAMergedOneLeadsToTheKeptRecord()throws Exception{
  fixtures();var a=who(fac);var other=who(fac);
  var kept=register(a);var closed=register(a);
  for(String typed:List.of("SPH-0000001","sph1","sph 0000001","1","0000001")){
   var found=find(a,typed);assertEquals(List.of(kept.patientId().toString()),ids(found),typed);
   assertEquals("PATIENT_NUMBER",found.get(0).get("basis"));assertEquals("SPH-0000001",found.get(0).get("patientNumber"));
  }
  assertEquals(List.of(),find(a,"XYZ-0000001"));
  UUID request=UUID.randomUUID();
  new PatientIdentityJdbc(scoped(a)).requestMerge(a,UUID.randomUUID(),request,closed.patientId(),kept.patientId(),"evidence-ref-number",now);
  new PatientIdentityJdbc(scoped(other)).decideMerge(other,UUID.randomUUID(),request,true,"CONFIRMED_SAME",now);
  var led=find(a,"SPH-0000002");
  assertEquals(List.of(kept.patientId().toString()),ids(led));assertEquals("MERGED_PATIENT_NUMBER",led.get(0).get("basis"));assertEquals("SPH-0000001",led.get(0).get("patientNumber"));
 }
 @Test void anotherFacilityHasItsOwnCountAndNeverSeesTheNumber()throws Exception{
  fixtures();var a=who(fac);var far=who(fac2);var p=register(a);register(a);
  assertEquals("SPH-0000001",register(far).patientNumber(),"its own count");
  assertEquals(List.of(),find(far,"SPH-0000002"));
  try(Connection c=scoped(far).open()){assertNull(PatientRecordNumbers.of(c,p.patientId()));c.rollback();}
  try(Connection c=scoped(far).open()){
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO patient_number_counters(tenant_id,facility_id,last_value) VALUES(?,?,1)",tenant,UUID.randomUUID()));c.rollback();
  }
 }

 /** A hospital with patients: V1380 numbers them in order of registration, whatever their identifiers, and the next registration goes on from there. */
 @Test void patientsWhoWereThereBeforeAreNumberedInOrderOfRegistration()throws Exception{
  ready();
  String name="patient_number_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  try(Connection c=admin()){exec(c,"CREATE DATABASE "+name);}
  try(Connection c=DriverManager.getConnection(in(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),name),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));Statement s=c.createStatement()){
   apply(s,0,1380);
   hospital(c);
   UUID late=new UUID(1,1),early=new UUID(9,9),seeded=new UUID(5,5),far=new UUID(2,2);
   before(c,late,fac,"2026-12-20T09:00:00Z",true);before(c,early,fac,"2026-12-01T09:00:00Z",true);before(c,seeded,fac,"2026-12-10T09:00:00Z",false);before(c,far,fac2,"2026-12-05T09:00:00Z",true);
   apply(s,1380,Integer.MAX_VALUE);
   assertEquals("SPH-0000001",number(c,early));assertEquals("SPH-0000002",number(c,seeded));assertEquals("SPH-0000003",number(c,late));assertEquals("SPH-0000001",number(c,far));
   UUID next=UUID.randomUUID();
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,next,fac);
   assertEquals("SPH-0000004",number(c,next));
  }finally{try(Connection c=admin()){exec(c,"DROP DATABASE "+name+" WITH (FORCE)");}}
 }
 private static String number(Connection c,UUID p)throws SQLException{return text(c,"SELECT patient_number FROM patient_hospital_numbers WHERE patient_id=?",p);}
 private void before(Connection c,UUID p,UUID f,String at,boolean audited)throws SQLException{
  var when=OffsetDateTime.parse(at);
  exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,f);
  exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,birth_information_status,preferred_language,recorded_at) VALUES(?,?,?,'Earlier Patient',DATE '1980-01-01','KNOWN','fr',?)",tenant,p,f,when);
  if(audited)exec(c,"INSERT INTO patient_registration_audit(tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation) VALUES(?,?,?,?,?,?,?,'patient:register:provisional')",
   tenant,f,UUID.randomUUID(),UUID.randomUUID(),p,UUID.randomUUID(),when);
 }
 /** The migration and grant files numbered from {@code from} up to, not including, {@code until}, in the order an installation applies them. */
 private static void apply(Statement s,int from,int until)throws Exception{
  for(String dir:List.of("db/migration","db/runtime-authority"))try(var files=Files.list(Path.of(dir))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(Comparator.comparingInt(PatientNumberPgIntegrationTest::version)).toList())
    if(version(f)>=from&&version(f)<until)s.execute(Files.readString(f));
  }
 }
 private static int version(Path f){return Integer.parseInt(f.getFileName().toString().replaceFirst("^[A-Za-z](\\d+)__.*$","$1"));}
}
