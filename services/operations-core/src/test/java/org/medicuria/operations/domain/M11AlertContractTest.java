package org.medicuria.operations.domain;

import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M37 accepts the exact messages the M11 relay sends (clinical-core builds the same contract file). */
final class M11AlertContractTest {
 @Test void everySharedMessageIsAValidM37Message()throws Exception{
  List<?> messages=JsonMapper.builder().build().readValue(Files.readString(Path.of("../../contracts/m11-alerts-m37.json")),List.class);
  assertEquals(2,messages.size()); // messages about results go through compose (NotificationInboxPgTest)
  for(Object m:messages){
   Map<?,?> request=(Map<?,?>)m;Map<String,Object> fields=new HashMap<>();((Map<?,?>)request.get("fields")).forEach((k,v)->fields.put((String)k,v));
   var sender=new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m37:create"));
   var item=OperationWorkflow.create("M37",(String)request.get("recordType"),UUID.randomUUID(),sender,fields);
   assertEquals("QUEUED",item.status());assertEquals(fields,item.fields());
  }
 }
}
