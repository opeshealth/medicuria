package org.synqoria.nursing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** M10 gate, strict JSON, care plan content shape and the M24 shift-authority feed consumer. No database needed. */
final class NursingFoundationTest {
 private static NursingModuleGate gate(Map<String,String> env){return new NursingModuleGate(env::get);}

 @Test void theModuleIsDisabledByDefaultAndEnablingNeedsBothFlagAndReference(){
  assertTrue(gate(Map.of()).authorizationRef().isEmpty(),"default is refusal");
  assertTrue(gate(Map.of("SYNQORIA_M10_ENABLED","true")).authorizationRef().isEmpty(),"flag without reference");
  assertTrue(gate(Map.of("SYNQORIA_M10_AUTHORIZATION_REF","ISSUE-71-SIGNOFF-1")).authorizationRef().isEmpty(),"reference without flag");
  for(String v:List.of("TRUE","1","yes","True"," true","false",""))assertTrue(gate(Map.of("SYNQORIA_M10_ENABLED",v,"SYNQORIA_M10_AUTHORIZATION_REF","ISSUE-71-SIGNOFF-1")).authorizationRef().isEmpty(),"flag value '"+v+"'");
  for(String ref:List.of("","  ","ab","has space in it","<script>","a".repeat(200)))assertTrue(gate(Map.of("SYNQORIA_M10_ENABLED","true","SYNQORIA_M10_AUTHORIZATION_REF",ref)).authorizationRef().isEmpty(),"reference '"+ref+"'");
  assertEquals("ISSUE-71-SIGNOFF-1",gate(Map.of("SYNQORIA_M10_ENABLED","true","SYNQORIA_M10_AUTHORIZATION_REF","ISSUE-71-SIGNOFF-1")).authorizationRef().orElseThrow());
 }

 @Test void jsonIsStrictAndBounded(){
  assertEquals(Map.of("a",1L),NursingJson.parseObject("{\"a\":1}".getBytes()));
  for(String bad:List.of("{\"a\":1,\"a\":2}","{\"a\":1.5}","{\"a\":1e3}","[1]","{\"a\":1} x","{'a':1}","{\"a\":\"\\q\"}","{\"a\":01}","","{\"a\":[1,]}"))
   assertThrows(IllegalArgumentException.class,()->NursingJson.parseObject(bad.getBytes()),bad);
  assertThrows(IllegalArgumentException.class,()->NursingJson.parseObject(("{\"a\":"+"[".repeat(10)+"]".repeat(10)+"}").getBytes()),"depth");
  assertThrows(IllegalArgumentException.class,()->NursingJson.parseObject(("{\"a\":\""+"x".repeat(2000)+"\"}").getBytes()),"string length");
  assertThrows(IllegalArgumentException.class,()->NursingJson.parse(new byte[]{'{',(byte)0xC3,'}'}),"malformed utf-8");
  assertEquals(NursingJson.canonical(NursingJson.parse("{\"b\":1,\"a\":[true,null,\"x\"]}".getBytes())),NursingJson.canonical(NursingJson.parse("{\"a\":[true,null,\"x\"],\"b\":1}".getBytes())),"key order does not change the digest");
 }

 @Test void carePlanContentIsShapeValidatedAndAuthorsNothing(){
  var ok=CarePlanJdbc.validate(NursingFixture.contentMap("Synthetic plan"));
  assertEquals("Synthetic plan",ok.get("title"));
  String sys="https://terminology.example.invalid/x";
  var coded=CarePlanJdbc.validate(NursingJson.parse(("{\"title\":\"t\",\"category\":{\"system\":\""+sys+"\",\"code\":\"C-1\",\"display\":\"d\"},\"addresses\":[{\"diagnosisRef\":\""+UUID.randomUUID()+"\"},{\"system\":\""+sys+"\",\"code\":\"P1\",\"display\":\"d\"}],\"reviewDate\":\"2030-01-31\"}").getBytes()));
  assertTrue(coded.containsKey("category")&&coded.containsKey("addresses"));
  for(String bad:List.of("{}","{\"title\":\"\"}","{\"title\":\"t\",\"extra\":1}","{\"title\":\"t\",\"goals\":[{\"description\":\"g\",\"x\":1}]}","{\"title\":\"t\",\"reviewDate\":\"2030-13-40\"}",
    "{\"title\":\"t\",\"category\":{\"system\":\"not a uri\",\"code\":\"C\",\"display\":\"d\"}}","{\"title\":\"t\",\"activities\":[{\"description\":\"a\",\"responsibleActorId\":\"nope\"}]}",
    "{\"title\":\"t\",\"addresses\":[{\"diagnosisRef\":\""+UUID.randomUUID()+"\",\"code\":\"X\"}]}"))
   NursingFixture.refused("invalid_content",()->CarePlanJdbc.validate(NursingJson.parse(bad.getBytes())));
 }

