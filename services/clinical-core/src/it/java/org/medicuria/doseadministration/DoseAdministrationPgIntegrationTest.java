package org.medicuria.doseadministration;

import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.doseadministration.DoseAdministrationPgFixture.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M09 plan T01-T15 on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. Synthetic identifiers and urn:synthetic:* codes only. The order owner (M08) is a test double: see DoseAdministrationPorts. */
final class DoseAdministrationPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final DoseAdministrationPgFixture m=new DoseAdministrationPgFixture();
 private final SafetyPgFixture fx=m.fx;
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(SafetyRefused.class,r::run).code());}
 private static long records(UUID d)throws SQLException{return count("SELECT count(*) FROM medication_dose_records WHERE dose_id=?",d);}
 private static long events(UUID d)throws SQLException{return count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='medication_dose' AND aggregate_id=?",d);}
 private static long rev(UUID p)throws SQLException{return count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);}
 private UUID assessed()throws Exception{UUID p=fx.patient();m.assess(p);return p;}
 private DoseAdministrationJdbc.CheckResult checked(TrustedAccessContext a,DoseAdministrationPorts.DoseOrder o){return m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now);}

 @Test void darkByDefaultAndEmptyPolicyRefuses()throws Exception{
  ready();fx.base();var a=m.nurse();UUID p=fx.patient();var o=m.dose(p,Set.of());
  for(var env:List.of(Map.<String,String>of(),Map.of("MEDICURIA_M09_ENABLED","true"),Map.of("MEDICURIA_M09_AUTHORIZATION_REF",AUTH),Map.of("MEDICURIA_M09_ENABLED","1","MEDICURIA_M09_AUTHORIZATION_REF",AUTH))){
   var off=new DoseAdministrationJdbc(fx.scoped(a),new ModuleGate("M09",env::get),m.ports);
   refused("module_not_authorized",()->off.check(a,UUID.randomUUID(),check(o),fx.now));
   refused("module_not_authorized",()->off.administer(a,UUID.randomUUID(),give(o,UUID.randomUUID(),1,null,fx.now),fx.now));
   refused("module_not_authorized",()->off.administrationRecord(a,p,fx.now));
  }
  assertEquals(0L,count("SELECT count(*) FROM safety_command_audit WHERE patient_id=?",p),"a disabled module leaves no trace");
  refused("policy_unconfigured",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  refused("policy_unconfigured",()->m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(o.doseId(),p,1,"HELD","SYNTHETIC_HOLD",null,null,fx.now),fx.now));
  assertEquals(0L,records(o.doseId()));
 }

 @Test void shippedPortsRefuseSoNoDoseIdCanEnterUntilTheOrderOwnerIsIntegrated()throws Exception{
  ready();m.setup(false);var a=m.nurse();UUID p=assessed();var o=m.dose(p,Set.of());
  var dark=new DoseAdministrationJdbc(fx.scoped(a),m.on,DoseAdministrationPorts.unintegrated());
  refused("dose_source_unavailable",()->dark.check(a,UUID.randomUUID(),check(o),fx.now));
  refused("dose_source_unavailable",()->dark.administrationRecord(seeing(a,p),p,fx.now));
  var unknown=check(new DoseOrder(UUID.randomUUID(),p,UUID.randomUUID(),1,"ACTIVE",MED,null,null,DOSE,UNIT,ROUTE,fx.now,Set.of(),null,ASSESSED_AT_ANY_REVISION));
  refused("not_found",()->m.svc(a).check(a,UUID.randomUUID(),unknown,fx.now));
 }

 @Test void t01ConcurrentAdministrationsYieldExactlyOneEffectAndOneEvent()throws Exception{
  ready();m.setup(false);UUID p=assessed();
  var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);
  var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);List<Future<String>> out=new ArrayList<>();
  for(int i=0;i<8;i++)out.add(pool.submit(()->{go.await();try{m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now);return "OK";}catch(SafetyRefused r){return r.code();}}));
  go.countDown();
  List<String> codes=new ArrayList<>();for(var f:out)codes.add(f.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1,codes.stream().filter("OK"::equals).count(),codes.toString());
  for(String c:codes)if(!c.equals("OK"))assertTrue(Set.of("dose_already_recorded","lock_timeout").contains(c),c);
  assertEquals(1L,records(o.doseId()));assertEquals(1L,events(o.doseId()));
 }

 @Test void t02ResponseLossReplayReturnsTheOriginalOutcomeWithNoSecondEffect()throws Exception{
  ready();m.setup(true);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);UUID cmd=UUID.randomUUID();
  var input=give(o,ck.checkId(),ck.safetyRevision(),null,fx.now);
  var lost=m.svc(a,x->{if(x.equals("after_commit"))throw new IllegalStateException();});
  assertThrows(IllegalStateException.class,()->lost.administer(a,cmd,input,fx.now),"committed, but the response never reached the caller");
  assertEquals(1L,records(o.doseId()));
  var again=m.svc(a).administer(a,cmd,input,fx.now);
  assertTrue(again.replayed());
  assertEquals(1L,records(o.doseId()));assertEquals(1L,events(o.doseId()));assertEquals(again.committedSafetyRevision(),rev(p),"replay never double-increments");
  refused("command_id_reused",()->m.svc(a).administer(a,cmd,give(o,ck.checkId(),ck.safetyRevision(),null,fx.now.minusSeconds(1)),fx.now));
  refused("dose_already_recorded",()->m.svc(a).administer(a,UUID.randomUUID(),input,fx.now));
  var someoneElse=m.nurse();refused("command_id_reused",()->m.svc(someoneElse).administer(someoneElse,cmd,input,fx.now));   // a replay belongs to the actor who issued the command
 }

 @Test void t03CrashPositionMatrixIsAllOrNothing()throws Exception{
  ready();m.setup(true);
  for(String point:List.of("after_lock","after_effect","after_outbox","before_commit")){
   UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);long before=rev(p);UUID cmd=UUID.randomUUID();var input=give(o,ck.checkId(),ck.safetyRevision(),null,fx.now);
   var crash=m.svc(a,x->{if(x.equals(point))throw new IllegalStateException("synthetic crash");});
   assertThrows(IllegalStateException.class,()->crash.administer(a,cmd,input,fx.now),point);
   assertEquals(0L,records(o.doseId()),point);assertEquals(0L,events(o.doseId()),point);assertEquals(before,rev(p),point);
   assertEquals("ADMINISTERED",m.svc(a).administer(a,cmd,input,fx.now).outcome(),"retry after "+point);
   assertEquals(1L,records(o.doseId()),point);
  }
 }

 @Test void t04StaleOrderVersionOrSafetyRevisionIs412AndWritesNothing()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);
  refused("stale_revision",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision()-1,null,fx.now),fx.now));
  // an allergy-side safety write lands between check and administer: the safety_revision the check saw is no longer current
  var w=fx.who(Set.of());fx.inTx(w,c->{var l=PatientSafetyState.lock(c,w,p);PatientSafetyState.advance(c,w,l,new PatientSafetyState.SafetyInputChange("M07",INPUT,"allergy_list",p,2,"HAS_ALLERGIES",fx.now,"SYNTHETIC",UUID.randomUUID(),AUTH),null,fx.now);return null;});
  refused("stale_revision",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now));
  long current=rev(p);
  refused("stale_revision",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),current,null,fx.now),fx.now));   // current revision but the check is older
  var o2=m.put(o.doseId(),p,2,"ACTIVE",Set.of(),fx.now);
  refused("stale_version",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),current,null,fx.now),fx.now));
  refused("stale_version",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  m.put(o.doseId(),p,3,"CANCELLED",Set.of(),fx.now);
  var cancelled=m.doses.get(o.doseId());
  refused("order_not_active",()->m.svc(a).check(a,UUID.randomUUID(),check(cancelled),fx.now));
  assertEquals(2,o2.orderVersion());assertEquals(0L,records(o.doseId()));assertEquals(0L,events(o.doseId()));
 }

 @Test void t05MissingSafetySourcesBlockAdministrationButNotDocumentingNonAdministration()throws Exception{
  ready();fx.base();m.activatePolicy(policyJson(true,DOWNTIME));var a=m.nurse();UUID p=fx.patient();var o=m.dose(p,Set.of());
  refused("safety_inputs_incomplete",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));   // under the shipped list (V1402) too
  m.activateRegistry(false);
  refused("safety_inputs_incomplete",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));   // NOT_ASSESSED is never treated as none
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",o.doseId()));assertEquals(0L,records(o.doseId()));
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND outcome='REFUSED' AND detail_code='safety_inputs_incomplete'",p)>=1,"refusals are audited");
  var r=m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(o.doseId(),p,1,"HELD","SYNTHETIC_HOLD",null,null,fx.now),fx.now);
  assertEquals("HELD",r.outcome());
 }

 @Test void t06LifecycleBranchesAreDistinctAndADoseCannotBeBoth()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();
  for(String[] b:new String[][]{{"HELD","SYNTHETIC_HOLD"},{"REFUSED","SYNTHETIC_REFUSE"}}){
   var o=m.dose(p,Set.of());
   assertEquals("DUE",status(a,p,o.doseId()));
   assertEquals(b[0],m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(o.doseId(),p,1,b[0],b[1],null,null,fx.now),fx.now).outcome());
   assertEquals(b[0],status(a,p,o.doseId()));
   refused("dose_already_recorded",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
   refused("dose_already_recorded",()->m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(o.doseId(),p,1,"HELD","SYNTHETIC_HOLD",null,null,fx.now),fx.now));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='MedicationDoseNotAdministered'",o.doseId()));
  }
  var o=m.dose(p,Set.of());
  refused("reason_not_allowed",()->m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(o.doseId(),p,1,"REFUSED","SYNTHETIC_OMIT",null,null,fx.now),fx.now));
  assertEquals("OMITTED",m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(o.doseId(),p,1,"OMITTED","SYNTHETIC_OMIT",null,null,fx.now),fx.now).outcome(),"no typed reference, although the approved policy names OMITTED: the record reports itself to the doctor");
  var d=m.dose(p,Set.of());assertEquals("DUE",status(a,p,d.doseId()));checked(a,d);assertEquals("CHECKED",status(a,p,d.doseId()));
 }
 @SuppressWarnings("unchecked") private String status(TrustedAccessContext a,UUID p,UUID d){
  for(Object o:(List<Object>)m.svc(a).administrationRecord(seeing(a,p),p,fx.now).get("doses")){var x=(Map<String,Object>)o;if(d.toString().equals(x.get("doseId")))return (String)x.get("status");}
  return null;
 }

 @SuppressWarnings("unchecked") private Map<String,Object> takenBack(TrustedAccessContext a,UUID p){
  Map<String,Object> out=new HashMap<>();
  for(Object o:(List<Object>)m.svc(a).administrationRecord(seeing(a,p),p,fx.now).get("doses")){var x=(Map<String,Object>)o;if(x.get("record") instanceof Map<?,?> r)out.put((String)x.get("doseId"),r.get("enteredInError"));}
  return out;
 }
 private UUID given(TrustedAccessContext a,DoseAdministrationPorts.DoseOrder o){var ck=checked(a,o);m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now);return o.doseId();}
 private UUID witnessFor(TrustedAccessContext w,DoseAdministrationPorts.DoseOrder o,String purpose,UUID check){return m.svc(w).witness(w,UUID.randomUUID(),new WitnessInput(o.doseId(),o.patientId(),purpose,check),fx.now).attestationId();}

 @Test void t07CorrectionsAreLinkedRecordsAndTheRuntimeRoleCannotRewriteHistory()throws Exception{
  ready();m.setup(true);UUID p=assessed();var a=m.nurse();var w=m.nurse();var o=m.dose(p,Set.of());UUID d=given(a,o);
  String before=str("SELECT row_to_json(r)::text FROM medication_dose_records r WHERE dose_id=?",d);
  var amend=new CorrectionInput("AMEND","SYNTHETIC_FIX",null,null,null,new Coded(SITES,"S2"),null,null);
  refused("witness_required",()->m.svc(a).correct(a,UUID.randomUUID(),d,0,amend,fx.now));
  var byself=new CorrectionInput("AMEND","SYNTHETIC_FIX",null,null,null,new Coded(SITES,"S2"),null,witnessFor(a,o,"CORRECTION",null));
  refused("witness_same_as_actor",()->m.svc(a).correct(a,UUID.randomUUID(),d,0,byself,fx.now));
  UUID att=witnessFor(w,o,"CORRECTION",null);
  var ok=new CorrectionInput("AMEND","SYNTHETIC_FIX",null,null,null,new Coded(SITES,"S2"),null,att);
  refused("stale_version",()->m.svc(a).correct(a,UUID.randomUUID(),d,7,ok,fx.now));
  assertEquals(1,m.svc(a).correct(a,UUID.randomUUID(),d,0,ok,fx.now).correctionSeq());
  assertEquals(before,str("SELECT row_to_json(r)::text FROM medication_dose_records r WHERE dose_id=?",d),"the original never changes");
  var err=new CorrectionInput("ENTERED_IN_ERROR","SYNTHETIC_FIX",null,null,null,null,null,witnessFor(w,o,"CORRECTION",null));
  assertEquals(2,m.svc(a).correct(a,UUID.randomUUID(),d,1,err,fx.now).correctionSeq());
  refused("record_closed",()->m.svc(a).correct(a,UUID.randomUUID(),d,2,err,fx.now));
  assertEquals("entered-in-error",m.svc(a).fhir(seeing(a,p),d,fx.now).get("status"));
  UUID kept=given(a,m.dose(p,Set.of()));
  assertEquals(Map.of(d.toString(),true,kept.toString(),false),takenBack(a,p),"the administration record marks the entry taken back, and only that one");
  try(Connection c=fx.scoped(a).open()){
   for(String sql:List.of("UPDATE medication_dose_records SET reason_code='X_Y_Z' WHERE dose_id='"+d+"'","DELETE FROM medication_dose_records WHERE dose_id='"+d+"'","UPDATE medication_dose_corrections SET reason_code='X_Y_Z' WHERE dose_id='"+d+"'","DELETE FROM medication_dose_checks WHERE dose_id='"+d+"'")){
    try(Statement s=c.createStatement()){s.execute("SAVEPOINT x");var e=assertThrows(SQLException.class,()->s.executeUpdate(sql),sql);assertEquals("42501",e.getSQLState(),sql);s.execute("ROLLBACK TO x");}
   }
   c.rollback();
  }
  try(Connection c=admin();Statement s=c.createStatement()){assertThrows(SQLException.class,()->s.executeUpdate("UPDATE medication_dose_records SET reason_code='X_Y_Z' WHERE dose_id='"+d+"'"),"the trigger holds even for the owner");}
 }

 @Test void t08WitnessDiffersFromActorInTheDatabaseAndComesFromPolicy()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var w=m.nurse();var o=m.dose(p,Set.of(FLAG));var ck=checked(a,o);assertTrue(ck.witnessRequired());
  refused("witness_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now));
  refused("witness_same_as_actor",()->m.svc(a).witness(a,UUID.randomUUID(),new WitnessInput(o.doseId(),p,"ADMINISTRATION",ck.checkId()),fx.now));
  // the database refuses even when the service is bypassed
  try(Connection c=fx.scoped(a).open();PreparedStatement s=c.prepareStatement("INSERT INTO medication_dose_witness_attestations(tenant_id,facility_id,attestation_id,command_id,request_hash,dose_id,patient_id,purpose,check_id,witness_id,attested_at,authorization_ref) VALUES(?,?,?,?,?,?,?,'ADMINISTRATION',?,?,now(),?)")){
   s.setObject(1,fx.tenant);s.setObject(2,fx.fac);s.setObject(3,UUID.randomUUID());s.setObject(4,UUID.randomUUID());s.setString(5,"0".repeat(64));s.setObject(6,o.doseId());s.setObject(7,p);s.setObject(8,ck.checkId());s.setObject(9,a.actorId());s.setString(10,AUTH);
   assertEquals("23514",assertThrows(SQLException.class,s::executeUpdate).getSQLState(),"witness = checker");c.rollback();
  }
  try(Connection c=fx.scoped(a).open();PreparedStatement s=c.prepareStatement("INSERT INTO medication_dose_witness_attestations(tenant_id,facility_id,attestation_id,command_id,request_hash,dose_id,patient_id,purpose,check_id,witness_id,attested_at,authorization_ref) VALUES(?,?,?,?,?,?,?,'ADMINISTRATION',?,?,now(),?)")){
   s.setObject(1,fx.tenant);s.setObject(2,fx.fac);s.setObject(3,UUID.randomUUID());s.setObject(4,UUID.randomUUID());s.setString(5,"0".repeat(64));s.setObject(6,o.doseId());s.setObject(7,p);s.setObject(8,ck.checkId());s.setObject(9,w.actorId());s.setString(10,AUTH);
   assertEquals("42501",assertThrows(SQLException.class,s::executeUpdate).getSQLState(),"a witness cannot be named by someone else");c.rollback();
  }
  UUID att=witnessFor(w,o,"ADMINISTRATION",ck.checkId());
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("INSERT INTO medication_dose_records(tenant_id,facility_id,dose_id,command_id,request_hash,patient_id,order_id,order_version,outcome,check_id,entry_mode,medication_system,medication_code,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,occurred_at,witness_attestation_id,witness_id,actor_id,recorded_at,safety_snapshot_state,safety_inputs,checked_safety_revision,committed_safety_revision,policy_version,authorization_ref) VALUES(?,?,?,?,?,?,?,1,'ADMINISTERED',?,'REALTIME','s','c',1,'s','c','s','c',now(),?,?,?,now(),'COMPLETE','[]'::jsonb,?,?,1,?)")){
   UUID same=UUID.randomUUID();s.setObject(1,fx.tenant);s.setObject(2,fx.fac);s.setObject(3,o.doseId());s.setObject(4,UUID.randomUUID());s.setString(5,"0".repeat(64));s.setObject(6,p);s.setObject(7,o.orderId());s.setObject(8,ck.checkId());s.setObject(9,att);s.setObject(10,same);s.setObject(11,same);s.setLong(12,ck.safetyRevision());s.setLong(13,ck.safetyRevision());s.setString(14,AUTH);
   assertEquals("23514",assertThrows(SQLException.class,s::executeUpdate).getSQLState(),"CHECK witness_id <> actor_id, even as owner");
  }
  var r=m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),att,fx.now),fx.now);assertEquals("ADMINISTERED",r.outcome());
  assertEquals(w.actorId().toString(),str("SELECT witness_id::text FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  var unknownFlags=m.dose(p,null);refused("alert_flags_unavailable",()->m.svc(a).check(a,UUID.randomUUID(),check(unknownFlags),fx.now));
  // the check's actor must be the one who gives the dose
  var o2=m.dose(p,Set.of());var ck2=checked(a,o2);refused("check_not_own",()->m.svc(w).administer(w,UUID.randomUUID(),give(o2,ck2.checkId(),ck2.safetyRevision(),null,fx.now),fx.now));
 }

 @Test void readsStayInsideTheCareScopeOfTheSession()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());UUID d=given(a,o);
  var doctor=seeing(fx.who(Set.of("medication:read")),p);
  assertEquals("ADMINISTERED",status(doctor,p,d));assertNotNull(m.svc(doctor).history(doctor,d,fx.now).get("record"));assertEquals("completed",m.svc(doctor).fhir(doctor,d,fx.now).get("status"));
  for(var x:List.of(fx.who(Set.of("medication:read")),seeing(fx.who(Set.of("medication:read")),UUID.randomUUID()))){
   refused("not_found",()->m.svc(x).administrationRecord(x,p,fx.now));refused("not_found",()->m.svc(x).history(x,d,fx.now));refused("not_found",()->m.svc(x).fhir(x,d,fx.now));
  }
  var due=m.dose(p,Set.of());refused("permission_denied",()->m.svc(doctor).check(doctor,UUID.randomUUID(),check(due),fx.now));
 }

 private static Set<String> ward(){Set<String> x=new HashSet<>(CAPS);x.remove("medication:facility");return x;}
 /** Two nurses with the same capabilities and professional grant: the one caring for the patient records the dose, the other gets not_found for every command and writes nothing. */
 @Test void everyCommandStaysInsideTheCareScopeOfTheSession()throws Exception{
  ready();m.setup(false);UUID p=assessed(),q=assessed();var own=seeing(m.grant(fx.who(ward())),p);var o=m.dose(p,Set.of());UUID cmd=UUID.randomUUID();
  var ck=checked(own,o);var in=give(o,ck.checkId(),ck.safetyRevision(),null,fx.now);assertEquals("ADMINISTERED",m.svc(own).administer(own,cmd,in,fx.now).outcome());
  var due=m.dose(p,Set.of());var dueCheck=checked(own,due);
  for(var x:List.of(m.grant(fx.who(ward())),seeing(m.grant(fx.who(ward())),q))){
   refused("not_found",()->m.svc(x).check(x,UUID.randomUUID(),check(due),fx.now));
   refused("not_found",()->m.svc(x).witness(x,UUID.randomUUID(),new WitnessInput(due.doseId(),p,"ADMINISTRATION",dueCheck.checkId()),fx.now));
   refused("not_found",()->m.svc(x).administer(x,UUID.randomUUID(),give(due,dueCheck.checkId(),dueCheck.safetyRevision(),null,fx.now),fx.now));
   refused("not_found",()->m.svc(x).recordNotGiven(x,UUID.randomUUID(),new NotGivenInput(due.doseId(),p,1,"HELD","SYNTHETIC_HOLD",null,null,fx.now),fx.now));
   refused("not_found",()->m.svc(x).correct(x,UUID.randomUUID(),o.doseId(),0,new CorrectionInput("ENTERED_IN_ERROR","SYNTHETIC_FIX",null,null,null,null,null,null),fx.now));
   refused("not_found",()->m.svc(x).administer(x,cmd,in,fx.now));   // another actor's command id is not a way in
  }
  // naming a patient of one's own list does not confirm a dose or check of a patient outside it
  var other=seeing(m.grant(fx.who(ward())),q);
  refused("not_found",()->m.svc(other).check(other,UUID.randomUUID(),new CheckInput(due.doseId(),q,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE),fx.now));
  refused("not_found",()->m.svc(other).check(other,UUID.randomUUID(),new CheckInput(o.doseId(),q,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE),fx.now));
  refused("not_found",()->m.svc(other).witness(other,UUID.randomUUID(),new WitnessInput(due.doseId(),q,"ADMINISTRATION",dueCheck.checkId()),fx.now));
  assertEquals(0L,records(due.doseId()));assertEquals(0L,events(due.doseId()));assertEquals(1L,records(o.doseId()));
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_corrections WHERE dose_id=?",o.doseId()));assertEquals(0L,count("SELECT count(*) FROM medication_dose_witness_attestations WHERE dose_id=?",due.doseId()));
  // the actor's own replay survives the end of the assignment; a new command does not
  var left=seeing(own);assertTrue(m.svc(left).administer(left,cmd,in,fx.now).replayed());
  refused("not_found",()->m.svc(left).administer(left,UUID.randomUUID(),give(due,dueCheck.checkId(),dueCheck.safetyRevision(),null,fx.now),fx.now));
  assertEquals("ADMINISTERED",m.svc(own).administer(own,UUID.randomUUID(),give(due,dueCheck.checkId(),dueCheck.safetyRevision(),null,fx.now),fx.now).outcome());
 }

 @Test void t09CrossTenantFacilityAndPatientIsolation()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());UUID d=given(a,o);
  var fac2=seeing(m.nurse(fx.tenant,fx.fac2),p);var other=seeing(m.nurse(fx.tenant2,fx.fac3),p);
  for(var x:List.of(fac2,other)){
   refused("not_found",()->m.svc(x).history(x,d,fx.now));refused("not_found",()->m.svc(x).fhir(x,d,fx.now));refused("not_found",()->m.svc(x).administrationRecord(x,p,fx.now));
  }
  UUID q=assessed();var forged=new CheckInput(o.doseId(),q,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE);
  var fresh=m.dose(p,Set.of());var wrong=new CheckInput(fresh.doseId(),q,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE);
  refused("wrong_patient",()->m.svc(a).check(a,UUID.randomUUID(),wrong,fx.now));
  refused("dose_already_recorded",()->m.svc(a).check(a,UUID.randomUUID(),forged,fx.now));
  try(Connection c=fx.scoped(other).open();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM medication_dose_records")){r.next();assertEquals(0,r.getLong(1),"RLS: another tenant sees no rows");c.rollback();}
 }

 @Test void t10WrongRoleMissingCapabilityAndNoActiveProfessionalGrant()throws Exception{
  ready();m.setup(false);UUID p=assessed();var o=m.dose(p,Set.of());
  var noCaps=m.grant(fx.who(Set.of("medication:read")));
  refused("permission_denied",()->m.svc(noCaps).check(noCaps,UUID.randomUUID(),check(o),fx.now));
  refused("permission_denied",()->m.svc(noCaps).administer(noCaps,UUID.randomUUID(),give(o,UUID.randomUUID(),2,null,fx.now),fx.now));
  refused("permission_denied",()->m.svc(noCaps).witness(noCaps,UUID.randomUUID(),new WitnessInput(o.doseId(),p,"ADMINISTRATION",null),fx.now));
  var ungranted=fx.who(CAPS);
  refused("no_active_privilege",()->m.svc(ungranted).check(ungranted,UUID.randomUUID(),check(o),fx.now));
  var revoked=m.nurse();
  try(Connection c=admin()){exec(c,"UPDATE professional_authority_grants SET revoked_by=?,revoked_at=now(),revoke_reason='SYNTHETIC_REVOKE' WHERE practitioner_id=?",UUID.randomUUID(),revoked.actorId());}
  refused("no_active_privilege",()->m.svc(revoked).check(revoked,UUID.randomUUID(),check(o),fx.now));
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND detail_code='no_active_privilege'",p)>=2);
 }

 @Test void t11MergedPatientAndBedsideMismatchRefuse()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());
  m.verdict=Verdict.UNKNOWN;refused("bedside_verification_unavailable",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  m.verdict=Verdict.PATIENT_MISMATCH;refused("wrong_patient",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  m.verdict=Verdict.PRODUCT_MISMATCH;refused("wrong_medication",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  m.verdict=Verdict.UNKNOWN;
  refused("scan_reason_required",()->m.svc(a).check(a,UUID.randomUUID(),new CheckInput(o.doseId(),p,1,"SYNTHETIC_MANUAL",null,MED,DOSE,UNIT,ROUTE),fx.now));
  refused("invalid_check",()->m.svc(a).check(a,UUID.randomUUID(),new CheckInput(o.doseId(),p,1,"SYNTHETIC_MANUAL",null,MED,DOSE,UNIT,ROUTE,"DID_NOT_MATCH"),fx.now));
  refused("invalid_check",()->m.svc(a).check(a,UUID.randomUUID(),new CheckInput(o.doseId(),p,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE"),fx.now));
  var manual=new CheckInput(o.doseId(),p,1,"SYNTHETIC_MANUAL",null,MED,DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE");
  var mc=m.svc(a).check(a,UUID.randomUUID(),manual,fx.now);
  assertTrue(mc.witnessRequired(),"a manual check needs a second person even when the medicine carries no flag");
  refused("witness_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,mc.checkId(),mc.safetyRevision(),null,fx.now),fx.now));
  refused("witness_same_as_actor",()->m.svc(a).witness(a,UUID.randomUUID(),new WitnessInput(o.doseId(),p,"ADMINISTRATION",mc.checkId()),fx.now));
  assertThrows(SQLException.class,()->fx.inTx(a,c->{exec(c,"INSERT INTO medication_dose_checks SELECT (jsonb_populate_record(k,jsonb_build_object('check_id',gen_random_uuid(),'command_id',gen_random_uuid(),'witness_required',false))).* FROM medication_dose_checks k WHERE check_id=?",mc.checkId());return null;}),"the database refuses a manual check without a second person");
  var second=m.nurse();var seen=m.svc(second).witness(second,UUID.randomUUID(),new WitnessInput(o.doseId(),p,"ADMINISTRATION",mc.checkId()),fx.now);
  assertEquals("SCANNER_UNAVAILABLE",str("SELECT scan_unavailable_reason FROM medication_dose_checks WHERE check_id=?",mc.checkId()));
  var given=m.dose(p,Set.of());var gc=m.svc(a).check(a,UUID.randomUUID(),new CheckInput(given.doseId(),p,1,"SYNTHETIC_MANUAL",null,MED,DOSE,UNIT,ROUTE,"WRISTBAND_UNREADABLE"),fx.now);
  refused("witness_invalid",()->m.svc(a).administer(a,UUID.randomUUID(),give(given,gc.checkId(),gc.safetyRevision(),seen.attestationId(),fx.now),fx.now));
  var gw=m.svc(second).witness(second,UUID.randomUUID(),new WitnessInput(given.doseId(),p,"ADMINISTRATION",gc.checkId()),fx.now);
  assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),give(given,gc.checkId(),gc.safetyRevision(),gw.attestationId(),fx.now),fx.now).outcome());
  assertEquals("MANUAL",str("SELECT verification_source FROM medication_dose_checks WHERE dose_id=?",o.doseId()));
  var noScan=new CheckInput(o.doseId(),p,1,"SYNTHETIC_SCAN",null,MED,DOSE,UNIT,ROUTE);
  refused("bedside_verification_unavailable",()->m.svc(a).check(a,UUID.randomUUID(),noScan,fx.now));
  m.verdict=Verdict.MATCH;
  var rights=new CheckInput[]{new CheckInput(o.doseId(),p,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",new Coded(MEDS,"M2"),DOSE,UNIT,ROUTE),new CheckInput(o.doseId(),p,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,new java.math.BigDecimal("8"),UNIT,ROUTE),new CheckInput(o.doseId(),p,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,new Coded(ROUTES,"R2"))};
  String[] codes={"wrong_medication","wrong_dose","wrong_route"};
  for(int i=0;i<3;i++){var in=rights[i];refused(codes[i],()->m.svc(a).check(a,UUID.randomUUID(),in,fx.now));}
  var early=m.put(UUID.randomUUID(),p,1,"ACTIVE",Set.of(),fx.now.plusSeconds(100000));refused("outside_time_window",()->m.svc(a).check(a,UUID.randomUUID(),check(early),fx.now));
  var late=m.put(UUID.randomUUID(),p,1,"ACTIVE",Set.of(),fx.now.minusSeconds(3700));refused("dose_too_late",()->m.svc(a).check(a,UUID.randomUUID(),check(late),fx.now));
  var closed=m.put(UUID.randomUUID(),p,1,"REPLACED",Set.of(),fx.now);refused("dose_replaced",()->m.svc(a).check(a,UUID.randomUUID(),check(closed),fx.now));
  UUID target=fx.patient();
  try(Connection c=admin()){
   exec(c,"INSERT INTO patient_merge_requests(tenant_id,facility_id,request_id,source_patient_id,target_patient_id,source_revision,target_revision,evidence_ref,requested_by,requested_at,status) VALUES(?,?,?,?,?,1,1,'evidence-ref-0001',?,now(),'PENDING')",fx.tenant,fx.fac,UUID.randomUUID(),p,target,UUID.randomUUID());
   exec(c,"UPDATE patient_merge_requests SET status='APPROVED',decided_by=?,decided_at=now(),decision_reason='CONFIRMED_SAME' WHERE source_patient_id=?",UUID.randomUUID(),p);
   exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=2 WHERE patient_id=?",target,p);
  }
  refused("patient_merged",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
 }

 @Test void t12ContentionIsBoundedAndTheSafetyRowIsLockedBeforeTheOrder()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());
  boolean[] lockedFirst={false};
  var probing=new DoseAdministrationPorts(new DoseOrderPort(){
   @Override public Optional<DoseOrder> readDose(Connection c,TrustedAccessContext x,UUID d)throws SQLException{return m.orderPort.readDose(c,x,d);}
   @Override public Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext x,UUID d)throws SQLException{
    try(Connection other=runtime()){other.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(other,x);
     try(Statement s=other.createStatement()){s.executeQuery("SELECT 1 FROM patient_safety_state WHERE patient_id='"+p+"' FOR UPDATE NOWAIT");}
     catch(SQLException e){lockedFirst[0]="55P03".equals(e.getSQLState());}
     other.rollback();}
    return m.orderPort.lockDose(c,x,d);}
   @Override public List<DoseOrder> dueDoses(Connection c,TrustedAccessContext x,UUID q)throws SQLException{return m.orderPort.dueDoses(c,x,q);}
  },m.ports.bedside(),m.ports.formulary());
  new DoseAdministrationJdbc(fx.scoped(a),m.on,probing).check(a,UUID.randomUUID(),check(o),fx.now);
  assertTrue(lockedFirst[0],"architecture 22.1: the safety row is held before the order is touched");
  var o2=m.dose(p,Set.of());
  try(Connection holder=fx.scoped(a).open()){
   PatientSafetyState.lock(holder,a,p);
   long start=System.nanoTime();
   refused("lock_timeout",()->m.svc(a).check(a,UUID.randomUUID(),check(o2),fx.now));
   assertTrue(java.time.Duration.ofNanos(System.nanoTime()-start).toMillis()<5000,"bounded: three attempts of the 500 ms budget");
   holder.rollback();
  }
  assertEquals(0L,records(o2.doseId()));
 }

 @Test void t13WithdrawnOrUnavailableContentFailsClosed()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());
  m.content=ContentStatus.WITHDRAWN;refused("medication_withdrawn",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  m.content=ContentStatus.UNAVAILABLE;refused("content_unavailable",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));
  m.content=ContentStatus.APPROVED;var ck=checked(a,o);
  m.content=ContentStatus.WITHDRAWN;refused("medication_withdrawn",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now));
  m.content=ContentStatus.APPROVED;
  var badUnit=new CheckInput(o.doseId(),p,1,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,new Coded("urn:other","U1"),ROUTE);
  refused("terminology_system_not_allowed",()->m.svc(a).check(a,UUID.randomUUID(),badUnit,fx.now));
 }

 /** V1390: the limit is judged at the time given. Typed in after the limit, a dose given in time is saved as a late entry with its reason. */
 @Test void aDoseGivenInTimeAndTypedInLateIsRecorded()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.put(UUID.randomUUID(),p,1,"ACTIVE",Set.of(),fx.now.minusSeconds(4200));java.time.Instant given=fx.now.minusSeconds(3900);
  refused("dose_too_late",()->m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now));   // a phone that sends no time is judged as before
  refused("given_in_future",()->m.svc(a).check(a,UUID.randomUUID(),givenAt(o,fx.now.plusSeconds(60)),fx.now));
  refused("dose_too_late",()->m.svc(a).check(a,UUID.randomUUID(),givenAt(o,fx.now.minusSeconds(500)),fx.now));   // given after the limit
  refused("outside_time_window",()->m.svc(a).check(a,UUID.randomUUID(),givenAt(o,fx.now.minusSeconds(8000)),fx.now));
  UUID command=UUID.randomUUID();var ck=m.svc(a).check(a,command,givenAt(o,given),fx.now);
  assertTrue(m.svc(a).check(a,command,givenAt(o,given),fx.now).replayed());
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_checks WHERE check_id=? AND given_at<checked_at",ck.checkId()));
  refused("late_entry_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,given),fx.now));
  var late=new AdministerInput(o.doseId(),p,ck.checkId(),1,ck.safetyRevision(),MED,DOSE,UNIT,ROUTE,null,given,null,"LATE","SYNTHETIC_LATE",null);
  assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),late,fx.now).outcome());
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND entry_mode='LATE' AND late_reason_code='SYNTHETIC_LATE' AND occurred_at<recorded_at",o.doseId()));
 }
 /** V1390: a dose really given after the limit is a fact: saved with the real time and a reason, and marked everywhere. Nothing is given on it: the stop before giving stays. */
 @Test void aDoseReallyGivenAfterTheLimitIsRecordedAsGivenLate()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.put(UUID.randomUUID(),p,1,"ACTIVE",Set.of(),fx.now.minusSeconds(4200));java.time.Instant given=fx.now.minusSeconds(300);
  refused("dose_too_late",()->m.svc(a).check(a,UUID.randomUUID(),givenAt(o,given),fx.now));
  refused("invalid_check",()->m.svc(a).check(a,UUID.randomUUID(),already(o,null),fx.now));
  refused("given_in_future",()->m.svc(a).check(a,UUID.randomUUID(),already(o,fx.now.plusSeconds(60)),fx.now));
  var ck=m.svc(a).check(a,UUID.randomUUID(),already(o,given),fx.now);
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_checks WHERE check_id=? AND given_late AND NOT right_time",ck.checkId()));
  refused("late_entry_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,given),fx.now));   // also when typed in at once
  refused("dose_too_late",()->m.svc(a).administer(a,UUID.randomUUID(),lateGive(o,ck,fx.now),fx.now));   // another time than the one checked
  UUID command=UUID.randomUUID();
  assertEquals("ADMINISTERED",m.svc(a).administer(a,command,lateGive(o,ck,given),fx.now).outcome());
  assertTrue(m.svc(a).administer(a,command,lateGive(o,ck,given),fx.now).replayed());
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND given_late AND late_reason_code='SYNTHETIC_LATE' AND medication_dose_given_late(tenant_id,dose_id)",o.doseId()));
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation='medication.administer' AND outcome='OK' AND detail_code='given_late'",p));
  assertEquals(Boolean.TRUE,((java.util.Map<?,?>)m.svc(a).history(a,o.doseId(),fx.now).get("record")).get("givenLate"));
  var early=m.dose(p,Set.of());var ok=checked(a,early);m.svc(a).administer(a,UUID.randomUUID(),give(early,ok.checkId(),ok.safetyRevision(),null,fx.now),fx.now);
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND NOT given_late",early.doseId()));
 }
 /** V1390 runs while the older clinical service still works, and after a way back: its INSERTs, which name no new column, are accepted and read as not late. */
 @Test void rowsWrittenByTheOlderServiceAreAcceptedAndReadAsNotLate()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);
  m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now);
  UUID dose=UUID.randomUUID(),check=UUID.randomUUID();
  String checks="tenant_id,facility_id,check_id,command_id,request_hash,dose_id,patient_id,order_id,order_version,safety_revision,safety_inputs,policy_version,verification_source,identity_method,attestation_ref,right_patient,right_medication,right_dose,right_route,right_time,witness_required,checked_by,checked_at,valid_until,authorization_ref,scan_unavailable_reason",records="tenant_id,facility_id,dose_id,command_id,request_hash,patient_id,order_id,order_version,outcome,check_id,entry_mode,medication_system,medication_code,medication_version,medication_display,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,site_system,site_code,occurred_at,late_reason_code,downtime_ref,witness_attestation_id,witness_id,actor_id,recorded_at,safety_snapshot_state,safety_inputs,checked_safety_revision,committed_safety_revision,policy_version,authorization_ref,batch_number,product_expiry,infusion_rate,pain_score,wasted_amount,comment_text";
  fx.inTx(a,c->{
   exec(c,"INSERT INTO medication_dose_checks ("+checks+") SELECT tenant_id,facility_id,?,gen_random_uuid(),request_hash,?,patient_id,order_id,order_version,safety_revision,safety_inputs,policy_version,verification_source,identity_method,attestation_ref,right_patient,right_medication,right_dose,right_route,right_time,witness_required,checked_by,checked_at,valid_until,authorization_ref,scan_unavailable_reason FROM medication_dose_checks WHERE check_id=?",check,dose,ck.checkId());
   exec(c,"INSERT INTO medication_dose_records ("+records+") SELECT tenant_id,facility_id,?,gen_random_uuid(),request_hash,patient_id,order_id,order_version,outcome,?,entry_mode,medication_system,medication_code,medication_version,medication_display,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,site_system,site_code,occurred_at,late_reason_code,downtime_ref,witness_attestation_id,witness_id,actor_id,recorded_at,safety_snapshot_state,safety_inputs,checked_safety_revision,committed_safety_revision,policy_version,authorization_ref,batch_number,product_expiry,infusion_rate,pain_score,wasted_amount,comment_text FROM medication_dose_records WHERE dose_id=?",dose,check,o.doseId());
   return null;});
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_checks WHERE check_id=? AND given_late IS NULL AND right_time",check));
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND given_late IS NULL AND NOT medication_dose_given_late(tenant_id,dose_id)",dose));
  assertEquals(Boolean.FALSE,((java.util.Map<?,?>)m.svc(a).history(a,dose,fx.now).get("record")).get("givenLate"));
  assertThrows(SQLException.class,()->fx.inTx(a,c->{exec(c,"INSERT INTO medication_dose_checks SELECT (jsonb_populate_record(k,jsonb_build_object('check_id',gen_random_uuid(),'command_id',gen_random_uuid(),'right_time',false))).* FROM medication_dose_checks k WHERE check_id=?",check);return null;}));
 }
 private static CheckInput already(DoseOrder o,java.time.Instant at){return new CheckInput(o.doseId(),o.patientId(),o.orderVersion(),"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE,null,at,true);}
 private static AdministerInput lateGive(DoseOrder o,DoseAdministrationJdbc.CheckResult ck,java.time.Instant at){return new AdministerInput(o.doseId(),o.patientId(),ck.checkId(),1,ck.safetyRevision(),MED,DOSE,UNIT,ROUTE,null,at,null,"LATE","SYNTHETIC_LATE",null);}
 private static CheckInput givenAt(DoseOrder o,java.time.Instant at){return new CheckInput(o.doseId(),o.patientId(),o.orderVersion(),"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE,null,at,false);}

 @Test void t14LateAndDowntimeEntriesCarryProvenance()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);java.time.Instant then=fx.now.minusSeconds(1800);
  refused("late_entry_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,then),fx.now));
  var late=new AdministerInput(o.doseId(),p,ck.checkId(),1,ck.safetyRevision(),MED,DOSE,UNIT,ROUTE,null,then,null,"LATE","SYNTHETIC_LATE",null);
  assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),late,fx.now).outcome());
  assertEquals("LATE",str("SELECT entry_mode FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  assertEquals("SYNTHETIC_LATE",str("SELECT late_reason_code FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND occurred_at<recorded_at",o.doseId()),"original time and entry time are kept apart");
  UUID unassessed=fx.patient();var d=m.dose(unassessed,Set.of());
  var wrongProc=new AdministerInput(d.doseId(),unassessed,null,1,1,MED,DOSE,UNIT,ROUTE,null,then,null,"DOWNTIME","SYNTHETIC_LATE","SYNTHETIC-OTHER-PROC-9");
  refused("downtime_not_approved",()->m.svc(a).administer(a,UUID.randomUUID(),wrongProc,fx.now));
  var dt=new AdministerInput(d.doseId(),unassessed,null,1,1,MED,DOSE,UNIT,ROUTE,null,then,null,"DOWNTIME","SYNTHETIC_LATE",DOWNTIME);
  assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),dt,fx.now).outcome());
  assertEquals("NOT_EVALUATED",str("SELECT safety_snapshot_state FROM medication_dose_records WHERE dose_id=?",d.doseId()));
 }

 @Test void downtimeIsRefusedUntilBothBedsideAndContentPortsAreIntegrated()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var d=m.dose(p,Set.of());java.time.Instant then=fx.now.minusSeconds(1800);
  var dt=new AdministerInput(d.doseId(),p,null,1,1,MED,DOSE,UNIT,ROUTE,null,then,null,"DOWNTIME","SYNTHETIC_LATE",DOWNTIME);
  var u=DoseAdministrationPorts.unintegrated();
  for(var ports:List.of(DoseAdministrationPorts.ordersOnly(m.orderPort),new DoseAdministrationPorts(m.orderPort,u.bedside(),m.ports.formulary()),new DoseAdministrationPorts(m.orderPort,m.ports.bedside(),u.formulary()))){
   var svc=new DoseAdministrationJdbc(fx.scoped(a),m.on,ports);
   refused("downtime_entry_unavailable",()->svc.administer(a,UUID.randomUUID(),dt,fx.now));
  }
  assertEquals(0L,records(d.doseId()),"no record, and no dose event, from an unverified entry");assertEquals(0L,events(d.doseId()));
  assertEquals(3L,count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation='medication.administer' AND outcome='REFUSED' AND detail_code='downtime_entry_unavailable'",p));
 }

 /** V1610: rules with a missing key never pass as "nothing loosened"; the database then asks for the second person. */
 @Test void rulesWithAMissingKeyCountAsFewerWitnesses()throws Exception{
  String flags="\"witnessRequiredFlags\":[\"CONTROLLED\"]",ids="\"identityMethods\":[\"SCAN\",\"MANUAL\"]",manual="\"manualIdentityMethods\":[\"MANUAL\"]",fix="\"correctionWitnessRequired\":true";
  String full="{"+String.join(",",flags,ids,manual,fix)+"}";
  assertFalse(loosens(full,full),"the same rules");
  assertTrue(loosens(null,full),"no rules before");
  assertTrue(loosens(full,"{"+String.join(",",ids,manual,fix)+"}"),"no witness list");
  assertTrue(loosens(full,"{"+String.join(",",flags,ids,fix)+"}"),"no list of manual ways");
  assertTrue(loosens(full,"{"+String.join(",",flags,ids,manual)+"}"),"no word on corrections");
  assertTrue(loosens(full,"{}"),"nothing at all");
 }
 /** The set-up page offers the author the approval exactly where the service accepts it (rule medication.policy_second_person). */
 @Test void theListSaysWhetherTheAuthorMayApproveTheDraft()throws Exception{
  ready();m.setup(false);var a=fx.who(Set.of("facility:view","medication:policy:propose","medication:policy:approve"));
  int same=fx.inTx(a,c->m.svc(a).proposePolicy(c,a,SafetyJson.parseObject(DoseAdministrationPgFixture.policyJson(true,DOWNTIME)),"SYNTHETIC-EVIDENCE-0002",fx.now));
  int fewer=fx.inTx(a,c->m.svc(a).proposePolicy(c,a,SafetyJson.parseObject(DoseAdministrationPgFixture.policyJson(false,DOWNTIME)),"SYNTHETIC-EVIDENCE-0003",fx.now));
  assertFalse(ownAllowed(a,same),"on by default: another person");
  m.byOnePerson("medication.policy_second_person");
  assertTrue(ownAllowed(a,same));assertFalse(ownAllowed(a,fewer),"fewer witnesses always need another person");
  refused("witness_rules_need_second_person",()->m.svc(a).approvePolicy(a,UUID.randomUUID(),fewer,fx.now));
  m.svc(a).approvePolicy(a,UUID.randomUUID(),same,fx.now);
  assertFalse(ownAllowed(a,same),"no longer a draft");
 }
 private boolean ownAllowed(TrustedAccessContext a,int version){
  for(Object o:(List<?>)m.svc(a).policyVersions(a).get("items")){var x=(java.util.Map<?,?>)o;if(((Long)x.get("policyVersion"))==version)return (Boolean)x.get("ownProposalAllowed");}
  throw new AssertionError("version "+version);
 }
 private static boolean loosens(String before,String after)throws Exception{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT medication_admin_policy_loosens(?::jsonb,?::jsonb)")){
   s.setString(1,before);s.setString(2,after);
   try(ResultSet r=s.executeQuery()){r.next();boolean yes=r.getBoolean(1);assertFalse(r.wasNull(),"never unknown");return yes;}
  }
 }
 @Test void aDoseWithoutItsDetailsIsKeptAndMarkedAndOnlyASilentOmissionIsRefused()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var none=new EntryDetails(null,null,null,null,null,null);
  // The form asked and got nothing: refused, and nothing is stored. With a reason the same dose is kept, with its mark and the reason.
  var o=m.dose(p,Set.of());var ck=checked(a,o);
  refused("batch_and_expiry_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),none,null,true,null,fx.now));
  assertEquals(0L,records(o.doseId()));
  m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),none,null,true,"Label torn",fx.now);
  var rec=(Map<?,?>)m.svc(a).history(seeing(a,p),o.doseId(),fx.now).get("record");
  assertEquals(List.of("BATCH","EXPIRY"),rec.get("missingDetails"));assertEquals("Label torn",rec.get("missingReason"));assertNull(rec.get("enteredOn"));
  // A page opened before the update does not say that it asked: the dose is kept and marked.
  var old=m.dose(p,Set.of());var ck2=checked(a,old);
  m.svc(a).administer(a,UUID.randomUUID(),give(old,ck2.checkId(),ck2.safetyRevision(),null,fx.now),none,null,false,null,fx.now);
  var kept=(Map<?,?>)m.svc(a).history(seeing(a,p),old.doseId(),fx.now).get("record");
  assertEquals(List.of("BATCH","EXPIRY"),kept.get("missingDetails"));assertNull(kept.get("missingReason"));
 }

 @Test void whatTheNurseTypesIsStoredReturnedAndNeverMixedBetweenGivenAndNotGiven()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of());var ck=checked(a,o);UUID command=UUID.randomUUID();
  var typed=new EntryDetails("LOT-7","2027-06","100 mL/hour",4,"0.5 mL","Synthetic comment");
  for(var bad:List.of(new EntryDetails(" ",null,null,null,null,null),new EntryDetails(null,"06/2027",null,null,null,null),new EntryDetails(null,null,null,11,null,null),new EntryDetails(null,null,null,null,null,"x".repeat(501))))
   refused("invalid_administration",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),bad,null,false,null,fx.now));
  m.svc(a).administer(a,command,give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),typed,null,false,null,fx.now);
  assertTrue(m.svc(a).administer(a,command,give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),typed,null,false,null,fx.now).replayed());
  refused("command_id_reused",()->m.svc(a).administer(a,command,give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now));
  var rec=(Map<?,?>)m.svc(a).history(seeing(a,p),o.doseId(),fx.now).get("record");
  assertEquals("LOT-7",rec.get("batchNumber"));assertEquals("2027-06",rec.get("productExpiry"));assertEquals("100 mL/hour",rec.get("rate"));assertEquals(4L,rec.get("painScore"));
  assertEquals("0.5 mL",rec.get("wastedAmount"));assertEquals("Synthetic comment",rec.get("comment"));assertNull(rec.get("details"));
  var held=m.dose(p,Set.of());m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(held.doseId(),p,1,"HELD","SYNTHETIC_HOLD",null,null,fx.now),"Synthetic details",fx.now);
  assertEquals("Synthetic details",((Map<?,?>)m.svc(a).history(seeing(a,p),held.doseId(),fx.now).get("record")).get("details"));
  // the round shows when this medicine was last given, and dashes (null) for what no other module has
  var next=m.dose(p,Set.of());var mar=m.svc(a).administrationRecord(seeing(a,p),p,fx.now);
  assertNull(mar.get("ward"));assertNotNull(mar.get("recordNumber"));
  var row=((List<?>)mar.get("doses")).stream().map(x->(Map<?,?>)x).filter(x->next.doseId().toString().equals(x.get("doseId"))).findFirst().orElseThrow();
  assertNotNull(row.get("lastGivenAt"));assertNull(row.get("pharmacyState"));assertEquals(false,row.get("witnessRequired"));
  // a witness the hospital asks for does not make the medicine controlled
  for(String flag:List.of("HOSPITAL_WITNESS_LIST","CONTROLLED")){
   var d=m.dose(p,Set.of(flag));var shown=((List<?>)m.svc(a).administrationRecord(seeing(a,p),p,fx.now).get("doses")).stream().map(x->(Map<?,?>)x).filter(x->d.doseId().toString().equals(x.get("doseId"))).findFirst().orElseThrow();
   assertEquals(true,shown.get("witnessRequired"));assertEquals("CONTROLLED".equals(flag),shown.get("controlled"));
  }
 }

 @Test void theBedsideWitnessNeedsAProofOfTheirOwnPinForThisCheck()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var w=m.nurse();var o=m.dose(p,Set.of(FLAG));var ck=checked(a,o);
  byte[] key=new byte[32];Arrays.fill(key,(byte)7);
  var svc=new DoseAdministrationJdbc(fx.scoped(a),m.on,new DoseAdministrationPorts(m.orderPort,m.ports.bedside(),m.ports.formulary(),new WitnessPinProof(key)));
  String hash=WitnessPinProof.requestHash(ck.checkId(),o.doseId(),p,a.actorId());long exp=fx.now.getEpochSecond()+60;
  var good=new BedsideWitnessInput(o.doseId(),p,ck.checkId(),w.actorId(),DoseAdministrationContractTest.proof(key,w.actorId(),"MEDICATION_WITNESS",hash,exp));
  refused("witness_pin_unavailable",()->m.svc(a).witnessAtBedside(a,UUID.randomUUID(),good,fx.now));
  refused("witness_same_as_actor",()->svc.witnessAtBedside(a,UUID.randomUUID(),new BedsideWitnessInput(o.doseId(),p,ck.checkId(),a.actorId(),good.pinProof()),fx.now));
  refused("witness_pin_refused",()->svc.witnessAtBedside(a,UUID.randomUUID(),new BedsideWitnessInput(o.doseId(),p,ck.checkId(),m.nurse().actorId(),good.pinProof()),fx.now));
  var stranger=UUID.randomUUID();   // a real PIN, but no professional privilege at this facility
  refused("no_active_privilege",()->svc.witnessAtBedside(a,UUID.randomUUID(),new BedsideWitnessInput(o.doseId(),p,ck.checkId(),stranger,DoseAdministrationContractTest.proof(key,stranger,"MEDICATION_WITNESS",hash,exp)),fx.now));
  UUID command=UUID.randomUUID();var r=svc.witnessAtBedside(a,command,good,fx.now);
  assertEquals(r.attestationId(),svc.witnessAtBedside(a,command,good,fx.now).attestationId());
  refused("conflict",()->svc.witnessAtBedside(a,UUID.randomUUID(),good,fx.now));   // one proof, one attestation
  assertEquals("ADMINISTERED",svc.administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),r.attestationId(),fx.now),fx.now).outcome());
  assertEquals(w.actorId().toString(),str("SELECT witness_id::text FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_witness_attestations WHERE attestation_id=? AND verification_mode='BEDSIDE_PIN' AND recorded_by=?",r.attestationId(),a.actorId()));
 }

 /** V1390: with work by job on, a witness beside the nurse whom the register does not know is accepted when the sign-in service names their job. */
 @Test void theBedsideWitnessMayWorkByAnApprovedJob()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();var o=m.dose(p,Set.of(FLAG));var ck=checked(a,o);UUID w=UUID.randomUUID();
  byte[] key=new byte[32];Arrays.fill(key,(byte)7);
  var svc=new DoseAdministrationJdbc(fx.scoped(a),m.on,new DoseAdministrationPorts(m.orderPort,m.ports.bedside(),m.ports.formulary(),new WitnessPinProof(key)));
  String hash=WitnessPinProof.requestHash(ck.checkId(),o.doseId(),p,a.actorId());long exp=fx.now.getEpochSecond()+60;
  var byJob=new BedsideWitnessInput(o.doseId(),p,ck.checkId(),w,DoseAdministrationContractTest.proof(key,w,"MEDICATION_WITNESS",hash,exp,"JOB-"+"B".repeat(22)));
  refused("no_active_privilege",()->svc.witnessAtBedside(a,UUID.randomUUID(),byJob,fx.now));   // the setting is off
  try(Connection c=admin()){exec(c,"INSERT INTO professional_authority_settings(tenant_id,facility_id,version,command_id,work_by_job,reason_code,changed_by) VALUES(?,?,1,?,true,'HOSPITAL_POLICY',?)",fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID());}
  refused("no_active_privilege",()->svc.witnessAtBedside(a,UUID.randomUUID(),new BedsideWitnessInput(o.doseId(),p,ck.checkId(),w,DoseAdministrationContractTest.proof(key,w,"MEDICATION_WITNESS",hash,exp)),fx.now));   // the proof names no job
  refused("witness_same_as_actor",()->svc.witnessAtBedside(a,UUID.randomUUID(),new BedsideWitnessInput(o.doseId(),p,ck.checkId(),a.actorId(),byJob.pinProof()),fx.now));
  var r=svc.witnessAtBedside(a,UUID.randomUUID(),byJob,fx.now);
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_witness_attestations WHERE attestation_id=? AND witness_by_job AND by_job_setting_version=1",r.attestationId()));
  assertEquals(1L,count("SELECT count(*) FROM professional_authority_job_uses WHERE practitioner_id=? AND operation='medication.witness' AND witness_proof_hash IS NOT NULL",w));
  assertEquals("ADMINISTERED",svc.administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),r.attestationId(),fx.now),fx.now).outcome());
 }

 /** V1390: the hospital may do without the second person for a dose given without scanning, never for a medicine that needs a witness anyway. */
 @Test void theSecondPersonForADoseWithoutAScanIsASetting()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();m.verdict=Verdict.UNKNOWN;
  m.manualDoseByOnePerson();
  var o=m.dose(p,Set.of());var ck=m.svc(a).check(a,UUID.randomUUID(),new CheckInput(o.doseId(),p,1,"SYNTHETIC_MANUAL",null,MED,DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE"),fx.now);
  assertFalse(ck.witnessRequired());
  assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now).outcome());
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND manual_second_person_required IS FALSE",o.doseId()));
  var flagged=m.dose(p,Set.of(FLAG));
  assertTrue(m.svc(a).check(a,UUID.randomUUID(),new CheckInput(flagged.doseId(),p,1,"SYNTHETIC_MANUAL",null,MED,DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE"),fx.now).witnessRequired());
 }

 @Test void anOrderWithNoAssessedRevisionIsReviewRequiredAtTheBedside()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=m.nurse();UUID id=UUID.randomUUID();
  var never=new DoseOrder(id,p,UUID.randomUUID(),1,"ACTIVE",MED,null,"Synthetic M1",DOSE,UNIT,ROUTE,fx.now,Set.of(),null,null);m.doses.put(id,never);
  refused("order_review_required",()->checked(a,never));
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",id));
 }

 /** V1214: with the setting on, nurses without a register entry check, witness and give by job. The second person stays, and so does the entry of a revoked nurse. */
 @Test void workByJobStandsInForAMissingEntryButNotForTheWitnessRule()throws Exception{
  ready();m.setup(false);UUID p=assessed();var a=fx.who(DoseAdministrationPgFixture.CAPS);var w=fx.who(DoseAdministrationPgFixture.CAPS);var o=m.dose(p,Set.of(FLAG));
  refused("no_active_privilege",()->checked(a,o));
  // The round says it before the form is filled in, and asks for batch and expiry unless the hospital decided otherwise.
  assertEquals(false,m.svc(a).pickLists(a,fx.now).get("mayRecordDoses"));assertEquals(true,m.svc(a).pickLists(a,fx.now).get("batchAndExpiryRequired"));
  // Whoever proposes or approves the lists reads them without medication:read; another right does not open them.
  for(String right:List.of("medication:policy:propose","medication:policy:approve")){var x=fx.who(Set.of(right));assertNotNull(m.svc(x).pickLists(x,fx.now).get("identityMethods"),right);}
  var none=fx.who(Set.of("clinical:workflow_rules"));refused("permission_denied",()->m.svc(none).pickLists(none,fx.now));
  try(Connection c=admin()){exec(c,"INSERT INTO professional_authority_settings(tenant_id,facility_id,version,command_id,work_by_job,reason_code,changed_by) VALUES(?,?,1,?,true,'HOSPITAL_POLICY',?)",fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID());}
  assertEquals(true,m.svc(a).pickLists(a,fx.now).get("mayRecordDoses"));
  var ck=checked(a,o);assertTrue(ck.witnessRequired());
  refused("witness_required",()->m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),null,fx.now),fx.now));
  refused("witness_same_as_actor",()->m.svc(a).witness(a,UUID.randomUUID(),new WitnessInput(o.doseId(),p,"ADMINISTRATION",ck.checkId()),fx.now));
  UUID att=witnessFor(w,o,"ADMINISTRATION",ck.checkId());
  assertEquals("ADMINISTERED",m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),att,fx.now),fx.now).outcome());
  assertEquals(1L,count("SELECT by_job_setting_version FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  assertEquals(2L,count("SELECT count(*) FROM professional_authority_job_uses WHERE practitioner_id=? AND basis='JOB_REGISTRATION_NOT_VERIFIED'",a.actorId()));
  var registered=m.nurse();var o2=m.dose(p,Set.of());var ck2=checked(registered,o2);
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE check_id=? AND by_job_setting_version IS NOT NULL",ck2.checkId()),"a registered nurse is not stamped");
  try(Connection c=admin()){exec(c,"UPDATE professional_authority_grants SET revoked_by=?,revoked_at=clock_timestamp(),revoke_reason='SYNTHETIC_REVOKED' WHERE practitioner_id=?",UUID.randomUUID(),registered.actorId());}
  refused("no_active_privilege",()->checked(registered,m.dose(p,Set.of())));
 }

 @Test void t15AuditIsHashLinkedAndFhirShapeIsCorrect()throws Exception{
  ready();m.setup(true);UUID p=assessed();var a=m.nurse();var w=m.nurse();var o=m.dose(p,Set.of(FLAG));var ck=checked(a,o);UUID att=witnessFor(w,o,"ADMINISTRATION",ck.checkId());
  var r=m.svc(a).administer(a,UUID.randomUUID(),give(o,ck.checkId(),ck.safetyRevision(),att,fx.now),fx.now);
  assertEquals(ck.safetyRevision()+1,r.committedSafetyRevision(),"the registry names m09.dose_event, so the revision advances");
  m.svc(a).administrationRecord(seeing(a,p),p,fx.now);
  var f=m.svc(a).fhir(seeing(a,p),o.doseId(),fx.now);
  assertEquals("MedicationAdministration",f.get("resourceType"));assertEquals("completed",f.get("status"));
  assertEquals(2,((List<?>)f.get("performer")).size());assertTrue(SafetyJson.render(f).contains("\"witness\""));assertTrue(SafetyJson.render(f).contains("\"value\":7"),SafetyJson.render(f));
  assertEquals(AUTH,str("SELECT authorization_ref FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND module='M09' AND operation='medication.read.mar'",p)==1);
  try(Connection c=admin()){assertNull(SafetyAudit.firstBreak(c,fx.tenant,fx.fac,p),"hash chain intact");}
  var d=m.dose(p,Set.of());m.svc(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(d.doseId(),p,1,"REFUSED","SYNTHETIC_REFUSE",null,null,fx.now),fx.now);
  var nd=m.svc(a).fhir(seeing(a,p),d.doseId(),fx.now);assertEquals("not-done",nd.get("status"));assertNull(nd.get("dosage"));
 }

 @Test void theSchemaHasNoDefaultOnAnyClinicalColumnAndForceRlsEverywhere()throws Exception{
  ready();
  assertEquals(0L,count("SELECT count(*) FROM information_schema.columns WHERE table_name IN ('medication_admin_policy','medication_dose_checks','medication_dose_witness_attestations','medication_dose_records','medication_dose_corrections') AND column_default IS NOT NULL"),"no default values");
  assertEquals(5L,count("SELECT count(*) FROM pg_class WHERE relname IN ('medication_admin_policy','medication_dose_checks','medication_dose_witness_attestations','medication_dose_records','medication_dose_corrections') AND relrowsecurity AND relforcerowsecurity"));
  assertEquals(0L,count("SELECT count(*) FROM pg_roles WHERE rolname='medicuria_clinical_runtime' AND (rolbypassrls OR rolsuper)"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_clinical_runtime' AND table_name IN ('medication_dose_checks','medication_dose_witness_attestations','medication_dose_records','medication_dose_corrections') AND privilege_type IN ('UPDATE','DELETE','TRUNCATE')"));
 }

 /** V1060: a correction without a witness is countersigned by a second person, never by the corrector, and once only, also when two people do it at the same moment. */
 @Test void aCorrectionIsCountersignedOnceByAnotherPerson()throws Exception{
  ready();fx.base();m.activateRegistry(false);m.activatePolicy(DoseAdministrationPgFixture.policyJson(false,DOWNTIME));
  UUID p=assessed();var a=m.nurse();var first=m.nurse();var second=m.nurse();UUID d=given(a,m.dose(p,Set.of()));
  UUID k=m.svc(a).correct(a,UUID.randomUUID(),d,0,new CorrectionInput("AMEND","SYNTHETIC_FIX",null,null,null,new Coded(SITES,"S2"),null,null),fx.now).correctionId();
  refused("witness_same_as_actor",()->m.svc(a).countersign(a,UUID.randomUUID(),k,null,fx.now));
  refused("not_found",()->m.svc(first).countersign(first,UUID.randomUUID(),UUID.randomUUID(),null,fx.now));
  Map<UUID,TrustedAccessContext> commands=new LinkedHashMap<>();commands.put(UUID.randomUUID(),first);commands.put(UUID.randomUUID(),second);
  var won=new ArrayList<UUID>();
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   var tries=new LinkedHashMap<UUID,java.util.concurrent.Future<?>>();
   commands.forEach((id,who)->tries.put(id,pool.submit(()->m.svc(who).countersign(who,id,k,"synthetic note",fx.now))));
   for(var t:tries.entrySet())try{t.getValue().get(30,java.util.concurrent.TimeUnit.SECONDS);won.add(t.getKey());}
    catch(java.util.concurrent.ExecutionException e){assertEquals("conflict",assertInstanceOf(SafetyRefused.class,e.getCause()).code());}
  }
  assertEquals(1,won.size());
  var winner=commands.get(won.get(0));
  assertTrue(m.svc(winner).countersign(winner,won.get(0),k,"synthetic note",fx.now).replayed(),"a retry after a lost reply is the same countersignature");
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_correction_countersigns WHERE correction_id=?",k));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='MedicationAdministrationCorrectionCountersigned'",d));
 }
}
