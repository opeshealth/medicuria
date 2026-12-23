package org.medicuria.persistence;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * V1332 and R1332 on PostgreSQL 18.6 with the restricted runtime role: a marked record asks its reader for a reason, the reason holds, a caller that cannot ask gets
 * the reading and is written down, and nothing is changed or read across facilities. Each test migrates its own disposable database. Synthetic data only.
 */
final class RestrictedRecordsPgIntegrationTest {
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),other=UUID.randomUUID(),patient=UUID.randomUUID();
 private final TrustedAccessContext officer=person(fac,RestrictedRecords.MARK),doctor=person(fac),director=person(fac,RestrictedRecords.SETTINGS);
 private String database;
 private TrustedAccessContext person(UUID facility,String...rights){return new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of(rights),Set.of());}

 private static String env(String k){return System.getenv(k);}
 private static String in(String url,String db){return url.replaceFirst("/[A-Za-z0-9_-]+$","/"+db);}
 private static Connection server()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private Connection admin()throws SQLException{return DriverManager.getConnection(in(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),database),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}
 private long count(String sql)throws SQLException{try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getLong(1);}}

 @BeforeEach void migrate()throws Exception{
  assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  String name="restricted_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  try(Connection c=server()){exec(c,"CREATE DATABASE "+name);}
  database=name;
  try(Connection c=admin();Statement s=c.createStatement()){
   for(String dir:List.of("db/migration","db/runtime-authority"))try(var files=Files.list(Path.of(dir))){
    for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceFirst("^[A-Za-z](\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
   }
   s.execute(Files.readString(Path.of("db/runtime-authority/R1332__restricted_records_ask_a_reason_runtime_scope.sql"))); // safe to apply again
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,'RST','ACTIVE')",tenant,cell,fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,'OTH','ACTIVE')",tenant,cell,other);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);
  }
 }
 @AfterEach void drop()throws Exception{
  RestrictedRecords.requestEnded();
  if(database!=null)try(Connection c=server()){exec(c,"DROP DATABASE "+database+" WITH (FORCE)");}
 }
 private interface Work<T>{T run(Connection c)throws Exception;}
 /** One transaction of the restricted runtime login, bound to the person as the production root binds it. */
 private <T> T as(TrustedAccessContext a,Work<T> work)throws Exception{
  try(Connection c=DriverManager.getConnection(in(env("MEDICURIA_CC_TEST_JDBC_URL"),database),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"))){
   c.setAutoCommit(false);
   exec(c,"SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.actor_id',?,true)",a.tenantId().toString(),a.facilityId().toString(),a.actorId().toString());
   try{T out=work.run(c);c.commit();return out;}catch(Exception e){c.rollback();throw e;}
  }
 }
 /** A reading of the record, from a screen that can show the question or from a caller that cannot. */
 private void open(TrustedAccessContext a,boolean asks)throws Exception{
  RestrictedRecords.request("GET",asks?"ask":null);
  try{as(a,c->{RecordReadAudit.write(c,a,patient,ClinicalAuditEntry.OPERATIONS.iterator().next());return null;});}finally{RestrictedRecords.requestEnded();}
 }
 private RestrictedRecords.Marked mark(UUID command,boolean on)throws Exception{return as(officer,c->RestrictedRecords.mark(c,officer,command,patient,on,"PATIENT_REQUEST",null));}
 private String refused(org.junit.jupiter.api.function.Executable work){return assertThrows(RestrictedRecords.Refused.class,work).code();}

 @Test void aRecordWithoutAMarkIsReadAsBefore()throws Exception{
  open(doctor,true);open(doctor,false);
  assertEquals(2,count("SELECT count(*) FROM clinical_read_audit"));assertEquals(0,count("SELECT count(*) FROM restricted_record_openings"));
 }
 @Test void aMarkedRecordAsksOnceAndTheReasonHolds()throws Exception{
  mark(UUID.randomUUID(),true);
  assertThrows(RecordReasonRequired.class,()->open(doctor,true));
  assertEquals(0,count("SELECT count(*) FROM clinical_read_audit"),"nothing was read yet");
  UUID command=UUID.randomUUID();
  for(int i=0;i<2;i++)assertTrue(this.<Boolean>as(doctor,c->RestrictedRecords.reason(c,doctor,command,patient,"TREATING_PATIENT",null)),"sent again after a lost reply");
  open(doctor,true);
  assertEquals(1,count("SELECT count(*) FROM restricted_record_openings"));assertEquals(1,count("SELECT count(*) FROM clinical_read_audit"));
  assertThrows(RecordReasonRequired.class,()->open(person(fac),true),"a reason belongs to the person who gave it");
  assertEquals("command_id_reused",refused(()->as(doctor,c->RestrictedRecords.reason(c,doctor,command,patient,"OFFICE_WORK",null))));
 }
 @Test void aCallerThatCannotAskGetsTheReadingAndIsWrittenDownOnceAnHour()throws Exception{
  mark(UUID.randomUUID(),true);open(doctor,false);open(doctor,false);
  assertEquals(2,count("SELECT count(*) FROM clinical_read_audit"));assertEquals(1,count("SELECT count(*) FROM restricted_record_openings WHERE reason_code IS NULL"));
  assertThrows(RecordReasonRequired.class,()->open(doctor,true),"an opening without a reason is not a reason");
 }
 @Test void onlyThePrivacyOfficerMarksAndARetryWritesOnce()throws Exception{
  assertEquals("permission_denied",refused(()->as(doctor,c->RestrictedRecords.mark(c,doctor,UUID.randomUUID(),patient,true,"PATIENT_REQUEST",null))));
  assertEquals("permission_denied",refused(()->as(doctor,c->RestrictedRecords.openings(c,doctor,patient))));
  UUID command=UUID.randomUUID();
  assertFalse(mark(command,true).replayed());assertTrue(mark(command,true).replayed());
  assertEquals("already_restricted",refused(()->mark(UUID.randomUUID(),true)));
  assertEquals("not_found",refused(()->as(officer,c->RestrictedRecords.mark(c,officer,UUID.randomUUID(),UUID.randomUUID(),true,"PATIENT_REQUEST",null))));
  assertEquals(2,mark(UUID.randomUUID(),false).version());open(doctor,true);
  assertEquals(2,count("SELECT count(*) FROM restricted_record_marks"));
 }
 @Test void theHospitalSwitchesTheQuestionOffOrChangesTheHours()throws Exception{
  mark(UUID.randomUUID(),true);
  assertEquals("permission_denied",refused(()->as(officer,c->RestrictedRecords.change(c,officer,UUID.randomUUID(),0L,false,null,"HOSPITAL_POLICY"))));
  assertEquals(new RestrictedRecords.Settings(1,false,12),as(director,c->RestrictedRecords.change(c,director,UUID.randomUUID(),0L,false,null,"HOSPITAL_POLICY")));
  open(doctor,true);assertEquals(0,count("SELECT count(*) FROM restricted_record_openings"));
  assertEquals("stale_revision",refused(()->as(director,c->RestrictedRecords.change(c,director,UUID.randomUUID(),0L,true,null,"HOSPITAL_POLICY"))));
  assertEquals("invalid_request",refused(()->as(director,c->RestrictedRecords.change(c,director,UUID.randomUUID(),1L,null,169,"HOSPITAL_POLICY"))));
  assertEquals(new RestrictedRecords.Settings(2,true,1),as(director,c->RestrictedRecords.change(c,director,UUID.randomUUID(),1L,true,1,"HOSPITAL_POLICY")));
 }
 @Test void entriesAreOnlyAddedAndAnotherFacilitySeesNothing()throws Exception{
  mark(UUID.randomUUID(),true);
  for(String sql:List.of("UPDATE restricted_record_marks SET restricted=false","DELETE FROM restricted_record_marks"))
   assertThrows(SQLException.class,()->as(officer,c->{exec(c,sql);return null;}),sql);
  try(Connection c=admin()){assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"DELETE FROM restricted_record_marks")).getSQLState());}
  TrustedAccessContext elsewhere=person(other,RestrictedRecords.MARK);
  assertEquals(List.of(),as(elsewhere,c->RestrictedRecords.list(c,elsewhere)).get("records"));
  assertEquals("42501",assertThrows(SQLException.class,()->as(doctor,c->{exec(c,"INSERT INTO restricted_record_openings(tenant_id,facility_id,opening_id,patient_id,actor_id) VALUES(?,?,?,?,?)",tenant,fac,UUID.randomUUID(),patient,UUID.randomUUID());return null;})).getSQLState(),"nobody writes in another person's name");
 }
}