 private static String feed(String source,boolean carries,Instant generated,String shifts){
  return "{\"source\":\""+source+"\",\"carriesPermissions\":"+carries+",\"generatedAt\":\""+generated+"\",\"shifts\":"+shifts+"}";
 }
 @Test void overlappingAssignmentsAreAmbiguousInEitherFeedOrder(){
  Instant now=Instant.parse("2030-01-01T10:00:00Z");
  UUID nurse=UUID.randomUUID();
  var first=new ShiftAuthority.Shift(nurse,UUID.randomUUID(),now.minusSeconds(60),now.plusSeconds(60));
  var overlapping=new ShiftAuthority.Shift(nurse,UUID.randomUUID(),now,now.plusSeconds(120));
  for(var roster:List.of(NursingFixture.publishedFeed(now,first,overlapping),NursingFixture.publishedFeed(now,overlapping,first))){
   NursingFixture.refused("shift_authority_unavailable",()->roster.covering(nurse,now));
  }
  var conflictingCopy=new ShiftAuthority.Shift(nurse,first.shiftId(),now,first.endsAt());
  NursingFixture.refused("shift_authority_unavailable",()->NursingFixture.publishedFeed(now,first,conflictingCopy).covering(nurse,now));
 }
 @Test void adjacentShiftsHaveOneOwnerAtTheBoundary(){
  Instant change=Instant.parse("2030-01-01T12:00:00Z");
  UUID nurse=UUID.randomUUID();
  var outgoing=new ShiftAuthority.Shift(nurse,UUID.randomUUID(),change.minusSeconds(60),change);
  var incoming=new ShiftAuthority.Shift(nurse,UUID.randomUUID(),change,change.plusSeconds(60));
  var colleague=new ShiftAuthority.Shift(UUID.randomUUID(),UUID.randomUUID(),outgoing.startsAt(),incoming.endsAt());
  var roster=NursingFixture.publishedFeed(change,incoming,colleague,outgoing,incoming);
  assertEquals(outgoing,roster.covering(nurse,change.minusNanos(1)).orElseThrow());
  assertEquals(incoming,roster.covering(nurse,change).orElseThrow());
  assertEquals(colleague,roster.covering(colleague.actorId(),change).orElseThrow());
  assertTrue(roster.covering(nurse,incoming.endsAt()).isEmpty());
 }
 @Test void theShiftFeedIsConsumedFailClosed(){
  Instant now=Instant.parse("2030-01-01T10:00:00Z");UUID actor=UUID.randomUUID(),shift=UUID.randomUUID();
  String row="[{\"actor_id\":\""+actor+"\",\"shift_id\":\""+shift+"\",\"starts_at\":\"2030-01-01T07:00:00Z\",\"ends_at\":\"2030-01-01T15:00:00Z\"}]";
  var good=ShiftAuthority.Feed.parse(feed("M24_PUBLISHED_ROSTER",false,now.minusSeconds(30),row),now,Duration.ofMinutes(5));
  assertEquals(1,good.size());
  var port=new ShiftAuthority.Feed(()->feed("M24_PUBLISHED_ROSTER",false,now.minusSeconds(30),row),Clock.fixed(now,ZoneOffset.UTC),Duration.ofMinutes(5));
  assertEquals(shift,port.covering(actor,now).orElseThrow().shiftId());
  assertTrue(port.covering(UUID.randomUUID(),now).isEmpty(),"absent from the feed means not on shift");
  assertTrue(port.covering(actor,now.plusSeconds(6*3600)).isEmpty(),"outside the published window");
  for(String bad:List.of(feed("OTHER",false,now,row),feed("M24_PUBLISHED_ROSTER",true,now,row),feed("M24_PUBLISHED_ROSTER",false,now.minus(Duration.ofMinutes(6)),row),feed("M24_PUBLISHED_ROSTER",false,now.plus(Duration.ofMinutes(2)),row),
    feed("M24_PUBLISHED_ROSTER",false,now,"[{\"actor_id\":\"x\"}]"),feed("M24_PUBLISHED_ROSTER",false,now,"[{\"actor_id\":\""+actor+"\",\"shift_id\":\""+shift+"\",\"starts_at\":\"2030-01-01T15:00:00Z\",\"ends_at\":\"2030-01-01T07:00:00Z\"}]"),"not json","{}"))
   NursingFixture.refused("shift_authority_unavailable",()->new ShiftAuthority.Feed(()->bad,Clock.fixed(now,ZoneOffset.UTC),Duration.ofMinutes(5)).covering(actor,now));
  NursingFixture.refused("shift_authority_unavailable",()->new ShiftAuthority.Feed(()->{throw new IllegalStateException("down");},Clock.fixed(now,ZoneOffset.UTC),Duration.ofMinutes(5)).covering(actor,now));
  NursingFixture.refused("shift_authority_unavailable",()->ShiftAuthority.UNAVAILABLE.covering(actor,now));
 }
}
