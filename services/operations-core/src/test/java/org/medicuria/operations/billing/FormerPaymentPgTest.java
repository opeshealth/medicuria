package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** What a patient paid in the former system (V1992) on real PostgreSQL with the restricted runtime role. Every value here is invented. */
final class FormerPaymentPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),reader=UUID.randomUUID(),patient=UUID.randomUUID(),other=UUID.randomUUID();
 private DriverManagerDataSource ds;private JdbcTemplate admin;private FormerPaymentApi api;

 @BeforeEach void ready(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  admin=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
  var json=JsonMapper.builder().build();
  api=new FormerPaymentApi(null,new BillingCore(new JdbcTemplate(ds),json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),json);
  pay(patient,"PAYMENT","1","2024-01-05T09:00:00Z",5000,"[[\"LAB\",\"Invented test\",2,2500]]");
  pay(patient,"DEPOSIT","2","2024-02-05T09:00:00Z",700,"[]");
  pay(other,"PAYMENT","3","2024-01-06T09:00:00Z",900,"[]");
 }
 private void pay(UUID who,String kind,String no,String at,long amount,String lines){
  admin.update("INSERT INTO medicuria_operations.m19_former_payments(cell_id,facility_id,payment_id,patient_ref,kind,former_number,recorded_at,currency,amount_minor,cashier_name,lines,source_table,source_id,import_ref) "+
   "VALUES(?,?,?,?,?,?,?::timestamptz,'XAF',?,'Invented Cashier',?::jsonb,'synthetic',?,'synthetic-export')",cell,facility,UUID.randomUUID(),who,kind,no,at,amount,lines,no);
 }
 private Actor actor(UUID f,String...rights){return new Actor(reader,cell,f,Set.of(rights));}
 private long reads(){return admin.queryForObject("SELECT count(*) FROM medicuria_operations.m19_bill_reads WHERE facility_id=? AND opened='FORMER_PAYMENTS' AND record_id=? AND patient_ref=? AND actor_id=?",Long.class,facility,patient,patient,reader);}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Object o){return (List<Map<String,Object>>)o;}

 @Test void onePatientsPaymentsAreShownNewestFirstAndTheOpeningIsRecorded(){
  var out=api.of(actor(facility,"m19:read"),patient,0,50);
  assertEquals(2L,out.get("total"));
  var rows=list(out.get("payments"));
  assertEquals(List.of("2","1"),rows.stream().map(r->r.get("number")).toList());
  assertEquals(5000L,rows.get(1).get("amountMinor"));assertEquals("Invented Cashier",rows.get(1).get("cashier"));assertEquals("2024-01-05T09:00:00Z",rows.get(1).get("at"));
  assertEquals(Map.of("kind","LAB","name","Invented test","quantity",2,"priceMinor",2500),list(rows.get(1).get("lines")).getFirst());
  assertEquals(1L,reads());
  assertEquals(List.of("1"),list(api.of(actor(facility,"m19:read"),patient,1,1).get("payments")).stream().map(r->r.get("number")).toList());
 }
 @Test void withoutTheRightOfABillNothingIsShownOrRecorded(){
  for(String right:List.of("m21:read","m19:cashier","m19:lab_price_read","gov:read"))assertThrows(WorkflowViolation.class,()->api.of(actor(facility,right),patient,0,50),right);
  assertEquals(0L,api.of(actor(UUID.randomUUID(),"m19:read"),patient,0,50).get("total"),"another facility has nothing");
  for(int[] p:new int[][]{{-1,50},{0,0},{0,101}})assertThrows(BillingException.class,()->api.of(actor(facility,"m19:read"),patient,p[0],p[1]));
  assertEquals(0L,reads());
 }
 @Test void theServiceCannotWriteThemAndNobodyChangesThem(){
  JdbcTemplate runtime=new JdbcTemplate(ds);
  for(String sql:List.of("DELETE FROM medicuria_operations.m19_former_payments","UPDATE medicuria_operations.m19_former_payments SET amount_minor=0","INSERT INTO medicuria_operations.m19_former_payments DEFAULT VALUES"))
   assertThrows(DataAccessException.class,()->runtime.update(sql),sql);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_operations.m19_former_payments SET amount_minor=0 WHERE facility_id=?",facility));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_operations.m19_former_payments WHERE facility_id=?",facility));
  assertThrows(DataAccessException.class,()->pay(patient,"PAYMENT","1","2024-01-05T09:00:00Z",1,"[]"),"the same source row is never held twice");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_operations.m19_accounts WHERE facility_id=?",Long.class,facility),"no account of today");
 }
}
