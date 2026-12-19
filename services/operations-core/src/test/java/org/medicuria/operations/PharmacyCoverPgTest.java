package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.billing.BillingCore;
import org.medicuria.operations.billing.PharmacyCoverService;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** M19 pharmacy payment and cover read against real PostgreSQL as the restricted runtime role (FORCE RLS). Synthetic fixtures only. */
final class PharmacyCoverPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),patient=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private PharmacyCoverService service(){DataSource ds=runtime();
  return new PharmacyCoverService(new BillingCore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime"));}
 private OperationWorkflow.Actor actor(String...perms){return new OperationWorkflow.Actor(UUID.randomUUID(),cell,facility,Set.of(perms));}

 private UUID account(){
  JdbcTemplate a=admin();UUID acc=UUID.randomUUID();
  a.update("INSERT INTO medicuria_operations.m19_currencies(cell_id,facility_id,code,minor_digits,status,created_by,approved_by,approved_at) VALUES (?,?,'XAF',0,'ACTIVE',?,?,clock_timestamp()) ON CONFLICT DO NOTHING",cell,facility,maker,checker);
  a.update("INSERT INTO medicuria_operations.m19_accounts(cell_id,facility_id,account_id,patient_ref,currency,created_by) VALUES (?,?,?,?,'XAF',?)",cell,facility,acc,patient,maker);
  return acc;
 }

 @Test void noAccountMeansNoCoverAndAnUncapturedDispense(){
  ready();
  UUID dispense=UUID.randomUUID();
  Map<String,Object> out=service().read(actor("m19:read"),patient,List.of(dispense));
  assertNull(out.get("coverage"));
  assertEquals("NOT_CAPTURED",out.get("paymentState"));
  assertNull(out.get("amountMinor"));
 }

 @Test void approvedCoverIsShownAndUnpricedDispenseSaysSo(){
  ready();
  UUID acc=account(),cov=UUID.randomUUID(),dispense=UUID.randomUUID();
  JdbcTemplate a=admin();
  a.update("INSERT INTO medicuria_operations.m19_coverages(cell_id,facility_id,coverage_id,account_id,kind,basis_ref,valid_until,requested_by) VALUES (?,?,?,?,'EXEMPTION','SYN-EXEMPT-1',clock_timestamp()+interval '30 days',?)",cell,facility,cov,acc,maker);
  a.update("UPDATE medicuria_operations.m19_coverages SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE coverage_id=?",checker,cov);
  a.update("INSERT INTO medicuria_operations.m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,quantity,occurred_at) VALUES (?,?,'DISPENSE',?,'SYNAMX500','Synthetic',?,1,clock_timestamp())",cell,facility,dispense,patient);
  Map<String,Object> out=service().read(actor("m19:read"),patient,List.of(dispense));
  Map<?,?> c=(Map<?,?>)out.get("coverage");
  assertEquals("EXEMPTION",c.get("kind"));assertEquals("SYN-EXEMPT-1",c.get("basisRef"));
  assertEquals("UNPRICED",out.get("paymentState"));
 }

 @Test void wrongPermissionAndOtherFacilityAreRefusedOrEmpty(){
  ready();
  account();
  assertThrows(WorkflowViolation.class,()->service().read(actor("m25:read"),patient,List.of()));
  var other=new OperationWorkflow.Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of("m19:read"));
  assertNull(service().read(other,patient,List.of()).get("coverage"));
 }
}
