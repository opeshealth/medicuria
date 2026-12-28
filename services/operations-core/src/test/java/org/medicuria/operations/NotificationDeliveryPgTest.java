package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Function;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.NotificationDispatcher.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Real PostgreSQL + FORCE RLS + restricted runtime role. The dispatcher here is a programmable TEST DOUBLE of
 * our own interface; it is not evidence of any real SMS/e-mail/push provider.
 */
final class NotificationDeliveryPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private JdbcTemplate runtime(){
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD")));
 }
 private OperationWorkflow.Actor actor(UUID who,UUID c,UUID f){
  return new OperationWorkflow.Actor(who,c,f,Set.of("m37:deliver","m37:acknowledge","m37:escalate","m37:retry",
   "m37:approve","m37:activate","m37:publish","m37:redrive"));
 }
 private OperationWorkflow.Actor actor(){return actor(maker,cell,facility);}
 /** TEST DOUBLE: pre-existing delivery tests use opaque recipient refs; recipient authorization has its own tests below. */
 private static final RecipientDirectory ALLOW_ALL_TEST_DOUBLE=(s,r,c)->Optional.empty();
 private final class Rig {
  final OperationsConnectorService connector;final NotificationDeliveryService svc;
  Function<DispatchRequest,DispatchResult> behaviour=r->new DispatchResult.Accepted("prov-"+r.itemId());
  Rig(NotificationDispatcher override){this(override,j->ALLOW_ALL_TEST_DOUBLE);}
  Rig(NotificationDispatcher override,Function<JdbcTemplate,RecipientDirectory> directoryFactory){
   DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
   JdbcTemplate jdbc=new JdbcTemplate(ds);
   OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
   connector=new OperationsConnectorService(store,jdbc);
   NotificationDispatcher d=override!=null?override:new NotificationDispatcher(){
    public String provider(){return "testdouble";}
    public DispatchResult dispatch(DispatchRequest r){return behaviour.apply(r);}
   };
   svc=new NotificationDeliveryService(store,jdbc,connector,d,
    new NotificationRetryPolicy(Duration.ofSeconds(30),Duration.ofMinutes(30),()->0.5),
    new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),1000,1000,1000,directoryFactory.apply(jdbc));
  }
 }
 private UUID job(UUID c,UUID f,String channel,String recipient,String template){return job(c,f,channel,recipient,template,UUID.randomUUID());}
 private UUID job(UUID c,UUID f,String channel,String recipient,String template,UUID id){
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,"+
   "created_by,last_actor,fields) VALUES(?,?,?,'M37','MESSAGE','QUEUED',1,?,?,'{\"severity\":\"HIGH\"}'::jsonb)",id,c,f,maker,maker);
  admin().update("INSERT INTO medicuria_operations.notification_jobs(cell_id,facility_id,item_id,recipient_ref,template_ref,channel) "+
   "VALUES(?,?,?,?,?,?)",c,f,id,recipient,template,channel);
  return id;
 }
 private UUID job(String channel){return job(cell,facility,channel,"rcpt-"+UUID.randomUUID(),"tpl-ops");}
 private UUID jobFor(UUID recipient){return job(cell,facility,"internal",recipient.toString(),"tpl-ops");}
 private void activeTemplate(Rig rig,String ref,String body){
  int v=rig.svc.registerTemplate(actor(maker,cell,facility),ref,"en",body);
  rig.svc.activateTemplate(actor(checker,cell,facility),ref,"en",v);
 }
 private String state(UUID id){return admin().queryForObject("SELECT state FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id);}
 private byte[] receiptBody(String event,String ref,String type,Instant at){
  return ("{\"eventId\":\""+event+"\",\"providerRef\":\""+ref+"\",\"type\":\""+type+"\",\"occurredAt\":\""+at+"\"}").getBytes(StandardCharsets.UTF_8);
 }
 // ---------------------------------------------------------------------------------------------------------

 @Test void acceptedThenSignedDeliveredReceiptThenHumanAckAreSeparateStatesAndFullyAudited(){
  ready();var rig=new Rig(null);UUID id=jobFor(checker);
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("prov-1-"+id),"trace-1");
  assertEquals("SENT",state(id));                                   // accepted by provider != delivered
  assertEquals("QUEUED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,id));
  assertThrows(WorkflowViolation.class,()->rig.svc.acknowledge(actor(),id));       // cannot ack before delivery
  assertThrows(WorkflowViolation.class,()->rig.svc.acknowledge(actor(checker,cell,facility),id));
  Instant at=Instant.now();
  var body=receiptBody("evt-1","prov-1-"+id,"DELIVERED",at);
  assertEquals(NotificationDeliveryService.ReceiptStatus.APPLIED,rig.svc.applyReceipt(cell,facility,"testdouble","k1",body));
  assertEquals("DELIVERED",state(id));
  assertNotNull(admin().queryForObject("SELECT ack_deadline_at FROM medicuria_operations.notification_jobs WHERE item_id=?",Object.class,id));
  assertEquals(NotificationDeliveryService.ReceiptStatus.DUPLICATE,rig.svc.applyReceipt(cell,facility,"testdouble","k1",body));
  var conflicting=receiptBody("evt-1","prov-1-"+id,"BOUNCED",at);
  assertEquals("receipt_conflict",assertThrows(WorkflowViolation.class,()->rig.svc.applyReceipt(cell,facility,"testdouble","k1",conflicting)).getMessage());
  assertEquals("DELIVERED",state(id));                                        // replay/forgery could not change state
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_receipts WHERE item_id=?",Integer.class,id));
  assertEquals("notification_recipient_mismatch",assertThrows(WorkflowViolation.class,()->rig.svc.acknowledge(actor(maker,cell,facility),id)).getMessage());
  rig.svc.acknowledge(actor(checker,cell,facility),id);
  assertEquals("ACKNOWLEDGED",state(id));
  assertEquals(checker,admin().queryForObject("SELECT acknowledged_by FROM medicuria_operations.notification_jobs WHERE item_id=?",UUID.class,id));
  rig.svc.acknowledge(actor(checker,cell,facility),id);                       // idempotent
  List<String> actions=admin().queryForList("SELECT action FROM medicuria_operations.audit_events WHERE item_id=? ORDER BY occurred_at,event_id",String.class,id);
  assertEquals(List.of("M37_SENT","M37_DELIVERED","M37_ACKNOWLEDGED"),actions);
  assertEquals(3,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=?",Integer.class,id));
  assertEquals("ACKNOWLEDGED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,id));
  String payload=admin().queryForObject("SELECT string_agg(payload::text,' ') FROM medicuria_operations.outbox WHERE item_id=?",String.class,id);
  assertFalse(payload.contains("rcpt-"));                                      // no recipient in outbox payloads
 }
 @Test void receiptForUnknownRefWrongTenantOrFutureTimestampIsRejectedAndRecordsNothing(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("prov-x-"+id),"t");
  var ok=receiptBody("evt-2","prov-x-"+id,"DELIVERED",Instant.now());
  assertThrows(WorkflowViolation.class,()->rig.svc.applyReceipt(UUID.randomUUID(),facility,"testdouble","k1",ok)); // other cell
  assertThrows(WorkflowViolation.class,()->rig.svc.applyReceipt(cell,UUID.randomUUID(),"testdouble","k1",ok));    // other facility
  assertThrows(WorkflowViolation.class,()->rig.svc.applyReceipt(cell,facility,"testdouble","k1",
   receiptBody("evt-3","no-such-ref","DELIVERED",Instant.now())));
  assertThrows(WorkflowViolation.class,()->rig.svc.applyReceipt(cell,facility,"testdouble","k1",
   receiptBody("evt-4","prov-x-"+id,"DELIVERED",Instant.now().plus(Duration.ofHours(2)))));
  assertThrows(WorkflowViolation.class,()->rig.svc.applyReceipt(cell,facility,"testdouble","k1","not json".getBytes()));
  assertEquals("SENT",state(id));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_receipts WHERE item_id=?",Integer.class,id));
 }
 @Test void lateBounceAfterDeliveryIsRecordedButDoesNotRegressState(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("p-"+id),"t");
  rig.svc.applyReceipt(cell,facility,"testdouble","k1",receiptBody("e1","p-"+id,"DELIVERED",Instant.now()));
  assertEquals(NotificationDeliveryService.ReceiptStatus.RECORDED_NO_CHANGE,
   rig.svc.applyReceipt(cell,facility,"testdouble","k1",receiptBody("e2","p-"+id,"BOUNCED",Instant.now())));
  assertEquals("DELIVERED",state(id));
 }
 @Test void staleLeaseCannotCompleteAndActiveLeaseCannotBeStolen(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  var first=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  assertTrue(rig.connector.leaseNotifications(actor(),25).stream().noneMatch(x->x.itemId().equals(id))); // not stolen
  admin().update("UPDATE medicuria_operations.notification_jobs SET lease_until=clock_timestamp()-interval '1 second',next_attempt_at=NULL WHERE item_id=?",id);
  assertEquals("lease_lost",assertThrows(WorkflowViolation.class,()->rig.svc.complete(actor(),id,first.leaseId(),
   new DispatchResult.Accepted("late"),"t")).getMessage());                      // expired lease cannot complete
  var second=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  assertNotEquals(first.leaseId(),second.leaseId());
  assertEquals("lease_lost",assertThrows(WorkflowViolation.class,()->rig.svc.complete(actor(),id,first.leaseId(),
   new DispatchResult.Accepted("zombie"),"t")).getMessage());                    // fenced out by the newer lease
  rig.svc.complete(actor(),id,second.leaseId(),new DispatchResult.Accepted("ok-"+id),"t");
  assertEquals("SENT",state(id));
  assertEquals("lease_lost",assertThrows(WorkflowViolation.class,()->rig.svc.complete(actor(),id,second.leaseId(),
   new DispatchResult.Accepted("again"),"t")).getMessage());                    // a lease completes exactly once
 }
 @Test void transientFailuresBackOffThenDeadLetterAndEscalateToHumans(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  admin().update("UPDATE medicuria_operations.notification_jobs SET max_attempts=2 WHERE item_id=?",id);
  var l1=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l1.leaseId(),new DispatchResult.Transient("provider_http_503"),"t");
  assertEquals("RETRYING",state(id));
  assertTrue(admin().queryForObject("SELECT next_attempt_at>clock_timestamp() FROM medicuria_operations.notification_jobs WHERE item_id=?",Boolean.class,id));
  assertTrue(rig.connector.leaseNotifications(actor(),25).stream().noneMatch(x->x.itemId().equals(id))); // backoff honoured
  admin().update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE item_id=?",id);
  var l2=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  assertEquals(2,l2.attempt());
  rig.svc.complete(actor(),id,l2.leaseId(),new DispatchResult.Transient("provider_http_503"),"t");
  assertEquals("DEAD_LETTERED",state(id));
  assertEquals(2,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_attempts WHERE item_id=?",Integer.class,id));
  assertTrue(rig.connector.leaseNotifications(actor(),25).stream().noneMatch(x->x.itemId().equals(id)));  // terminal
  assertTrue(rig.svc.escalateOverdue(actor(),25)>=1);
  assertNotNull(admin().queryForObject("SELECT escalated_at FROM medicuria_operations.notification_jobs WHERE item_id=?",Object.class,id));
  assertEquals("DEAD_LETTERED",state(id));
  assertEquals(0,rig.svc.escalateOverdue(actor(),25));                          // not re-escalated
 }
 @Test void permanentFailureDeadLettersImmediatelyAndMissedAcknowledgementEscalates(){
  ready();var rig=new Rig(null);UUID perm=job("internal"),late=job("internal");
  var ls=rig.connector.leaseNotifications(actor(),25);
  var lp=ls.stream().filter(x->x.itemId().equals(perm)).findFirst().orElseThrow();
  var ll=ls.stream().filter(x->x.itemId().equals(late)).findFirst().orElseThrow();
  rig.svc.complete(actor(),perm,lp.leaseId(),new DispatchResult.Permanent("provider_http_400"),"t");
  assertEquals("DEAD_LETTERED",state(perm));
  rig.svc.complete(actor(),late,ll.leaseId(),new DispatchResult.Accepted("r-"+late),"t");
  rig.svc.applyReceipt(cell,facility,"testdouble","k1",receiptBody("el","r-"+late,"DELIVERED",Instant.now()));
  admin().update("UPDATE medicuria_operations.notification_jobs SET ack_deadline_at=clock_timestamp()-interval '1 minute' WHERE item_id=?",late);
  rig.svc.escalateOverdue(actor(),25);
  assertEquals("ESCALATED",state(late));
  assertEquals("ESCALATED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,late));
  rig.svc.acknowledge(actor(checker,cell,facility),late);                       // a human can still acknowledge
  assertEquals("ACKNOWLEDGED",state(late));
 }
 @Test void unconfirmedSendsAreRetriedAfterReceiptWindow(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("u-"+id),"t");
  assertEquals(0,rig.svc.expireUnconfirmed(actor(),25));
  admin().update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE item_id=?",id);
  assertTrue(rig.svc.expireUnconfirmed(actor(),25)>=1);
  assertEquals("RETRYING",state(id));
 }
 @Test void orchestratorFailsClosedWithoutProviderAndDoesNotBurnAttempts(){
  ready();var rig=new Rig(new NotificationDispatcher.FailClosed());
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}} severity {{severity}}");
  reachable(facility,"staff-1");UUID id=job(cell,facility,"sms","staff-1","tpl-ops");
  var r=rig.svc.dispatchBatch(actor(),25);
  assertTrue(r.deferred()>=1);assertEquals(0,r.sent());
  assertEquals("QUEUED",state(id));
  assertEquals(0,admin().queryForObject("SELECT delivery_attempts FROM medicuria_operations.notification_jobs WHERE item_id=?",Integer.class,id));
  assertEquals("provider_not_configured",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id));
 }
 @Test void orchestratorEnforcesConsentOptOutTemplateAndSensitivityBeforeAnyExternalSend(){
  ready();var rig=new Rig(null);
  List<DispatchRequest> sent=Collections.synchronizedList(new ArrayList<>());
  rig.behaviour=q->{sent.add(q);return new DispatchResult.Accepted("ok-"+q.itemId());};
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}} severity {{severity}}");
  UUID disabledFirst=job(cell,facility,"sms","d-"+UUID.randomUUID(),"tpl-ops");
  rig.svc.dispatchBatch(actor(),25);                                   // sms not enabled for this hospital: refused, nothing sent
  assertEquals("channel_disabled",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,disabledFirst));
  assertTrue(sent.isEmpty());
  rig.svc.putSettings(actor(),true,false,true,false,"en",30,15,0);
  UUID noConsent=job(cell,facility,"sms","nobody-"+UUID.randomUUID(),"tpl-ops");
  String optedOut="staff:"+UUID.randomUUID(),consented="in-"+UUID.randomUUID(),restricted="rs-"+UUID.randomUUID();
  rig.svc.setPreference(actor(),optedOut,"sms",false,false,"ops-alerts","en");
  rig.svc.setPreference(actor(),consented,"sms",true,false,"ops-alerts","en");
  rig.svc.setPreference(actor(),restricted,"sms",true,false,"ops-alerts","en");
  UUID out=job(cell,facility,"sms",optedOut,"tpl-ops");
  UUID good=job(cell,facility,"sms",consented,"tpl-ops");
  UUID noTpl=job(cell,facility,"sms",consented,"tpl-missing");
  UUID sens=job(cell,facility,"sms",restricted,"tpl-ops");
  admin().update("UPDATE medicuria_operations.notification_jobs SET sensitivity='RESTRICTED' WHERE item_id=?",sens);
  rig.svc.dispatchBatch(actor(),25);
  assertEquals("DEAD_LETTERED",state(noConsent));
  assertEquals("no_consent",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,noConsent));
  assertEquals("recipient_opted_out",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,out));
  assertEquals("template_missing",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,noTpl));
  assertEquals("restricted_content_external_denied",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,sens));
  assertEquals("SENT",state(good));
  assertEquals(1,sent.stream().filter(q->q.itemId().equals(good)).count());
  assertTrue(sent.stream().noneMatch(q->Set.of(noConsent,out,noTpl,sens).contains(q.itemId())));
  String body=sent.stream().filter(q->q.itemId().equals(good)).findFirst().orElseThrow().body();
  assertEquals("Ops alert ref "+good.toString().substring(0,4)+"-"+good.toString().substring(4,8)+" severity HIGH",body);
 }
 @Test void portalSmsWithdrawalStopsTheSmsKeepsItInTheInboxAndUnsetMeansAllowed(){
  ready();var rig=new Rig(null);
  List<DispatchRequest> sent=Collections.synchronizedList(new ArrayList<>());
  rig.behaviour=q->{sent.add(q);return new DispatchResult.Accepted("ok-"+q.itemId());};
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}} severity {{severity}}");
  UUID withdrawn=UUID.randomUUID(),unset=UUID.randomUUID(),regiven=UUID.randomUUID();
  for(UUID p:List.of(withdrawn,unset,regiven))reachable(facility,"patient:"+p);
  java.time.OffsetDateTime t0=java.time.OffsetDateTime.parse("2026-12-19T08:00:00Z");
  admin().update("INSERT INTO medicuria_operations.portal_sms_choices(event_id,cell_id,facility_id,subject_ref,given,chosen_at,received_by) VALUES(?,?,?,?,false,?,?)",
   UUID.randomUUID(),cell,facility,withdrawn,t0,maker);
  admin().update("INSERT INTO medicuria_operations.portal_sms_choices(event_id,cell_id,facility_id,subject_ref,given,chosen_at,received_by) VALUES(?,?,?,?,false,?,?)",
   UUID.randomUUID(),cell,facility,regiven,t0,maker);
  admin().update("INSERT INTO medicuria_operations.portal_sms_choices(event_id,cell_id,facility_id,subject_ref,given,chosen_at,received_by) VALUES(?,?,?,?,true,?,?)",
   UUID.randomUUID(),cell,facility,regiven,t0.plusMinutes(5),maker);
  UUID a=job(cell,facility,"sms","patient:"+withdrawn,"tpl-ops"),b=job(cell,facility,"sms","patient:"+unset,"tpl-ops"),c=job(cell,facility,"sms","patient:"+regiven,"tpl-ops");
  rig.svc.dispatchBatch(actor(),25);
  assertEquals("portal_sms_withdrawn",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,a));
  assertNotNull(admin().queryForObject("SELECT local_escalated_at FROM medicuria_operations.notification_jobs WHERE item_id=?",Object.class,a),"kept in the local inbox");
  assertTrue(sent.stream().noneMatch(q->q.itemId().equals(a)));
  assertEquals("SENT",state(b));assertEquals("SENT",state(c));
 }
 @Test void portalSmsChoiceRowsAreAppendOnly(){
  ready();UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.portal_sms_choices(event_id,cell_id,facility_id,subject_ref,given,chosen_at,received_by) VALUES(?,?,?,?,false,clock_timestamp(),?)",
   id,cell,facility,UUID.randomUUID(),maker);
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE medicuria_operations.portal_sms_choices SET given=true WHERE event_id=?",id));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("DELETE FROM medicuria_operations.portal_sms_choices WHERE event_id=?",id));
 }
 @Test void portalSubjectOnlyForPatientUuidRecipients(){
  UUID p=UUID.randomUUID();
  assertEquals(p,NotificationDeliveryService.portalSubject("patient:"+p));
  assertNull(NotificationDeliveryService.portalSubject("patient:+237600000000"));
  assertNull(NotificationDeliveryService.portalSubject("staff:"+p));
 }
 @Test void rateLimitDefersWithoutBurningAttemptsAndDispatcherExceptionsAreTransient(){
  ready();var rig=new Rig(null);
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}}");
  // new rig with recipient limit 1/min
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  JdbcTemplate jdbc=new JdbcTemplate(ds);
  OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
  var svc=new NotificationDeliveryService(store,jdbc,new OperationsConnectorService(store,jdbc),new NotificationDispatcher(){
   public String provider(){return "boom";}
   public DispatchResult dispatch(DispatchRequest r){throw new IllegalStateException("secret-stack-detail");}
  },NotificationRetryPolicy.standard(),new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),100,100,1,ALLOW_ALL_TEST_DOUBLE);
  String rcpt="same-"+UUID.randomUUID();
  reachable(facility,rcpt);UUID a=job(cell,facility,"sms",rcpt,"tpl-ops"),b=job(cell,facility,"sms",rcpt,"tpl-ops");
  var r=svc.dispatchBatch(actor(),25);
  assertEquals(1,r.retried());assertEquals(1,r.deferred());
  UUID limited=state(a).equals("QUEUED")?a:b,failed=limited.equals(a)?b:a;
  assertEquals("RETRYING",state(failed));
  assertEquals("dispatcher_exception",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,failed));
  assertEquals("rate_limited",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,limited));
  assertEquals(0,admin().queryForObject("SELECT delivery_attempts FROM medicuria_operations.notification_jobs WHERE item_id=?",Integer.class,limited));
 }
 /** A separate dispatcher process: its own connection, store, limiter and service. Nothing is shared in memory. */
 private NotificationDeliveryService instance(int provider,int facilityLimit,int recipient,List<UUID> delivered){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  JdbcTemplate jdbc=new JdbcTemplate(ds);
  OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
  return new NotificationDeliveryService(store,jdbc,new OperationsConnectorService(store,jdbc),new NotificationDispatcher(){
   public String provider(){return "testdouble";}
   public DispatchResult dispatch(DispatchRequest r){delivered.add(r.itemId());return new DispatchResult.Accepted("prov-"+r.itemId());}
  },NotificationRetryPolicy.standard(),new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),provider,facilityLimit,recipient,ALLOW_ALL_TEST_DOUBLE);
 }
 /** SMS on for the hospital and consent for the recipient: rate limits apply to external channels only. */
 private void reachable(UUID f,String recipient){
  admin().update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,sms_enabled,push_enabled,default_locale,"+
   "ack_window_minutes,receipt_wait_minutes,updated_by) VALUES(?,?,true,false,true,false,'en',30,15,?) ON CONFLICT DO NOTHING",cell,f,maker);
  admin().update("INSERT INTO medicuria_operations.notification_preferences(cell_id,facility_id,recipient_ref,channel,opted_in,allow_restricted,consent_scope,locale,updated_by) "+
   "VALUES(?,?,?,'sms',true,false,'ops-alerts','en',?) ON CONFLICT DO NOTHING",cell,f,recipient,maker);
 }
 private UUID job(UUID f,String recipient,String severity){
  reachable(f,recipient);UUID id=job(cell,f,"sms",recipient,"tpl-ops");
  admin().update("UPDATE medicuria_operations.items SET fields=jsonb_build_object('severity',?::text) WHERE id=?",severity,id);
  return id;
 }
 /** Keeps a test inside one database minute, so a window rollover cannot change the expected count. */
 private void freshMinute()throws InterruptedException{
  int s=admin().queryForObject("SELECT extract(second from clock_timestamp())::int",Integer.class);
  if(s>35)Thread.sleep((61-s)*1000L);
  admin().update("DELETE FROM medicuria_operations.notification_provider_windows WHERE provider='testdouble'"); // the account is shared with the other tests
 }
 private void nextWindow(){
  admin().execute("ALTER TABLE medicuria_operations.notification_rate_windows DISABLE TRIGGER notification_rate_window_guard");
  try{admin().update("UPDATE medicuria_operations.notification_rate_windows SET window_start=window_start-interval '1 minute' WHERE cell_id=?",cell);}
  finally{admin().execute("ALTER TABLE medicuria_operations.notification_rate_windows ENABLE TRIGGER notification_rate_window_guard");}
 }
 private void due(UUID...ids){for(UUID id:ids)admin().update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=NULL WHERE item_id=?",id);}
 private List<String> actions(UUID id){return admin().queryForList("SELECT action FROM medicuria_operations.audit_events WHERE item_id=? ORDER BY occurred_at,event_id",String.class,id);}

 @Test void twoDispatcherInstancesAndARestartShareOneFacilityLimit()throws Exception{
  ready();activeTemplate(new Rig(null),"tpl-ops","Ops alert ref {{reference}}");
  List<UUID> sent=Collections.synchronizedList(new ArrayList<>());
  for(int i=0;i<30;i++)job(facility,"r-"+UUID.randomUUID(),"HIGH");
  freshMinute(); // only now: on a slow machine the thirty rows alone could use up the minute, and a new minute rightly allows ten more
  var one=instance(100,10,100,sent);var two=instance(100,10,100,sent);
  var pool=Executors.newFixedThreadPool(2);
  try{
   var a=pool.submit(()->one.dispatchBatch(actor(),12));var b=pool.submit(()->two.dispatchBatch(actor(),12));
   assertEquals(10,a.get().sent()+b.get().sent());
   assertEquals(14,a.get().deferred()+b.get().deferred());
  }finally{pool.shutdownNow();}
  assertEquals(0,instance(100,10,100,sent).dispatchBatch(actor(),6).sent());   // restarted process: the window is still used up
  assertEquals(10,sent.size());assertEquals(10,new HashSet<>(sent).size());
  // a different facility in the same cell has its own count
  UUID f2=UUID.randomUUID();var rig=new Rig(null);
  int v=rig.svc.registerTemplate(actor(maker,cell,f2),"tpl-ops","en","Ops alert ref {{reference}}");rig.svc.activateTemplate(actor(checker,cell,f2),"tpl-ops","en",v);
  job(f2,"r-"+UUID.randomUUID(),"HIGH");
  assertEquals(1,instance(100,10,100,sent).dispatchBatch(actor(maker,cell,f2),5).sent());
 }
 @Test void heldMessagesAreRetriedInTheNextWindowWithoutLosingAttempts()throws Exception{
  ready();activeTemplate(new Rig(null),"tpl-ops","Ops alert ref {{reference}}");freshMinute();
  List<UUID> sent=new ArrayList<>();String rcpt="same-"+UUID.randomUUID();
  UUID a=job(facility,rcpt,"HIGH"),b=job(facility,rcpt,"HIGH");
  assertEquals(1,instance(100,100,1,sent).dispatchBatch(actor(),25).deferred());
  UUID held=sent.contains(a)?b:a;
  assertEquals("QUEUED",state(held));
  assertEquals(1,admin().queryForObject("SELECT used FROM medicuria_operations.notification_rate_windows WHERE cell_id=? AND limit_key='facility'",Integer.class,cell)); // the refused message consumed nothing
  assertTrue(admin().queryForObject("SELECT next_attempt_at<=clock_timestamp()+interval '62 seconds' FROM medicuria_operations.notification_jobs WHERE item_id=?",Boolean.class,held));
  due(held);assertEquals(1,instance(100,100,1,sent).dispatchBatch(actor(),25).deferred());  // same window: still held
  nextWindow();due(held);
  assertEquals(1,instance(100,100,1,sent).dispatchBatch(actor(),25).sent());
  assertEquals("SENT",state(held));
  assertEquals(1,admin().queryForObject("SELECT delivery_attempts FROM medicuria_operations.notification_jobs WHERE item_id=?",Integer.class,held));
  assertEquals(List.of("M37_ESCALATION_RATE_HELD","M37_LOCAL_ESCALATION","M37_SENT"),actions(held)); // one audited hold and one local raise, not one per retry
 }
 @Test void escalationsKeepAReservedShareAndAreNeverDroppedSilently()throws Exception{
  ready();var rig=new Rig(null);activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}}");freshMinute();
  List<UUID> sent=new ArrayList<>();var svc=instance(100,10,100,sent);
  for(int i=0;i<15;i++)job(facility,"r-"+UUID.randomUUID(),i%2==0?"LOW":"");
  assertEquals(8,svc.dispatchBatch(actor(),15).sent());                                     // routine traffic stops at 8 of 10
  for(int i=0;i<5;i++)job(facility,"r-"+UUID.randomUUID(),"ROUTINE");                       // older than the escalations below
  UUID critical=job(facility,"r-"+UUID.randomUUID(),"critical"),unknown=job(facility,"r-"+UUID.randomUUID(),"Urgence vitale");
  assertEquals(2,svc.dispatchBatch(actor(),2).sent());                                      // leased ahead of the older routine messages
  assertEquals(Set.of(critical,unknown),new HashSet<>(sent.subList(8,10)));
  UUID third=job(facility,"r-"+UUID.randomUUID(),"CRITICAL");
  assertEquals(1,svc.dispatchBatch(actor(),1).deferred());
  assertEquals("QUEUED",state(third));assertEquals(List.of("M37_ESCALATION_RATE_HELD","M37_LOCAL_ESCALATION"),actions(third));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type='M37_ESCALATION_RATE_HELD'",Integer.class,third));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_attempts WHERE item_id=? AND error_code='rate_limited'",Integer.class,third));
  // the escalation sweep to people does not depend on delivery capacity
  UUID overdue=job(facility,checker.toString(),"HIGH");
  admin().update("UPDATE medicuria_operations.notification_jobs SET state='DELIVERED',delivered_at=clock_timestamp(),ack_deadline_at=clock_timestamp()-interval '1 minute' WHERE item_id=?",overdue);
  assertEquals(1,svc.escalateOverdue(actor(),100));assertEquals("ESCALATED",state(overdue));
  // held past its deadline: a dead letter that the sweep raises, not an endless wait
  admin().update("UPDATE medicuria_operations.notification_jobs SET deliver_by=clock_timestamp()-interval '1 second' WHERE item_id=?",third);due(third);
  assertEquals(1,svc.dispatchBatch(actor(),1).deferred());
  assertEquals("DEAD_LETTERED",state(third));
  assertEquals(1,svc.escalateOverdue(actor(),100));
  assertEquals(List.of("M37_ESCALATION_RATE_HELD","M37_LOCAL_ESCALATION","M37_DEAD_LETTER","M37_DEAD_LETTER_ESCALATED"),actions(third));
  assertTrue(svc.verifyAuditChain(actor(),third));
 }
 @Test void internalMessagesAndCriticalEscalationNeedNoProviderSmsEmailOrInternet(){
  ready();var rig=new Rig(new NotificationDispatcher.FailClosed());
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}}");
  UUID inbox=jobFor(checker),nobody=job("internal");
  assertEquals(1,rig.svc.dispatchBatch(actor(),25).sent());
  assertEquals("DELIVERED",state(inbox));assertEquals("DEAD_LETTERED",state(nobody));            // nobody could open it: refused, not "delivered"
  assertEquals("local-inbox",admin().queryForObject("SELECT provider FROM medicuria_operations.notification_attempts WHERE item_id=?",String.class,inbox));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_rate_windows WHERE cell_id=?",Integer.class,cell));
  assertEquals(List.of("M37_DELIVERED_LOCAL"),actions(inbox));assertTrue(rig.svc.verifyAuditChain(actor(),inbox));
  rig.svc.acknowledge(actor(checker,cell,facility),inbox);assertEquals("ACKNOWLEDGED",state(inbox));
  // no provider: the urgent SMS stays queued and is raised to people at once; the routine one is not
  UUID urgent=job(facility,"staff:"+checker,"CRITICAL"),routine=job(facility,"staff:"+checker,"LOW");
  assertEquals(2,rig.svc.dispatchBatch(actor(),25).deferred());
  assertEquals("QUEUED",state(urgent));assertEquals(List.of("M37_LOCAL_ESCALATION"),actions(urgent));assertEquals(List.of(),actions(routine));
  var accountable=new OperationWorkflow.Actor(UUID.randomUUID(),cell,facility,Set.of("m37:acknowledge"));
  var own=new OperationWorkflow.Actor(checker,cell,facility,Set.of("m37:inbox"));
  var other=new OperationWorkflow.Actor(UUID.randomUUID(),cell,facility,Set.of("m37:inbox"));
  Function<OperationWorkflow.Actor,List<Object>> seen=x->rig.svc.inbox(x,null,null,50).stream().map(m->m.get("item_id")).toList();
  assertTrue(seen.apply(accountable).contains(urgent));assertFalse(seen.apply(accountable).contains(routine));
  assertTrue(seen.apply(own).contains(urgent));assertEquals(List.of(),seen.apply(other));
  assertEquals(List.of(urgent),rig.svc.inbox(own,null,null,1,urgent).stream().map(row->row.get("item_id")).toList());
  assertTrue(rig.svc.inbox(other,null,null,1,urgent).isEmpty());
  assertTrue(rig.svc.inbox(accountable,null,null,1,routine).isEmpty());
  var otherFacility=new OperationWorkflow.Actor(own.actor(),cell,UUID.randomUUID(),Set.of("m37:inbox"));
  assertTrue(rig.svc.inbox(otherFacility,null,null,1,urgent).isEmpty());
  assertThrows(WorkflowViolation.class,()->rig.svc.acknowledge(other,urgent));
  assertThrows(WorkflowViolation.class,()->rig.svc.acknowledge(accountable,routine));
  // no dispatcher running at all: the sweep needs the database only
  UUID silent=job(facility,"staff:"+checker,"HIGH");
  assertEquals(1,rig.svc.escalateOverdue(actor(),25));                                             // the refused internal message
  admin().update("UPDATE medicuria_operations.notification_jobs SET created_at=created_at-interval '31 minutes' WHERE item_id IN(?,?)",silent,routine);
  assertEquals(1,rig.svc.escalateOverdue(actor(),25));assertEquals(0,rig.svc.escalateOverdue(actor(),25));
  assertEquals("QUEUED",state(silent));                                                            // raised, never reported as delivered
  rig.svc.acknowledge(accountable,urgent);rig.svc.acknowledge(own,silent);
  assertEquals("ACKNOWLEDGED",state(urgent));assertEquals("ACKNOWLEDGED",state(silent));
  assertFalse(seen.apply(accountable).contains(urgent));assertTrue(rig.svc.verifyAuditChain(actor(),urgent));
 }
 @Test void oneProviderAccountIsSharedByFacilitiesAndProcessesWithAllocations()throws Exception{
  ready();UUID f2=UUID.randomUUID();List<UUID> sent=Collections.synchronizedList(new ArrayList<>());
  for(UUID f:List.of(facility,f2)){var rig=new Rig(null);int v=rig.svc.registerTemplate(actor(maker,cell,f),"tpl-ops","en","Ops alert ref {{reference}}");rig.svc.activateTemplate(actor(checker,cell,f),"tpl-ops","en",v);}
  for(int i=0;i<20;i++){job(facility,"r-"+UUID.randomUUID(),"HIGH");job(f2,"r-"+UUID.randomUUID(),"HIGH");}
  freshMinute(); // after the rows, for the same reason as above
  var one=instance(10,100,100,sent);var two=instance(10,100,100,sent);
  var pool=Executors.newFixedThreadPool(2);
  try{
   var a=pool.submit(()->one.dispatchBatch(actor(),15));var b=pool.submit(()->two.dispatchBatch(actor(maker,cell,f2),15));
   assertEquals(10,a.get().sent()+b.get().sent());                                                // two processes, two facilities, one account
  }finally{pool.shutdownNow();}
  // allocation: the facility keeps 6 of 10; the other cannot be promised more than the rest
  var one6=instance(10,100,100,sent);
  long others=one6.getAllocation(actor()).allocatedElsewhere();assertEquals(0,others);
  assertEquals(1,one6.putAllocation(actor(),6,0));
  assertEquals("stale_revision",assertThrows(WorkflowViolation.class,()->one6.putAllocation(actor(),5,0)).getMessage());
  assertEquals("allocation_exceeds_account",assertThrows(WorkflowViolation.class,()->one6.putAllocation(actor(maker,cell,f2),5,0)).getMessage());
  assertThrows(WorkflowViolation.class,()->one6.putAllocation(new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:deliver")),5,1));
  assertEquals(6,one6.getAllocation(actor(maker,cell,f2)).allocatedElsewhere());assertNull(one6.getAllocation(actor(maker,cell,f2)).perMinute());
  nextWindow();freshMinute();
  for(UUID f:List.of(facility,f2))admin().update("DELETE FROM medicuria_operations.notification_jobs WHERE facility_id=? AND state<>'SENT'",f);
  for(int i=0;i<9;i++){job(f2,"r-"+UUID.randomUUID(),"HIGH");job(facility,"r-"+UUID.randomUUID(),"LOW");}
  assertEquals(4,one6.dispatchBatch(actor(maker,cell,f2),9).sent());                               // unallocated remainder only
  assertEquals(4,one6.dispatchBatch(actor(),9).sent());                                            // routine stops at 80 percent of 6
  for(int i=0;i<3;i++)job(facility,"r-"+UUID.randomUUID(),"CRITICAL");
  assertEquals(2,one6.dispatchBatch(actor(),3).sent());                                            // urgent messages use the kept share, never more than 6
  assertEquals(10,admin().queryForObject("SELECT used FROM medicuria_operations.notification_provider_windows WHERE provider='testdouble'",Integer.class));
  var rt=runtime();
  assertThrows(DataAccessException.class,()->rt.queryForList("SELECT * FROM medicuria_operations.notification_provider_windows"));
  assertThrows(DataAccessException.class,()->rt.queryForObject("SELECT medicuria_operations.take_notification_provider_permit('testdouble',10,20,true)",Boolean.class)); // no facility
  assertEquals(0,rt.queryForObject("SELECT count(*) FROM medicuria_operations.notification_provider_allocations",Integer.class));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_allocation_history WHERE cell_id=?",Integer.class,cell));
  admin().update("DELETE FROM medicuria_operations.notification_provider_allocations WHERE cell_id=?",cell);
 }
 @Test void theAdministratorSetsLimitsUrgentShareAndRoutineSeveritiesWithoutARestart()throws Exception{
  ready();activeTemplate(new Rig(null),"tpl-ops","Ops alert ref {{reference}}");var svc=instance(1000,100,100,new ArrayList<>());
  assertEquals(0,svc.getLimits(actor()).revision());assertEquals(20,svc.getLimits(actor()).reservePercent());
  assertEquals("invalid_settings",assertThrows(WorkflowViolation.class,()->svc.putLimits(actor(),10,6,20,List.of("CRITICAL"),0)).getMessage());
  assertEquals("invalid_settings",assertThrows(WorkflowViolation.class,()->svc.putLimits(actor(),10,6,4,List.of("LOW"),0)).getMessage());
  assertThrows(WorkflowViolation.class,()->svc.putLimits(new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:deliver")),10,6,20,List.of("LOW"),0));
  assertEquals(1,svc.putLimits(actor(),10,6,50,List.of("low","HIGH"),0));
  assertEquals("stale_revision",assertThrows(WorkflowViolation.class,()->svc.putLimits(actor(),10,6,20,List.of("LOW"),0)).getMessage());
  freshMinute();for(int i=0;i<9;i++)job(facility,"r-"+UUID.randomUUID(),"HIGH");
  assertEquals(5,svc.dispatchBatch(actor(),9).sent());                                             // HIGH is routine here, so it stops at 50 percent of 10
  for(int i=0;i<9;i++)job(facility,"r-"+UUID.randomUUID(),"MEDIUM");
  assertEquals(5,svc.dispatchBatch(actor(),9).sent());                                             // MEDIUM is not on the routine list, so it is urgent
  assertEquals(0,svc.getLimits(actor(maker,cell,UUID.randomUUID())).revision());
  assertThrows(DataAccessException.class,()->runtime().update("UPDATE medicuria_operations.notification_limit_settings SET reserve_percent=5"));
 }
 @Test void runtimeRoleCannotResetOrReadAnotherFacilitysRateWindow()throws Exception{
  ready();activeTemplate(new Rig(null),"tpl-ops","Ops alert ref {{reference}}");freshMinute();
  job(facility,"r-"+UUID.randomUUID(),"HIGH");assertEquals(1,instance(10,10,10,new ArrayList<>()).dispatchBatch(actor(),5).sent());
  var rt=runtime();
  assertEquals(0,rt.queryForObject("SELECT count(*) FROM medicuria_operations.notification_rate_windows",Integer.class));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_operations.notification_rate_windows"));
  var ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var j=new JdbcTemplate(ds);var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(ds));
  for(UUID f:List.of(facility,UUID.randomUUID()))tx.execute(x->{
   j.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());j.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,f.toString());
   assertEquals(f.equals(facility)?3:0,j.queryForObject("SELECT count(*) FROM medicuria_operations.notification_rate_windows",Integer.class));
   if(f.equals(facility))assertThrows(DataAccessException.class,()->j.update("UPDATE medicuria_operations.notification_rate_windows SET window_start=window_start-interval '1 minute'"));
   x.setRollbackOnly();return 1;});
 }
 @Test void templateMakerCheckerAndVersioning(){
  ready();var rig=new Rig(null);String ref="tpl-"+UUID.randomUUID();
  int v1=rig.svc.registerTemplate(actor(maker,cell,facility),ref,"fr","Alerte réf {{reference}}");
  assertEquals("maker_checker_required",assertThrows(WorkflowViolation.class,()->rig.svc.activateTemplate(actor(maker,cell,facility),ref,"fr",v1)).getMessage());
  rig.svc.activateTemplate(actor(checker,cell,facility),ref,"fr",v1);
  assertEquals(checker,admin().queryForObject("SELECT activated_by FROM medicuria_operations.notification_templates WHERE template_ref=? AND version=?",UUID.class,ref,v1));
  int v2=rig.svc.registerTemplate(actor(maker,cell,facility),ref,"fr","Alerte v2 réf {{reference}}");
  // V1670: the database refuses it too, without a name, with the author's name, and when the author is changed
  for(String set:List.of("active=true","active=true,activated_by=created_by","created_by=gen_random_uuid()"))
   assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.notification_templates SET "+set+" WHERE template_ref=? AND version=?",ref,v2),set);
  assertEquals(v1+1,v2);
  rig.svc.activateTemplate(actor(checker,cell,facility),ref,"fr",v2);
  assertEquals(List.of(v2),admin().queryForList("SELECT version FROM medicuria_operations.notification_templates WHERE template_ref=? AND active",Integer.class,ref));
  assertThrows(WorkflowViolation.class,()->rig.svc.registerTemplate(actor(),ref,"fr","Patient {{patientName}} diagnosis"));
  // the list says which version is sent, which is older and which waits, and who wrote it
  int v3=rig.svc.registerTemplate(actor(maker,cell,facility),ref,"fr","Alerte v3 réf {{reference}}");
  var rows=rig.svc.listTemplates(actor(maker,cell,facility)).stream().filter(r->ref.equals(r.templateRef())).toList();
  assertEquals(Map.of(v1,"EARLIER",v2,"ACTIVE",v3,"WAITING"),rows.stream().collect(java.util.stream.Collectors.toMap(NotificationDeliveryService.TemplateRow::version,NotificationDeliveryService.TemplateRow::state)));
  assertTrue(rows.stream().allMatch(r->r.mine()&&!r.mayActivate()),"the author waits for another person");
  assertTrue(rig.svc.listTemplates(actor(checker,cell,facility)).stream().filter(r->ref.equals(r.templateRef())).allMatch(NotificationDeliveryService.TemplateRow::mayActivate));
  assertTrue(rig.svc.listTemplates(actor(checker,cell,facility)).stream().filter(r->ref.equals(r.templateRef())).noneMatch(NotificationDeliveryService.TemplateRow::mine));
  assertTrue(rig.svc.listTemplates(actor(maker,cell,UUID.randomUUID())).stream().noneMatch(r->ref.equals(r.templateRef())));
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->rig.svc.listTemplates(new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:inbox")))).getMessage());
 }
 /** V1674: the author puts the text in use where the hospital chose it; the stamp and the audit say so. */
 @Test void theAuthorPutsATextInUseWhereTheHospitalChoseIt(){
  ready();var rig=new Rig(null);String ref="tpl-"+UUID.randomUUID();UUID own=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29','message_texts_need_second_person','0'::jsonb,?)",cell,own,checker);
  int v=rig.svc.registerTemplate(actor(maker,cell,own),ref,"fr","Alerte réf {{reference}}");
  assertTrue(rig.svc.listTemplates(actor(maker,cell,own)).stream().filter(r->ref.equals(r.templateRef())).allMatch(r->r.mine()&&r.mayActivate()),"the page offers it");
  rig.svc.activateTemplate(actor(maker,cell,own),ref,"fr",v);
  assertEquals(true,admin().queryForObject("SELECT active AND single_person_allowed AND activated_by=created_by FROM medicuria_operations.notification_templates WHERE template_ref=?",Boolean.class,ref));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_settings_audit WHERE facility_id=? AND event='M37_DECIDED_WITHOUT_SECOND_PERSON' AND actor_id=?",Integer.class,own,maker));
 }
 /** The hospital's language of messages applies when the sender names none; a text that exists in the other language only is still sent. */
 @Test void aMessageWithoutALanguageFollowsTheHospital(){
  ready();var rig=new Rig(null);UUID own=UUID.randomUUID();var a=new OperationWorkflow.Actor(maker,cell,own,Set.of("m37:create","m37:deliver","m37:approve"));
  java.util.function.Function<String,UUID> send=l->rig.svc.compose(a,UUID.randomUUID(),checker.toString(),"Title","Body","MEDIUM",l).id();
  java.util.function.Function<UUID,String> language=id->admin().queryForObject("SELECT locale FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id);
  assertEquals("en",language.apply(send.apply(null)),"no choice: as before");
  admin().update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,revision,updated_by) "+
   "VALUES(?,?,true,false,false,false,'fr',30,15,1,?)",cell,own,maker);
  assertEquals("fr",language.apply(send.apply(null)));assertEquals("en",language.apply(send.apply("en")));
  int v=rig.svc.registerTemplate(actor(maker,cell,own),"tpl-ops","en","Ops alert ref {{reference}}");rig.svc.activateTemplate(actor(checker,cell,own),"tpl-ops","en",v);
  UUID id=job(cell,own,"internal",checker.toString(),"tpl-ops");admin().update("UPDATE medicuria_operations.notification_jobs SET locale='fr' WHERE item_id=?",id);
  rig.svc.dispatchBatch(actor(maker,cell,own),25);
  assertNotEquals("template_missing",errCode(id));
 }
 @Test void rlsHidesOtherFacilitiesAndRuntimeRoleCannotRewriteEvidence(){
  ready();var rig=new Rig(null);
  UUID otherFacility=UUID.randomUUID();
  UUID mine=job("internal"),theirs=job(cell,otherFacility,"internal","other","tpl-ops");
  assertTrue(rig.svc.queue(actor(),null,null,null,100).stream().anyMatch(m->mine.equals(m.get("item_id"))));
  assertTrue(rig.svc.queue(actor(),null,null,null,100).stream().noneMatch(m->theirs.equals(m.get("item_id"))));
  var other=actor(UUID.randomUUID(),cell,otherFacility);
  assertTrue(rig.svc.queue(other,null,null,null,100).stream().noneMatch(m->mine.equals(m.get("item_id"))));
  assertTrue(rig.svc.attempts(other,mine,10).isEmpty());
  assertThrows(WorkflowViolation.class,()->rig.svc.acknowledge(other,mine));               // IDOR: wrong facility
  JdbcTemplate rt=runtime();                                                              // no scope set at all
  for(String t:List.of("notification_jobs","notification_attempts","notification_receipts","notification_preferences","notification_templates"))
   assertEquals(0,rt.queryForObject("SELECT count(*) FROM medicuria_operations."+t,Integer.class),t);
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(mine)).findFirst().orElseThrow();
  rig.svc.complete(actor(),mine,l.leaseId(),new DispatchResult.Accepted("rls-"+mine),"t");
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_operations.notification_attempts SET outcome='ACCEPTED'"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_operations.notification_receipts"));
  assertEquals(Boolean.TRUE,admin().queryForObject("SELECT bool_and(relforcerowsecurity) FROM pg_class WHERE relnamespace='medicuria_operations'::regnamespace AND relname IN "+
   "('notification_attempts','notification_receipts','notification_preferences','notification_templates')",Boolean.class));
 }
 @Test void queuePaginationIsBoundedKeysetAndValidated(){
  ready();var rig=new Rig(null);
  for(int i=0;i<5;i++)job("internal");
  var page1=rig.svc.queue(actor(),"QUEUED",null,null,2);
  assertEquals(2,page1.size());
  var last=page1.getLast();
  var page2=rig.svc.queue(actor(),"QUEUED",((java.sql.Timestamp)last.get("created_at")).toInstant().toString(),(UUID)last.get("item_id"),2);
  assertFalse(page2.isEmpty());
  assertTrue(page2.stream().noneMatch(m->page1.stream().anyMatch(p->p.get("item_id").equals(m.get("item_id")))));
  assertThrows(WorkflowViolation.class,()->rig.svc.queue(actor(),null,null,null,1000));
  assertThrows(WorkflowViolation.class,()->rig.svc.queue(actor(),"DROP TABLE",null,null,10));
  assertThrows(WorkflowViolation.class,()->rig.svc.queue(actor(),null,"2026-01-01T00:00:00Z",null,10));
  var noGrant=new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:acknowledge"));
  assertThrows(WorkflowViolation.class,()->rig.svc.queue(noGrant,null,null,null,10));
  assertThrows(WorkflowViolation.class,()->rig.svc.escalateOverdue(noGrant,10));
 }
 @Test void concurrentWorkersNeverLeaseTheSameJobTwice() throws Exception{
  ready();var rig=new Rig(null);
  Set<UUID> mine=new HashSet<>();for(int i=0;i<12;i++)mine.add(job("internal"));
  ExecutorService pool=Executors.newFixedThreadPool(6);
  List<Future<List<UUID>>> fs=new ArrayList<>();
  for(int i=0;i<6;i++)fs.add(pool.submit(()->rig.connector.leaseNotifications(actor(),25).stream().map(x->x.itemId()).toList()));
  List<UUID> all=new ArrayList<>();for(var f:fs)all.addAll(f.get(60,TimeUnit.SECONDS));
  pool.shutdown();
  assertEquals(all.size(),new HashSet<>(all).size(),"a job was leased twice");
  assertTrue(new HashSet<>(all).containsAll(mine));
 }

 @Test void auditChainDetectsTamperingAndOutboxPublishesAtLeastOnceInOrder(){
  ready();var rig=new Rig(null);UUID id=jobFor(checker);
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("c-"+id),"t");
  rig.svc.applyReceipt(cell,facility,"testdouble","k1",receiptBody("ec","c-"+id,"DELIVERED",Instant.now()));
  rig.svc.acknowledge(actor(checker,cell,facility),id);
  assertTrue(rig.svc.verifyAuditChain(actor(),id));
  assertEquals(3,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_audit_chain WHERE item_id=?",Integer.class,id));
  // outbox: failing sink publishes nothing and keeps rows; working sink drains in order exactly once
  assertEquals(0,rig.svc.publishOutbox(actor(),50,(e,t,p)->{throw new IllegalStateException("down");}));
  List<String> seen=new ArrayList<>();
  int n=rig.svc.publishOutbox(actor(),50,(e,t,p)->seen.add(t));
  assertTrue(n>=3);assertEquals(0,rig.svc.publishOutbox(actor(),50,(e,t,p)->seen.add(t)));
  assertTrue(seen.containsAll(List.of("M37_SENT","M37_DELIVERED","M37_ACKNOWLEDGED")));
  assertThrows(WorkflowViolation.class,()->rig.svc.publishOutbox(new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:deliver")),5,(e,t,p)->{}));
  // tamper with history as a privileged operator: verification must fail
  admin().update("UPDATE medicuria_operations.audit_events SET to_status='DELIVERED' WHERE item_id=? AND action='M37_SENT'",id);
  assertFalse(rig.svc.verifyAuditChain(actor(),id));
 }
 @Test void hardDeadlineDeadLettersInsteadOfRetrying(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  admin().update("UPDATE medicuria_operations.notification_jobs SET deliver_by=clock_timestamp()-interval '1 second' WHERE item_id=?",id);
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Transient("provider_http_503"),"t");
  assertEquals("DEAD_LETTERED",state(id));
  assertEquals("deadline_exceeded",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id));
 }
 @Test void callbackHttpLayerAcceptsOnlyValidSignedBodiesBoundToThePath() throws Exception{
  ready();var rig=new Rig(null);UUID id=job("internal");
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("h-"+id),"t");
  byte[] key="0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8);
  var verifier=new ProviderSignature(Map.of("k1",key),Duration.ofMinutes(5));
  var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(
   new NotificationDeliveryApi(null,rig.svc,new ProviderSignatures(Optional.of(verifier)))).build();
  var off=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(
   new NotificationDeliveryApi(null,rig.svc,new ProviderSignatures(Optional.empty()))).build();
  byte[] body=receiptBody("eh1","h-"+id,"DELIVERED",Instant.now());
  long ts=Instant.now().getEpochSecond();
  String sig=ProviderSignature.sign(key,"testdouble",cell,facility,ts,body);
  String url="/api/v1/operations/provider-callbacks/M37/testdouble/"+cell+"/"+facility;
  java.util.function.BiFunction<String,byte[],org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder> req=(u,b)->
   org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(u).content(b).contentType("application/json")
    .header("X-Medicuria-Key-Id","k1").header("X-Medicuria-Timestamp",Long.toString(ts)).header("X-Medicuria-Signature",sig);
  var st=org.springframework.test.web.servlet.result.MockMvcResultMatchers.status();
  mvc.perform(req.apply("/api/v1/operations/provider-callbacks/M37/testdouble/"+cell+"/"+UUID.randomUUID(),body)).andExpect(st.isUnauthorized());
  mvc.perform(req.apply(url,"{\"tampered\":1}".getBytes())).andExpect(st.isUnauthorized());
  off.perform(req.apply(url,body)).andExpect(st.isUnauthorized());                        // no keys configured: fail closed
  mvc.perform(req.apply(url,new byte[ProviderSignature.MAX_BODY+1])).andExpect(st.isUnauthorized());
  mvc.perform(req.apply(url,body).header("X-Medicuria-Timestamp",Long.toString(ts-7200))).andExpect(st.isUnauthorized());
  assertEquals("SENT",state(id));
  mvc.perform(req.apply(url,body)).andExpect(st.isOk())
   .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.status").value("APPLIED"));
  assertEquals("DELIVERED",state(id));
  mvc.perform(req.apply(url,body)).andExpect(st.isOk())
   .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.status").value("DUPLICATE"));
 }

 private List<String> settingsAudit(){return admin().queryForList("SELECT event||' '||revision||' '||actor_id FROM medicuria_operations.notification_settings_audit WHERE cell_id=? ORDER BY occurred_at,audit_id",String.class,cell);}
 @Test void everySettingsChangeLeavesOneCentralAuditRowAndARefusalOrRollbackLeavesNone(){
  ready();var svc=instance(10,100,100,new ArrayList<>());var plain=new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:deliver"));
  assertThrows(WorkflowViolation.class,()->svc.putSettings(plain,true,true,false,false,"fr",45,20,0));
  assertThrows(WorkflowViolation.class,()->svc.putSettings(actor(),true,true,false,false,"de",45,20,0));
  assertThrows(WorkflowViolation.class,()->svc.putLimits(actor(),10,6,4,List.of("LOW"),0));
  assertThrows(WorkflowViolation.class,()->svc.putAllocation(plain,1,0));
  assertEquals(List.of(),settingsAudit());
  svc.putSettings(actor(),true,true,false,false,"fr",45,20,0);svc.putSettings(actor(checker,cell,facility),true,false,false,false,"fr",45,20,1);
  assertThrows(WorkflowViolation.class,()->svc.putSettings(actor(),true,true,true,false,"fr",45,20,1));          // stale revision
  svc.putLimits(actor(),10,6,50,List.of("LOW"),0);svc.putAllocation(actor(),1,0);
  var want=List.of("M37_SETTINGS_CHANGED 1 "+maker,"M37_SETTINGS_CHANGED 2 "+checker,"M37_LIMITS_CHANGED 1 "+maker,"M37_ALLOCATION_CHANGED 1 "+maker);
  assertEquals(want,settingsAudit());
  assertEquals("false",admin().queryForObject("SELECT settings->>'email_enabled' FROM medicuria_operations.notification_settings_audit WHERE cell_id=? AND revision=2",String.class,cell));
  var ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var rt=new JdbcTemplate(ds);var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(ds));
  Function<UUID,Integer> seen=f->{rt.queryForObject("SELECT set_config('medicuria.cell',?,true)||set_config('medicuria.facility',?,true)",String.class,cell.toString(),f.toString());
   return rt.queryForObject("SELECT count(*) FROM medicuria_operations.notification_settings_audit",Integer.class);};
  tx.executeWithoutResult(t->{
   assertEquals(4,seen.apply(facility));
   rt.update("UPDATE medicuria_operations.notification_settings SET sms_enabled=true,revision=revision+1");
   assertEquals(5,seen.apply(facility));t.setRollbackOnly();
  });
  assertEquals(want,settingsAudit());
  tx.executeWithoutResult(t->assertEquals(0,seen.apply(UUID.randomUUID())));
  for(String sql:List.of("UPDATE medicuria_operations.notification_settings_audit SET revision=9","DELETE FROM medicuria_operations.notification_settings_audit")){
   assertThrows(DataAccessException.class,()->runtime().update(sql));assertThrows(DataAccessException.class,()->admin().update(sql));}
  admin().update("DELETE FROM medicuria_operations.notification_provider_allocations WHERE cell_id=?",cell);
 }
 @Test void theScheduledSweepRaisesOverdueMessagesOfEveryFacilityOnce(){
  ready();var rig=new Rig(null);UUID f2=UUID.randomUUID();
  UUID one=jobFor(checker),two=job(cell,f2,"internal",checker.toString(),"tpl-ops"),early=jobFor(checker);
  admin().update("UPDATE medicuria_operations.notification_jobs SET state='DELIVERED',delivered_at=clock_timestamp(),ack_deadline_at=clock_timestamp()-interval '1 minute' WHERE item_id IN(?,?)",one,two);
  admin().update("UPDATE medicuria_operations.notification_jobs SET state='DELIVERED',delivered_at=clock_timestamp(),ack_deadline_at=clock_timestamp()+interval '1 hour' WHERE item_id=?",early);
  var worker=new NotificationSweepWorker(rig.svc,runtime(),60000);
  assertTrue(worker.runOnce()>=2);worker.runOnce();
  assertEquals("ESCALATED",state(one));assertEquals("ESCALATED",state(two));assertEquals("DELIVERED",state(early));
  assertEquals(List.of("M37_ESCALATED"),actions(one));assertEquals(List.of("M37_ESCALATED"),actions(two));
  assertEquals(NotificationSweepWorker.SWEEP_PRINCIPAL,admin().queryForObject("SELECT actor_id FROM medicuria_operations.audit_events WHERE item_id=?",UUID.class,one));
 }
 @Test void queuedMessagesAreDeliveredWithoutAPerson(){
  ready();var rig=new Rig(null);activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}} severity {{severity}}");
  UUID one=jobFor(checker),two=jobFor(checker),noTemplate=job(cell,facility,"internal",checker.toString(),"tpl-absent");
  var worker=new NotificationDispatchWorker(rig.svc,runtime(),10000);
  assertTrue(worker.runOnce()>=2);
  assertEquals("DELIVERED",state(one));assertEquals("DELIVERED",state(two));
  assertNotEquals("DELIVERED",state(noTemplate),"a message without an active template is refused exactly as the dispatch button refuses it");
  assertTrue(admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND actor_id=?",Integer.class,one,NotificationDispatchWorker.DISPATCH_PRINCIPAL)>0,"the delivery is recorded under the worker");
  assertEquals(0,worker.runOnce(),"nothing is delivered twice");
 }
 @Test void hospitalSettingsAreRevisionedAdminOnlyAndFailClosedByDefault(){
  ready();var rig=new Rig(null);
  var d=rig.svc.getSettings(actor());
  assertTrue(d.internal());assertFalse(d.email());assertFalse(d.sms());assertFalse(d.push());assertEquals(0,d.revision());
  assertEquals(1,rig.svc.putSettings(actor(),true,true,false,false,"fr",45,20,0));
  assertEquals("stale_revision",assertThrows(WorkflowViolation.class,()->rig.svc.putSettings(actor(),true,false,false,false,"en",30,15,0)).getMessage());
  assertEquals(2,rig.svc.putSettings(actor(),true,true,false,false,"fr",45,20,1));
  assertThrows(WorkflowViolation.class,()->rig.svc.putSettings(actor(),true,true,false,false,"de",45,20,2));
  assertThrows(WorkflowViolation.class,()->rig.svc.putSettings(actor(),true,true,false,false,"en",0,20,2));
  assertThrows(WorkflowViolation.class,()->rig.svc.putSettings(new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:deliver")),true,true,false,false,"en",30,15,2));
  assertEquals(45,rig.svc.getSettings(actor()).ack());
  assertEquals(0,rig.svc.getSettings(actor(UUID.randomUUID(),cell,UUID.randomUUID())).revision());   // other facility unaffected
  UUID id=jobFor(checker);                                                     // ack window now drives ack_deadline_at
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Accepted("s-"+id),"t");
  rig.svc.applyReceipt(cell,facility,"testdouble","k1",receiptBody("es","s-"+id,"DELIVERED",Instant.now()));
  long mins=admin().queryForObject("SELECT round(extract(epoch FROM ack_deadline_at-delivered_at)/60)::bigint FROM medicuria_operations.notification_jobs WHERE item_id=?",Long.class,id);
  assertEquals(45,mins);
 }
 @Test void deadLetterRedriveNeedsPermissionReasonAndIsAuditedAndReChecked(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  rig.svc.complete(actor(),id,l.leaseId(),new DispatchResult.Permanent("provider_http_400"),"t");
  assertEquals("DEAD_LETTERED",state(id));
  var noPerm=new OperationWorkflow.Actor(maker,cell,facility,Set.of("m37:deliver","m37:retry"));
  assertThrows(WorkflowViolation.class,()->rig.svc.redrive(noPerm,id,"provider fixed their endpoint"));
  assertEquals("reason_required",assertThrows(WorkflowViolation.class,()->rig.svc.redrive(actor(),id,"short")).getMessage());
  assertThrows(WorkflowViolation.class,()->rig.svc.redrive(actor(UUID.randomUUID(),cell,UUID.randomUUID()),id,"cross facility attempt"));
  choose("message_resend_hours",48);
  rig.svc.redrive(actor(),id,"provider fixed their endpoint");
  assertEquals("QUEUED",state(id));
  assertEquals(48,admin().queryForObject("SELECT round(extract(epoch FROM deliver_by-clock_timestamp())/3600)::int FROM medicuria_operations.notification_jobs WHERE item_id=?",Integer.class,id),"the hours the hospital chose");
  assertEquals(0,admin().queryForObject("SELECT delivery_attempts FROM medicuria_operations.notification_jobs WHERE item_id=?",Integer.class,id));
  assertEquals("provider_http_400",admin().queryForObject("SELECT previous_error_code FROM medicuria_operations.notification_redrives WHERE item_id=?",String.class,id));
  assertEquals("QUEUED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,id));
  assertEquals("not_dead_lettered",assertThrows(WorkflowViolation.class,()->rig.svc.redrive(actor(),id,"second redrive attempt")).getMessage());
  assertTrue(rig.svc.verifyAuditChain(actor(),id));
  var again=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst();
  assertTrue(again.isPresent());                                               // dispatchable again, with consent/template checks re-run at dispatch
 }
 private void choose(String key,int value){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29',?,?::jsonb,?)",cell,facility,key,String.valueOf(value),maker);
 }
 @Test void schedulingDefersDeliveryAndRejectsPastFarOrLeasedJobs(){
  ready();var rig=new Rig(null);UUID id=job("internal");
  assertThrows(WorkflowViolation.class,()->rig.svc.schedule(actor(),id,Instant.now().minusSeconds(5)));
  assertThrows(WorkflowViolation.class,()->rig.svc.schedule(actor(),id,Instant.now().plus(Duration.ofDays(31))));
  choose("message_plan_ahead_days",60);
  rig.svc.schedule(actor(),id,Instant.now().plus(Duration.ofDays(31)));                                    // the hospital allows 60 days
  assertThrows(WorkflowViolation.class,()->rig.svc.schedule(actor(),id,Instant.now().plus(Duration.ofDays(61))));
  rig.svc.schedule(actor(),id,Instant.now().plus(Duration.ofHours(2)));
  assertTrue(rig.connector.leaseNotifications(actor(),25).stream().noneMatch(x->x.itemId().equals(id)));   // not due yet
  admin().update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE item_id=?",id);
  var l=rig.connector.leaseNotifications(actor(),25).stream().filter(x->x.itemId().equals(id)).findFirst().orElseThrow();
  assertEquals("not_schedulable",assertThrows(WorkflowViolation.class,()->rig.svc.schedule(actor(),id,Instant.now().plusSeconds(600))).getMessage());
  assertNotNull(l);
 }

 private void roster(UUID c,UUID f,UUID who,boolean active,Instant validUntil){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,"+
   "shift_from,shift_until,valid_until,approved_by,source_ref) VALUES(?,?,?,1,ARRAY['m37:acknowledge'],?,?,?,?,?,'roster-test')",
   c,f,who,active,java.sql.Timestamp.from(Instant.now().minusSeconds(7200)),java.sql.Timestamp.from(Instant.now().minusSeconds(3600)),
   java.sql.Timestamp.from(validUntil),UUID.randomUUID());
 }
 private String errCode(UUID id){return admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id);}
 @Test void externalDeliveryRequiresAuthorizedRecipientAndFailsClosed(){
  ready();
  var rig=new Rig(null,j->new RecipientDirectory.Scoped(j,(sc,ref,ch)->"ok-contact".equals(ref)&&sc.cell().equals(cell)&&"sms".equals(ch)));
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}}");
  admin().update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,revision,updated_by) "+
   "VALUES(?,?,true,true,true,true,'en',15,15,1,?) ON CONFLICT(cell_id,facility_id) DO UPDATE SET sms_enabled=true,email_enabled=true",cell,facility,maker);
  UUID rostered=UUID.randomUUID(),expired=UUID.randomUUID(),inactive=UUID.randomUUID(),otherFacility=UUID.randomUUID();
  roster(cell,facility,rostered,true,Instant.now().plusSeconds(3600));
  roster(cell,facility,expired,true,Instant.now().minusSeconds(60));
  roster(cell,facility,inactive,false,Instant.now().plusSeconds(3600));
  UUID otherFac=UUID.randomUUID();roster(cell,otherFac,otherFacility,true,Instant.now().plusSeconds(3600));
  String[] refs={"staff:"+rostered,"staff:"+expired,"staff:"+inactive,"staff:"+otherFacility,"staff:not-a-uuid","patient:ok-contact","patient:unknown","patient:","free-text-recipient"};
  String[] ch={"sms","sms","sms","sms","sms","sms","sms","sms","sms"};
  UUID[] ids=new UUID[refs.length];
  for(int i=0;i<refs.length;i++){
   admin().update("INSERT INTO medicuria_operations.notification_preferences(cell_id,facility_id,recipient_ref,channel,opted_in,allow_restricted,consent_scope,locale,updated_by) "+
    "VALUES(?,?,?,?,true,false,'ops-alerts','en',?)",cell,facility,refs[i],ch[i],maker);   // legacy rows written before write-time validation: dispatch must still refuse
   ids[i]=job(cell,facility,ch[i],refs[i],"tpl-ops");
  }
  rig.svc.dispatchBatch(actor(),25);
  assertEquals("SENT",state(ids[0]));
  assertEquals("recipient_not_rostered",errCode(ids[1]));assertEquals("DEAD_LETTERED",state(ids[1]));
  assertEquals("recipient_not_rostered",errCode(ids[2]));
  assertEquals("recipient_not_rostered",errCode(ids[3]));
  assertEquals("recipient_unresolved",errCode(ids[4]));
  assertEquals("SENT",state(ids[5]));
  assertEquals("patient_contact_unavailable",errCode(ids[6]));
  assertEquals("recipient_unresolved",errCode(ids[7]));
  assertEquals("recipient_unresolved",errCode(ids[8]));
 }
 @Test void defaultPatientResolverAndFailClosedDirectoryDenyEverythingExternal(){
  ready();
  var denyAll=new Rig(null,j->new RecipientDirectory.Scoped(j,RecipientDirectory.PatientContactResolver.FAIL_CLOSED));
  activeTemplate(denyAll,"tpl-ops","Ops alert ref {{reference}}");
  admin().update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,revision,updated_by) "+
   "VALUES(?,?,true,true,true,true,'en',15,15,1,?) ON CONFLICT(cell_id,facility_id) DO UPDATE SET sms_enabled=true",cell,facility,maker);
  String ref="patient:p-"+UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.notification_preferences(cell_id,facility_id,recipient_ref,channel,opted_in,allow_restricted,consent_scope,locale,updated_by) "+
   "VALUES(?,?,?,'sms',true,false,'ops-alerts','en',?)",cell,facility,ref,maker);
  UUID p=job(cell,facility,"sms",ref,"tpl-ops");
  denyAll.svc.dispatchBatch(actor(),10);
  assertEquals("patient_contact_unavailable",errCode(p));
  assertTrue(RecipientDirectory.FAIL_CLOSED.refusal(actor(),"staff:"+UUID.randomUUID(),"sms").isPresent());
  // a resolver that throws must also fail closed
  var boom=new RecipientDirectory.Scoped(admin(),(sc,r,c)->{throw new IllegalStateException("m01 down");});
  assertEquals("patient_contact_unavailable",boom.refusal(actor(),"patient:x","sms").orElseThrow());
 }


 private String prefCode(Rig rig,String ref,String channel,boolean optedIn){
  try{rig.svc.setPreference(actor(),ref,channel,optedIn,false,"ops-alerts","en");return "OK";}
  catch(WorkflowViolation e){return e.getMessage();}
 }
 private int prefRows(String ref){return admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_preferences WHERE cell_id=? AND facility_id=? AND recipient_ref=?",Integer.class,cell,facility,ref);}
 @Test void preferenceWritesValidateTheRecipientAgainstTheDirectoryAndPersistNothingOnRefusal(){
  ready();
  var rig=new Rig(null,j->new RecipientDirectory.Scoped(j,(sc,ref,ch)->"ok-contact".equals(ref)&&sc.cell().equals(cell)&&"sms".equals(ch)));
  UUID rostered=UUID.randomUUID(),expired=UUID.randomUUID(),inactive=UUID.randomUUID(),otherFacility=UUID.randomUUID(),unknown=UUID.randomUUID();
  roster(cell,facility,rostered,true,Instant.now().plusSeconds(3600));
  roster(cell,facility,expired,true,Instant.now().minusSeconds(60));
  roster(cell,facility,inactive,false,Instant.now().plusSeconds(3600));
  roster(cell,UUID.randomUUID(),otherFacility,true,Instant.now().plusSeconds(3600));
  assertEquals("OK",prefCode(rig,"staff:"+rostered,"sms",true));assertEquals(1,prefRows("staff:"+rostered));
  for(UUID bad:List.of(expired,inactive,otherFacility,unknown)){
   assertEquals("recipient_not_rostered",prefCode(rig,"staff:"+bad,"email",true));assertEquals(0,prefRows("staff:"+bad));
  }
  assertEquals("recipient_unresolved",prefCode(rig,"staff:not-a-uuid","sms",true));
  assertEquals("recipient_unresolved",prefCode(rig,"free-text-recipient","sms",true));
  assertEquals("recipient_unresolved",prefCode(rig,"patient:","sms",true));
  assertEquals("OK",prefCode(rig,"patient:ok-contact","sms",true));
  assertEquals("patient_contact_unavailable",prefCode(rig,"patient:ok-contact","email",true));   // resolver says channel unreachable
  assertEquals("patient_contact_unavailable",prefCode(rig,"patient:unknown","sms",true));
  assertEquals(0,prefRows("patient:unknown"));
  // the internal channel is unchanged: opaque references are still accepted
  String internalRef=UUID.randomUUID().toString();
  assertEquals("OK",prefCode(rig,internalRef,"internal",true));assertEquals(1,prefRows(internalRef));
  // opt-out is recordable without a directory hit (it only restricts delivery) but must still be a well-formed reference
  assertEquals("OK",prefCode(rig,"patient:unknown","sms",false));assertEquals(1,prefRows("patient:unknown"));
  assertEquals("OK",prefCode(rig,"staff:"+unknown,"sms",false));
  assertEquals("recipient_unresolved",prefCode(rig,"free-text-recipient","sms",false));assertEquals(0,prefRows("free-text-recipient"));
 }
 @Test void defaultFailClosedPatientResolverRejectsPatientOptInsButStillAllowsStaffAndInternal(){
  ready();
  var deny=new Rig(null,j->new RecipientDirectory.Scoped(j,RecipientDirectory.PatientContactResolver.FAIL_CLOSED));
  String p="patient:p-"+UUID.randomUUID();
  assertEquals("patient_contact_unavailable",prefCode(deny,p,"sms",true));assertEquals(0,prefRows(p));
  var boom=new Rig(null,j->new RecipientDirectory.Scoped(j,(sc,r,c)->{throw new IllegalStateException("m01 down");}));
  assertEquals("patient_contact_unavailable",prefCode(boom,p,"sms",true));assertEquals(0,prefRows(p));
  UUID staff=UUID.randomUUID();roster(cell,facility,staff,true,Instant.now().plusSeconds(3600));
  assertEquals("OK",prefCode(deny,"staff:"+staff,"push",true));
  var fc=new Rig(null,j->RecipientDirectory.FAIL_CLOSED);
  assertEquals("recipient_unresolved",prefCode(fc,"staff:"+staff,"push",true));
  assertEquals("OK",prefCode(fc,"internal-ref-"+UUID.randomUUID(),"internal",true));
 }

 @Test void digitHeavyItemReferenceIsNotMistakenForAnIdentifierOnExternalChannels(){
  ready();var rig=new Rig(null);
  activeTemplate(rig,"tpl-ops","Ops alert ref {{reference}}");
  rig.svc.putSettings(actor(),true,false,true,false,"en",30,15,0);
  String rcpt="dg-"+UUID.randomUUID();
  rig.svc.setPreference(actor(),rcpt,"sms",true,false,"ops-alerts","en");
  UUID id=UUID.fromString("41162742-aaaa-4aaa-8aaa-"+UUID.randomUUID().toString().substring(24));
  job(cell,facility,"sms",rcpt,"tpl-ops",id);
  List<String> bodies=new ArrayList<>();
  rig.behaviour=q->{bodies.add(q.body());return new DispatchResult.Accepted("p-"+q.itemId());};
  rig.svc.dispatchBatch(actor(),25);
  assertEquals("SENT",state(id));assertEquals(List.of("Ops alert ref 4116-2742"),bodies);
 }
}
