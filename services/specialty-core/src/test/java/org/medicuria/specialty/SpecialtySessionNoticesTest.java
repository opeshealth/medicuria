package org.medicuria.specialty;

import java.io.IOException;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.specialty.SpecialtySessionNotices.*;
import static org.junit.jupiter.api.Assertions.*;

/** HND-10: sessions that billing does not take reach a person, once for each fault. Without a database; the times are test values. */
final class SpecialtySessionNoticesTest{
 private static final SpecialtySessionRelay.Scope SCOPE=new SpecialtySessionRelay.Scope(UUID.randomUUID(),UUID.randomUUID());
 private static final Instant NOW=Instant.parse("2026-12-23T08:00:00Z");
 private final List<Finding> found=new ArrayList<>();
 private final List<UUID> sent=new ArrayList<>();
 private boolean down;
 private SpecialtySessionNotices notices(){
  return new SpecialtySessionNotices((scope,before)->{assertEquals(NOW.minus(Duration.ofMinutes(15)),before);return List.copyOf(found);},
   (facility,command,title,reference)->{if(down)throw new IOException("down");assertEquals(SCOPE.facility(),facility);assertTrue(title.length()<=200&&title.contains(" / "));sent.add(command);return true;},
   List.of(SCOPE),Duration.ofMinutes(15),Clock.fixed(NOW,ZoneOffset.UTC));
 }
 private void late(String oldest){found.clear();if(oldest!=null)found.add(new Finding(Kind.LATE,oldest));}

 @Test void aQueueThatIsLateIsOneFaultUntilItIsEmpty(){
  var n=notices();assertEquals(0,n.runOnce());
  late("a");assertEquals(1,n.runOnce());assertEquals(0,n.runOnce());
  late("b");assertEquals(0,n.runOnce(),"the oldest one went through, the queue is still late");
  late(null);assertEquals(0,n.runOnce());late("c");assertEquals(1,n.runOnce());assertEquals(2,new HashSet<>(sent).size());
 }
 @Test void eachNewRefusalIsTold(){
  var n=notices();found.add(new Finding(Kind.REFUSED,"one"));assertEquals(1,n.runOnce());assertEquals(0,n.runOnce());
  found.clear();found.add(new Finding(Kind.REFUSED,"one and two"));assertEquals(1,n.runOnce());
 }
 @Test void aRestartAsksForTheSameMessageAndAMessageNotTakenIsTriedAgain(){
  late("a");down=true;var n=notices();assertEquals(0,n.runOnce());down=false;assertEquals(1,n.runOnce());
  assertEquals(1,notices().runOnce());assertEquals(1,new HashSet<>(sent).size(),"the same command: M37 keeps one message");
 }
}
