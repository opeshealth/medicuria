package org.medicuria.referrals;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.referrals.ReferralApplication.*;
import static org.medicuria.referrals.ReferralStore.*;

/**
 * Hospital statistician, area referrals: aggregates over the real lifecycle on disposable PostgreSQL 18.6 as the restricted runtime role
 * with forced row-level security. Synthetic data only.
 */
class ReferralStatisticsPgIntegrationTest{
 private static final UUID CELL=UUID.fromString("16400000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16400000-0000-4000-8000-000000000002");
 private static final UUID FAC_OTHER=UUID.fromString("16400000-0000-4000-8000-00000000000a");
 private static final UUID DEST=UUID.fromString("16400000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16400000-0000-4000-8000-000000000004");
 private static final UUID ISSUER=UUID.fromString("16400000-0000-4000-8000-000000000005");
 private static final UUID CREATOR=UUID.fromString("16400000-0000-4000-8000-000000000006");
 private static final UUID AUTHOR=UUID.fromString("16400000-0000-4000-8000-000000000007");
 private static final UUID SENDER=UUID.fromString("16400000-0000-4000-8000-000000000008");
 private static final UUID STATISTICIAN=UUID.fromString("16400000-0000-4000-8000-000000000009");
 private JdbcTemplate admin;private ReferralStore store;private ReferralStatistics statistics;
 private static UUID key(){return UUID.randomUUID();}
 private static UUID id(Reply r){@SuppressWarnings("unchecked")Map<String,Object> x=(Map<String,Object>)r.body();return UUID.fromString((String)x.get("id"));}
 private Actor actor(UUID id,String...permissions){return new Actor(id,CELL,FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),user,password);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') "+
   "THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m16_referral_transition_evidence.sql","V002__m16_recorded_lifecycle_guards.sql","V003__m16_links_reasons_withdraw_escalation.sql","V004__m16_rejection_ownership_and_referral_fields.sql"))
    s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var runtime=ds("medicuria_referral_runtime","m16-ci-only");
  var jdbc=new JdbcTemplate(runtime);
  store=new ReferralStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
  statistics=new ReferralStatistics(store,jdbc,Clock.systemUTC());
 }
 private UUID proof(String kind,UUID referral){
  UUID id=key();
  admin.update("INSERT INTO medicuria_referral.authority_proofs(proof_id,cell_id,facility_id,patient_ref,referral_id,recipient_facility,kind,external_actor,issuer,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '5 hours',repeat('a',64))",id,CELL,FAC,PATIENT,referral,DEST,kind,ISSUER,"synthetic-independent-issuer");
  return id;
 }
 private UUID draft(String urgency){
  return id(store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),proof("PATIENT_CONSENT",null),urgency,ReferralTestData.deadline(),List.of())));
 }
 private UUID sent(String urgency){
  UUID id=draft(urgency);
  store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(1,null));
  store.act(actor(SENDER,"m16:send"),key(),id,"send",new Action(2,null));
  return id;
 }
 private Map<String,Object> read(Actor a){
  String today=LocalDate.now(ZoneOffset.UTC).toString();
  return statistics.area(a,"referrals",LocalDate.now(ZoneOffset.UTC).minusDays(1).toString(),today,"UTC");
 }
 @SuppressWarnings("unchecked")
 private static List<Map<String,Object>> list(Map<String,Object> body,String key){return (List<Map<String,Object>>)body.get(key);}
 private static Map<String,Object> row(Map<String,Object> body,String indicator,Map<String,String> breakdown){
  var found=list(body,"rows").stream().filter(r->indicator.equals(r.get("indicator"))&&breakdown.equals(r.get("breakdown"))).toList();
  assertEquals(1,found.size(),indicator+" "+breakdown);
  return found.get(0);
 }
 private static String value(Map<String,Object> body,String indicator,Map<String,String> breakdown){return (String)row(body,indicator,breakdown).get("value");}
 private static long quality(Map<String,Object> body,String key){
  return ((Number)list(body,"quality").stream().filter(q->key.equals(q.get("key"))).findFirst().orElseThrow().get("count")).longValue();
 }
 private static String refused(Runnable r){var e=assertThrows(StatisticsReport.Refused.class,r::run);return e.status+" "+e.code;}

 @Test void anEmptyFacilityReportsRealZerosAndUndefinedDurations(){
  var body=read(actor(STATISTICIAN,ReferralStatistics.PERMISSION));
  for(var indicator:list(body,"indicators"))assertNotNull(row(body,(String)indicator.get("key"),Map.of()),"every indicator has a facility total");
  assertEquals("0",value(body,"referrals.initiated",Map.of()));assertEquals("OBSERVED",row(body,"referrals.initiated",Map.of()).get("status"));
  var mean=row(body,"referrals.sent_to_decision_mean_hours",Map.of());
  assertEquals("UNDEFINED",mean.get("status"));assertNull(mean.get("value"));assertEquals("0",mean.get("denominator"));
  assertEquals("UNDEFINED",row(body,"referrals.sent_to_closed_median_hours",Map.of()).get("status"));
  assertEquals(4,list(body,"notCaptured").size());
  for(String rate:List.of("referrals.acceptance_rate","referrals.decided_within_deadline_rate","referrals.returned_advice_rate","referrals.sent_to_attended_mean_hours","referrals.sent_to_attended_median_hours")){
   var none=row(body,rate,Map.of());
   assertEquals("UNDEFINED",none.get("status"),rate+": nothing to divide by is undefined, not zero");assertNull(none.get("value"));assertEquals("0",none.get("denominator"));
  }
  assertEquals("0",value(body,"referrals.rejected_by_reason",Map.of()));assertEquals("0",value(body,"referrals.sent_to_attended_observations",Map.of()));
  assertEquals(0L,quality(body,"referrals.sent_over_7_days_without_decision"));
 }
 @Test void stepsOpenPositionsAndDurationsAreCountedFromTheLifecycle(){
  UUID accepted=sent("URGENT");
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),accepted,"accept",ReferralTestData.action("accept",3,proof("RECEIVING_DECISION",accepted)));
  UUID waiting=sent("ROUTINE");
  UUID cancelled=draft("ROUTINE");
  store.act(actor(CREATOR,"m16:cancel"),key(),cancelled,"cancel",new Action(1,null));
  store.escalate(actor(CREATOR,"m16:escalate"),key(),waiting,new EscalationRequest("URGENT","NO_RESPONSE"));
  // The awaiting referral is made to look sent ten days ago. History is immutable for the runtime, so the schema owner lifts the trigger for this one synthetic change.
  admin.execute("ALTER TABLE medicuria_referral.transition_events DISABLE TRIGGER m16_transition_immutable");
  admin.update("UPDATE medicuria_referral.transition_events SET occurred_at=clock_timestamp()-interval '10 days' WHERE referral_id=? AND to_status='SENT'",waiting);
  admin.execute("ALTER TABLE medicuria_referral.transition_events ENABLE TRIGGER m16_transition_immutable");

  var body=read(actor(STATISTICIAN,ReferralStatistics.PERMISSION));
  assertEquals("3",value(body,"referrals.initiated",Map.of()));
  assertEquals("3",value(body,"referrals.initiated",Map.of("facility",DEST.toString())));
  assertEquals("3",value(body,"referrals.initiated",Map.of("category","SPECIALIST_REVIEW")));
  assertEquals("2",value(body,"referrals.initiated",Map.of("priority","ROUTINE")));
  assertEquals("1",value(body,"referrals.initiated",Map.of("priority","URGENT")));
  assertEquals("2",value(body,"referrals.authorised",Map.of()));
  assertEquals("1",value(body,"referrals.sent",Map.of()),"the sending moved ten days back is outside the period");
  assertEquals("1",value(body,"referrals.accepted",Map.of()));
  assertEquals("1",value(body,"referrals.cancelled",Map.of()));
  assertEquals("0",value(body,"referrals.closed",Map.of()));
  assertEquals("1",value(body,"referrals.escalations_raised",Map.of()));
  assertEquals("1",value(body,"referrals.awaiting_response",Map.of()));
  assertEquals("1",value(body,"referrals.awaiting_response",Map.of("priority","ROUTINE")));
  assertEquals("0",value(body,"referrals.awaiting_feedback",Map.of()));
  assertEquals("1",value(body,"referrals.sent_to_decision_observations",Map.of()));
  assertEquals("1",value(body,"referrals.sent_to_decision_observations",Map.of("priority","URGENT")));
  var mean=row(body,"referrals.sent_to_decision_mean_hours",Map.of());
  assertEquals("OBSERVED",mean.get("status"));assertEquals("1",mean.get("denominator"));assertTrue(((String)mean.get("value")).matches("0\\.\\d\\d"),"decided within the hour");
  assertEquals("OBSERVED",row(body,"referrals.sent_to_decision_median_hours",Map.of()).get("status"));
  assertEquals("UNDEFINED",row(body,"referrals.sent_to_closed_mean_hours",Map.of()).get("status"));
  assertEquals(1L,quality(body,"referrals.sent_over_7_days_without_decision"));
  assertEquals(0L,quality(body,"referrals.attended_over_30_days_not_closed"));
  assertEquals(1L,quality(body,"referrals.escalations_unacknowledged"));
 }
 @Test void theOutcomeOfTheReceivingReviewItsReasonsAndItsDeadlineAreCounted(){
  UUID accepted=sent("URGENT");
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),accepted,"accept",ReferralTestData.action("accept",3,proof("RECEIVING_DECISION",accepted)));
  UUID rejected=sent("ROUTINE");
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),rejected,"reject",ReferralTestData.action("reject",3,proof("RECEIVING_DECISION",rejected)));
  UUID late=sent("ROUTINE");
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),late,"reject",ReferralTestData.action("reject",3,proof("RECEIVING_DECISION",late)));
  // The third decision is made to look late by moving its deadline six hours back. The deadline is immutable for the runtime, so the schema owner lifts the guards for this one synthetic change.
  admin.execute("ALTER TABLE medicuria_referral.referrals DISABLE TRIGGER USER");
  admin.update("UPDATE medicuria_referral.referrals SET response_deadline=clock_timestamp()-interval '6 hours' WHERE id=?",late);
  admin.execute("ALTER TABLE medicuria_referral.referrals ENABLE TRIGGER USER");

  var body=read(actor(STATISTICIAN,ReferralStatistics.PERMISSION));
  var rate=row(body,"referrals.acceptance_rate",Map.of());
  assertEquals("33.3",rate.get("value"));assertEquals("1",rate.get("numerator"));assertEquals("3",rate.get("denominator"));assertEquals("OBSERVED",rate.get("status"));
  assertEquals("100.0",value(body,"referrals.acceptance_rate",Map.of("priority","URGENT")));
  assertEquals("0.0",value(body,"referrals.acceptance_rate",Map.of("priority","ROUTINE")));
  assertEquals("2",value(body,"referrals.rejected_by_reason",Map.of()));
  assertEquals("2",value(body,"referrals.rejected_by_reason",Map.of("code","CAPACITY_UNAVAILABLE")));
  assertEquals("0",value(body,"referrals.withdrawn_by_reason",Map.of()));
  assertEquals("2",value(body,"referrals.decided_within_deadline",Map.of()));
  assertEquals("1",value(body,"referrals.decided_within_deadline",Map.of("priority","ROUTINE")));
  var onTime=row(body,"referrals.decided_within_deadline_rate",Map.of());
  assertEquals("66.7",onTime.get("value"));assertEquals("2",onTime.get("numerator"));assertEquals("3",onTime.get("denominator"));
  assertEquals("50.0",value(body,"referrals.decided_within_deadline_rate",Map.of("priority","ROUTINE")));
  assertEquals("100.0",value(body,"referrals.decided_within_deadline_rate",Map.of("priority","URGENT")));
  assertEquals("3",value(body,"referrals.sent_to_decision_observations",Map.of()));
  assertEquals("UNDEFINED",row(body,"referrals.returned_advice_rate",Map.of()).get("status"),"nothing was closed");
  assertEquals("0",value(body,"referrals.sent_to_attended_observations",Map.of()));
  assertEquals("UNDEFINED",row(body,"referrals.sent_to_attended_mean_hours",Map.of()).get("status"),"nobody attended yet");
 }
 @Test void noIdentifierOfAPatientReferralOrStaffMemberLeavesTheService(){
  UUID id=sent("EMERGENCY");
  String text=JsonMapper.builder().build().writeValueAsString(read(actor(STATISTICIAN,ReferralStatistics.PERMISSION)));
  for(UUID secret:List.of(id,PATIENT,CREATOR,AUTHOR,SENDER,ISSUER))assertFalse(text.contains(secret.toString()),"no identifier in the aggregates");
  assertFalse(text.contains("b".repeat(64)),"no summary digest");
  assertTrue(text.contains(DEST.toString()),"the receiving facility is a breakdown value");
 }
 @Test void theReadNeedsItsOwnPermissionAndSeesOnlyTheCallersFacility(){
  sent("ROUTINE");
  assertEquals("permission_denied",assertThrows(Problem.class,()->read(actor(STATISTICIAN,"m16:read"))).code,"m16:read does not open the aggregates");
  assertEquals("permission_denied",assertThrows(Problem.class,()->statistics.areas(actor(STATISTICIAN,"m16:read"))).code);
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.list(actor(STATISTICIAN,ReferralStatistics.PERMISSION),25)).code,
   "the aggregate permission opens no referral");
  assertEquals(Map.of("areas",List.of("referrals")),statistics.areas(actor(STATISTICIAN,ReferralStatistics.PERMISSION)));
  var elsewhere=read(new Actor(STATISTICIAN,CELL,FAC_OTHER,Set.of(ReferralStatistics.PERMISSION)));
  assertEquals("0",value(elsewhere,"referrals.initiated",Map.of()));assertEquals("0",value(elsewhere,"referrals.awaiting_response",Map.of()));
  assertEquals("1",value(read(actor(STATISTICIAN,ReferralStatistics.PERMISSION)),"referrals.initiated",Map.of()));
 }
 @Test void theContractRefusalsAreRaisedBeforeAnyRead(){
  var a=actor(STATISTICIAN,ReferralStatistics.PERMISSION);
  assertEquals("404 unknown_area",refused(()->statistics.area(a,"inpatient","2026-12-01","2026-12-08","UTC")));
  assertEquals("400 invalid_period",refused(()->statistics.area(a,"referrals",null,"2026-12-08","UTC")));
  assertEquals("400 invalid_period",refused(()->statistics.area(a,"referrals","2026-12-08","2026-12-01","UTC")));
  assertEquals("400 invalid_zone",refused(()->statistics.area(a,"referrals","2026-12-01","2026-12-08","Nowhere/Land")));
 }
}
