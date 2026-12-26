package org.medicuria.nursing;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * V507/R507 shared ward round on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role (synthetic data only): the checks of a stay
 * from the care plan, open ward-check tasks, the hospital's per-diagnosis defaults and added checks; replay, stale version and reuse of a
 * command id; append-only tables; the database recomputing "worrying" from the settings stamped on the entry; facility isolation; audit chain
 * and outbox rows in the same transaction.
 */
final class WardRoundPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static final Set<String> WARD;
 static{Set<String> s=new HashSet<>(NursingFixture.ALL);s.add("nursing_task:write");WARD=Set.copyOf(s);}
 private static final Set<String> SETTINGS_ADMIN=Set.of("clinical:workflow_rules");
 private static WardRoundJdbc ward(NursingFixture f,TrustedAccessContext a){return new WardRoundJdbc(f.scoped(a),new BedOccupancyJdbc(f.scoped(a)),NursingFixture.AUTH);}
 private static Map<String,Object> json(String s){return NursingJson.parseRichObject(s.getBytes(StandardCharsets.UTF_8));}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> checks(Map<String,Object> body){return (List<Map<String,Object>>)body.get("checks");}
 private static boolean has(Map<String,Object> body,String kind,String source){return checks(body).stream().anyMatch(c->kind.equals(c.get("kind"))&&source.equals(c.get("source")));}
 private static String wound(String look,long pain){
  return "{\"site\":\"synthetic site\",\"kind\":\"SURGICAL\",\"length\":2.5,\"width\":1,\"look\":\""+look+"\",\"exudate\":\"NONE\",\"smell\":\"NO\",\"pain\":"+pain+",\"dressing\":\"synthetic dressing\",\"nextChange\":\"TOMORROW\"}";
 }

 @Test void checksComeFromWhatIsRecordedForTheStay()throws Exception{
  ready();var f=new NursingFixture();var stay=f.admitted();var nurse=f.who(WARD);
  // nothing recorded: the install default lists vital signs for every patient, and no admission reason
  var body=ward(f,nurse).checks(nurse,stay.encounter());
  assertEquals(0L,body.get("version"));assertNull(body.get("admissionReason"));
  assertEquals(List.of(Map.of("kind","VITALS","source","DIAGNOSIS_DEFAULT")),checks(body).stream().map(c->Map.of("kind",c.get("kind"),"source",c.get("source"))).toList());
  // care plan: only the APPROVED revision of an active plan counts
  var author=f.who();
  String content="{\"title\":\"Synthetic plan\",\"activities\":[{\"description\":\"Synthetic dressing check\",\"code\":{\"system\":\""+WardCheckRules.CODE_SYSTEM+"\",\"code\":\"WOUND\",\"display\":\"Wound\"}},"
   +"{\"description\":\"Synthetic other activity\",\"code\":{\"system\":\""+NursingFixture.SYS+"\",\"code\":\"WOUND\",\"display\":\"Other system\"}}]}";
  var plan=f.plans(author).createDraft(author,UUID.randomUUID(),stay.encounter(),stay.patient(),json(content),f.now);
  assertFalse(has(ward(f,nurse).checks(nurse,stay.encounter()),"WOUND","CARE_PLAN"),"a draft plan brings no check");
  f.publishByOther(plan.planId(),plan.version());
  body=ward(f,nurse).checks(nurse,stay.encounter());
  assertTrue(has(body,"WOUND","CARE_PLAN"));
  assertEquals(1,checks(body).stream().filter(c->"CARE_PLAN".equals(c.get("source"))).count(),"another code system is not a ward check");
  // orders: an open nursing task in the ward-check category, with its due time
  var maker=f.who(Set.of("nursing_policy:propose","nursing_policy:read"));var checker=f.who(Set.of("nursing_policy:review","nursing_policy:read"));
  var pol=f.policies(maker).propose(maker,UUID.randomUUID(),new NursingPolicyJdbc.Proposal(WardCheckRules.CODE_SYSTEM,"DRIP_LINE",0,false,false,null,"SYNTHETIC-TEST-SOURCE"),f.now);
  f.policies(checker).review(checker,pol.policyId(),true,"synthetic test activation",f.now);
  Instant due=f.now.plusSeconds(7200).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
  f.tasks(author).create(author,UUID.randomUUID(),new NursingTaskJdbc.Create(stay.encounter(),stay.patient(),null,new NursingDb.Coding(WardCheckRules.CODE_SYSTEM,"DRIP_LINE","Drip line"),"Synthetic drip check","ROUTINE",due),f.now);
  body=ward(f,nurse).checks(nurse,stay.encounter());
  var order=checks(body).stream().filter(c->"ORDER".equals(c.get("source"))).findFirst().orElseThrow();
  assertEquals("DRIP_LINE",order.get("kind"));assertEquals(due.toString(),order.get("dueAt"));
  // diagnosis: the primary diagnosis is the admission reason; a per-diagnosis setting adds its checks
  f.execAdmin("INSERT INTO encounter_diagnoses(tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,status,source,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,'ICD-10','E11.9','Synthetic diagnosis','CONFIRMED','PRIMARY','ACTIVE','CLINICIAN_ENTERED',?,now())",
   f.tenant,f.fac,UUID.randomUUID(),UUID.randomUUID(),stay.encounter(),stay.patient(),UUID.randomUUID());
  body=ward(f,nurse).checks(nurse,stay.encounter());
  assertEquals("Synthetic diagnosis",body.get("admissionReason"));assertFalse(has(body,"BLOOD_SUGAR","DIAGNOSIS_DEFAULT"));
  var admin=f.who(SETTINGS_ADMIN);
  ward(f,admin).changeSettings(admin,UUID.randomUUID(),0,json("{\"*\":[\"VITALS\"],\"ICD-10:E11\":[\"BLOOD_SUGAR\"]}"),ward(f,nurse).settings(nurse).get("worryingRules"),"HOSPITAL_POLICY",f.now);
  body=ward(f,nurse).checks(nurse,stay.encounter());
  var dx=checks(body).stream().filter(c->"BLOOD_SUGAR".equals(c.get("kind"))).findFirst().orElseThrow();
  assertEquals("DIAGNOSIS_DEFAULT",dx.get("source"));assertEquals("Synthetic diagnosis",dx.get("reason"));
  // the screen's order: VITALS, BLOOD_SUGAR, WOUND, DRIP_LINE
  assertEquals(List.of("VITALS","BLOOD_SUGAR","WOUND","DRIP_LINE"),checks(body).stream().map(c->c.get("kind")).toList());
 }

 @Test void addedChecksAreVersionedReplayableAuditedAndAppendOnly()throws Exception{
  ready();var f=new NursingFixture();var stay=f.admitted();var nurse=f.who(WARD);
  UUID cmd=UUID.randomUUID();
  var first=ward(f,nurse).addCheck(nurse,cmd,stay.encounter(),0,"PAIN","Synthetic reason after surgery",f.now);
  assertFalse(first.replayed());assertEquals(1L,first.body().get("version"));
  var added=checks(first.body()).stream().filter(c->"ADDED".equals(c.get("source"))).findFirst().orElseThrow();
  assertEquals("PAIN",added.get("kind"));assertEquals("Synthetic reason after surgery",added.get("reason"));assertEquals(nurse.actorId().toString(),added.get("addedBy"));
  // a retry after a lost reply makes no duplicate and returns the same list
  var again=ward(f,nurse).addCheck(nurse,cmd,stay.encounter(),0,"PAIN","Synthetic reason after surgery",f.now);
  assertTrue(again.replayed());assertEquals(first.body(),again.body());
  assertEquals(1,f.count("SELECT count(*) FROM nursing_ward_checks WHERE encounter_id=?",stay.encounter()));
  NursingFixture.refused("command_id_reused",()->ward(f,nurse).addCheck(nurse,cmd,stay.encounter(),0,"PAIN","A different synthetic reason",f.now));
  NursingFixture.refused("version_conflict",()->ward(f,nurse).addCheck(nurse,UUID.randomUUID(),stay.encounter(),0,"OXYGEN","Synthetic stale version",f.now));
  NursingFixture.refused("already_listed",()->ward(f,nurse).addCheck(nurse,UUID.randomUUID(),stay.encounter(),1,"PAIN","Synthetic duplicate",f.now));
  assertEquals(2L,ward(f,nurse).addCheck(nurse,UUID.randomUUID(),stay.encounter(),1,"OXYGEN","Synthetic second check",f.now).body().get("version"));
  // audit chain and outbox in the same transaction (PHI-free payload)
  assertEquals(2,f.count("SELECT count(*) FROM nursing_audit_chain WHERE tenant_id=? AND facility_id=? AND operation='nursing_ward_check.added'",f.tenant,f.fac));
  assertEquals(2,f.count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND event_type='nursing_ward_check.added'",f.tenant,f.fac));
  assertFalse(f.str("SELECT payload::text FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND event_type='nursing_ward_check.added' LIMIT 1",f.tenant,f.fac).contains("Synthetic"));
  // permissions and isolation
  var viewer=f.who(Set.of("bed:read","nursing_task:read"));
  NursingFixture.refused("permission_denied",()->ward(f,viewer).addCheck(viewer,UUID.randomUUID(),stay.encounter(),2,"FLUIDS","Synthetic no permission",f.now));
  var elsewhere=f.who(f.tenant,f.fac2,WARD);
  NursingFixture.refused("encounter_not_in_bed",()->ward(f,elsewhere).checks(elsewhere,stay.encounter()));
  // append-only, for the runtime role and even for the administrator
  try(Connection c=f.runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,nurse);
   assertThrows(SQLException.class,()->f.exec(c,"UPDATE nursing_ward_checks SET reason='changed' WHERE encounter_id=?",stay.encounter()));c.rollback();}
  assertThrows(SQLException.class,()->f.execAdmin("UPDATE nursing_ward_checks SET reason='changed' WHERE encounter_id=?",stay.encounter()));
  assertThrows(SQLException.class,()->f.execAdmin("DELETE FROM nursing_ward_checks WHERE encounter_id=?",stay.encounter()));
 }

 /** PATIENT SAFETY: the page showed patient A; A has left the bed and B is in it. The round of A is refused, and never written for B. */
 @Test void aRoundIsRefusedWhenTheBedNowHoldsAnotherPatient()throws Exception{
  ready();var f=new NursingFixture();var stay=f.admitted();var other=f.admittedTo(stay.ward());
  Set<String> rights=new HashSet<>(WARD);rights.add("observation.write");var nurse=f.who(rights);
  UUID bed=UUID.fromString(f.str("SELECT bed_id::text FROM bed_assignments WHERE encounter_id=?",stay.encounter()));
  UUID otherBed=UUID.fromString(f.str("SELECT bed_id::text FROM bed_assignments WHERE encounter_id=?",other.encounter()));
  var board=new org.medicuria.facility.WardBoardJdbc(f.scoped(nurse));boolean[] none=new boolean[6];UUID command=UUID.randomUUID();
  // the stay the page showed is in the bed: recorded, and the same command again is the same round
  var mine=new org.medicuria.facility.WardBoardJdbc.Round(command,bed,stay.encounter(),"NURSING_HOURLY",none,null,null,false,"Synthetic note of A");
  assertFalse(board.recordRound(nurse,stay.ward(),mine,f.now).replayed());assertTrue(board.recordRound(nurse,stay.ward(),mine,f.now).replayed());
  // the bed the page names holds another stay: refused, nothing is written for either of them
  var stale=new org.medicuria.facility.WardBoardJdbc.Round(UUID.randomUUID(),otherBed,stay.encounter(),"PHYSICIAN_ROUND",none,null,null,false,"Synthetic note of A");
  assertEquals("bed_occupant_changed",assertThrows(BedOccupancyJdbc.Refused.class,()->board.recordRound(nurse,stay.ward(),stale,f.now)).getMessage());
  assertEquals(0,f.count("SELECT count(*) FROM ward_rounds WHERE encounter_id=?",other.encounter()));assertEquals(1,f.count("SELECT count(*) FROM ward_rounds WHERE encounter_id=?",stay.encounter()));
  var reused=new org.medicuria.facility.WardBoardJdbc.Round(command,bed,other.encounter(),"NURSING_HOURLY",none,null,null,false,"Synthetic note of A");
  assertEquals("command_id_reused",assertThrows(BedOccupancyJdbc.Refused.class,()->board.recordRound(nurse,stay.ward(),reused,f.now)).getMessage());
  // a page of an older version does not name the stay and still works
  board.recordRound(nurse,stay.ward(),new org.medicuria.facility.WardBoardJdbc.Round(UUID.randomUUID(),bed,"NURSING_HOURLY",none,null,null,false,"Synthetic older page"),f.now);
  assertEquals(2,f.count("SELECT count(*) FROM ward_rounds WHERE encounter_id=?",stay.encounter()));
 }

 /** The bed board: a real check stops "Round overdue"; the warning score is the last one recorded for the visit and stays empty until there is one. */
 @Test void theBedBoardShowsTheLastScoreAndCountsARecordedCheckAsARound()throws Exception{
  ready();var f=new NursingFixture();var stay=f.admitted();var other=f.admittedTo(stay.ward());
  Set<String> rights=new HashSet<>(WARD);rights.add("observation.write");var nurse=f.who(rights);
  UUID bed=UUID.fromString(f.str("SELECT bed_id::text FROM bed_assignments WHERE encounter_id=?",stay.encounter()));
  UUID otherBed=UUID.fromString(f.str("SELECT bed_id::text FROM bed_assignments WHERE encounter_id=?",other.encounter()));
  var board=new org.medicuria.facility.WardBoardJdbc(f.scoped(nurse),org.medicuria.nursing.api.WardCheckTimes::last);
  var before=board.boardExtras(nurse,stay.ward()).get(bed.toString());
  assertNull(before.get("lastRoundAt"));assertNull(before.get("lastNews2"),"no vital signs, no score");assertNull(before.get("lastNews2At"));
  // a check of the ward round is a round, and still no score
  Instant at=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  ward(f,nurse).record(nurse,UUID.randomUUID(),stay.encounter(),"WOUND",at,json(wound("CLEAN_HEALING",1)),f.now);
  var checked=board.boardExtras(nurse,stay.ward());
  assertEquals(at,Instant.parse((String)checked.get(bed.toString()).get("lastRoundAt")));assertNull(checked.get(bed.toString()).get("lastNews2"));
  assertNull(checked.get(otherBed.toString()).get("lastRoundAt"),"another patient's check is not this patient's round");
  // the score recorded with a round, then a later round without one: the last score stays, with its own time
  boolean[] none=new boolean[6];Instant scored=at.plusSeconds(60),later=at.plusSeconds(120);
  board.recordRound(nurse,stay.ward(),new org.medicuria.facility.WardBoardJdbc.Round(UUID.randomUUID(),bed,"NURSING_HOURLY",none,null,7,true,"Vital signs measured"),scored);
  board.recordRound(nurse,stay.ward(),new org.medicuria.facility.WardBoardJdbc.Round(UUID.randomUUID(),bed,"NURSING_HOURLY",none,2,null,false,"Pain asked"),later);
  var row=board.boardExtras(nurse,stay.ward()).get(bed.toString());
  assertEquals(7,row.get("lastNews2"));assertEquals(scored,Instant.parse((String)row.get("lastNews2At")));assertEquals(later,Instant.parse((String)row.get("lastRoundAt")));
  assertNull(board.boardExtras(nurse,stay.ward()).get(otherBed.toString()).get("lastNews2"));
 }

 @Test void entriesAreAppendOnlyAndWorryingFollowsTheHospitalSettings()throws Exception{
  ready();var f=new NursingFixture();var stay=f.admitted();var nurse=f.who(WARD);
  UUID cmd=UUID.randomUUID();Instant at=Instant.now();   // after the stay took its bed (the fixture clock f.now is older)
  var first=ward(f,nurse).record(nurse,cmd,stay.encounter(),"WOUND",at,json(wound("YELLOW_GREEN",7)),f.now);
  assertFalse(first.replayed());
  assertEquals(true,first.body().get("worrying"));assertEquals(List.of("WOUND_SIGNS_OF_INFECTION","WOUND_SEVERE_PAIN"),first.body().get("reasons"));
  assertNull(first.body().get("alertId"),"no observation-alert path exists for a ward-check entry; none is invented");
  assertEquals(nurse.actorId().toString(),first.body().get("recordedBy"));
  // replay returns the same entry; reuse with other content is refused
  var again=ward(f,nurse).record(nurse,cmd,stay.encounter(),"WOUND",at,json(wound("YELLOW_GREEN",7)),f.now);
  assertTrue(again.replayed());assertEquals(first.body(),again.body());
  NursingFixture.refused("command_id_reused",()->ward(f,nurse).record(nurse,cmd,stay.encounter(),"WOUND",at,json(wound("CLEAN_HEALING",1)),f.now));
  assertEquals(1,f.count("SELECT count(*) FROM nursing_ward_check_entries WHERE encounter_id=?",stay.encounter()));
  assertEquals(1,f.count("SELECT count(*) FROM nursing_audit_chain WHERE tenant_id=? AND facility_id=? AND operation='nursing_ward_check.entry_recorded'",f.tenant,f.fac));
  // never dated before the stay took its bed
  NursingFixture.refused("invalid_recorded_at",()->ward(f,nurse).record(nurse,UUID.randomUUID(),stay.encounter(),"WOUND",f.now.minusSeconds(86400),json(wound("CLEAN_HEALING",1)),f.now));
  // the administrator relaxes the rules: the same answers are no longer worrying, and the new settings version is stamped on the entry
  var admin=f.who(SETTINGS_ADMIN);
  NursingFixture.refused("permission_denied",()->ward(f,nurse).changeSettings(nurse,UUID.randomUUID(),0,json("{\"*\":[\"VITALS\"]}"),List.of(),"HOSPITAL_POLICY",f.now));
  UUID change=UUID.randomUUID();
  var relaxed=ward(f,admin).changeSettings(admin,change,0,json("{\"*\":[\"VITALS\"]}"),List.of(Map.of("kind","INCIDENT","always",true,"reason","INCIDENT_REPORTED")),"HOSPITAL_POLICY",f.now);
  assertEquals(1L,relaxed.body().get("version"));assertEquals(admin.actorId().toString(),relaxed.body().get("changedBy"));
  assertTrue(ward(f,admin).changeSettings(admin,change,0,json("{\"*\":[\"VITALS\"]}"),List.of(Map.of("kind","INCIDENT","always",true,"reason","INCIDENT_REPORTED")),"HOSPITAL_POLICY",f.now).replayed());
  NursingFixture.refused("version_conflict",()->ward(f,admin).changeSettings(admin,UUID.randomUUID(),0,json("{}"),List.of(),"HOSPITAL_POLICY",f.now));
  var calm=ward(f,nurse).record(nurse,UUID.randomUUID(),stay.encounter(),"WOUND",at,json(wound("YELLOW_GREEN",7)),f.now);
  assertEquals(false,calm.body().get("worrying"));assertEquals(List.of(),calm.body().get("reasons"));
  assertEquals(1,f.count("SELECT settings_version FROM nursing_ward_check_entries WHERE entry_id=?::uuid",calm.body().get("entryId")));
  // the next person reads both back, newest first, with their answers; only with the reading right, and only in this facility
  var list=ward(f,f.who(WARD)).entries(f.who(WARD),stay.encounter());
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)list.get("items");
  assertEquals(2,items.size());assertEquals(false,list.get("truncated"));
  assertEquals(Set.of(first.body().get("entryId"),calm.body().get("entryId")),Set.of(items.get(0).get("entryId"),items.get(1).get("entryId")));
  assertEquals("WOUND",items.get(0).get("kind"));assertEquals(json(wound("YELLOW_GREEN",7)),items.get(0).get("answers"));
  var noRight=f.who(Set.of("bed:read"));
  NursingFixture.refused("permission_denied",()->ward(f,noRight).entries(noRight,stay.encounter()));
  var away=f.who(f.tenant,f.fac2,WARD);
  NursingFixture.refused("encounter_not_in_bed",()->ward(f,away).entries(away,stay.encounter()));
  // another facility still has the install defaults (settings are per facility, isolated by row-level security)
  var other=f.who(f.tenant,f.fac2,WARD);
  assertEquals(0L,ward(f,other).settings(other).get("version"));
  // append-only: entries are never updated or deleted
  assertThrows(SQLException.class,()->f.execAdmin("UPDATE nursing_ward_check_entries SET worrying=false WHERE encounter_id=?",stay.encounter()));
  assertThrows(SQLException.class,()->f.execAdmin("DELETE FROM nursing_ward_check_entries WHERE encounter_id=?",stay.encounter()));
  assertThrows(SQLException.class,()->f.execAdmin("UPDATE nursing_ward_round_settings SET reason_code='OTHER' WHERE tenant_id=?",f.tenant));
  // the database recomputes "worrying": a row that disagrees with the settings in force, or stamps another settings version, is refused
  for(Object[] bad:List.of(new Object[]{1L,true,new String[]{"INCIDENT_REPORTED"}},new Object[]{0L,false,new String[]{}})){
   try(Connection c=f.runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,nurse);
    var e=assertThrows(SQLException.class,()->{try(PreparedStatement s=c.prepareStatement("INSERT INTO nursing_ward_check_entries (tenant_id,facility_id,entry_id,command_id,encounter_id,patient_id,kind,recorded_at,answers,answers_digest,settings_version,worrying,reasons,authorization_ref,recorded_by,created_at) VALUES (?,?,?,?,?,?,'WOUND',now(),?::jsonb,repeat('a',64),?,?,?,?,?,now())")){
     s.setObject(1,f.tenant);s.setObject(2,f.fac);s.setObject(3,UUID.randomUUID());s.setObject(4,UUID.randomUUID());s.setObject(5,stay.encounter());s.setObject(6,stay.patient());
     s.setString(7,NursingJson.canonical(WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING",1)))));s.setLong(8,(Long)bad[0]);s.setBoolean(9,(Boolean)bad[1]);s.setArray(10,c.createArrayOf("text",(String[])bad[2]));
     s.setString(11,NursingFixture.AUTH);s.setObject(12,nurse.actorId());s.executeUpdate();}});
    assertTrue(Set.of("23514","40001").contains(e.getSQLState()),e.getSQLState());c.rollback();
   }
  }
 }

 @Test void javaAndPostgresEvaluateTheSameWay()throws Exception{
  ready();var f=new NursingFixture();var nurse=f.who(WARD);
  List<String[]> cases=List.of(new String[]{"WOUND",wound("CLEAN_HEALING",0)},new String[]{"WOUND",wound("OPENED_UP",10)},new String[]{"WOUND",wound("BLACK_TISSUE",6)},
   new String[]{"DRIP_LINE","{\"site\":\"LEFT_ARM\",\"look\":\"PAINFUL\",\"running\":\"NO\",\"action\":\"NONE\"}"},new String[]{"DRIP_LINE","{\"site\":\"LEFT_ARM\",\"look\":\"HEALTHY\",\"running\":\"YES\",\"action\":\"FLUSHED\"}"},
   new String[]{"FALLS_SKIN","{\"fallRisk\":\"HIGH\",\"skin\":\"BROKEN\",\"mobility\":\"STAYS_IN_BED\",\"protection\":\"BED_RAILS_UP\"}"},new String[]{"INCIDENT","{\"what\":\"OTHER\",\"note\":\"synthetic\"}"});
  try(Connection c=f.runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,nurse);
   var settings=WardRoundJdbc.settings(c,nurse);assertEquals(0L,settings.version());
   for(String[] k:cases){
    var answers=WardCheckRules.answers(k[0],json(k[1]));var java=WardCheckRules.evaluate(settings.rules(),k[0],answers);
    try(PreparedStatement s=c.prepareStatement("SELECT worrying,reasons FROM nursing_ward_check_evaluate(nursing_ward_round_default_worrying_rules(),?,?::jsonb)")){
     s.setString(1,k[0]);s.setString(2,NursingJson.canonical(answers));
     try(ResultSet r=s.executeQuery()){r.next();assertEquals(java.worrying(),r.getBoolean(1),k[1]);assertEquals(java.reasons(),List.of((String[])r.getArray(2).getArray()),k[1]);}
    }
   }
   c.rollback();
  }
  assertEquals(new BigDecimal("2.5"),WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING",0))).get("length"));
 }
}
