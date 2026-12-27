package org.medicuria.operations;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * V1020 two signatures above the M21 limit and the combined approvals inbox, on real PostgreSQL through the restricted runtime role.
 * Synthetic values only. The setting M21 two_signatures_above_minor is off (0) by default; each test that needs it sets 1,000,000.
 */
final class ApprovalsTwoSignaturesPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),requester=UUID.randomUUID(),first=UUID.randomUUID(),second=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JsonMapper json=JsonMapper.builder().build();
 private OperationsStore store(){return new OperationsStore(new JdbcTemplate(ds),json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");}
 private ProcurementTwoSignatures two(){return new ProcurementTwoSignatures(store(),new JdbcTemplate(ds));}
 private ApprovalsInbox inbox(){return new ApprovalsInbox(store(),new JdbcTemplate(ds),List.of(),new HrPendingDecisions("",json,4000));}
 private OperationWorkflow.Actor as(UUID who,UUID facility,String...p){return new OperationWorkflow.Actor(who,cell,facility,Set.of(p));}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}

 /** Admin connection with the cell and facility set, for seeding and for checks the runtime role may not do. */
 private JdbcTemplate admin(){
  var one=new SingleConnectionDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
   System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"),true);
  var j=new JdbcTemplate(one);
  j.queryForObject("SELECT set_config('medicuria.cell',?,false)||set_config('medicuria.facility',?,false)",String.class,cell.toString(),fac.toString());
  return j;
 }
 /** Switches two signatures on for this facility, as an administrator would in the settings panel. */
 private void limit(long minor){
  // Written as the installation does, with no hospital named: in the service this limit is changed by two people (V1666).
  var a=admin();
  a.queryForObject("SELECT set_config('medicuria.cell','',false)",String.class);
  a.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','two_signatures_above_minor',?::jsonb,?)",
   cell,fac,String.valueOf(minor),UUID.randomUUID());
  a.queryForObject("SELECT set_config('medicuria.cell',?,false)",String.class,cell.toString());
 }
 private UUID requisition(long amount){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M21','REQUISITION','SUBMITTED',2,?,?,?::jsonb)",id,cell,fac,requester,requester,
   "{\"title\":\"Synthetic oxygen concentrators\",\"amountMinor\":"+amount+",\"currency\":\"XAF\"}");
  return id;
 }
 @SuppressWarnings("unchecked")
 private List<Map<String,Object>> items(OperationWorkflow.Actor a){return (List<Map<String,Object>>)inbox().inbox(a,null).get("items");}
 private Map<String,Object> find(OperationWorkflow.Actor a,UUID id){return items(a).stream().filter(m->id.toString().equals(m.get("id"))).findFirst().orElse(null);}

 @Test void aboveTheLimitNeedsAFirstSignatureByAnotherPersonThenASecond(){
  ready();limit(1_000_000);UUID id=requisition(2_500_000);
  assertNull(find(as(requester,fac,"m21:approve"),id),"never your own request");
  assertEquals("FIRST_SIGNATURE",find(as(first,fac,"m21:approve"),id).get("stage"));
  denied("self_approval_denied",()->two().firstSignature(as(requester,fac,"m21:approve"),id,Map.<String,Object>of("commandId",UUID.randomUUID())));
  UUID cmd=UUID.randomUUID();
  two().firstSignature(as(first,fac,"m21:approve"),id,Map.<String,Object>of("commandId",cmd));
  assertEquals(true,two().firstSignature(as(first,fac,"m21:approve"),id,Map.<String,Object>of("commandId",cmd)).get("replayed"),"a retry makes no duplicate");
  denied("already_signed",()->two().firstSignature(as(second,fac,"m21:approve"),id,Map.<String,Object>of("commandId",UUID.randomUUID())));
  assertNull(find(as(first,fac,"m21:approve"),id),"the first signer cannot also be the second");
  assertEquals("SECOND_SIGNATURE",find(as(second,fac,"m21:approve"),id).get("stage"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='FIRST_SIGNATURE'",Long.class,id));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type='FIRST_SIGNATURE'",Long.class,id));
 }

 @Test void theApprovalGuardStampsTheLimitAndRefusesTheSamePersonTwice(){
  ready();limit(1_000_000);UUID id=requisition(2_500_000);var st=store();var j=new JdbcTemplate(ds);
  var byFirst=new OperationWorkflow.Item(id,cell,fac,"M21","REQUISITION","APPROVED",3,requester,first,Map.<String,Object>of("amountMinor",2_500_000L,"currency","XAF"));
  denied("second_signature_required",()->st.scoped(as(first,fac),()->{ProcurementGuards.requireTwoSignatures(j,byFirst);return null;}));
  two().firstSignature(as(first,fac,"m21:approve"),id,Map.<String,Object>of("commandId",UUID.randomUUID()));
  denied("same_person_cannot_sign_twice",()->st.scoped(as(first,fac),()->{ProcurementGuards.requireTwoSignatures(j,byFirst);return null;}));
  var bySecond=new OperationWorkflow.Item(id,cell,fac,"M21","REQUISITION","APPROVED",3,requester,second,Map.<String,Object>of("amountMinor",2_500_000L,"currency","XAF"));
  st.scoped(as(second,fac),()->{ProcurementGuards.requireTwoSignatures(j,bySecond);return Boolean.TRUE;});
  assertEquals(1_000_000L,admin().queryForObject("SELECT threshold_minor FROM medicuria_operations.m21_approval_stamps WHERE item_id=?",Long.class,id),"the limit in force is stamped");
 }

 @Test void theDatabaseRefusesAnApprovalAboveTheLimitWithoutASecondSigner(){
  ready();limit(1_000_000);UUID id=requisition(2_500_000);
  assertThrows(Exception.class,()->store().scoped(as(second,fac),()->new JdbcTemplate(ds).update(
   "INSERT INTO medicuria_operations.m21_approval_stamps(cell_id,facility_id,item_id,approver,amount_minor,threshold_minor,first_signer) VALUES(?,?,?,?,?,?,NULL)",
   cell,fac,id,second,2_500_000L,1_000_000L)),"m21_two_signatures_above");
  assertThrows(Exception.class,()->store().scoped(as(second,fac),()->new JdbcTemplate(ds).update(
   "UPDATE medicuria_operations.items SET status='APPROVED',last_actor=?,version=version+1 WHERE id=?",second,id)),"no APPROVED without a stamp");
 }

 @Test void offByDefaultOneApprovalIsEnough(){
  ready();UUID big=requisition(2_500_000);
  assertEquals(0L,((Number)two().policy(as(first,fac,"gov:read")).get("twoSignaturesAboveMinor")).longValue(),"off by default");
  assertEquals("APPROVE",find(as(first,fac,"m21:approve"),big).get("stage"));
  denied("second_signature_not_needed",()->two().firstSignature(as(first,fac,"m21:approve"),big,Map.<String,Object>of("commandId",UUID.randomUUID())));
  var byFirst=new OperationWorkflow.Item(big,cell,fac,"M21","REQUISITION","APPROVED",3,requester,first,Map.<String,Object>of("amountMinor",2_500_000L,"currency","XAF"));
  var j=new JdbcTemplate(ds);
  store().scoped(as(first,fac),()->{ProcurementGuards.requireTwoSignatures(j,byFirst);return Boolean.TRUE;});
  assertEquals(0L,admin().queryForObject("SELECT threshold_minor FROM medicuria_operations.m21_approval_stamps WHERE item_id=?",Long.class,big),"off is stamped as 0");
 }

 @Test void belowTheLimitIsOneApprovalAndOtherHospitalsSeeNothing(){
  ready();limit(1_000_000);UUID id=requisition(50_000);
  assertEquals("APPROVE",find(as(first,fac,"m21:approve"),id).get("stage"));
  denied("second_signature_not_needed",()->two().firstSignature(as(first,fac,"m21:approve"),id,Map.<String,Object>of("commandId",UUID.randomUUID())));
  assertNull(find(as(first,fac,"m21:read"),id),"no deciding permission, nothing waiting");
  assertTrue(items(as(first,UUID.randomUUID(),"m21:approve")).isEmpty(),"another facility sees nothing");
  assertEquals(1_000_000L,((Number)two().policy(as(first,fac,"gov:read")).get("twoSignaturesAboveMinor")).longValue());
  denied("capability_denied",()->two().policy(as(first,fac)));
 }

 /** The hospital's choice, written as the deployment does: this connection names no hospital, so V1666 asks for no proposal. */
 private void onePerson(String key){
  new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")))
   .update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21',?,'0'::jsonb,?)",cell,fac,key,UUID.randomUUID());
 }
 /** Settings requisition_approval_needs_second_person (V1730) and two_signatures_need_second_person (V1731): both signatures are still given. */
 @Test void onePersonAsksAndSignsTwiceOnlyByTheHospitalsChoices(){
  ready();limit(1_000_000);UUID id=requisition(2_500_000);var me=as(requester,fac,"m21:approve");var j=new JdbcTemplate(ds);
  onePerson("requisition_approval_needs_second_person");
  assertEquals("FIRST_SIGNATURE",find(me,id).get("stage"));
  two().firstSignature(me,id,Map.<String,Object>of("commandId",UUID.randomUUID()));
  assertNull(find(me,id),"the second signature is another person's");
  var mine=new OperationWorkflow.Item(id,cell,fac,"M21","REQUISITION","APPROVED",3,requester,requester,Map.<String,Object>of("amountMinor",2_500_000L,"currency","XAF"));
  denied("same_person_cannot_sign_twice",()->store().scoped(as(requester,fac),()->{ProcurementGuards.requireTwoSignatures(j,mine);return null;}));
  onePerson("two_signatures_need_second_person");
  assertEquals("SECOND_SIGNATURE",find(me,id).get("stage"));
  var policy=two().policy(me);assertEquals(true,policy.get("selfApprovalAllowed"));assertEquals(true,policy.get("onePersonSignsTwice"));
  store().scoped(as(requester,fac),()->{ProcurementGuards.requireTwoSignatures(j,mine);return Boolean.TRUE;});
  assertEquals(true,admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.m21_approval_stamps WHERE item_id=?",Boolean.class,id));
  for(String action:List.of("PURCHASE_REQUEST_SIGNED","PURCHASE_SIGNED_TWICE"))
   assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action=?",Long.class,id,action+"_WITHOUT_SECOND_PERSON"),action);
 }
}
