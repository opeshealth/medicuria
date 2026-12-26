package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** Personal M37 inbox on real PostgreSQL, FORCE RLS and the restricted runtime role. Two signed-in people, synthetic data only. */
final class NotificationInboxPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),doctor=UUID.randomUUID(),colleague=UUID.randomUUID(),sender=UUID.randomUUID();
 private static DataSource ds(String prefix){return new DriverManagerDataSource(System.getenv(prefix+"JDBC_URL"),System.getenv(prefix+(prefix.contains("ADMIN")?"USER":"DB_USER")),System.getenv(prefix+(prefix.contains("ADMIN")?"PASSWORD":"DB_PASSWORD")));}
 private JdbcTemplate admin(){return new JdbcTemplate(ds("MEDICURIA_OPS_TEST_ADMIN_"));}
 private NotificationDeliveryService service(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource runtime=ds("MEDICURIA_OPS_TEST_");var jdbc=new JdbcTemplate(runtime);var json=JsonMapper.builder().build();
  var store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(runtime),"medicuria_operations_runtime");
  // The inbox and the acknowledgement use neither the dispatcher nor the limiter.
  return new NotificationDeliveryService(store,jdbc,new OperationsConnectorService(store,jdbc),new NotificationDispatcher.FailClosed(),NotificationRetryPolicy.standard(),null,json,Clock.systemUTC(),1,1,1,RecipientDirectory.FAIL_CLOSED);
 }
 private OperationWorkflow.Actor as(UUID who,String... permissions){return new OperationWorkflow.Actor(who,cell,facility,Set.of(permissions));}
 private UUID message(String recipient,String state,int minutesAgo,UUID fac){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M37','MESSAGE',?,1,?,?,"+
   "'{\"title\":\"Laboratory report released\",\"severity\":\"HIGH\",\"escalationRef\":\"m11:order/synthetic\"}'::jsonb)",id,cell,fac,state,sender,sender);
  admin().update("INSERT INTO medicuria_operations.notification_jobs(cell_id,facility_id,item_id,recipient_ref,template_ref,channel,state,created_at) VALUES(?,?,?,?,'M11_REPORT_RELEASED','internal',?,now()-make_interval(mins=>?))",cell,fac,id,recipient,state,minutesAgo);
  return id;
 }
 private static List<Object> ids(List<Map<String,Object>> rows){return rows.stream().map(r->r.get("item_id")).toList();}
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}

 @Test void eachPersonReadsOnlyTheirOwnMessagesNewestFirst(){
  var s=service();
  UUID older=message(doctor.toString(),"QUEUED",30,facility),newer=message("staff:"+doctor,"DELIVERED",5,facility),theirs=message(colleague.toString(),"QUEUED",1,facility);
  message("role:SYNTHETIC_ROLE","QUEUED",1,facility);message(doctor.toString(),"QUEUED",1,UUID.randomUUID());
  var rows=s.inbox(as(doctor,"m37:inbox"),null,null,50);
  assertEquals(List.of(newer,older),ids(rows));
  assertEquals("Laboratory report released",rows.getFirst().get("title"));assertEquals("m11:order/synthetic",rows.getFirst().get("reference"));assertEquals("HIGH",rows.getFirst().get("severity"));
  assertFalse(rows.getFirst().containsKey("recipient_ref"));
  assertEquals(List.of(theirs),ids(s.inbox(as(colleague,"m37:acknowledge"),null,null,50)));
  var first=s.inbox(as(doctor,"m37:inbox"),null,null,1);assertEquals(List.of(newer),ids(first));
  String at=((java.sql.Timestamp)first.getFirst().get("created_at")).toInstant().truncatedTo(java.time.temporal.ChronoUnit.MILLIS).toString();
  assertEquals(List.of(older),ids(s.inbox(as(doctor,"m37:inbox"),at,newer,50)));
  refused("invalid_cursor",()->s.inbox(as(doctor,"m37:inbox"),at,null,50));refused("invalid_cursor",()->s.inbox(as(doctor,"m37:inbox"),"x",newer,50));refused("invalid_limit",()->s.inbox(as(doctor,"m37:inbox"),null,null,101));
  for(String p:List.of("m37:read","m37:deliver","m37:create"))refused("capability_denied",()->s.inbox(as(doctor,p),null,null,50));
  refused("capability_denied",()->s.queue(as(doctor,"m37:inbox"),null,null,null,50));refused("capability_denied",()->s.attempts(as(doctor,"m37:inbox"),newer,50));
  assertTrue(s.inbox(new OperationWorkflow.Actor(doctor,UUID.randomUUID(),facility,Set.of("m37:inbox")),null,null,50).isEmpty(),"another cell");
 }

 /** A message may name the staff page it is about; the reader gets it as deep_link, once, whatever the sender repeats. */
 @Test void aMessageOpensThePageItIsAbout(){
  var s=service();var from=as(sender,"m37:create");UUID command=UUID.randomUUID();
  String page="/workforce/hr/accounts/"+UUID.randomUUID();
  s.compose(from,command,doctor.toString(),"Staff account to approve","A person waits for approval.","MEDIUM","en",page);
  s.compose(from,command,doctor.toString(),"Staff account to approve","A person waits for approval.","MEDIUM","en",page);
  var rows=s.inbox(as(doctor,"m37:inbox"),null,null,50);
  assertEquals(1,rows.size());assertEquals(page,rows.getFirst().get("deep_link"));assertEquals("A person waits for approval.",rows.getFirst().get("body"));
  // The message about a result opens that result; the record number is the only query allowed.
  String result="/workforce/laboratory/critical-result-acknowledgement?result="+UUID.randomUUID();
  s.compose(from,UUID.randomUUID(),doctor.toString(),"Laboratory results ready","Open it.","MEDIUM","en",result);
  assertTrue(s.inbox(as(doctor,"m37:inbox"),null,null,50).stream().anyMatch(r->result.equals(r.get("deep_link"))));
  s.compose(from,UUID.randomUUID(),colleague.toString(),"Hello","No page.","MEDIUM","en");
  assertNull(s.inbox(as(colleague,"m37:inbox"),null,null,50).getFirst().get("deep_link"));
  // The reader is told which messages the system wrote: one with a page or of a module, never a colleague's own.
  assertTrue(s.inbox(as(doctor,"m37:inbox"),null,null,50).stream().allMatch(r->Boolean.TRUE.equals(r.get("from_system"))));
  assertEquals(false,s.inbox(as(colleague,"m37:inbox"),null,null,50).getFirst().get("from_system"));
  s.sendToStaff(from,"M22",UUID.randomUUID(),colleague,"Your request was approved / Votre demande a été approuvée","Gloves","en");
  assertTrue(s.inbox(as(colleague,"m37:inbox"),null,null,50).stream().anyMatch(r->"Gloves".equals(r.get("body"))&&Boolean.TRUE.equals(r.get("from_system"))));
  for(String bad:List.of("https://example.org/workforce/x","//example.org","/workforce/x?token=1","/api/operations","/workforce/../x","/workforce/x?result=abc","/workforce/x?result="+doctor+"&next=1","/workforce/x?patient="+doctor))
   refused("invalid_reference",()->s.compose(from,UUID.randomUUID(),doctor.toString(),"T","B","MEDIUM","en",bad));
 }

 /** 34-5: a standstill is told without a message; one stuck message, a held one and the future are no standstill. */
 @Test void aStandstillOfTheMessagesIsSeen(){
  var s=service();var it=as(sender,"m37:deliver");java.time.Duration late=java.time.Duration.ofMinutes(15);
  assertNull(s.deliveryState(it,late).undeliveredSince());
  UUID held=message("role:SYNTHETIC_ROLE","QUEUED",60,facility),planned=message(doctor.toString(),"QUEUED",60,facility);
  admin().update("UPDATE medicuria_operations.notification_jobs SET last_error_class='CONFIG',last_error_code='ROLE_EMPTY' WHERE item_id=?",held);
  admin().update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=now()+interval '1 hour' WHERE item_id=?",planned);
  message(doctor.toString(),"QUEUED",5,facility);
  assertNull(s.deliveryState(it,late).undeliveredSince());
  message(doctor.toString(),"QUEUED",40,facility);
  assertNotNull(s.deliveryState(it,late).undeliveredSince());
  UUID out=message(doctor.toString(),"DELIVERED",3,facility);
  admin().update("UPDATE medicuria_operations.notification_jobs SET delivered_at=now() WHERE item_id=?",out);
  assertNull(s.deliveryState(it,late).undeliveredSince(),"others go out: one message is stuck, not the service");
  refused("capability_denied",()->s.deliveryState(as(doctor,"m37:inbox"),late));
 }

 @Test void thePersonAcknowledgesOwnMessagesOnly(){
  var s=service();UUID mine=message("staff:"+doctor,"DELIVERED",5,facility),waiting=message(doctor.toString(),"QUEUED",5,facility),theirs=message(colleague.toString(),"DELIVERED",5,facility),escalated=message(colleague.toString(),"ESCALATED",5,facility);
  var me=as(doctor,"m37:inbox");
  refused("not_found",()->s.acknowledge(me,theirs));refused("not_found",()->s.acknowledge(me,escalated));refused("not_found",()->s.acknowledge(me,UUID.randomUUID()));
  refused("not_delivered",()->s.acknowledge(me,waiting));refused("capability_denied",()->s.acknowledge(as(doctor,"m37:read"),mine));
  s.acknowledge(me,mine);s.acknowledge(me,mine);
  assertEquals(doctor,admin().queryForObject("SELECT acknowledged_by FROM medicuria_operations.notification_jobs WHERE item_id=? AND state='ACKNOWLEDGED'",UUID.class,mine));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='M37_ACKNOWLEDGED'",Integer.class,mine));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id IN (?,?,?)",Integer.class,waiting,theirs,escalated));
  s.acknowledge(as(doctor,"m37:acknowledge"),escalated);   // unchanged: an accountable holder may take an escalated message
 }
 private void severity(UUID item,String word){admin().update("UPDATE medicuria_operations.items SET fields=jsonb_set(fields,'{severity}',to_jsonb(?::text)) WHERE id=?",word,item);}
 private void overdue(UUID item){admin().update("UPDATE medicuria_operations.notification_jobs SET delivered_at=now()-interval '2 hours',ack_deadline_at=now()-interval '1 hour' WHERE item_id=?",item);}
 private String state(UUID item){return admin().queryForObject("SELECT state FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,item);}
 /** V1278: reading is not acknowledging. A critical alert that was read stays open and is still escalated; a routine message that was read is not. */
 @Test void markingReadNeverAcknowledges(){
  var s=service();var me=as(doctor,"m37:inbox");
  UUID critical=message("staff:"+doctor,"DELIVERED",5,facility),routine=message("staff:"+doctor,"DELIVERED",4,facility),unread=message("staff:"+doctor,"DELIVERED",3,facility),theirs=message("staff:"+colleague,"DELIVERED",2,facility);
  severity(critical,"CRITICAL");severity(routine,"MEDIUM");severity(unread,"MEDIUM");
  assertEquals(Set.of(critical,routine),new HashSet<>(s.markRead(me,List.of(critical,routine,theirs,UUID.randomUUID()))));
  s.markRead(me,List.of(critical));
  assertEquals("DELIVERED",state(critical));assertEquals("DELIVERED",state(routine));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='M37_READ'",Integer.class,critical));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_reads WHERE item_id=?",Integer.class,theirs));
  var row=s.inbox(me,null,null,1,critical).getFirst();
  assertNotNull(row.get("read_at"));assertEquals(true,row.get("actionRequired"));assertEquals(true,row.get("noteRequired"));
  var plain=s.inbox(me,null,null,1,routine).getFirst();assertEquals(false,plain.get("actionRequired"));assertEquals(false,plain.get("noteRequired"));
  assertNull(s.inbox(me,null,null,1,unread).getFirst().get("read_at"));
  for(UUID id:List.of(critical,routine,unread))overdue(id);
  assertEquals(2,s.escalateOverdue(as(sender,"m37:escalate"),100));
  assertEquals("ESCALATED",state(critical));assertEquals("DELIVERED",state(routine));assertEquals("ESCALATED",state(unread));
  refused("invalid_read_request",()->s.markRead(me,List.of()));refused("capability_denied",()->s.markRead(as(doctor,"m37:read"),List.of(critical)));
  assertThrows(RuntimeException.class,()->admin().update("DELETE FROM medicuria_operations.notification_reads WHERE item_id=?",critical));
 }
 /** V1278: the note and the time are kept with the acknowledgement, shown in the history, and never changed afterwards. */
 @Test void theAcknowledgementKeepsItsNoteAndHistory(){
  var s=service();var me=as(doctor,"m37:inbox");
  UUID critical=message("staff:"+doctor,"DELIVERED",5,facility),quiet=message("staff:"+doctor,"DELIVERED",4,facility);
  severity(critical,"CRITICAL");severity(quiet,"CRITICAL");overdue(critical);
  refused("acknowledgement_note_required",()->s.acknowledge(me,critical," "));
  refused("invalid_acknowledgement_note",()->s.acknowledge(me,critical,"x".repeat(501)));
  s.markRead(me,List.of(critical));s.acknowledge(me,critical," Called the ward ");
  var row=s.inbox(me,null,null,1,critical).getFirst();
  assertEquals("Called the ward",row.get("acknowledgement_note"));assertEquals(doctor,row.get("acknowledged_by"));assertNotNull(row.get("acknowledged_at"));
  var history=s.history(me,critical);
  assertEquals(List.of("RAISED","DELIVERED","READ","ACKNOWLEDGED"),history.stream().sorted(Comparator.comparingInt(r->List.of("RAISED","DELIVERED","READ","ACKNOWLEDGED").indexOf(r.get("event")))).map(r->r.get("event")).toList());
  assertEquals("Called the ward",history.getLast().get("note"));assertEquals(doctor.toString(),history.getLast().get("actor_ref"));
  assertTrue(history.stream().anyMatch(r->"DELIVERED".equals(r.get("event"))&&doctor.toString().equals(r.get("to_ref"))));
  refused("not_found",()->s.history(as(colleague,"m37:inbox"),critical));
  assertThrows(RuntimeException.class,()->admin().update("UPDATE medicuria_operations.notification_jobs SET acknowledgement_note='changed' WHERE item_id=?",critical));
  // ALWAYS: refused from a screen without a note too, in the service and in PostgreSQL. FORM (default) accepts it.
  assertEquals(1,s.putCriticalNote(as(sender,"m37:approve"),"ALWAYS",0));
  refused("acknowledgement_note_required",()->s.acknowledge(me,quiet));
  assertThrows(RuntimeException.class,()->admin().update("UPDATE medicuria_operations.notification_jobs SET state='ACKNOWLEDGED' WHERE item_id=?",quiet));
  refused("stale_revision",()->s.putCriticalNote(as(sender,"m37:approve"),"FORM",0));refused("invalid_settings",()->s.putCriticalNote(as(sender,"m37:approve"),"NEVER",1));
  assertEquals(2,s.putCriticalNote(as(sender,"m37:approve"),"FORM",1));s.acknowledge(me,quiet);
  assertNull(s.inbox(me,null,null,1,quiet).getFirst().get("acknowledgement_note"));
 }
 /** The Sent list: only what the signed-in person sent, newest first, with the inbox cursor rules and the recipient shown. */
 @Test void eachPersonSeesOnlyWhatTheySent(){
  var s=service();
  UUID older=message(doctor.toString(),"QUEUED",30,facility),newer=message("role:SYNTHETIC_ROLE","DELIVERED",5,facility);
  message(doctor.toString(),"QUEUED",1,UUID.randomUUID());   // another facility: hidden by RLS
  UUID byColleague=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M37','MESSAGE','QUEUED',1,?,?,'{\"title\":\"Other sender\"}'::jsonb)",byColleague,cell,facility,colleague,colleague);
  admin().update("INSERT INTO medicuria_operations.notification_jobs(cell_id,facility_id,item_id,recipient_ref,template_ref,channel,state,created_at) VALUES(?,?,?,?,'staff-message','internal','QUEUED',now())",cell,facility,byColleague,doctor.toString());
  var rows=s.sent(as(sender,"m37:create"),null,null,50);
  assertEquals(List.of(newer,older),ids(rows));
  assertEquals("role:SYNTHETIC_ROLE",rows.getFirst().get("recipient_ref"));
  assertEquals(sender,rows.getFirst().get("sender_ref"));
  var first=s.sent(as(sender,"m37:inbox"),null,null,1);
  String at=((java.sql.Timestamp)first.getFirst().get("created_at")).toInstant().truncatedTo(java.time.temporal.ChronoUnit.MILLIS).toString();
  assertEquals(List.of(older),ids(s.sent(as(sender,"m37:inbox"),at,newer,50)));
  assertEquals(List.of(byColleague),ids(s.sent(as(colleague,"m37:create"),null,null,50)));
  assertTrue(s.sent(as(doctor,"m37:create"),null,null,50).isEmpty(),"a recipient does not see the message as sent");
  refused("invalid_cursor",()->s.sent(as(sender,"m37:inbox"),at,null,50));refused("invalid_limit",()->s.sent(as(sender,"m37:inbox"),null,null,101));
  refused("capability_denied",()->s.sent(as(sender,"m37:read"),null,null,50));
 }
 /** The sender is told why a message to a role waits: at once when no active route names a receiver, otherwise from the last attempt. */
 @Test void theSenderSeesWhyARoleMessageIsHeld(){
  var s=service();var me=as(sender,"m37:create");
  UUID held=message("role:SYNTHETIC_ROLE","QUEUED",2,facility);
  message("staff:"+doctor,"QUEUED",1,facility);
  var rows=s.sent(me,null,null,50);
  assertNull(rows.getFirst().get("held_reason"),"a message to a person has no role to wait for");
  assertEquals(held,rows.get(1).get("item_id"));assertEquals("role_not_addressable",rows.get(1).get("held_reason"));
  int version=s.proposeRoleRoute(as(doctor,"m37:approve"),"SYNTHETIC_ROLE",List.of(UUID.randomUUID()),"staff:"+colleague,"Names the receivers");
  assertEquals("role_not_addressable",s.sent(me,null,null,50).get(1).get("held_reason"),"a proposal alone names nobody");
  s.activateRoleRoute(as(colleague,"m37:activate"),"SYNTHETIC_ROLE",version);
  assertNull(s.sent(me,null,null,50).get(1).get("held_reason"));
  admin().update("UPDATE medicuria_operations.notification_jobs SET last_error_code='nobody_on_duty' WHERE item_id=?",held);
  assertEquals("nobody_on_duty",s.sent(me,null,null,50).get(1).get("held_reason"));
 }
}
