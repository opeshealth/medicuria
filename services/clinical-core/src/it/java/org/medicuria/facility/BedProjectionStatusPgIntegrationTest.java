package org.medicuria.facility;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.events.OutboxPollPolicy;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** The bed projection state staff and monitoring see while the dispatcher is absent, paused, unreachable and resumed, on a REAL PostgreSQL 18.6 as the restricted roles. Synthetic data only. */
final class BedProjectionStatusPgIntegrationTest {
 /** The loop runs, but every round in these tests is driven by runOnce: no timer round within the test and no NOTIFY wake-up racing the dead-letter set-up. */
 private static final OutboxPollPolicy MANUAL=OutboxPollPolicy.fixed(Duration.ofHours(1));
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static String envOr(String k,String d){String v=System.getenv(k);return v==null?d:v;}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final DataSource RUNTIME=(DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->runtime());
 private static Connection dispatcher()throws SQLException{
  Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),envOr("MEDICURIA_CC_TEST_DISPATCHER_USER","medicuria_outbox_dispatcher"),envOr("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD","cc-ci-only"));
  c.setAutoCommit(false);return c;
 }
 private static final class Shifted extends Clock {
  private volatile Duration offset=Duration.ZERO;
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
  @Override public Instant instant(){return Instant.now().plus(offset);}
 }
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();
 private final Shifted clock=new Shifted();
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{return Long.parseLong(text(sql,a));}
 private String text(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   // Isolate: events of earlier tests are not ours, dead letters included (a later delivered revision supersedes them).
   exec(c,"UPDATE clinical_outbox SET delivered_at=GREATEST(clock_timestamp(),created_at) WHERE delivered_at IS NULL AND dead_lettered_at IS NULL");
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload,delivered_at) "
     +"SELECT DISTINCT ON (tenant_id,facility_id,aggregate_id) tenant_id,facility_id,gen_random_uuid(),'bed',aggregate_id,1000000,'bed.in_service',1,gen_random_uuid(),'{}'::jsonb,clock_timestamp() FROM clinical_outbox WHERE aggregate_type='bed' AND dead_lettered_at IS NOT NULL "
     +"ON CONFLICT DO NOTHING");
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"BP-"+f);
  }
 }
 private UUID patient()throws SQLException{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private TrustedAccessContext who(UUID f){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),Set.of("bed:manage","bed:assign","bed:read"),Set.of());}
 private BedOccupancyJdbc svc(TrustedAccessContext a){return new BedOccupancyJdbc(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;}).dischargePayment((x,p,e)->new DischargePaymentClearance.Answer("PAID",true,"account:synthetic"));}
 /** A bed a patient has left is "To clean"; the ward marks it clean before the next patient (setting m04.wards.cleanBeforeReuse, on at installation). */
 private void cleaned(TrustedAccessContext a,UUID bed){new WardBoardJdbc(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;}).setMarkers(a,bed,new WardBoardJdbc.Markers(1,"CLEAN","NONE","ANY","STANDARD",null),now);}
 private ClinicalOutboxRunner runner(ClinicalOutboxDispatcher.Connections c){return BedProjectionOutbox.runner(RUNTIME,c,clock);}

 @Test void aPausedDispatcherIsReportedUntilItCatchesUpWithOneOccupantPerBed()throws Exception{
  ready();fixtures();var a=who(fac);var s=svc(a);var status=new BedProjectionStatus(clock);
  UUID ward=s.createWard(a,"BP1","Projection Ward",now),b1=s.addBed(a,ward,"B1",now),b2=s.addBed(a,ward,"B2",now);
  UUID p=patient(),enc=UUID.randomUUID(),rival=patient();

  // No dispatcher credentials: nothing is presented as current, and readiness says so.
  assertEquals("NOT_RUNNING",status.facility(a,s).get("state"));
  assertTrue(status.readinessJson().contains("\"state\":\"NOT_RUNNING\""),status.readinessJson());

  // A running dispatcher applies the admission. The loop period is long, so the test steps the rounds.
  var worker=runner(BedProjectionStatusPgIntegrationTest::dispatcher);status.worker(worker);
  var loop=worker.start(MANUAL,false);
  assertTrue(status.readinessJson().contains("\"state\":\"UNKNOWN\""),"no figures before the first round: "+status.readinessJson());
  s.assign(a,UUID.randomUUID(),b1,enc,p,now);
  assertEquals("CATCHING_UP",status.facility(a,s).get("state"));
  worker.runOnce();
  var current=status.facility(a,s);
  assertEquals("CURRENT",current.get("state"));assertEquals(0L,current.get("pendingChanges"));assertNotNull(current.get("lastAppliedAt"));
  assertTrue(status.readinessJson().contains("\"state\":\"CURRENT\",\"worker\":\"RUNNING\",\"pendingChanges\":0"),status.readinessJson());

  // Pause it. Placement stays available, a competing reservation is refused and the lag is visible.
  loop.close();
  assertEquals("bed_occupied",assertThrows(BedOccupancyJdbc.Refused.class,()->s.assign(a,UUID.randomUUID(),b1,UUID.randomUUID(),rival,now)).code());
  s.transfer(a,UUID.randomUUID(),enc,b2,"TRANSFERRED",now);
  cleaned(a,b1);
  s.assign(a,UUID.randomUUID(),b1,UUID.randomUUID(),rival,now);
  clock.offset=Duration.ofSeconds(120);
  var paused=status.facility(a,s);
  assertEquals("NOT_RUNNING",paused.get("state"));assertEquals(3L,paused.get("pendingChanges"),"release, transfer and the second admission");
  assertTrue((Long)paused.get("lagSeconds")>=110,paused.toString());
  assertTrue(status.readinessJson().contains("\"pendingChanges\":null"),"the last round's figures are not current any more: "+status.readinessJson());
  assertEquals(0L,count("SELECT count(*) FROM bed_state_projection WHERE bed_id=?",b2),"the projection is really behind");
  assertEquals(2L,s.occupancy(a).get(0).get("occupied"),"the occupancy view itself reads the live ledger");

  // Resume: stale until the first round, then current and equal to the ledger.
  loop=worker.start(MANUAL,false);
  assertEquals("STALE",status.facility(a,s).get("state"));
  worker.runOnce();
  assertEquals("CURRENT",status.facility(a,s).get("state"));
  for(UUID bed:List.of(b1,b2)){
   assertEquals("bed.assigned",text("SELECT last_event_type FROM bed_state_projection WHERE bed_id=?",bed));
   assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE bed_id=? AND released_at IS NULL",bed),"one occupant per bed");
   assertEquals(count("SELECT revision FROM ward_beds WHERE bed_id=?",bed),count("SELECT last_revision FROM bed_state_projection WHERE bed_id=?",bed));
  }
  s.release(a,UUID.randomUUID(),UUID.fromString((String)s.placementOf(a,enc).get("assignmentId")),"DISCHARGED",now);worker.runOnce();
  assertEquals("bed.released",text("SELECT last_event_type FROM bed_state_projection WHERE bed_id=?",b2));
  assertEquals("CURRENT",status.facility(a,s).get("state"));
  loop.close();
 }

 @Test void aDispatcherThatCannotReachItsDatabaseBecomesStaleWhilePlacementContinues()throws Exception{
  ready();fixtures();var a=who(fac);var s=svc(a);var status=new BedProjectionStatus(clock);
  var down=new AtomicBoolean(true);
  var worker=runner(()->{if(down.get())throw new SQLException("dispatcher down");return dispatcher();});status.worker(worker);
  try(var loop=worker.start(MANUAL,false)){
   assertThrows(IllegalStateException.class,worker::runOnce);
   UUID ward=s.createWard(a,"BP2","Projection Ward",now),bed=s.addBed(a,ward,"B1",now);
   clock.offset=Duration.ofSeconds(61);
   var stalled=status.facility(a,s);
   assertEquals("STALE",stalled.get("state"),"an idle ward is not called current either");assertEquals("STALLED",stalled.get("worker"));
   assertTrue(status.readinessJson().contains("\"state\":\"STALE\",\"worker\":\"STALLED\",\"pendingChanges\":null"),status.readinessJson());
   s.assign(a,UUID.randomUUID(),bed,UUID.randomUUID(),patient(),now);
   down.set(false);worker.runOnce();
   assertEquals("CURRENT",status.facility(a,s).get("state"));
  }
 }

 @Test void aDeadLetteredChangeStaysStaleUntilALaterChangeOfTheSameBedIsApplied()throws Exception{
  ready();fixtures();var a=who(fac);var s=svc(a);var status=new BedProjectionStatus(clock);
  var worker=runner(BedProjectionStatusPgIntegrationTest::dispatcher);status.worker(worker);
  try(var loop=worker.start(MANUAL,false)){
   UUID ward=s.createWard(a,"BP3","Projection Ward",now),bed=s.addBed(a,ward,"B1",now);
   long revision=s.setBedService(a,bed,1,false);
   try(Connection c=admin()){exec(c,"UPDATE clinical_outbox SET dead_lettered_at=clock_timestamp() WHERE aggregate_id=?",bed);}
   clock.offset=Duration.ofSeconds(61);worker.runOnce();
   assertEquals("STALE",status.facility(a,s).get("state"));assertTrue(status.readinessJson().contains("\"state\":\"STALE\""),status.readinessJson());
   s.setBedService(a,bed,revision,true);worker.runOnce();
   assertEquals("CURRENT",status.facility(a,s).get("state"));assertTrue(status.readinessJson().contains("\"state\":\"CURRENT\""),status.readinessJson());
  }
 }

 @Test void theLagReadIsLimitedToTheBoundFacilityAndCarriesNoPayload()throws Exception{
  ready();fixtures();var a=who(fac);var other=who(fac2);var s=svc(a);
  UUID ward=s.createWard(a,"BP4","Projection Ward",now),bed=s.addBed(a,ward,"B1",now);s.assign(a,UUID.randomUUID(),bed,UUID.randomUUID(),patient(),now);
  try(Connection c=admin()){exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'patient',?,1,'patient.merged',1,?,'{}'::jsonb)",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());}
  assertEquals(1L,s.projectionBacklog(a).pending());assertEquals(0L,svc(other).projectionBacklog(other).pending(),"another facility's lag is not visible");
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
   try(Statement st=c.createStatement();ResultSet r=st.executeQuery("SELECT count(aggregate_id),count(aggregate_id) FILTER (WHERE aggregate_type<>'bed') FROM clinical_outbox")){r.next();assertEquals(2L,r.getLong(1),"the hand-offs list (V1244) sees every event of the facility");assertEquals(1L,r.getLong(2));}
   for(String column:List.of("payload","correlation_id","lease_owner")){
    var sp=c.setSavepoint();
    try(Statement st=c.createStatement()){assertEquals("42501",assertThrows(SQLException.class,()->st.executeQuery("SELECT "+column+" FROM clinical_outbox")).getSQLState(),column);}
    c.rollback(sp);
   }
  }
 }
}
