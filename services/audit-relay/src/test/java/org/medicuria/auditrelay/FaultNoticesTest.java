package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** HND-10: records that do not reach the activity log are told to a person, once for each fault. The times are test values. */
class FaultNoticesTest {
 private static final Evidence.Scope SCOPE=new Evidence.Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private static final Instant START=Instant.parse("2026-12-23T08:00:00Z");
 private final List<UUID> sent=new ArrayList<>();
 private boolean down;
 private FaultNotices notices(){return new FaultNotices((s,c)->{if(down)throw new java.io.IOException("down");sent.add(c);return true;},Duration.ofMinutes(15),START);}
 private static Relay.StreamStatus source(long blocked,Instant waitingSince,Instant lastRead){
  return new Relay.StreamStatus(SCOPE.cell(),SCOPE.facility(),"billing",UUID.randomUUID(),waitingSince==null?0:1,0,blocked,0,waitingSince,null,lastRead,null,true);
 }
 private static Instant at(int minutes){return START.plus(Duration.ofMinutes(minutes));}

 @Test void aFaultIsToldOnceAndANewOneAfterTheRepairAgain(){
  var n=notices();var scopes=List.of(SCOPE);
  assertEquals(0,n.look(scopes,List.of(source(0,at(0),at(10))),at(10)),"ten minutes late is not yet a fault");
  assertEquals(1,n.look(scopes,List.of(source(0,at(0),at(16))),at(16)));
  assertEquals(0,n.look(scopes,List.of(source(0,at(3),at(40))),at(40)),"still the same fault while anything is late");
  assertEquals(0,n.look(scopes,List.of(source(0,null,at(41))),at(41)));
  assertEquals(1,n.look(scopes,List.of(source(0,at(42),at(60))),at(60)));
  assertEquals(2,new HashSet<>(sent).size());
 }
 @Test void aBlockedSourceIsToldAtOnceAndOneThatIsNotReadAfterTheSetTime(){
  assertEquals(1,notices().look(List.of(SCOPE),List.of(source(1,at(4),at(5))),at(5)));
  assertEquals(0,notices().look(List.of(SCOPE),List.of(source(0,null,at(1))),at(10)));
  assertEquals(1,notices().look(List.of(SCOPE),List.of(source(0,null,at(1))),at(20)));
  assertEquals(0,notices().look(List.of(SCOPE),List.of(source(1,null,null)),at(1)),"right after the start nothing was read yet");
  assertEquals(1,notices().look(List.of(SCOPE),List.of(source(1,null,null)),at(20)));
 }
 @Test void aRestartAsksForTheSameMessageAndAFailedOneIsTriedAgain(){
  var late=List.of(source(0,at(0),at(20)));down=true;var n=notices();
  assertEquals(0,n.look(List.of(SCOPE),late,at(20)));down=false;assertEquals(1,n.look(List.of(SCOPE),late,at(21)));
  assertEquals(1,notices().look(List.of(SCOPE),late,at(30)));assertEquals(1,new HashSet<>(sent).size(),"the same command: M37 keeps one message");
 }
 @Test void withoutAConnectionTheRelayRunsAndTheMessageNamesNobody(){
  assertNull(FaultNotices.configured(Map.of(),Clock.systemUTC()));
  assertNull(FaultNotices.configured(Map.of(FaultNotices.PREFIX+"BASE_URL","https://ops.test",FaultNotices.PREFIX+"CLIENT_SECRET_FILE","/not/there"),Clock.systemUTC()));
  assertTrue(FaultNotices.TITLE.length()<=200&&FaultNotices.TITLE.contains(" / "));
  assertTrue(FaultNotices.M37.message(UUID.randomUUID()).toString().contains("role:HOSPITAL_MANAGEMENT"));
 }
}
