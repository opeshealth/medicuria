package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.medication.*;
import org.medicuria.medication.MedicationModel.Coding;
import org.medicuria.medication.MedicationModel.OrderInput;
import org.medicuria.medication.MedicationModel.Quantity;
import org.medicuria.medication.MedicationPorts.DrugReferencePort;
import org.medicuria.medication.MedicationPorts.Evaluation;
import org.medicuria.medication.MedicationPorts.ResolvedDrug;
import org.medicuria.medication.MedicationPorts.RuleEvaluator;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.doseadministration.DoseAdministrationPgFixture.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * M08 issuance to M09 record through the real DoseOrderPort adapter, on REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. No test double stands in for M08.
 * Synthetic identifiers and urn:synthetic:* codes only. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 */
final class M08IssuanceToM09RecordPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static final Set<String> PRESCRIBER=Set.of("medication:facility","medication:read","medication:prescribe","medication:assess","medication:authorize","medication:lifecycle","medication:config:propose","medication:config:approve","medication:dose:issue");
 private final DoseAdministrationPgFixture m=new DoseAdministrationPgFixture();
 private final SafetyPgFixture fx=m.fx;
 private final ModuleGate m08=new ModuleGate("M08",Map.of("MEDICURIA_M08_ENABLED","true","MEDICURIA_M08_AUTHORIZATION_REF",AUTH)::get);
 private final DoseOrderPort adapter=new MedicationDoseOrderAdapter(m08);
 private final DoseAdministrationPorts ports=new DoseAdministrationPorts(adapter,(a,d,p,r,c)->Verdict.MATCH,(a,c,v)->ContentStatus.APPROVED);
 private final UUID entry=UUID.randomUUID();
 private volatile boolean highAlert=false;
 private volatile String drugName="Synthetic drug",priority="routine";
 private final DrugReferencePort drugs=new DrugReferencePort(){
  @Override public ResolvedDrug resolve(TrustedAccessContext a,UUID id,long v){return new ResolvedDrug(drugName,null,null,highAlert,true);}
  @Override public void validateCoding(TrustedAccessContext a,String kind,String system,String code){}
 };
 private final RuleEvaluator evaluator=(r,o,s)->new Evaluation(MedicationPorts.Verdict.PASS,List.of(),true);
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(SafetyRefused.class,r::run).code());}
 private final TrustedAccessContext prescriber=fx.who(PRESCRIBER);

 private MedicationJdbc orders(TrustedAccessContext a){return new MedicationJdbc(fx.scoped(a),m08,drugs,evaluator);}
 private MedicationDoses doses(TrustedAccessContext a){return new MedicationDoses(fx.scoped(a),m08);}
 private DoseAdministrationJdbc m09(TrustedAccessContext a){return new DoseAdministrationJdbc(fx.scoped(a),m.on,ports);}
 private Coded medication(){return new Coded(MedicationDoseOrderAdapter.FORMULARY_SYSTEM,entry.toString());}
 private static long rev(UUID p)throws SQLException{return count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);}
 private static long records(UUID d)throws SQLException{return count("SELECT count(*) FROM medication_dose_records WHERE dose_id=?",d);}

 private void setup(boolean doseEventInRegistry)throws Exception{
  fx.base();
  fx.activate(SafetyGovernedConfig.REGISTRY,SafetyJson.parseObject("{\"inputs\":[{\"inputId\":\""+INPUT+"\",\"sourceModule\":\"M07\",\"sourceField\":\"allergy.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false},"
   +"{\"inputId\":\"medication.active_orders\",\"sourceModule\":\"M08\",\"sourceField\":\"medication.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false},"
   +"{\"inputId\":\"medication.reconciled_history\",\"sourceModule\":\"M08\",\"sourceField\":\"medication.reconciled\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false}"
   +(doseEventInRegistry?",{\"inputId\":\"m09.dose_event\",\"sourceModule\":\"M09\",\"sourceField\":\"dose.event\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false}":"")+"]}"));
  m.activatePolicy(policyJson(true,DOWNTIME).replace(FLAG,MedicationDoses.HIGH_ALERT_FLAG));
  var maker=fx.who(PRESCRIBER);var checker=fx.who(PRESCRIBER);
  int v=fx.inTx(maker,c->MedicationConfig.propose(c,maker,MedicationConfig.RULE_PACKAGE,SafetyJson.parseObject("{\"requiredInputIds\":[\""+INPUT+"\"],\"rules\":[{\"synthetic\":true}],\"overrideReasonCodes\":[\"SYNTH_OVERRIDE\"]}"),"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now));
  fx.inTx(checker,c->{MedicationConfig.approve(c,checker,MedicationConfig.RULE_PACKAGE,v,fx.now);return null;});
 }
 /** The prescriber's tick on the allergies as read; a patient nobody asked needs it too (V1217). */
 private String allergiesRead(UUID p){return (String)orders(prescriber).allergyCheck(prescriber,p).get("allergyListDigest");}
 private record Authorized(UUID order,int version,UUID patient){}
 private Authorized authorized()throws Exception{
  UUID p=fx.patient();m.assess(p);
  var in=new OrderInput(p,UUID.randomUUID(),entry,1,priority,new Quantity(DOSE,UNITS,"U1"),new Coding(ROUTES,"R1"),new Coding("urn:synthetic:frequencies","F1"),false,null,new Quantity(new BigDecimal("10"),UNITS,"U1"),null,"Synthetic indication",null);
  UUID order=UUID.fromString((String)orders(prescriber).draft(prescriber,UUID.randomUUID(),in,fx.now).get("orderId"));
  var z=orders(prescriber).authorize(prescriber,UUID.randomUUID(),order,1,rev(p),null,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now);
  return new Authorized(order,((Long)z.get("version")).intValue(),p);
 }
 @SuppressWarnings("unchecked") private UUID issue(Authorized o,int plusHours){
  var issued=doses(prescriber).issue(prescriber,UUID.randomUUID(),o.order(),o.version(),List.of(fx.now.plusSeconds(plusHours*60L)),fx.now);
  return UUID.fromString((String)((Map<String,Object>)((List<Object>)issued.get("doses")).get(0)).get("doseId"));
 }
 private CheckInput check(UUID dose,UUID patient,long version){return new CheckInput(dose,patient,version,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",medication(),DOSE,UNIT,ROUTE);}
 private AdministerInput give(UUID dose,UUID patient,long version,DoseAdministrationJdbc.CheckResult ck,UUID witness){return new AdministerInput(dose,patient,ck.checkId(),version,ck.safetyRevision(),medication(),DOSE,UNIT,ROUTE,SITE,fx.now,witness,"REALTIME",null,null);}
 private DoseAdministrationJdbc.RecordResult administerFresh(TrustedAccessContext a,UUID dose,Authorized o){
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now);
  return m09(a).administer(a,UUID.randomUUID(),give(dose,o.patient(),o.version(),ck,null),fx.now);
 }

 /** V1390: the first dose of an urgent order that is too late gets one new time; the missed dose is closed in the same transaction. */
 @SuppressWarnings("unchecked") @Test void aMissedFirstDoseGetsOneNewTime()throws Exception{
  ready();setup(false);priority="urgent";var o=authorized();UUID missed=issue(o,-180),next=issue(o,600);var a=m.nurse();
  refused("dose_too_late",()->m09(a).check(a,UUID.randomUUID(),check(missed,o.patient(),o.version()),fx.now));
  refused("new_time_not_allowed",()->doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),missed,fx.now.plusSeconds(601*60L),true,"Synthetic reason",fx.now));
  refused("not_given_unconfirmed",()->doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),missed,fx.now,false,"Synthetic reason",fx.now));
  refused("gap_reason_required",()->doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),missed,fx.now,true,null,fx.now));
  refused("given_before_prescription",()->m09(a).check(a,UUID.randomUUID(),givenAt(check(missed,o.patient(),o.version()),fx.now.minusSeconds(170*60L)),fx.now));
  refused("dose_not_replaceable",()->doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),next,fx.now,true,"Synthetic reason",fx.now));
  UUID command=UUID.randomUUID();java.time.Instant near=fx.now.plusSeconds(570*60L);   // 30 minutes before the next dose: the prescriber decides
  var z=doses(prescriber).replace(prescriber,command,o.order(),o.version(),missed,near,true,"Synthetic reason",fx.now);
  UUID fresh=UUID.fromString((String)((Map<String,Object>)((List<Object>)z.get("doses")).get(0)).get("doseId"));
  doses(prescriber).replace(prescriber,command,o.order(),o.version(),missed,near,true,"Synthetic reason",fx.now);   // a retry after a lost reply
  assertEquals(1L,count("SELECT count(*) FROM medication_order_dose_replacements WHERE order_id=? AND missed_dose_id=? AND new_dose_id=?",o.order(),missed,fresh));
  assertEquals(1L,count("SELECT count(*) FROM medication_order_dose_replacements r JOIN medication_order_doses n ON n.tenant_id=r.tenant_id AND n.dose_id=? AND n.scheduled_at=r.next_due_at WHERE r.order_id=? AND r.not_given_confirmed AND r.gap_reason='Synthetic reason'",next,o.order()));
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation='medication.dose.replace' AND outcome='OK'",o.patient()));
  refused("dose_replaced",()->m09(a).check(a,UUID.randomUUID(),check(missed,o.patient(),o.version()),fx.now));
  refused("dose_not_replaceable",()->doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),fresh,fx.now.plusSeconds(60),true,"Synthetic reason",fx.now));
  assertFalse(worklistDoses(m09(a).worklist(a,0,25,fx.now)).contains(missed.toString()));
  refused("outside_time_window",()->m09(a).check(a,UUID.randomUUID(),check(fresh,o.patient(),o.version()),fx.now));
 }
 /** V1390: a once-only dose has no next dose, so only the confirmation is asked, and the new dose can be given. */
 @SuppressWarnings("unchecked") @Test void aNewTimeWithoutANextDoseNeedsNoReason()throws Exception{
  ready();setup(false);priority="urgent";var o=authorized();UUID missed=issue(o,-180);var a=m.nurse();
  var z=doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),missed,fx.now,true,null,fx.now);
  UUID fresh=UUID.fromString((String)((Map<String,Object>)((List<Object>)z.get("doses")).get(0)).get("doseId"));
  assertEquals(1L,count("SELECT count(*) FROM medication_order_dose_replacements WHERE order_id=? AND not_given_confirmed AND next_due_at IS NULL AND gap_reason IS NULL",o.order()));
  assertEquals("ADMINISTERED",administerFresh(a,fresh,o).outcome());
 }
 /** V1390: a first dose given after the limit counts as given: no new time, and the prescriber sees it with its real time and the next dose. */
 @SuppressWarnings("unchecked") @Test void aDoseGivenLateCountsAsGivenAndThePrescriberSeesIt()throws Exception{
  ready();setup(false);priority="urgent";var o=authorized();UUID first=issue(o,-180),next=issue(o,30);var a=m.nurse();
  assertNotNull(orders(prescriber).detail(prescriber,o.order()).get("missedDose"));
  var k=check(first,o.patient(),o.version());
  refused("given_before_prescription",()->m09(a).check(a,UUID.randomUUID(),new CheckInput(k.doseId(),k.patientId(),k.orderVersion(),k.identityMethod(),k.scanRef(),k.medication(),k.doseValue(),k.unit(),k.route(),null,fx.now.minusSeconds(60*60L),true),fx.now));
  var ck=m09(a).check(a,UUID.randomUUID(),new CheckInput(k.doseId(),k.patientId(),k.orderVersion(),k.identityMethod(),k.scanRef(),k.medication(),k.doseValue(),k.unit(),k.route(),null,fx.now,true),fx.now);
  m09(a).administer(a,UUID.randomUUID(),new AdministerInput(first,o.patient(),ck.checkId(),o.version(),ck.safetyRevision(),medication(),DOSE,UNIT,ROUTE,SITE,fx.now,null,"LATE","SYNTHETIC_LATE",null),fx.now);
  refused("dose_not_replaceable",()->doses(prescriber).replace(prescriber,UUID.randomUUID(),o.order(),o.version(),first,fx.now,true,"Synthetic reason",fx.now));
  var detail=orders(prescriber).detail(prescriber,o.order());assertNull(detail.get("missedDose"));
  var late=(Map<String,Object>)((List<Object>)detail.get("givenLate")).get(0);
  assertEquals(first.toString(),late.get("doseId"));assertEquals("SYNTHETIC_LATE",late.get("reasonCode"));assertNotNull(late.get("nextDoseAt"));
  var row=orders(prescriber).worklist(prescriber,o.patient()).stream().filter(x->o.order().toString().equals(x.get("orderId"))).findFirst().orElseThrow();
  assertEquals(late.get("givenAt"),row.get("givenLateAt"));assertNotNull(row.get("encounterId"));
  assertEquals(1L,count("SELECT count(*) FROM medication_order_doses WHERE dose_id=?",next));
 }
 private static CheckInput givenAt(CheckInput k,java.time.Instant at){return new CheckInput(k.doseId(),k.patientId(),k.orderVersion(),k.identityMethod(),k.scanRef(),k.medication(),k.doseValue(),k.unit(),k.route(),k.scanUnavailableReason(),at,false);}
 /** V1390: a controlled medicine is known by its name, whatever the flags of the policy say, and never goes without a witness. */
 @Test void aControlledMedicineAlwaysNeedsAWitness()throws Exception{
  ready();setup(false);drugName="Chlorhydrate de morphine 10 mg/ml";var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now);
  assertTrue(ck.witnessRequired());
  refused("witness_required",()->m09(a).administer(a,UUID.randomUUID(),give(dose,o.patient(),o.version(),ck,null),fx.now));
  assertThrows(SQLException.class,()->fx.inTx(a,c->{exec(c,"INSERT INTO medication_dose_checks SELECT (jsonb_populate_record(k,jsonb_build_object('check_id',gen_random_uuid(),'command_id',gen_random_uuid(),'witness_required',false))).* FROM medication_dose_checks k WHERE check_id=?",ck.checkId());return null;}));
 }

 /** V1507: the hospital adds medicines to those that need a witness; its list never takes a controlled medicine out. */
 @Test void theHospitalsOwnListAddsAWitnessAndNeverTakesOneAway()throws Exception{
  ready();setup(false);var a=m.nurse();var admin=fx.who(Set.of("clinical:workflow_rules"));var list=new MedicationWitnessList(doses(admin));
  assertEquals(List.of(),list.settings(admin).get("words"),"empty as shipped");
  list.change(admin,UUID.randomUUID(),0L,"Diazepam","HOSPITAL_POLICY",fx.now);
  drugName="DIAZEPAM 5 mg";var o=authorized();UUID dose=issue(o,0);
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now);
  assertTrue(ck.witnessRequired(),"on the list, although it was scanned");
  refused("witness_required",()->m09(a).administer(a,UUID.randomUUID(),give(dose,o.patient(),o.version(),ck,null),fx.now));
  assertThrows(RuntimeException.class,()->new MedicationWitnessList(doses(a)).change(a,UUID.randomUUID(),0L,"","HOSPITAL_POLICY",fx.now),"a nurse may not change it");
  for(String bad:List.of("diazepam 5 mg","abc"))refused("invalid_settings",()->list.change(admin,UUID.randomUUID(),1L,bad,"HOSPITAL_POLICY",fx.now));
  UUID command=UUID.randomUUID();
  assertEquals(List.of("ketamine","tramadol"),list.change(admin,command,1L," Tramadol\nk\u00e9tamine\n\nKETAMINE","HOSPITAL_POLICY",fx.now).get("words"));
  assertEquals(true,list.change(admin,command,1L,"tramadol\nketamine","HOSPITAL_POLICY",fx.now).get("replay"));
  refused("stale_version",()->list.change(admin,UUID.randomUUID(),0L,"valium","HOSPITAL_POLICY",fx.now));
  var free=authorized();UUID second=issue(free,0);
  var plain=m09(a).check(a,UUID.randomUUID(),check(second,free.patient(),free.version()),fx.now);
  assertFalse(plain.witnessRequired(),"diazepam was taken off the hospital's list");
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),give(second,free.patient(),free.version(),plain,null),fx.now).outcome());
  refused("witness_required",()->m09(a).administer(a,UUID.randomUUID(),give(dose,o.patient(),o.version(),ck,null),fx.now));
  list.change(admin,UUID.randomUUID(),2L,"","HOSPITAL_POLICY",fx.now);
  drugName="Morphine 10 mg/ml";var strong=authorized();UUID third=issue(strong,0);
  assertTrue(m09(a).check(a,UUID.randomUUID(),check(third,strong.patient(),strong.version()),fx.now).witnessRequired(),"an empty list leaves the fixed one of V1390");
  assertEquals(3L,count("SELECT count(*) FROM medication_witness_lists WHERE facility_id=?",a.facilityId()));
 }

 /** V1507 as shipped: with nothing on the hospital's list a dose of diazepam is checked and given as before it, scanned or not. */
 @Test void withAnEmptyListDiazepamIsCheckedAndGivenAsBefore()throws Exception{
  ready();setup(false);var a=m.nurse();drugName="DIAZEPAM 5 mg";
  var scanned=authorized();UUID one=issue(scanned,0);
  var ck=m09(a).check(a,UUID.randomUUID(),check(one,scanned.patient(),scanned.version()),fx.now);
  assertFalse(ck.witnessRequired(),"a scanned dose is given by one nurse");
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),give(one,scanned.patient(),scanned.version(),ck,null),fx.now).outcome());
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=? AND hospital_witness_list",one));
  // Without a scan the general rule decides alone: on as shipped, off when the hospital says so.
  var byHand=authorized();UUID two=issue(byHand,0);
  var manual=new CheckInput(two,byHand.patient(),byHand.version(),"SYNTHETIC_MANUAL",null,medication(),DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE");
  var asked=m09(a).check(a,UUID.randomUUID(),manual,fx.now);
  refused("witness_required",()->m09(a).administer(a,UUID.randomUUID(),give(two,byHand.patient(),byHand.version(),asked,null),fx.now));
  try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'medication.manual_dose_second_person',1,gen_random_uuid(),false,'HOSPITAL_POLICY',?,now())",a.tenantId(),a.facilityId(),UUID.randomUUID());}
  var alone=m09(a).check(a,UUID.randomUUID(),manual,fx.now);
  assertFalse(alone.witnessRequired());
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),give(two,byHand.patient(),byHand.version(),alone,null),fx.now).outcome());
 }

 @Test void m08IssuedDoseReachesAnM09RecordWithItsIdentityIntact()throws Exception{
  ready();setup(false);
  assertEquals(0L,count("SELECT count(*) FROM pg_roles WHERE rolname=? AND (rolsuper OR rolbypassrls)",env("MEDICURIA_CC_TEST_DB_USER")));
  var o=authorized();UUID dose=issue(o,0);var a=m.nurse();UUID cmd=UUID.randomUUID();
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now);
  assertEquals(o.version(),ck.orderVersion());
  var input=give(dose,o.patient(),o.version(),ck,null);
  assertEquals("ADMINISTERED",m09(a).administer(a,cmd,input,fx.now).outcome());
  assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=? AND order_id=? AND order_version=? AND patient_id=?",dose,o.order(),o.version(),o.patient()));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='medication_order_dose' AND aggregate_id=? AND event_type='medication.dose.issued'",dose));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='medication_dose' AND aggregate_id=?",dose));
  assertTrue(m09(a).administer(a,cmd,input,fx.now).replayed(),"a replay returns the original outcome");
  refused("dose_already_recorded",()->m09(a).administer(a,UUID.randomUUID(),input,fx.now));
  assertEquals(1L,records(dose));
 }

 @SuppressWarnings("unchecked") private static List<String> worklistDoses(Map<String,Object> w){return ((List<Object>)w.get("items")).stream().map(i->(String)((Map<String,Object>)i).get("doseId")).toList();}
 @Test void staffWorklistReadsM08DosesThroughTheRealAdapterInCareScope()throws Exception{
  ready();setup(false);
  var o=authorized();UUID current=issue(o,0),overdue=issue(o,-180),later=issue(o,600);
  var other=authorized();UUID elsewhere=issue(other,0);
  var all=m.nurse();
  var w=m09(all).worklist(all,0,25,fx.now);
  var ids=worklistDoses(w);
  assertTrue(ids.containsAll(List.of(current.toString(),overdue.toString(),elsewhere.toString())),ids.toString());
  assertFalse(ids.contains(later.toString()),"beyond the early tolerance is not yet due");
  assertEquals(3L,w.get("total"));assertEquals(1L,w.get("overdue"));assertEquals(overdue.toString(),ids.get(0),"earliest first");
  administerFresh(all,current,o);
  assertEquals(2L,m09(all).worklist(all,0,25,fx.now).get("total"),"a recorded dose leaves the worklist");
  var scoped=new TrustedAccessContext(fx.tenant,fx.fac,UUID.randomUUID(),Set.of("medication:read"),Set.of(o.patient()));
  assertEquals(List.of(overdue.toString()),worklistDoses(m09(scoped).worklist(scoped,0,25,fx.now)),"only the caller's patients");
  var none=new TrustedAccessContext(fx.tenant,fx.fac,UUID.randomUUID(),Set.of("medication:read"),Set.of());
  assertEquals(0L,m09(none).worklist(none,0,25,fx.now).get("total"));
  var away=new TrustedAccessContext(fx.tenant,fx.fac2,UUID.randomUUID(),Set.of("medication:read","medication:facility"),Set.of());
  assertEquals(0L,m09(away).worklist(away,0,25,fx.now).get("total"),"RLS and the facility filter hide another facility");
  var noRead=fx.who(Set.of("medication:facility"));
  refused("permission_denied",()->m09(noRead).worklist(noRead,0,25,fx.now));
  var page=m09(all).worklist(all,1,1,fx.now);assertEquals(1,worklistDoses(page).size());assertEquals(2L,page.get("total"));
  // The row cap is applied in SQL, so recorded doses must be excluded there: otherwise a busy facility's oldest administered doses fill the cap and hide every dose now due.
  var third=authorized();UUID early=issue(third,-50),next=issue(third,-10);
  administerFresh(all,early,third);
  assertEquals(List.of(next),fx.inTx(all,c->adapter.dueInScope(c,all,Set.of(third.patient()),fx.now.plusSeconds(3600),1)).stream().map(DoseOrder::doseId).toList(),"recorded doses do not use up the limit");
 }

 @Test void portMapsTheContractFieldsOnTheCallersTransaction()throws Exception{
  ready();setup(false);highAlert=true;
  // a high-alert order needs an independent check of its exact version before authorization
  UUID p=fx.patient();m.assess(p);
  var in=new OrderInput(p,UUID.randomUUID(),entry,1,"routine",new Quantity(DOSE,UNITS,"U1"),new Coding(ROUTES,"R1"),new Coding("urn:synthetic:frequencies","F1"),false,null,new Quantity(new BigDecimal("10"),UNITS,"U1"),null,"Synthetic indication",null);
  UUID order=UUID.fromString((String)orders(prescriber).draft(prescriber,UUID.randomUUID(),in,fx.now).get("orderId"));
  var chk=fx.who(Set.of("medication:facility","medication:order:check","medication:read"));orders(chk).independentCheck(chk,UUID.randomUUID(),order,1,fx.now);
  var z=orders(prescriber).authorize(prescriber,UUID.randomUUID(),order,1,rev(p),null,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now);
  var o=new Authorized(order,((Long)z.get("version")).intValue(),p);UUID dose=issue(o,0);var a=m.nurse();
  List<DoseOrder> due=fx.inTx(a,c->adapter.dueDoses(c,a,p));
  assertEquals(1,due.size());var d=due.get(0);
  assertEquals(dose,d.doseId());assertEquals(ORDER_ACTIVE_NAME,d.orderStatus());assertEquals(o.version(),d.orderVersion());assertEquals(medication(),d.medication());assertEquals("1",d.medicationVersion());
  assertEquals(0,DOSE.compareTo(d.doseValue()));assertEquals(UNIT,d.unit());assertEquals(ROUTE,d.route());assertEquals(Set.of("HIGH_ALERT"),d.alertFlags());
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,p,o.version()),fx.now);
  assertTrue(ck.witnessRequired(),"the M09 witness policy reads M08's HIGH_ALERT token");
  var w=m.nurse();var att=m09(w).witness(w,UUID.randomUUID(),new WitnessInput(dose,p,"ADMINISTRATION",ck.checkId()),fx.now).attestationId();
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),give(dose,p,o.version(),ck,att),fx.now).outcome());
 }
 /** A dose given just before the death is a fact: recorded with its real time. Nothing is recorded after the death, nothing without a stated time, and nothing for an order that was on hold. */
 @SuppressWarnings("unchecked") @Test void aDoseGivenJustBeforeTheDeathIsRecorded()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();UUID p=o.patient();
  // Prescribed and given at fx.now, died 30 seconds later, written down after a minute: no dose is given before it is prescribed.
  var given=fx.now;var death=fx.now.plusSeconds(30);var later=fx.now.plusSeconds(60);
  int v=o.version()+1;
  // What stopForStay writes when the death is signed, then the mark.
  fx.inTx(prescriber,c->{
   exec(c,"INSERT INTO medication_order_versions SELECT (jsonb_populate_record(x,jsonb_build_object('version',?,'status','DISCONTINUED','command_id',gen_random_uuid(),'reason_code','PATIENT_DIED','recorded_at',clock_timestamp()))).* FROM medication_order_versions x WHERE order_id=? AND version=?",v,o.order(),o.version());
   exec(c,"UPDATE medication_orders SET current_version=?,status='DISCONTINUED' WHERE order_id=?",v,o.order());
   exec(c,"INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at) VALUES (?,?,?,1,'DECEASED','RECORDS',?,'Synthetic',?::timestamptz,?,now())",prescriber.tenantId(),prescriber.facilityId(),p,UUID.randomUUID(),death.toString(),prescriber.actorId());return null;});
  var row=(Map<String,Object>)((List<Object>)m09(a).administrationRecord(a,p,later).get("doses")).get(0);
  assertEquals("STOPPED",row.get("status"));assertEquals(false,row.get("late"));
  refused("order_not_active",()->m09(a).check(a,UUID.randomUUID(),check(dose,p,v),later));
  refused("order_not_active",()->m09(a).check(a,UUID.randomUUID(),stated(dose,p,v,given,false),later));
  refused("given_after_death",()->m09(a).check(a,UUID.randomUUID(),stated(dose,p,v,fx.now.plusSeconds(50),true),later));
  var ck=m09(a).check(a,UUID.randomUUID(),stated(dose,p,v,given,true),later);
  refused("order_not_active",()->m09(a).administer(a,UUID.randomUUID(),after(dose,p,v,ck,given.plusSeconds(5),"LATE"),later));   // another time than the one checked
  refused("late_entry_required",()->m09(a).administer(a,UUID.randomUUID(),after(dose,p,v,ck,given,"REALTIME"),later));
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),after(dose,p,v,ck,given,"LATE"),later).outcome());
  assertEquals(1L,records(dose));
 }
 private CheckInput stated(UUID dose,UUID patient,long version,java.time.Instant at,boolean already){return new CheckInput(dose,patient,version,"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",medication(),DOSE,UNIT,ROUTE,null,at,already);}
 private AdministerInput after(UUID dose,UUID patient,long version,DoseAdministrationJdbc.CheckResult ck,java.time.Instant at,String mode){return new AdministerInput(dose,patient,ck.checkId(),version,ck.safetyRevision(),medication(),DOSE,UNIT,ROUTE,SITE,at,null,mode,"LATE".equals(mode)?"SYNTHETIC_LATE":null,null);}
 private static final String ORDER_ACTIVE_NAME=DoseAdministrationPorts.ORDER_ACTIVE;

 @Test void aHoldOrResumeMakesM09StaleAndAHeldOrderIsRefused()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  var held=orders(prescriber).transition(prescriber,UUID.randomUUID(),o.order(),o.version(),"HOLD","SYNTH_REASON",fx.now,fx.now);
  int hv=((Long)held.get("version")).intValue();
  refused("stale_version",()->m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now));
  refused("order_not_active",()->m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),hv),fx.now));
  List<DoseOrder> due=fx.inTx(a,c->adapter.dueDoses(c,a,o.patient()));
  assertEquals("HELD",due.get(0).orderStatus(),"HELD passes through rather than mapping to ACTIVE");
  assertEquals(0L,records(dose));
 }

 @Test void crossFacilityAndWrongPatientNeverReachARecord()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);
  var other=m.nurse(fx.tenant,fx.fac2);
  assertEquals(Optional.empty(),fx.inTx(other,c->adapter.lockDose(c,other,dose)),"a dose outside the caller's facility is not in scope");
  var a=m.nurse();UUID p2=fx.patient();m.assess(p2);
  refused("wrong_patient",()->m09(a).check(a,UUID.randomUUID(),check(dose,p2,o.version()),fx.now));
  assertEquals(0L,records(dose));
 }

 @Test void m09CannotReadADoseUnlessM08IsAlsoAuthorized()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  for(var env:List.<Map<String,String>>of(Map.of(),Map.of("MEDICURIA_M08_ENABLED","true"),Map.of("MEDICURIA_M08_AUTHORIZATION_REF",AUTH))){
   var closed=new DoseAdministrationPorts(new MedicationDoseOrderAdapter(new ModuleGate("M08",env::get)),ports.bedside(),ports.formulary());
   var svc=new DoseAdministrationJdbc(fx.scoped(a),m.on,closed);
   refused("module_not_authorized",()->svc.check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now));
  }
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",dose));
 }

 @Test void wrongRoleRefusesOnBothSides()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);
  var readOnly=fx.who(Set.of("medication:read"));
  refused("permission_denied",()->doses(readOnly).issue(readOnly,UUID.randomUUID(),o.order(),o.version(),List.of(fx.now.plusSeconds(7200)),fx.now));
  refused("permission_denied",()->m09(readOnly).check(readOnly,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now));
  assertEquals(0L,records(dose));
 }

 @Test void concurrentAdministrationsOfAnIssuedDoseYieldExactlyOneRecord()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now);
  var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);List<Future<String>> out=new ArrayList<>();
  for(int i=0;i<8;i++)out.add(pool.submit(()->{go.await();try{m09(a).administer(a,UUID.randomUUID(),give(dose,o.patient(),o.version(),ck,null),fx.now);return "OK";}catch(SafetyRefused r){return r.code();}}));
  go.countDown();
  List<String> codes=new ArrayList<>();for(var f:out)codes.add(f.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1,codes.stream().filter("OK"::equals).count(),codes.toString());
  for(String c:codes)if(!c.equals("OK"))assertTrue(Set.of("dose_already_recorded","lock_timeout").contains(c),c);
  assertEquals(1L,records(dose));
 }

 /** M08's conservative rule, now applied by M09 too. This test used to assert that M09 still administered the second dose, which was the defect. Whether an administration should advance the revision at all stays an open clinical decision: docs/program/mega600/M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md, "Decision needed before enablement". */
 @Test void aRecordedDoseQueuesOrderReviewOnlyWhenTheRegistryListsTheM09Input()throws Exception{
  ready();setup(true);var o=authorized();UUID first=issue(o,0),second=issue(o,10);var a=m.nurse();long before=rev(o.patient());
  assertEquals("ADMINISTERED",administerFresh(a,first,o).outcome());
  assertTrue(rev(o.patient())>before,"the listed M09 input advanced the shared revision");
  refused("order_review_required",()->doses(prescriber).issue(prescriber,UUID.randomUUID(),o.order(),o.version(),List.of(fx.now.plusSeconds(7200)),fx.now));
  refused("order_review_required",()->administerFresh(a,second,o));
  assertEquals(0L,records(second),"an order M08 marks review-required gives no further dose");
 }
 /** What the dose handler does after each saved dose (AfterChange): the nurse has no medication:assess, the next dose is given and no doctor is needed. */
 @Test void afterTheAutomaticRecheckTheNextDoseIsGivenWithoutADoctor()throws Exception{
  ready();setup(true);var o=authorized();UUID first=issue(o,0),second=issue(o,10);var a=m.nurse();assertFalse(a.capabilities().contains("medication:assess"));
  administerFresh(a,first,o);refused("order_review_required",()->administerFresh(a,second,o));
  orders(a).recheckOthers(a,UUID.randomUUID(),o.patient(),null,fx.now);
  assertEquals("ADMINISTERED",administerFresh(a,second,o).outcome());
  orders(a).recheckOthers(a,UUID.randomUUID(),o.patient(),null,fx.now);
  assertNotNull(issue(o,20),"the doctor can issue the next doses too");
 }
 private void advanceRevision(UUID p)throws Exception{
  var a=fx.who(Set.of());
  fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,p);PatientSafetyState.advance(c,a,l,new PatientSafetyState.SafetyInputChange("M07",INPUT,"allergy_list",p,rev(p)+1,"NO_KNOWN_ALLERGIES",fx.now,"SYNTHETIC",UUID.randomUUID(),AUTH),null,fx.now);return null;});
 }
 private static long refusals(UUID p,String op)throws SQLException{return count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation=? AND outcome='REFUSED' AND detail_code='order_review_required'",p,op);}
 @Test void aReviewRequiredOrderIsRefusedAtCheckUntilAPassingReassessment()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  advanceRevision(o.patient());
  refused("order_review_required",()->m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now));
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",dose));
  assertEquals(1L,refusals(o.patient(),"medication.check"));
  orders(prescriber).reassess(prescriber,UUID.randomUUID(),o.order(),fx.now);
  assertEquals("ADMINISTERED",administerFresh(a,dose,o).outcome(),"a passing M08 reassessment reopens the order");
 }
 @Test void aReviewRequiredOrderIsRefusedAtAdministerAfterAValidCheck()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  var ck=m09(a).check(a,UUID.randomUUID(),check(dose,o.patient(),o.version()),fx.now);
  advanceRevision(o.patient());
  refused("order_review_required",()->m09(a).administer(a,UUID.randomUUID(),give(dose,o.patient(),o.version(),ck,null),fx.now));
  assertEquals(0L,records(dose));assertEquals(1L,refusals(o.patient(),"medication.administer"));
 }
 @Test void theAdapterExposesTheAssessedRevision()throws Exception{
  ready();setup(false);var o=authorized();UUID dose=issue(o,0);var a=m.nurse();
  assertEquals(rev(o.patient()),fx.inTx(a,c->adapter.dueDoses(c,a,o.patient())).get(0).assessedPostRevision());
  assertEquals(dose,fx.inTx(a,c->adapter.dueDoses(c,a,o.patient())).get(0).doseId());
 }
 @Test void withoutTheM09InputInTheRegistryARecordedDoseLeavesIssuanceOpen()throws Exception{
  ready();setup(false);var o=authorized();UUID first=issue(o,0);var a=m.nurse();
  assertEquals("ADMINISTERED",administerFresh(a,first,o).outcome());
  assertNotNull(issue(o,20));
 }
}
