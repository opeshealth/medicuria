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
 private JdbcTemplate admin,runtimeJdbc;private ReferralStore store;private ReferralStatistics statistics;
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
   // Every migration in order, as an installed hospital has them: the store reads tables that later ones add (referral_notices, V563).
   try(var files=Files.list(Path.of("db","migration"))){for(Path file:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(file));}
  }
  var runtime=ds("medicuria_referral_runtime","m16-ci-only");
  var jdbc=new JdbcTemplate(runtime);
  store=new ReferralStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
  statistics=new ReferralStatistics(store,jdbc,Clock.systemUTC());
  runtimeJdbc=jdbc;
 }
 private UUID proof(String kind,UUID referral){
  UUID id=key();
  admin.update("INSERT INTO medicuria_referral.authority_proofs(proof_id,cell_id,facility_id,patient_ref,referral_id,recipient_facility,kind,external_actor,issuer,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '5 hours',repeat('a',64))",id,CELL,FAC,PATIENT,referral,DEST,kind,ISSUER,"synthetic-independent-issuer");
  return id;
 }
 private UUID draft(String urgency){return draft(urgency,"SPECIALIST_REVIEW");}
 private UUID draft(String urgency,String reason){
  return id(store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,reason,"b".repeat(64),proof("PATIENT_CONSENT",null),urgency,ReferralTestData.deadline(),List.of())));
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

 @Test void theReceivingHospitalCountsAReferralOnceItWasSentAndTheSenderDoesNot(){
  draft("ROUTINE");sent("URGENT");
  var receiver=new Actor(STATISTICIAN,CELL,DEST,Set.of(ReferralStatistics.PERMISSION));
  var body=read(receiver);
  assertEquals("1",value(body,"referrals.incoming",Map.of()),"the draft is not received yet");
  assertEquals("1",value(body,"referrals.incoming",Map.of("facility",FAC.toString())));
  assertEquals("0",value(body,"referrals.sent",Map.of()));
  assertEquals("0",value(read(actor(STATISTICIAN,ReferralStatistics.PERMISSION)),"referrals.incoming",Map.of()));
 }
 @Test void anEmptyFacilityReportsRealZerosAndUndefinedDurations(){
  var body=read(actor(STATISTICIAN,ReferralStatistics.PERMISSION));
  for(var indicator:list(body,"indicators"))assertNotNull(row(body,(String)indicator.get("key"),Map.of()),"every indicator has a facility total");
  assertEquals("0",value(body,"referrals.initiated",Map.of()));assertEquals("OBSERVED",row(body,"referrals.initiated",Map.of()).get("status"));
  var mean=row(body,"referrals.sent_to_decision_mean_hours",Map.of());
  assertEquals("UNDEFINED",mean.get("status"));assertNull(mean.get("value"));assertEquals("0",mean.get("denominator"));
  assertEquals("UNDEFINED",row(body,"referrals.sent_to_closed_median_hours",Map.of()).get("status"));
  assertEquals(3,list(body,"notCaptured").size());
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
 // ------------------------------------------------------------------ the hospital's reason groups (V007)
 private ReferralStatisticsSettings settings(){
  return new ReferralStatisticsSettings(store,runtimeJdbc,JsonMapper.builder().build());
 }
 private static ReferralStatisticsSettings.Change change(Object value,long version){
  return new ReferralStatisticsSettings.Change(value,version,"Synthetic board decision",UUID.randomUUID());
 }
 private static String problem(Runnable r){return assertThrows(Problem.class,r::run).code;}

 @Test void reasonGroupsAreCountedOnceTheHospitalSetsThemAndUngroupedCodesStayVisible(){
  draft("ROUTINE","SPECIALIST_REVIEW");draft("ROUTINE","SPECIALIST_REVIEW");draft("URGENT","DIAGNOSTIC_IMAGING");draft("ROUTINE","SYN_OTHER_REASON");
  Actor statistician=actor(STATISTICIAN,ReferralStatistics.PERMISSION);
  var before=read(statistician);
  assertTrue(list(before,"notCaptured").stream().anyMatch(g->"referrals.by_reason_group".equals(g.get("key"))&&"NEEDS_HOSPITAL_DEFINITION".equals(g.get("reason"))),"unset: needs hospital definition");
  assertTrue(list(before,"indicators").stream().noneMatch(i->"referrals.by_reason_group".equals(i.get("key"))));

  var s=settings();
  Actor configurer=actor(UUID.randomUUID(),ReferralStatisticsSettings.EDIT);
  assertEquals(0L,s.view(statistician,ReferralStatisticsSettings.REASON_GROUPS).get("version"));
  assertEquals(Boolean.FALSE,s.view(statistician,ReferralStatisticsSettings.REASON_GROUPS).get("defined"));
  assertEquals(Boolean.FALSE,s.view(statistician,ReferralStatisticsSettings.REASON_GROUPS).get("canEdit"));
  assertEquals("permission_denied",problem(()->s.view(actor(UUID.randomUUID(),"m16:read"),ReferralStatisticsSettings.REASON_GROUPS)));
  assertEquals("permission_denied",problem(()->s.change(statistician,ReferralStatisticsSettings.REASON_GROUPS,change(Map.of("SPECIALIST_REVIEW","GROUP_A"),0))));
  assertEquals("not_found",problem(()->s.change(configurer,"other_setting",change(Map.of("SPECIALIST_REVIEW","GROUP_A"),0))));
  assertEquals("invalid_setting_value",problem(()->s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,change(Map.of("SPECIALIST_REVIEW","UNMAPPED"),0))));
  assertEquals("invalid_setting_value",problem(()->s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,
   new ReferralStatisticsSettings.Change(Map.of("SPECIALIST_REVIEW","GROUP_A"),0L," ",UUID.randomUUID()))),"a reason is required");
  assertEquals("stale_version",problem(()->s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,change(Map.of("SPECIALIST_REVIEW","GROUP_A"),3))));

  var first=change(Map.of("SPECIALIST_REVIEW","GROUP_A"),0);
  assertEquals(1L,s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,first).get("version"));
  assertEquals(1L,s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,first).get("version"),"a replayed command changes nothing");
  assertEquals("idempotency_collision",problem(()->s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,
   new ReferralStatisticsSettings.Change(Map.of("SPECIALIST_REVIEW","GROUP_B"),0L,"Synthetic board decision",first.commandId()))));
  assertEquals("stale_version",problem(()->s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,change(Map.of("SPECIALIST_REVIEW","GROUP_B"),0))));
  var second=s.change(configurer,ReferralStatisticsSettings.REASON_GROUPS,change(Map.of("SPECIALIST_REVIEW","GROUP_A","DIAGNOSTIC_IMAGING","GROUP_B"),1));
  assertEquals(2L,second.get("version"));assertEquals(Boolean.TRUE,second.get("canEdit"));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_referral.audit_events WHERE action='STATISTICS_SETTING_CHANGED' AND actor_id=?",Long.class,configurer.id()),"each change has its audit row, the replay adds none");

  var after=read(statistician);
  assertTrue(list(after,"notCaptured").stream().noneMatch(g->"referrals.by_reason_group".equals(g.get("key"))));
  assertEquals("4",value(after,"referrals.by_reason_group",Map.of()));
  assertEquals("2",value(after,"referrals.by_reason_group",Map.of("category","GROUP_A")),"the newest version is in force");
  assertEquals("1",value(after,"referrals.by_reason_group",Map.of("category","GROUP_B")));
  assertEquals("1",value(after,"referrals.by_reason_group",Map.of("category",ReferralStatisticsSettings.UNMAPPED)));
  assertEquals(1L,quality(after,"referrals.reason_codes_without_group"));

  // Append-only for everyone, and the history is kept.
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_referral.statistics_settings WHERE cell_id=? AND facility_id=?",Long.class,CELL,FAC));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_referral.statistics_settings SET reason='changed later' WHERE cell_id=?",CELL));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_referral.statistics_settings WHERE cell_id=?",CELL));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update(
   "INSERT INTO medicuria_referral.statistics_settings(cell_id,facility_id,setting_key,version,value,reason,changed_by,command_id) VALUES(?,?,'referral_reason_groups',9,'{}'::jsonb,'Synthetic gap',?,?)",
   CELL,FAC,UUID.randomUUID(),UUID.randomUUID()),"no gap in versions");
  // The runtime login may read and add, never change or remove.
  var runtime=new JdbcTemplate(ds("medicuria_referral_runtime","m16-ci-only"));
  assertEquals(Boolean.FALSE,runtime.queryForObject("SELECT has_table_privilege('medicuria_referral.statistics_settings','UPDATE') OR has_table_privilege('medicuria_referral.statistics_settings','DELETE')",Boolean.class));

  // Another facility sees nothing of it.
  var elsewhere=statistics.area(new Actor(STATISTICIAN,CELL,FAC_OTHER,Set.of(ReferralStatistics.PERMISSION)),"referrals",
   LocalDate.now(ZoneOffset.UTC).minusDays(1).toString(),LocalDate.now(ZoneOffset.UTC).toString(),"UTC");
  assertTrue(list(elsewhere,"notCaptured").stream().anyMatch(g->"referrals.by_reason_group".equals(g.get("key"))));
  assertEquals(0L,s.view(new Actor(STATISTICIAN,CELL,FAC_OTHER,Set.of(ReferralStatistics.PERMISSION)),ReferralStatisticsSettings.REASON_GROUPS).get("version"));
 }
}
