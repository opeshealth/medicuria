package org.medicuria.referrals;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Hospital statistician contract v1: period parsing and the rendered JSON shape. Pure, no database. */
class StatisticsReportTest{
 private static final Instant CUTOFF=Instant.parse("2026-12-08T11:02:00Z");
 private static StatisticsReport report(){
  return new StatisticsReport("referrals",StatisticsReport.period("2026-12-01","2026-12-08","Africa/Douala"),CUTOFF);
 }
 private static String refused(String from,String to,String zone){
  var e=assertThrows(StatisticsReport.Refused.class,()->StatisticsReport.period(from,to,zone));
  return e.status+" "+e.code;
 }
 @SuppressWarnings("unchecked")
 private static List<Map<String,Object>> list(Map<String,Object> body,String key){return (List<Map<String,Object>>)body.get(key);}

 @Test void aPeriodIsTheHalfOpenRangeOfLocalDaysInTheZone(){
  var p=StatisticsReport.period("2026-12-01","2026-12-08","Africa/Douala");
  assertEquals(Instant.parse("2026-11-30T23:00:00Z"),p.start());
  assertEquals(Instant.parse("2026-12-08T23:00:00Z"),p.end());
  assertEquals("Africa/Douala",p.zone());
  var utc=StatisticsReport.period("2026-12-01","2026-12-01",null);
  assertEquals("UTC",utc.zone());
  assertEquals(Instant.parse("2026-12-01T00:00:00Z"),utc.start());
  assertEquals(Instant.parse("2026-12-02T00:00:00Z"),utc.end());
  assertEquals("UTC",StatisticsReport.period("2026-12-01","2026-12-01"," ").zone());
 }
 @Test void aMissingMalformedReversedOrOverlongPeriodIsRefused(){
  assertEquals("400 invalid_period",refused(null,"2026-12-08",null));
  assertEquals("400 invalid_period",refused("2026-12-01",null,null));
  assertEquals("400 invalid_period",refused("01/12/2026","2026-12-08",null));
  assertEquals("400 invalid_period",refused("2026-02-30","2026-03-01",null));
  assertEquals("400 invalid_period",refused("2026-12-08","2026-12-01",null));
  assertEquals("400 invalid_period",refused("2026-01-01","2027-01-02",null));
  assertEquals("400 invalid_period",refused("1899-12-31","1900-01-02",null));
  assertNotNull(StatisticsReport.period("2026-01-01","2027-01-01",null),"366 days is the longest accepted period");
 }
 @Test void onlyAnIanaZoneIsAccepted(){
  assertEquals("400 invalid_zone",refused("2026-12-01","2026-12-08","Mars/Olympus"));
  assertEquals("400 invalid_zone",refused("2026-12-01","2026-12-08","+01:00"));
  assertEquals("400 invalid_zone",refused("2026-12-01","2026-12-08","'; DROP TABLE x; --"));
 }
 @Test void theRenderedObjectFollowsTheContract(){
  var body=report()
   .indicator("referrals.sent","Referrals sent","Références envoyées","COUNT","EVENTS")
   .indicator("referrals.mean_hours","Mean time","Délai moyen","HOURS","EVENTS")
   .indicator("referrals.rate","Rate","Taux","PERCENT","EVENTS")
   .count("referrals.sent",Map.of(),12).count("referrals.sent",Map.of("priority","URGENT"),5)
   .ratio("referrals.mean_hours",Map.of(),new BigDecimal("10.00"),BigDecimal.valueOf(4),2)
   .ratio("referrals.rate",Map.of(),BigDecimal.ONE,BigDecimal.valueOf(3),1)
   .notCaptured("referrals.incoming","Incoming referrals","Références entrantes","NO_SOURCE_FIELD")
   .quality("referrals.stale","Stale","En retard",3)
   .build();
  assertEquals(List.of("area","from","to","zone","cutoff","indicators","rows","notCaptured","quality"),List.copyOf(body.keySet()));
  assertEquals("referrals",body.get("area"));assertEquals("2026-12-01",body.get("from"));assertEquals("2026-12-08",body.get("to"));
  assertEquals("Africa/Douala",body.get("zone"));assertEquals("2026-12-08T11:02:00Z",body.get("cutoff"));
  assertEquals(Map.of("key","referrals.sent","en","Referrals sent","fr","Références envoyées","unit","COUNT","counts","EVENTS"),list(body,"indicators").get(0));
  var rows=list(body,"rows");
  assertEquals(Map.of(),rows.get(0).get("breakdown"));assertEquals("12",rows.get(0).get("value"));assertEquals("OBSERVED",rows.get(0).get("status"));
  assertNull(rows.get(0).get("numerator"));assertNull(rows.get(0).get("denominator"));
  assertTrue(rows.get(0).containsKey("numerator")&&rows.get(0).containsKey("denominator"),"null fields are present, not omitted");
  assertEquals(Map.of("priority","URGENT"),rows.get(1).get("breakdown"));
  assertEquals("2.50",rows.get(2).get("value"));assertEquals("10.00",rows.get(2).get("numerator"));assertEquals("4",rows.get(2).get("denominator"));
  assertEquals("33.3",rows.get(3).get("value"),"a PERCENT indicator is numerator / denominator x 100");
  for(var row:rows)for(String f:List.of("value","numerator","denominator"))
   assertTrue(row.get(f)==null||row.get(f) instanceof String,"decimal strings, never numbers");
  assertEquals(Map.of("key","referrals.incoming","en","Incoming referrals","fr","Références entrantes","reason","NO_SOURCE_FIELD"),list(body,"notCaptured").get(0));
  assertEquals(3L,list(body,"quality").get(0).get("count"));
 }
 @Test void aRateWithAZeroDenominatorIsUndefinedAndKeepsBothTerms(){
  var rows=list(report().indicator("referrals.mean_hours","Mean","Moyenne","HOURS","EVENTS").indicator("referrals.median_hours","Median","Médiane","HOURS","EVENTS")
   .ratio("referrals.mean_hours",Map.of(),BigDecimal.ZERO,BigDecimal.ZERO,2).statistic("referrals.median_hours",Map.of(),null,0).build(),"rows");
  assertEquals("UNDEFINED",rows.get(0).get("status"));assertNull(rows.get(0).get("value"));
  assertEquals("0",rows.get(0).get("numerator"));assertEquals("0",rows.get(0).get("denominator"));
  assertEquals("UNDEFINED",rows.get(1).get("status"));assertNull(rows.get(1).get("value"));assertEquals("0",rows.get(1).get("denominator"));
 }
 @Test void spreadAlwaysGivesTheFacilityTotalAndOneRowForEachObservedValue(){
  List<Map<String,Object>> cells=List.of(Map.of("priority","URGENT","category","SPECIALIST_REVIEW","n",2L),
   Map.of("priority","ROUTINE","category","SPECIALIST_REVIEW","n",3L),Map.of("priority","EMERGENCY","category","IMAGING","n",0L));
  var rows=list(report().indicator("referrals.sent","Sent","Envoyées","COUNT","EVENTS").indicator("referrals.closed","Closed","Clôturées","COUNT","EVENTS")
   .spread("referrals.sent",cells,"n","category","priority").spread("referrals.closed",List.of(),"n","category","priority").build(),"rows");
  assertEquals(5,rows.size());
  assertEquals(Map.of(),rows.get(0).get("breakdown"));assertEquals("5",rows.get(0).get("value"));
  assertEquals(Map.of("category","SPECIALIST_REVIEW"),rows.get(1).get("breakdown"));assertEquals("5",rows.get(1).get("value"));
  assertEquals(Map.of("priority","ROUTINE"),rows.get(2).get("breakdown"));assertEquals("3",rows.get(2).get("value"));
  assertEquals(Map.of("priority","URGENT"),rows.get(3).get("breakdown"));assertEquals("2",rows.get(3).get("value"));
  assertEquals("referrals.closed",rows.get(4).get("indicator"));assertEquals("0",rows.get(4).get("value"));assertEquals("OBSERVED",rows.get(4).get("status"),"zero is a real zero");
 }
 @Test void keysOutsideTheContractAreRefusedByTheBuilder(){
  var r=report().indicator("referrals.sent","Sent","Envoyées","COUNT","EVENTS");
  assertThrows(IllegalArgumentException.class,()->r.indicator("inpatient.admissions","A","A","COUNT","EVENTS"),"another area's key");
  assertThrows(IllegalArgumentException.class,()->r.indicator("referrals.Sent","A","A","COUNT","EVENTS"),"not snake_case");
  assertThrows(IllegalArgumentException.class,()->r.indicator("referrals.x","A","A","HOURLY","EVENTS"),"unknown unit");
  assertThrows(IllegalArgumentException.class,()->r.indicator("referrals.x","A","A","COUNT","REFERRALS"),"unknown counts");
  assertThrows(IllegalArgumentException.class,()->r.count("referrals.unknown",Map.of(),1),"undeclared indicator");
  assertThrows(IllegalArgumentException.class,()->r.count("referrals.sent",Map.of("patient","x"),1),"breakdown key outside the contract");
  assertThrows(IllegalArgumentException.class,()->r.notCaptured("referrals.y","A","A","NOT_BUILT"),"unknown reason");
  assertThrows(IllegalStateException.class,r::build,"an indicator without its facility total");
 }
 @Test void theReferralAreaDeclaresItsIndicatorsAndWhatItCannotProduce(){
  var r=ReferralStatistics.declare(report());
  assertThrows(IllegalStateException.class,r::build,"declared indicators have no rows yet");
  var declared=ReferralStatistics.declare(report());
  for(String k:List.of("referrals.initiated","referrals.authorised","referrals.sent","referrals.accepted","referrals.rejected","referrals.transferred","referrals.attended",
    "referrals.closed","referrals.cancelled","referrals.withdrawn","referrals.reopened","referrals.closed_with_returned_advice","referrals.escalations_raised",
    "referrals.awaiting_response","referrals.awaiting_feedback","referrals.past_response_deadline","referrals.sent_to_decision_observations",
    "referrals.sent_to_decision_mean_hours","referrals.sent_to_decision_median_hours","referrals.sent_to_closed_observations",
    "referrals.sent_to_closed_mean_hours","referrals.sent_to_closed_median_hours","referrals.acceptance_rate","referrals.rejected_by_reason","referrals.withdrawn_by_reason",
    "referrals.decided_within_deadline","referrals.decided_within_deadline_rate","referrals.returned_advice_rate","referrals.sent_to_attended_observations",
    "referrals.sent_to_attended_mean_hours","referrals.sent_to_attended_median_hours"))declared.count(k,Map.of(),0);
  var body=declared.build();
  assertEquals(31,list(body,"indicators").size());
  assertEquals(List.of("referrals.incoming","referrals.by_service_referred_to","referrals.by_reason_group","referrals.counter_referral_content"),
   list(body,"notCaptured").stream().map(x->x.get("key")).toList());
  assertEquals("NEEDS_HOSPITAL_DEFINITION",list(body,"notCaptured").get(2).get("reason"));
  assertTrue(ReferralApplication.PERMISSIONS.contains(ReferralStatistics.PERMISSION));
 }
 @Test void permissionAreaAndPeriodAreCheckedBeforeAnyDatabaseAccess(){
  var statistics=new ReferralStatistics(null,null,java.time.Clock.systemUTC());
  var reader=new ReferralApplication.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m16:read"));
  var allowed=new ReferralApplication.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(ReferralStatistics.PERMISSION));
  assertEquals("permission_denied",assertThrows(ReferralApplication.Problem.class,()->statistics.area(reader,"referrals","2026-12-01","2026-12-08","UTC")).code);
  assertEquals("permission_denied",assertThrows(ReferralApplication.Problem.class,()->statistics.areas(reader)).code);
  assertEquals(Map.of("areas",List.of("referrals")),statistics.areas(allowed));
  var unknown=assertThrows(StatisticsReport.Refused.class,()->statistics.area(allowed,"inpatient","2026-12-01","2026-12-08","UTC"));
  assertEquals(404,unknown.status);assertEquals("unknown_area",unknown.code);
  assertEquals("invalid_period",assertThrows(StatisticsReport.Refused.class,()->statistics.area(allowed,"referrals","2026-12-08","2026-12-01","UTC")).code);
  assertEquals("invalid_zone",assertThrows(StatisticsReport.Refused.class,()->statistics.area(allowed,"referrals","2026-12-01","2026-12-08","Nowhere/Land")).code);
 }
 @Test void onceTheHospitalHasReasonGroupsTheGroupFigureIsDeclaredInsteadOfNotCaptured(){
  var body=ReferralStatistics.declare(report(),true);
  body.spread("referrals.by_reason_group",List.of(),"n","category");
  for(var k:List.of("referrals.initiated","referrals.authorised","referrals.sent","referrals.accepted","referrals.rejected","referrals.transferred","referrals.attended",
    "referrals.closed","referrals.cancelled","referrals.withdrawn","referrals.reopened","referrals.closed_with_returned_advice","referrals.escalations_raised",
    "referrals.awaiting_response","referrals.awaiting_feedback","referrals.past_response_deadline","referrals.sent_to_decision_observations",
    "referrals.sent_to_decision_mean_hours","referrals.sent_to_decision_median_hours","referrals.sent_to_closed_observations",
    "referrals.sent_to_closed_mean_hours","referrals.sent_to_closed_median_hours","referrals.acceptance_rate","referrals.rejected_by_reason","referrals.withdrawn_by_reason",
    "referrals.decided_within_deadline","referrals.decided_within_deadline_rate","referrals.returned_advice_rate","referrals.sent_to_attended_observations",
    "referrals.sent_to_attended_mean_hours","referrals.sent_to_attended_median_hours"))body.count(k,Map.of(),0);
  var built=body.build();
  assertEquals(32,list(built,"indicators").size());
  assertEquals(List.of("referrals.incoming","referrals.by_service_referred_to","referrals.counter_referral_content"),list(built,"notCaptured").stream().map(x->x.get("key")).toList());
 }
 @Test void reasonGroupsAreUpperCaseCodesAndUnmappedIsReserved(){
  assertEquals(Map.of("DIAGNOSTIC_IMAGING","GROUP_B","SPECIALIST_REVIEW","GROUP_A"),
   ReferralStatisticsSettings.checkReasonGroups(Map.of("SPECIALIST_REVIEW","GROUP_A","DIAGNOSTIC_IMAGING","GROUP_B")));
  assertEquals(Map.of(),ReferralStatisticsSettings.checkReasonGroups(Map.of()),"an empty mapping is allowed and means not defined");
  Map<String,Object> many=new HashMap<>();for(int i=0;i<=ReferralStatisticsSettings.MAX_REASONS;i++)many.put("R"+i,"GROUP_A");
  for(Object bad:Arrays.asList(null,"x",List.of("A"),Map.of("specialist","GROUP_A"),Map.of("SPECIALIST_REVIEW","group a"),Map.of("SPECIALIST_REVIEW","UNMAPPED"),
    Map.of("SPECIALIST_REVIEW",5),Map.of("SPECIALIST_REVIEW","G"),Map.of("S","GROUP_A"),Map.of("SPECIALIST_REVIEW","G".repeat(41)),many))
   assertThrows(IllegalArgumentException.class,()->ReferralStatisticsSettings.checkReasonGroups(bad),String.valueOf(bad));
 }
 @Test void readingTheReasonGroupsNeedsTheStatisticsOrTheConfigurationPermission(){
  var s=new ReferralStatisticsSettings(null,null,null);
  var reader=new ReferralApplication.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m16:read"));
  assertEquals("permission_denied",assertThrows(ReferralApplication.Problem.class,()->s.view(reader,ReferralStatisticsSettings.REASON_GROUPS)).code);
  var statistician=new ReferralApplication.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(ReferralStatistics.PERMISSION));
  assertEquals("permission_denied",assertThrows(ReferralApplication.Problem.class,()->s.change(statistician,ReferralStatisticsSettings.REASON_GROUPS,
   new ReferralStatisticsSettings.Change(Map.of(),0L,"Synthetic decision",UUID.randomUUID()))).code,"the statistician reads but never changes it");
  assertTrue(ReferralApplication.PERMISSIONS.contains(ReferralStatisticsSettings.EDIT));
 }
}
