package org.medicuria.operations.statistics;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.medicuria.operations.M14Service;
import org.medicuria.operations.OperationsActor;
import org.medicuria.operations.OperationsErrors;
import org.medicuria.operations.OperationsStore;
import org.medicuria.operations.billing.BillingConfigService;
import org.medicuria.operations.billing.BillingCore;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingService;
import org.medicuria.operations.billing.CashierService;
import org.medicuria.operations.billing.ChargeCaptureService;
import org.medicuria.operations.billing.CounterSaleService;
import org.medicuria.operations.billing.M19MoneyFigures;
import org.medicuria.operations.billing.PaymentGateway;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Statistics on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only: theatre and billing rows are made
 * through the module services with test configuration; blood rows are written by the admin connection in the states the store
 * writes them. None is a clinical or pricing value.
 */
final class OperationsStatisticsPgTest {
 private static final String ROLE="medicuria_operations_runtime";
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private final DataSource shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 @AfterEach void clear(){SecurityContextHolder.clearContext();}

 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),otherFac=UUID.randomUUID();
 private final String today=LocalDate.now(ZoneOffset.UTC).toString(),inThreeDays=LocalDate.now(ZoneOffset.UTC).plusDays(3).toString();
 private OperationsStatisticsService stats(boolean modulesOn){
  return new OperationsStatisticsService(new JdbcTemplate(shared),new DataSourceTransactionManager(shared),ROLE,module->modulesOn,
   new M19MoneyFigures(new BillingCore(new JdbcTemplate(shared),JSON,new DataSourceTransactionManager(shared),ROLE)));
 }
 private Actor actor(UUID facility,String...perms){return new Actor(UUID.randomUUID(),cell,facility,Set.of(perms));}
 private Actor statistician(UUID facility){return actor(facility,StatisticsAdmission.PERMISSION);}
 private static Map<String,Object> m(Object...v){Map<String,Object> r=new LinkedHashMap<>();for(int i=0;i<v.length;i+=2)r.put((String)v[i],v[i+1]);return r;}
 private static Map<String,Object> cmd(Object...v){Map<String,Object> r=m(v);r.put("commandId",UUID.randomUUID().toString());return r;}

 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Map<String,Object> res,String key){return (List<Map<String,Object>>)res.get(key);}
 private static Map<String,Object> row(Map<String,Object> res,String indicator,Map<String,String> breakdown){
  return list(res,"rows").stream().filter(x->indicator.equals(x.get("indicator"))&&breakdown.equals(x.get("breakdown"))).findFirst()
   .orElseThrow(()->new AssertionError("no row "+indicator+" "+breakdown));
 }
 private static String value(Map<String,Object> res,String indicator,Map<String,String> breakdown){return (String)row(res,indicator,breakdown).get("value");}
 private static long quality(Map<String,Object> res,String key){
  return ((Number)list(res,"quality").stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow().get("count")).longValue();
 }
 private static void everyIndicatorHasATotal(Map<String,Object> res,String... amountIndicators){
  Set<String> amounts=Set.of(amountIndicators);
  for(Map<String,Object> i:list(res,"indicators")){
   String key=(String)i.get("key");
   assertTrue(list(res,"rows").stream().anyMatch(x->key.equals(x.get("indicator"))&&(amounts.contains(key)?((Map<?,?>)x.get("breakdown")).keySet().equals(Set.of("currency")):((Map<?,?>)x.get("breakdown")).isEmpty())),key);
  }
 }

 // ------------------------------------------------------------------ surgery
 @Test void surgeryCountsScheduledCancelledAndRescheduledCasesOfTheCallersFacilityOnly(){
  ready();
  var jdbc=new JdbcTemplate(shared);
  M14Service s=new M14Service(new OperationsStore(jdbc,JSON,new DataSourceTransactionManager(shared),ROLE),jdbc,JSON);
  UUID p1=UUID.randomUUID(),p2=UUID.randomUUID(),surgeon=UUID.randomUUID();
  Set<String> all=Set.of("m14:read","m14:configure","m14:configure_approve","m14:book","m14:schedule","m14:cancel");
  Actor a=new Actor(p1,cell,fac,all),b=new Actor(p2,cell,fac,all);
  for(String[] c:new String[][]{{"PROCEDURE","PROC1"},{"PROCEDURE","PROC2"},{"ROOM","R1"},{"ROOM","R2"}}){
   s.proposeConfig(a,cmd("kind",c[0],"code",c[1],"labelEn","Test "+c[1],"labelFr","Essai "+c[1],"requiresLaterality",false));
   s.decideConfig(b,cmd("kind",c[0],"code",c[1],"activate",true),true);
  }
  Instant tomorrow=Instant.now().plus(1,ChronoUnit.DAYS);
  UUID elective=UUID.fromString((String)s.submitBooking(a,cmd("patientRef","ext-pt-statistics","procedureCode","PROC1","laterality","LEFT","surgeonId",surgeon.toString(),"priority","ELECTIVE")).get("caseId"));
  s.schedule(a,elective,cmd("roomCode","R1","scheduledStart",tomorrow.toString(),"scheduledEnd",tomorrow.plus(2,ChronoUnit.HOURS).toString(),"expectedVersion",1L));
  Instant later=tomorrow.plus(1,ChronoUnit.DAYS);
  s.schedule(a,elective,cmd("roomCode","R1","scheduledStart",later.toString(),"scheduledEnd",later.plus(2,ChronoUnit.HOURS).toString(),"expectedVersion",2L));
  UUID emergency=UUID.fromString((String)s.submitBooking(a,cmd("patientRef","ext-pt-statistics","procedureCode","PROC2","laterality","NOT_APPLICABLE","surgeonId",surgeon.toString(),"priority","EMERGENCY")).get("caseId"));
  s.schedule(a,emergency,cmd("roomCode","R2","scheduledStart",tomorrow.toString(),"scheduledEnd",tomorrow.plus(2,ChronoUnit.HOURS).toString(),"expectedVersion",1L));
  s.cancel(a,emergency,cmd("reason","synthetic cancellation text","expectedVersion",2L));

  Map<String,Object> res=stats(true).report(statistician(fac),"surgery",today,inThreeDays,"UTC");
  assertEquals("surgery",res.get("area"));assertEquals("UTC",res.get("zone"));
  assertEquals("2",value(res,"surgery.cases_scheduled",Map.of()));
  assertEquals("1",value(res,"surgery.cases_scheduled",Map.of("priority","EMERGENCY")));
  assertEquals("1",value(res,"surgery.cases_scheduled",Map.of("priority","ELECTIVE")));
  assertEquals("1",value(res,"surgery.cases_scheduled",Map.of("code","PROC1")));
  assertEquals("1",value(res,"surgery.cases_scheduled",Map.of("category","R2")));
  assertEquals("1",value(res,"surgery.cases_cancelled",Map.of()));
  assertEquals("1",value(res,"surgery.cases_cancelled",Map.of("code","PROC2")));
  assertEquals("1",value(res,"surgery.cases_rescheduled",Map.of()),"the second slot of the same case, counted once");
  assertEquals("1",value(res,"surgery.cases_rescheduled",Map.of("code","PROC1")));
  assertEquals("0",value(res,"surgery.cases_completed",Map.of()));
  assertEquals("1",value(res,"surgery.cases_cancelled",Map.of("status","BOOKED")),"the stage the case had reached, never the typed reason");
  assertEquals("120",value(res,"surgery.theatre_minutes_booked",Map.of()),"the cancelled case's slot is not booked time");
  assertEquals("120",value(res,"surgery.theatre_minutes_booked",Map.of("category","R1")));
  assertEquals("0",value(res,"surgery.theatre_minutes_used",Map.of()));
  assertEquals("0",value(res,"surgery.recovery_handovers",Map.of()));
  assertEquals("0",value(res,"surgery.cancelled_on_day_of_surgery",Map.of()),"cancelled today for a slot tomorrow");
  assertEquals(0,quality(res,"surgery.completed_before_recorded_start"));
  Map<String,Object> share=row(res,"surgery.emergency_share",Map.of());
  assertEquals("50.0",share.get("value"));assertEquals("1",share.get("numerator"));assertEquals("2",share.get("denominator"));
  assertEquals(0,quality(res,"surgery.in_procedure_over_24h"));
  everyIndicatorHasATotal(res);
  Set<String> gaps=new HashSet<>();for(Map<String,Object> g:list(res,"notCaptured"))gaps.add(g.get("key")+"="+g.get("reason"));
  assertTrue(gaps.containsAll(Set.of("surgery.cases_by_specialty=NO_SOURCE_FIELD","surgery.complications=NO_SOURCE_FIELD","surgery.cases_postponed=NO_SOURCE_FIELD",
   "surgery.cancellations_by_reason=NO_SOURCE_FIELD","surgery.cases_by_anaesthesia_type=NO_SOURCE_FIELD","surgery.perioperative_outcomes=NO_SOURCE_FIELD",
   "surgery.theatre_utilisation=NEEDS_HOSPITAL_DEFINITION")));

  String json=JSON.writeValueAsString(res);
  for(String secret:List.of("ext-pt-statistics","synthetic cancellation text",surgeon.toString(),elective.toString(),emergency.toString(),p1.toString(),cell.toString(),fac.toString()))
   assertFalse(json.contains(secret),"aggregates only");

  // outside the period, and another facility of the same cell: nothing
  assertEquals("0",value(stats(true).report(statistician(fac),"surgery","2020-01-01","2020-01-31","UTC"),"surgery.cases_scheduled",Map.of()));
  Map<String,Object> other=stats(true).report(statistician(otherFac),"surgery",today,inThreeDays,"UTC");
  assertEquals("0",value(other,"surgery.cases_scheduled",Map.of()));
  assertEquals(1,list(other,"rows").stream().filter(x->"surgery.cases_scheduled".equals(x.get("indicator"))).count(),"no breakdown row leaks across facilities");
  assertEquals("UNDEFINED",row(other,"surgery.emergency_share",Map.of()).get("status"));
  assertNull(row(other,"surgery.emergency_share",Map.of()).get("value"));
 }

 /** One case taken through the whole theatre pathway with test configuration, one cancelled on its planned day and one cancelled before it had a slot. */
 @Test void surgeryGivesOperatingTimeRecoveryHandoversAndCancellationsByStage(){
  ready();
  var jdbc=new JdbcTemplate(shared);
  M14Service s=new M14Service(new OperationsStore(jdbc,JSON,new DataSourceTransactionManager(shared),ROLE),jdbc,JSON);
  UUID p1=UUID.randomUUID(),p2=UUID.randomUUID(),surgeon=UUID.randomUUID();
  Set<String> all=Set.of("m14:read","m14:configure","m14:configure_approve","m14:book","m14:schedule","m14:cancel","m14:checklist",
   "m14:readiness","m14:perform","m14:anaesthesia","m14:intraop","m14:recovery","m14:handover","m14:receive");
  Actor a=new Actor(p1,cell,fac,all),b=new Actor(p2,cell,fac,all);
  for(String[] c:new String[][]{{"PROCEDURE","PROC1",null},{"ROOM","R1",null},{"CHECKLIST_ITEM","SI1","SIGN_IN"},{"CHECKLIST_ITEM","TO1","TIME_OUT"},{"CHECKLIST_ITEM","SO1","SIGN_OUT"},
    {"COUNT_ITEM","CNT1",null},{"RECOVERY_CRITERION","RC1",null},{"DESTINATION","DEST1",null}}){
   Map<String,Object> body=cmd("kind",c[0],"code",c[1],"labelEn","Test "+c[1],"labelFr","Essai "+c[1],"requiresLaterality","PROCEDURE".equals(c[0]));
   if(c[2]!=null)body.put("phase",c[2]);
   s.proposeConfig(a,body);s.decideConfig(b,cmd("kind",c[0],"code",c[1],"activate",true),true);
  }
  Instant tomorrow=Instant.now().plus(1,ChronoUnit.DAYS),inAnHour=Instant.now().plus(1,ChronoUnit.HOURS);

  UUID done=UUID.fromString((String)s.submitBooking(a,cmd("patientRef","ext-pt-statistics","procedureCode","PROC1","laterality","LEFT","surgeonId",surgeon.toString(),"priority","ELECTIVE")).get("caseId"));
  s.schedule(a,done,cmd("roomCode","R1","scheduledStart",tomorrow.toString(),"scheduledEnd",tomorrow.plus(2,ChronoUnit.HOURS).toString(),"expectedVersion",1L));
  UUID proof=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.m14_consent_proofs(proof_id,cell_id,facility_id,case_id,external_ref,issuer_ref,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',repeat('a',64))",proof,cell,fac,done,"consent-"+done,"external-consent-system-synthetic");
  s.recordChecklist(a,done,cmd("phase","SIGN_IN","itemCode","SI1","result","CONFIRMED"));
  s.confirmReadiness(a,done,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",proof.toString(),"expectedVersion",2));
  s.recordChecklist(a,done,cmd("phase","TIME_OUT","itemCode","TO1","result","CONFIRMED"));
  // V1315: the team is named and the first count made before the start
  s.recordIntraop(a,done,cmd("eventKind","TEAM_MEMBER","staffId",surgeon.toString(),"value","ASSISTANT"));
  s.recordIntraop(a,done,cmd("eventKind","COUNT","countPhase","FIRST","itemCode","CNT1","countBefore",4,"countAfter",4));
  s.startProcedure(a,done,cmd("expectedVersion",3));
  s.recordIntraop(a,done,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",4));
  s.recordChecklist(a,done,cmd("phase","SIGN_OUT","itemCode","SO1","result","CONFIRMED"));
  // the end the theatre team enters: 90 seconds after the recorded start is one whole minute of operating time
  s.recordOutcome(a,done,cmd("completedAt",Instant.now().plusSeconds(90).toString(),"summary","synthetic outcome text","expectedVersion",4));
  s.assessRecovery(a,done,cmd("criterionCode","RC1","met",true,"aldreteScore",10));
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,string_to_array('m14:receive',','),true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '12 hours',?,'SYNTHETIC-M14')",cell,fac,p2,UUID.randomUUID());
  Object request=s.requestHandover(a,done,cmd("receiverId",p2.toString(),"receiverName","Synthetic receiver","destinationCode","DEST1","expectedVersion",5,
   "situation","synthetic situation","background","synthetic background","assessment","synthetic assessment","recommendation","synthetic recommendation")).get("requestId");
  s.acknowledgeHandover(new Actor(p2,cell,fac,Set.of("m14:receive")),done,cmd("requestId",request,"expectedVersion",5,"identityConfirmed",true,"readBack","synthetic read-back"));

  UUID sameDay=UUID.fromString((String)s.submitBooking(a,cmd("patientRef","ext-pt-statistics","procedureCode","PROC1","laterality","RIGHT","surgeonId",surgeon.toString(),"priority","URGENT")).get("caseId"));
  s.schedule(a,sameDay,cmd("roomCode","R1","scheduledStart",inAnHour.toString(),"scheduledEnd",inAnHour.plus(1,ChronoUnit.HOURS).toString(),"expectedVersion",1L));
  s.cancel(a,sameDay,cmd("reason","synthetic cancellation text","expectedVersion",2L));
  UUID neverBooked=UUID.fromString((String)s.submitBooking(a,cmd("patientRef","ext-pt-statistics","procedureCode","PROC1","laterality","LEFT","surgeonId",surgeon.toString(),"priority","ELECTIVE")).get("caseId"));
  s.cancel(a,neverBooked,cmd("reason","synthetic cancellation text","expectedVersion",1L));

  Map<String,Object> res=stats(true).report(statistician(fac),"surgery",today,inThreeDays,"UTC");
  assertEquals("1",value(res,"surgery.cases_completed",Map.of()));
  assertEquals("1",value(res,"surgery.theatre_minutes_used",Map.of()),"whole minutes from the recorded start to the entered end");
  assertEquals("1",value(res,"surgery.theatre_minutes_used",Map.of("category","R1")));
  assertEquals("1",value(res,"surgery.theatre_minutes_used",Map.of("priority","ELECTIVE")));
  assertEquals("120",value(res,"surgery.theatre_minutes_booked",Map.of()),"two booked hours; the cancelled hour is left out");
  assertEquals("120",value(res,"surgery.theatre_minutes_booked",Map.of("category","R1")));
  assertEquals("1",value(res,"surgery.recovery_handovers",Map.of()));
  assertEquals("1",value(res,"surgery.recovery_handovers",Map.of("outcome","DEST1")));
  assertEquals("2",value(res,"surgery.cases_cancelled",Map.of()));
  assertEquals("1",value(res,"surgery.cases_cancelled",Map.of("status","BOOKED")));
  assertEquals("1",value(res,"surgery.cases_cancelled",Map.of("status","PROPOSED")));
  // the planned start is one hour from now: the same local day unless the test runs in the last hour of the UTC day
  boolean planned=LocalDate.ofInstant(inAnHour,ZoneOffset.UTC).equals(LocalDate.now(ZoneOffset.UTC));
  assertEquals(planned?"1":"0",value(res,"surgery.cancelled_on_day_of_surgery",Map.of()),"a case with no slot has no planned day");
  assertEquals(0,quality(res,"surgery.completed_before_recorded_start"));
  everyIndicatorHasATotal(res);
  String json=JSON.writeValueAsString(res);
  for(String secret:List.of("ext-pt-statistics","synthetic cancellation text","synthetic outcome text","Synthetic receiver","synthetic situation",surgeon.toString(),done.toString(),p2.toString()))
   assertFalse(json.contains(secret),"aggregates only");
  assertEquals("0",value(stats(true).report(statistician(otherFac),"surgery",today,inThreeDays,"UTC"),"surgery.theatre_minutes_used",Map.of()));
 }

 @Test void theStatisticsPermissionIsRequiredAndAModulePermissionIsNotEnough(){
  ready();
  OperationsStatisticsService svc=stats(true);
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->svc.report(actor(fac,"m14:read","m15:read","m19:read"),"surgery",today,today,"UTC")).getMessage());
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->svc.areas(actor(fac,"m19:read"))).getMessage());
  assertEquals(Map.of("areas",List.of("surgery","blood","finance")),svc.areas(statistician(fac)));
  assertEquals(404,assertThrows(StatisticsException.class,()->svc.report(statistician(fac),"inpatient",today,today,"UTC")).status());
  assertEquals("invalid_period",assertThrows(StatisticsException.class,()->svc.report(statistician(fac),"blood",inThreeDays,today,"UTC")).getMessage());
  assertEquals("invalid_zone",assertThrows(StatisticsException.class,()->svc.report(statistician(fac),"blood",today,today,"Nowhere/None")).getMessage());
 }

 @Test void aSwitchedOffModuleIsAnsweredWithoutFigures(){
  ready();
  Map<String,Object> res=stats(false).report(statistician(fac),"finance",today,today,"UTC");
  assertFalse(list(res,"rows").isEmpty());
  for(Map<String,Object> r:list(res,"rows")){assertEquals("NOT_APPLICABLE",r.get("status"));assertNull(r.get("value"));}
  assertTrue(list(res,"notCaptured").stream().anyMatch(g->"finance.collected_amount".equals(g.get("key"))&&"MODULE_DISABLED".equals(g.get("reason"))));
  assertTrue(list(res,"quality").isEmpty());
 }

 // ------------------------------------------------------------------ blood
 private UUID unit(JdbcTemplate ad,String product,String group,int expiresInDays,UUID intake){
  UUID id=UUID.randomUUID();
  ad.update("INSERT INTO medicuria_operations.blood_units(unit_id,cell_id,facility_id,unit_ref,product_code,group_code,origin_ref,expires_at,state,version,intake_actor,last_actor) "+
   "VALUES(?,?,?,?,?,?,'synthetic-origin',clock_timestamp()+make_interval(days=>?),'RECEIVED',1,?,?)",id,cell,fac,"U-"+id,product,group,expiresInDays,intake,intake);
  trace(ad,id,1,"RECEIVE",null,"RECEIVED",intake);
  return id;
 }
 private void trace(JdbcTemplate ad,UUID unit,long version,String action,String from,String to,UUID who){
  ad.update("INSERT INTO medicuria_operations.blood_audit_events(event_id,cell_id,facility_id,unit_id,unit_version,action,from_state,to_state,actor_id,command_id,evidence_hash) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,repeat('a',64))",UUID.randomUUID(),cell,fac,unit,version,action,from,to,who,UUID.randomUUID());
 }
 private void available(JdbcTemplate ad,UUID unit,UUID reviewer){
  ad.update("UPDATE medicuria_operations.blood_units SET state='AVAILABLE',storage_code='SYNTH-STORE',last_actor=?,version=2 WHERE unit_id=?",reviewer,unit);
  trace(ad,unit,2,"SCREEN_REVIEW","RECEIVED","AVAILABLE",reviewer);
 }

 @Test void bloodCountsUnitsByProductAndGroup(){
  ready();
  JdbcTemplate ad=admin();UUID intake=UUID.randomUUID(),reviewer=UUID.randomUUID();
  UUID discarded=unit(ad,"RBC","O+",30,intake),soon=unit(ad,"RBC","A+",3,intake),stock=unit(ad,"PLT","O+",30,intake);
  ad.update("INSERT INTO medicuria_operations.blood_screening_results(result_id,cell_id,facility_id,unit_id,test_code,result_code,recorded_by) VALUES(?,?,?,?,'T1','NEG',?)",
   UUID.randomUUID(),cell,fac,discarded,intake);
  ad.update("INSERT INTO medicuria_operations.blood_screening_results(result_id,cell_id,facility_id,unit_id,test_code,result_code,recorded_by) VALUES(?,?,?,?,'T2','NEG',?)",
   UUID.randomUUID(),cell,fac,discarded,intake);
  ad.update("UPDATE medicuria_operations.blood_units SET state='DISCARDED',last_actor=?,version=2 WHERE unit_id=?",reviewer,discarded);
  trace(ad,discarded,2,"DISCARD","RECEIVED","DISCARDED",reviewer);
  available(ad,soon,reviewer);available(ad,stock,reviewer);

  Map<String,Object> res=stats(true).report(statistician(fac),"blood",today,today,"UTC");
  assertEquals("3",value(res,"blood.units_received",Map.of()));
  assertEquals("2",value(res,"blood.units_received",Map.of("product","RBC")));
  assertEquals("2",value(res,"blood.units_received",Map.of("category","O+")));
  assertEquals("1",value(res,"blood.units_screened",Map.of()),"two results on one unit are one unit screened");
  assertEquals("1",value(res,"blood.units_discarded",Map.of()));
  assertEquals("1",value(res,"blood.units_discarded",Map.of("product","RBC")));
  assertEquals("2",value(res,"blood.units_available_at_cutoff",Map.of()));
  assertEquals("1",value(res,"blood.units_expiring_7d",Map.of()));
  assertEquals("1",value(res,"blood.units_expiring_7d",Map.of("category","A+")));
  for(String zero:List.of("blood.units_issued","blood.units_transfused","blood.units_returned","blood.transfusion_episodes","blood.reactions_reported"))
   assertEquals("0",value(res,zero,Map.of()),zero);
  assertEquals(0,quality(res,"blood.available_past_expiry"));
  everyIndicatorHasATotal(res);
  String json=JSON.writeValueAsString(res);
  for(UUID id:List.of(discarded,soon,stock,intake,reviewer))assertFalse(json.contains(id.toString()),"aggregates only");
  assertFalse(json.contains("synthetic-origin"));
  assertEquals("0",value(stats(true).report(statistician(otherFac),"blood",today,today,"UTC"),"blood.units_received",Map.of()));
 }

 @Test void bloodGivesDiscardsByStageExpiredDiscardsAndReservedRequests(){
  ready();
  JdbcTemplate ad=admin();UUID intake=UUID.randomUUID(),reviewer=UUID.randomUUID(),patient=UUID.randomUUID();
  UUID neverReleased=unit(ad,"RBC","O+",30,intake),fromStock=unit(ad,"RBC","O+",30,intake),kept=unit(ad,"PLT","A+",30,intake);
  ad.update("UPDATE medicuria_operations.blood_units SET state='DISCARDED',last_actor=?,version=2 WHERE unit_id=?",reviewer,neverReleased);
  trace(ad,neverReleased,2,"DISCARD","RECEIVED","DISCARDED",reviewer);
  available(ad,fromStock,reviewer);available(ad,kept,reviewer);
  ad.update("UPDATE medicuria_operations.blood_units SET state='DISCARDED',storage_code=NULL,last_actor=?,version=3 WHERE unit_id=?",reviewer,fromStock);
  trace(ad,fromStock,3,"DISCARD","AVAILABLE","DISCARDED",reviewer);
  // received ten days ago and out of date since yesterday; discarded today
  UUID expired=UUID.randomUUID();
  ad.update("INSERT INTO medicuria_operations.blood_units(unit_id,cell_id,facility_id,unit_ref,product_code,group_code,origin_ref,received_at,expires_at,state,version,intake_actor,last_actor) "+
   "VALUES(?,?,?,?,'RBC','B+','synthetic-origin',clock_timestamp()-interval '10 days',clock_timestamp()-interval '1 day','RECEIVED',1,?,?)",expired,cell,fac,"U-"+expired,intake,intake);
  ad.update("UPDATE medicuria_operations.blood_units SET state='DISCARDED',last_actor=?,version=2 WHERE unit_id=?",reviewer,expired);
  trace(ad,expired,2,"DISCARD","RECEIVED","DISCARDED",reviewer);
  // two reservations for one request and one for another, written as the store writes them
  UUID evidence=UUID.randomUUID(),policy=UUID.randomUUID();
  ad.update("INSERT INTO medicuria_operations.blood_patient_evidence(evidence_id,cell_id,facility_id,patient_ref,kind,group_code,external_ref,authority_issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'GROUPING','O+','synthetic-evidence','synthetic-issuer',?,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day')",evidence,cell,fac,patient,reviewer);
  ad.update("INSERT INTO medicuria_operations.blood_compat_policy(policy_id,cell_id,facility_id,product_code,recipient_group_code,unit_group_code,crossmatch_required,approved_by,source_ref,valid_from,valid_until) "+
   "VALUES(?,?,?,'RBC','O+','O+',false,?,'SYNTHETIC-POLICY',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day')",policy,cell,fac,reviewer);
  for(Object[] x:new Object[][]{{neverReleased,"SYN-REQUEST-1"},{fromStock,"SYN-REQUEST-1"},{kept,"SYN-REQUEST-2"}})
   ad.update("INSERT INTO medicuria_operations.blood_reservations(reservation_id,cell_id,facility_id,unit_id,patient_ref,request_ref,grouping_evidence_id,compat_policy_id,status,reserved_by) "+
    "VALUES(?,?,?,?,?,?,?,?,'RELEASED',?)",UUID.randomUUID(),cell,fac,x[0],patient,x[1],evidence,policy,reviewer);

  Map<String,Object> res=stats(true).report(statistician(fac),"blood",today,today,"UTC");
  assertEquals("3",value(res,"blood.units_discarded",Map.of()));
  assertEquals("2",value(res,"blood.units_discarded",Map.of("status","RECEIVED")),"discarded before release");
  assertEquals("1",value(res,"blood.units_discarded",Map.of("status","AVAILABLE")),"discarded out of stock");
  assertEquals("3",value(res,"blood.units_discarded",Map.of("product","RBC")));
  assertEquals("1",value(res,"blood.units_discarded_expired",Map.of()));
  assertEquals("1",value(res,"blood.units_discarded_expired",Map.of("category","B+")));
  assertEquals("3",value(res,"blood.units_reserved",Map.of()));
  assertEquals("2",value(res,"blood.requests_reserved",Map.of()),"one request with two units is one request");
  assertEquals("1",value(res,"blood.requests_reserved",Map.of("product","RBC")));
  assertEquals("1",value(res,"blood.requests_reserved",Map.of("product","PLT")));
  everyIndicatorHasATotal(res);
  Set<String> gaps=new HashSet<>();for(Map<String,Object> g:list(res,"notCaptured"))gaps.add(g.get("key")+"="+g.get("reason"));
  assertEquals(Set.of("blood.units_collected=NO_SOURCE_FIELD","blood.requests=NO_SOURCE_FIELD","blood.unmet_requests=NO_SOURCE_FIELD","blood.discards_by_reason=NO_SOURCE_FIELD"),gaps);
  String json=JSON.writeValueAsString(res);
  for(String secret:List.of("SYN-REQUEST-1","SYN-REQUEST-2",patient.toString(),expired.toString(),evidence.toString()))assertFalse(json.contains(secret),"aggregates only");
  Map<String,Object> other=stats(true).report(statistician(otherFac),"blood",today,today,"UTC");
  assertEquals("0",value(other,"blood.units_discarded",Map.of()));assertEquals("0",value(other,"blood.requests_reserved",Map.of()));
 }

 // ------------------------------------------------------------------ finance
 /** One facility with the minimal (test-created, maker-checker) billing configuration: currency XTS with 2 minor digits. */
 private final class Billing {
  final BillingCore core=new BillingCore(new JdbcTemplate(shared),JSON,new DataSourceTransactionManager(shared),ROLE);
  final BillingConfigService config=new BillingConfigService(core);
  final BillingService billing=new BillingService(core);
  final CashierService cashier=new CashierService(core,billing,new StaticListableBeanFactory().getBeanProvider(PaymentGateway.class));
  final Actor maker=actor(fac,"m19:config","m19:read"),approver=actor(fac,"m19:config_approve","m19:read"),
   clerk=actor(fac,"m19:capture","m19:post","m19:invoice","m19:read"),issuer=actor(fac,"m19:issue","m19:read"),till=actor(fac,"m19:cashier","m19:read");
  Cmd c(Actor a){return new Cmd(a,UUID.randomUUID());}
  void cfg(String kind,Map<String,Object> body){var r=config.create(c(maker),kind,body);config.approve(c(approver),kind,(String)r.get("key"));}
  UUID id(Map<String,Object> r,String k){return UUID.fromString(String.valueOf(r.get(k)));}
  Billing(){
   cfg("currencies",m("code","XTS","minorDigits",2));
   for(String[] x:new String[][]{{"A_AR","ASSET","DEBIT"},{"A_PAYER","ASSET","DEBIT"},{"A_CLEAR","ASSET","DEBIT"},{"A_CASH","ASSET","DEBIT"},{"A_TAX","LIABILITY","CREDIT"},{"A_REV","REVENUE","CREDIT"}})
    cfg("ledger-accounts",m("code",x[0],"name","Test "+x[0],"accountType",x[1],"normalSide",x[2]));
   cfg("system-accounts",m("role","PATIENT_RECEIVABLE","accountCode","A_AR"));
   cfg("system-accounts",m("role","PAYER_RECEIVABLE","accountCode","A_PAYER"));
   cfg("system-accounts",m("role","PAYER_SETTLEMENT_CLEARING","accountCode","A_CLEAR"));
   cfg("system-accounts",m("role","TAX_PAYABLE","accountCode","A_TAX"));
   cfg("charge-codes",m("code","REG","description","Test registration fee","currency","XTS","revenueAccountCode","A_REV"));
   cfg("tariff-prices",m("chargeCode","REG","currency","XTS","unitPriceMinor",500,"effectiveFrom",Instant.now().minus(1,ChronoUnit.DAYS).toString(),"basisRef","TEST-TARIFF"));
   cfg("tender-types",m("code","CASH","kind","CASH","ledgerAccountCode","A_CASH"));
  }
 }

 /** Acceptance: a patient registers, pays and leaves before consultation -> the payment is recorded in the finance report. */
 @Test void aRegistrationPaidBeforeAnyConsultationIsInTheFinanceReport(){
  ready();
  Billing f=new Billing();
  UUID patient=UUID.randomUUID();
  UUID account=f.id(f.billing.openAccount(f.c(f.clerk),m("patientRef",patient.toString(),"currency","XTS")),"accountId");
  UUID charge=f.id(f.billing.capture(f.c(f.clerk),m("accountId",account.toString(),"chargeCode","REG","quantity",1,"sourceKind","REGISTRATION","sourceRef","reg-"+UUID.randomUUID())),"chargeId");
  f.billing.post(f.c(f.clerk),charge,m());
  UUID invoice=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");
  f.billing.issueInvoice(f.c(f.issuer),invoice,m());
  f.cashier.openShift(f.c(f.till),m("currency","XTS","openingFloatMinor",0L));
  f.cashier.pay(f.c(f.till),m("invoiceId",invoice.toString(),"tenderCode","CASH","amountMinor",500L,"businessKey","bk-"+UUID.randomUUID(),"receivedMinor",500L));
  // the registration itself, as the automatic capture records it on the date of care; no consultation exists for this patient
  admin().update("INSERT INTO medicuria_operations.m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,quantity,occurred_at) "+
   "VALUES(?,?,'REGISTRATION',?,'REG','Synthetic registration label',?,1,clock_timestamp())",cell,fac,UUID.randomUUID(),patient);

  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  Map<String,String> xts=Map.of("currency","XTS");
  assertEquals("5.00",value(res,"finance.collected_amount",xts),"the confirmed payment is collected money");
  assertEquals("5.00",value(res,"finance.collected_amount",Map.of("currency","XTS","category","CASH")));
  assertEquals("1",value(res,"finance.payments_confirmed",Map.of()));
  assertEquals("5.00",value(res,"finance.invoiced_amount",xts));
  assertEquals("1",value(res,"finance.invoices_issued",Map.of()));
  assertEquals("5.00",value(res,"finance.charges_posted_amount",xts));
  assertEquals("5.00",value(res,"finance.charges_posted_amount",Map.of("currency","XTS","service","REGISTRATION")));
  assertEquals("1",value(res,"finance.service_volume",Map.of()));
  assertEquals("1",value(res,"finance.service_volume",Map.of("service","REGISTRATION")));
  assertTrue(list(res,"rows").stream().noneMatch(x->"finance.service_volume".equals(x.get("indicator"))&&"CONSULTATION".equals(((Map<?,?>)x.get("breakdown")).get("service"))));
  assertEquals("0.00",value(res,"finance.refunded_amount",xts));assertEquals("0.00",value(res,"finance.deposits_received_amount",xts));
  assertEquals("0.00",value(res,"finance.discount_amount",xts));
  assertEquals("0.00",value(res,"finance.payer_allocated_amount",xts));
  assertEquals("0",value(res,"finance.exemptions_approved",Map.of()));
  assertEquals("0",value(res,"finance.credits_approved",Map.of()));
  assertEquals("5.00",value(res,"finance.charges_posted_amount",Map.of("currency","XTS","code","REG")),"by charge code");
  assertEquals("5.00",value(res,"finance.charges_posted_amount",Map.of("currency","XTS","category","A_REV")),"by revenue account");
  assertEquals("5.00",value(res,"finance.amount_by_payer_category",xts));
  assertEquals("5.00",value(res,"finance.amount_by_payer_category",Map.of("currency","XTS","payer","SELF_PAY")),"paid in full by the patient");
  for(String payer:List.of("EXEMPTION","CREDIT","UNPAID"))assertEquals("0.00",value(res,"finance.amount_by_payer_category",Map.of("currency","XTS","payer",payer)),payer);
  assertEquals("0.00",value(res,"finance.exemption_amount",xts));
  assertEquals("0.00",value(res,"finance.outstanding_patient_amount",xts));
  assertEquals("0.00",value(res,"finance.outstanding_payer_amount",xts));
  for(String key:List.of("finance.invoices_unsettled_over_30d","finance.charges_posted_not_invoiced_over_7d","finance.payments_pending_lookup","finance.payers_without_category"))assertEquals(0,quality(res,key),key);
  everyIndicatorHasATotal(res,AMOUNTS);
  assertTrue(list(res,"rows").stream().allMatch(x->x.get("value") instanceof String),"every figure is a decimal string");
  String json=JSON.writeValueAsString(res);
  for(String secret:List.of(patient.toString(),account.toString(),invoice.toString(),charge.toString(),"Synthetic registration label","Test registration fee",f.till.actor().toString()))
   assertFalse(json.contains(secret),"aggregates only");

  // yesterday: the payment is not there; a facility with no approved currency has no amount at all
  String yesterday=LocalDate.now(ZoneOffset.UTC).minusDays(1).toString();
  assertEquals("0.00",value(stats(true).report(statistician(fac),"finance",yesterday,yesterday,"UTC"),"finance.collected_amount",xts));
  Map<String,Object> other=stats(true).report(statistician(otherFac),"finance",today,today,"UTC");
  assertEquals("NOT_APPLICABLE",row(other,"finance.collected_amount",Map.of()).get("status"));
  assertEquals("NOT_APPLICABLE",row(other,"finance.amount_by_payer_category",Map.of()).get("status"));
  assertEquals("NOT_APPLICABLE",row(other,"finance.outstanding_patient_amount",Map.of()).get("status"));
  assertEquals("0",value(other,"finance.payments_confirmed",Map.of()));
 }

 private static final String[] AMOUNTS={"finance.invoiced_amount","finance.charges_posted_amount","finance.collected_amount","finance.deposits_received_amount","finance.refunded_amount","finance.discount_amount",
  "finance.payer_allocated_amount","finance.amount_by_payer_category","finance.exemption_amount","finance.outstanding_patient_amount","finance.outstanding_payer_amount"};
 private static final String PAYER="SYN-PAYER-A";

 /** One issued invoice of 5.00 XTS on its own account. */
 private UUID[] invoiced(Billing f){
  UUID account=f.id(f.billing.openAccount(f.c(f.clerk),m("patientRef",UUID.randomUUID().toString(),"currency","XTS")),"accountId");
  UUID charge=f.id(f.billing.capture(f.c(f.clerk),m("accountId",account.toString(),"chargeCode","REG","quantity",1,"sourceKind","REGISTRATION","sourceRef","reg-"+UUID.randomUUID())),"chargeId");
  f.billing.post(f.c(f.clerk),charge,m());
  UUID invoice=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");
  f.billing.issueInvoice(f.c(f.issuer),invoice,m());
  return new UUID[]{account,invoice};
 }
 /** An approved coverage, written in the two steps the clearance service writes (requested, then approved by someone else). */
 private void coverage(UUID account,String kind,Long limitMinor){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.m19_coverages(cell_id,facility_id,coverage_id,account_id,kind,limit_minor,basis_ref,valid_until,requested_by) "+
   "VALUES(?,?,?,?,?,?,'SYNTHETIC-BASIS',clock_timestamp()+interval '1 day',?)",cell,fac,id,account,kind,limitMinor,UUID.randomUUID());
  admin().update("UPDATE medicuria_operations.m19_coverages SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE coverage_id=?",UUID.randomUUID(),id);
 }
 /**
  * Three invoices of 5.00: the first has 3.00 allocated to a third-party payer and 1.00 paid in cash (1.00 still owed);
  * the second is on an account with an approved exemption; the third on an account with approved credit.
  */
 private void payerScenario(Billing f){
  UUID[] shared=invoiced(f),exempt=invoiced(f),credit=invoiced(f);
  f.billing.allocatePayerShare(f.c(actor(fac,"m19:payer","m19:read")),shared[1],PAYER,null,300,"bk-"+UUID.randomUUID());
  f.cashier.openShift(f.c(f.till),m("currency","XTS","openingFloatMinor",0L));
  f.cashier.pay(f.c(f.till),m("invoiceId",shared[1].toString(),"tenderCode","CASH","amountMinor",100L,"businessKey","bk-"+UUID.randomUUID(),"receivedMinor",100L));
  coverage(exempt[0],"EXEMPTION",null);
  coverage(credit[0],"CREDIT",500L);
 }
 private static String payer(Map<String,Object> res,String payer){return value(res,"finance.amount_by_payer_category",Map.of("currency","XTS","payer",payer));}

 @Test void financeSplitsTheInvoicedAmountByWhoBearsItAndGivesWhatIsStillOwed(){
  ready();
  Billing f=new Billing();
  payerScenario(f);
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  Map<String,String> xts=Map.of("currency","XTS");
  assertEquals("15.00",value(res,"finance.invoiced_amount",xts));
  assertEquals("15.00",value(res,"finance.amount_by_payer_category",xts),"the parts add up to the amount invoiced");
  assertEquals("1.00",payer(res,"SELF_PAY"));
  assertEquals("1",value(res,"finance.visits_covered_by_payer",Map.of()),"one of the three visits has a payer share");
  assertEquals("3.00",payer(res,"THIRD_PARTY_UNMAPPED"),"no payer category is defined, so the share is shown but not classified");
  assertEquals("5.00",payer(res,"EXEMPTION"));
  assertEquals("5.00",payer(res,"CREDIT"));
  assertEquals("1.00",payer(res,"UNPAID"));
  assertEquals("5.00",value(res,"finance.exemption_amount",xts));
  assertEquals("11.00",value(res,"finance.outstanding_patient_amount",xts),"1.00 unpaid, 5.00 exempt and 5.00 on credit are all still owed");
  assertEquals("3.00",value(res,"finance.outstanding_payer_amount",xts),"allocated to the payer and not settled");
  assertEquals("1",value(res,"finance.exemptions_approved",Map.of()));
  assertEquals("1",value(res,"finance.credits_approved",Map.of()));
  assertEquals(1,quality(res,"finance.payers_without_category"));
  Set<String> gaps=new HashSet<>();for(Map<String,Object> g:list(res,"notCaptured"))gaps.add(g.get("key")+"="+g.get("reason"));
  assertEquals(Set.of("finance.collected_amount_by_service=NEEDS_HOSPITAL_DEFINITION","finance.charges_by_department=NO_SOURCE_FIELD",
   "finance.third_party_amount_by_payer_category=NEEDS_HOSPITAL_DEFINITION"),gaps,"what is owed is given by age band with the usual bands while the hospital has set none");
  assertEquals("11.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS","category","DAYS_0_30")),"every invoice was issued today");
  assertEquals("3.00",value(res,"finance.outstanding_payer_amount",Map.of("currency","XTS","category","DAYS_0_30")));
  everyIndicatorHasATotal(res,AMOUNTS);
  assertFalse(JSON.writeValueAsString(res).contains(PAYER),"a payer reference is never returned, only its category");

  // invoices issued today are not in yesterday's split, but what is owed at the time of reading does not depend on the period
  String yesterday=LocalDate.now(ZoneOffset.UTC).minusDays(1).toString();
  Map<String,Object> before=stats(true).report(statistician(fac),"finance",yesterday,yesterday,"UTC");
  assertEquals("0.00",value(before,"finance.amount_by_payer_category",xts));
  assertEquals("0.00",payer(before,"SELF_PAY"));
  assertEquals("11.00",value(before,"finance.outstanding_patient_amount",xts));
 }

 /**
  * The hospital's payer categories are the facility setting M19 / statistics_payer_categories. The settings table
  * module list includes it since V441.
  */
 @Test void financeUsesTheHospitalsOwnPayerCategoriesOnceTheyAreSet(){
  ready();
  String modules=admin().queryForObject("SELECT string_agg(pg_get_constraintdef(oid),' ') FROM pg_constraint WHERE conrelid='medicuria_operations.facility_settings'::regclass AND contype='c'",String.class);
  // V441 widened the list; later migrations (V538, V621) rewrite it as ANY('{...}'::text[]), so M19 may appear without quotes.
  assertTrue(modules!=null&&modules.matches("(?s).*\\bM19\\b.*"),"facility_settings must accept module M19 (V441)");
  Billing f=new Billing();
  payerScenario(f);
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",cell,fac,
   OperationsStatisticsService.PAYER_CATEGORIES_MODULE,OperationsStatisticsService.PAYER_CATEGORIES_KEY,
   "[{\"payer\":\""+PAYER+"\",\"category\":\"INSURANCE\"},{\"payer\":\"SYN-PAYER-B\",\"category\":\"not a code\"},{\"payer\":\"SYN-PAYER-C\",\"category\":\"UNPAID\"}]",UUID.randomUUID());
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  assertEquals("3.00",payer(res,"INSURANCE"));
  assertEquals("15.00",value(res,"finance.amount_by_payer_category",Map.of("currency","XTS")));
  assertEquals("1.00",payer(res,"UNPAID"),"a category may not take a name this service uses for its own parts");
  assertTrue(list(res,"rows").stream().noneMatch(x->"THIRD_PARTY_UNMAPPED".equals(((Map<?,?>)x.get("breakdown")).get("payer"))));
  assertEquals(0,quality(res,"finance.payers_without_category"));
  assertTrue(list(res,"notCaptured").stream().noneMatch(g->"finance.third_party_amount_by_payer_category".equals(g.get("key"))));
  assertFalse(JSON.writeValueAsString(res).contains(PAYER));
 }

 /** The settings route itself (V441, m19:config): the payer mapping and the age bands saved there are what finance uses, versioned with their reason. */
 @Test void financeUsesWhatTheHospitalSavesThroughTheM19SettingsRoute(){
  ready();
  Billing f=new Billing();
  payerScenario(f);
  var jdbc=new JdbcTemplate(shared);
  var settings=new org.medicuria.operations.FacilitySettings(new OperationsStore(jdbc,JSON,new DataSourceTransactionManager(shared),ROLE),jdbc,JSON,15);
  Actor reader=actor(fac,"m19:read"),editor=actor(fac,"m19:read","m19:config");
  assertEquals(Boolean.FALSE,settings.view(reader,"M19").get("canEdit"));
  assertEquals(Boolean.TRUE,settings.view(editor,"M19").get("canEdit"));
  var mapping=List.of(Map.of("payer",PAYER,"category","INSURANCE"));
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->settings.change(actor(fac,"m19:read","m19:configure"),"M19",
   OperationsStatisticsService.PAYER_CATEGORIES_KEY,new org.medicuria.operations.FacilitySettings.Change(mapping,0L,"Synthetic board decision",UUID.randomUUID())),"M19 edits need m19:config");
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->settings.change(editor,"M19",OperationsStatisticsService.PAYER_CATEGORIES_KEY,
   new org.medicuria.operations.FacilitySettings.Change(List.of(Map.of("payer",PAYER,"category","UNPAID")),0L,"Synthetic board decision",UUID.randomUUID())),"reserved name");
  settings.change(editor,"M19",OperationsStatisticsService.PAYER_CATEGORIES_KEY,new org.medicuria.operations.FacilitySettings.Change(mapping,0L,"Synthetic board decision",UUID.randomUUID()));
  settings.change(editor,"M19",OperationsStatisticsService.AGEING_KEY,new org.medicuria.operations.FacilitySettings.Change(List.of(15,45),0L,"Synthetic board decision",UUID.randomUUID()));
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  assertEquals("3.00",payer(res,"INSURANCE"));
  assertEquals(0,quality(res,"finance.payers_without_category"));
  assertTrue(list(res,"notCaptured").stream().noneMatch(g->"finance.third_party_amount_by_payer_category".equals(g.get("key"))));
  assertTrue(list(res,"rows").stream().anyMatch(x->"DAYS_0_15".equals(((Map<?,?>)x.get("breakdown")).get("category"))),"the hospital's own age bands");
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND module_id='M19'",Long.class,cell,fac));
  Map<String,Object> elsewhere=stats(true).report(statistician(otherFac),"finance",today,today,"UTC");
  assertTrue(list(elsewhere,"notCaptured").stream().anyMatch(g->"finance.third_party_amount_by_payer_category".equals(g.get("key"))),"another facility keeps its own (unset) mapping");
 }

 /** Moves the issue date of an invoice back, in the one-step version update the invoice guard accepts. */
 private void issuedDaysAgo(UUID invoice,int days){
  admin().update("UPDATE medicuria_operations.m19_invoices SET issued_at=clock_timestamp()-make_interval(days=>?),version=version+1 WHERE invoice_id=?",days,invoice);
 }
 @Test void financeGivesWhatIsStillOwedByAgeOfTheInvoice(){
  ready();
  Billing f=new Billing();
  UUID fresh=invoiced(f)[1],month=invoiced(f)[1],old=invoiced(f)[1];
  issuedDaysAgo(month,45);issuedDaysAgo(old,100);
  f.billing.allocatePayerShare(f.c(actor(fac,"m19:payer","m19:read")),old,PAYER,null,200,"bk-"+UUID.randomUUID());
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  assertEquals("13.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS")));
  assertEquals("5.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS","category","DAYS_0_30")));
  assertEquals("5.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS","category","DAYS_31_60")));
  assertEquals("3.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS","category","DAYS_91_PLUS")),"5.00 less the 2.00 payer share");
  assertEquals("2.00",value(res,"finance.outstanding_payer_amount",Map.of("currency","XTS","category","DAYS_91_PLUS")));
  assertEquals("0.00",value(res,"finance.outstanding_payer_amount",Map.of("currency","XTS","category","DAYS_0_30")));
  assertTrue(list(res,"rows").stream().noneMatch(x->"DAYS_61_90".equals(((Map<?,?>)x.get("breakdown")).get("category"))),"a band with no invoice has no row");
  assertEquals(2,quality(res,"finance.invoices_unsettled_over_30d"));
  assertTrue(list(res,"notCaptured").stream().noneMatch(g->"finance.outstanding_by_age".equals(g.get("key"))));
  assertFalse(JSON.writeValueAsString(res).contains(fresh.toString()),"aggregates only");
 }

 @Test void ageBandsAreIncreasingWholeNumbersOfDaysAndAnythingElseIsRefused(){
  assertEquals(List.of(30,60,90),OperationsStatisticsService.ageingBands("[30, 60, 90]"));
  assertEquals(List.of(7),OperationsStatisticsService.ageingBands("[7]"));
  assertEquals(List.of("DAYS_0_30","DAYS_31_60","DAYS_61_90","DAYS_91_PLUS"),OperationsStatisticsService.ageBandCodes(OperationsStatisticsService.DEFAULT_AGEING));
  assertEquals(List.of("DAYS_0_7","DAYS_8_PLUS"),OperationsStatisticsService.ageBandCodes(List.of(7)));
  for(String bad:new String[]{"[]","[60,30]","[30,30]","[0,30]","[30,3651]","[1,2,3,4,5,6,7]","[30.5]","[-30]","[\"30\"]","{\"days\":30}","30",""})
   assertNull(OperationsStatisticsService.ageingBands(bad),bad);
  assertNull(OperationsStatisticsService.ageingBands(null));
 }

 // ------------------------------------------------------------------ admission over HTTP
 private void roster(UUID who,String...perms){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'TEST-ROSTER-STATISTICS')",cell,fac,who,perms,UUID.randomUUID());
 }
 private Jwt jwt(UUID who,String...perms){
  Instant now=Instant.now();
  return Jwt.withTokenValue("synthetic-jwt-verified-upstream").header("alg","RS256").subject(who.toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",fac.toString()).claim("medicuria_permissions",List.of(perms))
   .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",1L).build();
 }
 private void as(UUID who,String...perms){SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt(who,perms)));}

 @Test void httpAdmitsOnlyACurrentGrantThatCarriesTheStatisticsPermission()throws Exception{
  ready();
  var jdbc=new JdbcTemplate(shared);var tm=new DataSourceTransactionManager(shared);
  StatisticsAdmission admission=new StatisticsAdmission(jdbc,tm);
  MockMvc mvc=MockMvcBuilders.standaloneSetup(new OperationsStatisticsApi(admission,stats(true))).setControllerAdvice(new OperationsErrors())
   .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
  UUID statistician=UUID.randomUUID(),nurse=UUID.randomUUID(),stranger=UUID.randomUUID();
  roster(statistician,"ops:statistics_read","m14:read");roster(nurse,"m14:read","m15:read");
  String base="/api/v1/operations/statistics";

  as(statistician,"ops:statistics_read");
  mvc.perform(get(base)).andExpect(status().isOk()).andExpect(jsonPath("$.areas[0]").value("surgery")).andExpect(jsonPath("$.areas.length()").value(3));
  mvc.perform(get(base+"/blood").param("from",today).param("to",today).param("zone","Africa/Douala")).andExpect(status().isOk())
   .andExpect(jsonPath("$.area").value("blood")).andExpect(jsonPath("$.zone").value("Africa/Douala")).andExpect(jsonPath("$.from").value(today))
   .andExpect(jsonPath("$.cutoff").isString()).andExpect(jsonPath("$.rows[0].value").isString()).andExpect(jsonPath("$.rows[0].status").value("OBSERVED"));
  mvc.perform(get(base+"/finance").param("from",today).param("to",today)).andExpect(status().isOk()).andExpect(jsonPath("$.zone").value("UTC"));
  mvc.perform(get(base+"/inpatient").param("from",today).param("to",today)).andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("unknown_area"));
  mvc.perform(get(base+"/surgery").param("to",today)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_period"));
  mvc.perform(get(base+"/surgery").param("from","2024-01-01").param("to","2025-06-01")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_period"));
  mvc.perform(get(base+"/surgery").param("from",today).param("to",today).param("zone","+01:00")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_zone"));

  // a token may carry a module grant next to the statistics grant; the statistics path keeps only its own
  assertEquals(Set.of("ops:statistics_read"),admission.requireAuthoritativeGrant(jwt(statistician,"ops:statistics_read","m14:read")).permissions());
  // the statistics grant opens no module path: the M14 / M15 admission finds nothing it owns
  assertEquals("grant_denied",assertThrows(WorkflowViolation.class,()->OperationsActor.fromVerifiedJwt(jwt(statistician,"ops:statistics_read"))).getMessage());
  assertEquals(Set.of("m14:read"),OperationsActor.fromVerifiedJwt(jwt(statistician,"ops:statistics_read","m14:read")).permissions());

  as(nurse,"m14:read","m15:read");
  mvc.perform(get(base+"/surgery").param("from",today).param("to",today)).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("grant_denied"));
  as(nurse,"m14:read","ops:statistics_read");   // claimed in the token but not in the current workforce grant
  mvc.perform(get(base+"/surgery").param("from",today).param("to",today)).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("workforce_grant_not_current"));
  as(stranger,"ops:statistics_read");
  mvc.perform(get(base)).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("workforce_grant_not_current"));
  as(statistician,"ops:statistics_read","ops:anything_else");   // only the one service-wide grant is well formed
  mvc.perform(get(base)).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("grant_denied"));
 }

 @Test void aCreditNoteIsNeitherOwedNorPaid(){
  ready();
  Billing f=new Billing();
  UUID invoice=invoiced(f)[1];
  f.billing.creditNote(f.c(actor(fac,"m19:cancel_invoice","m19:read")),invoice,m("amountMinor",200,"reason","Test: counted twice"));
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  Map<String,String> xts=Map.of("currency","XTS");
  assertEquals("3.00",value(res,"finance.outstanding_patient_amount",xts));
  assertEquals("3.00",payer(res,"UNPAID"));assertEquals("2.00",payer(res,"CREDITED"));
  assertEquals("5.00",value(res,"finance.amount_by_payer_category",xts),"the parts add up to the amount invoiced");
 }

 @Test void anUnpaidCounterSaleIsNotWhatPatientsOwe(){
  ready();
  Billing f=new Billing();
  issuedDaysAgo(invoiced(f)[1],45);
  f.cfg("service-tariffs",m("sourceKind","DISPENSE","sourceCode","MED-1","chargeCode","REG"));
  UUID sale=UUID.randomUUID();
  var bill=new CounterSaleService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing)).create(new Cmd(actor(fac,"m19:counter_sale"),sale),
   m("saleId",sale.toString(),"lines",List.of(m("lineNo",1,"productCode","MED-1","description","Synthetic medicine","quantity",3))));
  issuedDaysAgo(f.id(bill,"invoiceId"),45);
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"UTC");
  assertEquals("5.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS")),"the patient's invoice, without the 15.00 of the sale");
  assertEquals(1,quality(res,"finance.invoices_unsettled_over_30d"));
 }

 @Test void theAgeOfADebtIsCountedInDaysOfTheHospital(){
  ready();
  Billing f=new Billing();
  UUID invoice=invoiced(f)[1];
  admin().update("UPDATE medicuria_operations.m19_invoices SET issued_at=((clock_timestamp() AT TIME ZONE 'Africa/Douala')::date-31+time '23:59') AT TIME ZONE 'Africa/Douala',version=version+1 WHERE invoice_id=?",invoice);
  Map<String,Object> res=stats(true).report(statistician(fac),"finance",today,today,"Africa/Douala");
  assertEquals("5.00",value(res,"finance.outstanding_patient_amount",Map.of("currency","XTS","category","DAYS_31_60")));
  assertEquals(1,quality(res,"finance.invoices_unsettled_over_30d"));
 }
}
