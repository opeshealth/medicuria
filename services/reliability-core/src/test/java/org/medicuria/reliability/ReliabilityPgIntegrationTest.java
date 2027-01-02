package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.reliability.BackupService.*;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.IncidentService.*;
import org.medicuria.reliability.ObservabilityService.*;
import org.medicuria.reliability.RecoveryService.*;
import org.medicuria.reliability.domain.Domain;
import org.medicuria.reliability.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/** Real PostgreSQL integration (disposable 18.x, restricted runtime role, forced RLS). Opt-in: MEDICURIA_RELIABILITY_PG_TEST=1. All services, backups and recoveries here are SYNTHETIC. */
class ReliabilityPgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_reliability_runtime",runtimePassword="m40-ci-only";
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;ObservabilityService obs;IncidentService inc;BackupService bk;RecoveryService rec;JdbcTemplate admin;DataSource runtimeDs;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor ops,verifier,authorizer,approver;

 static Actor actor(UUID c,UUID f,String... p){return new Actor(UUID.randomUUID(),c,f,Set.of(p));}
 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_RELIABILITY_PG_TEST")),"set MEDICURIA_RELIABILITY_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_RELIABILITY_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_RELIABILITY_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_RELIABILITY_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_RELIABILITY_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_reliability_runtime') THEN CREATE ROLE medicuria_reliability_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_reliability CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){s.execute(Files.readString(Path.of("db","migration","V001__m40_reliability.sql")));s.execute(Files.readString(Path.of("db","migration","V002__m40_backup_policy.sql")));s.execute(Files.readString(Path.of("db","migration","V003__m40_posture_alarms.sql")));s.execute(Files.readString(Path.of("db","migration","V004__m40_evidenced_recovery_point.sql")));s.execute(Files.readString(Path.of("db","migration","V005__m40_facility_settings.sql")));s.execute(Files.readString(Path.of("db","migration","V006__m40_restore_requests.sql")));s.execute(Files.readString(Path.of("db","migration","V007__m40_restore_claim.sql")));s.execute(Files.readString(Path.of("db","migration","V008__m40_backup_destinations.sql")));s.execute(Files.readString(Path.of("db","migration","V009__m40_foreign_key_indexes.sql")));s.execute(Files.readString(Path.of("db","migration","V209__m40_service_interruptions.sql")));s.execute(Files.readString(Path.of("db","migration","V609__m40_support_requests.sql")));s.execute(Files.readString(Path.of("db","migration","V610__m40_backup_runs.sql")));s.execute(Files.readString(Path.of("db","migration","V611__m40_one_person_steps_are_settings.sql")));s.execute(Files.readString(Path.of("db","migration","V612__m40_backup_and_recovery_steps_by_one_person_are_settings.sql")));}
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);runtimeDs=rds;
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_reliability_runtime");
  obs=new ObservabilityService(db);inc=new IncidentService(db);irq=new InterruptionService(db);bk=new BackupService(db);rec=new RecoveryService(db,bk);
  ops=actor(cell,facility,Perm.SERVICE_MANAGE,Perm.SIGNAL_REPORT,Perm.HEALTH_READ,Perm.TELEMETRY_INGEST,Perm.TELEMETRY_READ,Perm.INCIDENT_MANAGE,Perm.BACKUP_RECORD,Perm.BACKUP_READ,Perm.RECOVERY_PLAN,Perm.RECOVERY_OPERATE,Perm.RECOVERY_READ);
  verifier=actor(cell,facility,Perm.BACKUP_VERIFY,Perm.INCIDENT_VERIFY,Perm.RECOVERY_VALIDATE,Perm.BACKUP_READ,Perm.RECOVERY_READ,Perm.HEALTH_READ);
  authorizer=actor(cell,facility,Perm.RECOVERY_AUTHORIZE,Perm.RECOVERY_READ);
  approver=actor(cell,facility,Perm.REOPEN_APPROVE,Perm.RECOVERY_READ,Perm.HEALTH_READ);
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 @SuppressWarnings("unchecked") List<Map<String,Object>> services(){return (List<Map<String,Object>>)obs.board(ops).get("services");}
 Map<String,Object> svc(String key){return services().stream().filter(s->s.get("serviceKey").equals(key)).findFirst().orElseThrow();}
 UUID service(String key,String tier,List<Dependency> deps){return id(body(ok(obs.registerService(ops,k(),new ServiceRequest(key,"Synthetic "+key,tier,"team-"+key,"database+objects of "+key,99.9,deps)))));}
 void signal(UUID svc,String kind,double v){ok(obs.reportSignal(ops,k(),svc,new SignalRequest(kind,v,clock.instant(),null)));}

 // ------------------------------------------------------------------ service interruptions (V209)
 InterruptionService irq;
 /** The warning about connections counts what the limit counts: the people and services connected, never the server's own processes. */
 @Test void onlyRealConnectionsCountAgainstTheLimit()throws Exception{
  String all="SELECT count(*) FROM pg_stat_activity",own=" WHERE backend_type<>'client backend'";
  assertTrue(admin.queryForObject(all+own,Long.class)>0);
  try(var held=runtimeDs.getConnection();var s=held.createStatement();var r=s.executeQuery(ServerHealth.CONNECTIONS_IN_USE)){
   r.next();long used=r.getLong(1);
   assertTrue(used>=1&&used<admin.queryForObject(all,Long.class),"used "+used);
  }
 }
 @Test void interruptionDeclareRestoreCloseIsAuditedIdempotentAndForwardOnly(){
  var declare=new InterruptionService.InterruptionDeclare("Lab system","Ward charts open offline","Paper lab request forms; enter results after restore",clock.instant().minusSeconds(600).toString());
  UUID cmd=k();
  Map<String,Object> d=body(ok(irq.declare(ops,cmd,declare)));
  assertEquals("OPEN",d.get("status"));
  assertEquals(id(d),id(body(ok(irq.declare(ops,cmd,declare)))),"same command id replays the recorded reply");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.service_interruptions"));
  assertEquals("permission_denied",code(()->irq.declare(verifier,k(),declare)));
  assertEquals("invalid_interruption",code(()->irq.declare(ops,k(),new InterruptionService.InterruptionDeclare(" ","x","y",null))));
  assertEquals("invalid_transition",code(()->irq.close(ops,k(),id(d),new InterruptionService.InterruptionClose(ver(d)))));
  assertEquals("stale_version",code(()->irq.restore(ops,k(),id(d),new InterruptionService.InterruptionRestore(ver(d)+5,null))));
  Map<String,Object> r=body(ok(irq.restore(ops,k(),id(d),new InterruptionService.InterruptionRestore(ver(d),null))));
  assertEquals("RESTORED",r.get("status"));
  Map<String,Object> c=body(ok(irq.close(ops,k(),id(d),new InterruptionService.InterruptionClose(ver(r)))));
  assertEquals("CLOSED",c.get("status"));assertEquals(3L,ver(c));
  assertEquals(3L,count("SELECT count(*) FROM medicuria_reliability.audit_events WHERE aggregate_type='INTERRUPTION' AND aggregate_id=?",id(d)));
  assertEquals(3L,count("SELECT count(*) FROM medicuria_reliability.outbox WHERE aggregate_id=?",id(d)));
  assertEquals(1L,((Number)irq.list(ops,"CLOSED",0,25).get("total")).longValue());
  assertEquals(0L,((Number)irq.list(actor(cell,UUID.randomUUID(),Perm.HEALTH_READ),null,0,25).get("total")).longValue(),"another facility sees nothing");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.service_interruptions SET status='OPEN',version=version+1 WHERE id=?",id(d)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_reliability.service_interruptions"));
  assertEquals(0L,new JdbcTemplate(runtimeDs).queryForObject("SELECT count(*) FROM medicuria_reliability.service_interruptions",Long.class),"forced RLS: no scope, no rows");
 }

 // ------------------------------------------------------------------ B01/B02 health and telemetry
 @Test void healthIsDerivedFromFreshSignalsAndDependenciesAndUnknownIsNeverHealthy(){
  UUID db1=service("clinical-db","CRITICAL",List.of()),api=service("clinical-api","CRITICAL",List.of(new Dependency("clinical-db","HARD")));
  assertEquals("UNKNOWN",svc("clinical-db").get("health"));
  signal(db1,"READINESS",1);signal(api,"READINESS",1);
  assertEquals("HEALTHY",svc("clinical-api").get("health"));
  clock.now=clock.now.plusSeconds(10);signal(db1,"READINESS",0);
  Map<String,Object> a=svc("clinical-api");assertEquals("DEGRADED",a.get("health"));assertEquals(Boolean.TRUE,a.get("dependencyDegraded"));assertEquals("DOWN",svc("clinical-db").get("health"));
  clock.now=clock.now.plusSeconds(10);signal(db1,"READINESS",1);signal(api,"LATENCY_P95_MS",1500);
  assertEquals("DEGRADED",svc("clinical-api").get("health"));assertEquals(Boolean.FALSE,svc("clinical-api").get("dependencyDegraded"));
  clock.now=clock.now.plusSeconds(400);
  assertEquals("UNKNOWN",svc("clinical-api").get("health"),"silence is not health");
 }
 @Test void signalsAreValidatedImmutableAndPermissioned(){
  UUID s=service("lab-api","IMPORTANT",List.of());
  assertEquals("invalid_signal",code(()->obs.reportSignal(ops,k(),s,new SignalRequest("MOOD",1,clock.instant(),null))));
  assertEquals("invalid_signal",code(()->obs.reportSignal(ops,k(),s,new SignalRequest("BACKLOG",-1,clock.instant(),null))));
  assertEquals("invalid_signal",code(()->obs.reportSignal(ops,k(),s,new SignalRequest("BACKLOG",1,clock.instant().plusSeconds(3600),null))));
  assertEquals("permission_denied",code(()->obs.reportSignal(verifier,k(),s,new SignalRequest("BACKLOG",1,clock.instant(),null))));
  signal(s,"BACKLOG",5);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.health_signals SET value=0"));
  assertThrows(DataAccessException.class,()->service("lab-api","SUPPORT",List.of()),"duplicate service key");
 }
 @Test void telemetryIsRedactedBeforeStorageAndEveryReadIsLogged(){
  UUID s=service("clinical-api","CRITICAL",List.of());
  Map<String,Object> attrs=new HashMap<>();attrs.put("patientName","Jane Example");attrs.put("status",500);attrs.put("contact","jane@example.org");
  ok(obs.ingest(ops,k(),new EventBatch(List.of(new EventIn("corr-0001-abcd","0123456789abcdef","a1b2c3d4","clinical-api","ERROR","request.failed","failed for jane@example.org id 9876543210",attrs,clock.instant())))));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_reliability.telemetry_events WHERE message ILIKE '%@%' OR attributes::text ILIKE '%@%' OR attributes::text ILIKE '%Jane%' OR message LIKE '%9876543210%'"));
  assertTrue(count("SELECT redactions FROM medicuria_reliability.telemetry_events")>=4);
  Map<String,Object> res=obs.query(ops,"corr-0001-abcd",null,null,null,null,0,10);
  assertEquals(1L,((Number)res.get("total")).longValue());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.telemetry_access_log"));
  assertEquals("permission_denied",code(()->obs.query(verifier,null,null,null,null,null,0,10)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.telemetry_access_log"),"a denied read is not a read");
  List<EventIn> many=new ArrayList<>();for(int i=0;i<101;i++)many.add(new EventIn("corr-"+String.format("%08d",i),null,null,null,"INFO","tick.event","m",Map.of(),clock.instant()));
  assertEquals("invalid_batch",code(()->obs.ingest(ops,k(),new EventBatch(many))));
  assertEquals("invalid_event",code(()->obs.ingest(ops,k(),new EventBatch(List.of(new EventIn("x","","","","INFO","tick.event","m",Map.of(),clock.instant()))))));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_reliability.telemetry_events"));
  assertNotNull(s);
 }

 // ------------------------------------------------------------------ B03 incidents
 @Test void incidentLifecycleWithSlaEscalationAndIndependentVerification(){
  service("clinical-api","CRITICAL",List.of());
  Map<String,Object> i=body(ok(inc.declare(ops,k(),new Declare("Clinical API down","SEV1","clinical-api","Wards cannot open charts"))));
  clock.now=clock.now.plusSeconds(6*60);
  assertEquals(Boolean.TRUE,inc.get(ops,id(i)).get("ackOverdue"));
  Map<String,Object> a=body(ok(inc.acknowledge(ops,k(),id(i),new Ack(ver(i)))));
  assertEquals(Boolean.FALSE,a.get("ackOverdue"));assertEquals(ops.id().toString(),String.valueOf(a.get("ownerId")));
  Reply n=ok(inc.note(ops,k(),id(i),new Note("NOTE","Looked at jane@example.org logs")));
  assertFalse(String.valueOf(body(n).get("timeline")).contains("@"));
  Map<String,Object> e=body(ok(inc.escalate(ops,k(),id(i),new Escalate(ver(a),"No mitigation after 10 minutes"))));
  assertEquals(1,((Number)e.get("escalationLevel")).intValue());
  Map<String,Object> cur=inc.get(ops,id(i));
  Map<String,Object> m=body(ok(inc.status(ops,k(),id(i),new StatusChange(ver(cur),"MITIGATED","Failed over to standby"))));
  assertEquals("permission_denied",code(()->inc.resolve(ops,k(),id(i),new Resolve(ver(m),"smoke tests green"))));
  assertEquals("verifier_must_be_independent",code(()->inc.resolve(new Actor(ops.id(),cell,facility,Set.of(Perm.INCIDENT_VERIFY)),k(),id(i),new Resolve(ver(m),"smoke tests green"))));
  assertEquals("evidence_required",code(()->inc.resolve(verifier,k(),id(i),new Resolve(ver(m),"x"))));
  Map<String,Object> r=body(ok(inc.resolve(verifier,k(),id(i),new Resolve(ver(m),"smoke tests green on all wards"))));
  assertEquals("RESOLVED",r.get("status"));assertEquals(verifier.id().toString(),String.valueOf(r.get("verifiedBy")));
  assertEquals("invalid_transition",code(()->inc.note(ops,k(),id(i),new Note("NOTE","after the fact"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.incident_timeline SET text='x'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.incidents SET status='RESOLVED',verified_by=NULL WHERE number=1"));
 }

 // ------------------------------------------------------------------ B04/B05 backups
 BackupRequest backup(String kind,String snap,long ws,long we,String digest){
  Instant fin=clock.instant().minusSeconds(60);
  return new BackupRequest(kind,snap,"db/cell-1",fin.minusSeconds(600),fin,ws,we,List.of("objects/2026-11-07/manifest"),1_000_000L,digest,"kms-ref/cell-1",clock.instant().plusSeconds(86400L*30));
 }
 static final String DG="a".repeat(64);
 List<Check> checks(String integrityResult,String observed){
  List<Check> l=new ArrayList<>();
  for(String c:Domain.BACKUP_CHECKS)l.add(new Check(c,c.equals("INTEGRITY")?integrityResult:"PASS","ev-"+c,c.equals("INTEGRITY")?observed:null));
  return l;
 }
 UUID verifiedBackup(String kind,String snap,long ws,long we){
  Map<String,Object> b=body(ok(bk.record(ops,k(),backup(kind,snap,ws,we,DG))));
  ok(bk.verify(verifier,k(),id(b),new Verification(checks("PASS",DG))));
  return id(b);
 }
 @Test void aBackupIsNotVerifiedBecauseItWasCreated(){
  Map<String,Object> b=body(ok(bk.record(ops,k(),backup("FULL","snap-1",100,200,DG))));
  assertEquals("RECORDED",b.get("status"));
  assertEquals("verifier_must_be_independent",code(()->bk.verify(new Actor(ops.id(),cell,facility,Set.of(Perm.BACKUP_VERIFY)),k(),id(b),new Verification(checks("PASS",DG)))));
  assertEquals("invalid_verification",code(()->bk.verify(verifier,k(),id(b),new Verification(checks("PASS",DG).subList(0,4)))));
  assertEquals("RECORDED",bk.get(ops,id(b)).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.backups SET status='VERIFIED',verified_by=gen_random_uuid() WHERE id=?",id(b)));
  Map<String,Object> v=body(ok(bk.verify(verifier,k(),id(b),new Verification(checks("PASS",DG)))));
  assertEquals("VERIFIED",v.get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.backups SET digest=? WHERE id=?","b".repeat(64),id(b)));
  assertEquals("invalid_transition",code(()->bk.verify(verifier,k(),id(b),new Verification(checks("PASS",DG)))));
 }
 @Test void aCorruptBackupFailsIntegrityEvenIfTheClientSaysPass(){
  Map<String,Object> b=body(ok(bk.record(ops,k(),backup("FULL","snap-bad",100,200,DG))));
  Map<String,Object> v=body(ok(bk.verify(verifier,k(),id(b),new Verification(checks("PASS","c".repeat(64))))));      // recomputed digest differs: the claim of PASS is overruled
  assertEquals("VERIFICATION_FAILED",v.get("status"));
  assertEquals("FAIL",admin.queryForObject("SELECT result FROM medicuria_reliability.backup_verifications WHERE check_key='INTEGRITY'",String.class));
  Map<String,Object> b2=body(ok(bk.record(ops,k(),backup("FULL","snap-nodigest",100,200,DG))));
  assertEquals("VERIFICATION_FAILED",body(ok(bk.verify(verifier,k(),id(b2),new Verification(checks("PASS",null))))).get("status"));
  assertEquals("backup_not_verified",code(()->rec.plan(ops,k(),new Plan("DATABASE_FAILURE",true,id(b),250,null,clock.instant(),null))));
 }
 @Test void walContinuityOverVerifiedArchivesOnly(){
  UUID full=verifiedBackup("FULL","full-1",100,200);
  verifiedBackup("WAL_ARCHIVE","wal-1",200,300);verifiedBackup("WAL_ARCHIVE","wal-3",350,400);
  Map<String,Object> unverified=body(ok(bk.record(ops,k(),backup("WAL_ARCHIVE","wal-2",300,350,DG))));
  Map<String,Object> gap=bk.continuity(ops,full,380);
  assertEquals(Boolean.FALSE,gap.get("continuous"));assertEquals(300L,((Number)gap.get("gapStart")).longValue());assertEquals(350L,((Number)gap.get("gapEnd")).longValue());
  assertEquals(Boolean.TRUE,bk.continuity(ops,full,290).get("continuous"));
  ok(bk.verify(verifier,k(),id(unverified),new Verification(checks("PASS",DG))));
  assertEquals(Boolean.TRUE,bk.continuity(ops,full,380).get("continuous"),"filling the gap with a verified archive closes it");
  assertEquals("invalid_query",code(()->bk.continuity(ops,id(unverified),300)));
 }

 // ------------------------------------------------------------------ B06-B08 recovery
 UUID okBase(){verifiedBackup("WAL_ARCHIVE","wal-1",200,300);return verifiedBackup("FULL","full-1",100,200);}
 Plan plan(UUID base,boolean exercise){return new Plan("DATABASE_FAILURE",exercise,base,250,clock.instant().minusSeconds(3600),clock.instant().minusSeconds(1800),null);}
 StepRequest st(Map<String,Object> r,String step,String ev,Boolean eg,Boolean wr,Long lsn,Long obj,String audit,Long eff){return new StepRequest(ver(r),step,ev,eg,wr,lsn,obj,audit,eff,null);}
 Map<String,Object> step(Map<String,Object> r,StepRequest s){return body(ok(rec.step(ops,k(),id(r),s)));}
 Map<String,Object> toValidating(UUID base,boolean exercise){Plan p=plan(base,exercise);return toValidating(p,p.outageStartedAt().minusSeconds(900));}   // 15 min lost, although the target asked for 30
 Map<String,Object> toValidating(Plan plan,Instant lastRecovered){
  Map<String,Object> r=body(ok(rec.plan(ops,k(),plan)));
  r=body(ok(rec.authorize(authorizer,k(),id(r),new Authorize(ver(r)))));
  r=step(r,st(r,"FENCE","fence-1",true,true,null,null,null,null));
  r=step(r,new StepRequest(ver(r),"RESTORE_DB","restore-1",null,null,250L,null,null,null,lastRecovered));
  r=step(r,st(r,"RECONCILE_OBJECTS","objects-1",null,null,null,0L,null,null));
  r=step(r,st(r,"RECOVER_AUDIT",null,null,null,null,null,DG,null));
  r=step(r,st(r,"RECONCILE_EFFECTS","effects-1",null,null,null,null,null,0L));
  return step(r,st(r,"BEGIN_VALIDATION",null,null,null,null,null,null,null));
 }
 @Test void planningNeedsAVerifiedBaseAContinuousArchiveAndAReachableTarget(){
  UUID full=verifiedBackup("FULL","full-1",100,200);
  assertEquals("wal_gap",code(()->rec.plan(ops,k(),plan(full,true))));                             // no archive covers 250
  verifiedBackup("WAL_ARCHIVE","wal-1",200,300);
  assertEquals("target_out_of_range",code(()->rec.plan(ops,k(),new Plan("DATABASE_FAILURE",true,full,150,null,clock.instant().minusSeconds(60),null))));
  Map<String,Object> raw=body(ok(bk.record(ops,k(),backup("FULL","full-raw",100,200,DG))));
  assertEquals("backup_not_verified",code(()->rec.plan(ops,k(),plan(id(raw),true))));
  assertEquals("permission_denied",code(()->rec.plan(verifier,k(),plan(full,true))));
  assertEquals("invalid_recovery",code(()->rec.plan(ops,k(),new Plan("ALIEN_INVASION",true,full,250,null,clock.instant(),null))));
  assertEquals("PLANNED",body(ok(rec.plan(ops,k(),plan(full,true)))).get("state"));
  clock.now=clock.now.plus(Duration.ofDays(400));
  assertEquals("backup_not_verified",code(()->rec.plan(ops,k(),plan(full,true))),"an expired backup cannot seed a recovery");
 }
 @Test void everyRecoveryStepNeedsPositiveEvidenceAndNoStepCanBeSkipped(){
  UUID base=okBase();
  Map<String,Object> r=body(ok(rec.plan(ops,k(),plan(base,true))));
  Map<String,Object> p0=r;
  assertEquals("invalid_transition",code(()->rec.step(ops,k(),id(p0),st(p0,"FENCE","f",true,true,null,null,null,null))));                  // not authorized yet
  assertEquals("approver_must_be_independent",code(()->rec.authorize(new Actor(ops.id(),cell,facility,Set.of(Perm.RECOVERY_AUTHORIZE)),k(),id(p0),new Authorize(ver(p0)))));
  r=body(ok(rec.authorize(authorizer,k(),id(r),new Authorize(ver(r)))));
  Map<String,Object> a=r;
  assertEquals("fencing_not_confirmed",code(()->rec.step(ops,k(),id(a),st(a,"FENCE","f",true,null,null,null,null,null))));
  assertEquals("fencing_not_confirmed",code(()->rec.step(ops,k(),id(a),st(a,"FENCE","f",false,true,null,null,null,null))));
  assertEquals("evidence_required",code(()->rec.step(ops,k(),id(a),st(a,"FENCE","",true,true,null,null,null,null))));
  assertEquals("invalid_transition",code(()->rec.step(ops,k(),id(a),st(a,"RESTORE_DB","r",null,null,250L,null,null,null))));              // cannot restore before fencing
  r=step(r,st(r,"FENCE","fence-1",true,true,null,null,null,null));
  Map<String,Object> f=r;
  assertEquals("restore_target_mismatch",code(()->rec.step(ops,k(),id(f),st(f,"RESTORE_DB","r",null,null,249L,null,null,null))));
  r=step(r,st(r,"RESTORE_DB","restore-1",null,null,250L,null,null,null));
  Map<String,Object> d=r;
  assertEquals("objects_unreconciled",code(()->rec.step(ops,k(),id(d),st(d,"RECONCILE_OBJECTS","o",null,null,null,3L,null,null))));
  r=step(r,st(r,"RECONCILE_OBJECTS","objects-1",null,null,null,0L,null,null));
  Map<String,Object> o=r;
  assertEquals("evidence_required",code(()->rec.step(ops,k(),id(o),st(o,"RECOVER_AUDIT",null,null,null,null,null,"short",null))));
  r=step(r,st(r,"RECOVER_AUDIT",null,null,null,null,null,DG,null));
  Map<String,Object> au=r;
  assertEquals("effects_unreconciled",code(()->rec.step(ops,k(),id(au),st(au,"RECONCILE_EFFECTS","e",null,null,null,null,null,2L))));
  assertEquals(4L,count("SELECT count(*) FROM medicuria_reliability.recovery_steps"));
  assertEquals("stale_version",code(()->rec.step(ops,k(),id(au),new StepRequest(1,"RECONCILE_EFFECTS","e",null,null,null,null,null,0L,null))));
 }
 @Test void reopeningNeedsAllSixValidationsAnIndependentApproverAndMeasuresRtoRpo(){
  UUID base=okBase();
  Map<String,Object> v=toValidating(base,true);
  assertEquals("VALIDATING",v.get("state"));
  for(String item:Domain.VALIDATION_ITEMS.subList(0,5))ok(rec.validate(verifier,k(),id(v),new ValidationItem(item,"PASS","ev-"+item,null)));
  Map<String,Object> cur=rec.get(ops,id(v));
  assertEquals("validation_incomplete",code(()->rec.reopen(approver,k(),id(v),new Reopen(ver(cur),List.of("clinical-api")))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.recoveries SET state='REOPENED',reopen_approved_by=gen_random_uuid(),reopened_at=now(),reopen_scope='{x}' WHERE id=?",id(v)));
  ok(rec.validate(verifier,k(),id(v),new ValidationItem("EGRESS_STATE","PASS","ev-egress","egress stays disabled for payments until finance signs off")));
  assertThrows(DataAccessException.class,()->rec.validate(verifier,k(),id(v),new ValidationItem("EGRESS_STATE","PASS","again",null)));
  Map<String,Object> ready=rec.get(ops,id(v));
  service("clinical-api","CRITICAL",List.of());
  assertEquals("permission_denied",code(()->rec.reopen(ops,k(),id(v),new Reopen(ver(ready),List.of("clinical-api")))));
  assertEquals("reopener_must_be_independent",code(()->rec.reopen(new Actor(ops.id(),cell,facility,Set.of(Perm.REOPEN_APPROVE)),k(),id(v),new Reopen(ver(ready),List.of("clinical-api")))));
  assertEquals("reopener_must_be_independent",code(()->rec.reopen(new Actor(authorizer.id(),cell,facility,Set.of(Perm.REOPEN_APPROVE)),k(),id(v),new Reopen(ver(ready),List.of("clinical-api")))));
  assertEquals("not_found",code(()->rec.reopen(approver,k(),id(v),new Reopen(ver(ready),List.of("ghost-service")))));
  assertEquals("invalid_recovery",code(()->rec.reopen(approver,k(),id(v),new Reopen(ver(ready),List.of()))));
  clock.now=clock.now.plusSeconds(600);
  Map<String,Object> done=body(ok(rec.reopen(approver,k(),id(v),new Reopen(ver(ready),List.of("clinical-api")))));
  assertEquals("REOPENED",done.get("state"));
  @SuppressWarnings("unchecked") Map<String,Object> m=(Map<String,Object>)done.get("measurement");
  assertEquals("EXERCISE",m.get("source"));
  assertEquals(1800L+600L,((Number)m.get("rtoSeconds")).longValue());                     // outage 30 min before planning + 10 min until reopening
  assertEquals(900L,((Number)m.get("rpoSeconds")).longValue());                          // last recovered transaction 45 min ago, outage 30 min ago
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.rpo_rto_measurements"));
  assertEquals("invalid_transition",code(()->rec.abort(ops,k(),id(v),new Abort(ver(done),"too late to abort now"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.rpo_rto_measurements SET rto_seconds=1"));
 }
 @Test void aRequestedTargetTimeIsNeverReportedAsTheAchievedRecoveryPoint(){
  UUID base=okBase();
  PolicyService pol=new PolicyService(db);
  Actor pm=actor(cell,facility,Perm.POLICY_MANAGE,Perm.BACKUP_READ),pa=actor(cell,facility,Perm.POLICY_APPROVE);
  Map<String,Object> p=body(ok(pol.create(pm,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-1",3600,7200,86400,604800))));
  ok(pol.approve(pa,k(),id(p),new PolicyService.Transition(1)));
  service("clinical-api","CRITICAL",List.of());
  Instant outage=clock.instant().minusSeconds(1800);
  Map<String,Object> v=toValidating(new Plan("DATABASE_FAILURE",true,base,250,outage,outage,null),null);    // the planner asks for the moment of the outage
  Map<String,Object> done=reopen(v);
  Map<?,?> m=(Map<?,?>)done.get("measurement");
  assertNull(m.get("rpoSeconds"),"no recovered transaction was evidenced, so the achieved recovery point is unknown");
  assertEquals("ATTENTION",pol.posture(pm).get("overall"),"an unknown recovery point is never a pass");
  assertNull(((Map<?,?>)pol.posture(pm).get("latestMeasurement")).get("rpoBreached"));
  // the evaluator raises it as its own condition
  Map<String,Object> ev=body(ok(new PostureService(db,pol,inc).evaluate(actor(cell,facility,Perm.POSTURE_EVALUATE),k(),new PostureService.EvaluationRequest("SEV3",3600))));
  assertEquals(List.of("RPO_UNKNOWN"),((List<?>)ev.get("conditions")).stream().map(c->((Map<?,?>)c).get("condition")).toList());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.posture_alarms WHERE condition='RPO_UNKNOWN'"));
  // evidence dated after the disruption is inconsistent: unknown, never clamped to zero
  Map<String,Object> late=reopen(toValidating(new Plan("DATABASE_FAILURE",true,base,250,outage,outage,null),outage.plusSeconds(60)));
  assertNull(((Map<?,?>)late.get("measurement")).get("rpoSeconds"));
  assertEquals(outage.plusSeconds(60).toString(),late.get("lastRecoveredTransactionAt"));
  // a drill that really lost two hours breaches the one-hour objective although the target asked for no loss
  Map<String,Object> bad=reopen(toValidating(new Plan("DATABASE_FAILURE",true,base,250,outage,outage,null),outage.minusSeconds(7200)));
  assertEquals(7200L,((Number)((Map<?,?>)bad.get("measurement")).get("rpoSeconds")).longValue());
  assertEquals(true,((Map<?,?>)pol.posture(pm).get("latestMeasurement")).get("rpoBreached"));
  List<?> all=(List<?>)rec.measurements(ops,0,10).get("items");
  assertEquals(3,all.size());assertEquals(2L,all.stream().filter(x->((Map<?,?>)x).get("rpoSeconds")==null).count());
 }
 @Test void theDatabaseRefusesAnUnevidencedOrRewrittenRecoveryPoint(){
  UUID base=okBase();
  UUID rid=id(toValidating(base,true));
  String insert="INSERT INTO medicuria_reliability.rpo_rto_measurements(id,cell_id,facility_id,recovery_id,source,rto_seconds,rpo_seconds) VALUES (gen_random_uuid(),?,?,?,'EXERCISE',1,?)";
  for(Long lie:Arrays.asList(0L,899L,null))assertTrue(assertThrows(DataAccessException.class,()->asRuntime(insert,cell,facility,rid,lie)).getMessage().contains("m40_rpo_not_evidenced"),"rpo "+lie);
  for(String set:List.of("last_recovered_transaction_at=outage_started_at","last_recovered_transaction_at=NULL","restore_evidence='rewritten'","restored_lsn=251"))
   assertTrue(assertThrows(DataAccessException.class,()->asRuntime("UPDATE medicuria_reliability.recoveries SET "+set+" WHERE id=?",rid)).getMessage().contains("m40_immutable_record"),set);
  // a row stored before V004 (value taken from the target time, nothing evidenced) is kept but reported as unknown
  UUID old=id(toValidating(plan(base,true),null));
  admin.execute("ALTER TABLE medicuria_reliability.rpo_rto_measurements DISABLE TRIGGER rpo_rto_measurements_evidenced");
  admin.update(insert,cell,facility,old,0L);
  admin.execute("ALTER TABLE medicuria_reliability.rpo_rto_measurements ENABLE TRIGGER rpo_rto_measurements_evidenced");
  assertNull(((Map<?,?>)rec.get(ops,old).get("measurement")).get("rpoSeconds"));
  assertEquals(0L,count("SELECT rpo_seconds FROM medicuria_reliability.rpo_rto_measurements"));
 }
 /** Raw statement as the restricted runtime role inside this cell's scope. */
 void asRuntime(String sql,Object...args){db.scoped(ops,()->db.jdbc.update(sql,args));}
 Map<String,Object> reopen(Map<String,Object> v){
  for(String item:Domain.VALIDATION_ITEMS)ok(rec.validate(verifier,k(),id(v),new ValidationItem(item,"PASS","ev-"+item,null)));
  return body(ok(rec.reopen(approver,k(),id(v),new Reopen(ver(rec.get(ops,id(v))),List.of("clinical-api")))));
 }
 @Test void aFailedValidationBlocksReopeningAndNothingIsMeasuredForAbortedRecoveries(){
  UUID base=okBase();
  Map<String,Object> v=toValidating(base,false);
  for(String item:Domain.VALIDATION_ITEMS)ok(rec.validate(verifier,k(),id(v),new ValidationItem(item,item.equals("CLINICAL_RECONCILIATION")?"FAIL":"PASS","ev",item.equals("CLINICAL_RECONCILIATION")?"3 orders unreconciled":null)));
  Map<String,Object> cur=rec.get(ops,id(v));
  Violation x=assertThrows(Violation.class,()->rec.reopen(approver,k(),id(v),new Reopen(ver(cur),List.of("clinical-api"))));
  assertEquals("validation_incomplete",x.code());assertEquals(List.of("CLINICAL_RECONCILIATION"),x.details());
  Map<String,Object> ab=body(ok(rec.abort(ops,k(),id(v),new Abort(ver(cur),"Clinical reconciliation failed; re-plan"))));
  assertEquals("ABORTED",ab.get("state"));assertEquals(0L,count("SELECT count(*) FROM medicuria_reliability.rpo_rto_measurements"));
  assertEquals("PLANNED",body(ok(rec.plan(ops,k(),plan(base,false)))).get("state"),"after an abort a new real recovery may be planned");
 }
 /** The person who authorizes may also say no: to a planned recovery only, with a reason, and never to their own plan. */
 @Test void theAuthorizerRefusesAPlannedRecoveryButStopsNothingThatIsAuthorized(){
  UUID base=okBase();
  Map<String,Object> planned=body(ok(rec.plan(ops,k(),plan(base,true))));
  assertEquals("reason_required",code(()->rec.abort(authorizer,k(),id(planned),new Abort(ver(planned)," "))));
  assertEquals("permission_denied",code(()->rec.abort(verifier,k(),id(planned),new Abort(ver(planned),"Not this week"))));
  UUID command=k();Abort no=new Abort(ver(planned),"Not this week, the ward is full");
  assertEquals("ABORTED",body(ok(rec.abort(authorizer,command,id(planned),no))).get("state"));
  assertEquals("ABORTED",body(ok(rec.abort(authorizer,command,id(planned),no))).get("state"),"a repeated request refuses it once");
  Map<String,Object> second=body(ok(rec.plan(ops,k(),plan(base,true))));
  Map<String,Object> authorized=body(ok(rec.authorize(authorizer,k(),id(second),new Authorize(ver(second)))));
  assertEquals("permission_denied",code(()->rec.abort(authorizer,k(),id(authorized),new Abort(ver(authorized),"Changed my mind"))));
  Actor both=actor(cell,facility,Perm.RECOVERY_PLAN,Perm.RECOVERY_AUTHORIZE,Perm.RECOVERY_READ);
  Map<String,Object> own=body(ok(rec.plan(both,k(),plan(base,true))));
  assertEquals("approver_must_be_independent",code(()->rec.abort(both,k(),id(own),new Abort(ver(own),"My own plan"))));
 }
 @Test void onlyOneOpenRealRecoveryPerCellButExercisesAreIndependent(){
  UUID base=okBase();
  ok(rec.plan(ops,k(),plan(base,false)));
  assertThrows(DataAccessException.class,()->rec.plan(ops,k(),plan(base,false)));
  assertEquals("PLANNED",body(ok(rec.plan(ops,k(),plan(base,true)))).get("state"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_reliability.recovery_steps"));
 }

 // ------------------------------------------------------------------ B10 concurrency, idempotency, isolation
 @Test void concurrentAuthorizationsAndAcknowledgementsHaveOneWinner() throws Exception{
  UUID base=okBase();
  Map<String,Object> r=body(ok(rec.plan(ops,k(),plan(base,true))));
  service("clinical-api","CRITICAL",List.of());
  Map<String,Object> i=body(ok(inc.declare(ops,k(),new Declare("Slow","SEV3","clinical-api","Slow charts"))));
  Actor auth2=actor(cell,facility,Perm.RECOVERY_AUTHORIZE),ops2=actor(cell,facility,Perm.INCIDENT_MANAGE);
  ExecutorService ex=Executors.newFixedThreadPool(4);CyclicBarrier barrier=new CyclicBarrier(4);List<Future<String>> fs=new ArrayList<>();
  for(Actor who:List.of(authorizer,auth2))fs.add(ex.submit(()->{barrier.await();try{rec.authorize(who,k(),id(r),new Authorize(ver(r)));return "OK";}catch(Violation e){return e.code();}}));
  for(Actor who:List.of(ops,ops2))fs.add(ex.submit(()->{barrier.await();try{inc.acknowledge(who,k(),id(i),new Ack(ver(i)));return "OK";}catch(Violation e){return e.code();}}));
  List<String> res=new ArrayList<>();for(Future<String> f:fs)res.add(f.get());
  ex.shutdown();
  assertEquals(2,res.stream().filter("OK"::equals).count(),res.toString());          // one authorization and one acknowledgement
  assertEquals(2,res.stream().filter("stale_version"::equals).count(),res.toString());
 }
 @Test void replayedStepsAreIdempotent(){
  UUID base=okBase();
  Map<String,Object> r=body(ok(rec.plan(ops,k(),plan(base,true))));
  r=body(ok(rec.authorize(authorizer,k(),id(r),new Authorize(ver(r)))));
  UUID key=k();StepRequest s=st(r,"FENCE","fence-1",true,true,null,null,null,null);
  Reply a=rec.step(ops,key,id(r),s),b=rec.step(ops,key,id(r),s);
  assertEquals(a.status(),b.status());assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.recovery_steps"));
  assertEquals("idempotency_collision",code(()->rec.step(ops,key,id(body(a)),new StepRequest(s.expectedVersion(),"FENCE","other",true,true,null,null,null,null,null))));
 }
 /** V611: one person does both steps only while the hospital switched the rule off; the row and the audit record say so. */
 @Test void onePersonConfirmsAnIncidentAndApprovesObjectivesOnlyWhenTheHospitalAllowsIt(){
  FacilitySettings fs=new FacilitySettings(db);PolicyService pol=new PolicyService(db);service("alone-api","CRITICAL",List.of());
  Actor all=actor(cell,facility,ALL_ALONE);
  Map<String,Object> i=body(ok(inc.declare(all,k(),new Declare("Slow","SEV2","alone-api","Wards wait"))));
  Map<String,Object> a=body(ok(inc.acknowledge(all,k(),id(i),new Ack(ver(i)))));
  Map<String,Object> m=body(ok(inc.status(all,k(),id(i),new StatusChange(ver(a),"MITIGATED","Restarted the service"))));
  Map<String,Object> p=body(ok(pol.create(all,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-9",3600,7200,86400,604800))));
  assertEquals("verifier_must_be_independent",code(()->inc.resolve(all,k(),id(i),new Resolve(ver(m),"smoke tests green"))));
  assertEquals("approver_must_be_independent",code(()->pol.approve(all,k(),id(p),new PolicyService.Transition(1))));
  // The database refuses too, whatever stamp the writer sends.
  assertEquals(4L,count("SELECT count(*) FROM information_schema.columns WHERE table_schema='medicuria_reliability' AND column_name='single_person_allowed'"),"V611 and V612 are applied");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.backup_policies SET status='ACTIVE',approved_by=created_by,single_person_allowed=true,version=version+1 WHERE id=?",id(p)));
  for(String key:List.of("incident_check_needs_second_person","backup_policy_needs_second_person"))
   switchOff(fs,all,key);
  assertEquals("RESOLVED",body(ok(inc.resolve(all,k(),id(i),new Resolve(ver(m),"smoke tests green")))).get("status"));
  assertEquals("ACTIVE",body(ok(pol.approve(all,k(),id(p),new PolicyService.Transition(1)))).get("status"));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_reliability.audit_events WHERE action LIKE '%\\_WITHOUT\\_SECOND\\_PERSON'"));
 }
 /** Switching a second person off: the first person only asks, and asking twice changes nothing; another person sends the same change. */
 private void switchOff(FacilitySettings fs,Actor first,String key){
  var off=new FacilitySettings.Change(0,0L,"One person on duty at night");
  assertEquals(202,fs.change(first,k(),key,off).status());
  assertEquals("second_person_required",code(()->fs.change(first,k(),key,off)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_reliability.facility_settings WHERE setting_key=?",key));
  assertEquals(200,fs.change(actor(cell,facility,Perm.POLICY_MANAGE,Perm.HEALTH_READ),k(),key,off).status());
 }
 /** V612: checking a backup, authorising a recovery: one person only after two people switched the rule off; the stamp never comes from the writer. */
 @Test void onePersonChecksABackupAndStartsARecoveryOnlyWhenTheHospitalAllowsIt(){
  FacilitySettings fs=new FacilitySettings(db);
  Actor all=new Actor(ops.id(),cell,facility,Set.of(Perm.POLICY_MANAGE,Perm.HEALTH_READ,Perm.BACKUP_RECORD,Perm.BACKUP_VERIFY,Perm.BACKUP_READ,Perm.RECOVERY_PLAN,Perm.RECOVERY_AUTHORIZE,Perm.RECOVERY_READ));
  UUID base=okBase();
  Map<String,Object> b=body(ok(bk.record(all,k(),backup("FULL","alone-1",400,500,DG))));
  Map<String,Object> r=body(ok(rec.plan(all,k(),plan(base,true))));
  assertEquals("verifier_must_be_independent",code(()->bk.verify(all,k(),id(b),new Verification(checks("PASS",DG)))));
  assertEquals("approver_must_be_independent",code(()->rec.authorize(all,k(),id(r),new Authorize(ver(r)))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.recoveries SET state='AUTHORIZED',authorized_by=planned_by,authorized_alone_allowed=true,version=version+1 WHERE id=?",id(r)));
  switchOff(fs,all,"backup_check_needs_second_person");switchOff(fs,all,"recovery_start_needs_second_person");
  assertEquals("VERIFIED",body(ok(bk.verify(all,k(),id(b),new Verification(checks("PASS",DG))))).get("status"));
  ok(rec.authorize(all,k(),id(r),new Authorize(ver(r))));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.recoveries WHERE id=? AND authorized_alone_allowed",id(r)));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_reliability.audit_events WHERE action LIKE '%\\_WITHOUT\\_SECOND\\_PERSON'"));
 }
 private static final String[] ALL_ALONE={Perm.POLICY_MANAGE,Perm.POLICY_APPROVE,Perm.INCIDENT_VERIFY,Perm.INCIDENT_MANAGE,Perm.HEALTH_READ,Perm.BACKUP_READ};
 @Test void backupPolicyIsMakerCheckerAndPostureFailsClosedUntilEvidenceExists(){
  PolicyService pol=new PolicyService(db);
  Actor pm=actor(cell,facility,Perm.POLICY_MANAGE,Perm.BACKUP_READ),pa=actor(cell,facility,Perm.POLICY_APPROVE,Perm.BACKUP_READ);
  assertEquals("UNKNOWN",pol.posture(pm).get("overall"));                                  // no active policy: never "healthy"
  assertEquals("permission_denied",code(()->pol.create(ops,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-1",3600,7200,86400,604800))));
  assertEquals("invalid_policy",code(()->pol.create(pm,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-1",0,7200,86400,604800))));
  Map<String,Object> p=body(ok(pol.create(pm,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-1",3600,7200,86400,604800))));
  assertEquals("DRAFT",p.get("status"));
  assertEquals("UNKNOWN",pol.posture(pm).get("overall"));                                  // a draft is not a policy
  assertEquals("approver_must_be_independent",code(()->pol.approve(new Actor(pm.id(),cell,facility,Set.of(Perm.POLICY_APPROVE)),k(),id(p),new PolicyService.Transition(1))));
  assertEquals("ACTIVE",body(ok(pol.approve(pa,k(),id(p),new PolicyService.Transition(1)))).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.backup_policies SET rto_objective_seconds=1 WHERE id=?",id(p)));
  Map<String,Object> second=body(ok(pol.create(pm,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-2",1800,3600,43200,259200))));
  assertThrows(DataAccessException.class,()->pol.approve(pa,k(),id(second),new PolicyService.Transition(1)));   // one ACTIVE policy per cell
  @SuppressWarnings("unchecked") Map<String,Object> none=pol.posture(pm);
  assertEquals("ATTENTION",none.get("overall"));
  assertEquals("NONE",((Map<?,?>)none.get("backup")).get("state"));
  assertEquals("NONE",((Map<?,?>)none.get("restoreDrill")).get("state"));
  // fresh verified backup and a reopened drill within limits
  UUID base=okBase();
  service("clinical-api","CRITICAL",List.of());
  Map<String,Object> v=toValidating(base,true);
  for(String item:Domain.VALIDATION_ITEMS)ok(rec.validate(verifier,k(),id(v),new ValidationItem(item,"PASS","ev-"+item,null)));
  clock.now=clock.now.plusSeconds(600);
  ok(rec.reopen(approver,k(),id(v),new Reopen(ver(rec.get(ops,id(v))),List.of("clinical-api"))));
  Map<String,Object> post=pol.posture(pm);
  assertEquals("FRESH",((Map<?,?>)post.get("backup")).get("state"));
  assertEquals("FRESH",((Map<?,?>)post.get("restoreDrill")).get("state"));
  assertEquals(false,((Map<?,?>)post.get("latestMeasurement")).get("rtoBreached"));      // measured RTO 2400s <= 7200s objective
  assertEquals(false,((Map<?,?>)post.get("latestMeasurement")).get("rpoBreached"));      // measured RPO 900s <= 3600s objective
  assertEquals("OK",post.get("overall"));
  clock.now=clock.now.plusSeconds(86400+10);                                               // backup now older than the 24h limit
  Map<String,Object> stale=pol.posture(pm);
  assertEquals("STALE",((Map<?,?>)stale.get("backup")).get("state"));
  assertEquals("ATTENTION",stale.get("overall"));
  Map<String,Object> pp=pol.list(pm,0,10);
  assertEquals(2L,((Number)pp.get("total")).longValue());
  assertEquals("RETIRED",body(ok(pol.retire(pa,k(),id(p),new PolicyService.Transition(2)))).get("status"));
  assertEquals("UNKNOWN",pol.posture(pm).get("overall"));
 }
 @Test void postureEvaluatorRecordsIdempotentAlarmsIncidentsAuditAndOutbox(){
  PolicyService pol=new PolicyService(db);PostureService ps=new PostureService(db,pol,inc);
  Actor ev=actor(cell,facility,Perm.POSTURE_EVALUATE,Perm.BACKUP_READ,Perm.HEALTH_READ);
  Actor pm=actor(cell,facility,Perm.POLICY_MANAGE,Perm.BACKUP_READ),pa=actor(cell,facility,Perm.POLICY_APPROVE,Perm.BACKUP_READ);
  PostureService.EvaluationRequest req=new PostureService.EvaluationRequest("SEV2",3600);
  assertEquals("permission_denied",code(()->ps.evaluate(ops,k(),req)));
  assertEquals("invalid_evaluation",code(()->ps.evaluate(ev,k(),new PostureService.EvaluationRequest("SEV9",3600))));
  assertEquals("invalid_evaluation",code(()->ps.evaluate(ev,k(),new PostureService.EvaluationRequest("SEV2",30))));
  assertEquals("idempotency_key_required",code(()->ps.evaluate(ev,null,req)));
  // no active policy: one NO_ACTIVE_POLICY alarm and one incident
  Map<String,Object> r1=body(ok(ps.evaluate(ev,k(),req)));
  assertEquals("UNKNOWN",r1.get("overall"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.posture_alarms"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.incidents WHERE title='Backup posture: NO_ACTIVE_POLICY' AND status='OPEN' AND severity='SEV2'"));
  // replay with the same key is the stored reply; a new key in the same window records nothing new
  UUID key=k();Reply a=ps.evaluate(ev,key,req),b=ps.evaluate(ev,key,req);assertEquals(db.decode(db.encode(a.body())),b.body());
  Map<String,Object> r2=body(ok(ps.evaluate(ev,k(),req)));
  assertEquals("ALREADY_RECORDED",((Map<?,?>)((List<?>)r2.get("conditions")).get(0)).get("outcome"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.posture_alarms"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.incidents"));
  // next window while the incident is unresolved: a new alarm row LINKED to the existing incident
  clock.now=clock.now.plusSeconds(3600);
  Map<String,Object> r3=body(ok(ps.evaluate(ev,k(),req)));
  assertEquals("LINKED",((Map<?,?>)((List<?>)r3.get("conditions")).get(0)).get("outcome"));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_reliability.posture_alarms"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.incidents"));
  // concurrent evaluations in one window: exactly one alarm row survives per condition
  clock.now=clock.now.plusSeconds(7200);
  ExecutorService ex=Executors.newFixedThreadPool(4);
  List<Future<Integer>> fs=new ArrayList<>();
  for(int i=0;i<4;i++)fs.add(ex.submit(()->{try{return ps.evaluate(ev,k(),req).status();}catch(RuntimeException e){return -1;}}));
  for(Future<Integer> f:fs){try{f.get();}catch(Exception e){fail(e);}}
  ex.shutdown();
  assertEquals(1L,count("SELECT count(*) FROM medicuria_reliability.posture_alarms WHERE window_key='"+PostureService.windowKey(clock.now,3600)+"'"));
  // with an active policy but no evidence: BACKUP_NONE and DRILL_NONE
  Map<String,Object> p=body(ok(pol.create(pm,k(),new PolicyService.PolicyRequest("FACILITY-POLICY-1",3600,7200,86400,604800))));
  ok(pol.approve(pa,k(),id(p),new PolicyService.Transition(1)));
  Map<String,Object> r4=body(ok(ps.evaluate(ev,k(),req)));
  List<String> got=new ArrayList<>();for(Object o:(List<?>)r4.get("conditions"))got.add((String)((Map<?,?>)o).get("condition"));
  assertEquals(List.of("BACKUP_NONE","DRILL_NONE"),got);
  // audit and outbox stay 1:1, including the alarm events M37 consumes
  assertTrue(count("SELECT count(*) FROM medicuria_reliability.outbox WHERE event_type LIKE 'm40.posture_alarm.%'")>=4);
  assertEquals(count("SELECT count(*) FROM medicuria_reliability.audit_events"),count("SELECT count(*) FROM medicuria_reliability.outbox"));
  // alarms are append-only and cell scoped
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.posture_alarms SET outcome='RAISED'"));
  assertThrows(DataAccessException.class,()->new JdbcTemplate(runtimeDs).update("DELETE FROM medicuria_reliability.posture_alarms"));
  Actor other=actor(UUID.randomUUID(),UUID.randomUUID(),Perm.BACKUP_READ,Perm.POSTURE_EVALUATE);
  assertEquals(0L,((Number)ps.alarms(other,0,10).get("total")).longValue());
  assertTrue(((Number)ps.alarms(ev,0,50).get("total")).longValue()>=5);
 }
 @Test void aRestoreCannotUseAnotherCellsBackupOrTouchItsRecoveries(){
  UUID base=okBase();Map<String,Object> r=body(ok(rec.plan(ops,k(),plan(base,false))));
  Actor otherOps=actor(UUID.randomUUID(),UUID.randomUUID(),Perm.RECOVERY_PLAN,Perm.RECOVERY_OPERATE,Perm.RECOVERY_READ);
  Actor otherAuth=actor(otherOps.cell(),otherOps.facility(),Perm.RECOVERY_AUTHORIZE);
  assertEquals("not_found",code(()->rec.plan(otherOps,k(),plan(base,false))));                       // base backup of another cell is invisible
  assertEquals("not_found",code(()->rec.authorize(otherAuth,k(),id(r),new Authorize(1))));
  assertEquals("not_found",code(()->rec.step(otherOps,k(),id(r),st(r,"FENCE","fence-x",true,true,null,null,null,null))));
  assertEquals("PLANNED",rec.get(ops,id(r)).get("state"));
  // the database also refuses a cross-cell base backup reference, independent of the service
  UUID foreign=UUID.randomUUID();
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_reliability.recoveries(id,cell_id,facility_id,scenario,exercise,base_backup_id,target_lsn,outage_started_at,state,planned_by,version) VALUES (?,?,?,'DATABASE_FAILURE',true,?,250,now(),'PLANNED',gen_random_uuid(),1)",
   foreign,UUID.randomUUID(),UUID.randomUUID(),base));
 }
 @Test void isolationLeastPrivilegeAndOutboxConsistency(){
  UUID base=okBase();Map<String,Object> r=body(ok(rec.plan(ops,k(),plan(base,true))));
  Actor other=actor(UUID.randomUUID(),UUID.randomUUID(),Perm.HEALTH_READ,Perm.BACKUP_READ,Perm.RECOVERY_READ,Perm.TELEMETRY_READ);
  assertEquals(0L,((Number)bk.list(other,null,null,0,10).get("total")).longValue());
  assertEquals(0L,((Number)rec.list(other,0,10).get("total")).longValue());
  assertEquals("not_found",code(()->rec.get(other,id(r))));
  assertTrue(((List<?>)obs.board(other).get("services")).isEmpty());
  // The same for another hospital of the same cell; the hospital itself sees its rows.
  Actor neighbour=actor(cell,UUID.randomUUID(),Perm.HEALTH_READ,Perm.BACKUP_READ,Perm.RECOVERY_READ);
  assertEquals(2L,((Number)bk.list(ops,null,null,0,10).get("total")).longValue());assertEquals(1L,((Number)rec.list(ops,0,10).get("total")).longValue());
  assertEquals(0L,((Number)bk.list(neighbour,null,null,0,10).get("total")).longValue());
  assertEquals(0L,((Number)rec.list(neighbour,0,10).get("total")).longValue());
  assertEquals("not_found",code(()->rec.get(neighbour,id(r))));
  JdbcTemplate rt=new JdbcTemplate(runtimeDs);
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_reliability.backups"));
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_reliability.audit_events SET action='X'"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_reliability.recovery_validations"));
  assertEquals(0L,rt.queryForObject("SELECT count(*) FROM medicuria_reliability.recoveries",Long.class),"forced RLS: no scope, no rows");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_reliability.backups SET size_bytes=1"));
  assertTrue(count("SELECT count(*) FROM medicuria_reliability.audit_events")>=5);
  assertEquals(count("SELECT count(*) FROM medicuria_reliability.audit_events"),count("SELECT count(*) FROM medicuria_reliability.outbox"));
 }
 // ------------------------------------------------------------------ facility settings (V005)
 @SuppressWarnings("unchecked") Map<String,Object> setting(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 @Test void facilitySettingsChangeHealthAndAcknowledgementLimitsForThisHospitalOnly(){
  FacilitySettings fs=new FacilitySettings(db);Actor manager=actor(cell,facility,Perm.POLICY_MANAGE,Perm.HEALTH_READ);
  assertEquals(300L,setting(fs.view(ops),"signal_freshness_seconds").get("value"));assertEquals(Boolean.FALSE,fs.view(ops).get("canEdit"));
  assertEquals("permission_denied",code(()->fs.change(ops,k(),"signal_freshness_seconds",new FacilitySettings.Change(600,0L,"Slow link to the site"))));
  assertEquals("invalid_setting_value",code(()->fs.change(manager,k(),"signal_freshness_seconds",new FacilitySettings.Change(29,0L,"Slow link to the site"))));
  assertEquals("setting_order_invalid",code(()->fs.change(manager,k(),"latency_warn_ms",new FacilitySettings.Change(2001,0L,"Slow link to the site"))));
  assertEquals("setting_order_invalid",code(()->fs.change(manager,k(),"memory_warn_pct",new FacilitySettings.Change(96,0L,"Slow link to the site"))));
  assertEquals("setting_order_invalid",code(()->fs.change(manager,k(),"processor_crit_pct",new FacilitySettings.Change(70,0L,"Slow link to the site"))));
  assertEquals(6L,setting(fs.view(ops),"backup_late_after_hours").get("value"));assertEquals(15L,setting(fs.view(ops),"backup_retry_minutes").get("value"));
  assertEquals("not_found",code(()->fs.change(manager,k(),"nothing",new FacilitySettings.Change(1,0L,"Slow link to the site"))));
  UUID s=service("set-api","CRITICAL",List.of());signal(s,"READINESS",1);clock.now=clock.now.plusSeconds(400);
  assertEquals("UNKNOWN",svc("set-api").get("health"));
  UUID cmd=k();var c=new FacilitySettings.Change(600,0L,"Slow link to the site");
  ok(fs.change(manager,cmd,"signal_freshness_seconds",c));ok(fs.change(manager,cmd,"signal_freshness_seconds",c));
  assertEquals("HEALTHY",svc("set-api").get("health"),"the next read uses the new value");
  assertEquals("stale_version",code(()->fs.change(manager,k(),"signal_freshness_seconds",c)));
  ok(fs.change(manager,k(),"latency_warn_ms",new FacilitySettings.Change(100,0L,"Local target")));
  clock.now=clock.now.plusSeconds(1);signal(s,"LATENCY_P95_MS",150);assertEquals("DEGRADED",svc("set-api").get("health"));
  Map<String,Object> i=body(ok(inc.declare(ops,k(),new Declare("Slow","SEV1","set-api","Wards wait"))));
  clock.now=clock.now.plusSeconds(600);assertEquals(Boolean.TRUE,inc.get(ops,id(i)).get("ackOverdue"));
  ok(fs.change(manager,k(),"ack_minutes_sev1",new FacilitySettings.Change(30,0L,"Night cover is on call")));
  assertEquals(Boolean.FALSE,inc.get(ops,id(i)).get("ackOverdue"));assertEquals(30L,((Number)inc.get(ops,id(i)).get("ackSlaMinutes")).longValue());
  assertEquals(300L,setting(fs.view(actor(cell,UUID.randomUUID(),Perm.HEALTH_READ)),"signal_freshness_seconds").get("value"));
  assertEquals(3L,count("SELECT count(*) FROM medicuria_reliability.facility_setting_history"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_reliability.facility_setting_history"));
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  SettingHistory history=new SettingHistory(db);
  Actor manager=actor(cell,facility,Perm.POLICY_MANAGE,Perm.HEALTH_READ),elsewhere=actor(cell,k(),Perm.HEALTH_READ);
  ok(new FacilitySettings(db).change(manager,k(),"signal_freshness_seconds",new FacilitySettings.Change(600L,0L,"First value of the test")));
  ok(new FacilitySettings(db).change(manager,k(),"signal_freshness_seconds",new FacilitySettings.Change(900L,1L,"Second value of the test")));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("signal_freshness_seconds",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(600L,((Number)last.get("previousValue")).longValue());assertEquals(900L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }
}
