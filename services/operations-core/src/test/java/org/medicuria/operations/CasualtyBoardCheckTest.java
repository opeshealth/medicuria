package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * What the mass casualty board accepts: registration, times with their zone, male or female as the only sexes, and a
 * replay that asks the same. Needs no database.
 */
class CasualtyBoardCheckTest {
 private static final UUID C=UUID.randomUUID();
 @Test void registrationRules(){
  assertDoesNotThrow(()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("IMMEDIATE","MALE",30,"Blue shirt, leg wound",C)));
  assertDoesNotThrow(()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL",null,null,null,C)),"quick entry: sex not yet recorded");
  assertDoesNotThrow(()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL","FEMALE",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL","UNKNOWN",null,null,C)),"unknown is not a sex");
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL","OTHER",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL","",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL","male",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("RED","MALE",30,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","X",30,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","MALE",130,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","MALE",3,"<script>",C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","MALE",3,null,null)));
 }
 @Test void timesCarryTheirZone(){
  var at=java.time.Instant.parse("2026-12-23T10:15:30.123Z");
  assertEquals("2026-12-23T10:15:30.123Z",CasualtyBoard.instant(java.sql.Timestamp.from(at)));
  assertEquals("2026-12-23T10:15:30.123Z",CasualtyBoard.instant(at.atOffset(java.time.ZoneOffset.ofHours(1))));
  assertNull(CasualtyBoard.instant(null));
 }
 @Test void onlyTwoSexes(){
  assertEquals(java.util.List.of("MALE","FEMALE"),CasualtyBoard.SEXES);
 }
 @Test void commandRules(){
  assertDoesNotThrow(()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("TRIAGE",1L,"DELAYED",null,null,null,null,C)));
  assertDoesNotThrow(()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("IDENTIFY",2L,null,UUID.randomUUID(),null,null,null,C)));
  assertDoesNotThrow(()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DISPOSITION",2L,null,null,"THEATRE","Theatre 1",null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("TRIAGE",0L,"DELAYED",null,null,null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("IDENTIFY",1L,null,null,null,null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DISPOSITION",1L,null,null,"HOME",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DESCRIBE",1L,null,null,null,null,"  ",C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DELETE",1L,null,null,null,null,null,C)));
 }
 /** Families are found after the incident is over: who a casualty is can still be recorded then, and nothing else. */
 @Test void afterStandDownOnlyTheIdentityCanBeRecorded(){
  assertTrue(CasualtyBoard.openFor("IDENTIFY",3,0));assertTrue(CasualtyBoard.openFor("DESCRIBE",3,5));
  assertFalse(CasualtyBoard.openFor("TRIAGE",3,0));assertFalse(CasualtyBoard.openFor("DISPOSITION",3,5));
  for(String action:CasualtyBoard.ACTIONS)assertTrue(CasualtyBoard.openFor(action,3,3));
 }
 @Test void replayMustAskTheSame(){
  var ev=new java.util.HashMap<String,Object>();ev.put("tag","DELAYED");
  assertTrue(CasualtyBoard.sameRequest(new CasualtyBoard.Command("TRIAGE",1L,"DELAYED",null,null,null,null,C),ev));
  assertFalse(CasualtyBoard.sameRequest(new CasualtyBoard.Command("TRIAGE",1L,"IMMEDIATE",null,null,null,null,C),ev));
  ev.put("disposition","THEATRE");ev.put("detail","Theatre 1");
  assertTrue(CasualtyBoard.sameRequest(new CasualtyBoard.Command("DISPOSITION",1L,null,null,"THEATRE"," Theatre 1 ",null,C),ev));
  assertFalse(CasualtyBoard.sameRequest(new CasualtyBoard.Command("DISPOSITION",1L,null,null,"WARD","Theatre 1",null,C),ev));
 }
 @Test void incidentIdSurvivesEscalation(){
  assertEquals(java.util.Optional.of(3L),EmergencyStatus.previousIncident("{\"level\":\"ALERT\",\"incidentId\":3}"));
  assertTrue(EmergencyStatus.previousIncident("{\"level\":\"NORMAL\"}").isEmpty());
  assertTrue(EmergencyStatus.previousIncident(null).isEmpty());
 }
}
