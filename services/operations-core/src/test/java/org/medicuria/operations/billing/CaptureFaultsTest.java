package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** HND-10: a charge capture that keeps failing reaches a person, once for each fault. Without a database; the times are test values. */
final class CaptureFaultsTest {
 private static final UUID CELL=UUID.randomUUID(),FACILITY=UUID.randomUUID();
 private final Map<String,Instant> kept=new HashMap<>();
 private final List<UUID> sent=new ArrayList<>();
 private final Instant[] now={Instant.parse("2026-12-23T08:00:00Z")};
 private RuntimeException refusal;
 private final CaptureFaults.Memory memory=new CaptureFaults.Memory(){
  @Override public Instant since(UUID cell,UUID facility,String key){return kept.get(key);}
  @Override public void keep(UUID cell,UUID facility,String key,Instant since){kept.put(key,since);}
 };
 private CaptureFaults faults(){
  Clock clock=new Clock(){
   @Override public ZoneId getZone(){return ZoneOffset.UTC;}
   @Override public Clock withZone(ZoneId z){return this;}
   @Override public Instant instant(){return now[0];}
  };
  return new CaptureFaults(memory,(actor,module,command,title,body)->{
   assertEquals("M19",module);assertTrue(title.length()<=200&&title.contains(" / "),title);assertTrue(body.length()<=2000);
   if(refusal!=null)throw refusal;
   sent.add(command);
  },clock,Duration.ofMinutes(15));
 }
 private void round(CaptureFaults f,int minutes,boolean failed){now[0]=now[0].plus(Duration.ofMinutes(minutes));f.round(CELL,FACILITY,CaptureFaults.Link.SERVICES,failed);}

 @Test void aFaultThatLastsIsToldOnceAndANewOneAgain(){
  var f=faults();
  round(f,0,true);round(f,14,true);assertEquals(0,sent.size(),"a short interruption tells nobody");
  round(f,1,true);round(f,10,true);round(f,600,true);assertEquals(1,sent.size(),"one message for the fault, not one for each try");
  round(f,1,false);round(f,1,true);assertEquals(1,sent.size());
  round(f,15,true);assertEquals(2,new HashSet<>(sent).size(),"a fault after the repair is a new one");
 }
 @Test void aRestartKeepsTheFaultAndAsksForTheSameMessage(){
  round(faults(),0,true);round(faults(),20,true);round(faults(),20,true);
  assertEquals(2,sent.size());assertEquals(1,new HashSet<>(sent).size(),"the same command: M37 keeps one message");
 }
 @Test void theOtherLinkIsAFaultOfItsOwn(){
  var f=faults();round(f,0,true);f.round(CELL,FACILITY,CaptureFaults.Link.STAYS,true);round(f,15,true);f.round(CELL,FACILITY,CaptureFaults.Link.STAYS,true);
  assertEquals(2,new HashSet<>(sent).size());
 }
 @Test void aMessageThatCouldNotBeSentIsTriedAgainAndNeverStopsTheCapture(){
  var f=faults();round(f,0,true);refusal=new IllegalStateException("down");round(f,15,true);assertEquals(0,sent.size());
  refusal=null;round(f,1,true);assertEquals(1,sent.size());
  sent.clear();var again=faults();refusal=new WorkflowViolation("idempotency_result_superseded");round(again,1,true);refusal=null;round(again,1,true);
  assertEquals(0,sent.size(),"already told and read before the restart");
 }
 @Test void theSettingIsMinutesOrTheDefault(){
  assertEquals(Duration.ofMinutes(30),CaptureFaults.late("30"));
  for(String bad:new String[]{null,"","0","1441","x"})assertEquals(Duration.ofMinutes(15),CaptureFaults.late(bad));
 }
}
