package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.SecureRandom;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.reliability.BackupConfig.Target;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.LogicalBackupService.*;
import org.medicuria.reliability.ObservabilityService.*;
import org.medicuria.reliability.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Real encrypted logical backup and two-person restore against disposable PostgreSQL 18.x, over two configured targets (the M40 schema and a
 * second synthetic service schema with a foreign key and a sequence). The backup reader is a non-superuser BYPASSRLS read-only role and the
 * restore role is a plain owner of the fresh target database (no superuser, no BYPASSRLS). Opt-in with MEDICURIA_RELIABILITY_PG_TEST=1. SYNTHETIC data only.
 */
class LogicalBackupRestorePgTest {
 static String url,adminUser,adminPassword;
 static final String RUNTIME="medicuria_reliability_runtime",RUNTIME_PW="m40-ci-only",READER="medicuria_backup_reader",RESTORER="medicuria_restore_owner";
 static final String M40="medicuria_reliability",WARD="medicuria_demo_ward";
 static class MutableClock extends Clock{volatile Instant now=Instant.parse("2026-12-01T06:00:00Z");public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}}
 @TempDir Path tmp;
 Path archive,secrets,wardMigrations;
 MutableClock clock;Db db;BackupService bk;LogicalBackupService lb;FacilitySettings settings;ObservabilityService obs;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),otherFacility=UUID.randomUUID();
 Actor ops,verifier,approver,other,admin40;
 String freshDb,pw;BackupConfig cfg;

 static Actor actor(UUID c,UUID f,String...p){return new Actor(UUID.randomUUID(),c,f,Set.of(p));}
 static UUID k(){return UUID.randomUUID();}
 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_RELIABILITY_PG_TEST")),"set MEDICURIA_RELIABILITY_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_RELIABILITY_TEST_JDBC_URL");adminUser=System.getenv("MEDICURIA_RELIABILITY_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_RELIABILITY_TEST_ADMIN_PASSWORD");
 }
 String dbUrl(String name){return url.replaceFirst("/[^/?]+(\\?|$)","/"+name+"$1");}
 static String role(String name,String attrs,String pw){return "DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+name+"') THEN CREATE ROLE "+name+" "+attrs+"; END IF; ALTER ROLE "+name+" PASSWORD '"+pw+"'; END $$";}
 static final String WARD_SQL="""
  BEGIN;
  CREATE SCHEMA medicuria_demo_ward;
  CREATE TABLE medicuria_demo_ward.wards(id bigserial PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, code text NOT NULL);
  CREATE TABLE medicuria_demo_ward.beds(id uuid PRIMARY KEY, ward_id bigint NOT NULL REFERENCES medicuria_demo_ward.wards(id), cell_id uuid NOT NULL, facility_id uuid NOT NULL, label text NOT NULL);
  CREATE FUNCTION medicuria_demo_ward.no_change() RETURNS trigger LANGUAGE plpgsql AS $t$ BEGIN RAISE EXCEPTION 'immutable'; END $t$;
  CREATE TRIGGER beds_immutable BEFORE UPDATE OR DELETE ON medicuria_demo_ward.beds FOR EACH ROW EXECUTE FUNCTION medicuria_demo_ward.no_change();
  ALTER TABLE medicuria_demo_ward.wards ENABLE ROW LEVEL SECURITY; ALTER TABLE medicuria_demo_ward.wards FORCE ROW LEVEL SECURITY;
  ALTER TABLE medicuria_demo_ward.beds ENABLE ROW LEVEL SECURITY; ALTER TABLE medicuria_demo_ward.beds FORCE ROW LEVEL SECURITY;
  CREATE POLICY scoped ON medicuria_demo_ward.wards FOR ALL TO medicuria_reliability_runtime USING (facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
  CREATE POLICY scoped ON medicuria_demo_ward.beds FOR ALL TO medicuria_reliability_runtime USING (facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
  GRANT USAGE ON SCHEMA medicuria_demo_ward TO medicuria_reliability_runtime;
  GRANT SELECT ON medicuria_demo_ward.wards, medicuria_demo_ward.beds TO medicuria_reliability_runtime;
  COMMIT;
  """;

 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(url,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  pw="pw-"+UUID.randomUUID();
  admin.execute(role(RUNTIME,"LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS",RUNTIME_PW));
  admin.execute(role(READER,"LOGIN INHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION BYPASSRLS",pw));
  admin.execute("GRANT pg_read_all_data TO "+READER);
  admin.execute(role(RESTORER,"LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS",pw));
  admin.execute("DROP SCHEMA IF EXISTS "+M40+" CASCADE");admin.execute("DROP SCHEMA IF EXISTS "+WARD+" CASCADE");
  wardMigrations=Files.createDirectories(tmp.resolve("ward-migrations"));Files.writeString(wardMigrations.resolve("V001__demo_ward.sql"),WARD_SQL);
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){
   for(Path p:new BackupConfig("","",List.of()).migrations(target(M40,"db/migration",RESTORER)))s.execute(Files.readString(p));
   s.execute(WARD_SQL);
  }
  freshDb="m40_restore_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  admin.execute("CREATE DATABASE "+freshDb+" OWNER "+RESTORER);
  archive=Files.createDirectories(tmp.resolve("archive"));secrets=Files.createDirectories(tmp.resolve("secrets"));
  byte[] key=new byte[32];new SecureRandom().nextBytes(key);
  Files.writeString(secrets.resolve(facility+".k1"),Base64.getEncoder().encodeToString(key));
  Files.writeString(secrets.resolve("reader-pw"),pw);Files.writeString(secrets.resolve("restore-pw"),pw);
  build(RESTORER);
 }
 Target target(String schema,String migrations,String restoreUser){
  return new Target(schema.equals(M40)?"reliability":"demo-ward",schema,url,READER,"reader-pw",migrations,dbUrl(freshDb==null?"none":freshDb),restoreUser,restoreUser.equals(RESTORER)?"restore-pw":"admin-pw",null);
 }
 void build(String restoreUser)throws Exception{
  if(!restoreUser.equals(RESTORER))Files.writeString(secrets.resolve("admin-pw"),adminPassword);
  BackupConfig cfg=this.cfg=new BackupConfig(archive.toString(),secrets.toString(),List.of(target(M40,"db/migration",restoreUser),target(WARD,wardMigrations.toString(),restoreUser)));
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RUNTIME,RUNTIME_PW);
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,RUNTIME);
  bk=new BackupService(db);lb=new LogicalBackupService(db,bk,cfg);settings=new FacilitySettings(db);obs=new ObservabilityService(db);
  ops=actor(cell,facility,Perm.SERVICE_MANAGE,Perm.HEALTH_READ,Perm.BACKUP_CREATE,Perm.BACKUP_READ,Perm.RESTORE_REQUEST,Perm.RECOVERY_READ);
  verifier=actor(cell,facility,Perm.BACKUP_VERIFY,Perm.BACKUP_READ);
  approver=actor(cell,facility,Perm.RESTORE_APPROVE,Perm.RECOVERY_READ);
  other=actor(cell,otherFacility,Perm.SERVICE_MANAGE,Perm.HEALTH_READ);
  admin40=actor(cell,facility,Perm.POLICY_MANAGE,Perm.HEALTH_READ);
 }
 @AfterEach void dropFresh(){if(admin!=null&&freshDb!=null)admin.execute("DROP DATABASE IF EXISTS "+freshDb+" WITH (FORCE)");}

 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return (Map<String,Object>)r.body();}
 @SuppressWarnings("unchecked") Map<String,Object> anyBody(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Map<String,Object> m){return UUID.fromString(String.valueOf(m.get("id")));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 interface ThrowingRunnable{void run()throws Exception;}
 String code(ThrowingRunnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}catch(Exception e){return e.toString();}}
 long audits(UUID aggregate,String action){return admin.queryForObject("SELECT count(*) FROM medicuria_reliability.audit_events WHERE aggregate_id=? AND action=?",Long.class,aggregate,action);}
 Path fileOf(UUID backup){return archive.resolve(String.valueOf(((List<?>)bk.get(ops,backup).get("objectRefs")).getFirst()));}
 long count(String jdbcUrl,String user,String password,String sql)throws SQLException{
  try(Connection c=DriverManager.getConnection(jdbcUrl,user,password);Statement s=c.createStatement();ResultSet rs=s.executeQuery(sql)){rs.next();return rs.getLong(1);}
 }

 void seed(){
  body(obs.registerService(ops,k(),new ServiceRequest("clinical-api","Synthetic clinical API","CRITICAL","team-a","db of clinical-api",99.9,List.of())));
  body(obs.registerService(other,k(),new ServiceRequest("other-api","Synthetic other API","SUPPORT","team-b","db of other-api",99.0,List.of())));
  admin.update("INSERT INTO medicuria_demo_ward.wards(cell_id,facility_id,code) VALUES(?,?,'WARD-A'),(?,?,'WARD-B')",cell,facility,cell,otherFacility);
  admin.update("INSERT INTO medicuria_demo_ward.beds(id,ward_id,cell_id,facility_id,label) SELECT gen_random_uuid(),id,cell_id,facility_id,code||'-1' FROM medicuria_demo_ward.wards");
 }
 UUID created(String target){return id(body(lb.create(ops,k(),new CreateRequest(target,"k1"))));}
 UUID verified(String target){
  UUID id=created(target);
  assertEquals("VERIFIED",body(lb.verifyArtifact(verifier,k(),id,new ArtifactVerification("drill/synthetic-runbook-7"))).get("status"));
  return id;
 }
 Map<String,Object> approved(UUID backup){
  Map<String,Object> r=body(lb.requestRestore(ops,k(),backup,new RestoreRequest("Synthetic restore drill")));
  return body(lb.approveRestore(approver,k(),id(r),new RestoreDecision(ver(r))));
 }

 @Test void creationIsEncryptedWithTheFacilityKeyUsesFacilityRetentionAndFailsClosedWithoutAKey()throws Exception{
  seed();
  body(settings.change(admin40,k(),"backup_retention_days",new FacilitySettings.Change(45,0L,"Records policy asks for 45 days")));
  Map<String,Object> b=body(lb.create(ops,k(),new CreateRequest("reliability","k1")));
  Path file=archive.resolve(String.valueOf(((List<?>)b.get("objectRefs")).getFirst()));
  String raw=new String(Files.readAllBytes(file),StandardCharsets.ISO_8859_1);
  assertTrue(raw.startsWith("MCBK3\n"));
  assertFalse(raw.contains("clinical-api")||raw.contains("manifest.tsv")||raw.contains("tables/"),"no plaintext and no readable zip entries in the archive");
  assertEquals(LogicalBackupService.fileDigest(file),String.valueOf(b.get("digest")).trim());
  assertEquals("RECORDED",b.get("status"));assertEquals("k1",b.get("keyRef"));assertEquals("target/reliability",b.get("databaseRef"));
  assertEquals(Duration.ofDays(45),Duration.between(Instant.parse((String)b.get("finishedAt")),Instant.parse((String)b.get("retentionUntil"))));
  assertEquals(1L,audits(id(b),"RECORD"));
  long files;try(var l=Files.list(archive)){files=l.count();}
  assertEquals("backup_key_unavailable",code(()->lb.create(ops,k(),new CreateRequest("reliability","k2"))));
  assertEquals("backup_key_unavailable",code(()->lb.create(ops,k(),new CreateRequest("reliability","../reader-pw"))));
  Files.writeString(secrets.resolve(facility+".short"),Base64.getEncoder().encodeToString(new byte[16]));
  assertEquals("backup_key_unavailable",code(()->lb.create(ops,k(),new CreateRequest("reliability","short"))),"only a 256-bit key is accepted");
  assertEquals("backup_target_unknown",code(()->lb.create(ops,k(),new CreateRequest("payroll","k1"))));
  assertEquals("permission_denied",code(()->lb.create(verifier,k(),new CreateRequest("reliability","k1"))));
  assertEquals("backup_key_unavailable",code(()->lb.create(actor(cell,otherFacility,Perm.BACKUP_CREATE),k(),new CreateRequest("reliability","k1"))),"keys are named by the caller's own facility");
  try(var l=Files.list(archive)){assertEquals(files,l.count(),"a refused create writes nothing");}
 }

 @Test void anotherFacilityReusingTheIdempotencyKeyGetsItsOwnArchive()throws Exception{
  seed();
  byte[] key=new byte[32];new SecureRandom().nextBytes(key);
  Files.writeString(secrets.resolve(otherFacility+".k1"),Base64.getEncoder().encodeToString(key));
  Actor elsewhere=actor(cell,otherFacility,Perm.BACKUP_CREATE,Perm.BACKUP_READ);
  UUID cmd=k();
  Map<String,Object> mine=body(lb.create(ops,cmd,new CreateRequest("reliability","k1")));
  Map<String,Object> theirs=body(lb.create(elsewhere,cmd,new CreateRequest("reliability","k1")));
  assertNotEquals(mine.get("objectRefs"),theirs.get("objectRefs"),"one facility never adopts another facility's archive");
  assertNotEquals(mine.get("digest"),theirs.get("digest"));
 }

 @Test void artifactVerificationRecomputesDigestKeyAndChecksums()throws Exception{
  seed();
  UUID good=verified("reliability");
  assertEquals(1L,audits(good,"VERIFY"));
  UUID bad=created("reliability");Path f=fileOf(bad);byte[] raw=Files.readAllBytes(f);raw[raw.length-5]^=1;Files.write(f,raw);
  assertEquals("VERIFICATION_FAILED",body(lb.verifyArtifact(verifier,k(),bad,new ArtifactVerification("drill/7"))).get("status"));
  assertEquals(1L,audits(bad,"VERIFY_FAILED"));
  UUID ward=created("demo-ward");
  assertEquals("verifier_must_be_independent",code(()->lb.verifyArtifact(new Actor(ops.id(),cell,facility,Set.of(Perm.BACKUP_VERIFY)),k(),ward,new ArtifactVerification("drill/7"))));
  UUID lost=created("reliability");Files.delete(secrets.resolve(facility+".k1"));
  Map<String,Object> v=body(lb.verifyArtifact(verifier,k(),lost,new ArtifactVerification("drill/7")));
  assertEquals("VERIFICATION_FAILED",v.get("status"),"a backup nobody can decrypt is not verified");
 }

 @Test void twoPersonRestoreIntoAFreshDatabaseAsARestrictedOwnerKeepsForcedRls()throws Exception{
  seed();
  UUID b=verified("reliability");
  Map<String,Object> r=body(lb.requestRestore(ops,k(),b,new RestoreRequest("Synthetic restore drill")));
  assertEquals("REQUESTED",r.get("status"));
  assertEquals("invalid_transition",code(()->lb.executeRestore(ops,k(),id(r),new RestoreDecision(ver(r)))),"no restore before approval");
  assertEquals("approver_must_be_independent",code(()->lb.approveRestore(new Actor(ops.id(),cell,facility,Set.of(Perm.RESTORE_APPROVE)),k(),id(r),new RestoreDecision(ver(r)))));
  assertEquals("permission_denied",code(()->lb.approveRestore(ops,k(),id(r),new RestoreDecision(ver(r)))));
  Map<String,Object> a=body(lb.approveRestore(approver,k(),id(r),new RestoreDecision(ver(r))));
  assertEquals("APPROVED",a.get("status"));
  Map<String,Object> done=body(lb.executeRestore(ops,k(),id(r),new RestoreDecision(ver(a))));
  assertEquals("COMPLETED",done.get("status"));assertEquals("RESTORED",done.get("outcome"));
  assertEquals("stale_version",code(()->lb.executeRestore(ops,k(),id(r),new RestoreDecision(ver(a)))));
  assertEquals("invalid_transition",code(()->lb.executeRestore(ops,k(),id(r),new RestoreDecision(ver(done)))),"a restore runs once");
  for(String act:List.of("REQUEST","APPROVE","EXECUTE_START","EXECUTE"))assertEquals(1L,audits(id(r),act),act);
  assertEquals(1L,audits(b,"RESTORE"));
  String fresh=dbUrl(freshDb);
  assertEquals(0L,count(fresh,adminUser,adminPassword,"SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_reliability' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)"));
  assertEquals(0L,count(fresh,adminUser,adminPassword,"SELECT count(*) FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_reliability' AND NOT g.tgisinternal AND g.tgenabled='D'"));
  assertEquals(2L,count(fresh,adminUser,adminPassword,"SELECT count(*) FROM medicuria_reliability.services"));
  assertEquals(0L,count(fresh,RESTORER,pw,"SELECT count(*) FROM medicuria_reliability.services"),"the restoring owner itself is held by FORCE RLS after commit");
  assertEquals(0L,count(fresh,RUNTIME,RUNTIME_PW,"SELECT count(*) FROM medicuria_reliability.services"),"no scope, no rows");
  try(Connection rt=DriverManager.getConnection(fresh,RUNTIME,RUNTIME_PW);Statement s=rt.createStatement()){
   rt.setAutoCommit(false);
   s.execute("SELECT set_config('medicuria.cell','"+cell+"',true),set_config('medicuria.facility','"+facility+"',true)");
   ResultSet rs=s.executeQuery("SELECT service_key FROM medicuria_reliability.services");List<String> keys=new ArrayList<>();while(rs.next())keys.add(rs.getString(1));
   assertEquals(List.of("clinical-api"),keys);
   assertThrows(SQLException.class,()->s.execute("DELETE FROM medicuria_reliability.audit_events"));
   rt.rollback();
  }
  try(Connection c=DriverManager.getConnection(fresh,adminUser,adminPassword);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("UPDATE medicuria_reliability.audit_events SET action='X'"),"immutability triggers are live again");
  }
  assertEquals(1L,((Number)lb.restoreRequests(approver,0,25).get("total")).longValue());
 }

 @Test void everyConfiguredTargetIsBackedUpAndRestoredWithForeignKeysAndSequences()throws Exception{
  seed();
  assertEquals(List.of("reliability","demo-ward"),lb.schedule(ops).get("targets"));
  for(String target:List.of("reliability","demo-ward")){
   Map<String,Object> a=approved(verified(target));
   assertEquals("COMPLETED",body(lb.executeRestore(ops,k(),id(a),new RestoreDecision(ver(a)))).get("status"),target);
  }
  String fresh=dbUrl(freshDb);
  assertEquals(2L,count(fresh,adminUser,adminPassword,"SELECT count(*) FROM medicuria_demo_ward.beds b JOIN medicuria_demo_ward.wards w ON w.id=b.ward_id"));
  assertEquals(0L,count(fresh,adminUser,adminPassword,"SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_demo_ward' AND c.relkind='r' AND NOT c.relforcerowsecurity"));
  assertTrue(count(fresh,adminUser,adminPassword,"SELECT nextval('medicuria_demo_ward.wards_id_seq')")>2,"the sequence continues after the restored rows");
  try(Connection c=DriverManager.getConnection(fresh,adminUser,adminPassword);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("DELETE FROM medicuria_demo_ward.beds"));
  }
 }

 @Test void aTamperedArchiveIsRefusedBeforeTheTargetIsTouchedAndTheRefusalIsAudited()throws Exception{
  seed();
  UUID b=verified("reliability");
  Map<String,Object> a=approved(b);
  Path f=fileOf(b);byte[] raw=Files.readAllBytes(f);raw[raw.length/2]^=0x20;Files.write(f,raw);
  Reply r=lb.executeRestore(ops,k(),id(a),new RestoreDecision(ver(a)));
  assertEquals(409,r.status());assertEquals("FAILED",anyBody(r).get("status"));assertEquals("backup_tampered",anyBody(r).get("outcome"));
  assertEquals(1L,audits(b,"RESTORE_REFUSED"));assertEquals(0L,audits(b,"RESTORE"));assertEquals(1L,audits(id(a),"EXECUTE_FAILED"));
  assertEquals(0L,count(dbUrl(freshDb),adminUser,adminPassword,"SELECT count(*) FROM pg_namespace WHERE nspname='medicuria_reliability'"),"nothing was restored");
 }

 @Test void aSuperuserRestoreRoleAndANonEmptyTargetAreRefused()throws Exception{
  seed();
  build(adminUser);
  UUID b=verified("reliability");
  Map<String,Object> a=approved(b);
  assertEquals("restore_role_not_restricted",anyBody(lb.executeRestore(ops,k(),id(a),new RestoreDecision(ver(a)))).get("outcome"));
  build(RESTORER);
  Map<String,Object> a2=approved(b);
  try(Connection c=DriverManager.getConnection(dbUrl(freshDb),RESTORER,pw);Statement s=c.createStatement()){s.execute("CREATE SCHEMA medicuria_reliability");}
  assertEquals("restore_target_not_empty",anyBody(lb.executeRestore(ops,k(),id(a2),new RestoreDecision(ver(a2)))).get("outcome"));
  UUID plain=created("reliability");
  assertEquals("backup_not_verified",code(()->lb.requestRestore(ops,k(),plain,new RestoreRequest("Synthetic restore drill"))));
 }

 @Test void aLargeTableStreamsAcrossManyEncryptedSegmentsAndRestoresParentsFirst()throws Exception{
  // Random text that the zip cannot squeeze: well over 1 MiB of COPY text per table, so the archive spans several 1 MiB segments; beds (children) sort before wards (parents) by name.
  admin.update("INSERT INTO medicuria_demo_ward.wards(cell_id,facility_id,code) SELECT ?,?,'WARD-'||g||'-'||md5(random()::text)||md5(random()::text)||md5(random()::text) FROM generate_series(1,30000) g",cell,facility);
  admin.update("INSERT INTO medicuria_demo_ward.beds(id,ward_id,cell_id,facility_id,label) SELECT gen_random_uuid(),id,cell_id,facility_id,code||'-1' FROM medicuria_demo_ward.wards");
  UUID b=verified("demo-ward");
  assertTrue(Files.size(fileOf(b))>2L*ArchiveCipher.SEGMENT,"several segments");
  Map<String,Object> a=approved(b);
  Map<String,Object> done=body(lb.executeRestore(ops,k(),id(a),new RestoreDecision(ver(a))));
  assertEquals("COMPLETED",done.get("status"));
  assertEquals(60000L,((Number)((Map<?,?>)done.get("result")).get("rows")).longValue());
  assertEquals(30000L,count(dbUrl(freshDb),adminUser,adminPassword,"SELECT count(*) FROM medicuria_demo_ward.beds b JOIN medicuria_demo_ward.wards w ON w.id=b.ward_id"));
 }

 @Test void aTargetInTheFreshDatabasesPublicSchemaRestores()throws Exception{
  // clinical-core keeps its tables in public, which every fresh database already has (empty, owned by pg_database_owner).
  Path pub=Files.createDirectories(tmp.resolve("public-migrations"));
  Files.writeString(pub.resolve("V001__pub.sql"),WARD_SQL.replace("CREATE SCHEMA medicuria_demo_ward;","").replace("medicuria_demo_ward.","public.").replace("ON SCHEMA medicuria_demo_ward","ON SCHEMA public"));
  String src="m40_pubsrc_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  admin.execute("CREATE DATABASE "+src);
  try{
   try(Connection c=DriverManager.getConnection(dbUrl(src),adminUser,adminPassword);Statement s=c.createStatement()){
    s.execute(Files.readString(pub.resolve("V001__pub.sql")));
    s.execute("INSERT INTO public.wards(cell_id,facility_id,code) VALUES('"+cell+"','"+facility+"','PUB-A')");
   }
   BackupConfig cfg=new BackupConfig(archive.toString(),secrets.toString(),List.of(new Target("clinical","public",dbUrl(src),READER,"reader-pw",pub.toString(),dbUrl(freshDb),RESTORER,"restore-pw",null)));
   lb=new LogicalBackupService(db,bk,cfg);
   Map<String,Object> a=approved(verified("clinical"));
   assertEquals("COMPLETED",body(lb.executeRestore(ops,k(),id(a),new RestoreDecision(ver(a)))).get("status"));
   assertEquals(1L,count(dbUrl(freshDb),adminUser,adminPassword,"SELECT count(*) FROM public.wards"));
   Map<String,Object> again=approved(verified("clinical"));
   assertEquals("restore_target_not_empty",anyBody(lb.executeRestore(ops,k(),id(again),new RestoreDecision(ver(again)))).get("outcome"),"a used public schema is not empty");
  }finally{admin.execute("DROP DATABASE IF EXISTS "+src+" WITH (FORCE)");}
 }

 @Test void scheduleFollowsTheFacilityInterval(){
  Map<String,Object> s=lb.schedule(ops);
  assertEquals(Boolean.TRUE,s.get("due"));assertEquals(24L,((Number)s.get("intervalHours")).longValue());
  assertNull(s.get("keyRef"),"no automatic backups, so no key to fill in");
  body(settings.change(admin40,k(),"backup_full_interval_hours",new FacilitySettings.Change(6,0L,"Pilot wants four backups a day")));
  created("reliability");
  s=lb.schedule(ops);
  assertEquals(6L,((Number)s.get("intervalHours")).longValue());assertEquals(Boolean.FALSE,s.get("due"));
  clock.now=clock.now.plus(Duration.ofHours(7));
  assertEquals(Boolean.TRUE,lb.schedule(ops).get("due"));
  assertEquals("invalid_setting_value",code(()->settings.change(admin40,k(),"backup_retention_days",new FacilitySettings.Change(0,0L,"zero days is not allowed"))));
 }
 /** The hospital's backup time: from a day on, the next backup starts then, on the hospital's clock (Douala is one hour ahead of UTC). */
 @Test void theNightlyBackupStartsAtTheTimeTheHospitalSet()throws Exception{
  AutoBackup auto=new AutoBackup(db,lb,cfg);
  Files.writeString(secrets.resolve("auto-scopes"),cell+" "+facility+" k1\n");
  cfg.zone=ZoneId.of("Africa/Douala");
  assertEquals(2,auto.run(),"the first backup does not wait for the night"); // 1 December, 06:00 UTC
  assertEquals("2026-12-02T01:00:00Z",lb.schedule(ops).get("nextDueAt"),"02:00 in Douala");
  body(settings.change(admin40,k(),"backup_night_minute",new FacilitySettings.Change(23*60+30,0L,"The generator runs until midnight")));
  assertEquals("2026-12-01T22:30:00Z",lb.schedule(ops).get("nextDueAt"));
  clock.now=Instant.parse("2026-12-01T22:29:00Z");assertEquals(0,auto.run());
  clock.now=Instant.parse("2026-12-01T22:31:00Z");assertEquals(2,auto.run());assertEquals(0,auto.run());
  assertEquals("2026-12-02T22:30:00Z",lb.schedule(ops).get("nextDueAt"),"it does not drift");
  body(settings.change(admin40,k(),"backup_full_interval_hours",new FacilitySettings.Change(6,0L,"Pilot wants four backups a day")));
  assertEquals("2026-12-02T04:31:00Z",lb.schedule(ops).get("nextDueAt"),"several a day count from the last one");
  assertEquals("invalid_setting_value",code(()->settings.change(admin40,k(),"backup_night_minute",new FacilitySettings.Change(1440,1L,"There is no minute 1440"))));
 }
 String runState(UUID id){return admin.queryForObject("SELECT status FROM "+M40+".backup_runs WHERE id=?",String.class,id);}
 /** A backup started by hand answers at once, is taken by the worker, and is checked like an automatic one. */
 @Test void aRunStartedByHandIsTakenInTheBackgroundAndChecked()throws Exception{
  var runs=new BackupRuns(db,lb,cfg,new AutoBackup(db,lb,cfg));
  var ask=new BackupRuns.RunRequest("demo-ward","k1",true);UUID cmd=k();
  Map<String,Object> run=body(runs.start(ops,cmd,ask));UUID id=UUID.fromString(String.valueOf(run.get("id")));
  assertEquals("WAITING",run.get("status"));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM "+M40+".backups",Integer.class),"nothing is taken before the answer");
  assertEquals(id.toString(),String.valueOf(body(runs.start(ops,cmd,ask)).get("id")),"the same command id is the same run");
  assertEquals("backup_already_running",code(()->runs.start(ops,k(),ask)),"one run at a time for each database");
  assertEquals("backup_key_unavailable",code(()->runs.start(ops,k(),new BackupRuns.RunRequest("reliability","none",true))));
  assertEquals("backup_target_unknown",code(()->runs.start(ops,k(),new BackupRuns.RunRequest("nowhere","k1",true))));
  assertEquals("permission_denied",code(()->runs.start(verifier,k(),ask)));
  assertEquals(1,runs.work());assertEquals(0,runs.work());
  Map<String,Object> done=runs.get(ops,id);
  assertEquals("DONE",done.get("status"));assertNull(done.get("reasonEn"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM "+M40+".backups WHERE id=? AND status='VERIFIED' AND recorded_by=? AND verified_by=?",Integer.class,done.get("backupId"),ops.id(),AutoBackup.VERIFIER));
  assertEquals(id.toString(),String.valueOf(body(runs.start(ops,cmd,ask)).get("id")),"a late retry starts nothing");
  assertEquals(0,runs.work());
  assertEquals(1,((List<?>)lb.schedule(ops).get("runs")).size());
  for(String step:List.of("REQUEST","START","FINISH"))assertEquals(1L,audits(id,step),step);
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM "+M40+".backup_runs"));
 }
 /** With automatic checking off, a backup started by hand waits for a person. */
 @Test void aRunStartedByHandWaitsForAPersonWhenAutomaticCheckingIsOff()throws Exception{
  settings.change(admin40,k(),"backup_auto_verify",new FacilitySettings.Change(0L,0L,"checked by hand this week"));
  var runs=new BackupRuns(db,lb,cfg,new AutoBackup(db,lb,cfg));
  body(runs.start(ops,k(),new BackupRuns.RunRequest("demo-ward","k1",true)));
  assertEquals(1,runs.work());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM "+M40+".backups WHERE status='RECORDED'",Integer.class));
 }
 /** A restart ends the run it cut off, with the reason; a backup recorded just before the restart still counts. */
 @Test void aRunCutOffByARestartIsClosed()throws Exception{
  var runs=new BackupRuns(db,lb,cfg,new AutoBackup(db,lb,cfg));
  UUID cut=UUID.fromString(String.valueOf(body(runs.start(ops,k(),new BackupRuns.RunRequest("demo-ward","k1",true))).get("id")));
  UUID saved=UUID.fromString(String.valueOf(body(runs.start(ops,k(),new BackupRuns.RunRequest("reliability","k1",true))).get("id")));
  body(lb.create(ops,saved,new CreateRequest("reliability","k1")));
  admin.update("UPDATE "+M40+".backup_runs SET status='RUNNING',started_at=clock_timestamp(),version=version+1");
  // The worker of another process still holds one of them: it is left alone.
  try(Connection c=DriverManager.getConnection(url,adminUser,adminPassword);Statement s=c.createStatement()){
   s.execute("SELECT pg_advisory_lock(hashtextextended('m40-backup-run|"+facility+"|demo-ward',40))");
   assertEquals(1,runs.work());assertEquals("RUNNING",runState(cut));assertEquals("DONE",runState(saved));
  }
  for(int i=0;i<50&&!"FAILED".equals(runState(cut));i++){runs.work();Thread.sleep(100);}
  Map<String,Object> failed=runs.get(ops,cut);
  assertEquals("FAILED",failed.get("status"));assertEquals("interrupted",failed.get("failure"));assertTrue(String.valueOf(failed.get("reasonEn")).contains("restarted"));
  body(runs.start(ops,k(),new BackupRuns.RunRequest("demo-ward","k1",true)));
  assertEquals(1,runs.work(),"a new one may start");
 }
 /** A run that cannot be taken says why, and older callers still get the backup itself. */
 @Test void aFailedRunSaysWhyAndOlderCallersStillGetTheBackup()throws Exception{
  var runs=new BackupRuns(db,lb,cfg,new AutoBackup(db,lb,cfg));
  UUID id=UUID.fromString(String.valueOf(body(runs.start(ops,k(),new BackupRuns.RunRequest("demo-ward","k1",true))).get("id")));
  Path key=secrets.resolve(facility+".k1");byte[] kept=Files.readAllBytes(key);Files.delete(key);
  assertEquals(1,runs.work());
  assertEquals("backup_key_unavailable",runs.get(ops,id).get("failure"));
  Files.write(key,kept);
  assertEquals("RECORDED",body(runs.start(ops,k(),new BackupRuns.RunRequest("demo-ward","k1",null))).get("status"));
 }
 /** Switching a place off keeps its reason in the audit record; a reason that says nothing is refused. */
 @Test void theReasonForSwitchingAPlaceOffIsKept()throws Exception{
  var places=new BackupDestinations(db,cfg,List.of(new BackupDestinations.Destination("host-disk","LOCAL_DISK","Server",archive.toString())));
  Actor it=actor(cell,facility,Perm.BACKUP_DESTINATION_MANAGE,Perm.BACKUP_READ);
  body(places.choose(it,k(),"host-disk",new BackupDestinations.Choice(true,null)));
  // The place is switched on: nothing to tell while it is there, and a notice when it is gone.
  assertTrue(new ServerWatch(db,cfg,null,places,(f,c,t,r)->true).copies(it).isEmpty());
  var gone=new BackupDestinations(db,cfg,List.of(new BackupDestinations.Destination("host-disk","LOCAL_DISK","Server",archive.resolve("not-there").toString())));
  assertEquals(List.of("copy-host-disk"),new ServerWatch(db,cfg,null,gone,(f,c,t,r)->true).copies(it).stream().map(ServerWatch.Finding::key).toList());
  assertEquals("reason_required",code(()->places.choose(it,k(),"host-disk",new BackupDestinations.Choice(false,"  no  "))));
  assertEquals("reason_required",code(()->places.choose(it,k(),"host-disk",new BackupDestinations.Choice(false,null))));
  body(places.choose(it,k(),"host-disk",new BackupDestinations.Choice(false,"The disk is being replaced")));
  assertEquals("The disk is being replaced",admin.queryForObject("SELECT details->>'reason' FROM "+M40+".audit_events WHERE aggregate_type='BACKUP_DEST' AND to_status='OFF'",String.class));
  assertEquals("NONE",((Map<?,?>)places.list(it).get("nightly")).get("state"));
 }
 /** Backups are taken and checked with nobody signed in; the hospital's settings decide when, and whether at all. */
 @Test void backupsAreTakenAndCheckedWithoutAPerson()throws Exception{
  AutoBackup auto=new AutoBackup(db,lb,cfg);
  assertEquals(0,auto.run(),"no facility is named for automatic backups yet");
  Files.writeString(secrets.resolve("auto-scopes"),"# cell facility key\n"+cell+" "+facility+" k1\n");
  assertEquals("k1",lb.schedule(ops).get("keyRef"),"the backup screen fills in the key of the automatic backups");
  assertEquals(2,auto.run(),"one backup per configured target");
  String verified="SELECT count(*) FROM "+M40+".backups WHERE status='VERIFIED' AND recorded_by='"+AutoBackup.RECORDER+"' AND verified_by='"+AutoBackup.VERIFIER+"'";
  assertEquals(2,admin.queryForObject(verified,Integer.class));
  assertEquals(0,auto.run(),"not due again inside the interval");
  clock.now=clock.now.plus(Duration.ofHours(25));
  assertEquals(2,auto.run());
  assertEquals(4,admin.queryForObject(verified,Integer.class));
  settings.change(admin40,k(),"backup_auto_verify",new FacilitySettings.Change(0L,0L,"checked by hand this week"));
  clock.now=clock.now.plus(Duration.ofHours(25));
  assertEquals(2,auto.run());
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM "+M40+".backups WHERE status='RECORDED'",Integer.class));
  settings.change(admin40,k(),"backup_auto_enabled",new FacilitySettings.Change(0L,0L,"storage being replaced"));
  clock.now=clock.now.plus(Duration.ofHours(25));
  assertEquals(0,auto.run(),"the hospital turned automatic backups off");
  Files.writeString(secrets.resolve("auto-scopes"),"not-a-uuid "+facility+" k1\n");
  assertNull(lb.schedule(ops).get("keyRef"),"an unreadable list does not close the backup screen");
  assertThrows(IllegalStateException.class,auto::run);
 }
 /** A backup that cannot be taken, or that fails its checks, is told to people once, not at every retry. */
 @Test void aFailedBackupIsToldToPeopleOnce()throws Exception{
  List<String> notices=new java.util.concurrent.CopyOnWriteArrayList<>();java.util.Set<UUID> commands=java.util.concurrent.ConcurrentHashMap.newKeySet();
  AutoBackup auto=new AutoBackup(db,lb,cfg,(f,c,title,ref)->{if(commands.add(c))notices.add(title);return true;});
  Files.writeString(secrets.resolve("auto-scopes"),cell+" "+facility+" k1"+(char)10);
  assertEquals(2,auto.run());assertEquals(List.of(),notices,"good backups send nothing");
  // An archive damaged on disk before its check: the next backup is recorded, then fails verification.
  settings.change(admin40,k(),"backup_auto_verify",new FacilitySettings.Change(0L,0L,"damage one before the check"));
  clock.now=clock.now.plus(Duration.ofHours(25));
  assertEquals(2,auto.run());
  try(var l=Files.list(cfg.archive("x").getParent())){
   for(Path f:l.filter(x->x.toString().endsWith(".mcbk")).toList()){
    String name=f.getFileName().toString();
    if(admin.queryForObject("SELECT count(*) FROM "+M40+".backups WHERE status='RECORDED' AND object_refs[1]=?",Integer.class,name)==1){Files.write(f,new byte[]{1,2,3});break;}
   }
  }
  settings.change(admin40,k(),"backup_auto_verify",new FacilitySettings.Change(1L,1L,"checks back on"));
  auto.run();
  assertEquals(1,notices.size(),"one notice for the damaged backup: "+notices);
  assertTrue(notices.getFirst().contains("failed its checks"));
  auto.run();
  assertEquals(1,notices.size(),"no second notice for the same backup");
 }
 /** Old archives are removed by themselves: past retention, or failed. The newest usable backup always stays. */
 @Test void archivesPastTheirRetentionAreRemovedSoTheDiskCannotFill()throws Exception{
  AutoBackup auto=new AutoBackup(db,lb,cfg);
  Files.writeString(secrets.resolve("auto-scopes"),cell+" "+facility+" k1"+(char)10);
  settings.change(admin40,k(),"backup_retention_days",new FacilitySettings.Change(2,0L,"Small disk in the pilot"));
  java.util.function.Supplier<Long> files=()->{try(var l=Files.list(cfg.archive("x").getParent())){return l.filter(f->f.toString().endsWith(".mcbk")).count();}catch(java.io.IOException e){throw new IllegalStateException(e);}};
  assertEquals(2,auto.run());assertEquals(2L,files.get());
  clock.now=clock.now.plus(Duration.ofHours(25));
  assertEquals(2,auto.run());assertEquals(4L,files.get(),"inside retention nothing is removed");
  clock.now=clock.now.plus(Duration.ofHours(25));
  assertEquals(2,auto.run());assertEquals(4L,files.get(),"the first day's archives are past two days and gone");
  clock.now=clock.now.plus(Duration.ofDays(30));
  var recorder=new org.medicuria.reliability.domain.Domain.Actor(AutoBackup.RECORDER,cell,facility,java.util.Set.of(org.medicuria.reliability.domain.Domain.Perm.BACKUP_CREATE,org.medicuria.reliability.domain.Domain.Perm.BACKUP_READ));
  for(String target:cfg.names())auto.prune(recorder,"target/"+target);
  assertEquals(2L,files.get(),"the newest backup of each target stays, however old");
 }
 /** The failover set is read through its control interface, and the hospital's settings are written to it only when they differ. */
 @Test void failoverStatusIsReadAndSettingsAreApplied()throws Exception{
  Files.writeString(secrets.resolve("auto-scopes"),cell+" "+facility+" k1");
  Files.writeString(secrets.resolve("failover-api-password"),"api-secret");
  Map<String,Object> config=new java.util.concurrent.ConcurrentHashMap<>(Map.of("ttl",30,"maximum_lag_on_failover",1048576,"synchronous_mode",true));
  List<String> auth=new java.util.concurrent.CopyOnWriteArrayList<>();
  var server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/cluster",x->{
   byte[] b=db.encode(Db.m("members",List.of(Db.m("name","pg-a","role","leader","state","running"),Db.m("name","pg-b","role","sync_standby","state","streaming","lag",0)))).getBytes(StandardCharsets.UTF_8);
   x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
  server.createContext("/config",x->{
   if(x.getRequestMethod().equals("PATCH")){
    auth.add(String.valueOf(x.getRequestHeaders().getFirst("Authorization")));
    @SuppressWarnings("unchecked") Map<String,Object> p=(Map<String,Object>)db.decode(new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
    config.putAll(p);
   }
   byte[] b=db.encode(config).getBytes(StandardCharsets.UTF_8);
   x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
  server.start();
  try{
   FailoverService f=new FailoverService(db,cfg,List.of("http://127.0.0.1:"+server.getAddress().getPort()));
   Map<String,Object> st=f.status(admin40);
   assertEquals("pg-a",st.get("leader"));assertEquals(true,st.get("standbyReady"));assertEquals(30L,st.get("takeoverSeconds"));assertEquals(true,st.get("synchronous"));
   assertFalse(f.apply(),"the shipped defaults are already in force");
   settings.change(admin40,k(),"failover_takeover_seconds",new FacilitySettings.Change(60L,0L,"slow link between the servers"));
   assertTrue(f.apply());
   assertEquals(60,((Number)config.get("ttl")).intValue());assertEquals(20,((Number)config.get("loop_wait")).intValue());assertEquals(20,((Number)config.get("retry_timeout")).intValue());
   assertEquals("Basic "+Base64.getEncoder().encodeToString("medicuria:api-secret".getBytes(StandardCharsets.UTF_8)),auth.getFirst());
   assertFalse(f.apply(),"nothing is written twice");
   assertEquals(1,auth.size());
   assertThrows(Violation.class,()->f.status(approver),"status needs the health permission");
   assertEquals(false,new FailoverService(db,cfg,List.of()).status(admin40).get("configured"));
   assertThrows(IllegalStateException.class,()->new FailoverService(db,cfg,List.of("http://bad host/")));
  }finally{server.stop(0);}
 }
 /**
  * The identity database (real accounts, jobs, approvals): its own files, in restore-order.txt, rebuild the schema in the empty restore database,
  * worked by the no-login role the files ask for, and every row comes back. The files are the real ones of services/identity/db.
  */
 @Test void theIdentityDatabaseIsRestoredByItsNoLoginOwner()throws Exception{
  String src="m40_identity_"+UUID.randomUUID().toString().replace("-","").substring(0,10),owner="medicuria_identity_owner",restoreOwner="medicuria_identity_restore_owner";
  for(String r:List.of(owner,restoreOwner,"medicuria_identity_admin_runtime","medicuria_identity_m33_screens_runtime","medicuria_identity_break_glass_runtime","medicuria_identity_grant_feed_reader","medicuria_identity_bg_overview_reader","medicuria_identity_leaving_runtime","medicuria_staff_session_runtime"))
   admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+r+"') THEN CREATE ROLE "+r+" NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; END IF; END $$");
  admin.execute("GRANT "+restoreOwner+" TO "+RESTORER+" WITH ADMIN FALSE, INHERIT FALSE, SET TRUE");
  admin.execute("CREATE DATABASE "+src+" OWNER "+owner);
  admin.execute("GRANT CREATE ON DATABASE "+freshDb+" TO "+restoreOwner);
  try{
   Target t=new Target("identity","medicuria_identity",dbUrl(src),READER,"reader-pw","../identity/db",dbUrl(freshDb),RESTORER,"restore-pw",restoreOwner);
   List<Path> files=cfg.migrations(t);
   try(Connection c=DriverManager.getConnection(dbUrl(src),adminUser,adminPassword);Statement s=c.createStatement()){
    s.execute("SET ROLE "+owner);
    for(Path p:files)s.execute(Files.readString(p));
    s.execute("RESET ROLE");
    s.execute("INSERT INTO medicuria_identity.staff_request_people VALUES('"+cell+"','"+facility+"','"+UUID.randomUUID()+"','Synthetic Person',true,true,now()+interval '1 day')");
   }
   java.io.ByteArrayOutputStream zip=new java.io.ByteArrayOutputStream();Manifest m;
   try(Connection c=cfg.reader(t)){m=LogicalBackupService.dump(c,t.schema(),zip);}
   assertTrue(m.tables().stream().anyMatch(x->x.table().equals("staff_request_people")&&x.rows()==1));
   try(Connection c=cfg.restorer(t)){assertThrows(SQLException.class,()->LogicalBackupService.load(c,m,new java.io.ByteArrayInputStream(zip.toByteArray()),files),"a login may not own the identity tables");}
   try(Connection c=cfg.restorer(t)){LogicalBackupService.workAs(c,t.restoreOwnerRole());LogicalBackupService.load(c,m,new java.io.ByteArrayInputStream(zip.toByteArray()),files);}
   assertEquals(1,count(dbUrl(freshDb),adminUser,adminPassword,"SELECT count(*) FROM medicuria_identity.staff_request_people WHERE display_name='Synthetic Person'"));
  }finally{admin.execute("DROP DATABASE IF EXISTS "+src+" WITH (FORCE)");}
 }
}
