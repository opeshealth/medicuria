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
}
