package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.sql.*;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.medicuria.pharmacy.Domain.*;

/** How many supplies a record holds before a merge closes it, on real PostgreSQL as the restricted runtime role. SYNTHETIC data only. */
class MergeCheckPgIntegrationTest {
 @Test void suppliesAreCountedForTheNarrowRightOnly()throws Exception{
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();
  var env=new PgFixture.GateEnv();env.enable();var ds=PgFixture.runtime();
  var db=new Db(new JdbcTemplate(ds),tools.jackson.databind.json.JsonMapper.builder().build(),new DataSourceTransactionManager(ds),Clock.systemUTC(),new PharmacyModuleGate(env),"medicuria_pharmacy_runtime","UTC");
  var api=new MergeCheckApi(db,Clock.systemUTC());UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),patient=UUID.randomUUID();
  // Written past the supply rules: only the counting is under test.
  try(Connection c=PgFixture.admin().getConnection();Statement s=c.createStatement()){
   s.execute("SET session_replication_role=replica");
   for(String status:List.of("RECONCILED","RESERVED","DENIED","RESERVATION_RELEASED"))
    s.execute("INSERT INTO "+Db.S+"dispenses(dispense_id,cell_id,facility_id,order_ref,order_version,patient_ref,product_code,batch_id,location_code,quantity,unit,control_config_id,witness_required,reservation_digest,status,reserved_by) VALUES('"+
     UUID.randomUUID()+"','"+cell+"','"+fac+"','"+UUID.randomUUID()+"',1,'"+patient+"','TEST','"+UUID.randomUUID()+"','MAIN',1,'TAB','"+UUID.randomUUID()+"',false,'"+"a".repeat(64)+"','"+status+"','"+UUID.randomUUID()+"')");
  }
  var decider=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.MERGE_CHECK));
  assertEquals(Map.of("MEDICINE_SUPPLY",2L),api.counts(decider,patient));
  assertEquals(Map.of("MEDICINE_SUPPLY",0L),api.counts(new Actor(decider.id(),cell,UUID.randomUUID(),decider.grants()),patient),"another hospital's supplies are not counted");
  assertThrows(RuntimeException.class,()->api.counts(new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ)),patient));
 }
}
