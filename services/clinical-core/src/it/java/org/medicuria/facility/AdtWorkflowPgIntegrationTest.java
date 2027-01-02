package org.medicuria.facility;

import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Function;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalInboxConsumer;
import org.medicuria.longitudinal.ClinicalCaseCore;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.longitudinal.EncounterActions;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M04 ADT workflow (V040-V042 + R040-R042) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class AdtWorkflowPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 static final Set<String> MANAGER=Set.of("bed:manage","bed:assign","bed:read");
 static final Set<String> NURSE=Set.of("bed:assign","bed:read","adt:consent:record","adt:outcome:propose");
 static final Set<String> CHARGE=Set.of("bed:read","adt:outcome:confirm");
 static final Set<String> CHARGE_DEATH=Set.of("bed:read","adt:outcome:confirm","adt:outcome:confirm-death");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now().truncatedTo(ChronoUnit.SECONDS);

 static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 static String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"A1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"A2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"A3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private TrustedAccessContext who(Set<String> caps){return who(tenant,fac,caps);}
 static BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private UUID patient(TrustedAccessContext a)throws Exception{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",a.tenantId(),p,a.facilityId());}
  return p;
 }
 private static void refused(String code,Runnable r){var e=assertThrows(BedOccupancyJdbc.Refused.class,r::run);assertEquals(code,e.code());}
 private record Ward(UUID ward,UUID b1,UUID b2,UUID b3){}
 private Ward ward(TrustedAccessContext mgr){
  var s=new BedOccupancyJdbc(scoped(mgr));UUID w=s.createWard(mgr,"W"+Integer.toHexString(new Random().nextInt()&0xffffff).toUpperCase(),"General Medicine",now);
  return new Ward(w,s.addBed(mgr,w,"B1",now),s.addBed(mgr,w,"B2",now),s.addBed(mgr,w,"B3",now));
 }
 /** Mutable fake of the encounter aggregate seam. */
 static final class FakeGateway implements EncounterAdmissionGateway {
  final Map<UUID,AdmissionFacts> facts=new ConcurrentHashMap<>();volatile boolean broken=false;
  @Override public Optional<AdmissionFacts> admissionOf(TrustedAccessContext a,UUID e,UUID p){if(broken)throw new IllegalStateException("down");var f=facts.get(e);return f==null||!f.patientId().equals(p)?Optional.empty():Optional.of(f);}
  void set(UUID e,UUID p,Stage stage,boolean approved,UUID bed,boolean leave,boolean dischargeAuthorized){facts.put(e,new AdmissionFacts(e,p,stage,approved,bed,leave,dischargeAuthorized));}
 }
 private BedOccupancyJdbc guarded(TrustedAccessContext a,EncounterAdmissionGateway g,Instant clockAt){
  return new BedOccupancyJdbc(scoped(a),new GatedPlacementGuard(g,Clock.fixed(clockAt,ZoneOffset.UTC)));
 }
 private AdtWorkflowJdbc adt(TrustedAccessContext a,EncounterAdmissionGateway g){return new AdtWorkflowJdbc(scoped(a),g,GatedPlacementGuard.PatientGate.NONE).dischargePayment(PAID);}
 // Billing answers "paid" here; the wait for the cashier has its own test (DischargePaymentPgIntegrationTest).
 private static final DischargePaymentClearance PAID=(a,p,e)->new DischargePaymentClearance.Answer("PAID",true,"account:synthetic");

 /** The hospital that wants a person named for each ward switches admission.ward_grant_required on (V1222). */
 private void namedPerWard()throws SQLException{
  try(Connection c=admin()){exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'admission.ward_grant_required',1,?,true,'HOSPITAL_POLICY',?,?)",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),Timestamp.from(now));}
 }
 @Test void aNewWardIsUsableAtOnceByTheHoldersOfBedAssignAndARevokedGrantStillRefuses()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);UUID p=patient(nurse),enc=UUID.randomUUID();
  var g=new FakeGateway();var admin=adt(mgr,g);
  g.set(enc,p,Stage.ACTIVE,true,w.b1(),false,false);
  var reader=who(Set.of("bed:read"));
  refused("permission_denied",()->guarded(reader,g,now).assign(reader,UUID.randomUUID(),w.b1(),enc,p,now));
  assertFalse(guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now).replayed(),"nobody was named for the new ward");
  assertEquals(w.b2(),guarded(nurse,g,now).transfer(nurse,UUID.randomUUID(),enc,w.b2(),"BED_CHANGE",now).bedId());
  assertEquals(2L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND ward_grant_required IS FALSE AND assigned_by=?",enc,nurse.actorId()),"each placement names who made it and carries the rule");
  // access to this ward taken away from one person: refused by the service, and by the database without the service
  var other=who(NURSE);UUID enc2=UUID.randomUUID(),p2=patient(other);g.set(enc2,p2,Stage.ACTIVE,true,w.b3(),false,false);
  for(String privilege:List.of("ADMIT","TRANSFER"))admin.revokeWardPrivilege(mgr,admin.grantWardPrivilege(mgr,w.ward(),other.actorId(),privilege,null,now),now);
  refused("ward_privilege_required",()->guarded(other,g,now).assign(other,UUID.randomUUID(),w.b3(),enc2,p2,now));
  refused("constraint_violation",()->new BedOccupancyJdbc(scoped(other)).assign(other,UUID.randomUUID(),w.b3(),enc2,p2,now));
  admin.grantWardPrivilege(mgr,w.ward(),other.actorId(),"ADMIT",null,now);
  assertFalse(guarded(other,g,now).assign(other,UUID.randomUUID(),w.b3(),enc2,p2,now).replayed(),"named again");
 }
 @Test void aHospitalThatWantsNamedStaffPerWardIsObeyedByTheServiceAndTheDatabase()throws Exception{
  ready();fixtures();namedPerWard();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);UUID p=patient(nurse),enc=UUID.randomUUID();
  var g=new FakeGateway();g.set(enc,p,Stage.ACTIVE,true,w.b1(),false,false);
  refused("ward_privilege_required",()->guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  refused("constraint_violation",()->new BedOccupancyJdbc(scoped(nurse)).assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  adt(mgr,g).grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",null,now);
  guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now);
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND ward_grant_required",enc));
 }

 /** A visit in progress that has this bed proposed, as its index row says it. */
 private void holds(UUID enc,UUID p,UUID bed,int daysAgo)throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO medicuria_longitudinal_cases_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,key_id,encrypted_snapshot,audit_head) VALUES(?,?,?,?,1,'test',decode(repeat('00',29),'hex'),repeat('0',64))",tenant,fac,p,enc);
   exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at,proposed_bed_id) VALUES(?,?,?,?,'ACTIVE',1,now()-make_interval(days=>?),?)",tenant,fac,p,enc,daysAgo,bed);
  }
 }
 /** Both ward counts agree: a bed held for a visit is reserved, not free. The wards of these tests have three beds. */
 private void counts(TrustedAccessContext a,FakeGateway g,UUID ward,long occupied,long reserved,long free)throws Exception{
  var here=new BedOccupancyJdbc(scoped(a)).occupancy(a).stream().filter(m->m.get("wardId").equals(ward.toString())).findFirst().orElseThrow();
  @SuppressWarnings("unchecked") var wards=(List<Map<String,Object>>)adt(a,g).census(a,now).get("wards");
  var census=wards.stream().filter(m->m.get("wardId").equals(ward.toString())).findFirst().orElseThrow();
  for(var row:List.of(here,census)){assertEquals(occupied,row.get("occupied"));assertEquals(reserved,row.get("reserved"));assertEquals(free,row.get("free"));}
 }
 private void index(String change,UUID enc)throws SQLException{try(Connection c=admin()){exec(c,"UPDATE encounter_worklist_index SET "+change+" WHERE encounter_id=?",enc);}}
 @Test void aBedHeldForAnotherVisitIsRefusedUntilTheReservationIsReleased()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);var g=new FakeGateway();
  UUID first=patient(nurse),urgent=patient(nurse),e1=UUID.randomUUID(),e2=UUID.randomUUID();
  g.set(e1,first,Stage.ACTIVE,true,w.b1(),false,false);g.set(e2,urgent,Stage.ACTIVE,true,w.b1(),false,false);
  holds(e1,first,w.b1(),9);
  var board=new WardBoardJdbc(scoped(nurse));
  assertEquals(Map.of("encounterId",e1.toString(),"patientId",first.toString()),board.boardExtras(nurse,w.ward()).get(w.b1().toString()).get("reservation"));
  counts(nurse,g,w.ward(),0,1,2);
  refused("bed_reserved",()->guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b1(),e2,urgent,now));
  assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=?",e2));
  // a patient already in a bed is not moved onto it either
  g.set(e2,urgent,Stage.ACTIVE,true,w.b2(),false,false);guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b2(),e2,urgent,now);
  refused("bed_reserved",()->guarded(nurse,g,now).transfer(nurse,UUID.randomUUID(),e2,w.b1(),"BED_CHANGE",now));
  // the way out: released (encounter.release_bed_proposal), the bed goes to the urgent patient at once
  counts(nurse,g,w.ward(),1,1,1);
  index("proposed_bed_id=NULL",e1);
  counts(nurse,g,w.ward(),1,0,2);
  assertEquals(w.b1(),guarded(nurse,g,now).transfer(nurse,UUID.randomUUID(),e2,w.b1(),"BED_CHANGE",now).bedId());
 }
 @Test void theVisitTheBedIsHeldForIsPlacedAndAVisitThatEndedHoldsNoBed()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);var g=new FakeGateway();
  UUID own=patient(nurse),e1=UUID.randomUUID();g.set(e1,own,Stage.ACTIVE,true,w.b1(),false,false);holds(e1,own,w.b1(),0);
  assertFalse(guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b1(),e1,own,now).replayed());
  UUID left=patient(nurse),e2=UUID.randomUUID();holds(e2,left,w.b2(),3);
  UUID next=patient(nurse),e3=UUID.randomUUID();g.set(e3,next,Stage.ACTIVE,true,w.b2(),false,false);
  refused("bed_reserved",()->guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b2(),e3,next,now));
  index("stage='DISCHARGED'",e2);
  assertNull(new WardBoardJdbc(scoped(nurse)).boardExtras(nurse,w.ward()).get(w.b2().toString()).get("reservation"));
  assertFalse(guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b2(),e3,next,now).replayed());
  // merged into another record: nobody can place that visit any more, so it holds nothing
  UUID twin=patient(nurse),e4=UUID.randomUUID();holds(e4,twin,w.b3(),1);
  try(Connection c=admin()){c.setAutoCommit(false);exec(c,"SET LOCAL session_replication_role = replica");/* the reviewed merge itself is not under test here */exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=2 WHERE patient_id=?",next,twin);c.commit();}
  UUID last=patient(nurse),e5=UUID.randomUUID();g.set(e5,last,Stage.ACTIVE,true,w.b3(),false,false);
  assertFalse(guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b3(),e5,last,now).replayed());
 }
 @Test void guardedPlacementNeedsPrivilegeConsentAndTheApprovedAdmissionWithTheProposedBed()throws Exception{
  ready();fixtures();namedPerWard();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);UUID p=patient(nurse),enc=UUID.randomUUID();
  var g=new FakeGateway();var gated=guarded(nurse,g,now);var admin=adt(mgr,g);var nurseAdt=adt(nurse,g);
  g.set(enc,p,Stage.ACTIVE,false,null,false,false);
  refused("ward_privilege_required",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  UUID admit=admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",null,now);
  // Consent to admission is off by default (V1216): without it the next check speaks. A hospital that switches the rule on is refused first.
  refused("admission_not_approved",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  try(Connection c=admin();PreparedStatement on=c.prepareStatement("INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'admission.consent_required',1,?,true,'HOSPITAL_POLICY',?,?)")){
   on.setObject(1,nurse.tenantId());on.setObject(2,nurse.facilityId());on.setObject(3,UUID.randomUUID());on.setObject(4,UUID.randomUUID());on.setTimestamp(5,Timestamp.from(now));on.executeUpdate();
  }
  refused("consent_required",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  assertFalse(nurseAdt.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #A-100",now));
  refused("admission_not_approved",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  g.set(enc,p,Stage.ACTIVE,true,w.b2(),false,false);
  refused("bed_not_proposed",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  g.broken=true;refused("unavailable",()->gated.assign(nurse,UUID.randomUUID(),w.b2(),enc,p,now));g.broken=false;
  refused("unavailable",()->guarded(nurse,EncounterAdmissionGateway.FAIL_CLOSED,now).assign(nurse,UUID.randomUUID(),w.b2(),enc,p,now));
  g.set(enc,p,Stage.ACTIVE,true,w.b2(),true,false);
  refused("encounter_not_active",()->gated.assign(nurse,UUID.randomUUID(),w.b2(),enc,p,now));
  g.set(enc,p,Stage.ACTIVE,true,w.b2(),false,false);
  assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=?",enc),"every refusal left the ledger empty");
  UUID cmd=UUID.randomUUID();var placed=gated.assign(nurse,cmd,w.b2(),enc,p,now);assertFalse(placed.replayed());
  // wrong patient for the encounter: the seam reports "not found", never a hint
  UUID stranger=patient(nurse);
  refused("encounter_patient_mismatch",()->gated.assign(nurse,UUID.randomUUID(),w.b3(),enc,stranger,now));
  // transfer needs its own privilege and is atomic with the refusal: the old stay survives a vetoed transfer
  refused("ward_privilege_required",()->gated.transfer(nurse,UUID.randomUUID(),enc,w.b3(),"BED_CHANGE",now));
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL AND bed_id=?",enc,w.b2()));
  admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"TRANSFER",null,now);
  // consent withdrawn later blocks the transfer too (latest evidence decides)
  nurseAdt.recordConsent(nurse,UUID.randomUUID(),enc,p,"WITHDRAWN","PATIENT","WITHDRAWAL NOTE #A-101",now.plusSeconds(1));
  refused("consent_required",()->gated.transfer(nurse,UUID.randomUUID(),enc,w.b3(),"BED_CHANGE",now));
  nurseAdt.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","LEGAL_REPRESENTATIVE","RE-CONSENT #A-102",now.plusSeconds(2));
  assertEquals(w.b3(),gated.transfer(nurse,UUID.randomUUID(),enc,w.b3(),"BED_CHANGE",now).bedId());
  // revocation and expiry
  admin.revokeWardPrivilege(mgr,admit,now);
  UUID enc2=UUID.randomUUID(),p2=patient(nurse);g.set(enc2,p2,Stage.ACTIVE,true,w.b1(),false,false);
  nurseAdt.recordConsent(nurse,UUID.randomUUID(),enc2,p2,"GRANTED","PATIENT","CONSENT-FORM #B-200",now);
  refused("ward_privilege_required",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc2,p2,now));
  var nurse2=who(NURSE);UUID until=UUID.randomUUID();
  admin.grantWardPrivilege(mgr,w.ward(),nurse2.actorId(),"ADMIT",now.plusSeconds(60),now);
  refused("ward_privilege_required",()->guarded(nurse2,g,now.plusSeconds(3600)).assign(nurse2,UUID.randomUUID(),w.b1(),enc2,p2,now),"expired");
 }
 private static void refused(String code,Runnable r,String why){var e=assertThrows(BedOccupancyJdbc.Refused.class,r::run,why);assertEquals(code,e.code(),why);}

 @Test void theHistoricalUnguardedConstructorKeepsWorking()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var w=ward(mgr);UUID p=patient(mgr);
  assertFalse(new BedOccupancyJdbc(scoped(mgr)).assign(mgr,UUID.randomUUID(),w.b1(),UUID.randomUUID(),p,now).replayed());
 }

 /** Minimal atomic store for the REAL ClinicalCaseCore, so the seam is exercised against a real aggregate (not a hand-built fact). */
 private static final class MemStore implements ClinicalCaseCore.Persistence {
  private ClinicalCaseCore.State current;MemStore(ClinicalCaseCore.Scope s){current=new ClinicalCaseCore.State(s);}
  @Override public synchronized <T> T transaction(ClinicalCaseCore.Scope scope,Function<Tx,T> action){
   if(!current.scope.equals(scope))throw new SecurityException("clinical resource unavailable");
   final ClinicalCaseCore.State original=new ClinicalCaseCore.State(current);final ClinicalCaseCore.State[] written={null};
   Tx tx=new Tx(){
    @Override public ClinicalCaseCore.State loadLocked(){return new ClinicalCaseCore.State(original);}
    @Override public void saveAtomically(ClinicalCaseCore.State next,ClinicalCaseCore.Event e,ClinicalCaseCore.Receipt r){written[0]=new ClinicalCaseCore.State(next);}
   };
   T out=action.apply(tx);if(written[0]!=null)current=written[0];return out;
  }
  synchronized ClinicalCaseCore.State snapshot(){return new ClinicalCaseCore.State(current);}
 }

 @Test void theSeamBindsPlacementToTheRealEncounterAggregateAdmissionAndProposedBed()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);UUID p=patient(nurse),enc=UUID.randomUUID();
  var scope=new ClinicalCaseCore.Scope(tenant,fac,p,enc);var store=new MemStore(scope);var engine=new ClinicalCaseCore(store);
  var requester=new ClinicalCaseCore.Actor(UUID.randomUUID(),Set.of("encounter.write","encounter.assign"));
  var approver=new ClinicalCaseCore.Actor(UUID.randomUUID(),Set.of("encounter.write","encounter.admission.approve"));
  long[] rev={0};
  java.util.function.BiConsumer<ClinicalCaseCore.Actor,Object[]> step=(who,spec)->{
   var r=EncounterActions.run(engine,scope,who,new ClinicalCaseCore.Command(UUID.randomUUID(),rev[0],now),(String)spec[0],spec.length>1?(Map<String,String>)spec[1]:Map.of());rev[0]=r.revision();};
  step.accept(requester,new Object[]{"encounter.checkin"});step.accept(requester,new Object[]{"encounter.activate"});
  step.accept(requester,new Object[]{"encounter.request_admission",Map.of("reason","observation admission (synthetic)")});
  var gateway=new EncounterAdmissionGateway.CaseStateGateway(sc->{try{return Optional.of(store.snapshot()).filter(s->s.scope.equals(sc));}catch(RuntimeException e){return Optional.empty();}});
  var gated=guarded(nurse,gateway,now);var admin=adt(mgr,gateway);var nurseAdt=adt(nurse,gateway);
  admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",null,now);
  nurseAdt.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #C-300",now);
  refused("admission_not_approved",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  step.accept(approver,new Object[]{"encounter.approve_admission"});
  refused("bed_not_proposed",()->gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now));
  step.accept(requester,new Object[]{"encounter.propose_bed",Map.of("bedId",w.b1().toString())});
  refused("bed_not_proposed",()->gated.assign(nurse,UUID.randomUUID(),w.b2(),enc,p,now));
  assertEquals(w.b1(),gated.assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now).bedId());
  // another patient id against the same encounter id builds a different scope: the aggregate is not found
  UUID other=patient(nurse);
  nurseAdt.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #C-301",now.plusSeconds(1));
  refused("encounter_unverified",()->nurseAdt.proposeOutcome(nurse,UUID.randomUUID(),enc,other,"LEFT_AGAINST_ADVICE","left the ward",now));
 }

 @Test void wardGrantsAreManagedByAnotherActorRevocableOnceAndScoped()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var nurse=who(NURSE);var w=ward(mgr);var g=new FakeGateway();var admin=adt(mgr,g);
  refused("self_grant_refused",()->admin.grantWardPrivilege(mgr,w.ward(),mgr.actorId(),"ADMIT",null,now));
  refused("permission_denied",()->adt(nurse,g).grantWardPrivilege(nurse,w.ward(),UUID.randomUUID(),"ADMIT",null,now));
  refused("invalid_input",()->admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ROOT",null,now));
  refused("invalid_input",()->admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",now.minusSeconds(5),now));
  refused("not_found",()->admin.grantWardPrivilege(mgr,UUID.randomUUID(),nurse.actorId(),"ADMIT",null,now));
  UUID grant=admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",null,now);
  refused("grant_exists",()->admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",null,now));
  assertEquals(1,admin.wardGrants(mgr,w.ward()).size());
  var elsewhere=who(tenant,fac2,MANAGER);
  refused("not_found",()->adt(elsewhere,g).revokeWardPrivilege(elsewhere,grant,now));
  assertTrue(adt(elsewhere,g).wardGrants(elsewhere,w.ward()).isEmpty(),"another facility sees nothing");
  admin.revokeWardPrivilege(mgr,grant,now);
  refused("already_revoked",()->admin.revokeWardPrivilege(mgr,grant,now));
  admin.grantWardPrivilege(mgr,w.ward(),nurse.actorId(),"ADMIT",null,now); // a revoked grant frees the slot
  // raw SQL as the restricted role: no delete, no tampering with a revoked grant, nothing unscoped
  try(Connection c=runtime();Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.executeUpdate("DELETE FROM ward_staff_grants"));
  }
  try(Connection c=runtime();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM ward_staff_grants")){r.next();assertEquals(0L,r.getLong(1),"an unscoped session sees no row");}
  assertThrows(SQLException.class,()->{try(Connection c=admin();Statement s=c.createStatement()){s.executeUpdate("UPDATE ward_staff_grants SET privilege='DISCHARGE' WHERE grant_id='"+grant+"'");}});
 }

 /** V1219: by default the doctor who recorded the outcome confirms it, and the row says that no second person was asked for. */
 @Test void theDoctorConfirmsTheirOwnOutcomeByDefault()throws Exception{
  ready();fixtures();var doctor=who(NURSE);UUID p=patient(doctor),enc=UUID.randomUUID();var g=new FakeGateway();g.set(enc,p,Stage.ACTIVE,false,null,false,false);
  var alone=new TrustedAccessContext(tenant,fac,doctor.actorId(),Set.of("bed:read","adt:outcome:propose","adt:outcome:confirm"),doctor.permittedPatientIds());
  var mine=adt(alone,g).proposeOutcome(alone,UUID.randomUUID(),enc,p,"LEFT_AGAINST_ADVICE","left against advice",now);
  assertEquals("CONFIRMED",adt(alone,g).confirmOutcome(alone,UUID.randomUUID(),mine.outcomeId(),now).status());
  assertEquals(1L,count("SELECT count(*) FROM encounter_outcomes WHERE encounter_id=? AND second_person_required IS FALSE AND confirmed_by=proposed_by",enc));
 }

 /** V1330: a signed death is declared at the civil registry and coded in revisions; the signed confirmation stays as it is, and a year holds only its own deaths. */
 @Test void aSignedDeathIsDeclaredAndCodedInRevisionsAndReadByYear()throws Exception{
  ready();fixtures();UUID p=patient(who(CHARGE_DEATH)),enc=UUID.randomUUID(),death=UUID.randomUUID(),cmd=UUID.randomUUID();
  var a=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),CHARGE_DEATH,Set.of(p));var s=adt(a,new FakeGateway());
  try(Connection c=admin()){exec(c,"INSERT INTO death_confirmations(tenant_id,facility_id,confirmation_id,encounter_id,patient_id,command_id,identity_confirmed,examined_by_confirmer,no_signs_of_life,cause_direct,manner_code,witness_name,content_digest,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,?,true,true,true,'Pneumonia','NATURAL','A. Witness','digest',?,?)",
   tenant,fac,death,enc,p,UUID.randomUUID(),a.actorId(),Timestamp.from(now));}
  LocalDate day=LocalDate.ofInstant(now,ZoneOffset.UTC);
  var first=new AdtWorkflowJdbc.CivilRegistration(0,day,"ACT 1","Douala",null,null,"j18.9");
  assertNull(s.deathRegister(a,now.minusSeconds(5),now.plusSeconds(5),10).getFirst().civil());
  refused("permission_denied",()->s.registerDeath(who(NURSE),UUID.randomUUID(),death,first,day,now));
  refused("not_found",()->s.registerDeath(who(CHARGE),UUID.randomUUID(),death,first,day,now));
  refused("invalid_civil_registration",()->s.registerDeath(a,UUID.randomUUID(),death,new AdtWorkflowJdbc.CivilRegistration(0,null,null,null,null,null,null),day,now));
  assertEquals(1,s.registerDeath(a,cmd,death,first,day,now).revision());
  assertEquals(1,s.registerDeath(a,cmd,death,first,day,now).revision(),"a repeated command writes nothing");
  refused("stale_revision",()->s.registerDeath(a,UUID.randomUUID(),death,first,day,now));
  assertEquals(2,s.registerDeath(a,UUID.randomUUID(),death,new AdtWorkflowJdbc.CivilRegistration(1,day,"ACT 1","Douala I",null,null,"J18.9"),day,now).revision());
  var row=s.deathRegister(a,now.minusSeconds(5),now.plusSeconds(5),10).getFirst();
  assertEquals("Douala I",row.civil().registryOffice());assertEquals("J18.9",row.civil().codeUnderlying());assertEquals("Pneumonia",row.causeDirect());
  assertTrue(s.deathRegister(a,now.plusSeconds(5),now.plusSeconds(9),10).isEmpty());
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE death_civil_registrations SET act_number='X' WHERE confirmation_id=?",death));}
 }

 @Test void consentEvidenceIsAppendOnlyReplaySafeAndNeedsARealEncounter()throws Exception{
  ready();fixtures();var nurse=who(NURSE);UUID p=patient(nurse),enc=UUID.randomUUID();var g=new FakeGateway();var s=adt(nurse,g);
  refused("encounter_unverified",()->s.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #D-1",now));
  g.set(enc,p,Stage.ACTIVE,false,null,false,false);
  refused("permission_denied",()->adt(who(Set.of("bed:read")),g).recordConsent(who(Set.of("bed:read")),UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #D-1",now));
  refused("invalid_input",()->s.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","EMERGENCY","CONSENT-FORM #D-1",now));
  refused("invalid_input",()->s.recordConsent(nurse,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","x",now));
  refused("not_found",()->s.recordConsent(nurse,UUID.randomUUID(),enc,UUID.randomUUID(),"GRANTED","PATIENT","CONSENT-FORM #D-1",now));
  UUID cmd=UUID.randomUUID();
  assertFalse(s.recordConsent(nurse,cmd,enc,p,"GRANTED","PATIENT","CONSENT-FORM #D-1",now));
  assertTrue(s.recordConsent(nurse,cmd,enc,p,"GRANTED","PATIENT","CONSENT-FORM #D-1",now),"replay");
  refused("command_id_reused",()->s.recordConsent(nurse,cmd,enc,p,"WITHDRAWN","PATIENT","CONSENT-FORM #D-1",now));
  assertEquals(1L,count("SELECT count(*) FROM admission_consents WHERE encounter_id=?",enc));
  s.recordConsent(nurse,UUID.randomUUID(),enc,p,"WITHDRAWN","PATIENT","WITHDRAWAL #D-2",now.plusSeconds(1));
  assertEquals("WITHDRAWN",s.consentStatus(nurse,enc).get("decision"));
  try(Connection c=runtime();Statement st=c.createStatement()){assertThrows(SQLException.class,()->st.executeUpdate("UPDATE admission_consents SET decision='GRANTED'"));}
  assertThrows(SQLException.class,()->{try(Connection c=admin();Statement st=c.createStatement()){st.executeUpdate("DELETE FROM admission_consents WHERE encounter_id='"+enc+"'");}},"even the owner cannot rewrite consent history");
  var elsewhere=who(tenant,fac2,NURSE);refused("not_found",()->adt(elsewhere,g).consentStatus(elsewhere,enc));
 }

 @Test void outcomesAreDistinctMakerCheckerStatesThatEndTheBedStay()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var nurse=who(NURSE);var charge=who(CHARGE);var chargeDeath=who(CHARGE_DEATH);var w=ward(mgr);
  var g=new FakeGateway();var beds=new BedOccupancyJdbc(scoped(mgr));var n=adt(nurse,g);
  UUID p=patient(nurse),enc=UUID.randomUUID();g.set(enc,p,Stage.ACTIVE,true,w.b1(),false,false);
  beds.assign(mgr,UUID.randomUUID(),w.b1(),enc,p,now);
  refused("permission_denied",()->adt(charge,g).proposeOutcome(charge,UUID.randomUUID(),enc,p,"DECEASED","pronounced",now));
  refused("invalid_input",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc,p,"ABSCONDED","left",now));
  refused("invalid_input",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc,p,"DECEASED","x",now));
  refused("discharge_not_authorized",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc,p,"DISCHARGED","routine discharge",now));
  refused("not_found",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc,UUID.randomUUID(),"DECEASED","pronounced",now),"unknown patient");
  UUID otherPatient=patient(nurse);
  refused("encounter_unverified",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc,otherPatient,"DECEASED","pronounced",now));
  UUID cmd=UUID.randomUUID();
  var proposed=n.proposeOutcome(nurse,cmd,enc,p,"DECEASED","pronounced by the responsible clinician (synthetic)",now);assertEquals("PROPOSED",proposed.status());
  assertTrue(n.proposeOutcome(nurse,cmd,enc,p,"DECEASED","pronounced by the responsible clinician (synthetic)",now).replayed());
  refused("command_id_reused",()->n.proposeOutcome(nurse,cmd,enc,p,"LEFT_AGAINST_ADVICE","other",now));
  refused("outcome_exists",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc,p,"LEFT_AGAINST_ADVICE","other",now));
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",enc),"proposing releases nothing");
  var selfConfirm=who(Set.of("bed:read","adt:outcome:propose","adt:outcome:confirm","adt:outcome:confirm-death"));
  // maker-checker: the proposer may not confirm (use a proposer that also holds confirm rights)
  UUID enc2=UUID.randomUUID();g.set(enc2,p,Stage.ACTIVE,true,null,false,false);
  var selfOutcome=adt(selfConfirm,g).proposeOutcome(selfConfirm,UUID.randomUUID(),enc2,p,"LEFT_AGAINST_ADVICE","left the ward against advice",now);
  // V1219: a second person is asked for only where the hospital switched the rule on.
  try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'encounter.outcome_second_person',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac);}
  refused("maker_checker_required",()->adt(selfConfirm,g).confirmOutcome(selfConfirm,UUID.randomUUID(),selfOutcome.outcomeId(),now));
  refused("permission_denied",()->adt(charge,g).confirmOutcome(charge,UUID.randomUUID(),proposed.outcomeId(),now),"death needs its own capability");
  assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",enc),"a refused confirmation changes nothing");
  UUID confirmCmd=UUID.randomUUID();var done=adt(chargeDeath,g).confirmOutcome(chargeDeath,confirmCmd,proposed.outcomeId(),now.plusSeconds(60));
  assertEquals("CONFIRMED",done.status());
  assertTrue(adt(chargeDeath,g).confirmOutcome(chargeDeath,confirmCmd,proposed.outcomeId(),now.plusSeconds(61)).replayed());
  assertEquals("DECEASED",str("SELECT release_reason FROM bed_assignments WHERE encounter_id=?",enc),"the stay ended with the matching reason in the same transaction");
  assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",enc));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='encounter_outcome' AND aggregate_id=? AND event_type='outcome.confirmed'",proposed.outcomeId()));
  refused("outcome_final",()->adt(chargeDeath,g).confirmOutcome(chargeDeath,UUID.randomUUID(),proposed.outcomeId(),now));
  refused("outcome_final",()->n.withdrawOutcome(nurse,proposed.outcomeId(),now));
  assertEquals("CONFIRMED",n.outcomeOf(nurse,enc).get("status"));
  assertEquals(p.toString(),n.outcomeOf(nurse,enc).get("patientId"),"the outcome names the patient it belongs to");
  // raw SQL: a confirmed outcome cannot be rewritten, not even by the owner
  assertThrows(SQLException.class,()->{try(Connection c=admin();Statement s=c.createStatement()){s.executeUpdate("UPDATE encounter_outcomes SET outcome='DISCHARGED' WHERE outcome_id='"+proposed.outcomeId()+"'");}});
  assertThrows(SQLException.class,()->{try(Connection c=runtime();Statement s=c.createStatement()){s.executeUpdate("DELETE FROM encounter_outcomes");}});
  // withdrawal frees the slot; discharge binds to the aggregate; cancellation of an unplaced admission needs no bed
  n.withdrawOutcome(nurse,selfOutcome.outcomeId(),now);
  var o3=n.proposeOutcome(nurse,UUID.randomUUID(),enc2,p,"ADMISSION_CANCELLED","admission no longer required",now);
  refused("outcome_exists",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc2,p,"LEFT_AGAINST_ADVICE","x1x",now));
  var cancelled=adt(charge,g).confirmOutcome(charge,UUID.randomUUID(),o3.outcomeId(),now);
  // a withdrawn proposal does not hold the slot, but a live (confirmed) one does
  assertEquals("CONFIRMED",cancelled.status());
  UUID enc3=UUID.randomUUID(),p3=patient(nurse);g.set(enc3,p3,Stage.DISCHARGED,true,null,false,true);
  refused("encounter_closed",()->n.proposeOutcome(nurse,UUID.randomUUID(),enc3,p3,"LEFT_AGAINST_ADVICE","too late",now));
  beds.assign(mgr,UUID.randomUUID(),w.b2(),enc3,p3,now);
  var disc=n.proposeOutcome(nurse,UUID.randomUUID(),enc3,p3,"DISCHARGED","discharge authorised on the aggregate",now);
  adt(charge,g).confirmOutcome(charge,UUID.randomUUID(),disc.outcomeId(),now.plusSeconds(5));
  assertEquals("DISCHARGED",str("SELECT release_reason FROM bed_assignments WHERE encounter_id=?",enc3));
  // against advice and cancellation of a placed admission map to distinct, honest release reasons
  UUID enc4=UUID.randomUUID(),p4=patient(nurse);g.set(enc4,p4,Stage.ACTIVE,true,null,false,false);beds.assign(mgr,UUID.randomUUID(),w.b3(),enc4,p4,now);
  var lama=n.proposeOutcome(nurse,UUID.randomUUID(),enc4,p4,"LEFT_AGAINST_ADVICE","patient left against medical advice",now);
  adt(charge,g).confirmOutcome(charge,UUID.randomUUID(),lama.outcomeId(),now.plusSeconds(5));
  assertEquals("DISCHARGED",str("SELECT release_reason FROM bed_assignments WHERE encounter_id=?",enc4));
  assertEquals("LEFT_AGAINST_ADVICE",str("SELECT outcome FROM encounter_outcomes WHERE encounter_id=? AND status='CONFIRMED'",enc4),"the distinction lives in the outcome record");
  // another facility cannot see or settle it
  var elsewhere=who(tenant,fac2,Set.of("bed:read","adt:outcome:confirm","adt:outcome:propose"));
  refused("not_found",()->adt(elsewhere,g).outcomeOf(elsewhere,enc4));
  refused("not_found",()->adt(elsewhere,g).confirmOutcome(elsewhere,UUID.randomUUID(),lama.outcomeId(),now));
 }

 /** A bed a patient has left is "To clean"; the ward marks it clean before the next patient (setting m04.wards.cleanBeforeReuse, on at installation). */
 private void cleaned(TrustedAccessContext a,UUID bed){new WardBoardJdbc(scoped(a)).setMarkers(a,bed,new WardBoardJdbc.Markers(1,"CLEAN","NONE","ANY","STANDARD",null),now);}
 @Test void censusThroughputAndLengthOfStayAreScopedProjectionsOfTheLedger()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var w=ward(mgr);var beds=new BedOccupancyJdbc(scoped(mgr)).dischargePayment(PAID);var g=new FakeGateway();var s=adt(mgr,g);
  Instant t0=now.minus(48,ChronoUnit.HOURS);
  UUID p1=patient(mgr),p2=patient(mgr),p3=patient(mgr),e1=UUID.randomUUID(),e2=UUID.randomUUID(),e3=UUID.randomUUID();
  beds.assign(mgr,UUID.randomUUID(),w.b1(),e1,p1,t0.plus(1,ChronoUnit.HOURS));
  var moved=beds.transfer(mgr,UUID.randomUUID(),e1,w.b2(),"BED_CHANGE",t0.plus(3,ChronoUnit.HOURS));
  cleaned(mgr,w.b1());
  var s2=beds.assign(mgr,UUID.randomUUID(),w.b1(),e2,p2,t0.plus(4,ChronoUnit.HOURS));
  // A bed is freed for a death only once the death is recorded (V1231).
  refused("death_not_recorded",()->beds.release(mgr,UUID.randomUUID(),s2.assignmentId(),"DECEASED",t0.plus(6,ChronoUnit.HOURS)));
  g.set(e2,p2,Stage.ACTIVE,true,null,false,false);var nurse=who(NURSE);adt(nurse,g).proposeOutcome(nurse,UUID.randomUUID(),e2,p2,"DECEASED","synthetic reason",t0.plus(6,ChronoUnit.HOURS));
  beds.release(mgr,UUID.randomUUID(),s2.assignmentId(),"DECEASED",t0.plus(6,ChronoUnit.HOURS));
  beds.release(mgr,UUID.randomUUID(),moved.assignmentId(),"DISCHARGED",t0.plus(7,ChronoUnit.HOURS));
  beds.assign(mgr,UUID.randomUUID(),w.b3(),e3,p3,t0.plus(10,ChronoUnit.HOURS));
  // Each change left one record in the command audit, in the person's own name.
  for(var expected:Map.of("bed.assigned",1L,"bed.transferred",1L,"bed.released",1L).entrySet())
   assertEquals(expected.getValue(),count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND module='M04' AND operation=? AND actor_id=? AND outcome='OK'",p1,expected.getKey(),mgr.actorId()),expected.getKey());
  var census=s.census(mgr,now);
  @SuppressWarnings("unchecked") var wards=(List<Map<String,Object>>)census.get("wards");
  assertEquals(1,wards.size());var row=wards.get(0);
  assertEquals(3L,row.get("bedsInService"));assertEquals(1L,row.get("occupied"));assertEquals(2L,row.get("free"));
  assertEquals(0,new java.math.BigDecimal("33.3").compareTo((java.math.BigDecimal)row.get("occupancyPercent")));
  assertEquals(0,new java.math.BigDecimal("38.00").compareTo((java.math.BigDecimal)row.get("longestStayHours")));
  assertFalse(census.toString().contains(p3.toString()),"the census carries no patient identifier");
  @SuppressWarnings("unchecked") var th=(Map<String,Object>)s.throughput(mgr,now,2).get("facility");
  assertEquals(3L,th.get("admissions"),"the transfer-created stay is not an admission");
  assertEquals(1L,th.get("discharged"));assertEquals(1L,th.get("deceased"));assertEquals(1L,th.get("transfersOut"));
  @SuppressWarnings("unchecked") var th1=(Map<String,Object>)s.throughput(mgr,now,1).get("facility");
  assertEquals(0L,th1.get("admissions"),"outside the window");
  @SuppressWarnings("unchecked") var los=(Map<String,Object>)s.lengthOfStay(mgr,now,2).get("facility");
  assertEquals(2L,los.get("encounters"),"the still-placed encounter is not counted");
  assertEquals(0,new java.math.BigDecimal("4.00").compareTo((java.math.BigDecimal)los.get("meanHours")));
  assertEquals(0,new java.math.BigDecimal("4.00").compareTo((java.math.BigDecimal)los.get("medianHours")));
  assertEquals(0,new java.math.BigDecimal("2.00").compareTo((java.math.BigDecimal)los.get("minHours")));
  assertEquals(0,new java.math.BigDecimal("6.00").compareTo((java.math.BigDecimal)los.get("maxHours")));
  // Both stays ended without a confirmed outcome: the ward's list of who left shows them, the patient still in a bed is not on it.
  @SuppressWarnings("unchecked") var left=(List<Map<String,Object>>)s.confirmedOutcomes(mgr,now,2).get("items");
  assertEquals(List.of(e1+" DISCHARGED",e2+" DECEASED"),left.stream().map(m->m.get("encounterId")+" "+m.get("outcome")).toList());
  // A bed given in error is no admission, as in the hospital statistics; it is still counted as released in error.
  UUID p4=patient(mgr);cleaned(mgr,w.b2());
  var wrong=beds.assign(mgr,UUID.randomUUID(),w.b2(),UUID.randomUUID(),p4,t0.plus(12,ChronoUnit.HOURS));
  beds.release(mgr,UUID.randomUUID(),wrong.assignmentId(),"ASSIGNED_IN_ERROR",t0.plus(13,ChronoUnit.HOURS));
  @SuppressWarnings("unchecked") var th2=(Map<String,Object>)s.throughput(mgr,now,2).get("facility");
  assertEquals(3L,th2.get("admissions"),"a bed given in error is not an admission");assertEquals(1L,th2.get("releasedInError"));
  refused("invalid_input",()->s.throughput(mgr,now,0));refused("invalid_input",()->s.lengthOfStay(mgr,now,91));
  refused("permission_denied",()->adt(who(Set.of("patient:register")),g).census(who(Set.of("patient:register")),now));
  var elsewhere=who(tenant,fac2,MANAGER);
  assertTrue(((List<?>)adt(elsewhere,g).census(elsewhere,now).get("wards")).isEmpty(),"another facility sees no ward");
  assertEquals(0L,((Number)((Map<?,?>)adt(elsewhere,g).throughput(elsewhere,now,2).get("facility")).get("admissions")).longValue());
 }

 @Test void theBedEventConsumerIsIdempotentMonotonicAndScoped()throws Exception{
  ready();fixtures();var a=who(MANAGER);var other=who(tenant,fac2,MANAGER);
  var consumer=new BedStateProjectionConsumer(()->scoped(a).open());var consumerOther=new BedStateProjectionConsumer(()->scoped(other).open());
  UUID bed=UUID.randomUUID(),eReleased=UUID.randomUUID(),eAssigned=UUID.randomUUID();
  assertEquals(ClinicalInboxConsumer.Outcome.PROCESSED,consumer.consume(tenant,fac,eReleased,"bed",bed,2,"bed.released",now));
  assertEquals(ClinicalInboxConsumer.Outcome.PROCESSED,consumer.consume(tenant,fac,eAssigned,"bed",bed,1,"bed.assigned",now.plusSeconds(1)),"out of order");
  assertEquals("bed.released",str("SELECT last_event_type FROM bed_state_projection WHERE bed_id=?",bed),"an older revision never moves the state back");
  assertEquals(2L,count("SELECT events_applied FROM bed_state_projection WHERE bed_id=?",bed));
  assertEquals(ClinicalInboxConsumer.Outcome.DUPLICATE,consumer.consume(tenant,fac,eReleased,"bed",bed,2,"bed.released",now.plusSeconds(2)));
  assertEquals(2L,count("SELECT events_applied FROM bed_state_projection WHERE bed_id=?",bed),"a duplicate has no effect");
  assertEquals(ClinicalInboxConsumer.Outcome.PROCESSED,consumer.consume(tenant,fac,UUID.randomUUID(),"encounter_outcome",UUID.randomUUID(),1,"outcome.proposed",now));
  assertEquals(1L,count("SELECT count(*) FROM bed_state_projection WHERE tenant_id=?",tenant),"other aggregates are consumed without effect");
  // six concurrent deliveries of one new event: exactly one effect
  UUID bed2=UUID.randomUUID(),ev=UUID.randomUUID();var pool=Executors.newFixedThreadPool(6);var go=new CountDownLatch(1);List<Future<ClinicalInboxConsumer.Outcome>> fs=new ArrayList<>();
  for(int i=0;i<6;i++)fs.add(pool.submit(()->{go.await();return consumer.consume(tenant,fac,ev,"bed",bed2,1,"bed.assigned",now);}));
  go.countDown();int processed=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS)==ClinicalInboxConsumer.Outcome.PROCESSED)processed++;pool.shutdown();
  assertEquals(1,processed);assertEquals(1L,count("SELECT events_applied FROM bed_state_projection WHERE bed_id=?",bed2));
  // scope: the other facility's consumer works on its own rows only
  consumerOther.consume(tenant,fac2,UUID.randomUUID(),"bed",bed,5,"bed.in_service",now);
  assertEquals("bed.released",str("SELECT last_event_type FROM bed_state_projection WHERE bed_id=? AND facility_id=?",bed,fac));
  assertEquals("bed.in_service",str("SELECT last_event_type FROM bed_state_projection WHERE bed_id=? AND facility_id=?",bed,fac2));
  assertThrows(IllegalStateException.class,()->consumerOther.consume(tenant,fac,UUID.randomUUID(),"bed",bed,9,"bed.assigned",now),"the role cannot write another facility's scope");
 }
 /** A note a nurse writes must not take the patient off the doctor's list of the day, nor restart the ward's round clock. */
 @Test void onlyTheTreatingDoctorsNoteIsADoctorsVisitAndANoteAloneIsNotARound()throws Exception{
  ready();fixtures();var mgr=who(MANAGER);var w=ward(mgr);var nurse=who(Set.of("bed:assign","bed:read","observation.write"));
  UUID p=patient(nurse),enc=UUID.randomUUID();var g=new FakeGateway();g.set(enc,p,Stage.ACTIVE,true,w.b1(),false,false);
  guarded(nurse,g,now).assign(nurse,UUID.randomUUID(),w.b1(),enc,p,now);
  var doctor=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("bed:read","observation.write","encounter.worklist"),Set.of(p));
  try(Connection c=admin()){
   exec(c,"INSERT INTO medicuria_longitudinal_cases_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,key_id,encrypted_snapshot,audit_head) VALUES(?,?,?,?,0,'test-key',?,?)",tenant,fac,p,enc,new byte[32],"0".repeat(64));
   exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at,responsible_clinician) VALUES(?,?,?,?,'ACTIVE',1,now(),?)",tenant,fac,p,enc,doctor.actorId());
  }
  var nurseBoard=new WardBoardJdbc(scoped(nurse));Boolean[] none=new Boolean[6],pain={true,false,false,false,false,false};
  Function<TrustedAccessContext,Object> visit=a->((Map<?,?>)((List<?>)adt(a,g).doctorRounds(a).get("items")).get(0)).get("lastDoctorRoundAt");
  nurseBoard.recordRound(nurse,w.ward(),new WardBoardJdbc.Round(UUID.randomUUID(),w.b1(),"MULTIDISCIPLINARY",none,null,null,false,"Slept well"),now);
  assertNull(visit.apply(doctor),"a nurse's note is not the doctor's visit");
  assertNull(nurseBoard.boardExtras(nurse,w.ward()).get(w.b1().toString()).get("lastRoundAt"),"a note without a check is not a round");
  nurseBoard.recordRound(nurse,w.ward(),new WardBoardJdbc.Round(UUID.randomUUID(),w.b1(),"MULTIDISCIPLINARY",pain,null,null,false,"Pain asked"),now.plusSeconds(60));
  assertEquals(now.plusSeconds(60).toString(),nurseBoard.boardExtras(nurse,w.ward()).get(w.b1().toString()).get("lastRoundAt"));
  assertNull(visit.apply(doctor));
  new WardBoardJdbc(scoped(doctor)).recordRound(doctor,w.ward(),new WardBoardJdbc.Round(UUID.randomUUID(),w.b1(),"MULTIDISCIPLINARY",none,null,null,false,"Better, go on"),now.plusSeconds(120));
  assertEquals(now.plusSeconds(120).toString(),visit.apply(doctor));
  // the notes of one stay, whatever the rest of the ward wrote; another facility sees none of them
  assertEquals(List.of("Better, go on","Pain asked","Slept well"),nurseBoard.roundsOfStay(nurse,enc).stream().map(r->r.get("note")).toList());
  // V1701: nobody was asked, and it reads so; an answered check keeps its answer
  var kept=nurseBoard.roundsOfStay(nurse,enc);
  assertTrue(((Map<?,?>)kept.get(0).get("checks")).values().stream().allMatch(Objects::isNull));
  assertEquals(Boolean.TRUE,((Map<?,?>)kept.get(1).get("checks")).get("pain"));assertEquals(Boolean.FALSE,((Map<?,?>)kept.get(1).get("checks")).get("position"));
  assertEquals(List.of(),nurseBoard.roundsOfStay(nurse,UUID.randomUUID()));
  var away=who(tenant,fac2,Set.of("bed:read"));assertEquals(List.of(),new WardBoardJdbc(scoped(away)).roundsOfStay(away,enc));
  var noRight=who(Set.of());refused("permission_denied",()->new WardBoardJdbc(scoped(noRight)).roundsOfStay(noRight,enc));
 }
 /** A death taken back by the records office: the mortuary no longer waits for a living patient. */
 @Test void aCorrectedDeathLeavesTheMortuarysExpectedList()throws Exception{
  ready();fixtures();var reader=who(Set.of("death:mortuary_read"));UUID dead=patient(reader),alive=patient(reader);
  try(Connection c=admin()){
   for(UUID p:List.of(dead,alive))exec(c,"INSERT INTO death_confirmations(tenant_id,facility_id,confirmation_id,encounter_id,patient_id,command_id,identity_confirmed,examined_by_confirmer,no_signs_of_life,cause_direct,manner_code,witness_name,content_digest,confirmed_by,confirmed_at,sent_to_mortuary) VALUES(?,?,?,?,?,?,true,true,true,'Pneumonia','NATURAL','A. Witness','digest',?,?,true)",
    tenant,fac,UUID.randomUUID(),UUID.randomUUID(),p,UUID.randomUUID(),UUID.randomUUID(),Timestamp.from(now.minusSeconds(600)));
   // the signed confirmation marked both patients itself (V1241): the correction is the next revision
   for(UUID p:List.of(dead,alive))assertEquals("1 DECEASED DEATH_CONFIRMATION",str("SELECT string_agg(revision||' '||state||' '||source,',') FROM patient_death_marks WHERE tenant_id=? AND patient_id=?",tenant,p));
   exec(c,"INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at) VALUES (?,?,?,2,'CORRECTED','RECORDS',?,'Synthetic correction',?,?,?)",tenant,fac,alive,UUID.randomUUID(),Timestamp.from(now.minusSeconds(700)),UUID.randomUUID(),Timestamp.from(now));
  }
  assertEquals(List.of(dead),adt(reader,new FakeGateway()).sentToMortuary(reader,now.minusSeconds(86400)).stream().map(AdtWorkflowJdbc.MortuaryEntry::patientId).toList());
 }
}
