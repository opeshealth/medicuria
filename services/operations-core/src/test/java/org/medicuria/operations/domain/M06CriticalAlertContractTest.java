package org.medicuria.operations.domain;

import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M37 accepts the exact message that M06 sends (clinical-core builds the same contract file), and its clinician can acknowledge or it can be escalated. */
final class M06CriticalAlertContractTest {
 @Test void theSharedMessageIsAValidM37Message()throws Exception{
  Map<?,?> request=JsonMapper.builder().build().readValue(Files.readString(Path.of("../../contracts/m06-critical-alert-m37.json")),Map.class);
  Map<String,Object> fields=new HashMap<>();((Map<?,?>)request.get("fields")).forEach((k,v)->fields.put((String)k,v));
  var sender=new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m37:create"));
  var item=OperationWorkflow.create("M37",(String)request.get("recordType"),UUID.randomUUID(),sender,fields);
  assertEquals("QUEUED",item.status());assertEquals(fields,item.fields());
  var steps=ModuleCatalog.require("M37").steps();
  for(String action:List.of("ACKNOWLEDGE","ESCALATE"))assertTrue(steps.stream().anyMatch(s->s.from().equals("DELIVERED")&&s.action().equals(action)),action);
 }
}
