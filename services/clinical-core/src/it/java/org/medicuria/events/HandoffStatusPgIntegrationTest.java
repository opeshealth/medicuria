package org.medicuria.events;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/** "Told another way" (V1450, R1450) on a real PostgreSQL as the restricted runtime and dispatcher roles. Synthetic data only. */
final class HandoffStatusPgIntegrationTest{
 private static final Duration LATE=Duration.ofMinutes(15);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),event=UUID.randomUUID();
 private final TrustedAccessContext admin=actor(fac,Set.of(HandoffStatus.PERMISSION));
 private static String env(String k){return System.getenv(k);}
 private static String envOr(String k,String d){String v=System.getenv(k);return v==null?d:v;}
 private static Connection owner()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection dispatcher()throws SQLException{
  Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),envOr("MEDICURIA_CC_TEST_DISPATCHER_USER","medicuria_outbox_dispatcher"),envOr("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD","cc-ci-only"));
  c.setAutoCommit(false);return c;
 }
 private TrustedAccessContext actor(UUID facility,Set<String> rights){return new TrustedAccessContext(tenant,facility,UUID.randomUUID(),rights,Set.of());}
 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T as(TrustedAccessContext a,Work<T> work)throws SQLException{
  try(Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"))){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);T out=work.run(c);c.commit();return out;
  }
 }
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void refused(String code,TrustedAccessContext a,Work<?> work){assertEquals(code,assertThrows(HandoffStatus.Refused.class,()->as(a,work)).code());}
 @BeforeEach void aHospitalWithOneEventGivenUp()throws SQLException{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  try(Connection c=owner()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"H-"+f);
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload,created_at) VALUES(?,?,?,'hand_off_test',?,1,'hand_off_test.lost',1,?,'{}'::jsonb,now())",tenant,fac,event,UUID.randomUUID(),UUID.randomUUID());
   exec(c,"UPDATE clinical_outbox SET dead_lettered_at=now(),last_error_class='SINK_ERROR',delivery_attempts=10 WHERE event_id=?",event);
  }
 }
 private Object undelivered(TrustedAccessContext a)throws SQLException{return as(a,c->HandoffStatus.view(c,a,Instant.now(),LATE,List.of()).get("undeliveredTotal"));}
 private long seenByTheWatch()throws SQLException{
  try(Connection c=dispatcher()){return count(c,"SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND dead_lettered_at IS NOT NULL"+HandoffStatus.OPEN,tenant);}
 }
 @Test void aLineToldAnotherWayLeavesTheListAndTheDailyMessageAndIsAudited()throws SQLException{
  assertEquals(1L,undelivered(admin));assertEquals(1L,seenByTheWatch());
  UUID command=UUID.randomUUID();
  assertFalse(as(admin,c->HandoffStatus.tellAnotherWay(c,admin,command,event,"Kitchen told by telephone")).replayed());
  assertTrue(as(admin,c->HandoffStatus.tellAnotherWay(c,admin,command,event,"Kitchen told by telephone")).replayed(),"a retry after a lost reply is the same note");
  refused("command_id_reused",admin,c->HandoffStatus.tellAnotherWay(c,admin,command,event,"Something else"));
  refused("already_told_another_way",admin,c->HandoffStatus.tellAnotherWay(c,admin,UUID.randomUUID(),event,"Told twice"));
  refused("already_told_another_way",admin,c->HandoffStatus.sendAgain(c,admin,UUID.randomUUID(),event));
  assertEquals(0L,undelivered(admin));assertEquals(0L,seenByTheWatch());
  try(Connection c=owner()){
   assertEquals(1L,count(c,"SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND operation='handoff.told_another_way' AND actor_id=? AND command_id=?",tenant,admin.actorId(),command));
   assertThrows(SQLException.class,()->exec(c,"DELETE FROM clinical_outbox_told_another_way WHERE command_id=?",command),"the note is never removed");
  }
 }
 @Test void withoutTheRightOrFromAnotherHospitalNothingIsNoted()throws SQLException{
  var nobody=actor(fac,Set.of());var elsewhere=actor(fac2,Set.of(HandoffStatus.PERMISSION));
  refused("permission_denied",nobody,c->HandoffStatus.tellAnotherWay(c,nobody,UUID.randomUUID(),event,"Told"));
  refused("not_found",elsewhere,c->HandoffStatus.tellAnotherWay(c,elsewhere,UUID.randomUUID(),event,"Told"));
  assertEquals(1L,undelivered(admin));assertEquals(0L,undelivered(elsewhere));
 }
 @Test void aMessageSentAgainIsNotNotedAsTold()throws SQLException{
  as(admin,c->HandoffStatus.sendAgain(c,admin,UUID.randomUUID(),event));
  refused("already_sent_again",admin,c->HandoffStatus.tellAnotherWay(c,admin,UUID.randomUUID(),event,"Told"));
 }
 @Test void theListNamesWhatIsNotConnected()throws SQLException{
  assertFalse(((List<?>)as(admin,c->HandoffStatus.view(c,admin,Instant.now(),LATE,List.of()).get("notConnected"))).isEmpty());
 }
}
