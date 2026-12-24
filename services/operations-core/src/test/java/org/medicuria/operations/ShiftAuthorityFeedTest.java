package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** Pure contract tests (no database): the M24 shift-authority feed is consumed fail closed, and the GPS adapter refuses everything. */
final class ShiftAuthorityFeedTest {
 private final JsonMapper json=JsonMapper.builder().build();
 private final Instant now=Instant.parse("2026-11-08T10:00:00Z");
 private final UUID driver=UUID.randomUUID(),shift=UUID.randomUUID();
 private String feed(String generated,String source,String carries,String shifts){
  return "{\"generatedAt\":\""+generated+"\",\"horizonMinutes\":60,\"source\":\""+source+"\",\"carriesPermissions\":"+carries+",\"shifts\":"+shifts+"}";
 }
 private String row(String from,String to){
  return "[{\"actor_id\":\""+driver+"\",\"shift_id\":\""+shift+"\",\"roster_id\":\""+UUID.randomUUID()+"\",\"revision\":1,\"period_start\":\"2026-11-08\",\"starts_at\":\""+from+"\",\"ends_at\":\""+to+"\"}]";
 }
 private String code(String body){try{ShiftAuthorityFeed.parse(json,body,now,Duration.ofMinutes(5));return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 @Test void validFeedOnlyNarrowsAuthorityByTimeAndActor(){
  var f=ShiftAuthorityFeed.parse(json,feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","false",row("2026-11-08T08:00:00Z","2026-11-08T16:00:00Z")),now,Duration.ofMinutes(5));
  assertTrue(f.coveringShift(driver,now).isPresent());
  assertTrue(f.coveringShift(UUID.randomUUID(),now).isEmpty());
  assertTrue(f.coveringShift(driver,Instant.parse("2026-11-08T16:00:00Z")).isEmpty());   // end exclusive
  assertTrue(f.coveringShift(driver,Instant.parse("2026-11-08T07:59:59Z")).isEmpty());
 }
 @Test void theFirstMomentWithoutAnybodyOnShiftIsFound(){
  var f=ShiftAuthorityFeed.parse(json,feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","false",row("2026-11-08T08:00:00Z","2026-11-08T16:00:00Z")),now,Duration.ofMinutes(5));
  Instant end=now.plus(Duration.ofHours(24)),until=Instant.parse("2026-11-08T16:00:00Z");
  assertEquals(Optional.of(until),f.firstGap(List.of(driver),now,end));
  assertEquals(Optional.empty(),f.firstGap(List.of(driver),now,until));
  assertEquals(Optional.of(now),f.firstGap(List.of(UUID.randomUUID()),now,end));
 }
 @Test void everythingUnexpectedIsRejected(){
  String ok=row("2026-11-08T08:00:00Z","2026-11-08T16:00:00Z");
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:58:00Z","OTHER","false",ok)));
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","true",ok)));     // a feed must never carry permissions
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","\"false\"",ok)));
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:50:00Z","M24_PUBLISHED_ROSTER","false",ok)));     // stale snapshot
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T10:30:00Z","M24_PUBLISHED_ROSTER","false",ok)));     // from the future
  assertEquals("shift_authority_feed_invalid",code(feed("not-a-date","M24_PUBLISHED_ROSTER","false",ok)));
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","false",row("2026-11-08T16:00:00Z","2026-11-08T08:00:00Z"))));
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","false","[{\"actor_id\":\"x\"}]")));
  assertEquals("shift_authority_feed_invalid",code(feed("2026-11-08T09:58:00Z","M24_PUBLISHED_ROSTER","false","{}")));
  assertEquals("shift_authority_feed_invalid",code("not json"));
  assertEquals("shift_authority_feed_invalid",code(""));
  assertEquals("shift_authority_feed_invalid",code("{}"));
 }
 @Test void gpsProviderAdapterIsFailClosedAndHasNoVendor(){
  var a=GpsProviderAdapter.unconfigured();
  assertEquals(GpsProviderAdapter.Status.NOT_CONFIGURED,a.status());
  var ex=assertThrows(WorkflowViolation.class,()->a.fetch(UUID.randomUUID(),UUID.randomUUID(),java.util.List.of(UUID.randomUUID())));
  assertEquals("gps_provider_not_configured",ex.getMessage());
 }
}
