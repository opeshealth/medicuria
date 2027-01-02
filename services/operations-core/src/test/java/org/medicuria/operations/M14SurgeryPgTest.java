package org.medicuria.operations;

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
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M14 on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only: every procedure, checklist item, field,
 * count item, criterion and destination below is a TEST value created through the maker-checker API; none is clinical guidance.
 */
final class M14SurgeryPgTest {
 private static final Set<String> ALL=Set.of("m14:read","m14:configure","m14:configure_approve","m14:book","m14:schedule","m14:cancel","m14:checklist",
  "m14:emergency_record","m14:emergency_approve","m14:readiness","m14:perform","m14:anaesthesia","m14:intraop","m14:recovery","m14:handover","m14:receive");
 private final DataSource shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private M14Service svc(){
  var jdbc=new JdbcTemplate(shared);var json=JsonMapper.builder().build();
  return new M14Service(new OperationsStore(jdbc,json,new DataSourceTransactionManager(shared),"medicuria_operations_runtime"),jdbc,json);
 }
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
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
   admin().update("INSERT INTO medicuria_operations.m14_consent_proofs(proof_id,cell_id,facility_id,case_id,external_ref,issuer_ref,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',repeat('a',64))",
    UUID.randomUUID(),cell,fac,id,"consent-"+id,"external-consent-system-synthetic");
  }
  UUID proofId(UUID id){return admin().queryForObject("SELECT proof_id FROM medicuria_operations.m14_consent_proofs WHERE case_id=?",UUID.class,id);}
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
  /** Writes the roster row the identity issuer would write. Hours are relative to now. */
  void roster(UUID who,int from,int until,String...perms){
   admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
    "VALUES(?,?,?,1,string_to_array(?,','),true,now()+make_interval(hours=>?),now()+make_interval(hours=>?),now()+interval '12 hours',?,'SYNTHETIC-M14') "+
    "ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET permissions=EXCLUDED.permissions,active=true,shift_from=EXCLUDED.shift_from,shift_until=EXCLUDED.shift_until,valid_until=EXCLUDED.valid_until",
    cell,fac,who,String.join(",",perms),from,until,UUID.randomUUID());
  }
  Map<String,Object> offer(UUID to,Object...more){
   var b=cmd("receiverId",to.toString(),"receiverName","Synthetic receiver","destinationCode","DEST1","expectedVersion",5,
    "situation","synthetic situation","background","synthetic background","assessment","synthetic assessment","recommendation","synthetic recommendation");
   b.putAll(m(more));return b;
  }
  Map<String,Object> ack(Object requestId){return cmd("requestId",requestId,"expectedVersion",5,"identityConfirmed",true,"readBack","synthetic read-back");}
  /** A case in recovery whose criteria are met, with p2 and p4 on the roster as receivers. */
  final UUID p4=UUID.randomUUID();
  UUID readyForHandover(){
   fullConfig();UUID id=toRecovery();s.assessRecovery(A(),id,cmd("criterionCode","RC1","met",true,"aldreteScore",10));
   roster(p2,-1,1,"m14:receive");roster(p4,-1,1,"m14:receive");return id;
  }
  long count(String table,String where,Object...args){return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE cell_id='"+cell+"' AND "+where,Long.class,args);}
  /** V1315, both settings on at installation: the team is named and every count item is counted before the operation starts. */
  void teamAndFirstCount(UUID id){
   s.recordIntraop(A(),id,cmd("eventKind","TEAM_MEMBER","staffId",p3.toString(),"value","ASSISTANT"));
   s.recordIntraop(A(),id,cmd("eventKind","COUNT","countPhase","FIRST","itemCode","CNT1","countBefore",4,"countAfter",4));
  }
  UUID toRecovery(){
   UUID id=toPreOp();check(id,"TIME_OUT","TO1");teamAndFirstCount(id);s.startProcedure(A(),id,cmd("expectedVersion",3));
   s.recordIntraop(A(),id,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",4));
   check(id,"SIGN_OUT","SO1");
   s.recordOutcome(A(),id,cmd("completedAt",Instant.now().toString(),"summary","synthetic outcome","expectedVersion",4));
   return id;
  }
 }

 @Test @SuppressWarnings("unchecked") void caseDetailsUseTheSameFieldNamesAsTheCaseList(){
  ready();var e=new Env();e.fullConfig();UUID id=e.toRecovery();
  var details=(Map<String,Object>)e.s.details(e.A(),id).get("case");
  var listed=e.s.listCases(e.A(),null,null,null,200).stream().filter(c->id.toString().equals(c.get("caseId"))).findFirst().orElseThrow();
  for(String k:List.of("caseId","patientRef","procedureCode","laterality","surgeonId","priority","roomCode","scheduledStart","scheduledEnd","state","version"))
   assertEquals(listed.get(k),details.get(k),k);
  assertFalse(details.containsKey("cell_id")||details.containsKey("cellId"),"storage scope is not part of the read");
  var other=new Env();assertEquals("not_found",code(()->other.s.details(other.A(),id)));
 }

 @Test @SuppressWarnings("unchecked") void theResponsibleSurgeonSignsTheExactOperativeSummaryAndACorrectionNeedsANewSignature(){
  ready();var e=new Env();e.fullConfig();UUID early=e.toPreOp();
  var jdbc=new JdbcTemplate(shared);var store=new OperationsStore(jdbc,NativeSigningFixture.JSON,new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  var signing=new NativeSigningService(store,jdbc,NativeSigningFixture.keys());
  var svc=new M14OperativeSummaryService(store,jdbc,new M14Service(store,jdbc,NativeSigningFixture.JSON),signing);
  var surgeon=e.a(e.p3,"m14:read","m14:sign");var nurse=e.a(e.p1,"m14:read","m14:intraop");var officer=new Actor(e.p2,e.cell,e.fac,Set.of("m31:approve","m14:read","m14:sign"));
  java.util.function.BiFunction<Long,String,M14OperativeSummaryService.PrepareRequest> prep=(v,x)->new M14OperativeSummaryService.PrepareRequest("fr",x,v,UUID.randomUUID());
  assertEquals("m14_summary_outcome_missing",code(()->svc.prepare(nurse,early,prep.apply(0L,null))));
  admin().update("UPDATE medicuria_operations.m14_cases SET state='CANCELLED',cancel_reason='synthetic',version=version+1 WHERE case_id=?",early);
  UUID id=e.toRecovery();
  assertNull(svc.read(nurse,id).get("current"));assertEquals("capability_denied",code(()->svc.prepare(e.a(e.p1,"m14:read"),id,prep.apply(0L,null))));
  assertEquals("invalid_amendment",code(()->svc.prepare(nurse,id,prep.apply(0L,"too early"))));
  var first=prep.apply(0L,null);var one=svc.prepare(nurse,id,first);assertEquals(one.get("contentDigest"),svc.prepare(nurse,id,first).get("contentDigest"));
  String text=(String)one.get("text");assertTrue(text.contains("synthetic outcome")&&text.contains("CNT1 | 4 | 4")&&text.contains("Chirurgien responsable : "+e.p3),text);
  assertEquals(store.sha(text),one.get("contentDigest"));assertEquals("stale_version",code(()->svc.prepare(nurse,id,prep.apply(0L,null))));
  NativeSigningFixture.apply(signing,officer,NativeSigningFixture.settings(0,java.util.List.of()));
  UUID key=UUID.fromString((String)signing.request(surgeon,new NativeSigningService.CommandRequest(UUID.randomUUID())).get("credentialId"));
  signing.decide(officer,key,new NativeSigningService.DecisionRequest(true,10,UUID.randomUUID()));
  java.util.function.BiFunction<Actor,Map<String,Object>,M14OperativeSummaryService.SignRequest> sign=(a,v)->new M14OperativeSummaryService.SignRequest(((Number)v.get("version")).longValue(),
   (String)v.get("contentDigest"),NativeSigningFixture.attest(a,"SYNTHETIC_OPERATE"),UUID.randomUUID());
  assertEquals("capability_denied",code(()->svc.sign(nurse,id,sign.apply(nurse,one))));
  assertEquals("responsible_surgeon_required",code(()->svc.sign(officer,id,sign.apply(officer,one))));
  assertEquals("document_content_changed",code(()->svc.sign(surgeon,id,new M14OperativeSummaryService.SignRequest(1,"a".repeat(64),NativeSigningFixture.attest(surgeon,"SYNTHETIC_OPERATE"),UUID.randomUUID()))));
  assertEquals("signing_privilege_missing",code(()->svc.sign(surgeon,id,new M14OperativeSummaryService.SignRequest(1,(String)one.get("contentDigest"),NativeSigningFixture.attest(surgeon,"SYNTHETIC_SIGN"),UUID.randomUUID()))));
  var request=sign.apply(surgeon,one);var done=svc.sign(surgeon,id,request);assertEquals(done,svc.sign(surgeon,id,request));
  assertEquals("signature_already_recorded",code(()->svc.sign(surgeon,id,sign.apply(surgeon,one))));
  var read=(List<Map<String,Object>>)svc.read(nurse,id).get("signatures");assertEquals("VALID",read.getFirst().get("status"));assertEquals(e.p3.toString(),read.getFirst().get("signerId"));
  // a correction is a further version without a signature
  var two=svc.prepare(surgeon,id,prep.apply(1L,"Synthetic correction"));assertTrue(((String)two.get("text")).contains("Synthetic correction"));assertNotEquals(one.get("contentDigest"),two.get("contentDigest"));
  assertEquals("stale_version",code(()->svc.sign(surgeon,id,sign.apply(surgeon,one))));
  assertTrue(((List<Map<String,Object>>)svc.read(nurse,id).get("signatures")).stream().noneMatch(s->((Number)s.get("version")).longValue()==2));
  svc.sign(surgeon,id,sign.apply(surgeon,two));assertEquals(2,((List<?>)svc.read(nurse,id).get("signatures")).size());
  signing.revokeSignature(surgeon,UUID.fromString((String)done.get("signatureId")),new NativeSigningService.RevokeRequest("WRONG_CONTENT",UUID.randomUUID()));
  assertEquals(List.of("VALID","REVOKED"),((List<Map<String,Object>>)svc.read(nurse,id).get("signatures")).stream().map(s->s.get("status")).toList());
  assertEquals("not_found",code(()->svc.read(new Actor(e.p3,e.cell,UUID.randomUUID(),Set.of("m14:read")),id)));
  for(String sql:List.of("UPDATE medicuria_operations.m14_operative_summaries SET body_text='x' WHERE case_id=?","DELETE FROM medicuria_operations.m14_operative_summaries WHERE case_id=?"))
   assertThrows(Exception.class,()->admin().update(sql,id));
  assertEquals(2,e.count("m14_audit_events","case_id=? AND action='OPERATIVE_SUMMARY_SIGNED'",id));
 }
 @Test void shipsEmptyAndFailsClosedUntilConfigured(){
  ready();var e=new Env();
  assertEquals("procedure_not_configured",code(()->e.s.submitBooking(e.A(),cmd("patientRef","x","procedureCode","NOPE","laterality","LEFT","surgeonId",e.p3.toString(),"priority","ELECTIVE"))));
  assertTrue(e.s.listConfig(e.A(),null).isEmpty());
  for(String right:List.of("m14:configure","m14:configure_approve"))assertTrue(e.s.listConfig(e.a(e.p1,right),null).isEmpty(),right);
  assertEquals("capability_denied",code(()->e.s.listConfig(e.a(e.p1,"m31:read"),null)));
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
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_config_entries SET label_en='changed' WHERE code='PX' AND cell_id=?",e.cell));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.m14_config_entries WHERE code='PX' AND cell_id=?",e.cell));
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
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_cases SET state='IN_PROCEDURE',version=version+1 WHERE case_id=?",id));
  admin().update("UPDATE medicuria_operations.m14_consent_proofs SET revoked_at=clock_timestamp() WHERE proof_id=?",pid);
  assertEquals("m14_consent_proof_invalid",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","LEFT","consentProofId",pid.toString(),"expectedVersion",2))));
 }

 @Test void recordConsentMakesAProofTheReadinessCheckAcceptsAndReplaysOnRetry(){
  ready();var e=new Env();e.fullConfig();
  UUID id=e.book("PROC1","LEFT","ELECTIVE");
  var body=cmd("formRef","CONSENT-FORM-001","givenBy","PATIENT","expectedVersion",1);
  var first=e.s.recordConsent(e.A(),id,body);
  assertEquals(first.get("proofId"),e.s.recordConsent(e.A(),id,body).get("proofId"),"retry replays");
  assertEquals("invalid_consent",code(()->e.s.recordConsent(e.A(),id,cmd("formRef","","givenBy","PATIENT","expectedVersion",1))));
  // V1315: who gave consent is said every time; the next of kin is named with their relationship.
  assertEquals("invalid_consent_giver",code(()->e.s.recordConsent(e.A(),id,cmd("formRef","X","expectedVersion",1))));
  assertEquals("invalid_consent_giver",code(()->e.s.recordConsent(e.A(),id,cmd("formRef","X","givenBy","NEXT_OF_KIN","expectedVersion",1))));
  assertEquals("stale_version",code(()->e.s.recordConsent(e.A(),id,cmd("formRef","X","givenBy","PATIENT","expectedVersion",9))));
  assertEquals("capability_denied",code(()->e.s.recordConsent(e.a(e.p1,"m14:read"),id,cmd("formRef","X","expectedVersion",1))));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m14_consent_proofs WHERE case_id=? AND recorded_by IS NOT NULL",Long.class,id));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m14_audit_events WHERE case_id=? AND action='CONSENT_RECORDED'",Long.class,id));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_consent_proofs SET external_ref='changed' WHERE case_id=?",id));
 }

 @Test void receivingSessionMustAuthenticateAndKeepItsCurrentGrant()throws Exception{
  ready();var e=new Env();UUID id=e.readyForHandover();e.roster(e.p1,-1,1,"m14:handover");
  var admission=new WorkforceAdmission(new JdbcTemplate(shared),new DataSourceTransactionManager(shared));
  try(var http=new M14ReceiptHttpFixture(new M14Api(admission,e.s))){
   String sender=http.token(e.p1,e.cell,e.fac,"m14:handover"),receiver=http.token(e.p2,e.cell,e.fac,"m14:receive");
   var offer=e.offer(e.p2);
   assertEquals(403,http.send(id,"",offer,receiver).getResponse().getStatus());
   assertEquals(422,http.send(id,"",e.offer(UUID.randomUUID()),sender).getResponse().getStatus());
   var started=http.send(id,"",offer,sender).getResponse();assertEquals(200,started.getStatus(),started.getContentAsString());
   var requestId=JsonMapper.builder().build().readTree(started.getContentAsString()).get("requestId").asString();
   // ward staff see their own incoming handover with m14:receive alone; the theatre record stays closed to them
   var inbox=http.read("handovers/incoming",receiver).getResponse();assertEquals(200,inbox.getStatus());assertTrue(inbox.getContentAsString().contains(requestId));
   assertEquals(403,http.read("cases/"+id,receiver).getResponse().getStatus());
   assertEquals(403,http.read("handovers/receivers",receiver).getResponse().getStatus());
   assertTrue(http.read("handovers/receivers",sender).getResponse().getContentAsString().contains(e.p4.toString()));
   var ack=e.ack(requestId);
   assertEquals(401,http.send(id,"/acknowledge",ack,null).getResponse().getStatus());
   assertEquals(403,http.send(id,"/acknowledge",ack,sender).getResponse().getStatus());
   admin().update("UPDATE medicuria_operations.workforce_grants SET active=false WHERE cell_id=? AND facility_id=? AND actor_id=?",e.cell,e.fac,e.p2);
   assertEquals(403,http.send(id,"/acknowledge",ack,receiver).getResponse().getStatus());
   assertEquals("RECOVERY",e.state(id));
   admin().update("UPDATE medicuria_operations.workforce_grants SET active=true WHERE cell_id=? AND facility_id=? AND actor_id=?",e.cell,e.fac,e.p2);
   assertEquals(200,http.send(id,"/acknowledge",ack,receiver).getResponse().getStatus());
   assertEquals(200,http.send(id,"/acknowledge",ack,receiver).getResponse().getStatus());
   assertEquals("COMPLETED",e.state(id));
  }
 }

 @Test void receiverMustBeCurrentActiveOnShiftStaffHere(){
  ready();var e=new Env();UUID id=e.readyForHandover();
  UUID off=UUID.randomUUID(),later=UUID.randomUUID(),noPerm=UUID.randomUUID(),inactive=UUID.randomUUID(),expired=UUID.randomUUID(),elsewhere=UUID.randomUUID();
  e.roster(off,-3,-1,"m14:receive");e.roster(later,1,3,"m14:receive");e.roster(noPerm,-1,1,"m14:read","m14:handover");e.roster(inactive,-1,1,"m14:receive");e.roster(expired,-2,1,"m14:receive");
  admin().update("UPDATE medicuria_operations.workforce_grants SET active=false WHERE actor_id=?",inactive);
  admin().update("UPDATE medicuria_operations.workforce_grants SET valid_until=now()-interval '1 minute' WHERE actor_id=?",expired);
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m14:receive'],true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 hour',?,'SYNTHETIC-M14')",e.cell,UUID.randomUUID(),elsewhere,e.p3);
  for(UUID who:List.of(off,later,noPerm,inactive,expired,elsewhere,UUID.randomUUID()))
   assertEquals("m14_receiver_not_on_shift",code(()->e.s.requestHandover(e.A(),id,e.offer(who))));
  assertEquals(0,e.count("m14_handover_requests","true"));assertEquals(0,e.count("notification_jobs","true"));assertEquals(0,e.count("m14_outbox","event_type LIKE 'm14.handover%'"));
  assertEquals(Set.of(e.p2.toString(),e.p4.toString()),new HashSet<>(e.s.handoverReceivers(e.A()).stream().map(r->r.get("receiverId")).toList()));
  var req=e.s.requestHandover(e.A(),id,e.offer(e.p2));
  // the shift ends between request and acknowledgement: the receipt is refused and the sender can see why
  e.roster(e.p2,-3,-1,"m14:receive");
  assertEquals("m14_receiver_not_on_shift",code(()->e.s.acknowledgeHandover(e.a(e.p2,"m14:receive"),id,e.ack(req.get("requestId")))));
  assertEquals(false,((Map<?,?>)e.s.details(e.A(),id).get("handoverRequest")).get("receiverOnShift"));assertEquals("RECOVERY",e.state(id));
 }

 /** V1790: with the second person switched off, the theatre nurse alone hands over and receives with m14:handover; nobody else gains the right to receive. */
 @Test void onePersonHandsOverAndReceivesWithTheirOwnRightOnlyWhenTheHospitalAllowsIt(){
  ready();var e=new Env();UUID id=e.readyForHandover();var nurse=e.a(e.p1,"m14:read","m14:handover");
  e.roster(e.p1,-1,1,"m14:read","m14:handover");e.roster(e.p3,-1,1,"m14:read","m14:handover");
  assertEquals("independent_receiver_required",code(()->e.s.requestHandover(nurse,id,e.offer(e.p1))));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M14','recovery_handover_needs_second_person','0'::jsonb,?)",e.cell,e.fac,e.p2);
  assertEquals(Set.of(e.p1.toString(),e.p2.toString(),e.p4.toString()),new HashSet<>(e.s.handoverReceivers(nurse).stream().map(r->r.get("receiverId")).toList()));
  assertEquals("m14_receiver_not_on_shift",code(()->e.s.requestHandover(nurse,id,e.offer(e.p3))));
  var sent=e.s.requestHandover(nurse,id,e.offer(e.p1));
  assertEquals(true,((Map<?,?>)e.s.details(e.A(),id).get("handoverRequest")).get("receiverOnShift"));
  assertEquals(1,e.s.incomingHandovers(nurse).size());
  assertEquals("capability_denied",code(()->e.s.acknowledgeHandover(e.a(e.p3,"m14:read","m14:handover"),id,e.ack(sent.get("requestId")))));
  assertEquals("COMPLETED",e.s.acknowledgeHandover(nurse,id,e.ack(sent.get("requestId"))).get("state"));
  assertEquals(1,e.count("m14_audit_events","action='HANDOVER_ONE_PERSON' AND actor_id=?",e.p1));
 }

 @Test void namedReceiverIsNotifiedOnceAndReassignmentIsReasonedAndAudited(){
  ready();var e=new Env();UUID id=e.readyForHandover();e.roster(e.p3,-1,1,"m14:receive","m14:handover");
  var offer=e.offer(e.p2);var first=e.s.requestHandover(e.A(),id,offer);
  assertEquals(first.get("requestId"),e.s.requestHandover(e.A(),id,offer).get("requestId")); // replay: same result, no second message
  assertEquals(1,e.count("notification_jobs","recipient_ref=? AND channel='internal' AND state='QUEUED'",e.p2.toString()));
  assertEquals(1,e.count("m14_outbox","event_type='m14.handover_requested' AND payload->>'receiverId'=?",e.p2.toString()));
  assertEquals(0,e.count("items","fields::text LIKE '%ext-pt%' OR fields::text LIKE '%situation%'"));
  assertEquals(0,e.count("m14_outbox","payload::text LIKE '%synthetic situation%'"));
  assertEquals(1,e.s.incomingHandovers(e.a(e.p2,"m14:receive")).size());assertTrue(e.s.incomingHandovers(e.a(e.p4,"m14:receive")).isEmpty());
  assertEquals("capability_denied",code(()->e.s.incomingHandovers(e.a(e.p2,"m14:read"))));
  // p2 becomes unavailable. A colleague reassigns, with a reason, and nobody who sent it can end up receiving it.
  var prev=first.get("requestId");
  assertEquals("invalid_reassign_reason",code(()->e.s.requestHandover(e.C(),id,e.offer(e.p4,"previousRequestId",prev))));
  assertEquals("invalid_reassign_reason",code(()->e.s.requestHandover(e.C(),id,e.offer(e.p4,"previousRequestId",prev,"reassignReason","short"))));
  assertEquals("stale_handover_request",code(()->e.s.requestHandover(e.C(),id,e.offer(e.p4))));
  e.roster(e.p1,-1,1,"m14:receive","m14:handover");
  assertEquals("m14_independent_receiver_required",code(()->e.s.requestHandover(e.C(),id,e.offer(e.p1,"previousRequestId",prev,"reassignReason","receiver called away"))));
  var second=e.s.requestHandover(e.C(),id,e.offer(e.p4,"previousRequestId",prev,"reassignReason","receiver called away"));
  assertEquals(1,e.count("m14_outbox","event_type='m14.handover_reassigned' AND payload->>'receiverId'=? AND payload->>'previousReceiverId'=?",e.p4.toString(),e.p2.toString()));
  assertEquals(1,e.count("m14_audit_events","action='HANDOVER_REASSIGNED' AND actor_id=?",e.p3));
  assertEquals(1,e.count("notification_jobs","recipient_ref=?",e.p4.toString()));
  assertTrue(e.s.incomingHandovers(e.a(e.p2,"m14:receive")).isEmpty());
  assertEquals("stale_handover_request",code(()->e.s.acknowledgeHandover(e.a(e.p2,"m14:receive"),id,e.ack(prev))));
  assertEquals("assigned_receiver_required",code(()->e.s.acknowledgeHandover(e.C(),id,e.ack(second.get("requestId")))));
  var bad=e.ack(second.get("requestId"));bad.put("identityConfirmed",false);
  assertEquals("identity_confirmation_required",code(()->e.s.acknowledgeHandover(e.a(e.p4,"m14:receive"),id,bad)));
  bad.put("identityConfirmed",true);bad.put("readBack"," ");
  assertEquals("invalid_read_back",code(()->e.s.acknowledgeHandover(e.a(e.p4,"m14:receive"),id,bad)));
  var ack=e.ack(second.get("requestId"));
  for(int i=0;i<2;i++)assertEquals("COMPLETED",e.s.acknowledgeHandover(e.a(e.p4,"m14:receive"),id,ack).get("state"));
  ack.put("readBack","different content");
  assertEquals("idempotency_collision",code(()->e.s.acknowledgeHandover(e.a(e.p4,"m14:receive"),id,ack)));
  assertEquals(1,e.count("m14_audit_events","action='HANDOVER_COMPLETED' AND actor_id=?",e.p4));
  var d=e.s.details(e.A(),id);assertEquals("synthetic read-back",((Map<?,?>)d.get("handover")).get("readBack"));
  assertEquals("receiver called away",((Map<?,?>)((List<?>)d.get("handoverHistory")).get(1)).get("reassignReason"));
  for(String sql:List.of("UPDATE medicuria_operations.m14_handover_requests SET reassign_reason='rewritten reason' WHERE case_id=?","DELETE FROM medicuria_operations.m14_handover_requests WHERE case_id=?"))
   assertTrue(assertThrows(Exception.class,()->admin().update(sql,id)).getMessage().contains("m14_append_only_record"));
 }

 /** The restricted runtime role itself cannot forge a receipt or a request around the service. */
 @Test void runtimeRoleCannotBypassReceiptRules(){
  ready();var e=new Env();UUID id=e.readyForHandover();var req=e.s.requestHandover(e.A(),id,e.offer(e.p2));
  var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(shared));var rt=new JdbcTemplate(shared);
  java.util.function.BiFunction<UUID,Runnable,String> as=(who,work)->org.springframework.core.NestedExceptionUtils.getMostSpecificCause(assertThrows(Exception.class,()->tx.executeWithoutResult(t->{
   for(var kv:Map.of("medicuria.cell",e.cell,"medicuria.facility",e.fac,"medicuria.m14_actor",who).entrySet())rt.queryForObject("SELECT set_config(?,?,true)",String.class,kv.getKey(),kv.getValue().toString());
   work.run();}))).getMessage();
  String receipt="INSERT INTO medicuria_operations.m14_handovers(cell_id,facility_id,case_id,destination_code,receiver_name,receiver_id,completed_by,request_id,acknowledged_by,identity_confirmed,read_back) VALUES(?,?,?,'DEST1','Synthetic receiver',?,?,?::uuid,?,?,?)";
  assertTrue(as.apply(e.p1,()->rt.update(receipt,e.cell,e.fac,id,e.p2,e.p1,req.get("requestId"),e.p2,true,"x")).contains("m14_receiver_acknowledgement_required"));
  assertTrue(as.apply(e.p2,()->rt.update(receipt,e.cell,e.fac,id,e.p2,e.p1,req.get("requestId"),e.p2,null,"x")).contains("m14_handover_read_back"));
  assertTrue(as.apply(e.p2,()->rt.update(receipt,e.cell,e.fac,id,e.p2,e.p1,req.get("requestId"),e.p2,true,null)).contains("m14_handover_read_back"));
  String request="INSERT INTO medicuria_operations.m14_handover_requests(cell_id,facility_id,case_id,request_id,revision,submitted_by,receiver_id,receiver_name,destination_code,situation,background,assessment,recommendation,reassign_reason) VALUES(?,?,?,gen_random_uuid(),2,?,?,'x','DEST1','s','b','a','r',?)";
  assertTrue(as.apply(e.p3,()->rt.update(request,e.cell,e.fac,id,e.p3,e.p4,null)).contains("m14_request_reassign_reason"));
  assertTrue(as.apply(e.p3,()->rt.update(request,e.cell,e.fac,id,e.p1,e.p4,"forged submitter")).contains("row-level security"));
  assertTrue(as.apply(e.p3,()->rt.update(request,e.cell,e.fac,id,e.p3,UUID.randomUUID(),"unknown receiver")).contains("m14_receiver_not_on_shift"));
  assertTrue(as.apply(e.p3,()->rt.update("UPDATE medicuria_operations.workforce_grants SET active=true")).contains("permission denied"));
  assertEquals("RECOVERY",e.state(id));
 }

 @Test void concurrentAcknowledgementAndReassignmentLeaveOneOutcome()throws Exception{
  ready();
  for(int round=0;round<6;round++){
   var e=new Env();UUID id=e.readyForHandover();var req=e.s.requestHandover(e.A(),id,e.offer(e.p2)).get("requestId");
   boolean sameAck=round%2==0;var one=e.ack(req);var two=sameAck?e.ack(req):e.offer(e.p4,"previousRequestId",req,"reassignReason","receiver called away");
   var gate=new java.util.concurrent.CountDownLatch(1);
   try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
    java.util.function.Function<java.util.function.Supplier<Object>,java.util.concurrent.Future<String>> run=w->pool.submit(()->{
     gate.await();try{w.get();return "ok";}catch(WorkflowViolation x){return x.getMessage();}});
    var a=run.apply(()->svc().acknowledgeHandover(e.a(e.p2,"m14:receive"),id,one));
    var b=run.apply(()->sameAck?svc().acknowledgeHandover(e.a(e.p2,"m14:receive"),id,two):svc().requestHandover(e.C(),id,two));
    gate.countDown();var got=List.of(a.get(),b.get());
    assertEquals(1,Collections.frequency(got,"ok"),got.toString());
    assertTrue(Set.of("stale_version","stale_handover_request").containsAll(got.stream().filter(x->!x.equals("ok")).toList()),got.toString());
    boolean completed=got.getFirst().equals("ok")||sameAck;
    assertEquals(completed?"COMPLETED":"RECOVERY",e.state(id));
    assertEquals(completed?1:0,e.count("m14_handovers","true"));assertEquals(completed?1:2,e.count("m14_handover_requests","true"));
    assertEquals(completed?1:2,e.count("notification_jobs","true"));
   }
  }
 }

 /** V1328: the readiness check is a setting. On (the default) nothing passes without it; off, the surgeon marks the case ready alone, stamped and audited. */
 @Test @SuppressWarnings("unchecked") void theReadinessCheckIsASettingStampedOnTheCaseAndReadByTheDatabase(){
  ready();var e=new Env();e.fullConfig();
  UUID id=e.book("PROC1","LEFT","ELECTIVE");e.sched(id,"R1",Instant.now().plus(1,ChronoUnit.DAYS),1);
  var surgeon=e.a(e.p3,"m14:read","m14:perform");
  assertEquals(true,e.s.details(surgeon,id).get("readinessCheckRequired"));
  assertEquals("m14_readiness_check_required",code(()->e.s.confirmReadiness(surgeon,id,cmd("withoutCheck",true,"expectedVersion",2))));
  // The database refuses a stamp that does not match the hospital's setting, and a case without a review.
  for(String stamp:List.of("false","true","NULL"))
   assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_cases SET state='PRE_OP_VERIFIED',version=version+1,readiness_required="+stamp+" WHERE case_id=?",id));
  assertEquals("BOOKED",e.state(id));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M14','theatre_readiness_check','0'::jsonb,?)",e.cell,e.fac,e.p1);
  assertEquals("capability_denied",code(()->e.s.confirmReadiness(e.a(e.p2,"m14:read","m14:anaesthesia"),id,cmd("withoutCheck",true,"expectedVersion",2))));
  var once=cmd("withoutCheck",true,"expectedVersion",2);
  assertEquals("PRE_OP_VERIFIED",e.s.confirmReadiness(surgeon,id,once).get("state"));
  assertEquals("PRE_OP_VERIFIED",e.s.confirmReadiness(surgeon,id,once).get("state"),"a retry gives the first answer");
  assertEquals(false,((Map<String,Object>)e.s.details(surgeon,id).get("case")).get("readinessRequired"));
  assertEquals(1,e.count("m14_audit_events","case_id=? AND action='READINESS_NOT_REQUIRED'",id));
  // The stamp never changes afterwards, and the time-out is still asked.
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_cases SET readiness_required=true,version=version+1,state='CANCELLED',cancel_reason='synthetic' WHERE case_id=?",id));
  assertEquals("m14_gate_time_out_not_complete",code(()->e.s.startProcedure(e.A(),id,cmd("expectedVersion",3))));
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
  assertEquals("m14_team_missing",code(()->e.s.startProcedure(e.A(),id,cmd("expectedVersion",3))));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","TEAM_MEMBER","staffId",e.p3.toString(),"value","ASSISTANT"));
  assertEquals("m14_first_count_missing",code(()->e.s.startProcedure(e.A(),id,cmd("expectedVersion",3))));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","countPhase","FIRST","itemCode","CNT1","countBefore",4,"countAfter",4));
  e.s.startProcedure(e.A(),id,cmd("expectedVersion",3));
  assertEquals("IN_PROCEDURE",e.state(id));
  assertEquals("invalid_case_state",code(()->e.s.cancel(e.A(),id,cmd("reason","r","expectedVersion",4))));
  e.s.recordAnaesthesia(e.A(),id,cmd("entryKind","RECORD","fieldCode","F1","value","during","observedAt",Instant.now().toString()));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","TEAM_MEMBER","staffId",e.p2.toString(),"value","ASSISTANT"));
  assertEquals("m14_team_role_not_configured",code(()->e.s.recordIntraop(e.A(),id,cmd("eventKind","TEAM_MEMBER","staffId",e.p3.toString(),"value","role-x"))));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","SPECIMEN","value","specimen label","note","to lab"));
  // counts: the first count is not a closing count, then a discrepancy needs a note, then fine
  assertEquals("m14_counts_incomplete",code(()->e.s.recordOutcome(e.A(),id,cmd("completedAt",Instant.now().toString(),"summary","s","expectedVersion",4))));
  assertEquals("count_discrepancy_note_required",code(()->e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",3))));
  assertEquals("m14_count_item_not_configured",code(()->e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","itemCode","ZZ","countBefore",1,"countAfter",1))));
  e.s.recordIntraop(e.A(),id,cmd("eventKind","COUNT","itemCode","CNT1","countBefore",4,"countAfter",3,"note","recount ordered"));
  assertEquals("m14_gate_sign_out_not_complete",code(()->e.s.recordOutcome(e.A(),id,cmd("completedAt",Instant.now().toString(),"summary","s","expectedVersion",4))));
  e.check(id,"SIGN_OUT","SO1");
  e.s.recordOutcome(e.A(),id,cmd("completedAt",Instant.now().toString(),"summary","synthetic outcome","expectedVersion",4));
  assertEquals("RECOVERY",e.state(id));
  // recovery: handover needs every configured criterion met and a configured destination
  e.roster(e.p2,-1,1,"m14:receive");
  // V1072: the handover also needs the latest Aldrete score at or above theatre_recovery_score_to_leave (default 9)
  assertEquals("m14_recovery_score_missing",code(()->e.s.requestHandover(e.A(),id,e.offer(e.p2))));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","ALDRETE","met",false,"aldreteScore",8));
  assertEquals("m14_recovery_score_too_low",code(()->e.s.requestHandover(e.A(),id,e.offer(e.p2))));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","ALDRETE","met",true,"aldreteScore",9));
  assertEquals("m14_recovery_criteria_not_met",code(()->e.s.requestHandover(e.A(),id,e.offer(e.p2,"destinationCode","DEST1"))));
  assertEquals("m14_recovery_criterion_not_configured",code(()->e.s.assessRecovery(e.A(),id,cmd("criterionCode","NOPE","met",true))));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",false,"observation","not yet"));
  assertEquals("m14_recovery_criteria_not_met",code(()->e.s.requestHandover(e.A(),id,e.offer(e.p2,"destinationCode","DEST1"))));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",true));
  assertEquals("m14_destination_not_configured",code(()->e.s.requestHandover(e.A(),id,e.offer(e.p2,"destinationCode","NOWHERE"))));
  assertTrue(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_cases SET state='COMPLETED',version=version+1 WHERE case_id=?",id)).getMessage().contains("m14_gate_handover_missing"));
  var offer=cmd("destinationCode","DEST1","receiverName","Receiver","receiverId",e.p2.toString(),"expectedVersion",5);
  assertEquals("invalid_sbar",code(()->e.s.requestHandover(e.A(),id,offer)));offer.putAll(e.offer(e.p2));
  var unnamed=new LinkedHashMap<>(offer);unnamed.remove("receiverId");assertEquals("invalid_receiver",code(()->e.s.requestHandover(e.A(),id,unnamed)));
  var self=new LinkedHashMap<>(offer);self.put("receiverId",e.p1.toString());
  assertEquals("independent_receiver_required",code(()->e.s.requestHandover(e.A(),id,self)));
  var first=e.s.requestHandover(e.A(),id,offer);
  assertEquals(first.get("requestId"),e.s.requestHandover(e.A(),id,offer).get("requestId"));
  assertEquals("RECOVERY",e.state(id));
  assertNull(e.s.details(e.A(),id).get("handover"));
  assertTrue(assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.m14_handovers(cell_id,facility_id,case_id,destination_code,receiver_name,receiver_id,completed_by) VALUES(?,?,?,'DEST1','Receiver',?,?)",e.cell,e.fac,id,e.p2,e.p1)).getMessage().contains("m14_receiver_acknowledgement_required"));
  var ack=e.ack(first.get("requestId"));
  assertEquals("assigned_receiver_required",code(()->e.s.acknowledgeHandover(e.A(),id,ack)));
  assertEquals("assigned_receiver_required",code(()->e.s.acknowledgeHandover(e.a(e.p3,"m14:receive"),id,ack)));
  assertEquals("capability_denied",code(()->e.s.acknowledgeHandover(e.a(e.p2,"m14:read","m14:handover"),id,ack)));
  var receiver=e.a(e.p2,"m14:receive");
  assertEquals("not_found",code(()->e.s.acknowledgeHandover(new Actor(e.p2,e.cell,UUID.randomUUID(),Set.of("m14:receive")),id,ack)));
  assertEquals("not_found",code(()->e.s.acknowledgeHandover(new Actor(e.p2,UUID.randomUUID(),e.fac,Set.of("m14:receive")),id,ack)));
  var second=e.s.requestHandover(e.A(),id,e.offer(e.p2,"previousRequestId",first.get("requestId"),"reassignReason","synthetic amended content"));
  assertEquals("stale_handover_request",code(()->e.s.acknowledgeHandover(receiver,id,ack)));
  var accept=e.ack(second.get("requestId"));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",false));
  assertEquals("m14_recovery_criteria_not_met",code(()->e.s.acknowledgeHandover(receiver,id,accept)));
  assertNull(e.s.details(e.A(),id).get("handover"));
  e.s.assessRecovery(e.A(),id,cmd("criterionCode","RC1","met",true));
  assertEquals("COMPLETED",e.s.acknowledgeHandover(receiver,id,accept).get("state"));
  assertEquals("COMPLETED",svc().acknowledgeHandover(receiver,id,accept).get("state"));
  assertEquals(e.p2,admin().queryForObject("SELECT acknowledged_by FROM medicuria_operations.m14_handovers WHERE case_id=?",UUID.class,id));
  assertEquals("COMPLETED",e.state(id));
  var d=e.s.details(e.A(),id);
  assertNotNull(d.get("outcome"));assertNotNull(d.get("handover"));
  assertEquals(2,((List<?>)d.get("anaesthesia")).size());
  assertTrue(((List<?>)d.get("audit")).size()>=6);
  // completed evidence is immutable and the case can no longer be cancelled or deleted
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_handovers SET receiver_name='x' WHERE case_id=?",id));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.m14_cases WHERE case_id=?",id));
  assertEquals("invalid_case_state",code(()->e.s.cancel(e.A(),id,cmd("reason","r","expectedVersion",6))));
  assertEquals(((Number)admin().queryForObject("SELECT count(*) FROM medicuria_operations.m14_outbox WHERE cell_id=?",Long.class,e.cell)).longValue(),
   ((Number)admin().queryForObject("SELECT count(*) FROM medicuria_operations.m14_audit_events WHERE cell_id=?",Long.class,e.cell)).longValue());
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
  // V1331: by default the readiness check may use the exception before it is confirmed; here the hospital wants the second person first
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M14','theatre_exception_before_confirmation','0'::jsonb,?)",e.cell,e.fac,e.p1);
  assertEquals("m14_consent_exception_not_approved",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",xid.toString(),"expectedVersion",2))));
  assertEquals("maker_checker_denied",code(()->e.s.approveException(e.A(),id,xid,cmd())));
  // V1072: confirming a consent exception needs the second person's note ("Your confirmation")
  assertEquals("m14_consent_confirmation_note_required",code(()->e.s.approveException(e.B(),id,xid,cmd())));
  e.s.approveException(e.B(),id,xid,cmd("note","synthetic confirmation"));
  assertEquals("decision_already_made",code(()->e.s.approveException(e.B(),id,xid,cmd("note","synthetic confirmation"))));
  // consent waived but the checklist is NOT: sign-in still blocks until its own exception is approved or the items are done
  assertEquals("m14_sign_in_not_complete",code(()->e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",xid.toString(),"expectedVersion",2))));
  @SuppressWarnings("unchecked") String cx=((List<Map<String,Object>>)e.s.details(e.A(),id).get("exceptions")).stream().filter(x->"CHECKLIST".equals(x.get("scope"))).findFirst().get().get("exceptionId").toString();
  e.s.approveException(e.B(),id,UUID.fromString(cx),cmd());
  e.s.confirmReadiness(e.A(),id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",xid.toString(),"expectedVersion",2));
  assertEquals("PRE_OP_VERIFIED",e.state(id));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_emergency_exceptions SET rationale='tamper' WHERE exception_id=?",xid));
 }

 @Test void openCasesComeBeforeFinishedOnes(){
  ready();var e=new Env();e.fullConfig();
  UUID old=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");e.sched(old,"R1",Instant.now().plus(1,ChronoUnit.DAYS),1);
  e.s.cancel(e.A(),old,cmd("reason","synthetic","expectedVersion",2));
  UUID waiting=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  assertEquals(List.of(waiting.toString(),old.toString()),e.s.listCases(e.A(),null,null,null,10).stream().map(c->String.valueOf(c.get("caseId"))).toList());
 }
 @Test void aWithdrawnCallClosesItsWaitingRequestOnce(){
  ready();var e=new Env();
  var jdbc=new JdbcTemplate(shared);var store=new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  var links=new M14WardLinkService(store,jdbc,e.s);Actor ward=e.a(e.p1,"m14:request"),theatre=e.a(e.p2,"m14:read");
  String call=UUID.randomUUID().toString();
  assertEquals(false,links.withdrawRequest(ward,cmd("source","MATERNITY","sourceRef",call)).get("known"));
  links.request(ward,cmd("source","MATERNITY","sourceRef",call,"patientRef","ext-pt-1","reason","synthetic"));
  var back=cmd("source","MATERNITY","sourceRef",call);
  assertEquals("CLOSED",links.withdrawRequest(ward,back).get("state"));
  assertEquals("CLOSED",links.withdrawRequest(ward,back).get("state"),"the same command answers the same");
  assertEquals(List.of(),links.openRequests(theatre).get("items"));
  assertEquals(1L,e.count("m14_audit_events","action='THEATRE_REQUEST_CLOSED'"));
  assertEquals("capability_denied",code(()->links.withdrawRequest(theatre,cmd("source","MATERNITY","sourceRef",call))));
 }
 /** At night nobody of theatre may be on shift: an emergency call and its withdrawal then reach everybody who holds the right, and only those on shift otherwise. */
 @Test void anEmergencyCallReachesTheHoldersOfTheRightWhenNobodyIsOnShift(){
  ready();var e=new Env();
  var jdbc=new JdbcTemplate(shared);var json=JsonMapper.builder().build();var store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  List<UUID> told=new ArrayList<>();
  var links=new M14WardLinkService(store,jdbc,new M14Service(store,jdbc,json,(by,module,command,person,title,body,locale)->{told.add(person);return UUID.randomUUID();}));
  UUID nurse=UUID.randomUUID(),here=UUID.randomUUID(),away=UUID.randomUUID();Actor ward=e.a(e.p1,"m14:request");
  e.roster(nurse,-1,1,"m14:intraop");e.roster(here,5,9,"m14:anaesthesia");e.roster(away,6,9,"m14:anaesthesia");
  String call=UUID.randomUUID().toString();
  links.request(ward,cmd("source","MATERNITY","sourceRef",call,"patientRef","ext-pt-1","reason","synthetic"));
  assertEquals(Set.of(nurse,here,away),Set.copyOf(told));assertEquals(3,told.size(),"each person once");
  told.clear();links.withdrawRequest(ward,cmd("source","MATERNITY","sourceRef",call));
  assertEquals(Set.of(nurse,here,away),Set.copyOf(told));
  told.clear();e.roster(here,-1,1,"m14:anaesthesia");
  links.request(ward,cmd("source","EMERGENCY","sourceRef",UUID.randomUUID().toString(),"patientRef","ext-pt-1","reason","synthetic"));
  assertEquals(Set.of(nurse,here),Set.copyOf(told),"somebody is on shift for each right");
 }
 /** An operation booked under a record that was merged later stays on the ward's page of the record that was kept. */
 @Test @SuppressWarnings("unchecked") void theWardSeesAnOperationBookedUnderAMergedRecord(){
  ready();var e=new Env();e.fullConfig();UUID old=UUID.randomUUID(),kept=UUID.randomUUID();
  var jdbc=new JdbcTemplate(shared);var store=new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  var links=new M14WardLinkService(store,jdbc,e.s);Actor ward=e.a(e.p1,"m14:read");
  var booked=e.s.submitBooking(e.A(),cmd("patientRef",old.toString(),"procedureCode","PROC2","laterality","NOT_APPLICABLE","surgeonId",e.p3.toString(),"priority","ELECTIVE")).get("caseId");
  assertEquals(List.of(),links.patientCases(ward,kept.toString()).get("items"));
  admin().update("INSERT INTO medicuria_operations.patient_facts(event_id,cell_id,facility_id,patient_ref,kind,kept_ref,revision,received_by) VALUES(?,?,?,?,'MERGED',?,1,?)",UUID.randomUUID(),e.cell,e.fac,old,kept,UUID.randomUUID());
  assertEquals(List.of(booked),((List<Map<String,Object>>)links.patientCases(ward,kept.toString()).get("items")).stream().map(c->c.get("caseId")).toList());
 }
 /** The clinical service reads the newest change of each case, so it can tell the ward; a first booking is no change, and theatre staff have no use for it. */
 @Test @SuppressWarnings("unchecked") void movedAndCancelledOperationsAreListedForTheWard(){
  ready();var e=new Env();e.fullConfig();
  var jdbc=new JdbcTemplate(shared);var store=new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  var links=new M14WardLinkService(store,jdbc,e.s);Actor reader=e.a(UUID.randomUUID(),"m14:request");
  UUID id=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");Instant day=Instant.now().plus(1,ChronoUnit.DAYS);
  e.sched(id,"R1",day,1);
  assertEquals(List.of(),links.wardChanges(reader,null).get("items"));
  e.sched(id,"R2",day,2);
  var moved=((List<Map<String,Object>>)links.wardChanges(reader,null).get("items")).getFirst();
  assertEquals("MOVED",moved.get("kind"));assertEquals("ext-pt-1",moved.get("patientRef"));assertEquals(e.p3.toString(),moved.get("surgeonId"));
  e.s.cancel(e.A(),id,cmd("reason","synthetic","expectedVersion",3));
  var items=(List<Map<String,Object>>)links.wardChanges(reader,null).get("items");
  assertEquals(1,items.size(),"the newest change of the case only");assertEquals("CANCELLED",items.getFirst().get("kind"));assertNotEquals(moved.get("changeId"),items.getFirst().get("changeId"));
  assertEquals(day.truncatedTo(ChronoUnit.MILLIS),Instant.parse(String.valueOf(items.getFirst().get("operationAt"))).truncatedTo(ChronoUnit.MILLIS),"the time it had");
  // After an outage the reader asks from its last reading on; what was read before is not read again.
  var answer=links.wardChanges(reader,Instant.now().minus(3,ChronoUnit.DAYS).toString());
  assertEquals(1,((List<?>)answer.get("items")).size());assertEquals(false,answer.get("more"));
  assertEquals(List.of(),links.wardChanges(reader,String.valueOf(answer.get("readThrough"))).get("items"));
  assertEquals("invalid_since",code(()->links.wardChanges(reader,"yesterday")));
  assertEquals("capability_denied",code(()->links.wardChanges(e.a(e.p2,"m14:read"),null)));
 }
 /** A stay ends with an operation still booked: it is listed, theatre is asked once, and only a holder of m14:cancel takes it off the list. */
 @Test @SuppressWarnings("unchecked") void aStayThatEndsAsksTheatreToCancelAndCancelsNothingItself(){
  ready();var e=new Env();e.fullConfig();UUID id=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  var jdbc=new JdbcTemplate(shared);var ends=new M14StayEndService(new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(shared),"medicuria_operations_runtime"),jdbc,e.s);
  Actor ward=e.a(e.p1,"m14:read");
  var open=ends.stillBooked(ward,"ext-pt-1");
  assertEquals(id.toString(),((List<Map<String,Object>>)open.get("items")).getFirst().get("caseId"));assertEquals(false,open.get("mayCancel"));
  var ask=cmd();
  assertEquals(ends.stayEnded(ward,id,ask),ends.stayEnded(ward,id,ask));
  assertEquals(1L,e.count("m14_audit_events","action='STAY_ENDED_CANCEL_ASKED'"));assertEquals("PROPOSED",e.state(id));
  assertEquals("capability_denied",code(()->ends.stayEnded(e.a(e.p1,"m14:receive"),id,cmd())));
  e.s.cancel(e.A(),id,cmd("reason","stay ended (synthetic)","expectedVersion",1));
  assertEquals(List.of(),ends.stillBooked(ward,"ext-pt-1").get("items"));
  assertEquals("invalid_case_state",code(()->ends.stayEnded(ward,id,cmd())));
 }
 @Test void cancellationPreservesPreparationAndRoomsCannotDoubleBook(){
  ready();var e=new Env();e.fullConfig();
  var when=Instant.now().plus(2,ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
  UUID one=e.book("PROC2","NOT_APPLICABLE","ELECTIVE"),two=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  e.sched(one,"R1",when,1);
  assertEquals("m14_room_turnover_conflict",code(()->e.sched(two,"R1",when.plus(1,ChronoUnit.HOURS),1)));
  // V1072 "Time between two cases" (theatre_turnover_minutes, default 30): back-to-back is refused, after the gap is fine
  assertEquals("m14_room_turnover_conflict",code(()->e.sched(two,"R1",when.plus(2,ChronoUnit.HOURS),1)));
  e.sched(two,"R1",when.plus(150,ChronoUnit.MINUTES),1);
  e.check(one,"SIGN_IN","SI1");
  e.s.cancel(e.A(),one,cmd("reason","patient unwell (synthetic)","expectedVersion",2));
  assertEquals("CANCELLED",e.state(one));
  assertEquals(1,((List<?>)e.s.details(e.A(),one).get("checklist")).size());
  assertEquals("invalid_case_state",code(()->e.s.cancel(e.A(),one,cmd("reason","again","expectedVersion",3))));
  UUID three=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  e.sched(three,"R1",when,1); // cancelled case freed the slot
 }

 /** V1331: one surgeon at night. The exception is recorded and used at once, the second person confirms it later. */
 @Test void aSurgeonAloneGoesOnBeforeTheExceptionIsConfirmed(){
  ready();var e=new Env();e.fullConfig();
  UUID id=e.book("PROC2","NOT_APPLICABLE","EMERGENCY");e.sched(id,"R1",Instant.now().plus(1,ChronoUnit.HOURS),1);
  var surgeon=e.a(e.p3,"m14:read","m14:perform","m14:readiness","m14:checklist");
  UUID exc=UUID.fromString((String)e.s.recordException(surgeon,id,cmd("scope","CONSENT","reasonCode","ER1","rationale","synthetic reason")).get("exceptionId"));
  e.check(id,"SIGN_IN","SI1");e.check(id,"SIGN_IN","SI2");
  assertEquals("PRE_OP_VERIFIED",e.s.confirmReadiness(surgeon,id,cmd("identityConfirmed",true,"confirmedLaterality","NOT_APPLICABLE","consentExceptionId",exc.toString(),"expectedVersion",2)).get("state"));
  assertEquals(1,e.count("m14_readiness_reviews","case_id=? AND exception_unconfirmed",id));
  e.s.approveException(e.B(),id,exc,cmd("note","synthetic confirmation"));
 }

 /** V1331: an emergency takes the room of a planned case, which keeps its checks and waits for a new time. */
 @Test void anEmergencyTakesTheRoomOfAPlannedCase(){
  ready();var e=new Env();e.fullConfig();
  UUID planned=e.toPreOp();
  var at=(java.sql.Timestamp)admin().queryForMap("SELECT scheduled_start FROM medicuria_operations.m14_cases WHERE case_id=?",planned).get("scheduled_start");
  Instant when=at.toInstant();
  UUID urgent=e.book("PROC2","NOT_APPLICABLE","EMERGENCY"),elective=e.book("PROC2","NOT_APPLICABLE","ELECTIVE");
  java.util.function.Supplier<Map<String,Object>> take=()->cmd("roomCode","R1","scheduledStart",when.toString(),"scheduledEnd",when.plus(1,ChronoUnit.HOURS).toString(),"expectedVersion",1,"displace",true,"displaceReason","synthetic emergency");
  assertEquals("m14_room_turnover_conflict",code(()->e.sched(urgent,"R1",when,1)));
  assertEquals("m14_displace_not_allowed",code(()->e.s.schedule(e.A(),elective,take.get())));
  var once=take.get();
  assertEquals("BOOKED",e.s.schedule(e.A(),urgent,once).get("state"));
  e.s.schedule(e.A(),urgent,once);
  assertEquals("PRE_OP_VERIFIED",e.state(planned));
  assertEquals(1,e.count("m14_cases","case_id=? AND displaced_by_case=?",planned,urgent));
  assertEquals(1,e.count("m14_audit_events","case_id=? AND action='CASE_DISPLACED'",planned));
  // Another emergency is never displaced.
  UUID second=e.book("PROC2","NOT_APPLICABLE","EMERGENCY");
  assertEquals("m14_room_turnover_conflict",code(()->e.s.schedule(e.A(),second,take.get())));
  // It cannot start without a new time; with one it keeps its checks.
  e.check(planned,"TIME_OUT","TO1");e.teamAndFirstCount(planned);
  assertEquals("m14_case_waits_for_a_new_time",code(()->e.s.startProcedure(e.A(),planned,cmd("expectedVersion",4))));
  assertEquals("PRE_OP_VERIFIED",e.sched(planned,"R2",when,4).get("state"));
  assertEquals("IN_PROCEDURE",e.s.startProcedure(e.A(),planned,cmd("expectedVersion",5)).get("state"));
 }

 /** V1331: died, intensive care, other hospital or abandoned closes a case without recovery criteria; only a death closes it from the table. */
 @Test void aCaseClosesWithoutAWardHandover(){
  ready();var e=new Env();e.fullConfig();
  UUID icu=e.toRecovery();
  long v=e.version(icu);
  assertEquals("capability_denied",code(()->e.s.closeCase(e.a(e.p2,"m14:read","m14:recovery"),icu,cmd("outcome","INTENSIVE_CARE","note","synthetic","expectedVersion",v))));
  assertEquals("COMPLETED",e.s.closeCase(e.a(e.p3,"m14:perform"),icu,cmd("outcome","INTENSIVE_CARE","note","synthetic, ventilated","expectedVersion",v)).get("state"));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_case_closures SET note='changed' WHERE case_id=?",icu));
  // V1990: a wrong line of the medicines given is still corrected, once; a new medicine is not added when the operation is over.
  var jdbc=new JdbcTemplate(shared);var periop=new M14PeriopService(new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(shared),"medicuria_operations_runtime"),jdbc,e.s);
  var g=new Env();g.fullConfig();UUID done=g.toRecovery();var gives=g.a(g.p2,"m14:read","m14:anaesthesia");String at=java.time.Instant.now().minusSeconds(60).toString();
  var line=periop.recordMedication(gives,done,cmd("kind","FLUID","name","Synthetic fluid","dose","500 mL","route","IV","givenAt",at,"givenBy",g.p2.toString()));
  g.s.closeCase(g.a(g.p3,"m14:perform"),done,cmd("outcome","INTENSIVE_CARE","note","synthetic, ventilated","expectedVersion",g.version(done)));
  assertEquals("m14_periop_wrong_case_state",code(()->periop.recordMedication(gives,done,cmd("kind","FLUID","name","Another fluid","dose","500 mL","route","IV","givenAt",at,"givenBy",g.p2.toString()))));
  java.util.function.Supplier<Map<String,Object>> right=()->cmd("kind","FLUID","name","Synthetic fluid","dose","250 mL","route","IV","givenAt",at,"givenBy",g.p2.toString(),"correctsId",line.get("entryId"),"correctionReason","synthetic wrong volume");
  periop.recordMedication(gives,done,right.get());
  assertEquals("m14_periop_already_corrected",code(()->periop.recordMedication(gives,done,right.get())));
  assertEquals(2,((java.util.List<?>)periop.medications(gives,done).get("items")).size());
  var f=new Env();f.fullConfig();
  UUID table=f.toPreOp();f.check(table,"TIME_OUT","TO1");f.teamAndFirstCount(table);
  f.s.startProcedure(f.A(),table,cmd("expectedVersion",3));
  assertEquals("invalid_case_state",code(()->f.s.closeCase(f.A(),table,cmd("outcome","ABANDONED","note","synthetic","expectedVersion",4))));
  assertEquals("COMPLETED",f.s.closeCase(f.A(),table,cmd("outcome","DIED","note","synthetic","expectedVersion",4)).get("state"));
 }

 @Test void idempotencyScopeRlsAndPermissions(){
  ready();var e=new Env();e.fullConfig();
  var body=cmd("patientRef","ext-1","procedureCode","PROC2","laterality","NOT_APPLICABLE","surgeonId",e.p3.toString(),"priority","ELECTIVE");
  var first=e.s.submitBooking(e.A(),body);var again=e.s.submitBooking(e.A(),body);
  assertEquals(first.get("caseId"),again.get("caseId"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m14_cases WHERE cell_id=?",Long.class,e.cell));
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
  // paging past the first page (operation register reads every case): offset skips, bad offsets refused
  assertEquals(1,e.s.listCases(e.A(),"PROPOSED",null,null,50,0).size());
  assertTrue(e.s.listCases(e.A(),"PROPOSED",null,null,50,1).isEmpty());
  assertEquals("invalid_offset",code(()->e.s.listCases(e.A(),null,null,null,50,-1)));
  assertEquals("invalid_offset",code(()->e.s.listCases(e.A(),null,null,null,50,1_000_001)));
 }

 /** A doctor with a doctor's account who is named as the surgeon runs their own case, and no other; the setting takes it away again. */
 @Test void theOperatingDoctorRunsTheirOwnCase(){
  ready();Env e=new Env();e.fullConfig();
  Actor operates=e.a(e.p3,"m14:read"),other=e.a(e.p2,"m14:read");
  UUID id=e.book("PROC1","LEFT","ELECTIVE");Instant at=Instant.now().plus(1,ChronoUnit.DAYS);
  java.util.function.LongFunction<Map<String,Object>> when=v->cmd("roomCode","R1","scheduledStart",at.toString(),"scheduledEnd",at.plus(1,ChronoUnit.HOURS).toString(),"expectedVersion",v);
  assertEquals("capability_denied",code(()->e.s.schedule(other,id,when.apply(1))));
  assertEquals("BOOKED",e.s.schedule(operates,id,when.apply(1)).get("state"));
  assertEquals(true,((Map<?,?>)e.s.details(operates,id).get("may")).get("cancel"));assertEquals(false,((Map<?,?>)e.s.details(other,id).get("may")).get("cancel"));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M14','theatre_operating_doctor_runs_case','0'::jsonb,?)",e.cell,e.fac,e.p1);
  assertEquals("capability_denied",code(()->e.s.cancel(operates,id,cmd("reason","synthetic","expectedVersion",2))));
  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND setting_key='theatre_operating_doctor_runs_case'",e.cell);
  assertEquals("CANCELLED",e.s.cancel(operates,id,cmd("reason","synthetic","expectedVersion",2)).get("state"));
  UUID next=e.toPreOp();e.check(next,"TIME_OUT","TO1");e.teamAndFirstCount(next);
  assertEquals("capability_denied",code(()->e.s.startProcedure(other,next,cmd("expectedVersion",3))));
  assertEquals("IN_PROCEDURE",e.s.startProcedure(operates,next,cmd("expectedVersion",3)).get("state"));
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
