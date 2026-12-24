package org.medicuria.nursing;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** A critical task that was not done reaches each person the event names once, also when the first try stopped half way. */
class NursingTaskReminderRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),TASK=UUID.randomUUID(),E=UUID.randomUUID(),HEAD=UUID.randomUUID(),NURSE=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type,String payload){return new ClinicalOutboxDispatcher.Event(T,F,E,"nursing_task",TASK,2,type,1,UUID.randomUUID(),payload,1);}
 private static String escalation(UUID... people){return "{\"taskId\":\""+TASK+"\",\"recipientIds\":["+String.join(",",Arrays.stream(people).map(p->"\""+p+"\"").toList())+"]}";}
 /** M37 as a stand-in: keeps what it was sent; away after so many messages. */
 private static final class Inbox implements ServiceReader {
  final List<Map<String,Object>> sent=new ArrayList<>();int away=Integer.MAX_VALUE;
  @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
  @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
   if(sent.size()>=away)throw new SafetyRefused("unavailable");
   sent.add(body);
   return new Reply(201,Map.of("module","M37","recordType","MESSAGE","facility",F.toString(),"fields",body.get("fields")));
  }
 }
 private static List<Object> commands(List<Map<String,Object>> sent){return sent.stream().map(b->b.get("commandId")).toList();}

 @Test void everyPersonNamedGetsOneCriticalMessageWithoutPatientData()throws Exception{
  var inbox=new Inbox();new NursingTaskReminderRelay(inbox).publish(event("nursing_task.escalation_required",escalation(HEAD,NURSE)));
  assertEquals(2,inbox.sent.size());assertEquals(2,Set.copyOf(commands(inbox.sent)).size());
  assertEquals(Map.of("title","Critical task not done / Tâche critique non faite","recipientRef",HEAD.toString(),"templateRef","M10_TASK_NOT_DONE","channel","internal","severity","CRITICAL","escalationRef","m10:task/"+TASK),inbox.sent.get(0).get("fields"));
 }
 @Test void aRetryRepeatsTheSameCommands()throws Exception{
  var inbox=new Inbox();var relay=new NursingTaskReminderRelay(inbox);var e=event("nursing_task.escalation_required",escalation(HEAD,NURSE));
  inbox.away=1;assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(e));
  inbox.away=Integer.MAX_VALUE;relay.publish(e);
  var c=commands(inbox.sent);assertEquals(3,c.size());assertEquals(c.get(0),c.get(1),"the first person's message is a replay for M37");assertNotEquals(c.get(1),c.get(2));
 }
 @Test void aReminderKeepsItsOwnCommandAndPerson()throws Exception{
  var inbox=new Inbox();new NursingTaskReminderRelay(inbox).publish(event(NursingTaskReminders.EVENT,"{\"taskId\":\""+TASK+"\",\"recipientId\":\""+NURSE+"\"}"));
  assertEquals(List.of(E.toString()),commands(inbox.sent));
 }
 @Test void anEventThatNamesNobodyOrIsUnknownIsNeverMarkedDelivered(){
  var relay=new NursingTaskReminderRelay(new Inbox());
  assertThrows(IllegalStateException.class,()->relay.publish(event("nursing_task.escalation_required",escalation())));
  assertThrows(IllegalStateException.class,()->relay.publish(event("nursing_task.other",escalation(HEAD))));
 }
}
