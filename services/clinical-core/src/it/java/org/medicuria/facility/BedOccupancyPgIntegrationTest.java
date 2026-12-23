package org.medicuria.facility;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M04 ward/bed/occupancy authority (V024 + R004) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class BedOccupancyPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> ALL=Set.of("patient:register","patient:identity-review","bed:manage","bed:assign","bed:read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now();

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"B1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"B2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"B3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private TrustedAccessContext who(){return who(tenant,fac,ALL);}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 // Billing answers "paid" here; the wait for the cashier has its own test (DischargePaymentPgIntegrationTest).
 private BedOccupancyJdbc svc(TrustedAccessContext a){return new BedOccupancyJdbc(scoped(a)).dischargePayment((x,p,e)->new DischargePaymentClearance.Answer("PAID",true,"account:synthetic"));}
 private UUID patient(TrustedAccessContext a)throws Exception{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",a.tenantId(),p,a.facilityId());}
  return p;
 }
 private static void refused(String code,Runnable r){var e=assertThrows(BedOccupancyJdbc.Refused.class,r::run);assertEquals(code,e.code());}
 /** A bed a patient has left is "To clean"; the ward marks it clean before the next patient (setting m04.wards.cleanBeforeReuse, on at installation). */
 private void cleaned(TrustedAccessContext a,UUID bed){new WardBoardJdbc(scoped(a)).setMarkers(a,bed,new WardBoardJdbc.Markers(1,"CLEAN","NONE","ANY","STANDARD",null),now);}
 private record Ward(UUID ward,UUID b1,UUID b2,UUID b3){}
 private Ward ward(TrustedAccessContext a){
  var s=svc(a);UUID w=s.createWard(a,"W"+Integer.toHexString(new Random().nextInt()&0xffffff).toUpperCase(),"General Medicine",now);
  return new Ward(w,s.addBed(a,w,"B1",now),s.addBed(a,w,"B2",now),s.addBed(a,w,"B3",now));
 }

 @Test void assignmentIsExclusiveIdempotentAndLedgered()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);var s=svc(a);UUID p1=patient(a),p2=patient(a);UUID e1=UUID.randomUUID(),e2=UUID.randomUUID(),cmd=UUID.randomUUID();
  var first=s.assign(a,cmd,w.b1(),e1,p1,now);assertFalse(first.replayed());
  var again=s.assign(a,cmd,w.b1(),e1,p1,now);assertTrue(again.replayed());assertEquals(first.assignmentId(),again.assignmentId());
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE bed_id=?",w.b1()),"replay wrote nothing");
  refused("command_id_reused",()->s.assign(a,cmd,w.b2(),e1,p1,now));
  refused("bed_occupied",()->s.assign(a,UUID.randomUUID(),w.b1(),e2,p2,now));
  refused("encounter_already_placed",()->s.assign(a,UUID.randomUUID(),w.b2(),e1,p1,now));
  assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=?",e2),"refusals left no rows");
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='bed.assigned'",w.b1()));
  assertEquals(p1.toString(),svc(a).placementOf(a,e1).get("patientId"));
 }

 @Test void twelveConcurrentAssignmentsToOneBedAdmitExactlyOne()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);List<UUID> ps=new ArrayList<>();for(int i=0;i<12;i++)ps.add(patient(a));
  var pool=Executors.newFixedThreadPool(12);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(UUID p:ps)fs.add(pool.submit(()->{go.await();try{svc(a).assign(a,UUID.randomUUID(),w.b1(),UUID.randomUUID(),p,now);return true;}catch(BedOccupancyJdbc.Refused e){assertTrue(Set.of("bed_occupied","conflict").contains(e.code()),e.code());return false;}}));
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE bed_id=? AND released_at IS NULL",w.b1()));
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE bed_id=?",w.b1()),"losers left no ledger rows");
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",w.b1()),"or outbox rows");
 }

 @Test void oneEncounterCannotHoldTwoBedsUnderConcurrency()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);UUID p=patient(a),enc=UUID.randomUUID();
  var pool=Executors.newFixedThreadPool(3);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(UUID bed:List.of(w.b1(),w.b2(),w.b3()))fs.add(pool.submit(()->{go.await();try{svc(a).assign(a,UUID.randomUUID(),bed,enc,p,now);return true;}catch(BedOccupancyJdbc.Refused e){return false;}}));
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",enc));
 }

 @Test void transferMovesTheStayAtomicallyAndReleaseFreesTheBed()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);var s=svc(a);UUID p=patient(a),enc=UUID.randomUUID(),q=patient(a);
  s.assign(a,UUID.randomUUID(),w.b1(),enc,p,now);s.assign(a,UUID.randomUUID(),w.b2(),UUID.randomUUID(),q,now);
  refused("bed_occupied",()->s.transfer(a,UUID.randomUUID(),enc,w.b2(),"TRANSFERRED",now));
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE bed_id=? AND released_at IS NULL",w.b1()),"a refused transfer rolled back the release");
  UUID cmd=UUID.randomUUID();var moved=s.transfer(a,cmd,enc,w.b3(),"BED_CHANGE",now);
  assertEquals(w.b3(),moved.bedId());assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE bed_id=? AND released_at IS NULL",w.b1()));
  assertEquals("BED_CHANGE",nstr("SELECT release_reason FROM bed_assignments WHERE bed_id=?",w.b1()));
  assertTrue(s.transfer(a,cmd,enc,w.b3(),"BED_CHANGE",now).replayed());
  refused("same_bed",()->s.transfer(a,UUID.randomUUID(),enc,w.b3(),"BED_CHANGE",now));
  refused("not_placed",()->s.transfer(a,UUID.randomUUID(),UUID.randomUUID(),w.b1(),"TRANSFERRED",now));
  UUID asg=UUID.fromString((String)s.placementOf(a,enc).get("assignmentId"));
  refused("invalid_reason",()->s.release(a,UUID.randomUUID(),asg,"BECAUSE",now));
  UUID rel=UUID.randomUUID();assertFalse(s.release(a,rel,asg,"DISCHARGED",now));assertTrue(s.release(a,rel,asg,"DISCHARGED",now),"replay");
  refused("already_released",()->s.release(a,UUID.randomUUID(),asg,"DISCHARGED",now));
  refused("not_found",()->s.placementOf(a,enc));
  UUID next=patient(a);refused("bed_not_clean",()->s.assign(a,UUID.randomUUID(),w.b3(),UUID.randomUUID(),next,now));cleaned(a,w.b3());
  var again=s.assign(a,UUID.randomUUID(),w.b3(),UUID.randomUUID(),next,now);assertFalse(again.replayed());
 }
 private String nstr(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}

 @Test void oppositeTransfersDoNotDeadlockAndKeepEveryPatientInExactlyOneBed()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);UUID p=patient(a),q=patient(a),e1=UUID.randomUUID(),e2=UUID.randomUUID();
  svc(a).assign(a,UUID.randomUUID(),w.b1(),e1,p,now);svc(a).assign(a,UUID.randomUUID(),w.b2(),e2,q,now);
  var pool=Executors.newFixedThreadPool(2);var go=new CountDownLatch(1);
  var f1=pool.submit(()->{go.await();try{svc(a).transfer(a,UUID.randomUUID(),e1,w.b2(),"BED_CHANGE",now);return "moved";}catch(BedOccupancyJdbc.Refused e){return e.code();}});
  var f2=pool.submit(()->{go.await();try{svc(a).transfer(a,UUID.randomUUID(),e2,w.b1(),"BED_CHANGE",now);return "moved";}catch(BedOccupancyJdbc.Refused e){return e.code();}});
  go.countDown();String r1=f1.get(60,TimeUnit.SECONDS),r2=f2.get(60,TimeUnit.SECONDS);pool.shutdown();
  assertFalse(r1.equals("moved")&&r2.equals("moved"),"a swap cannot succeed one-sided: both targets are occupied");
  assertEquals(2L,count("SELECT count(*) FROM bed_assignments WHERE released_at IS NULL AND encounter_id IN (?,?)",e1,e2),"nobody lost or duplicated a bed");
  assertEquals(1L,count("SELECT count(DISTINCT bed_id) FROM bed_assignments WHERE released_at IS NULL AND encounter_id=?",e1));
 }

 @Test void outOfServiceAndClosedStatesProtectPatients()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);var s=svc(a);UUID p=patient(a);
  s.assign(a,UUID.randomUUID(),w.b1(),UUID.randomUUID(),p,now);
  refused("bed_occupied",()->s.setBedService(a,w.b1(),revisionOf(w.b1()),false));
  refused("stale_revision",()->s.setBedService(a,w.b2(),99,false));
  long rev=s.setBedService(a,w.b2(),1,false);assertEquals(2L,rev);
  refused("bed_out_of_service",()->s.assign(a,UUID.randomUUID(),w.b2(),UUID.randomUUID(),p,now));
  refused("no_change",()->s.setBedService(a,w.b2(),2,false));
  assertEquals(3L,s.setBedService(a,w.b2(),2,true));
  var occ=s.occupancy(a).stream().filter(m->m.get("wardId").equals(w.ward().toString())).findFirst().orElseThrow();
  assertEquals(3L,occ.get("bedsInService"));assertEquals(1L,occ.get("occupied"));assertEquals(2L,occ.get("free"));
 }
 private long revisionOf(UUID bed){try{return count("SELECT revision FROM ward_beds WHERE bed_id=?",bed);}catch(SQLException e){throw new IllegalStateException(e);}}

 @Test void aMergedOrUnknownPatientCannotBePlaced()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);
  refused("not_found",()->svc(a).assign(a,UUID.randomUUID(),w.b1(),UUID.randomUUID(),UUID.randomUUID(),now));
  UUID p=patient(a),q=patient(a);
  try(Connection c=admin()){
   exec(c,"INSERT INTO patient_merge_requests(tenant_id,facility_id,request_id,source_patient_id,target_patient_id,source_revision,target_revision,evidence_ref,requested_by,requested_at,status) VALUES(?,?,?,?,?,1,1,'evidence-ref-0001',?,now(),'PENDING')",tenant,fac,UUID.randomUUID(),p,q,UUID.randomUUID());
   exec(c,"UPDATE patient_merge_requests SET status='APPROVED',decided_by=?,decided_at=now(),decision_reason='CONFIRMED_SAME' WHERE source_patient_id=?",UUID.randomUUID(),p);
   exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=2 WHERE patient_id=?",q,p);
  }
  refused("patient_merged",()->svc(a).assign(a,UUID.randomUUID(),w.b1(),UUID.randomUUID(),p,now));
  assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE patient_id=?",p));
 }

 @Test void authorityValidationAndScopeIsolation()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);UUID p=patient(a),enc=UUID.randomUUID();
  var readOnly=who(tenant,fac,Set.of("bed:read"));var noManage=who(tenant,fac,Set.of("bed:assign","bed:read"));
  refused("permission_denied",()->svc(readOnly).assign(readOnly,UUID.randomUUID(),w.b1(),enc,p,now));
  refused("permission_denied",()->svc(noManage).createWard(noManage,"NOPE","No Manage",now));
  refused("permission_denied",()->svc(noManage).setBedService(noManage,w.b1(),1,false));
  refused("invalid_input",()->svc(a).createWard(a,"lower case!","x",now));
  refused("invalid_input",()->svc(a).addBed(a,w.ward(),"bad code;",now));
  refused("conflict",()->svc(a).addBed(a,w.ward(),"B1",now));
  svc(a).assign(a,UUID.randomUUID(),w.b1(),enc,p,now);
  for(var other:List.of(who(tenant,fac2,ALL),who(tenant2,fac3,ALL))){
   refused("not_found",()->svc(other).assign(other,UUID.randomUUID(),w.b1(),UUID.randomUUID(),p,now));
   refused("not_found",()->svc(other).placementOf(other,enc));
   refused("not_found",()->svc(other).addBed(other,w.ward(),"X1",now));
   assertTrue(svc(other).occupancy(other).isEmpty());
  }
 }

 @Test void theDatabaseProtectsTheLedgerAndInvariantsWhateverTheApplicationDoes()throws Exception{
  ready();fixtures();var a=who();var w=ward(a);UUID p=patient(a),enc=UUID.randomUUID();
  var placed=svc(a).assign(a,UUID.randomUUID(),w.b1(),enc,p,now);
  for(String sql:List.of("DELETE FROM bed_assignments","UPDATE bed_assignments SET encounter_id=gen_random_uuid()","UPDATE bed_assignments SET bed_id=bed_id","DELETE FROM ward_beds","DELETE FROM ward_units",
    "INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) SELECT tenant_id,facility_id,gen_random_uuid(),gen_random_uuid(),bed_id,gen_random_uuid(),patient_id,now(),assigned_by FROM bed_assignments")){
   try(Connection c=runtime()){
    c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
    assertThrows(SQLException.class,()->{try(Statement st=c.createStatement()){st.execute(sql);}},sql);
   }
  }
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE assignment_id=? AND released_at IS NULL",placed.assignmentId()));
  svc(a).release(a,UUID.randomUUID(),placed.assignmentId(),"DISCHARGED",now);
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
   try(PreparedStatement st=c.prepareStatement("UPDATE bed_assignments SET release_reason='DECEASED' WHERE assignment_id=?")){st.setObject(1,placed.assignmentId());assertEquals(0,st.executeUpdate(),"a released stay is final: the policy exposes it to no update");}
  }
 }
}
