package org.medicuria.operations;

import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Pure rules of the drawn perioperative records (V1076) and steriliser step details (V1075). */
final class M14PeriopRulesTest {
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 @Test void fieldsAreBounded(){
  assertEquals("invalid_asa",code(()->M14PeriopService.whole(7,"invalid_asa",1,6)));
  assertEquals("invalid_blood_loss",code(()->M14PeriopService.whole(-1,"invalid_blood_loss",0,20000)));
  assertEquals("invalid_blood_loss",code(()->M14PeriopService.whole(1.5,"invalid_blood_loss",0,20000)));
  assertEquals(250,M14PeriopService.whole(250,"x",0,20000));
  assertEquals("invalid_findings",code(()->M14PeriopService.text("  ","invalid_findings",3,4000)));
  assertEquals("invalid_route",code(()->M14PeriopService.oneOf("NASAL",M14PeriopService.ROUTES,"invalid_route")));
  assertEquals("invalid_results_seen",code(()->M14PeriopService.flag(null,"invalid_results_seen")));
 }
 /** The surgeon operates (m14:perform) and the theatre nurse assists (m14:intraop): either writes the operation record and ends the operation. */
 @Test void theOperationRecordTakesTheSurgeonOrTheNurse(){
  for(String right:new String[]{"m14:perform","m14:intraop"})assertDoesNotThrow(()->M14Service.mayBeOperating(person(right),"m14:intraop","m14:perform"));
  // Whoever reads theatre may be the operating doctor: the case decides, in the transaction (M14SurgeryPgTest). Everybody else is refused at once.
  assertDoesNotThrow(()->M14Service.mayBeOperating(person("m14:read"),"m14:intraop","m14:perform"));
  assertEquals("capability_denied",code(()->M14Service.mayBeOperating(person("m14:receive"),"m14:intraop","m14:perform")));
 }
 private static org.medicuria.operations.domain.OperationWorkflow.Actor person(String right){
  var id=java.util.UUID.randomUUID();return new org.medicuria.operations.domain.OperationWorkflow.Actor(id,id,id,java.util.Set.of(right));
 }
 @Test void timesAreNotInTheFuture(){
  Instant now=Instant.parse("2026-12-19T10:00:00Z");
  assertDoesNotThrow(()->M14PeriopService.notFuture(now.plusSeconds(200),now,"invalid_given_at"));
  assertEquals("invalid_given_at",code(()->M14PeriopService.notFuture(now.plusSeconds(600),now,"invalid_given_at")));
 }
 @Test void stepDetailsAreRequired(){
  var none=M14CssdRules.StepDetails.NONE;
  assertEquals("m14_cssd_clean_method_required",code(()->M14CssdRules.requireStepDetails("CLEANED",none,10)));
  assertEquals("m14_cssd_clean_dry_required",code(()->M14CssdRules.requireStepDetails("CLEANED",new M14CssdRules.StepDetails("MANUAL",false,null,null,null),10)));
  assertEquals("m14_cssd_indicator_not_placed",code(()->M14CssdRules.requireStepDetails("PACKED",new M14CssdRules.StepDetails(null,null,10,false,null),10)));
  assertEquals("m14_cssd_count_mismatch",code(()->M14CssdRules.requireStepDetails("PACKED",new M14CssdRules.StepDetails(null,null,9,true,null),10)));
  assertDoesNotThrow(()->M14CssdRules.requireStepDetails("PACKED",new M14CssdRules.StepDetails(null,null,10,true,null),10));
  assertEquals("invalid_method",code(()->M14CssdRules.StepDetails.of(Map.of("method","BOIL"))));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_steriliser_busy"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14PeriopApi.status("m14_periop_wrong_case_state"));
 }
 @Test void signAndCountAndConditionRules(){
  var me=java.util.UUID.randomUUID();
  assertDoesNotThrow(()->M14PeriopService.requireOwnRecord(me,me));
  assertEquals("m14_sign_own_record_only",code(()->M14PeriopService.requireOwnRecord(me,java.util.UUID.randomUUID())));
  assertTrue(M14Service.countBalances(10,2,12));assertFalse(M14Service.countBalances(10,null,12));
  assertEquals("m14_cssd_say_which_piece",code(()->M14CssdRules.requireConditionNote("PIECE_MISSING",null)));
  assertDoesNotThrow(()->M14CssdRules.requireConditionNote("COMPLETE",null));
  assertEquals(HttpStatus.CONFLICT,M14PeriopApi.status("m14_record_already_signed"));
 }
}
