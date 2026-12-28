package org.medicuria.analytics;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.sql.Connection;
import java.sql.Statement;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.support.BeanDefinitionBuilder;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.ReportService.OutputRequest;
import org.medicuria.analytics.StatReportService.*;
import org.medicuria.analytics.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The hospital statistician's report workflow on real PostgreSQL (restricted non-owner runtime role, forced RLS).
 * Opt-in: MEDICURIA_ANALYTICS_PG_TEST=1. Every figure, register and reference here is a SYNTHETIC fixture; none is a hospital statistic.
 */
class StatReportPgIntegrationTest {
 static final String RT="medicuria_analytics_runtime",RT_PW="m28-ci-only",S="medicuria_analytics.";
 static String url,adminUrl,adminUser,adminPassword;
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;StatReportService stats;ReportService reports;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID();
 static final LocalDate OCT1=LocalDate.parse("2026-10-01"),OCT31=LocalDate.parse("2026-10-31");
 /** One facility's people. Each holds one duty of the workflow and the right to read it, so a missing permission is always visible. */
 class People {
  final UUID cellId,facility;final Actor preparer,approver,submitter,reopener,reader,clerk,reviewer,corrector;
  People(UUID cellId,UUID facility){
   this.cellId=cellId;this.facility=facility;
   preparer=actor(Perm.STAT_PREPARE,Perm.STAT_READ);approver=actor(Perm.STAT_APPROVE,Perm.STAT_READ);submitter=actor(Perm.STAT_SUBMIT,Perm.STAT_READ);
   reopener=actor(Perm.STAT_REOPEN,Perm.STAT_READ);reader=actor(Perm.STAT_READ);clerk=actor(Perm.STAT_MANUAL_ENTRY,Perm.STAT_READ);
   reviewer=actor(Perm.STAT_MANUAL_REVIEW,Perm.STAT_READ);corrector=actor(Perm.STAT_CORRECTION,Perm.STAT_READ);
  }
  Actor actor(String... grants){return new Actor(UUID.randomUUID(),cellId,facility,Set.of(grants));}
  /** The same person holding other permissions. */
  Actor as(Actor who,String... grants){return new Actor(who.id(),cellId,facility,Set.of(grants));}
 }
 People p;

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_ANALYTICS_PG_TEST")),"set MEDICURIA_ANALYTICS_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_ANALYTICS_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_ANALYTICS_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+RT+"') THEN CREATE ROLE "+RT+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RT_PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_analytics CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var migrations=Files.list(Path.of("db","migration"))){
   for(Path migration:migrations.filter(path->path.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(migration));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RT,RT_PW);
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,RT,"UTC");
  stats=new StatReportService(db);reports=new ReportService(db);
  p=new People(cell,UUID.randomUUID());
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> list(Map<String,Object> m,String key){return (List<Map<String,Object>>)m.get(key);}

 /** A synthetic monthly snapshot in the shape of the statistics contract; only the discharge count varies. */
 static Map<String,Object> figures(String discharges){
  return Map.of("area","inpatient","rows",List.of(
   Map.of("indicator","inpatient.admissions","breakdown",Map.of(),"value","120"),
   Map.of("indicator","inpatient.discharges","breakdown",Map.of("ward","MED"),"value",discharges)));
 }
 static String canonical(String discharges){
  return "{\"area\":\"inpatient\",\"rows\":[{\"breakdown\":{},\"indicator\":\"inpatient.admissions\",\"value\":\"120\"},"+
   "{\"breakdown\":{\"ward\":\"MED\"},\"indicator\":\"inpatient.discharges\",\"value\":\""+discharges+"\"}]}";
 }
 static String discharges(Map<String,Object> report){
  return (String)list(report.get("content") instanceof Map<?,?> c?castMap(c):Map.of(),"rows").stream().filter(r->"inpatient.discharges".equals(r.get("indicator"))).findFirst().orElseThrow().get("value");
 }
 @SuppressWarnings("unchecked") static Map<String,Object> castMap(Map<?,?> m){return (Map<String,Object>)m;}
 Map<String,Object> draft(People who,String type,LocalDate start,LocalDate end,Map<String,Object> content){
  return body(ok(stats.create(who.preparer,k(),new CreateRequest(type,start,end,"minsante.rma",3,null,content))));
 }
 Map<String,Object> ready(People who,Map<String,Object> d){return body(ok(stats.ready(who.preparer,k(),id(d),new ReadyRequest(ver(d)))));}
 Map<String,Object> approved(People who,String type,LocalDate start,LocalDate end,Map<String,Object> content){
  Map<String,Object> r=ready(who,draft(who,type,start,end,content));
  return body(ok(stats.decide(who.approver,k(),id(r),new Decision(ver(r),true,null))));
 }

 @Test void aReportWithoutFiguresIsNotSentForApproval(){
  assertEquals("invalid_content",code(()->draft(p,"RMA_MONTHLY",OCT1,OCT31,Map.of())),"no content at all is not even saved");
  Map<String,Object> none=draft(p,"RMA_MONTHLY",OCT1,OCT31,Map.of("rows",List.of()));
  assertEquals("report_empty",code(()->stats.ready(p.preparer,k(),id(none),new ReadyRequest(ver(none)))));
  Map<String,Object> filled=body(ok(stats.replaceContent(p.preparer,k(),id(none),new ContentRequest(ver(none),null,figures("41")))));
  assertEquals("READY",ready(p,filled).get("status"));
 }
 @Test void aReportGoesFromDraftToAcknowledgedThroughFourDifferentDutiesAndEveryStepIsAuditedOnce(){
  assertEquals(9,stats.types(p.reader).size());
  assertEquals("MONTHLY",stats.types(p.reader).stream().filter(t->"RMA_MONTHLY".equals(t.get("key"))).findFirst().orElseThrow().get("frequency"));
  UUID key=k();CreateRequest request=new CreateRequest("RMA_MONTHLY",OCT1,OCT31,"minsante.rma","3","2026-11-01T08:00:00Z",figures("41"));
  Reply created=ok(stats.create(p.preparer,key,request));
  Map<String,Object> d=body(created);
  assertEquals(201,created.status());assertEquals("DRAFT",d.get("status"));assertEquals(1,((Number)d.get("revisionNo")).intValue());assertNull(d.get("supersedesId"));
  assertEquals(Db.sha(canonical("41")),d.get("contentSha256"),"the SHA-256 is taken over the canonical JSON, whatever order the keys arrived in");
  assertFalse(d.containsKey("content"),"a command reply carries no figures");
  assertEquals(id(d),id(body(stats.create(p.preparer,key,request))),"a retry with the same key creates nothing more");
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_reports"));
  assertEquals("report_exists",code(()->stats.create(p.preparer,k(),request)));
  assertEquals("idempotency_collision",code(()->stats.create(p.preparer,key,new CreateRequest("RMA_MONTHLY",OCT1,OCT31,"minsante.rma","3",null,figures("40")))));
  // what is refused before anything is stored
  assertEquals("invalid_period",code(()->stats.create(p.preparer,k(),new CreateRequest("RMA_MONTHLY",OCT1.plusDays(1),OCT31,"minsante.rma","3",null,figures("1")))));
  assertEquals("invalid_period",code(()->stats.create(p.preparer,k(),new CreateRequest("MAPE_WEEKLY",LocalDate.parse("2026-11-03"),LocalDate.parse("2026-11-09"),"mape","1",null,figures("1")))),"a week is Monday to Sunday");
  assertEquals("invalid_report_type",code(()->stats.create(p.preparer,k(),new CreateRequest("WHATEVER",OCT1,OCT31,"minsante.rma","3",null,figures("1")))));
  assertEquals("invalid_template",code(()->stats.create(p.preparer,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"x y","3",null,figures("1")))));
  assertEquals("invalid_content",code(()->stats.create(p.preparer,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"annual","1",null,List.of(1)))));
  assertEquals("content_too_large",code(()->stats.create(p.preparer,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"annual","1",null,Map.of("rows","x".repeat(2*1024*1024))))));
  assertEquals("invalid_cutoff",code(()->stats.create(p.preparer,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"annual","1","2027-01-01T00:00:00Z",figures("1")))));
  assertEquals("invalid_transition",code(()->stats.revise(p.reopener,k(),id(d),new RevisionRequest(1L,"Late discharge recorded after closing",null,null))),"only a signed report is revised");
  // the preparer corrects the draft, then hands it over
  Map<String,Object> edited=body(ok(stats.replaceContent(p.preparer,k(),id(d),new ContentRequest(1L,null,figures("42")))));
  assertEquals(Db.sha(canonical("42")),edited.get("contentSha256"));assertEquals(2L,ver(edited));
  assertEquals("stale_version",code(()->stats.ready(p.preparer,k(),id(d),new ReadyRequest(1L))));
  Map<String,Object> r=ready(p,edited);
  assertEquals("READY",r.get("status"));assertNotNull(r.get("readyAt"));
  assertEquals("invalid_transition",code(()->stats.ready(p.preparer,k(),id(d),new ReadyRequest(ver(r)))));
  assertEquals("invalid_transition",code(()->stats.replaceContent(p.preparer,k(),id(d),new ContentRequest(ver(r),null,figures("43")))),"figures waiting for a signature are not edited");
  assertEquals("invalid_transition",code(()->stats.submit(p.submitter,k(),id(d),new Submission(ver(r),"EMAIL","District health service",null))),"nothing unsigned is submitted");
  Map<String,Object> a=body(ok(stats.decide(p.approver,k(),id(d),new Decision(ver(r),true,"Checked against the ward registers"))));
  assertEquals("APPROVED",a.get("status"));assertEquals(p.approver.id(),a.get("approvedBy"));assertEquals(p.preparer.id(),a.get("preparedBy"));
  assertEquals("invalid_submission",code(()->stats.submit(p.submitter,k(),id(d),new Submission(ver(a),"FAX","District health service",null))));
  assertEquals("invalid_submission",code(()->stats.submit(p.submitter,k(),id(d),new Submission(ver(a),"EMAIL"," ",null))));
  Map<String,Object> s=body(ok(stats.submit(p.submitter,k(),id(d),new Submission(ver(a),"DISTRICT_HANDOVER","District health service","BORD-0042"))));
  assertEquals("SUBMITTED",s.get("status"));assertEquals("DISTRICT_HANDOVER",s.get("submissionRoute"));assertEquals(p.submitter.id(),s.get("submittedBy"));
  Map<String,Object> ack=body(ok(stats.acknowledge(p.submitter,k(),id(d),new Acknowledgement(ver(s),"ACK-2026-10-17"))));
  assertEquals("ACKNOWLEDGED",ack.get("status"));assertEquals("ACK-2026-10-17",ack.get("receiptRef"));assertNotNull(ack.get("acknowledgedAt"));
  assertEquals("invalid_transition",code(()->stats.acknowledge(p.submitter,k(),id(d),new Acknowledgement(ver(ack),null))));
  assertEquals(List.of("CREATE","CONTENT","READY","APPROVE","SUBMIT","ACKNOWLEDGE"),admin.queryForList("SELECT a.action FROM "+S+"audit_events a JOIN "+S+"outbox o USING(event_id) "+
   "WHERE a.aggregate_type='STAT_REPORT' AND a.aggregate_id=? ORDER BY a.aggregate_version",String.class,id(d)));
  // reads: the list never carries figures, the single report does
  Map<String,Object> page=stats.list(p.reader,"RMA_MONTHLY","ACKNOWLEDGED",OCT1,OCT31,0,10);
  assertEquals(1L,((Number)page.get("total")).longValue());assertFalse(list(page,"items").getFirst().containsKey("content"));
  assertEquals(0L,((Number)stats.list(p.reader,null,"DRAFT",null,null,0,10).get("total")).longValue());
  assertEquals("invalid_status",code(()->stats.list(p.reader,null,"DONE",null,null,0,10)));
  Map<String,Object> full=stats.get(p.reader,id(d));
  assertEquals(figures("42"),full.get("content"));assertEquals(Db.sha(canonical("42")),full.get("contentSha256"));assertEquals("3",full.get("templateVersion"));
  assertEquals(1,list(full,"revisions").size());assertNull(full.get("changes"));
 }

 @Test void theSignerIsNeverThePreparerAndEachDutyNeedsItsOwnPermission(){
  Map<String,Object> r=ready(p,draft(p,"RMA_MONTHLY",OCT1,OCT31,figures("41")));
  // a holder of stat_prepare alone cannot approve, submit or reopen
  assertEquals("permission_denied",code(()->stats.decide(p.preparer,k(),id(r),new Decision(ver(r),true,null))));
  assertEquals("permission_denied",code(()->stats.submit(p.preparer,k(),id(r),new Submission(ver(r),"EMAIL","District",null))));
  assertEquals("permission_denied",code(()->stats.acknowledge(p.preparer,k(),id(r),new Acknowledgement(ver(r),null))));
  assertEquals("permission_denied",code(()->stats.revise(p.preparer,k(),id(r),new RevisionRequest(ver(r),"Late discharge recorded after closing",null,null))));
  // and the other duties cannot prepare, nor each other's work
  for(Actor other:List.of(p.approver,p.submitter,p.reopener,p.reader,p.clerk,p.reviewer,p.corrector)){
   assertEquals("permission_denied",code(()->stats.create(other,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"annual","1",null,figures("1")))));
   assertEquals("permission_denied",code(()->stats.replaceContent(other,k(),id(r),new ContentRequest(ver(r),null,figures("1")))));
   assertEquals("permission_denied",code(()->stats.ready(other,k(),id(r),new ReadyRequest(ver(r)))));
  }
  assertEquals("permission_denied",code(()->stats.decide(p.submitter,k(),id(r),new Decision(ver(r),true,null))));
  assertEquals("permission_denied",code(()->stats.submit(p.approver,k(),id(r),new Submission(ver(r),"EMAIL","District",null))));
  assertEquals("permission_denied",code(()->stats.revise(p.approver,k(),id(r),new RevisionRequest(ver(r),"Late discharge recorded after closing",null,null))));
  Actor noRead=p.actor(Perm.STAT_PREPARE);
  assertEquals("permission_denied",code(()->stats.get(noRead,id(r))));assertEquals("permission_denied",code(()->stats.list(noRead,null,null,null,null,0,10)));
  assertEquals("permission_denied",code(()->stats.calendar(noRead,OCT1,OCT31)));assertEquals("permission_denied",code(()->stats.types(noRead)));
  // the same person with the approval permission still cannot sign figures they wrote
  assertEquals("approver_must_be_independent",code(()->stats.decide(p.as(p.preparer,Perm.STAT_APPROVE),k(),id(r),new Decision(ver(r),true,null))));
  assertEquals("READY",stats.get(p.reader,id(r)).get("status"));
  // a return needs a reason, and sends the report back for correction
  assertEquals("reason_required",code(()->stats.decide(p.approver,k(),id(r),new Decision(ver(r),false," "))));
  Map<String,Object> back=body(ok(stats.decide(p.approver,k(),id(r),new Decision(ver(r),false,"Maternity ward total missing"))));
  assertEquals("RETURNED",back.get("status"));assertNull(back.get("approvedBy"));assertEquals("Maternity ward total missing",back.get("approvalNote"));
  assertEquals("invalid_transition",code(()->stats.ready(p.preparer,k(),id(r),new ReadyRequest(ver(back)))));
  // a second preparer rewrites it: the first preparer is now independent of the figures, the second is not
  Actor second=p.actor(Perm.STAT_PREPARE,Perm.STAT_READ);
  Map<String,Object> redone=body(ok(stats.replaceContent(second,k(),id(r),new ContentRequest(ver(back),null,figures("44")))));
  assertEquals("DRAFT",redone.get("status"));assertEquals(second.id(),redone.get("preparedBy"));
  Map<String,Object> again=body(ok(stats.ready(p.preparer,k(),id(r),new ReadyRequest(ver(redone)))));
  assertEquals("approver_must_be_independent",code(()->stats.decide(p.as(second,Perm.STAT_APPROVE),k(),id(r),new Decision(ver(again),true,null))));
  assertEquals("APPROVED",body(ok(stats.decide(p.as(p.preparer,Perm.STAT_APPROVE),k(),id(r),new Decision(ver(again),true,null)))).get("status"));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"audit_events WHERE aggregate_type='STAT_REPORT' AND action='RETURN'"));
 }

 @Test void aSignedReportCannotBeChangedEvenByTheDatabaseOwner(){
  Map<String,Object> d=draft(p,"RMA_MONTHLY",OCT1,OCT31,figures("41"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET period_start=period_start-1,version=version+1 WHERE id=?",id(d)),"the period is fixed from the first draft");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET status='APPROVED',version=version+1 WHERE id=?",id(d)),"a draft is never signed directly");
  Map<String,Object> r=ready(p,d);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET status='APPROVED',approved_by=prepared_by,approved_at=now(),version=version+1 WHERE id=?",id(d)),"the preparer is never the signer");
  Map<String,Object> a=body(ok(stats.decide(p.approver,k(),id(d),new Decision(ver(r),true,null))));
  String sha=Db.sha(canonical("41"));
  for(String change:List.of("content='{\"rows\":[]}'::jsonb","content_sha256=repeat('0',64)","cutoff_at=now()","prepared_by=gen_random_uuid()","approved_by=gen_random_uuid()","approved_at=now()",
    "approval_note='changed'","period_end=period_end+1","template_key='other'","template_version='9'","report_type='ANNUAL'","revision_no=2","status='DRAFT'","status='READY'","created_by=gen_random_uuid()"))
   assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET "+change+",version=version+1 WHERE id=?",id(d)),change);
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_reports WHERE id=?",id(d)));
  assertThrows(DataAccessException.class,()->admin.execute("TRUNCATE "+S+"stat_reports CASCADE"));
  assertEquals("invalid_transition",code(()->stats.replaceContent(p.preparer,k(),id(d),new ContentRequest(ver(a),null,figures("99")))));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_reports WHERE id=? AND status='APPROVED' AND content_sha256=? AND version=? AND content->'rows'->1->>'value'='41'",id(d),sha,ver(a)));
  // a recorded submission is fixed as well
  Map<String,Object> s=body(ok(stats.submit(p.submitter,k(),id(d),new Submission(ver(a),"EMAIL","District health service",null))));
  for(String change:List.of("recipient='Someone else'","submission_route='PAPER'","submitted_at=now()","submitted_by=gen_random_uuid()","status='APPROVED'"))
   assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET "+change+",version=version+1 WHERE id=?",id(d)),change);
  assertEquals(ver(s),count("SELECT version FROM "+S+"stat_reports WHERE id=?",id(d)));
 }

 /** Acceptance: "a late discharge correction changes a signed monthly report". */
 @Test void aLateDischargeCorrectionLeavesTheSignedReportIntactAndProducesALinkedSignedRevision(){
  Map<String,Object> a=approved(p,"RMA_MONTHLY",OCT1,OCT31,figures("41"));
  UUID signed=id(a);String signedSha=Db.sha(canonical("41"));
  Map<String,Object> sent=body(ok(stats.submit(p.submitter,k(),signed,new Submission(ver(a),"DHIS2_ENTRY","District health service","DHIS2-2026-10"))));
  // a discharge of 31 October is recorded on 2 November: the statistician's lead opens a revision with the corrected figure
  String reason="Late discharge of 31 October recorded on 2 November";
  assertEquals("reason_required",code(()->stats.revise(p.reopener,k(),signed,new RevisionRequest(ver(sent),"too short",figures("42"),null))));
  Reply opened=ok(stats.revise(p.reopener,k(),signed,new RevisionRequest(ver(sent),reason,figures("42"),null)));
  Map<String,Object> rev=body(opened);UUID revision=id(rev);
  assertEquals(201,opened.status());assertEquals("DRAFT",rev.get("status"));assertEquals(2,((Number)rev.get("revisionNo")).intValue());assertEquals(signed,rev.get("supersedesId"));
  assertEquals(reason,rev.get("reopenReason"));assertEquals(1,((Number)rev.get("changesTotal")).intValue());
  assertEquals("revision_open",code(()->stats.revise(p.reopener,k(),signed,new RevisionRequest(ver(sent),reason,figures("43"),null))),"one open revision at a time");
  assertEquals("report_exists",code(()->stats.create(p.preparer,k(),new CreateRequest("RMA_MONTHLY",OCT1,OCT31,"minsante.rma","3",null,figures("42")))),"a correction is a revision, never a second first report");
  // the linked revision shows the changed figure and the reason
  Map<String,Object> revFull=stats.get(p.reader,revision);
  assertEquals(List.of(Db.m("indicator","inpatient.discharges","breakdown",Map.of("ward","MED"),"before","41","after","42")),revFull.get("changes"));
  assertEquals("42",discharges(revFull));assertEquals(Db.sha(canonical("42")),revFull.get("contentSha256"));
  // the signed copy is untouched while the revision is prepared: same row version, same figures, same hash, still the submitted one
  Map<String,Object> old=stats.get(p.reader,signed);
  assertEquals("SUBMITTED",old.get("status"));assertEquals(ver(sent),ver(old));assertEquals("41",discharges(old));assertEquals(signedSha,old.get("contentSha256"));
  // the person who wrote the corrected figure cannot sign it; a different person does, and only then is the old copy superseded
  Map<String,Object> revReady=body(ok(stats.ready(p.preparer,k(),revision,new ReadyRequest(ver(rev)))));
  assertEquals("SUBMITTED",stats.get(p.reader,signed).get("status"),"not superseded while the revision waits for a signature");
  assertEquals("approver_must_be_independent",code(()->stats.decide(p.as(p.reopener,Perm.STAT_APPROVE),k(),revision,new Decision(ver(revReady),true,null))));
  Map<String,Object> revSigned=body(ok(stats.decide(p.approver,k(),revision,new Decision(ver(revReady),true,"Checked against the medical ward register"))));
  assertEquals("APPROVED",revSigned.get("status"));assertEquals(p.approver.id(),revSigned.get("approvedBy"));
  old=stats.get(p.reader,signed);
  assertEquals("SUPERSEDED",old.get("status"));
  assertEquals("41",discharges(old),"the signed figures stay retrievable");assertEquals(signedSha,old.get("contentSha256"));
  assertEquals(a.get("approvedBy"),old.get("approvedBy"));assertEquals(a.get("approvedAt"),old.get("approvedAt"));
  assertEquals(sent.get("submittedAt"),old.get("submittedAt"));assertEquals("DHIS2-2026-10",old.get("receiptRef"));assertEquals("DHIS2_ENTRY",old.get("submissionRoute"));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"audit_events WHERE aggregate_type='STAT_REPORT' AND aggregate_id=? AND action='SUPERSEDE' AND from_status='SUBMITTED' AND details->>'supersededBy'=?",signed,revision.toString()));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET status='SUBMITTED',version=version+1 WHERE id=?",signed),"a superseded copy is final");
  assertEquals("invalid_transition",code(()->stats.revise(p.reopener,k(),signed,new RevisionRequest(ver(stats.get(p.reader,signed)),reason,null,null))),"the next correction starts from the revision in force");
  // the corrected submission has its own status, apart from the first one
  Map<String,Object> resent=body(ok(stats.submit(p.submitter,k(),revision,new Submission(ver(revSigned),"DHIS2_ENTRY","District health service","DHIS2-2026-10-R2"))));
  assertEquals("SUBMITTED",resent.get("status"));
  // either copy shows the whole chain
  for(UUID any:List.of(signed,revision)){
   List<Map<String,Object>> chain=list(stats.get(p.reader,any),"revisions");
   assertEquals(List.of(signed,revision),chain.stream().map(c->c.get("id")).toList());
   assertEquals(List.of(1,2),chain.stream().map(c->((Number)c.get("revisionNo")).intValue()).toList());
   assertEquals(List.of("SUPERSEDED","SUBMITTED"),chain.stream().map(c->c.get("status")).toList());
   assertEquals(Arrays.asList(null,reason),chain.stream().map(c->c.get("reopenReason")).toList());
  }
  // a revision opened without figures starts as a copy, and editing it works the changes out again
  Map<String,Object> third=body(ok(stats.revise(p.reopener,k(),revision,new RevisionRequest(ver(resent),"Second late entry found by the ward",null,null))));
  assertEquals(0,((Number)third.get("changesTotal")).intValue());assertEquals(Db.sha(canonical("42")),third.get("contentSha256"));
  Map<String,Object> thirdEdited=body(ok(stats.replaceContent(p.preparer,k(),id(third),new ContentRequest(ver(third),null,figures("43")))));
  assertEquals(1,((Number)thirdEdited.get("changesTotal")).intValue());
  assertEquals("42",list(stats.get(p.reader,id(third)),"changes").getFirst().get("before"));
 }

 @SuppressWarnings("unchecked") static Map<String,Object> entry(Map<String,Object> calendar,String type,String periodEnd){
  return ((List<Map<String,Object>>)calendar.get("items")).stream().filter(i->type.equals(i.get("reportType"))&&periodEnd.equals(i.get("periodEnd"))).findFirst().orElseThrow();
 }
 @Test void theCalendarGivesDueDatesFromTheHospitalSettingsAndFlagsWhatIsOverdue(){
  LocalDate from=LocalDate.parse("2026-10-26"),to=LocalDate.parse("2026-11-08");
  Map<String,Object> cal=stats.calendar(p.reader,from,to);
  assertEquals("UTC",cal.get("zone"));
  // 14 days, 2 ISO weeks and 1 month end fall in the range; no quarter or year ends there, and types without one fixed frequency are not planned
  assertEquals(14+2+3,list(cal,"items").size());
  assertTrue(list(cal,"items").stream().noneMatch(i->Set.of("DEPARTMENT_STATEMENT","PROGRAMME_RETURN","QUARTERLY","ANNUAL").contains(i.get("reportType"))));
  Map<String,Object> rma=entry(cal,"RMA_MONTHLY","2026-10-31");
  assertEquals("2026-10-01",rma.get("periodStart"));assertEquals("2026-11-06T00:00:00Z",rma.get("dueAt"),"by the end of day 5 of the following month");
  assertEquals("NOT_STARTED",rma.get("status"));assertNull(rma.get("reportId"));assertEquals(true,rma.get("overdue"));
  Map<String,Object> week=entry(cal,"MAPE_WEEKLY","2026-11-01");
  assertEquals("2026-10-26",week.get("periodStart"));assertEquals("2026-11-03T00:00:00Z",week.get("dueAt"),"by the end of the Monday after the ISO week");assertEquals(true,week.get("overdue"));
  assertEquals("2026-11-10T00:00:00Z",entry(cal,"MAPE_WEEKLY","2026-11-08").get("dueAt"));assertEquals(false,entry(cal,"MAPE_WEEKLY","2026-11-08").get("overdue"));
  assertEquals("2026-11-06T09:00:00Z",entry(cal,"DAILY_CENSUS","2026-11-05").get("dueAt"));assertEquals(true,entry(cal,"DAILY_CENSUS","2026-11-05").get("overdue"));
  assertEquals("2026-11-07T09:00:00Z",entry(cal,"DAILY_CENSUS","2026-11-06").get("dueAt"));assertEquals(false,entry(cal,"DAILY_CENSUS","2026-11-06").get("overdue"),"due at 09:00, it is 06:00");
  // an internal report is met by its signature; one that leaves the hospital only by its recorded submission
  LocalDate nov5=LocalDate.parse("2026-11-05");
  Map<String,Object> census=approved(p,"DAILY_CENSUS",nov5,nov5,figures("3"));
  Map<String,Object> monthly=draft(p,"RMA_MONTHLY",OCT1,OCT31,figures("41"));
  cal=stats.calendar(p.reader,from,to);
  assertEquals("APPROVED",entry(cal,"DAILY_CENSUS","2026-11-05").get("status"));assertEquals(id(census).toString(),entry(cal,"DAILY_CENSUS","2026-11-05").get("reportId"));
  assertEquals(false,entry(cal,"DAILY_CENSUS","2026-11-05").get("overdue"));
  assertEquals("DRAFT",entry(cal,"RMA_MONTHLY","2026-10-31").get("status"));assertEquals(true,entry(cal,"RMA_MONTHLY","2026-10-31").get("overdue"));
  Map<String,Object> r=ready(p,monthly);
  Map<String,Object> a=body(ok(stats.decide(p.approver,k(),id(monthly),new Decision(ver(r),true,null))));
  assertEquals(true,entry(stats.calendar(p.reader,from,to),"RMA_MONTHLY","2026-10-31").get("overdue"),"signed but not yet sent");
  ok(stats.submit(p.submitter,k(),id(monthly),new Submission(ver(a),"PAPER","District health service",null)));
  cal=stats.calendar(p.reader,from,to);
  assertEquals("SUBMITTED",entry(cal,"RMA_MONTHLY","2026-10-31").get("status"));assertEquals(false,entry(cal,"RMA_MONTHLY","2026-10-31").get("overdue"));
  // the hospital moves its deadlines in the admin settings
  FacilitySettings settings=new FacilitySettings(db);Actor manager=p.actor(Perm.SOURCE_MANAGE,Perm.REPORT_READ);
  ok(settings.change(manager,k(),"stat_rma_due_day",new FacilitySettings.Change(10,0L,"District deadline is the 10th")));
  ok(settings.change(manager,k(),"stat_mape_due_weekday",new FacilitySettings.Change(3,0L,"District collects on Wednesday")));
  ok(settings.change(manager,k(),"stat_daily_due_hour",new FacilitySettings.Change(5,0L,"Census is read at the morning handover")));
  assertEquals("invalid_setting_value",code(()->settings.change(manager,k(),"stat_rma_due_day",new FacilitySettings.Change(29,1L,"Not every month has it"))));
  cal=stats.calendar(p.reader,from,to);
  assertEquals("2026-11-11T00:00:00Z",entry(cal,"RMA_MONTHLY","2026-10-31").get("dueAt"));
  assertEquals("2026-11-05T00:00:00Z",entry(cal,"MAPE_WEEKLY","2026-11-01").get("dueAt"));
  assertEquals("2026-11-07T05:00:00Z",entry(cal,"DAILY_CENSUS","2026-11-06").get("dueAt"));assertEquals(true,entry(cal,"DAILY_CENSUS","2026-11-06").get("overdue"));
  People elsewhere=new People(cell,UUID.randomUUID());
  assertEquals("2026-11-06T00:00:00Z",entry(stats.calendar(elsewhere.reader,from,to),"RMA_MONTHLY","2026-10-31").get("dueAt"),"another hospital keeps its own deadline");
  // quarter and year ends appear when the range reaches them
  Map<String,Object> yearEnd=stats.calendar(p.reader,LocalDate.parse("2026-12-31"),LocalDate.parse("2026-12-31"));
  assertEquals("2026-10-01",entry(yearEnd,"QUARTERLY","2026-12-31").get("periodStart"));assertEquals("2026-01-01",entry(yearEnd,"ANNUAL","2026-12-31").get("periodStart"));
  assertEquals("2027-01-11T00:00:00Z",entry(yearEnd,"ANNUAL","2026-12-31").get("dueAt"));
  // the quarter and the year have their own day; 0, as shipped, is the day of the monthly report
  ok(settings.change(manager,k(),"stat_quarterly_due_day",new FacilitySettings.Change(15,0L,"Region collects on the 15th")));
  ok(settings.change(manager,k(),"stat_annual_due_day",new FacilitySettings.Change(28,0L,"Region collects at the end of January")));
  yearEnd=stats.calendar(p.reader,LocalDate.parse("2026-12-31"),LocalDate.parse("2026-12-31"));
  assertEquals("2027-01-16T00:00:00Z",entry(yearEnd,"QUARTERLY","2026-12-31").get("dueAt"));
  assertEquals("2027-01-29T00:00:00Z",entry(yearEnd,"ANNUAL","2026-12-31").get("dueAt"));
  assertEquals("2027-01-11T00:00:00Z",entry(yearEnd,"RMA_MONTHLY","2026-12-31").get("dueAt"));
  assertEquals("invalid_period",code(()->stats.calendar(p.reader,to,from)));
  assertEquals("invalid_period",code(()->stats.calendar(p.reader,from,from.plusDays(400))));
 }

 @Test void printsAndExportsOfStatisticsAreDeliveryEventsKeptApartFromTheReportStatus(){
  // a statistics screen: the area, the period and the row count are recorded under the statistician's read permission
  UUID key=k();OutputRequest sheet=new OutputRequest("EXPORT_XLSX","STAT_AREA",null,null,OCT1,OCT31,25,"inpatient",null);
  Reply saved=ok(reports.recordOutput(p.reader,key,sheet));
  assertEquals(201,saved.status());
  assertEquals(saved.body(),reports.recordOutput(p.reader,key,sheet).body());
  assertEquals(1L,count("SELECT count(*) FROM "+S+"audit_events WHERE aggregate_type='OUTPUT' AND action='EXPORT_XLSX' AND to_status='RECORDED' AND actor_id=? AND details->>'subject'='STAT_AREA' "+
   "AND details->>'area'='inpatient' AND details->>'periodStart'='2026-10-01' AND details->>'periodEnd'='2026-10-31' AND details->>'rows'='25'",p.reader.id()));
  ok(reports.recordOutput(p.reader,k(),new OutputRequest("PRINT","STAT_AREA",null,null,null,null,4,"mortality",null)));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"outbox WHERE event_type='m28.output.print'"));
  Actor operations=p.actor(Perm.READ_OPERATIONS,Perm.REPORT_READ);
  assertEquals("permission_denied",code(()->reports.recordOutput(operations,k(),sheet)));
  // a report: the event is stored beside the report with the revision and hash that were taken out
  Map<String,Object> a=approved(p,"RMA_MONTHLY",OCT1,OCT31,figures("41"));UUID report=id(a);
  assertEquals(0L,((Number)castMap((Map<?,?>)stats.get(p.reader,report).get("outputs")).get("printed")).longValue());
  UUID printKey=k();OutputRequest print=new OutputRequest("PRINT","STAT_REPORT",null,null,null,null,2,null,report);
  ok(reports.recordOutput(p.reader,printKey,print));ok(reports.recordOutput(p.reader,printKey,print));
  clock.now=clock.now.plusSeconds(60);
  ok(reports.recordOutput(p.approver,k(),print));
  ok(reports.recordOutput(p.reader,k(),new OutputRequest("EXPORT_PDF","STAT_REPORT",null,null,null,null,2,null,report)));
  ok(reports.recordOutput(p.reader,k(),new OutputRequest("EXPORT_CSV","STAT_REPORT",null,null,null,null,2,null,report)));
  Map<String,Object> full=stats.get(p.reader,report);Map<String,Object> outputs=castMap((Map<?,?>)full.get("outputs"));
  assertEquals(2L,((Number)outputs.get("printed")).longValue());assertEquals(2L,((Number)outputs.get("exported")).longValue());
  assertEquals(clock.now.toString(),outputs.get("lastPrintedAt"));assertEquals(clock.now.toString(),outputs.get("lastExportedAt"));
  assertEquals("APPROVED",full.get("status"));assertEquals(ver(a),ver(full),"taking a copy out changes nothing in the report");
  assertEquals(4L,count("SELECT count(*) FROM "+S+"stat_report_outputs WHERE report_id=? AND revision_no=1 AND content_sha256=? AND row_count=2",report,Db.sha(canonical("41"))));
  assertEquals(2L,count("SELECT count(*) FROM "+S+"audit_events WHERE aggregate_type='STAT_REPORT' AND aggregate_id=? AND action='PRINT' AND from_status='APPROVED' AND to_status='APPROVED' "+
   "AND details->>'revisionNo'='1' AND details->>'sha256'=?",report,Db.sha(canonical("41"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_report_outputs SET kind='PRINT'"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_report_outputs"));
  assertEquals("not_found",code(()->reports.recordOutput(p.reader,k(),new OutputRequest("PRINT","STAT_REPORT",null,null,null,null,2,null,UUID.randomUUID()))));
  assertEquals("permission_denied",code(()->reports.recordOutput(operations,k(),print)));
  // nothing outside the fixed vocabulary is stored, and the earlier subjects keep their own rules
  for(OutputRequest bad:List.of(
    new OutputRequest("PRINT","STAT_AREA",null,null,null,null,1,null,null),
    new OutputRequest("PRINT","STAT_AREA",null,null,null,null,1,"Inpatient ward",null),
    new OutputRequest("PRINT","STAT_AREA",null,null,OCT1,null,1,"inpatient",null),
    new OutputRequest("PRINT","STAT_AREA",null,null,OCT31,OCT1,1,"inpatient",null),
    new OutputRequest("PRINT","STAT_AREA",null,null,null,null,1,"inpatient",report),
    new OutputRequest("PRINT","STAT_REPORT",null,null,null,null,1,null,null),
    new OutputRequest("PRINT","STAT_REPORT",null,null,OCT1,OCT31,1,null,report),
    new OutputRequest("EXPORT_DOCX","STAT_REPORT",null,null,null,null,1,null,report),
    new OutputRequest("PRINT","DASHBOARD",null,null,null,null,1,"inpatient",null),
    new OutputRequest("PRINT","DASHBOARD",null,null,null,null,1,null,report)))
   assertEquals("invalid_output",code(()->reports.recordOutput(p.reader,k(),bad)),bad.toString());
  ok(reports.recordOutput(operations,k(),new OutputRequest("EXPORT_PDF","DASHBOARD",null,null,null,null,3)));
  assertEquals("permission_denied",code(()->reports.recordOutput(p.reader,k(),new OutputRequest("PRINT","DASHBOARD",null,null,null,null,3))),"the dashboard still needs its own read permission");
 }

 static ManualEntryRequest total(String value,String coverage,String note){
  return new ManualEntryRequest("inpatient","inpatient.admissions",Map.of("ward","MED"),OCT1,OCT31,"Admissions register, medical ward","Medicine",value,coverage,note);
 }
 @Test void aTotalFromAPaperRegisterIsReviewedByADifferentPersonAndNeverRewritten(){
  Reply entered=ok(stats.enterManual(p.clerk,k(),total("37","FULL",null)));
  Map<String,Object> e=body(entered);UUID entry=id(e);
  assertEquals(201,entered.status());assertEquals("ENTERED",e.get("status"));assertEquals("37",e.get("value"),"an exact decimal string");assertEquals(Map.of("ward","MED"),e.get("breakdown"));
  assertEquals(p.clerk.id(),e.get("enteredBy"));
  assertEquals("12.5",body(ok(stats.enterManual(p.clerk,k(),new ManualEntryRequest("finance","finance.cash_collected",Map.of("currency","XAF"),OCT1,OCT31,"Cash book",null,"12.50","PARTIAL","Pages 1 to 14 only")))).get("value"));
  for(ManualEntryRequest bad:List.of(
    new ManualEntryRequest("inpatient","inpatient.admissions",null,OCT1,OCT31,"Admissions register",null,3.5,"FULL",null),
    new ManualEntryRequest("inpatient","inpatient.admissions",null,OCT1,OCT31,"Admissions register",null,-1,"FULL",null),
    new ManualEntryRequest("inpatient","maternity.deliveries",null,OCT1,OCT31,"Admissions register",null,"3","FULL",null),
    new ManualEntryRequest("inpatient","inpatient.admissions",Map.of("patientName","x"),OCT1,OCT31,"Admissions register",null,"3","FULL",null),
    new ManualEntryRequest("inpatient","inpatient.admissions",null,OCT31,OCT1,"Admissions register",null,"3","FULL",null),
    new ManualEntryRequest("inpatient","inpatient.admissions",null,OCT1,OCT31," ",null,"3","FULL",null),
    new ManualEntryRequest("inpatient","inpatient.admissions",null,OCT1,OCT31,"Admissions register",null,"3","SOME",null),
    total("3","PARTIAL",null)))
   assertEquals("invalid_manual_entry",code(()->stats.enterManual(p.clerk,k(),bad)),bad.toString());
  assertEquals("permission_denied",code(()->stats.enterManual(p.reviewer,k(),total("1","FULL",null))));
  assertEquals("permission_denied",code(()->stats.reviewManual(p.clerk,k(),entry,new Review(true,null))));
  assertEquals("reviewer_must_be_independent",code(()->stats.reviewManual(p.as(p.clerk,Perm.STAT_MANUAL_REVIEW),k(),entry,new Review(true,null))));
  assertEquals("reason_required",code(()->stats.reviewManual(p.reviewer,k(),entry,new Review(false,null))));
  Map<String,Object> reviewed=body(ok(stats.reviewManual(p.reviewer,k(),entry,new Review(true,"Matches the register page totals"))));
  assertEquals("REVIEWED",reviewed.get("status"));assertEquals(p.reviewer.id(),reviewed.get("reviewedBy"));assertNotNull(reviewed.get("reviewedAt"));
  assertEquals("invalid_transition",code(()->stats.reviewManual(p.reviewer,k(),entry,new Review(false,"Changed my mind"))),"one review, once");
  UUID wrong=id(body(ok(stats.enterManual(p.clerk,k(),total("73","FULL",null)))));
  assertEquals("REJECTED",body(ok(stats.reviewManual(p.reviewer,k(),wrong,new Review(false,"Digits swapped: the register says 37")))).get("status"));
  // append-only apart from the review, for the database owner too
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_manual_entries SET value=99 WHERE id=?",entry));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_manual_entries SET status='REJECTED',review_note='late' WHERE id=?",entry));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_manual_entries WHERE id=?",entry));
  UUID fresh=id(body(ok(stats.enterManual(p.clerk,k(),total("5","FULL",null)))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_manual_entries SET status='REVIEWED',reviewed_by=entered_by,reviewed_at=now() WHERE id=?",fresh),"the reviewer is never the person who entered it");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_manual_entries SET status='REVIEWED',reviewed_by=gen_random_uuid(),reviewed_at=now(),value=6 WHERE id=?",fresh));
  // reads
  assertEquals(4L,((Number)stats.listManual(p.reader,null,null,null,null).get("total")).longValue());
  assertEquals(3,list(stats.listManual(p.reader,"inpatient",OCT1,OCT31,null),"items").size());
  assertEquals(List.of(entry),list(stats.listManual(p.reader,"inpatient",null,null,"REVIEWED"),"items").stream().map(i->i.get("id")).toList());
  assertEquals(0,list(stats.listManual(p.reader,"inpatient",LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"),null),"items").size());
  assertEquals("permission_denied",code(()->stats.listManual(p.actor(Perm.STAT_MANUAL_ENTRY),null,null,null,null)));
  assertEquals(List.of("ENTER","REVIEW"),admin.queryForList("SELECT action FROM "+S+"audit_events WHERE aggregate_type='STAT_MANUAL_ENTRY' AND aggregate_id=? ORDER BY aggregate_version",String.class,entry));
 }

 @Test void aCorrectionRequestIsRaisedAgainstAReportLineAndClosedOnce(){
  UUID report=id(draft(p,"RMA_MONTHLY",OCT1,OCT31,figures("41")));
  CorrectionRequest request=new CorrectionRequest("inpatient","inpatient.discharges","RMA-2026-10/L14","Two stays ended without a recorded outcome","Medical ward","Affects line 14 of the monthly report",report);
  Reply raised=ok(stats.raiseCorrection(p.corrector,k(),request));
  Map<String,Object> c=body(raised);UUID correction=id(c);
  assertEquals(201,raised.status());assertEquals("OPEN",c.get("status"));assertEquals(report,c.get("reportId"));assertEquals(p.corrector.id(),c.get("raisedBy"));assertEquals(1L,ver(c));
  // the reference points at a line or page: anything that reads like a name is refused
  for(CorrectionRequest bad:List.of(
    new CorrectionRequest("inpatient","inpatient.discharges","Jean Dupont","Outcome missing","Medical ward",null,null),
    new CorrectionRequest("inpatient","inpatient.discharges",null,"Outcome missing","Medical ward",null,null),
    new CorrectionRequest("inpatient","surgery.operations","REG-12","Outcome missing","Medical ward",null,null),
    new CorrectionRequest("inpatient",null,"REG-12"," ","Medical ward",null,null),
    new CorrectionRequest("inpatient",null,"REG-12","Outcome missing",null,null,null),
    new CorrectionRequest("In-Patient",null,"REG-12","Outcome missing","Medical ward",null,null)))
   assertEquals("invalid_correction",code(()->stats.raiseCorrection(p.corrector,k(),bad)),bad.toString());
  assertEquals("not_found",code(()->stats.raiseCorrection(p.corrector,k(),new CorrectionRequest("inpatient",null,"REG-12","Outcome missing","Medical ward",null,UUID.randomUUID()))));
  assertEquals("permission_denied",code(()->stats.raiseCorrection(p.reader,k(),request)));
  assertEquals("permission_denied",code(()->stats.resolveCorrection(p.reader,k(),correction,new Resolution(1L,"Done",false))));
  assertEquals("reason_required",code(()->stats.resolveCorrection(p.corrector,k(),correction,new Resolution(1L," ",false))));
  assertEquals("stale_version",code(()->stats.resolveCorrection(p.corrector,k(),correction,new Resolution(2L,"Outcome recorded by the ward",false))));
  Map<String,Object> done=body(ok(stats.resolveCorrection(p.corrector,k(),correction,new Resolution(1L,"Outcome recorded by the ward on 3 November",null))));
  assertEquals("RESOLVED",done.get("status"));assertEquals(p.corrector.id(),done.get("resolvedBy"));assertNotNull(done.get("resolvedAt"));assertEquals(2L,ver(done));
  assertEquals("invalid_transition",code(()->stats.resolveCorrection(p.corrector,k(),correction,new Resolution(2L,"Again",true))));
  UUID mistaken=id(body(ok(stats.raiseCorrection(p.corrector,k(),new CorrectionRequest("laboratory",null,"LAB-REG/p.7","Count looks doubled","Laboratory",null,null)))));
  assertEquals("WITHDRAWN",body(ok(stats.resolveCorrection(p.corrector,k(),mistaken,new Resolution(1L,"Raised against the wrong register",true)))).get("status"));
  UUID open=id(body(ok(stats.raiseCorrection(p.corrector,k(),new CorrectionRequest("inpatient",null,"REG-12","Ward total differs from the bed census","Medical ward",null,null)))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_corrections SET issue='rewritten',version=version+1 WHERE id=?",open));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_corrections SET status='OPEN',resolved_by=NULL,resolved_at=NULL,resolution=NULL,version=version+1 WHERE id=?",correction));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_corrections WHERE id=?",open));
  assertEquals(3L,((Number)stats.listCorrections(p.reader,null,null).get("total")).longValue());
  assertEquals(List.of(open),list(stats.listCorrections(p.reader,"OPEN","inpatient"),"items").stream().map(i->i.get("id")).toList());
  assertEquals(1,list(stats.listCorrections(p.reader,"WITHDRAWN",null),"items").size());
  assertEquals("invalid_status",code(()->stats.listCorrections(p.reader,"CLOSED",null)));
  assertEquals("permission_denied",code(()->stats.listCorrections(p.actor(Perm.STAT_CORRECTION),null,null)));
  assertEquals(List.of("RAISE","RESOLVE"),admin.queryForList("SELECT action FROM "+S+"audit_events WHERE aggregate_type='STAT_CORRECTION' AND aggregate_id=? ORDER BY aggregate_version",String.class,correction));
 }

 @Test void anotherFacilityOrCellSeesNothingAndCanChangeNothing(){
  Map<String,Object> a=approved(p,"RMA_MONTHLY",OCT1,OCT31,figures("41"));UUID report=id(a);
  UUID entry=id(body(ok(stats.enterManual(p.clerk,k(),total("37","FULL",null)))));
  UUID correction=id(body(ok(stats.raiseCorrection(p.corrector,k(),new CorrectionRequest("inpatient",null,"REG-12","Ward total differs","Medical ward",null,report)))));
  ok(reports.recordOutput(p.reader,k(),new OutputRequest("PRINT","STAT_REPORT",null,null,null,null,2,null,report)));
  for(People other:List.of(new People(cell,UUID.randomUUID()),new People(UUID.randomUUID(),UUID.randomUUID()))){
   assertEquals(0L,((Number)stats.list(other.reader,null,null,null,null,0,10).get("total")).longValue());
   assertEquals("not_found",code(()->stats.get(other.reader,report)));
   assertEquals("NOT_STARTED",entry(stats.calendar(other.reader,OCT1,OCT31),"RMA_MONTHLY","2026-10-31").get("status"));
   assertEquals("not_found",code(()->stats.submit(other.submitter,k(),report,new Submission(ver(a),"EMAIL","District",null))));
   assertEquals("not_found",code(()->stats.revise(other.reopener,k(),report,new RevisionRequest(ver(a),"Late discharge recorded after closing",figures("42"),null))));
   assertEquals("not_found",code(()->reports.recordOutput(other.reader,k(),new OutputRequest("PRINT","STAT_REPORT",null,null,null,null,2,null,report))));
   assertEquals(0L,((Number)stats.listManual(other.reader,null,null,null,null).get("total")).longValue());
   assertEquals("not_found",code(()->stats.reviewManual(other.reviewer,k(),entry,new Review(true,null))));
   assertEquals(0L,((Number)stats.listCorrections(other.reader,null,null).get("total")).longValue());
   assertEquals("not_found",code(()->stats.resolveCorrection(other.corrector,k(),correction,new Resolution(1L,"Not theirs to close",false))));
   assertEquals("not_found",code(()->stats.raiseCorrection(other.corrector,k(),new CorrectionRequest("inpatient",null,"REG-12","Ward total differs","Medical ward",null,report))));
   // the same report type and period is a separate report there
   assertEquals("DRAFT",draft(other,"RMA_MONTHLY",OCT1,OCT31,figures("7")).get("status"));
  }
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_report_outputs"));
  assertEquals("APPROVED",stats.get(p.reader,report).get("status"));
  assertEquals(List.of(),admin.queryForList("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_analytics' AND c.relname LIKE 'stat\\_%' AND c.relkind='r' "+
   "AND NOT (c.relrowsecurity AND c.relforcerowsecurity)",String.class));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='"+RT+"' AND table_schema='medicuria_analytics' AND table_name LIKE 'stat\\_%' AND privilege_type IN('DELETE','TRUNCATE')"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='"+RT+"' AND table_name='stat_report_outputs' AND privilege_type='UPDATE'"));
 }

 @Test void theHttpRoutesBindTheDocumentedJsonAndRefuseUnknownFields()throws Exception{
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");generator.initialize(2048);
  var trusted=generator.generateKeyPair();
  String issuer=SignedTokenTest.ISSUER,audience=SignedTokenTest.AUDIENCE;
  NimbusJwtDecoder decoder=NimbusJwtDecoder.withPublicKey((RSAPublicKey)trusted.getPublic()).build();
  decoder.setJwtValidator(Platform.Security.validators(issuer,audience));
  SpringApplication app=new SpringApplication(Platform.class);
  app.setDefaultProperties(Map.of("MEDICURIA_ANALYTICS_PORT","0","server.address","127.0.0.1","MEDICURIA_ANALYTICS_JDBC_URL",url,"MEDICURIA_ANALYTICS_DB_USERNAME",RT,
   "MEDICURIA_ANALYTICS_DB_PASSWORD",RT_PW,"MEDICURIA_ANALYTICS_FACILITY_ZONE","UTC","spring.main.banner-mode","off"));
  app.addInitializers(context->context.addBeanFactoryPostProcessor(factory->{
   BeanDefinitionRegistry registry=(BeanDefinitionRegistry)factory;
   registry.removeBeanDefinition("hrJwtDecoder");
   registry.registerBeanDefinition("hrJwtDecoder",BeanDefinitionBuilder.genericBeanDefinition(JwtDecoder.class,()->decoder).getBeanDefinition());
  }));
  JsonMapper json=JsonMapper.builder().build();
  try(var context=app.run();var client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()){
   String base="http://127.0.0.1:"+((WebServerApplicationContext)context).getWebServer().getPort()+"/api/v1/analytics";
   Instant now=Instant.now();
   String statistician=SignedTokenTest.token(trusted,issuer,audience,now,p.actor(Perm.STAT_PREPARE,Perm.STAT_READ,Perm.STAT_MANUAL_ENTRY,Perm.STAT_CORRECTION));
   String head=SignedTokenTest.token(trusted,issuer,audience,now,p.actor(Perm.STAT_APPROVE,Perm.STAT_SUBMIT,Perm.STAT_REOPEN,Perm.STAT_READ,Perm.STAT_MANUAL_REVIEW));
   String outsider=SignedTokenTest.token(trusted,issuer,audience,now,p.actor(Perm.READ_OPERATIONS));
   assertEquals(403,http(client,base+"/stat-reports",outsider,null).statusCode());
   assertTrue(http(client,base+"/stat-report-types",statistician,null).body().contains("\"key\":\"MAPE_WEEKLY\""));
   String content="{\"rows\":[{\"indicator\":\"inpatient.discharges\",\"breakdown\":{\"ward\":\"MED\"},\"value\":\"41\"}]}";
   String create="{\"reportType\":\"RMA_MONTHLY\",\"periodStart\":\"2026-10-01\",\"periodEnd\":\"2026-10-31\",\"templateKey\":\"minsante.rma\",\"templateVersion\":3,\"cutoffAt\":\"2020-01-01T00:00:00Z\",\"content\":"+content+"}";
   HttpResponse<String> unknown=http(client,base+"/stat-reports",statistician,create.replace("\"reportType\"","\"title\":\"x\",\"reportType\""));
   assertEquals(400,unknown.statusCode(),unknown.body());
   HttpResponse<String> created=http(client,base+"/stat-reports",statistician,create);
   assertEquals(201,created.statusCode(),created.body());
   assertEquals("no-store",created.headers().firstValue("cache-control").orElseThrow());
   String id=(String)json.readValue(created.body(),Map.class).get("id");
   assertEquals(409,http(client,base+"/stat-reports",statistician,create).statusCode(),"report_exists");
   assertEquals(200,http(client,base+"/stat-reports/"+id+"/content",statistician,"{\"expectedVersion\":1,\"content\":"+content+"}").statusCode());
   assertEquals(200,http(client,base+"/stat-reports/"+id+"/ready",statistician,"{\"expectedVersion\":2}").statusCode());
   assertEquals(403,http(client,base+"/stat-reports/"+id+"/decision",statistician,"{\"expectedVersion\":3,\"approve\":true}").statusCode());
   HttpResponse<String> signed=http(client,base+"/stat-reports/"+id+"/decision",head,"{\"expectedVersion\":3,\"approve\":true,\"note\":null}");
   assertEquals(200,signed.statusCode(),signed.body());
   assertEquals(200,http(client,base+"/stat-reports/"+id+"/submission",head,"{\"expectedVersion\":4,\"route\":\"EMAIL\",\"recipient\":\"District health service\",\"receiptRef\":null}").statusCode());
   assertEquals(200,http(client,base+"/stat-reports/"+id+"/acknowledgement",head,"{\"expectedVersion\":5,\"receiptRef\":\"ACK-1\"}").statusCode());
   HttpResponse<String> revision=http(client,base+"/stat-reports/"+id+"/revision",head,"{\"expectedVersion\":6,\"reason\":\"Late discharge recorded after closing\",\"content\":"+content.replace("\"41\"","\"42\"")+"}");
   assertEquals(201,revision.statusCode(),revision.body());
   String revisionId=(String)json.readValue(revision.body(),Map.class).get("id");
   HttpResponse<String> read=http(client,base+"/stat-reports/"+revisionId,statistician,null);
   assertEquals(200,read.statusCode(),read.body());
   for(String field:List.of("\"contentSha256\"","\"content\"","\"changes\":[{","\"before\":\"41\"","\"after\":\"42\"","\"revisions\":[","\"outputs\":{","\"reopenReason\"","\"supersedesId\":\""+id+"\""))assertTrue(read.body().contains(field),field+" in "+read.body());
   assertEquals(1,((Number)json.readValue(http(client,base+"/stat-reports?type=RMA_MONTHLY&status=DRAFT&from=2026-10-01&to=2026-10-31&page=0&size=10",statistician,null).body(),Map.class).get("total")).intValue());
   HttpResponse<String> calendar=http(client,base+"/stat-calendar?from=2026-10-01&to=2026-10-31",statistician,null);
   assertEquals(200,calendar.statusCode(),calendar.body());assertTrue(calendar.body().contains("\"reportType\":\"RMA_MONTHLY\""));assertTrue(calendar.body().contains("\"dueAt\":\"2026-11-06T00:00:00Z\""));
   // the earlier body of POST /outputs still binds, and so do the two new subjects
   assertEquals(403,http(client,base+"/outputs",statistician,"{\"kind\":\"PRINT\",\"subject\":\"DASHBOARD\",\"rows\":3}").statusCode());
   assertEquals(201,http(client,base+"/outputs",statistician,"{\"kind\":\"PRINT\",\"subject\":\"STAT_REPORT\",\"reportId\":\""+id+"\",\"rows\":1}").statusCode());
   assertEquals(201,http(client,base+"/outputs",statistician,"{\"kind\":\"EXPORT_XLSX\",\"subject\":\"STAT_AREA\",\"area\":\"inpatient\",\"periodStart\":\"2026-10-01\",\"periodEnd\":\"2026-10-31\",\"rows\":12}").statusCode());
   // register totals and correction requests
   HttpResponse<String> entered=http(client,base+"/stat-manual-entries",statistician,"{\"area\":\"inpatient\",\"indicatorKey\":\"inpatient.admissions\",\"breakdown\":{\"ward\":\"MED\"},\"periodStart\":\"2026-10-01\",\"periodEnd\":\"2026-10-31\","+
    "\"registerName\":\"Admissions register\",\"service\":\"Medicine\",\"value\":\"37\",\"coverage\":\"FULL\",\"note\":null}");
   assertEquals(201,entered.statusCode(),entered.body());
   assertEquals(200,http(client,base+"/stat-manual-entries/"+json.readValue(entered.body(),Map.class).get("id")+"/review",head,"{\"approve\":true,\"note\":null}").statusCode());
   assertTrue(http(client,base+"/stat-manual-entries?area=inpatient&from=2026-10-01&to=2026-10-31&status=REVIEWED",statistician,null).body().contains("\"value\":\"37\""));
   HttpResponse<String> raised=http(client,base+"/stat-corrections",statistician,"{\"area\":\"inpatient\",\"indicatorKey\":\"inpatient.discharges\",\"sourceRef\":\"RMA-2026-10/L14\",\"issue\":\"Outcome missing\",\"ownerService\":\"Medical ward\",\"reportId\":\""+id+"\"}");
   assertEquals(201,raised.statusCode(),raised.body());
   assertEquals(200,http(client,base+"/stat-corrections/"+json.readValue(raised.body(),Map.class).get("id")+"/resolution",statistician,"{\"expectedVersion\":1,\"resolution\":\"Recorded by the ward\",\"withdraw\":false}").statusCode());
   assertTrue(http(client,base+"/stat-corrections?status=RESOLVED&area=inpatient",statistician,null).body().contains("RMA-2026-10/L14"));
  }
 }
 private static HttpResponse<String> http(HttpClient client,String url,String token,String body)throws Exception{
  HttpRequest.Builder request=HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10));
  if(token!=null)request.header("Authorization","Bearer "+token);
  if(body!=null)request.header("Content-Type","application/json").header("Idempotency-Key",k().toString()).POST(HttpRequest.BodyPublishers.ofString(body));
  return client.send(request.build(),HttpResponse.BodyHandlers.ofString());
 }
}
