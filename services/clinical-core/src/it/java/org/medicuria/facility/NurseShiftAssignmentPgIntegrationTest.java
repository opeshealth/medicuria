package org.medicuria.facility;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** V494/R494 nurse shift assignments on a REAL PostgreSQL 18.6 as the restricted runtime role (FORCE RLS). Synthetic data only. */
final class NurseShiftAssignmentPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> MANAGER=Set.of("bed:read","bed:manage","bed:assign",NurseShiftAssignmentJdbc.MANAGE);
 private static final Set<String> NURSE=Set.of("bed:read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),nurse2=UUID.randomUUID();
 private final Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);

 /** A database migrated before the overlay was added gets R494 applied here once (as in M33RevocationClosesGrantsPgIntegrationTest). */
 private static synchronized void overlay()throws Exception{
  try(Connection c=admin();ResultSet r=c.createStatement().executeQuery("SELECT 1 FROM pg_policies WHERE policyname='m04_nurse_shift_assignments_select'")){
   if(!r.next())c.createStatement().execute(Files.readString(Path.of("db/runtime-authority/R494__m04_nurse_shift_assignments_runtime_scope.sql")));
  }
 }
 private void ready()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));overlay();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"N1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"N2-"+fac2);
  }
 }
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private TrustedAccessContext who(UUID actor,UUID f,Set<String> caps){return new TrustedAccessContext(tenant,f,actor,caps,Set.of());}
 private TrustedAccessContext manager(){return who(UUID.randomUUID(),fac,MANAGER);}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private NurseShiftAssignmentJdbc svc(TrustedAccessContext a){return new NurseShiftAssignmentJdbc(scoped(a));}
 private static void refused(String code,Runnable r){var e=assertThrows(BedOccupancyJdbc.Refused.class,r::run);assertEquals(code,e.code());}
 private record Ward(UUID ward,UUID b1,UUID b2){}
 private Ward ward(TrustedAccessContext a){
  var s=new BedOccupancyJdbc(scoped(a));UUID w=s.createWard(a,"N"+Integer.toHexString(new Random().nextInt()&0xffffff).toUpperCase(),"Surgical",now);
  return new Ward(w,s.addBed(a,w,"B1",now),s.addBed(a,w,"B2",now));
 }
 private UUID place(TrustedAccessContext a,UUID bed,UUID encounter)throws Exception{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,a.facilityId());}
  new BedOccupancyJdbc(scoped(a)).assign(a,UUID.randomUUID(),bed,encounter,p,now);
  return p;
 }
 private NurseShiftAssignmentJdbc.Assign shift(UUID n,UUID bed){return new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),n,bed,now.minus(Duration.ofHours(1)),now.plus(Duration.ofHours(7)));}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> patients(Map<String,Object> mine){return (List<Map<String,Object>>)mine.get("patients");}
 private static Set<Object> ids(List<Map<String,Object>> rows,String key){Set<Object> out=new HashSet<>();for(var r:rows)out.add(r.get(key));return out;}

 /** The doctor's stay page: who the nurse in charge is, by name, for the bed or its whole ward; nobody planned is an empty list. */
 @Test void theBedOfAVisitNamesTheNursesInCharge()throws Exception{
  ready();var m=manager();var w=ward(m);UUID e1=UUID.randomUUID(),e2=UUID.randomUUID();place(m,w.b1(),e1);place(m,w.b2(),e2);
  var beds=new BedOccupancyJdbc(scoped(m));
  assertEquals(List.of(),beds.placementWithNurses(m,e1,now).get("nursesInCharge"));
  try(Connection c=admin()){exec(c,"INSERT INTO practitioner_registry(tenant_id,facility_id,practitioner_id,command_id,display_name,profession_code,recorded_by) VALUES(?,?,?,?,'Test Nurse','SYNTHETIC_PROFESSION',?)",tenant,fac,nurse,UUID.randomUUID(),UUID.randomUUID());}
  svc(m).assign(m,w.ward(),shift(nurse,w.b1()),now);
  var there=beds.placementWithNurses(m,e1,now);
  assertNotNull(UUID.fromString((String)there.get("wardId")),"the ward, so that a round can be recorded from the stay");assertEquals("B1",there.get("bed"));assertEquals(List.of(Map.of("staffId",nurse.toString(),"name","Test Nurse")),there.get("nursesInCharge"));
  assertEquals(List.of(),beds.placementWithNurses(m,e2,now).get("nursesInCharge"),"the shift is for the other bed");
  assertEquals(List.of(),beds.placementWithNurses(m,e1,now.plus(Duration.ofHours(8))).get("nursesInCharge"),"the shift is over");
  // a nurse the register does not name is still counted, without a name
  svc(m).assign(m,w.ward(),shift(nurse2,null),now);
  assertEquals(Set.of(nurse.toString(),nurse2.toString()),ids(rows(beds.placementWithNurses(m,e1,now)),"staffId"));
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Map<String,Object> placement){return (List<Map<String,Object>>)placement.get("nursesInCharge");}

 @Test void aNurseSeesThePatientsInTheBedsAssignedToThemNow()throws Exception{
  ready();var m=manager();var w=ward(m);UUID e1=UUID.randomUUID(),e2=UUID.randomUUID();
  UUID p1=place(m,w.b1(),e1),p2=place(m,w.b2(),e2);
  var bedShift=shift(nurse,w.b1());
  var first=svc(m).assign(m,w.ward(),bedShift,now);assertFalse(first.replayed());
  svc(m).assign(m,w.ward(),shift(nurse2,null),now);
  var mine=svc(who(nurse,fac,NURSE)).mine(who(nurse,fac,NURSE),now);
  assertEquals(Set.of(p1.toString()),ids(patients(mine),"patientId"),"a bed assignment gives that bed's patient only");
  assertEquals(e1.toString(),patients(mine).get(0).get("encounterId"));
  var whole=svc(who(nurse2,fac,NURSE)).mine(who(nurse2,fac,NURSE),now);
  assertEquals(Set.of(p1.toString(),p2.toString()),ids(patients(whole),"patientId"),"a whole-ward assignment gives every occupied bed");
  assertTrue(patients(svc(who(UUID.randomUUID(),fac,NURSE)).mine(who(UUID.randomUUID(),fac,NURSE),now)).isEmpty(),"another nurse sees none of them");
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND aggregate_type='nurse_shift_assignment' AND event_type='nurse.shift_assigned'",first.assignmentId()));
  assertEquals(m.actorId().toString(),str("SELECT assigned_by::text FROM nurse_shift_assignments WHERE assignment_id=?",first.assignmentId()));
  // idempotent by command id; a reused id with other content is refused; an overlapping duplicate is refused
  var again=svc(m).assign(m,w.ward(),bedShift,now);assertTrue(again.replayed());assertEquals(first.assignmentId(),again.assignmentId());
  refused("command_id_reused",()->svc(m).assign(m,w.ward(),new NurseShiftAssignmentJdbc.Assign(bedShift.command(),nurse,w.b2(),bedShift.shiftStart(),bedShift.shiftEnd()),now));
  refused("already_assigned",()->svc(m).assign(m,w.ward(),shift(nurse,w.b1()),now));
  assertEquals(2L,count("SELECT count(*) FROM nurse_shift_assignments WHERE ward_id=?",w.ward()),"replays and refusals wrote nothing");
  assertEquals(2,svc(m).forWard(m,w.ward(),now).size());
 }

 /** Setting m04.wards.shiftPlanDays (V1544): 14 days ahead until the hospital chooses its own; another facility keeps its own. */
 @Test void aShiftIsPlannedAsFarAheadAsTheHospitalAllows()throws Exception{
  ready();var m=manager();var w=ward(m);var other=who(UUID.randomUUID(),fac2,MANAGER);var w2=ward(other);
  java.util.function.IntFunction<NurseShiftAssignmentJdbc.Assign> ahead=days->new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse,null,now.plus(Duration.ofDays(days)),now.plus(Duration.ofDays(days)).plus(Duration.ofHours(8)));
  svc(m).assign(m,w.ward(),ahead.apply(13),now);
  refused("invalid_input",()->svc(m).assign(m,w.ward(),ahead.apply(20),now));
  try(Connection c=admin()){exec(c,"INSERT INTO adt_ward_list_settings(tenant_id,facility_id,version,command_id,left_list_days,reason_code,changed_by,changed_at,shift_plan_days) VALUES(?,?,1,?,30,'STAFFING',?,now(),31)",tenant,fac,UUID.randomUUID(),m.actorId());}
  assertFalse(svc(m).assign(m,w.ward(),ahead.apply(30),now).replayed());
  refused("invalid_input",()->svc(m).assign(m,w.ward(),ahead.apply(32),now));
  refused("invalid_input",()->svc(other).assign(other,w2.ward(),ahead.apply(20),now));
 }

 @Test void thePatientListFollowsTheBedNotACopy()throws Exception{
  ready();var m=manager();var w=ward(m);UUID enc=UUID.randomUUID();place(m,w.b1(),enc);
  svc(m).assign(m,w.ward(),shift(nurse,w.b1()),now);
  var n=who(nurse,fac,NURSE);
  assertEquals(1,patients(svc(n).mine(n,now)).size());
  new BedOccupancyJdbc(scoped(m)).transfer(m,UUID.randomUUID(),enc,w.b2(),"BED_CHANGE",now);
  assertTrue(patients(svc(n).mine(n,now)).isEmpty(),"after a transfer out of the assigned bed the patient is no longer listed");
  assertEquals(1,((List<?>)svc(n).mine(n,now).get("assignments")).size(),"the assignment itself still runs");
 }

 @Test void onlyAHolderOfTheAssignmentPermissionAssignsOrEnds()throws Exception{
  ready();var m=manager();var w=ward(m);var plain=who(UUID.randomUUID(),fac,Set.of("bed:read","bed:manage"));
  refused("permission_denied",()->svc(plain).assign(plain,w.ward(),shift(nurse,null),now));
  refused("permission_denied",()->svc(plain).forWard(plain,w.ward(),now));
  var id=svc(m).assign(m,w.ward(),shift(nurse,null),now).assignmentId();
  refused("permission_denied",()->svc(plain).end(plain,UUID.randomUUID(),id,"Sent home sick",now));
  refused("permission_denied",()->svc(who(nurse,fac,Set.of())).mine(who(nurse,fac,Set.of()),now));
  assertEquals(0L,count("SELECT count(*) FROM nurse_shift_assignment_ends WHERE assignment_id=?",id));
 }

 @Test void endingIsAppendOnlyIdempotentAndFinal()throws Exception{
  ready();var m=manager();var w=ward(m);place(m,w.b1(),UUID.randomUUID());
  var id=svc(m).assign(m,w.ward(),shift(nurse,w.b1()),now).assignmentId();
  refused("invalid_reason",()->svc(m).end(m,UUID.randomUUID(),id,"  ",now));
  UUID cmd=UUID.randomUUID();
  assertFalse(svc(m).end(m,cmd,id,"Reallocated to theatre recovery",now));
  assertTrue(svc(m).end(m,cmd,id,"Reallocated to theatre recovery",now),"replay");
  refused("already_ended",()->svc(m).end(m,UUID.randomUUID(),id,"Twice",now));
  refused("not_found",()->svc(m).end(m,UUID.randomUUID(),UUID.randomUUID(),"Nothing here",now));
  var n=who(nurse,fac,NURSE);
  assertTrue(patients(svc(n).mine(n,now)).isEmpty(),"an ended assignment gives no patients");
  assertTrue(svc(m).forWard(m,w.ward(),now).isEmpty());
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nurse.shift_assignment_ended'",id));
  // the history is kept: a free assignment for the same bed is allowed again, and nothing can be rewritten
  assertFalse(svc(m).assign(m,w.ward(),shift(nurse,w.b1()),now).replayed());
  try(Connection c=admin()){
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE nurse_shift_assignments SET nurse_id=? WHERE assignment_id=?",UUID.randomUUID(),id));
   assertEquals("55000",e.getSQLState());
   e=assertThrows(SQLException.class,()->exec(c,"DELETE FROM nurse_shift_assignment_ends WHERE assignment_id=?",id));
   assertEquals("55000",e.getSQLState());
  }
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,m);
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE nurse_shift_assignments SET shift_end=shift_end WHERE assignment_id=?",id));
   assertEquals("42501",e.getSQLState(),"the runtime has no UPDATE");c.rollback();
  }
 }

 @Test void theRuntimeIsBoundToItsFacilityAndItsOwnName()throws Exception{
  ready();var m=manager();var w=ward(m);var id=svc(m).assign(m,w.ward(),shift(nurse,null),now).assignmentId();
  var elsewhere=who(UUID.randomUUID(),fac2,MANAGER);
  refused("not_found",()->svc(elsewhere).forWard(elsewhere,w.ward(),now));
  refused("not_found",()->svc(elsewhere).end(elsewhere,UUID.randomUUID(),id,"Not my facility",now));
  var n2=who(nurse,fac2,NURSE);
  assertTrue(((List<?>)svc(n2).mine(n2,now).get("assignments")).isEmpty(),"the same nurse signed in at another facility sees none of it");
  // a direct insert naming somebody else as the assigner is refused by the policy
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,m);
   var e=assertThrows(SQLException.class,()->exec(c,"INSERT INTO nurse_shift_assignments(tenant_id,facility_id,assignment_id,command_id,ward_id,nurse_id,shift_start,shift_end,assigned_by,assigned_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    tenant,fac,UUID.randomUUID(),UUID.randomUUID(),w.ward(),nurse,Timestamp.from(now),Timestamp.from(now.plusSeconds(3600)),UUID.randomUUID(),Timestamp.from(now)));
   assertEquals("42501",e.getSQLState());c.rollback();
  }
 }

 @Test void theShiftWindowAndTheBedAreChecked()throws Exception{
  ready();var m=manager();var w=ward(m);var other=ward(m);
  refused("invalid_input",()->svc(m).assign(m,w.ward(),new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse,null,now,now.plus(Duration.ofHours(25))),now));
  refused("invalid_input",()->svc(m).assign(m,w.ward(),new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse,null,now.minus(Duration.ofHours(9)),now.minus(Duration.ofHours(1))),now));
  refused("invalid_input",()->svc(m).assign(m,w.ward(),new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse,null,now.plus(Duration.ofHours(2)),now.plus(Duration.ofHours(1))),now));
  refused("invalid_input",()->svc(m).assign(m,w.ward(),new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse,null,now.plus(Duration.ofDays(15)),now.plus(Duration.ofDays(15)).plus(Duration.ofHours(8))),now));
  refused("not_found",()->svc(m).assign(m,w.ward(),shift(nurse,other.b1()),now));
  refused("not_found",()->svc(m).assign(m,UUID.randomUUID(),shift(nurse,null),now));
  // a planned shift is listed for the manager but gives the nurse nothing until it starts
  svc(m).assign(m,w.ward(),new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse,null,now.plus(Duration.ofHours(10)),now.plus(Duration.ofHours(18))),now);
  var rows=svc(m).forWard(m,w.ward(),now);assertEquals(1,rows.size());assertEquals(false,rows.get(0).get("running"));
  var n=who(nurse,fac,NURSE);assertTrue(((List<?>)svc(n).mine(n,now).get("assignments")).isEmpty());
  assertEquals(0L,count("SELECT count(*) FROM nurse_shift_assignments WHERE ward_id=? AND shift_start<?",w.ward(),Timestamp.from(now.plus(Duration.ofHours(9)))),"refusals wrote nothing");
 }

 @Test void twoManagersCannotBothAssignTheSameNurseToTheSameBed()throws Exception{
  ready();var m=manager();var w=ward(m);
  var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<8;i++){var a=manager();fs.add(pool.submit(()->{go.await();try{svc(a).assign(a,w.ward(),shift(nurse,w.b1()),now);return true;}catch(BedOccupancyJdbc.Refused e){assertEquals("already_assigned",e.code());return false;}}));}
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);
  assertEquals(1L,count("SELECT count(*) FROM nurse_shift_assignments WHERE ward_id=? AND nurse_id=?",w.ward(),nurse));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox o JOIN nurse_shift_assignments n ON n.assignment_id=o.aggregate_id WHERE n.ward_id=?",w.ward()));
 }

 @Test void theTablesForceRowLevelSecurity()throws Exception{
  ready();
  for(String t:List.of("nurse_shift_assignments","nurse_shift_assignment_ends"))
   assertEquals(1L,count("SELECT count(*) FROM pg_class WHERE relname=? AND relrowsecurity AND relforcerowsecurity",t),t);
 }
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
}
