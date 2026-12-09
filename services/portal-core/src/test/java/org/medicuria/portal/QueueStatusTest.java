package org.medicuria.portal;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.portal.Rules.Problem;

/** The patient's queue status (M03 calling): only a number, a door, an outcome and a time reach the patient, and an unconfigured source refuses. */
class QueueStatusTest {
 @Test void unconfiguredSourceRefuses(){
  var p=assertThrows(Problem.class,()->PatientPorts.QueueStatusSource.UNAVAILABLE.status(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID()));
  assertEquals("queue_status_unavailable",p.getMessage());
 }
 @Test void onlyTheAgreedFieldsLeave(){
  var call=new LinkedHashMap<String,Object>();
  call.put("stage","CONSULTATION");call.put("queueNumber",12);call.put("door","3B");call.put("outcome","CALLED");call.put("calledAt","2026-12-09T08:00:00Z");
  call.put("patientId","x");call.put("calledBy","y");
  var raw=new LinkedHashMap<String,Object>();raw.put("queueNumber",12L);raw.put("call",call);raw.put("name","Someone");
  var out=PatientStore.cleanQueueStatus(raw);
  assertEquals(Set.of("queueNumber","call"),out.keySet());
  assertEquals(12,out.get("queueNumber"));
  @SuppressWarnings("unchecked") var c=(Map<String,Object>)out.get("call");
  assertEquals(Set.of("stage","queueNumber","door","outcome","calledAt"),c.keySet());
  assertEquals("3B",c.get("door"));
 }
 @Test void anUnansweredOrMalformedCallIsNotShown(){
  assertNull(PatientStore.cleanQueueStatus(Map.of("queueNumber",4,"call",Map.of("outcome","NO_ANSWER","calledAt","2026-12-09T08:00:00Z"))).get("call"));
  assertNull(PatientStore.cleanQueueStatus(Map.of("call",Map.of("outcome","CALLED","calledAt","yesterday"))).get("call"));
  assertNull(PatientStore.cleanQueueStatus(Map.of("queueNumber",0)).get("queueNumber"));
  @SuppressWarnings("unchecked") var c=(Map<String,Object>)PatientStore.cleanQueueStatus(Map.of("call",Map.of("outcome","CALLED","calledAt","2026-12-09T08:00:00Z","door","<b>"))).get("call");
  assertNull(c.get("door"));
  assertNull(PatientStore.cleanQueueStatus(null).get("queueNumber"));
 }
}
