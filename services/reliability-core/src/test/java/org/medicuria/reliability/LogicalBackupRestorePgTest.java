package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.reliability.BackupService.Check;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.ObservabilityService.*;
import org.medicuria.reliability.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Real logical backup and restore against disposable PostgreSQL 18.x: creation, checksum verification, restore into a FRESH database with
 * the restricted role and FORCE RLS intact, refusal of a tampered archive, settings-driven retention and schedule, and audit of every action.
 * Opt-in with MEDICURIA_RELIABILITY_PG_TEST=1. All data is SYNTHETIC.
 */
class LogicalBackupRestorePgTest {
 static String url,adminUser,adminPassword;
 static final String RUNTIME="medicuria_reliability_runtime",RUNTIME_PW="m40-ci-only";
 static final List<Path> MIGRATIONS=List.of(Path.of("db/migration/V001__m40_reliability.sql"),Path.of("db/migration/V002__m40_backup_policy.sql"),
  Path.of("db/migration/V003__m40_posture_alarms.sql"),Path.of("db/migration/V004__m40_evidenced_recovery_point.sql"),Path.of("db/migration/V005__m40_facility_settings.sql"));
 static class MutableClock extends Clock{volatile Instant now=Instant.parse("2026-12-01T06:00:00Z");public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}}
 @TempDir Path dir;
 MutableClock clock;Db db;BackupService bk;LogicalBackupService lb;FacilitySettings settings;ObservabilityService obs;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),otherFacility=UUID.randomUUID();
 Actor ops,verifier,other,admin40;
 String freshDb;

 static Actor actor(UUID c,UUID f,String...p){return new Actor(UUID.randomUUID(),c,f,Set.of(p));}
 static UUID k(){return UUID.randomUUID();}
 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_RELIABILITY_PG_TEST")),"set MEDICURIA_RELIABILITY_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_RELIABILITY_TEST_JDBC_URL");adminUser=System.getenv("MEDICURIA_RELIABILITY_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_RELIABILITY_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(url,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+RUNTIME+"') THEN CREATE ROLE "+RUNTIME+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RUNTIME_PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_reliability CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){for(Path p:MIGRATIONS)s.execute(Files.readString(p));}
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RUNTIME,RUNTIME_PW);
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,RUNTIME);
  bk=new BackupService(db);lb=new LogicalBackupService(db,bk);settings=new FacilitySettings(db);obs=new ObservabilityService(db);
  ops=actor(cell,facility,Perm.SERVICE_MANAGE,Perm.SIGNAL_REPORT,Perm.HEALTH_READ,Perm.BACKUP_RECORD,Perm.BACKUP_READ,Perm.RECOVERY_OPERATE);
  verifier=actor(cell,facility,Perm.BACKUP_VERIFY,Perm.BACKUP_READ);
  other=actor(cell,otherFacility,Perm.SERVICE_MANAGE,Perm.HEALTH_READ);
  admin40=actor(cell,facility,Perm.POLICY_MANAGE,Perm.HEALTH_READ);
  freshDb="m40_restore_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
 }
 @AfterEach void dropFresh(){if(admin!=null)admin.execute("DROP DATABASE IF EXISTS "+freshDb+" WITH (FORCE)");}

 Connection adminConn()throws SQLException{return DriverManager.getConnection(url,adminUser,adminPassword);}
 String freshUrl(){return url.replaceFirst("/[^/?]+(\\?|$)","/"+freshDb+"$1");}
 Connection freshAdmin()throws SQLException{admin.execute("CREATE DATABASE "+freshDb);return DriverManager.getConnection(freshUrl(),adminUser,adminPassword);}
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return (Map<String,Object>)r.body();}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString(String.valueOf(m.get("id")));}
 String code(ThrowingRunnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}catch(Exception e){return e.toString();}}
 interface ThrowingRunnable{void run()throws Exception;}
 long auditCount(UUID backup,String action){return admin.queryForObject("SELECT count(*) FROM medicuria_reliability.audit_events WHERE aggregate_id=? AND action=?",Long.class,backup,action);}
 Check key(){return new Check("ENCRYPTION_KEY","PASS","kms-ref/synthetic-custody-ticket",null);}
 Check ready(){return new Check("RESTORE_READINESS","PASS","drill/synthetic-runbook-7",null);}

 void seedTwoFacilities(){
  body(obs.registerService(ops,k(),new ServiceRequest("clinical-api","Synthetic clinical API","CRITICAL","team-a","db of clinical-api",99.9,List.of())));
  body(obs.registerService(other,k(),new ServiceRequest("other-api","Synthetic other API","SUPPORT","team-b","db of other-api",99.0,List.of())));
 }
 /** Creates the backup as the operator, then verifies it from the artifact as an independent verifier. */
 UUID createAndVerify()throws Exception{
  Map<String,Object> b;
  try(Connection src=adminConn()){b=body(lb.create(ops,k(),src,"medicuria_reliability",dir,"kms-ref/cell-synthetic"));}
  UUID id=id(b);
  Path file=dir.resolve(((List<?>)b.get("objectRefs")).getFirst().toString());
  Map<String,Object> v=body(lb.verifyArtifact(verifier,k(),id,file,key(),ready()));
  assertEquals("VERIFIED",v.get("status"));
  return id;
 }
 Path fileOf(UUID id){return dir.resolve(((List<?>)bk.get(ops,id).get("objectRefs")).getFirst().toString());}

 @Test void creationWritesAChecksummedArchiveWithFacilityRetentionAndIsAudited()throws Exception{
  seedTwoFacilities();
  body(settings.change(admin40,k(),"backup_retention_days",new FacilitySettings.Change(45,0L,"Records policy asks for 45 days")));
  Map<String,Object> b;
  try(Connection src=adminConn()){b=body(lb.create(ops,k(),src,"medicuria_reliability",dir,"kms-ref/cell-synthetic"));}
  UUID id=id(b);Path file=fileOf(id);
  assertTrue(Files.size(file)>0);
  assertEquals(LogicalBackupService.fileDigest(file),String.valueOf(b.get("digest")).trim(),"catalogue digest is the SHA-256 of the archive");
  assertEquals(Files.size(file),((Number)b.get("sizeBytes")).longValue());
  assertEquals("RECORDED",b.get("status"),"creation alone never verifies");
  Instant fin=Instant.parse((String)b.get("finishedAt")),until=Instant.parse((String)b.get("retentionUntil"));
  assertEquals(Duration.ofDays(45),Duration.between(fin,until),"retention comes from the facility setting");
  var mf=LogicalBackupService.open(file,String.valueOf(b.get("digest")).trim()).manifest();
  assertTrue(mf.tables().stream().anyMatch(t->t.table().equals("services")&&t.rows()==2),"both facilities' rows are in the cell backup");
  assertEquals(1L,auditCount(id,"RECORD"));
  assertEquals("permission_denied",code(()->{try(Connection src=adminConn()){lb.create(verifier,k(),src,"medicuria_reliability",dir,"kms-ref/x");}}));
 }

 @Test void verificationRecomputesChecksumsAndRejectsAMismatch()throws Exception{
  seedTwoFacilities();
  UUID good=createAndVerify();
  assertEquals(1L,auditCount(good,"VERIFY"));
  Map<String,Object> b;
  try(Connection src=adminConn()){b=body(lb.create(ops,k(),src,"medicuria_reliability",dir,"kms-ref/cell-synthetic"));}
  UUID id=id(b);Path file=fileOf(id);
  byte[] raw=Files.readAllBytes(file);raw[raw.length/2]^=0x01;Files.write(file,raw);
  Map<String,Object> v=body(lb.verifyArtifact(verifier,k(),id,file,key(),ready()));
  assertEquals("VERIFICATION_FAILED",v.get("status"));
  assertEquals(1L,auditCount(id,"VERIFY_FAILED"));
  assertEquals("verifier_must_be_independent",code(()->{
   Map<String,Object> c;try(Connection src=adminConn()){c=body(lb.create(ops,k(),src,"medicuria_reliability",dir,"kms-ref/x"));}
   lb.verifyArtifact(new Actor(ops.id(),cell,facility,Set.of(Perm.BACKUP_VERIFY,Perm.BACKUP_READ)),k(),id(c),fileOf(id(c)),key(),ready());}));
 }

 @Test void restoreIntoAFreshDatabaseKeepsTheRestrictedRoleAndForcedRls()throws Exception{
  seedTwoFacilities();
  UUID id=createAndVerify();
  Map<String,Object> res;
  try(Connection target=freshAdmin()){res=body(lb.restore(ops,k(),id,fileOf(id),target,MIGRATIONS));}
  assertTrue(((Number)res.get("rows")).longValue()>0);
  assertEquals(1L,auditCount(id,"RESTORE"));
  try(Connection t=DriverManager.getConnection(freshUrl(),adminUser,adminPassword);Statement s=t.createStatement()){
   ResultSet rs=s.executeQuery("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_reliability' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)");
   rs.next();assertEquals(0,rs.getLong(1),"every restored table keeps FORCE ROW LEVEL SECURITY");
   rs=s.executeQuery("SELECT count(*) FROM medicuria_reliability.services");rs.next();assertEquals(2,rs.getLong(1));
   rs=s.executeQuery("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname='"+RUNTIME+"'");rs.next();assertFalse(rs.getBoolean(1));
  }
  try(Connection rt=DriverManager.getConnection(freshUrl(),RUNTIME,RUNTIME_PW);Statement s=rt.createStatement()){
   ResultSet rs=s.executeQuery("SELECT count(*) FROM medicuria_reliability.services");rs.next();
   assertEquals(0,rs.getLong(1),"no scope, no rows");
   rt.setAutoCommit(false);
   s.execute("SELECT set_config('medicuria.cell','"+cell+"',true),set_config('medicuria.facility','"+facility+"',true)");
   rs=s.executeQuery("SELECT service_key FROM medicuria_reliability.services");
   List<String> keys=new ArrayList<>();while(rs.next())keys.add(rs.getString(1));
   assertEquals(List.of("clinical-api"),keys,"the restored data stays facility scoped");
   assertThrows(SQLException.class,()->s.execute("DELETE FROM medicuria_reliability.audit_events"),"immutability triggers are live again after restore");
   rt.rollback();
  }
  // the immutability of the restored audit trail is the same as the source
  try(Connection t=DriverManager.getConnection(freshUrl(),adminUser,adminPassword);Statement s=t.createStatement()){
   assertThrows(SQLException.class,()->s.execute("UPDATE medicuria_reliability.audit_events SET action='X'"));
  }
 }

 @Test void aTamperedArchiveIsRefusedBeforeTheTargetIsTouchedAndTheRefusalIsAudited()throws Exception{
  seedTwoFacilities();
  UUID id=createAndVerify();
  Path file=fileOf(id);
  byte[] raw=Files.readAllBytes(file);raw[raw.length/3]^=0x20;Files.write(file,raw);
  try(Connection target=freshAdmin()){
   assertEquals("backup_tampered",code(()->lb.restore(ops,k(),id,file,target,MIGRATIONS)));
   try(Statement s=target.createStatement();ResultSet rs=s.executeQuery("SELECT count(*) FROM pg_namespace WHERE nspname='medicuria_reliability'")){rs.next();assertEquals(0,rs.getLong(1),"nothing was restored");}
  }
  assertEquals(1L,auditCount(id,"RESTORE_REFUSED"));
  assertEquals(0L,auditCount(id,"RESTORE"));
  // a re-zipped archive whose catalogue digest was not updated is refused too: the digest binds the catalogue entry
  Path forged=dir.resolve("forged.zip");
  Files.copy(fileOf(id),forged);
  assertEquals("backup_tampered",code(()->LogicalBackupService.open(forged,"0".repeat(64))));
 }

 @Test void anUnverifiedBackupIsNotRestored()throws Exception{
  seedTwoFacilities();
  Map<String,Object> b;
  try(Connection src=adminConn()){b=body(lb.create(ops,k(),src,"medicuria_reliability",dir,"kms-ref/cell-synthetic"));}
  UUID id=id(b);
  try(Connection target=freshAdmin()){assertEquals("backup_not_verified",code(()->lb.restore(ops,k(),id,fileOf(id),target,MIGRATIONS)));}
  assertEquals(1L,auditCount(id,"RESTORE_REFUSED"));
  assertEquals("permission_denied",code(()->lb.restore(verifier,k(),id,fileOf(id),null,MIGRATIONS)));
 }

 @Test void scheduleFollowsTheFacilityInterval()throws Exception{
  Map<String,Object> s=lb.schedule(ops);
  assertEquals(Boolean.TRUE,s.get("due"),"no full backup yet means one is due");
  assertEquals(24L,((Number)s.get("intervalHours")).longValue());
  body(settings.change(admin40,k(),"backup_full_interval_hours",new FacilitySettings.Change(6,0L,"Pilot wants four backups a day")));
  createAndVerify();
  s=lb.schedule(ops);
  assertEquals(6L,((Number)s.get("intervalHours")).longValue());
  assertEquals(Boolean.FALSE,s.get("due"));
  clock.now=clock.now.plus(Duration.ofHours(7));
  assertEquals(Boolean.TRUE,lb.schedule(ops).get("due"));
  assertEquals("invalid_setting_value",code(()->settings.change(admin40,k(),"backup_retention_days",new FacilitySettings.Change(0,0L,"zero days is not allowed"))));
 }
}
