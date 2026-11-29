package org.synqoria.operations;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.synqoria.operations.domain.OperationWorkflow.Actor;
import org.synqoria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M14 on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only: every procedure, checklist item, field,
 * count item, criterion and destination below is a TEST value created through the maker-checker API; none is clinical guidance.
 */
final class M14SurgeryPgTest {
 private static final Set<String> ALL=Set.of("m14:read","m14:configure","m14:configure_approve","m14:book","m14:schedule","m14:cancel","m14:checklist",
  "m14:emergency_record","m14:emergency_approve","m14:readiness","m14:perform","m14:anaesthesia","m14:intraop","m14:recovery","m14:handover");
 private final DataSource shared=new DriverManagerDataSource(System.getenv("SYNQORIA_OPS_TEST_JDBC_URL"),
  System.getenv("SYNQORIA_OPS_TEST_DB_USER"),System.getenv("SYNQORIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("SYNQORIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("SYNQORIA_OPS_TEST_ADMIN_USER"),System.getenv("SYNQORIA_OPS_TEST_ADMIN_PASSWORD")));}
 private M14Service svc(){
  var jdbc=new JdbcTemplate(shared);var json=JsonMapper.builder().build();
  return new M14Service(new OperationsStore(jdbc,json,new DataSourceTransactionManager(shared),"synqoria_operations_runtime"),jdbc,json);
 }
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("SYNQORIA_OPS_PG_TEST")));}
 private static Map<String,Object> m(Object...v){Map<String,Object> r=new LinkedHashMap<>();for(int i=0;i<v.length;i+=2)r.put((String)v[i],v[i+1]);return r;}
 private static Map<String,Object> cmd(Object...v){Map<String,Object> r=m(v);r.put("commandId",UUID.randomUUID().toString());return r;}
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 /** One isolated cell+facility with two people, so maker-checker is genuinely independent. */
 private final class Env{
  final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),p1=UUID.randomUUID(),p2=UUID.randomUUID(),p3=UUID.randomUUID();
  final M14Service s=svc();
  Actor a(UUID who,String...perms){return new Actor(who,cell,fac,perms.length==0?ALL:Set.of(perms));}
  Actor A(){return a(p1);} Actor B(){return a(p2);} Actor C(){return a(p3);}
  void cfg(String kind,String c,String phase,boolean lat){
   var b=cmd("kind",kind,"code",c,"labelEn","Test "+c,"labelFr","Essai "+c,"requiresLaterality",lat);if(phase!=null)b.put("phase",phase);
   s.proposeConfig(A(),b);s.decideConfig(B(),cmd("kind",kind,"code",c,"activate",true),true);
  }
  void fullConfig(){
   cfg("PROCEDURE","PROC1",null,true);cfg("PROCEDURE","PROC2",null,false);cfg("ROOM","R1",null,false);cfg("ROOM","R2",null,false);
   cfg("CHECKLIST_ITEM","SI1","SIGN_IN",false);cfg("CHECKLIST_ITEM","SI2","SIGN_IN",false);cfg("CHECKLIST_ITEM","TO1","TIME_OUT",false);cfg("CHECKLIST_ITEM","SO1","SIGN_OUT",false);
   cfg("MONITORING_FIELD","F1",null,false);cfg("COUNT_ITEM","CNT1",null,false);cfg("RECOVERY_CRITERION","RC1",null,false);cfg("DESTINATION","DEST1",null,false);
   cfg("EMERGENCY_REASON","ER1",null,false);
  }
  @SuppressWarnings("unchecked") UUID book(String proc,String lat,String pri){
   return UUID.fromString((String)s.submitBooking(A(),cmd("patientRef","ext-pt-1","procedureCode",proc,"laterality",lat,"surgeonId",p3.toString(),"priority",pri)).get("caseId"));
  }
  Map<String,Object> sched(UUID id,String room,Instant st,long v){
   return s.schedule(A(),id,cmd("roomCode",room,"scheduledStart",st.toString(),"scheduledEnd",st.plus(2,ChronoUnit.HOURS).toString(),"expectedVersion",v));
  }
  void proof(UUID id){
   admin().update("INSERT INTO synqoria_operations.m14_consent_proofs(proof_id,cell_id,facility_id,case_id,external_ref,issuer_ref,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',repeat('a',64))",
    UUID.randomUUID(),cell,fac,id,"consent-"+id,"external-consent-system-synthetic");
  }
  UUID proofId(UUID id){return admin().queryForObject("SELECT proof_id FROM synqoria_operations.m14_consent_proofs WHERE case_id=?",UUID.class,id);}
  void check(UUID id,String phase,String item){s.recordChecklist(A(),id,cmd("phase",phase,"itemCode",item,"result","CONFIRMED"));}
  @SuppressWarnings("unchecked") long version(UUID id){return ((Number)((Map<String,Object>)s.details(A(),id).get("case")).get("version")).longValue();}
  @SuppressWarnings("unchecked") String state(UUID id){return (String)((Map<String,Object>)s.details(A(),id).get("case")).get("state");}
  /** Drives a case to PRE_OP_VERIFIED. */
  UUID toPreOp(){
   UUID id=book("PROC1","LEFT","ELECTIVE");sched(id,"R1",Instant.now().plus(1,ChronoUnit.DAYS),1);proof(id);
   check(id,"SIGN_IN","SI1");check(id,"SIGN_IN","SI2");
   s.confirmReadiness(A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",proofId(id).toString(),"expectedVersion",2));
   return id;
  }
  UUID toRecovery(){
   UUID id=toPreOp();check(id,"TIME_OUT","TO1");s.startProcedure(A(),id,cmd("expectedVersion",3));
   s.recordIntraop(A(),id,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",4));
   check(id,"SIGN_OUT","SO1");
   s.recordOutcome(A(),id,cmd("completedAt",Instant.now().toString(),"summary","synthetic outcome","expectedVersion",4));
   return id;
  }
 }

 @Test void shipsEmptyAndFailsClosedUntilConfigured(){
  ready();var e=new Env();
  assertEquals("procedure_not_configured",code(()->e.s.submitBooking(e.A(),cmd("patientRef","x","procedureCode","NOPE","laterality","LEFT","surgeonId",e.p3.toString(),"priority","ELECTIVE"))));
  assertTrue(e.s.listConfig(e.A(),null).isEmpty());
  assertEquals(0L,((Number)e.s.configStatus(e.A()).get("PROCEDURE")).longValue());
  // a case can exist with only a procedure+room configured, but every clinical gate still refuses
  e.cfg("PROCEDURE","P",null,false);e.cfg("ROOM","R",null,false);
  UUID id=e.book("P","NOT_APPLICABLE","ELECTIVE");e.sched(id,"R",Instant.now().plus(1,ChronoUnit.DAYS),1);e.proof(id);
  assertEquals("m14_sign_in_not_complete",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentProofId",e.proofId(id).toString(),"expectedVersion",2))));
  assertEquals("BOOKED",e.state(id));
  assertEquals("NOT_CONFIGURED",((Map<?,?>)e.s.details(e.A(),id).get("phaseStatus")).get("TIME_OUT"));
 }

 @Test void configurationIsMakerCheckerAndFrozen(){
  ready();var e=new Env();
  e.s.proposeConfig(e.A(),cmd("kind","PROCEDURE","code","PX","labelEn","a","labelFr","b"));
  assertEquals("maker_checker_denied",code(()->e.s.decideConfig(e.A(),cmd("kind","PROCEDURE","code","PX","activate",true),true)));
  assertEquals("capability_denied",code(()->e.s.decideConfig(e.a(e.p2,"m14:read"),cmd("kind","PROCEDURE","code","PX","activate",true),true)));
  assertEquals("procedure_not_configured",code(()->e.s.submitBooking(e.A(),cmd("patientRef","x","procedureCode","PX","laterality","LEFT","surgeonId",e.p3.toString(),"priority","ELECTIVE"))));
  e.s.decideConfig(e.B(),cmd("kind","PROCEDURE","code","PX","activate",true),true);
  assertEquals("invalid_config_state",code(()->e.s.decideConfig(e.B(),cmd("kind","PROCEDURE","code","PX","activate",true),true)));
  assertThrows(Exception.class,()->admin().update("UPDATE synqoria_operations.m14_config_entries SET label_en='changed' WHERE code='PX' AND cell_id=?",e.cell));
  assertThrows(Exception.class,()->admin().update("DELETE FROM synqoria_operations.m14_config_entries WHERE code='PX' AND cell_id=?",e.cell));
  assertEquals("invalid_phase",code(()->e.s.proposeConfig(e.A(),cmd("kind","CHECKLIST_ITEM","code","Q","labelEn","a","labelFr","b"))));
  e.s.decideConfig(e.B(),cmd("kind","PROCEDURE","code","PX","activate",false),false);
  assertEquals("procedure_not_configured",code(()->e.s.submitBooking(e.A(),cmd("patientRef","x","procedureCode","PX","laterality","LEFT","surgeonId",e.p3.toString(),"priority","ELECTIVE"))));
 }

 @Test void fullLifecycleWithGatesAndAudit(){
  ready();var e=new Env();e.fullConfig();
  UUID id=e.book("PROC1","LEFT","ELECTIVE");
  assertEquals("PROPOSED",e.state(id));
  // laterality is required for PROC1
  assertEquals("m14_laterality_required",code(()->e.book("PROC1","NOT_APPLICABLE","ELECTIVE")));
  assertEquals("invalid_case_state",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",UUID.randomUUID().toString(),"expectedVersion",1))));
  assertEquals("room_not_configured",code(()->e.sched(id,"NOROOM",Instant.now().plus(1,ChronoUnit.DAYS),1)));
  e.sched(id,"R1",Instant.now().plus(1,ChronoUnit.DAYS),1);
  assertEquals("BOOKED",e.state(id));
  // no consent basis, wrong site, incomplete sign-in, bad proof: all refuse and the case stays BOOKED
  assertEquals("consent_basis_required",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","expectedVersion",2))));
  assertEquals("identity_confirmation_required",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",false,"confirmedLaterality","LEFT","consentProofId",UUID.randomUUID().toString(),"expectedVersion",2))));
  e.proof(id);var pid=e.proofId(id);
  assertEquals("m14_site_mismatch",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","RIGHT","consentProofId",pid.toString(),"expectedVersion",2))));
  assertEquals("m14_sign_in_not_complete",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",pid.toString(),"expectedVersion",2))));
  e.check(id,"SIGN_IN","SI1");
  assertEquals("m14_checklist_item_not_configured",code(()->e.check(id,"SIGN_IN","UNKNOWN")));
  assertEquals("m14_checklist_wrong_case_state",code(()->e.check(id,"TIME_OUT","TO1")));
  assertEquals("INCOMPLETE",((Map<?,?>)e.s.details(e.A(),id).get("phaseStatus")).get("SIGN_IN"));
  e.check(id,"SIGN_IN","SI2");
  assertEquals("m14_consent_proof_invalid",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",UUID.randomUUID().toString(),"expectedVersion",2))));
  assertEquals("stale_version",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",pid.toString(),"expectedVersion",1))));
  // the DB itself refuses to skip the gate even for the table owner
  assertThrows(Exception.class,()->admin().update("UPDATE synqoria_operations.m14_cases SET state='IN_PROCEDURE',version=version+1 WHERE case_id=?",id));
  admin().update("UPDATE synqoria_operations.m14_consent_proofs SET revoked_at=clock_timestamp() WHERE proof_id=?",pid);
  assertEquals("m14_consent_proof_invalid",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",pid.toString(),"expectedVersion",2))));
 }

 @Test void receivingSessionMustAuthenticateAndKeepItsCurrentGrant()throws Exception{
  ready();var e=new Env();e.fullConfig();UUID id=e.toRecovery();
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",true));
  for(UUID who:List.of(e.p1,e.p2)){
   admin().update("INSERT INTO synqoria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
    "VALUES(?,?,?,1,ARRAY['m14:handover'],true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 hour',?,'SYNTHETIC-M14')",e.cell,e.fac,who,e.p3);
  }
  var admission=new WorkforceAdmission(new JdbcTemplate(shared),new DataSourceTransactionManager(shared));
  try(var http=new M14ReceiptHttpFixture(new M14Api(admission,e.s))){
   String sender=http.token(e.p1,e.cell,e.fac),receiver=http.token(e.p2,e.cell,e.fac);
   var offer=cmd("receiverId",e.p2.toString(),"receiverName","Synthetic receiver","destinationCode","DEST1","expectedVersion",5);
   var started=http.send(id,"",offer,sender).getResponse();assertEquals(200,started.getStatus(),started.getContentAsString());
   var requestId=JsonMapper.builder().build().readTree(started.getContentAsString()).get("requestId").asString();
   var ack=cmd("requestId",requestId,"expectedVersion",5);
   assertEquals(401,http.send(id,"/acknowledge",ack,null).getResponse().getStatus());
   assertEquals(403,http.send(id,"/acknowledge",ack,sender).getResponse().getStatus());
   admin().update("UPDATE synqoria_operations.workforce_grants SET active=false WHERE cell_id=? AND facility_id=? AND actor_id=?",e.cell,e.fac,e.p2);
   assertEquals(403,http.send(id,"/acknowledge",ack,receiver).getResponse().getStatus());
   assertEquals("RECOVERY",e.state(id));
   admin().update("UPDATE synqoria_operations.workforce_grants SET active=true WHERE cell_id=? AND facility_id=? AND actor_id=?",e.cell,e.fac,e.p2);
   assertEquals(200,http.send(id,"/acknowledge",ack,receiver).getResponse().getStatus());
   assertEquals(200,http.send(id,"/acknowledge",ack,receiver).getResponse().getStatus());
   assertEquals("COMPLETED",e.state(id));
  }
 }

 @Test void fullHappyPathToCompletion(){
  ready();var e=new Env();e.fullConfig();
  UUID id=e.toPreOp();
  assertEquals("PRE_OP_VERIFIED",e.state(id));
  // anaesthesia assessment before the procedure; RECORD only during the procedure; unknown field refused
  e.s.recordAnaesthesia(e.A(),id,cmd("entryKind","ASSESSMENT","fieldCode","F1","value","synthetic value","observedAt",Instant.now().toString()));
  assertEquals("m14_anaesthesia_record_needs_procedure",code(()->e.s.recordAnaesthesia(e.A(),id,cmd("entryKind","RECORD","fieldCode","F1","value","v","observedAt",Instant.now().toString()))));
  assertEquals("m14_monitoring_field_not_configured",code(()->e.s.recordAnaesthesia(e.A(),id,cmd("entryKind","ASSESSMENT","fieldCode","FX","value","v","observedAt",Instant.now().toString()))));
  assertEquals("m14_gate_time_out_not_complete",code(()->e.s.startProcedure(e.A(),id,cmd("expectedVersion",3))));
  e.check(id,"TIME_OUT","TO1");
  e.s.startProcedure(e.A(),id,cmd("expectedVersion",3));
  assertEquals("IN_PROCEDURE",e.state(id));
  assertEquals("invalid_case_state",code(()->e.s.cancel(e.A(),id,cmd("reason","r","expectedVersion",4))));
  e.s.recordAnaesthesia(e.A(),id,cmd("entryKind","RECORD","fieldCode","F1","value","during","observedAt",Instant.now().toString()));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","TEAM_MEMBER","staffId",e.p3.toString(),"value","role-x"));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","SPECIMEN","value","specimen label","note","to lab"));
  // counts: none yet, then a discrepancy needs a note, then fine
  assertEquals("m14_counts_incomplete",code(()->e.s.recordOutcome(e.A(),id,cmd("completedAt",Instant.now().toString(),"summary","s","expectedVersion",4))));
  assertEquals("count_discrepancy_note_required",code(()->e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",3))));
  assertEquals("m14_count_item_not_configured",code(()->e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","itemCode","ZZ","countBefore",1,"countAfter",1))));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",3,"note","recount ordered"));
  assertEquals("m14_gate_sign_out_not_complete",code(()->e.s.recordOutcome(e.A(),id,cmd("completedAt",Instant.now().toString(),"summary","s","expectedVersion",4))));
  e.check(id,"SIGN_OUT","SO1");
  e.s.recordOutcome(e.A(),id,cmd("completedAt",Instant.now().toString(),"summary","synthetic outcome","expectedVersion",4));
  assertEquals("RECOVERY",e.state(id));
  // recovery: handover needs every configured criterion met and a configured destination
  assertEquals("m14_recovery_criteria_not_met",code(()->e.s.requestHandover(e.A(),id,cmd("destinationCode","DEST1","receiverName","Receiver","receiverId",e.p2.toString(),"expectedVersion",5))));
  assertEquals("m14_recovery_criterion_not_configured",code(()->e.s.assessRecovery(e.A(),id,cmd("criterionCode","NOPE","met",true))));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",false,"observation","not yet"));
  assertEquals("m14_recovery_criteria_not_met",code(()->e.s.requestHandover(e.A(),id,cmd("destinationCode","DEST1","receiverName","Receiver","receiverId",e.p2.toString(),"expectedVersion",5))));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",true));
  assertEquals("m14_destination_not_configured",code(()->e.s.requestHandover(e.A(),id,cmd("destinationCode","NOWHERE","receiverName","Receiver","receiverId",e.p2.toString(),"expectedVersion",5))));
  assertTrue(assertThrows(Exception.class,()->admin().update("UPDATE synqoria_operations.m14_cases SET state='COMPLETED',version=version+1 WHERE case_id=?",id)).getMessage().contains("m14_gate_handover_missing"));
  var offer=cmd("destinationCode","DEST1","receiverName","Receiver","receiverId",e.p2.toString(),"expectedVersion",5);
  assertEquals("invalid_receiver",code(()->e.s.requestHandover(e.A(),id,cmd("destinationCode","DEST1","receiverName","Receiver","expectedVersion",5))));
  var self=new LinkedHashMap<>(offer);self.put("receiverId",e.p1.toString());
  assertEquals("independent_receiver_required",code(()->e.s.requestHandover(e.A(),id,self)));
  var first=e.s.requestHandover(e.A(),id,offer);
  assertEquals(first.get("requestId"),e.s.requestHandover(e.A(),id,offer).get("requestId"));
  assertEquals("RECOVERY",e.state(id));
  assertNull(e.s.details(e.A(),id).get("handover"));
  assertTrue(assertThrows(Exception.class,()->admin().update("INSERT INTO synqoria_operations.m14_handovers(cell_id,facility_id,case_id,destination_code,receiver_name,receiver_id,completed_by) VALUES(?,?,?,'DEST1','Receiver',?,?)",e.cell,e.fac,id,e.p2,e.p1)).getMessage().contains("m14_receiver_acknowledgement_required"));
  var ack=cmd("requestId",first.get("requestId"),"expectedVersion",5);
  assertEquals("assigned_receiver_required",code(()->e.s.acknowledgeHandover(e.A(),id,ack)));
  assertEquals("assigned_receiver_required",code(()->e.s.acknowledgeHandover(e.a(e.p3,"m14:handover"),id,ack)));
  assertEquals("capability_denied",code(()->e.s.acknowledgeHandover(e.a(e.p2,"m14:read"),id,ack)));
  var receiver=e.a(e.p2,"m14:handover");
  assertEquals("not_found",code(()->e.s.acknowledgeHandover(new Actor(e.p2,e.cell,UUID.randomUUID(),Set.of("m14:handover")),id,ack)));
  assertEquals("not_found",code(()->e.s.acknowledgeHandover(new Actor(e.p2,UUID.randomUUID(),e.fac,Set.of("m14:handover")),id,ack)));
  var second=e.s.requestHandover(e.A(),id,cmd("destinationCode","DEST1","receiverName","Receiver","receiverId",e.p2.toString(),
   "expectedVersion",5,"previousRequestId",first.get("requestId")));
  assertEquals("stale_handover_request",code(()->e.s.acknowledgeHandover(receiver,id,ack)));
  var accept=cmd("requestId",second.get("requestId"),"expectedVersion",5);
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",false));
  assertEquals("m14_recovery_criteria_not_met",code(()->e.s.acknowledgeHandover(receiver,id,accept)));
  assertNull(e.s.details(e.A(),id).get("handover"));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",true));
  assertEquals("COMPLETED",e.s.acknowledgeHandover(receiver,id,accept).get("state"));
  assertEquals("COMPLETED",svc().acknowledgeHandover(receiver,id,accept).get("state"));
  assertEquals(e.p2,admin().queryForObject("SELECT acknowledged_by FROM synqoria_operations.m14_handovers WHERE case_id=?",UUID.class,id));
  assertEquals("COMPLETED",e.state(id));
  var d=e.s.details(e.A(),id);
  assertNotNull(d.get("outcome"));assertNotNull(d.get("handover"));
  assertEquals(2,((List<?>)d.get("anaesthesia")).size());
  assertTrue(((List<?>)d.get("audit")).size()>=6);
  // completed evidence is immutable and the case can no longer be cancelled or deleted
  assertThrows(Exception.class,()->admin().update("UPDATE synqoria_operations.m14_handovers SET receiver_name='x' WHERE case_id=?",id));
  assertThrows(Exception.class,()->admin().update("DELETE FROM synqoria_operations.m14_cases WHERE case_id=?",id));
  assertEquals("invalid_case_state",code(()->e.s.cancel(e.A(),id,cmd("reason","r","expectedVersion",6))));
  assertEquals(((Number)admin().queryForObject("SELECT count(*) FROM synqoria_operations.m14_outbox WHERE cell_id=?",Long.class,e.cell)).longValue(),
   ((Number)admin().queryForObject("SELECT count(*) FROM synqoria_operations.m14_audit_events WHERE cell_id=?",Long.class,e.cell)).longValue());
 }

 @Test void emergencyExceptionNeedsIndependentApprovalAndAnEmergencyCase(){
  ready();var e=new Env();e.fullConfig();
  UUID elective=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  assertEquals("m14_exception_requires_open_emergency_case",code(()->e.s.recordException(e.A(),elective,cmd("scope","CONSENT","reasonCode","ER1","rationale","synthetic"))));
  UUID id=e.book("PROC2","NOT_APPLICABLE","EMERGENCY");e.sched(id,"R2",Instant.now().plus(1,ChronoUnit.HOURS),1);
  assertEquals("m14_emergency_reason_not_configured",code(()->e.s.recordException(e.A(),id,cmd("scope","CONSENT","reasonCode","NOPE","rationale","synthetic"))));
  var exc=e.s.recordException(e.A(),id,cmd("scope","CONSENT","reasonCode","ER1","rationale","synthetic reason"));
  UUID xid=UUID.fromString((String)exc.get("exceptionId"));
  e.s.recordException(e.A(),id,cmd("scope","CHECKLIST","phase","SIGN_IN","reasonCode","ER1","rationale","synthetic waiver"));
  // unapproved exception cannot be used
  assertEquals("m14_consent_exception_not_approved",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",xid.toString(),"expectedVersion",2))));
  assertEquals("maker_checker_denied",code(()->e.s.approveException(e.A(),id,xid,cmd())));
  e.s.approveException(e.B(),id,xid,cmd());
  assertEquals("decision_already_made",code(()->e.s.approveException(e.B(),id,xid,cmd())));
  // consent waived but the checklist is NOT: sign-in still blocks until its own exception is approved or the items are done
  assertEquals("m14_sign_in_not_complete",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",xid.toString(),"expectedVersion",2))));
  @SuppressWarnings("unchecked") String cx=((List<Map<String,Object>>)e.s.details(e.A(),id).get("exceptions")).stream().filter(x->"CHECKLIST".equals(x.get("scope"))).findFirst().get().get("exceptionId").toString();
  e.s.approveException(e.B(),id,UUID.fromString(cx),cmd());
  e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",xid.toString(),"expectedVersion",2));
  assertEquals("PRE_OP_VERIFIED",e.state(id));
  assertThrows(Exception.class,()->admin().update("UPDATE synqoria_operations.m14_emergency_exceptions SET rationale='tamper' WHERE exception_id=?",xid));
 }

 @Test void cancellationPreservesPreparationAndRoomsCannotDoubleBook(){
  ready();var e=new Env();e.fullConfig();
  var when=Instant.now().plus(2,ChronoUnit.DAYS);
  UUID one=e.book("PROC2","NOT_APPLICABLE","ELECTIVE"),two=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  e.sched(one,"R1",when,1);
  assertEquals("m14_room_conflict",code(()->e.sched(two,"R1",when.plus(1,ChronoUnit.HOURS),1)));
  e.sched(two,"R1",when.plus(2,ChronoUnit.HOURS),1); // adjacent is fine
  e.check(one,"SIGN_IN","SI1");
  e.s.cancel(e.A(),one,cmd("reason","patient unwell (synthetic)","expectedVersion",2));
  assertEquals("CANCELLED",e.state(one));
  assertEquals(1,((List<?>)e.s.details(e.A(),one).get("checklist")).size());
  assertEquals("invalid_case_state",code(()->e.s.cancel(e.A(),one,cmd("reason","again","expectedVersion",3))));
  UUID three=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  e.sched(three,"R1",when,1); // cancelled case freed the slot
 }

 @Test void idempotencyScopeRlsAndPermissions(){
  ready();var e=new Env();e.fullConfig();
  var body=cmd("patientRef","ext-1","procedureCode","PROC2","laterality","NOT_APPLICABLE","surgeonId",e.p3.toString(),"priority","ELECTIVE");
  var first=e.s.submitBooking(e.A(),body);var again=e.s.submitBooking(e.A(),body);
  assertEquals(first.get("caseId"),again.get("caseId"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM synqoria_operations.m14_cases WHERE cell_id=?",Long.class,e.cell));
  var changed=new LinkedHashMap<>(body);changed.put("priority","URGENT");
  assertEquals("idempotency_collision",code(()->e.s.submitBooking(e.A(),changed)));
  assertEquals("idempotency_key_required",code(()->e.s.submitBooking(e.A(),m("patientRef","x","procedureCode","PROC2","laterality","LEFT","surgeonId",e.p3.toString(),"priority","ELECTIVE"))));
  assertEquals("capability_denied",code(()->e.s.submitBooking(e.a(e.p1,"m14:read"),cmd("patientRef","x"))));
  assertEquals("capability_denied",code(()->e.s.listCases(e.a(e.p1,"m14:book"),null,null,null,10)));
  // another facility sees nothing and cannot touch the case
  Env other=new Env();
  Actor stranger=new Actor(e.p1,other.cell,other.fac,ALL);
  assertTrue(e.s.listCases(stranger,null,null,null,50).isEmpty());
  assertEquals("not_found",code(()->e.s.details(stranger,UUID.fromString((String)first.get("caseId")))));
  assertEquals("not_found",code(()->e.s.cancel(stranger,UUID.fromString((String)first.get("caseId")),cmd("reason","x","expectedVersion",1))));
  assertEquals(1,e.s.listCases(e.A(),"PROPOSED",null,null,50).size());
  assertEquals("invalid_state",code(()->e.s.listCases(e.A(),"BOGUS",null,null,50)));
 }

 @Test void statusMappingFailsClosed(){
  assertEquals(HttpStatus.NOT_FOUND,M14Api.status("not_found"));
  assertEquals(HttpStatus.CONFLICT,M14Api.status("stale_version"));
  assertEquals(HttpStatus.CONFLICT,M14Api.status("m14_room_conflict"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14Api.status("procedure_not_configured"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14Api.status("m14_gate_time_out_not_complete"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14Api.status("m14_consent_proof_invalid"));
  assertEquals(HttpStatus.BAD_REQUEST,M14Api.status("invalid_laterality"));
  assertEquals(HttpStatus.FORBIDDEN,M14Api.status("capability_denied"));
  assertEquals(HttpStatus.FORBIDDEN,M14Api.status("something_unknown"));
  assertEquals(HttpStatus.SERVICE_UNAVAILABLE,M14Api.status("database_role_denied"));
 }
}
