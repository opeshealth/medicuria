package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** What may be declared as the hospital's emergency status, and who may read its history. Needs no database. */
class EmergencyStatusCheckTest {
 private static final UUID ME=UUID.randomUUID();
 private static EmergencyStatus.Change c(String level,String kind,String incident,Integer n){return new EmergencyStatus.Change(level,kind,incident,n,"Main road",0L,"Bus crash reported",UUID.randomUUID());}
 @Test void declaresMassCasualty(){
  var v=EmergencyStatus.check(c("MASS_CASUALTY","ROAD_TRAFFIC","Bus crash, Nkolbisson",25),ME,Instant.EPOCH);
  assertEquals("MASS_CASUALTY",v.get("level"));assertEquals(25,v.get("expectedCasualties"));assertEquals(ME.toString(),v.get("changedBy"));
 }
 /** The triage nurse and the ward nurse record casualties: they also read how the status changed. A right over anything else does not open it. */
 @Test void whoRecordsCasualtiesReadsTheHistory(){
  assertTrue(EmergencyStatus.HISTORY_READERS.contains("m29:casualty_record"));
  assertEquals(java.util.Set.of("m29:emergency_declare","m29:emergency_start","m29:read","m29:casualty_read","m29:casualty_record"),EmergencyStatus.HISTORY_READERS);
 }
 @Test void normalNeedsNoIncident(){assertEquals("NORMAL",EmergencyStatus.check(c("NORMAL",null,null,null),ME,Instant.EPOCH).get("level"));}
 @Test void refusesBadInput(){
  assertThrows(IllegalArgumentException.class,()->EmergencyStatus.check(c("PANIC","FIRE","x",1),ME,Instant.EPOCH));
  assertThrows(IllegalArgumentException.class,()->EmergencyStatus.check(c("ALERT","FIRE","",1),ME,Instant.EPOCH));
  assertThrows(IllegalArgumentException.class,()->EmergencyStatus.check(c("ALERT","METEOR","Fire",1),ME,Instant.EPOCH));
  assertThrows(IllegalArgumentException.class,()->EmergencyStatus.check(c("ALERT","FIRE","<b>x</b>",1),ME,Instant.EPOCH));
  assertThrows(IllegalArgumentException.class,()->EmergencyStatus.check(c("ALERT","FIRE","Fire",-1),ME,Instant.EPOCH));
  assertThrows(IllegalArgumentException.class,()->EmergencyStatus.check(null,ME,Instant.EPOCH));
 }
 @Test void replayIntentMustMatch(){
  var a=new java.util.LinkedHashMap<>(EmergencyStatus.check(c("MASS_CASUALTY","FIRE","Market fire",12),ME,Instant.EPOCH));
  var b=new java.util.LinkedHashMap<>(a);b.put("expectedCasualties",12L);
  assertTrue(EmergencyStatus.sameIntent(a,b));
  var n=EmergencyStatus.check(c("NORMAL",null,null,null),ME,Instant.EPOCH);
  assertFalse(EmergencyStatus.sameIntent(a,n));
 }
}
