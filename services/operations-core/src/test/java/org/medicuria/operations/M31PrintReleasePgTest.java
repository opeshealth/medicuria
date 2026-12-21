package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** V960 general print releases on real PostgreSQL with the restricted runtime role and FORCE RLS. All records are SYNTHETIC. */
final class M31PrintReleasePgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),clerk=UUID.randomUUID(),nurse=UUID.randomUUID();
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private PrintReleaseStore store(){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return new PrintReleaseStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
 }
 private OperationWorkflow.Actor as(UUID who,UUID facility){return new OperationWorkflow.Actor(who,cell,facility,Set.of());}
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 private PrintReleaseStore.NewRelease req(UUID cmd,String ref,String purpose){
  return new PrintReleaseStore.NewRelease(cmd,"LAB_REPORT",ref,1L,"Full blood count","Synthetic purpose "+purpose,null);
 }

 @Test void copiesAreNumberedOnceAndRetriesMakeNoDuplicate(){
  pgOnly();var s=store();var a=as(clerk,fac);String ref="LAB-"+UUID.randomUUID();
  UUID cmd=UUID.randomUUID();
  var first=s.release(a,req(cmd,ref,"one"));
  assertEquals(1,first.copyNumber());assertEquals("ORIGINAL",first.printKind());assertFalse(first.replayed());
  assertTrue(first.verificationCode().matches("[A-Z2-7]{32}"));
  var again=s.release(a,req(cmd,ref,"one"));
  assertEquals(first.releaseId(),again.releaseId(),"retry after a lost reply returns the same release");assertTrue(again.replayed());
  assertEquals("idempotency_collision",code(()->s.release(a,req(cmd,ref,"changed"))));
  var second=s.release(as(nurse,fac),req(UUID.randomUUID(),ref,"two"));
  assertEquals(2,second.copyNumber());assertEquals("COPY",second.printKind());
  assertEquals(2,s.history(a,"LAB_REPORT",ref).size());
  // A different version starts its own numbering.
  var v2=s.release(a,new PrintReleaseStore.NewRelease(UUID.randomUUID(),"LAB_REPORT",ref,2L,null,null,null));
  assertEquals(1,v2.copyNumber());
  String payload=admin().queryForObject("SELECT string_agg(payload::text,' ') FROM medicuria_operations.m31_print_release_outbox WHERE release_id=?",String.class,first.releaseId());
  assertFalse(payload.contains("Synthetic")||payload.contains("Full blood"),"no free text in the outbox");
 }

 @Test void releasesAreAppendOnlyAndNumbersCannotBeChosen(){
  pgOnly();var s=store();var a=as(clerk,fac);String ref="RX-"+UUID.randomUUID();
  var r=s.release(a,req(UUID.randomUUID(),ref,"x"));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m31_print_releases SET copy_number=9 WHERE release_id=?",r.releaseId()));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.m31_print_releases WHERE release_id=?",r.releaseId()));
  assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.m31_print_releases(release_id,cell_id,facility_id,document_kind,document_ref,"+
   "document_version,copy_number,print_kind,verification_code,actor_id,command_id,request_hash) VALUES(?,?,?,'LAB_REPORT',?,1,5,'COPY',?,?,?,'h')",
   UUID.randomUUID(),cell,fac,ref,"A".repeat(32),clerk,UUID.randomUUID()),"a skipped copy number is refused by the database");
 }

 @Test void verificationIsScopedAndRevealsNoPatientData(){
  pgOnly();var s=store();var a=as(clerk,fac);String ref="CERT-"+UUID.randomUUID();
  var r=s.release(a,req(UUID.randomUUID(),ref,"x"));
  var ok=s.verify(cell,fac,r.verificationCode());
  assertTrue(ok.valid());assertEquals(1,ok.copyNumber());assertEquals("LAB_REPORT",ok.documentKind());
  assertFalse(s.verify(cell,UUID.randomUUID(),r.verificationCode()).valid(),"another facility does not see it");
  assertFalse(s.verify(cell,fac,"B".repeat(32)).valid());
  assertFalse(s.verify(cell,fac,"bad").valid());
  assertTrue(s.history(as(clerk,UUID.randomUUID()),"LAB_REPORT",ref).isEmpty(),"row-level security");
  assertEquals("invalid_print_release",code(()->s.release(a,new PrintReleaseStore.NewRelease(UUID.randomUUID(),"lab report","x y",1L,null,null,null))));
 }
 /** V1274: the desk records language and paper; they are kept, read back, part of the retry fingerprint and limited to the known lists. */
 @Test void languageAndPaperAreRecordedAndChecked(){
  pgOnly();var s=store();var a=as(clerk,fac);String ref="patient:"+UUID.randomUUID();UUID cmd=UUID.randomUUID();
  var r=s.release(a,new PrintReleaseStore.NewRelease(cmd,"VISIT_RECEIPT",ref,1L,null,null,null,"fr","THERMAL_80"));
  assertEquals("fr",r.language());assertEquals("THERMAL_80",r.paper());
  assertEquals("fr",s.history(a,"VISIT_RECEIPT",ref).getFirst().language());
  var again=s.release(a,new PrintReleaseStore.NewRelease(cmd,"VISIT_RECEIPT",ref,1L,null,null,null,"fr","THERMAL_80"));
  assertTrue(again.replayed());assertEquals(r.releaseId(),again.releaseId());
  assertEquals("idempotency_collision",code(()->s.release(a,new PrintReleaseStore.NewRelease(cmd,"VISIT_RECEIPT",ref,1L,null,null,null,"en","THERMAL_80"))));
  assertEquals("invalid_print_release",code(()->s.release(a,new PrintReleaseStore.NewRelease(UUID.randomUUID(),"VISIT_RECEIPT",ref,1L,null,null,null,"de",null))));
  assertEquals("invalid_print_release",code(()->s.release(a,new PrintReleaseStore.NewRelease(UUID.randomUUID(),"VISIT_RECEIPT",ref,1L,null,null,null,null,"ROLL"))));
  // A bilingual FR + EN sheet is stored as 'both' (V1274 varchar(4)), not as its first language; the database check refuses anything else.
  var both=s.release(a,new PrintReleaseStore.NewRelease(UUID.randomUUID(),"VISIT_RECEIPT",ref,1L,null,null,null,"both","A4"));
  assertEquals("both",both.language());
  assertEquals("both",admin().queryForObject("SELECT language FROM medicuria_operations.m31_print_releases WHERE release_id=?",String.class,both.releaseId()));
  assertEquals("invalid_print_release",code(()->s.release(a,new PrintReleaseStore.NewRelease(UUID.randomUUID(),"VISIT_RECEIPT",ref,1L,null,null,null,"bothx",null))));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m31_print_releases SET paper='A4' WHERE release_id=?",r.releaseId()),"append-only");
  var old=s.release(a,req(UUID.randomUUID(),"RX-"+UUID.randomUUID(),"v960"));
  assertNull(old.language());assertNull(old.paper());
 }
}
