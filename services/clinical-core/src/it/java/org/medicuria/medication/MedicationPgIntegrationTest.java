package org.medicuria.medication;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.allergy.AllergyModel.*;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.medication.MedicationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.medication.MedicationPgSupport.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * M08 (V060-V063, R060-R063) on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. Synthetic content only. Covers dark-by-default, empty configuration refusing, the snapshot guard,
 * recorded safetyRevision, the R01 allergy-versus-order race (100 pairs plus both forced serial orders), lifecycle, idempotency, direct-SQL bypass, IDOR, crash rollback, reconciliation and the release ticket (R02).
 */
final class MedicationPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final MedicationPgSupport s=new MedicationPgSupport();
 private static void refused(String code,Runnable r){var x=assertThrows(SafetyRefused.class,r::run);assertEquals(code,x.code());}
 private static String txSqlState(ThrowingRun r){try{r.run();return null;}catch(SQLException e){return e.getSQLState();}catch(Exception e){throw new AssertionError(e);}}
 private interface ThrowingRun{void run()throws Exception;}
 private UUID patient()throws Exception{return s.fx.patient();}
 private static long n(String sql,Object...a)throws Exception{return count(sql,a);}

 @Test void darkByDefaultAndEnablingNeedsBothFlagAndReference()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();
  for(var env:List.<Map<String,String>>of(Map.of(),Map.of("MEDICURIA_M08_ENABLED","true"),Map.of("MEDICURIA_M08_AUTHORIZATION_REF",AUTH),Map.of("MEDICURIA_M08_ENABLED","TRUE","MEDICURIA_M08_AUTHORIZATION_REF",AUTH),Map.of("MEDICURIA_M08_ENABLED","true","MEDICURIA_M08_AUTHORIZATION_REF","x"))){
   var gate=new ModuleGate("M08",env::get);var off=new MedicationJdbc(s.fx.scoped(a),gate,drugs(s),s.evaluator);var relOff=new MedicationRelease(s.fx.scoped(a),gate);UUID id=UUID.randomUUID();
   refused("module_not_authorized",()->off.draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()));
   refused("module_not_authorized",()->off.worklist(a,null));
   refused("module_not_authorized",()->off.authorize(a,UUID.randomUUID(),id,1,1,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
   refused("module_not_authorized",()->relOff.consume(a,UUID.randomUUID(),id,id,1,DIGEST,s.now()));
   refused("module_not_authorized",()->relOff.byDispense(a,id));
  }
  assertEquals(0,n("SELECT count(*) FROM medication_orders WHERE patient_id=?",p));
 }

 @Test void shippedConfigurationIsEmptyAndRefuses()throws Exception{
  ready();s.fx.base();var a=s.prescriber();UUID p=patient();
  assertEquals(0,n("SELECT count(*) FROM medication_governed_config WHERE tenant_id=?",s.fx.tenant));
  // shipped ports refuse
  var shipped=new MedicationJdbc(s.fx.scoped(a),s.on,MedicationPorts.REFUSING_DRUGS,MedicationPorts.REFUSING_EVALUATOR);
  refused("formulary_unavailable",()->shipped.draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()));
  // order exists, registry and package do not
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  refused("rule_package_unconfigured",()->s.svc(a).requestAssessment(a,UUID.randomUUID(),o,1,s.now()));
  s.activate(MedicationConfig.RULE_PACKAGE,rules());
  s.registryAndM07();s.assessAllergy(a,p);
  var noEngine=new MedicationJdbc(s.fx.scoped(a),s.on,drugs(s),MedicationPorts.REFUSING_EVALUATOR);
  refused("rule_evaluator_unconfigured",()->noEngine.requestAssessment(a,UUID.randomUUID(),o,1,s.now()));
  assertEquals(0,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=?",o));
 }

 /** Every permitted change of the review setting and of the governed configuration is in the audit once; a retry adds nothing. */
 @Test void changesOfSettingsAndConfigurationAreInTheAudit()throws Exception{
  ready();s.fx.base();var admin=s.fx.who(Set.of("medication:read","clinical:workflow_rules"));UUID cmd=UUID.randomUUID();
  assertEquals(false,s.svc(admin).changeReviewSettings(admin,cmd,0L,true,48,"WARD_PRACTICE",s.now()).get("replay"));
  assertEquals(true,s.svc(admin).changeReviewSettings(admin,cmd,0L,true,48,"WARD_PRACTICE",s.now()).get("replay"));
  assertEquals(1,n("SELECT count(*) FROM safety_command_audit WHERE command_id=? AND actor_id=? AND module='M08' AND operation='medication.review_setting.change' AND outcome='OK' AND detail_code='ward_practice'",cmd,admin.actorId()));
  var maker=s.fx.who(CAPS);var checker=s.fx.who(CAPS);
  int v=((Long)s.svc(maker).proposeConfig(maker,MedicationConfig.RULE_PACKAGE,rules(),"SYNTHETIC-EVIDENCE-0001",s.now()).get("version")).intValue();
  s.svc(checker).approveConfig(checker,MedicationConfig.RULE_PACKAGE,v,s.now());s.svc(checker).retireConfig(checker,MedicationConfig.RULE_PACKAGE,v,s.now());
  String row="SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation=? AND outcome='OK' AND detail_code=?",kind=MedicationConfig.RULE_PACKAGE.toLowerCase(Locale.ROOT);
  assertEquals(1,n(row,s.fx.tenant,maker.actorId(),"medication.config.propose",kind));
  for(String step:List.of("approve","retire"))assertEquals(1,n(row,s.fx.tenant,checker.actorId(),"medication.config."+step,kind),step);
 }

 @Test void configurationIsMakerCheckerAndValidated()throws Exception{
  ready();s.fx.base();var a=s.fx.who(CAPS);
  int v=s.fx.inTx(a,c->MedicationConfig.propose(c,a,MedicationConfig.RULE_PACKAGE,rules(),"SYNTHETIC-EVIDENCE-0001",AUTH,s.now()));
  refused("maker_checker_violation",()->{try{s.fx.inTx(a,c->{MedicationConfig.approve(c,a,MedicationConfig.RULE_PACKAGE,v,s.now());return null;});}catch(RuntimeException e){throw e;}catch(Exception e){throw new AssertionError(e);}});
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{exec(c,"UPDATE medication_governed_config SET status='ACTIVE',approved_by=?,approved_at=now() WHERE tenant_id=?",a.actorId(),s.fx.tenant);return null;})),"database refuses a self-approval");
  refused("invalid_config",()->MedicationConfig.validate(MedicationConfig.RULE_PACKAGE,SafetyJson.parseObject("{\"requiredInputIds\":[],\"rules\":[{}],\"overrideReasonCodes\":[]}")));
  refused("invalid_config",()->MedicationConfig.validate(MedicationConfig.RULE_PACKAGE,SafetyJson.parseObject("{\"requiredInputIds\":[\"m07.allergy_status\"],\"rules\":[],\"overrideReasonCodes\":[]}")));
  refused("invalid_config",()->MedicationConfig.validate(MedicationConfig.RELEASE_POLICY,SafetyJson.parseObject("{\"ticketTtlSeconds\":0}")));
 }

 /** The hospital's own choice for one rule, in one facility: two administrators, because switching off a second-person rule takes both. */
 private void onePersonAllowed(UUID facility,String rule)throws Exception{
  for(var admin:List.of(s.fx.who(s.fx.tenant,facility,Set.of("clinical:workflow_rules")),s.fx.who(s.fx.tenant,facility,Set.of("clinical:workflow_rules"))))try(Connection c=s.fx.scoped(admin).open()){
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),rule,null,false,"STAFFING",s.now());c.commit();}
 }

 /** Rule medication.lists_second_person (V1541): on until the hospital chooses; off, one person proposes and approves, and the row and the audit say so. */
 @Test void onePersonMayApproveAListOnlyWhenTheHospitalAllowsIt()throws Exception{
  ready();s.fx.base();var me=s.fx.who(CAPS);String kind=MedicationConfig.RULE_PACKAGE;
  int v=((Long)s.svc(me).proposeConfig(me,kind,rules(),"SYNTHETIC-EVIDENCE-0001",s.now()).get("version")).intValue();
  String forged="UPDATE medication_governed_config SET status='ACTIVE',approved_by=proposed_by,approved_at=now(),single_person_allowed=true WHERE tenant_id=?";
  // While the rule is on the database refuses it too, even when the writer claims the stamp.
  assertEquals("23514",txSqlState(()->{try(Connection c=admin()){exec(c,forged,s.fx.tenant);}}));
  // The list belongs to the institution, the rule to the facility of the approver: the choice of another facility changes nothing here.
  onePersonAllowed(s.fx.fac2,"medication.lists_second_person");
  refused("maker_checker_violation",()->s.svc(me).approveConfig(me,kind,v,s.now()));
  onePersonAllowed(s.fx.fac,"medication.lists_second_person");
  // A writer that names no facility never gets the stamp.
  assertEquals("23514",txSqlState(()->{try(Connection c=admin()){exec(c,forged,s.fx.tenant);}}));
  s.svc(me).approveConfig(me,kind,v,s.now());
  assertEquals(1,n("SELECT count(*) FROM medication_governed_config WHERE tenant_id=? AND status='ACTIVE' AND approved_by=proposed_by AND single_person_allowed",s.fx.tenant));
  assertEquals(1,n("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='medication.config.one_person'",s.fx.tenant,me.actorId()));
 }

 /** The approver reads the pairs of the list that waits; a reader without a configuration right does not, and the list in force keeps its own read. */
 @Test void theWaitingInteractionListIsReadByItsApprover()throws Exception{
  ready();s.fx.base();var maker=s.fx.who(CAPS);var checker=s.fx.who(CAPS);var reader=s.fx.who(Set.of("medication:read"));String kind=MedicationInteractions.KIND;
  var content=SafetyJson.parseObject("{\"pairs\":[{\"a\":[\""+UUID.randomUUID()+"\"],\"b\":[\""+UUID.randomUUID()+"\"],\"severity\":\"MAJOR\",\"code\":\"SYNTH_PAIR\",\"action\":\"BLOCK\"}],\"overrideReasonCodes\":[]}");
  int v=s.fx.inTx(maker,c->MedicationConfig.propose(c,maker,kind,content,"SYNTHETIC-EVIDENCE-0001",AUTH,s.now()));
  var waiting=s.fx.inTx(checker,c->MedicationConfig.list(c,checker)).getFirst();
  assertEquals("DRAFT",waiting.get("status"));assertEquals(false,waiting.get("proposedByMe"));assertEquals(content,waiting.get("payload"));
  assertEquals(true,s.fx.inTx(maker,c->MedicationConfig.list(c,maker)).getFirst().get("proposedByMe"));
  assertFalse(s.fx.inTx(reader,c->MedicationConfig.list(c,reader)).getFirst().containsKey("payload"));
  s.fx.inTx(checker,c->{MedicationConfig.approve(c,checker,kind,v,s.now());return null;});
  assertFalse(s.fx.inTx(checker,c->MedicationConfig.list(c,checker)).getFirst().containsKey("payload"),"the list in force has its own read");
 }

 /** n synthetic pairs, each with a code of the longest length. */
 private static Map<String,Object> pairs(int n){
  List<Object> out=new ArrayList<>();
  for(int i=0;i<n;i++)out.add(new LinkedHashMap<>(Map.of("a",List.of(UUID.randomUUID().toString()),"b",List.of(UUID.randomUUID().toString()),"severity","CONTRAINDICATED","code","SYNTH_"+"X".repeat(58),"action","OVERRIDE_REQUIRED")));
  return new LinkedHashMap<>(Map.of("pairs",out,"overrideReasonCodes",List.of()));
 }
 @Test void aListOfFiveThousandPairsIsProposedReadApprovedAndScreened()throws Exception{
  ready();s.fx.base();var maker=s.fx.who(CAPS);var checker=s.fx.who(CAPS);String kind=MedicationInteractions.KIND;var content=pairs(5000);
  int first=s.fx.inTx(maker,c->MedicationConfig.propose(c,maker,kind,content,"SYNTHETIC-EVIDENCE-0001",AUTH,s.now()));
  int v=s.fx.inTx(maker,c->MedicationConfig.propose(c,maker,kind,content,"SYNTHETIC-EVIDENCE-0001",AUTH,s.now()));
  var waiting=s.fx.inTx(checker,c->MedicationConfig.list(c,checker));
  assertEquals((long)v,waiting.get(0).get("version"));assertEquals(content,waiting.get(0).get("payload"));
  assertEquals((long)first,waiting.get(1).get("version"));assertFalse(waiting.get(1).containsKey("payload"),"two long lists do not fit in one answer");
  s.fx.inTx(checker,c->{MedicationConfig.approve(c,checker,kind,v,s.now());return null;});
  assertEquals(5000,s.fx.inTx(checker,c->MedicationInteractions.active(c,checker.tenantId())).orElseThrow().pairs().size());
  assertEquals("invalid_config",assertThrows(SafetyRefused.class,()->s.fx.inTx(maker,c->MedicationConfig.propose(c,maker,kind,pairs(5001),"SYNTHETIC-EVIDENCE-0001",AUTH,s.now()))).code());
 }
 @Test void aVersionThatCannotBeReadBackIsNotKept()throws Exception{
  ready();s.fx.base();var maker=s.fx.who(CAPS);
  // The rules of a package are opaque: more items than the reader takes pass the shape check, and only the read-back refuses them.
  List<Object> rules=new ArrayList<>();for(int i=0;i<300;i++)rules.add(Map.of("id","r"+i));
  Map<String,Object> tooMany=Map.of("requiredInputIds",List.of(REQUIRED),"rules",rules,"overrideReasonCodes",List.of());
  assertEquals("config_not_readable",assertThrows(SafetyRefused.class,()->s.fx.inTx(maker,c->MedicationConfig.propose(c,maker,MedicationConfig.RULE_PACKAGE,tooMany,"SYNTHETIC-EVIDENCE-0001",AUTH,s.now()))).code());
  assertTrue(s.fx.inTx(maker,c->MedicationConfig.list(c,maker)).isEmpty());
 }

 @Test void incompleteSnapshotRoutesToReviewAndCannotBeAuthorized()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  long r=rev(p);
  var z=s.svc(a).requestAssessment(a,UUID.randomUUID(),o,1,s.now());
  assertEquals("INPUTS_INCOMPLETE",z.get("outcome"));assertEquals(List.of(REQUIRED),z.get("missingInputIds"));assertEquals(r,z.get("safetyRevision"));
  refused("safety_inputs_incomplete",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));
  assertEquals(1,n("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND module='M08' AND operation='medication.authorize' AND outcome='REFUSED' AND detail_code='safety_inputs_incomplete'",p));
 }

 /** V1640 (owner, 28 December 2026): the database stamps who supplies an order. A ward order comes from the stock of the department and says so in its event, so the pharmacy feed leaves it out; a take-home order and an order without a bed stay with the pharmacy. */
 @Test void aWardOrderIsSuppliedFromDepartmentStockAndTheOthersByThePharmacy()throws Exception{
  ready();s.configured();var a=s.prescriber();
  UUID ward=id(s.svc(a).draft(a,UUID.randomUUID(),input(patient(),UUID.randomUUID()),"INPATIENT",s.now()),"orderId");
  UUID home=id(s.svc(a).draft(a,UUID.randomUUID(),input(patient(),UUID.randomUUID()),"DISCHARGE",s.now()),"orderId");
  UUID plain=id(s.svc(a).draft(a,UUID.randomUUID(),input(patient(),UUID.randomUUID()),s.now()),"orderId");
  String source="SELECT supply_source FROM medication_orders WHERE order_id=?",told="SELECT payload->>'supplySource' FROM clinical_outbox WHERE aggregate_id=? AND aggregate_type='medication_order' AND aggregate_revision=1";
  assertEquals("DEPARTMENT_STOCK",str(source,ward));assertEquals("DEPARTMENT_STOCK",str(told,ward));
  for(UUID o:List.of(home,plain)){assertEquals("PHARMACY",str(source,o));assertEquals("PHARMACY",str(told,o));}
 }

 @Test void authorizeRecordsRevisionAndInputVersionsAndAdvances()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  long r=rev(p);var z=s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());
  assertEquals("AUTHORIZED",z.get("status"));assertEquals(r,z.get("safetyRevision"));assertEquals(r+1,z.get("postRevision"));assertEquals(r+1,rev(p));
  assertEquals(r,n("SELECT safety_revision FROM medication_safety_assessments WHERE order_id=? AND kind='AUTHORIZE'",o));
  assertEquals(AUTH,str("SELECT authorization_ref FROM medication_safety_assessments WHERE order_id=?",o));
  assertTrue(str("SELECT input_versions::text FROM medication_safety_assessments WHERE order_id=?",o).contains(REQUIRED));
  assertEquals(1,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND aggregate_type='medication_order' AND aggregate_revision=2",o));
  assertEquals(1,n("SELECT count(*) FROM safety_revision_log WHERE patient_id=? AND writer_module='M08' AND safety_revision=?",p,r+1));
  assertNull(SafetyAudit.firstBreak(admin(),s.fx.tenant,s.fx.fac,p));
  var d=s.svc(a).detail(seeing(a,p),o);
  @SuppressWarnings("unchecked") var fhir=(Map<String,Object>)d.get("fhir");
  assertEquals("MedicationRequest",fhir.get("resourceType"));assertEquals("active",fhir.get("status"));assertEquals("order",fhir.get("intent"));
  @SuppressWarnings("unchecked") var med=(Map<String,Object>)fhir.get("medicationReference");assertTrue(((String)med.get("reference")).startsWith("urn:medicuria:m30:formulary-entry/"));
  String rendered=SafetyJson.render(fhir);assertTrue(rendered.contains("\"value\":1.5"),"FHIR Quantity.value is a JSON number with its exact digits: "+rendered);
  assertNull(d.get("administrations"),"M09 absent is null, never an empty list");assertFalse((Boolean)d.get("reviewRequired"));
 }

 @Test void staleBasisRevisionRefuses()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  long seen=rev(p);
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("S9"),s.now());
  refused("stale_revision",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,seen,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  refused("stale_version",()->s.svc(a).authorize(a,UUID.randomUUID(),o,9,rev0(p),null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
 }
 private static long rev0(UUID p){try{return rev(p);}catch(Exception e){throw new AssertionError(e);}}
 private static Entry allergy(String code){return new Entry("allergy",null,"high","confirmed","active",SUBSTANCES,code,null,"Synthetic "+code,null,List.of(new Reaction(MANIFESTATIONS,"R1","Synthetic reaction","moderate")),null,"PATIENT",null,null);}

 @Test void rejectAndReviewAndOverride()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);
  s.verdict=Verdict.REJECT;refused("rule_rejected",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,"SYNTH_OVERRIDE",MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  s.verdict=Verdict.REVIEW_REQUIRED;refused("review_required",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  refused("permission_denied",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,"SYNTH_OVERRIDE",MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  var over=s.fx.who(union(CAPS,Set.of("medication:override")));
  refused("override_not_permitted",()->s.svc(over).authorize(over,UUID.randomUUID(),o,1,r,"SYNTH_UNKNOWN",MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  s.overridable=false;refused("override_not_permitted",()->s.svc(over).authorize(over,UUID.randomUUID(),o,1,r,"SYNTH_OVERRIDE",MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  s.overridable=true;var z=s.svc(over).authorize(over,UUID.randomUUID(),o,1,r,"SYNTH_OVERRIDE",MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());assertEquals("OVERRIDDEN",z.get("outcome"));
  assertEquals("SYNTH_OVERRIDE",str("SELECT override_reason_code FROM medication_safety_assessments WHERE order_id=?",o));
 }

 /** V1219: by default the prescriber signs a high-alert medicine alone; the automatic checks still ran. */
 @Test void highAlertIsSignedByThePrescriberAloneByDefault()throws Exception{
  ready();s.configured();s.highAlert=true;var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  assertEquals("AUTHORIZED",s.svc(a).authorize(a,UUID.randomUUID(),o,1,rev(p),null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()).get("status"));
 }

 @Test void highAlertNeedsAnIndependentCheckOfThatExactVersion()throws Exception{
  ready();s.configured();s.highAlert=true;var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID enc=UUID.randomUUID();
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,enc),s.now()),"orderId");long r=rev(p);
  // V1219: the second check of a high-alert medicine is asked for only where the hospital switched the rule on.
  var admin=s.fx.who(Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
  s.fx.inTx(admin,c->org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),"medication.high_alert_second_check",0L,true,"HOSPITAL_POLICY",s.now()));
  refused("independent_check_required",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  var chk=s.fx.who(Set.of("medication:facility","medication:order:check","medication:read"));
  var selfDouble=s.fx.who(union(CAPS,Set.of("medication:order:check")));
  refused("maker_checker_violation",()->new MedicationJdbc(s.fx.scoped(a),s.on,drugs(s),s.evaluator).independentCheck(new TrustedAccessContext(a.tenantId(),a.facilityId(),a.actorId(),selfDouble.capabilities(),Set.of()),UUID.randomUUID(),o,1,s.now()));
  s.svc(chk).independentCheck(chk,UUID.randomUUID(),o,1,s.now());
  s.svc(a).revise(a,UUID.randomUUID(),o,1,input(p,enc),s.now());
  refused("independent_check_required",()->s.svc(a).authorize(a,UUID.randomUUID(),o,2,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  s.svc(chk).independentCheck(chk,UUID.randomUUID(),o,2,s.now());
  assertEquals("AUTHORIZED",s.svc(a).authorize(a,UUID.randomUUID(),o,2,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()).get("status"));
 }

 @Test void lifecycleIsEnforcedAndCancelOfADraftAdvancesNothing()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  UUID d=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long before=rev(p);
  refused("illegal_state",()->s.svc(a).transition(a,UUID.randomUUID(),d,1,"HOLD","SYNTH_REASON",s.now(),s.now()));
  refused("reason_required",()->s.svc(a).transition(a,UUID.randomUUID(),d,1,"CANCEL",null,s.now(),s.now()));
  assertEquals("CANCELLED",s.svc(a).transition(a,UUID.randomUUID(),d,1,"CANCEL","SYNTH_REASON",s.now(),s.now()).get("status"));
  assertEquals(before,rev(p));
  refused("illegal_state",()->s.svc(a).transition(a,UUID.randomUUID(),d,2,"CANCEL","SYNTH_REASON",s.now(),s.now()));
  var au=s.authorized(a,p);
  var held=s.svc(a).transition(a,UUID.randomUUID(),au.order(),au.version(),"HOLD","SYNTH_REASON",s.now(),s.now());assertEquals("HELD",held.get("status"));
  refused("illegal_state",()->s.svc(a).authorize(a,UUID.randomUUID(),d,2,rev0(p),null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  assertEquals("AUTHORIZED",s.svc(a).authorize(a,UUID.randomUUID(),au.order(),ver(held),rev(p),null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()).get("status"),"resume needs a fresh assessment at the current revision");
  assertEquals("COMPLETED",s.svc(a).transition(a,UUID.randomUUID(),au.order(),ver(held)+1,"COMPLETE","SYNTH_REASON",s.now(),s.now()).get("status"));
 }

 @Test void replayReturnsTheOriginalAndADifferentRequestConflicts()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID c=UUID.randomUUID(),enc=UUID.randomUUID();var in=input(p,enc);
  var one=s.svc(a).draft(a,c,in,s.now());var two=s.svc(a).draft(a,c,in,s.now());
  assertEquals(one.get("orderId"),two.get("orderId"));assertEquals(true,two.get("replay"));assertEquals(1,n("SELECT count(*) FROM medication_orders WHERE patient_id=?",p));
  refused("command_id_reused",()->s.svc(a).draft(a,c,input(p,enc),s.now()));
  UUID o=id(one,"orderId");long r=rev(p);UUID cmd=UUID.randomUUID();
  s.svc(a).authorize(a,cmd,o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());long after=rev(p);
  assertEquals(true,s.svc(a).authorize(a,cmd,o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()).get("replay"));assertEquals(after,rev(p),"no second revision");
 }

 @Test void reassessmentQueueIsDrivenByTheRevisionAndClearsOnlyOnPass()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);
  assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).isEmpty());
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("S2"),s.now());
  var q=s.svc(a).reassessmentQueue(seeing(a,p));assertEquals(1,q.size());assertEquals(au.order().toString(),q.get(0).get("orderId"));assertTrue(SafetyJson.render(q.get(0).get("changedInputs")).contains(REQUIRED));
  s.verdict=Verdict.REVIEW_REQUIRED;s.svc(a).reassess(a,UUID.randomUUID(),au.order(),s.now());assertEquals(1,s.svc(a).reassessmentQueue(seeing(a,p)).size(),"only PASS clears");
  s.verdict=Verdict.PASS;var z=s.svc(a).reassess(a,UUID.randomUUID(),au.order(),s.now());assertEquals("PASS",z.get("outcome"));assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).isEmpty());
  refused("not_review_required",()->s.svc(a).reassess(a,UUID.randomUUID(),au.order(),s.now()));
 }

 @Test void theDatabaseRefusesBypassesEvenForTheRuntimeRole()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");var au=s.authorized(a,p);
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{exec(c,"UPDATE medication_orders SET status='AUTHORIZED',current_version=2,authorized_by=?,assessed_post_revision=99 WHERE order_id=?",a.actorId(),o);return null;})),"no authorization without an assessment at the current revision");
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{exec(c,"UPDATE medication_orders SET status='DRAFT' WHERE order_id=?",au.order());return null;})),"no backward transition");
  assertEquals("42501",txSqlState(()->s.fx.inTx(a,c->{exec(c,"UPDATE medication_order_versions SET dose_value=99 WHERE order_id=?",o);return null;})),"versions have no update grant");
  assertEquals("42501",txSqlState(()->s.fx.inTx(a,c->{exec(c,"DELETE FROM medication_orders WHERE order_id=?",o);return null;})),"no delete grant");
  assertEquals("42501",txSqlState(()->s.fx.inTx(a,c->{exec(c,"UPDATE medication_orders SET patient_id=? WHERE order_id=?",UUID.randomUUID(),o);return null;})),"identity columns have no update grant");
  assertEquals("42501",txSqlState(()->s.fx.inTx(a,c->{exec(c,"INSERT INTO medication_independent_checks (tenant_id,facility_id,order_id,order_version,checked_by,command_id,checked_at,authorization_ref) VALUES (?,?,?,1,?,?,now(),?)",s.fx.tenant,s.fx.fac,o,UUID.randomUUID(),UUID.randomUUID(),AUTH);return null;})),"a check cannot be written in another name");
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{exec(c,"INSERT INTO medication_independent_checks (tenant_id,facility_id,order_id,order_version,checked_by,command_id,checked_at,authorization_ref) VALUES (?,?,?,1,?,?,now(),?)",s.fx.tenant,s.fx.fac,o,a.actorId(),UUID.randomUUID(),AUTH);return null;})),"the prescriber cannot check their own order in the database");
  try(Connection c=runtime();PreparedStatement st=c.prepareStatement("SELECT count(*) FROM medication_orders")){try(ResultSet r=st.executeQuery()){r.next();assertEquals(0,r.getLong(1),"no scope, no rows");}}
 }

 @Test void crossFacilityAndWrongRoleAndForgedPatient()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);
  var other=s.fx.who(s.fx.tenant,s.fx.fac2,union(CAPS,M07_CAPS));var tenant2=s.fx.who(s.fx.tenant2,s.fx.fac3,union(CAPS,M07_CAPS));
  refused("not_found",()->s.svc(other).detail(seeing(other,p),au.order()));refused("not_found",()->s.svc(tenant2).detail(seeing(tenant2,p),au.order()));
  refused("not_found",()->s.svc(other).transition(other,UUID.randomUUID(),au.order(),au.version(),"HOLD","SYNTH_REASON",s.now(),s.now()));
  assertTrue(s.svc(other).worklist(seeing(other,p),null).isEmpty());
  refused("not_found",()->s.svc(other).draft(other,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()));
  var reader=s.fx.who(Set.of("medication:read"));
  refused("permission_denied",()->s.svc(reader).transition(reader,UUID.randomUUID(),au.order(),au.version(),"HOLD","SYNTH_REASON",s.now(),s.now()));
  refused("permission_denied",()->s.rel(reader).issue(reader,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("1"),s.now()));
  UUID q=patient();
  refused("not_found",()->s.rel(s.pharmacy()).issue(s.pharmacy(),UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),q,DIGEST,unit("1"),s.now()));
 }

 @Test void crashBeforeCommitLeavesNothing()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);
  var crash=s.svc(crashing(s.fx.scoped(a)));
  assertThrows(SafetyRefused.class,()->crash.authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  assertEquals(r,rev(p));assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));
  assertEquals(0,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=?",o));
  assertEquals(1,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND aggregate_type='medication_order'",o),"only the draft event");
 }

 // ------------------------------------------------------------------------------------------------ allergies read before signing (V1211)
 /** What a prescriber who read the patient's allergies sends: nothing when none is recorded. */
 private String allergiesRead(TrustedAccessContext a,UUID p){var m=s.svc(a).allergyCheck(a,p);return ((List<?>)m.get("allergies")).isEmpty()?null:(String)m.get("allergyListDigest");}
 @Test @SuppressWarnings("unchecked") void aRecordedAllergyIsReadInWordsBeforeSigningAndTheReadingIsKept()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  var none=s.svc(a).allergyCheck(a,p);assertEquals(List.of(),none.get("allergies"));assertEquals(false,none.get("confirmationRequired"));
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("W1"),s.now());
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);
  var seen=s.svc(a).allergyCheck(a,p);assertEquals(true,seen.get("confirmationRequired"));
  assertEquals("Synthetic W1",((List<Map<String,Object>>)seen.get("allergies")).get(0).get("substance"));String digest=(String)seen.get("allergyListDigest");
  // the coded allergy gives no finding of its own: without the reading nothing would have been said
  refused("allergies_not_acknowledged",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
  refused("allergies_changed",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,"b".repeat(64),s.now()));
  refused("invalid_request",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,"yes",s.now()));
  assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));assertEquals(0,n("SELECT count(*) FROM medication_allergy_readings WHERE order_id=?",o));
  UUID cmd=UUID.randomUUID();
  assertEquals("AUTHORIZED",s.svc(a).authorize(a,cmd,o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,digest,s.now()).get("status"));
  assertEquals(true,s.svc(a).authorize(a,cmd,o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,digest,s.now()).get("replay"));
  assertEquals(1,n("SELECT count(*) FROM medication_allergy_readings WHERE order_id=?",o),"a repeated command keeps one reading");
  var kept=(Map<String,Object>)s.svc(a).detail(seeing(a,p),o).get("allergiesRead");
  assertEquals(true,kept.get("confirmed"));assertEquals(true,kept.get("confirmationRequired"));assertEquals(2L,kept.get("orderVersion"));assertEquals(a.actorId().toString(),kept.get("readBy"));
  assertEquals("Synthetic W1",((List<Map<String,Object>>)kept.get("allergies")).get(0).get("substance"));
 }
 /** V1357: a medicine that matches a recorded allergy by name asks the same prescriber for a reason, keeps it, and never asks a second person. */
 @Test @SuppressWarnings("unchecked") void aMedicineThatMatchesARecordedAllergyAsksTheDoctorForAReason()throws Exception{
  ready();s.configured();s.drugName="Amoxicillin 500 mg capsule";var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("PENICILLIN"),s.now());
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);String read=allergiesRead(a,p);
  var seen=s.svc(a).detail(seeing(a,p),o);assertEquals(true,seen.get("allergyMatchReasonRequired"));
  assertEquals("SAME_FAMILY",((List<Map<String,Object>>)seen.get("allergyMatches")).get(0).get("kind"));
  refused("allergy_match_reason_required",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,read,s.now()));
  assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));
  s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,read,null,"Tolerated in 2025",s.now());
  assertEquals("AUTHORIZED",str("SELECT status FROM medication_orders WHERE order_id=?",o));
  var kept=(Map<String,Object>)s.svc(a).detail(seeing(a,p),o).get("allergiesRead");
  assertEquals("Tolerated in 2025",kept.get("matchReason"));assertEquals(1,((List<?>)kept.get("matchedAllergies")).size());
 }
 /** V1390: an allergy recorded after the signing is compared again at a reassessment by hand; without the reason the order is not cleared. */
 @Test void aReassessmentComparesTheMedicineWithANewAllergy()throws Exception{
  ready();s.configured();s.drugName="Amoxicillin 500 mg capsule";var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("PENICILLIN"),s.now());
  refused("allergy_match_reason_required",()->s.svc(a).reassess(a,UUID.randomUUID(),x,s.now()));
  assertEquals(1,s.svc(a).reassessmentQueue(seeing(a,p)).size(),"the order stays with the doctor");
  assertEquals("PASS",s.svc(a).reassess(a,UUID.randomUUID(),x,"Tolerated in 2025",s.now()).get("outcome"));
  assertEquals(1,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=? AND kind='REASSESS' AND outcome='PASS' AND allergy_match_reason='Tolerated in 2025' AND jsonb_array_length(matched_allergies)=1",x));
  assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).isEmpty());
 }
 /** An empty list is not "no allergy": a patient nobody asked needs one tick by the same prescriber, and the database holds it (V1217). */
 @Test void allergiesNeverAssessedAreSaidAndNeedOneTick()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient(),o=UUID.randomUUID();
  var seen=s.svc(a).allergyCheck(a,p);
  assertEquals(List.of(),seen.get("allergies"));assertEquals("NOT_ASSESSED",seen.get("allergyStatus"));assertEquals(true,seen.get("confirmationRequired"));
  assertEquals(false,seen.get("statusMustBeRecorded"),"the prescriber may go on by default");
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{neverAssessed(c,a,o,p,false);return null;})),"no signing without the tick");
  s.fx.inTx(a,c->{neverAssessed(c,a,o,p,true);return null;});
  assertEquals(1,n("SELECT count(*) FROM medication_allergy_readings WHERE order_id=? AND confirmed AND allergy_status='NOT_ASSESSED'",o));
  s.assessAllergy(a,p);
  var known=s.svc(a).allergyCheck(a,p);
  assertEquals("NO_KNOWN_ALLERGIES",known.get("allergyStatus"));assertEquals(false,known.get("confirmationRequired"));assertEquals(false,known.get("statusMustBeRecorded"));
 }
 /** Safety information that cannot be known never blocks care: the same prescriber names it, it is kept, and it does not come back at the next step (V1217). */
 @Test void whatCannotBeKnownIsNamedByTheSamePrescriberAndKept()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);
  var asked=s.svc(a).requestAssessment(a,UUID.randomUUID(),o,1,s.now());
  assertEquals(List.of(REQUIRED),asked.get("unknownInputs"));assertEquals(true,asked.get("doctorMayProceed"));
  refused("safety_inputs_incomplete",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,null,List.of("m06.something_else"),s.now()));
  String read=(String)s.svc(a).allergyCheck(a,p).get("allergyListDigest");
  s.verdict=Verdict.REJECT;refused("rule_rejected",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,read,List.of(REQUIRED),s.now()));
  s.verdict=Verdict.PASS;
  assertEquals("AUTHORIZED",s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,read,s.now()).get("status"),"one tick is enough");
  assertEquals(1,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=? AND kind='AUTHORIZE' AND outcome='PASS' AND NOT snapshot_complete AND unknown_inputs_allowed AND accepted_unknown_inputs=missing_input_ids",o));
  second(a,p,o);
  assertEquals(1,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=? AND kind='REASSESS' AND outcome='PASS' AND accepted_unknown_inputs=missing_input_ids",o),"the same gap does not stop the order again");
 }
 /** Another prescription of the same patient moves the safety data on, so the first order is assessed again. */
 private UUID second(TrustedAccessContext a,UUID p,UUID first)throws Exception{
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  s.svc(a).authorize(a,UUID.randomUUID(),o,1,rev(p),null,MedicationInteractions.ACK_NOT_CONFIGURED,null,(String)s.svc(a).allergyCheck(a,p).get("allergyListDigest"),s.now());
  return first;
 }
 private UUID signed(TrustedAccessContext a,UUID p,String override)throws Exception{
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  int v=ver(s.svc(a).authorize(a,UUID.randomUUID(),o,1,rev(p),override,MedicationInteractions.ACK_NOT_CONFIGURED,null,(String)s.svc(a).allergyCheck(a,p).get("allergyListDigest"),s.now()));
  var ph=s.pharmacy();s.svc(ph).reviewInteractions(ph,UUID.randomUUID(),o,v,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());
  return o;
 }
 private Issued ticket(UUID o,UUID p,String quantity)throws Exception{
  var ph=s.pharmacy();UUID d=UUID.randomUUID();
  return new Issued(p,new Authorized(o,2,rev(p)),id(s.rel(ph).issue(ph,UUID.randomUUID(),o,d,2,p,DIGEST,unit(quantity),s.now()),"ticketId"),d);
 }
 /** Final audit P1: signing the next medicine must not stop the earlier ones at the pharmacy or on the ward. */
 @Test void threeMedicinesSignedOneAfterTheOtherAreAllReleased()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  UUID x=signed(a,p,null),y=signed(a,p,null),z=signed(a,p,null);
  assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).isEmpty());
  assertEquals(1,doseIds(s,a,x).size(),"the ward's dose gate is open too");
  for(UUID o:List.of(x,y,z))assertEquals("AUTHORIZED_FOR_HANDOVER",consume(ticket(o,p,"1"),UUID.randomUUID(),s.now()).get("decision"));
 }
 private static List<?> doseIds(MedicationPgSupport s,TrustedAccessContext a,UUID o){
  return (List<?>)new MedicationDoses(s.fx.scoped(a),s.on).issue(a,UUID.randomUUID(),o,2,List.of(s.now().plusSeconds(3600)),s.now()).get("doses");
 }
 @Test void aPartlyDispensedOrderKeepsWhatWasGivenAndItsRestIsReleased()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  var first=ticket(x,p,"4");consume(first,UUID.randomUUID(),s.now());var ph=s.pharmacy();
  s.rel(ph).confirmHandover(ph,UUID.randomUUID(),first.ticket(),first.dispense(),ph.actorId(),s.now(),unit("4"),s.now());
  signed(a,p,null);
  assertEquals(0,n("SELECT count(*) FROM medication_release_stops WHERE order_id=?",x),"nothing is raised for what was handed over");
  refused("release_quantity_exceeded",()->{try{ticket(x,p,"7");}catch(SafetyRefused r){throw r;}catch(Exception e){throw new AssertionError(e);}});
  assertEquals("AUTHORIZED_FOR_HANDOVER",consume(ticket(x,p,"6"),UUID.randomUUID(),s.now()).get("decision"));
 }
 @Test void aReasonIsCarriedForwardOnlyForTheSameFindings()throws Exception{
  ready();s.configured();var a=s.fx.who(union(union(CAPS,M07_CAPS),Set.of("medication:override")));UUID p=patient();s.assessAllergy(a,p);s.verdict=Verdict.REVIEW_REQUIRED;
  UUID x=signed(a,p,"SYNTH_OVERRIDE"),y=signed(a,p,"SYNTH_OVERRIDE");
  assertEquals("SYNTH_OVERRIDE",str("SELECT override_reason_code FROM medication_safety_assessments WHERE order_id=? AND kind='REASSESS' AND outcome='OVERRIDDEN'",x));
  assertEquals("AUTHORIZED_FOR_HANDOVER",consume(ticket(x,p,"1"),UUID.randomUUID(),s.now()).get("decision"));
  s.basis="other synthetic facts";UUID z=signed(a,p,"SYNTH_OVERRIDE");
  for(UUID o:List.of(x,y))refused("order_review_required",()->{try{ticket(o,p,"1");}catch(SafetyRefused r){throw r;}catch(Exception e){throw new AssertionError(e);}});
  s.finding="SYNTH_NEW_FINDING";signed(a,p,"SYNTH_OVERRIDE");
  refused("order_review_required",()->{try{ticket(z,p,"1");}catch(SafetyRefused r){throw r;}catch(Exception e){throw new AssertionError(e);}});
  assertEquals(3,s.svc(a).reassessmentQueue(seeing(a,p)).size(),"they stay in the doctor's list");
 }
 @Test void anAllergyNobodyReadForThisOrderKeepsItWaiting()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("A9"),s.now());
  s.svc(a).recheckOthers(a,UUID.randomUUID(),p,null,s.now());
  assertEquals(1,s.svc(a).reassessmentQueue(seeing(a,p)).size());
  assertEquals("PASS",s.svc(a).reassess(a,UUID.randomUUID(),x,s.now()).get("outcome"),"the doctor clears it");
  signed(a,p,null);
  assertEquals(1,s.svc(a).reassessmentQueue(seeing(a,p)).size(),"the first order was never signed against this allergy");
 }
 /** A new allergy stops two signed orders of one prescriber: one message, also when the ward's next step runs the re-check again. A newer allergy is new news. */
 @Test void thePrescriberIsToldOnceThatANewAllergyStoppedTheirOrders()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);signed(a,p,null);signed(a,p,null);
  var nurse=s.fx.who(union(M07_CAPS,Set.of("medication:facility","medication:read")));
  String told="SELECT count(*) FROM clinical_outbox WHERE event_type='medication.order.allergy_stopped' AND payload->>'recipientId'=?";
  s.svc(nurse).recheckOthers(nurse,UUID.randomUUID(),p,null,s.now());assertEquals(0,n(told,a.actorId().toString()),"nothing new, nobody told");
  s.allergies(s.fx.scoped(nurse)).record(nurse,UUID.randomUUID(),p,allergy("C1"),s.now());
  for(int i=0;i<2;i++)s.svc(nurse).recheckOthers(nurse,UUID.randomUUID(),p,null,s.now());
  assertEquals(1,n(told,a.actorId().toString()));
  s.allergies(s.fx.scoped(nurse)).record(nurse,UUID.randomUUID(),p,allergy("C2"),s.now());
  s.svc(nurse).recheckOthers(nurse,UUID.randomUUID(),p,null,s.now());
  assertEquals(2,n(told,a.actorId().toString()));
 }
 /** The pharmacy refuses a prescription: its prescriber is told once for that refusal, once more for the next one, and not about a version since replaced. */
 @Test void thePrescriberIsToldOnceForEachRefusalOfThePharmacy()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var o=s.authorized(a,p);
  var relay=s.fx.who(Set.of(MedicationRelease.REFUSAL_FEED));UUID first=UUID.randomUUID();
  String told="SELECT count(*) FROM clinical_outbox WHERE event_type='medication.order.pharmacy_refused' AND payload->>'recipientId'=? AND payload->>'reason'='INVALID_CODE'";
  assertEquals(true,s.rel(relay).pharmacyRefused(relay,first,o.order(),o.version(),"INVALID_CODE").get("told"));
  assertEquals(true,s.rel(relay).pharmacyRefused(relay,first,o.order(),o.version(),"INVALID_CODE").get("replay"));
  assertEquals(1,n(told,a.actorId().toString()));
  s.rel(relay).pharmacyRefused(relay,UUID.randomUUID(),o.order(),o.version(),"INVALID_CODE");
  assertEquals(2,n(told,a.actorId().toString()));
  assertEquals(false,s.rel(relay).pharmacyRefused(relay,UUID.randomUUID(),o.order(),o.version()-1,"INVALID_CODE").get("told"),"the doctor has written a newer version");
  assertEquals(2,n(told,a.actorId().toString()));
  assertEquals(3,n("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation='medication.order.pharmacy_refused' AND outcome='OK'",p));
  // "Not supplied": one message for the record, with the name of the medicine; a hospital's own reason is taken too
  UUID record=UUID.randomUUID();String named="SELECT count(*) FROM clinical_outbox WHERE event_type='medication.order.pharmacy_refused' AND payload->>'recipientId'=? AND payload->>'reason'='3_DAYS.LATE' AND length(payload->>'notSupplied')>0";
  assertEquals(true,s.rel(relay).notSupplied(relay,record,o.order(),o.version(),"3_DAYS.LATE").get("told"));
  assertEquals(true,s.rel(relay).notSupplied(relay,record,o.order(),o.version(),"3_DAYS.LATE").get("replay"));
  assertEquals(1,n(named,a.actorId().toString()));
  refused("permission_denied",()->s.rel(a).notSupplied(a,UUID.randomUUID(),o.order(),o.version(),"NO_MONEY"));
  refused("permission_denied",()->s.rel(a).pharmacyRefused(a,UUID.randomUUID(),o.order(),o.version(),"INVALID_CODE"));
  refused("not_found",()->s.rel(relay).pharmacyRefused(relay,UUID.randomUUID(),UUID.randomUUID(),1,"INVALID_CODE"));
 }
 /** The pharmacist's request is not lost when the doctor signs the next medicine: the re-check cleared the order, so the same ticket is used. */
 @Test void aTicketRequestedBeforeTheNextMedicineIsStillUsed()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  var t=ticket(x,p,"1");long asked=rev(p);signed(a,p,null);assertTrue(rev(p)>asked);
  var z=consume(t,UUID.randomUUID(),s.now());
  assertEquals("AUTHORIZED_FOR_HANDOVER",z.get("decision"));assertEquals(asked,z.get("safetyRevision"),"the pharmacy compares the ticket's revision");
  assertEquals(1,n("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=? AND safety_revision=? AND cleared_revision=?",t.ticket(),asked,rev(p)));
 }
 @Test void aTicketIsDeniedWhenTheRecheckDidNotClearTheOrder()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);var t=ticket(x,p,"1");
  s.verdict=Verdict.REVIEW_REQUIRED;s.svc(a).recheckOthers(a,UUID.randomUUID(),p,null,s.now());
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("B1"),s.now());s.svc(a).recheckOthers(a,UUID.randomUUID(),p,null,s.now());
  assertEquals("safety_revision_changed",consume(t,UUID.randomUUID(),s.now()).get("denialCode"));
  assertEquals(1,n("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=? AND cleared_revision IS NULL",t.ticket()));
 }
 @Test void theDatabaseRefusesAClearanceThatIsNotThere()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);var t=ticket(x,p,"1");long asked=rev(p);var ph=s.pharmacy();
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("B2"),s.now());long now=rev(p);
  assertEquals("23514",txSqlState(()->s.fx.inTx(ph,c->{exec(c,"INSERT INTO medication_release_decisions (tenant_id,facility_id,ticket_id,decision,safety_revision,cleared_revision,decided_by,decided_at,command_id,authorization_ref) VALUES (?,?,?,'AUTHORIZED_FOR_HANDOVER',?,?,?,now(),?,?)",s.fx.tenant,s.fx.fac,t.ticket(),asked,now,ph.actorId(),UUID.randomUUID(),AUTH);return null;})));
 }
 /** A nurse's action starts the re-check; the nurse still cannot ask for an assessment, and the rows say who did what. */
 @Test void theRecheckAfterANursesActionIsTheServicesOwnStep()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  var nurse=s.fx.who(union(M07_CAPS,Set.of("medication:facility","medication:read")));assertFalse(nurse.capabilities().contains("medication:assess"));
  s.assessAllergy(nurse,p);assertEquals(1,s.svc(a).reassessmentQueue(seeing(a,p)).size());
  refused("permission_denied",()->s.svc(nurse).reassess(nurse,UUID.randomUUID(),x,s.now()));
  UUID action=UUID.randomUUID();s.svc(nurse).recheckOthers(nurse,action,p,null,s.now());
  assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).isEmpty());
  assertEquals(1,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=? AND kind='REASSESS' AND outcome='PASS' AND recorded_by=? AND triggered_by_command=?",x,nurse.actorId(),action));
  assertEquals(1,n("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation='medication.reassess.automatic' AND actor_id=? AND outcome='OK'",p,nurse.actorId()));
  s.svc(nurse).recheckOthers(nurse,action,p,null,s.now());
  assertEquals(1,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=? AND triggered_by_command=?",x,action),"a repeated action assesses nothing twice");
  s.verdict=Verdict.REVIEW_REQUIRED;s.assessAllergy(nurse,p);s.svc(nurse).recheckOthers(nurse,UUID.randomUUID(),p,null,s.now());
  assertEquals(1,s.svc(a).reassessmentQueue(seeing(a,p)).size(),"what does not pass stays with the doctor");
 }
 /** The stop after a release stays (two people settle it at the pharmacy); once settled as not handed over, the medicine can be released again. */
 @Test void aReleaseStoppedAndNotHandedOverGivesItsQuantityBack()throws Exception{
  ready();s.configured();var a=s.prescriber();var ph=s.pharmacy();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  var t=ticket(x,p,"10");consume(t,UUID.randomUUID(),s.now());signed(a,p,null);
  assertEquals("SAFETY_REVISION_ADVANCED",str("SELECT reason_code FROM medication_release_stops WHERE ticket_id=?",t.ticket()));
  refused("release_quantity_exceeded",()->{try{ticket(x,p,"10");}catch(SafetyRefused r){throw r;}catch(Exception e){throw new AssertionError(e);}});
  s.rel(ph).resolveStop(ph,UUID.randomUUID(),t.ticket(),t.dispense(),"HANDOVER_DID_NOT_OCCUR",ph.actorId(),s.now());
  assertEquals("AUTHORIZED_FOR_HANDOVER",consume(ticket(x,p,"10"),UUID.randomUUID(),s.now()).get("decision"));
 }
 /** The pharmacy says by itself that a released medicine was never collected, and that one reached the wrong person: the quantity is free again each time. */
 @Test void aReleaseWithoutAStopIsSettledByThePharmacy()throws Exception{
  ready();s.configured();var a=s.prescriber();var ph=s.pharmacy();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  var t=ticket(x,p,"10");consume(t,UUID.randomUUID(),s.now());
  refused("no_open_stop",()->s.rel(ph).resolveStop(ph,UUID.randomUUID(),t.ticket(),t.dispense(),"GIVEN_IN_ERROR",ph.actorId(),s.now()));
  s.rel(ph).resolveStop(ph,UUID.randomUUID(),t.ticket(),t.dispense(),"HANDOVER_DID_NOT_OCCUR",ph.actorId(),s.now());
  assertEquals("NOT_HANDED_OVER",str("SELECT reason_code FROM medication_release_stops WHERE ticket_id=?",t.ticket()));
  assertEquals("AUTHORIZED_FOR_HANDOVER",consume(ticket(x,p,"10"),UUID.randomUUID(),s.now()).get("decision"));
 }
 /** Contract 4.6: stock put back before the decision frees its quantity at once; repeating changes nothing, and nothing is ever authorised by it. */
 @Test void stockPutBackBeforeTheDecisionFreesItsQuantityAtOnce()throws Exception{
  ready();s.configured();var a=s.prescriber();var ph=s.pharmacy();UUID p=patient();s.assessAllergy(a,p);UUID x=signed(a,p,null);
  var t=ticket(x,p,"10");
  refused("release_quantity_exceeded",()->{try{ticket(x,p,"10");}catch(SafetyRefused r){throw r;}catch(Exception e){throw new AssertionError(e);}});
  refused("ticket_binding_mismatch",()->s.rel(ph).releaseReservation(ph,UUID.randomUUID(),t.ticket(),UUID.randomUUID(),s.now()));
  UUID command=UUID.randomUUID();
  var first=s.rel(ph).releaseReservation(ph,command,t.ticket(),t.dispense(),s.now());
  assertEquals("DENIED",first.get("decision"));assertEquals("reservation_released",first.get("denialCode"));
  assertEquals(first.get("decisionId"),s.rel(ph).releaseReservation(ph,command,t.ticket(),t.dispense(),s.now()).get("decisionId"),"a retry is a replay");
  assertEquals(first.get("decisionId"),s.rel(ph).releaseReservation(ph,UUID.randomUUID(),t.ticket(),t.dispense(),s.now()).get("decisionId"),"another command reads the decision that stands");
  assertEquals(1,n("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=?",t.ticket()));
  refused("ticket_already_decided",()->consume(t,UUID.randomUUID(),s.now()));
  var next=ticket(x,p,"10");
  assertEquals("AUTHORIZED_FOR_HANDOVER",consume(next,UUID.randomUUID(),s.now()).get("decision"));
  refused("ticket_already_decided",()->s.rel(ph).releaseReservation(ph,UUID.randomUUID(),next.ticket(),next.dispense(),s.now()));
  refused("permission_denied",()->s.rel(a).releaseReservation(a,UUID.randomUUID(),next.ticket(),next.dispense(),s.now()));
 }
 @Test void aHospitalMayAskForTheInformationFirst()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);
  var admin=s.fx.who(Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
  s.fx.inTx(admin,c->org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),"prescription.unknown_inputs_doctor_may_proceed",0L,false,"HOSPITAL_POLICY",s.now()));
  var check=s.svc(a).allergyCheck(a,p);assertEquals(true,check.get("statusMustBeRecorded"));
  refused("safety_inputs_incomplete",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,(String)check.get("allergyListDigest"),List.of(REQUIRED),s.now()));
 }
 private static void neverAssessed(java.sql.Connection c,TrustedAccessContext a,UUID order,UUID p,boolean confirmed)throws java.sql.SQLException{
  SafetySql.exec(c,"INSERT INTO medication_allergy_readings (tenant_id,facility_id,reading_id,command_id,order_id,order_version,patient_id,allergies,confirmed,confirmation_required,read_by,read_at,authorization_ref) VALUES (?,?,?,?,?,2,?,'[]'::jsonb,?,false,?,?,?)",a.tenantId(),a.facilityId(),UUID.randomUUID(),UUID.randomUUID(),order,p,confirmed,a.actorId(),Instant.parse("2026-12-22T08:00:00Z"),AUTH);
 }
 @Test void anAllergyAddedAfterTheReadingMakesItVoid()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("W2"),s.now());String old=allergiesRead(a,p);
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("W3"),s.now());long r=rev(p);   // the page re-read the revision, but not the list
  refused("allergies_changed",()->s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,old,s.now()));
  assertEquals("AUTHORIZED",s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,allergiesRead(a,p),s.now()).get("status"));
 }
 @Test void theSettingTurnsTheConfirmationOffAndTheDatabaseHoldsItWhileOn()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("W4"),s.now());
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  // straight SQL as the runtime role: a signing without the confirmation is refused by the row itself, even when it claims none was needed
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{unconfirmed(c,a,o,p);return null;})));
  var admin=s.fx.who(Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
  s.fx.inTx(admin,c->org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),"prescription.allergies_read_before_signing",0L,false,"HOSPITAL_POLICY",s.now()));
  assertEquals(false,s.svc(a).allergyCheck(a,p).get("confirmationRequired"));
  long r=rev(p);assertEquals("AUTHORIZED",s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()).get("status"));
  assertEquals(1,n("SELECT count(*) FROM medication_allergy_readings WHERE order_id=? AND NOT confirmed AND NOT confirmation_required",o),"the order says that nobody confirmed and that the hospital did not ask");
 }
 private static void unconfirmed(java.sql.Connection c,TrustedAccessContext a,UUID order,UUID p)throws java.sql.SQLException{
  SafetySql.exec(c,"INSERT INTO medication_allergy_readings (tenant_id,facility_id,reading_id,command_id,order_id,order_version,patient_id,allergies,confirmed,confirmation_required,read_by,read_at,authorization_ref) VALUES (?,?,?,?,?,2,?,'[{}]'::jsonb,false,false,?,?,?)",a.tenantId(),a.facilityId(),UUID.randomUUID(),UUID.randomUUID(),order,p,a.actorId(),Instant.parse("2026-12-22T08:00:00Z"),AUTH);
 }

 // ------------------------------------------------------------------------------------------------ R01
 /** Architecture R01: same patient, 100 paired allergy-update and order submissions, released by a barrier. Every assessment uses a valid serialized revision; a stale decision is never presented as current; later changes queue a review. */
 @Test void r01HundredPairedAllergyUpdatesAndOrderAuthorizations()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var pool=Executors.newFixedThreadPool(2);
  int authorizedFirst=0,allergyFirst=0;
  for(int i=0;i<100;i++){
   UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);var b=new CyclicBarrier(2);String code="R"+i,read=allergiesRead(a,p);
   var auth=pool.submit(()->{b.await(10,TimeUnit.SECONDS);try{s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,read,s.now());return "ok";}catch(SafetyRefused x){return x.code();}});
   final int pair=i;
   var allergy=pool.submit(()->{b.await(10,TimeUnit.SECONDS);if(pair%2==0)Thread.sleep(25);return s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy(code),s.now()).safetyRevision();});
   String outcome=auth.get(60,TimeUnit.SECONDS);long allergyRev=allergy.get(60,TimeUnit.SECONDS);
   if(outcome.equals("ok")){
    authorizedFirst++;
    assertEquals(r,n("SELECT safety_revision FROM medication_safety_assessments WHERE order_id=? AND kind='AUTHORIZE'",o),"pair "+i);
    assertEquals(r+2,allergyRev,"pair "+i+": the allergy serialized after the authorization");
    assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).stream().anyMatch(x->x.get("orderId").equals(o.toString())),"pair "+i+": a later allergy change queues the order for review");
    assertEquals(r+1,n("SELECT assessed_post_revision FROM medication_orders WHERE order_id=?",o),"pair "+i);
   }else{
    allergyFirst++;
    assertEquals("stale_revision",outcome,"pair "+i);
    assertEquals(r+1,allergyRev,"pair "+i);
    assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o),"pair "+i);
    assertEquals(0,n("SELECT count(*) FROM medication_safety_assessments WHERE order_id=?",o),"pair "+i+": no assessment of a superseded view");
   }
  }
  pool.shutdown();
  assertEquals(100,authorizedFirst+allergyFirst);
  System.out.println("R01 pairs: authorization-first="+authorizedFirst+" allergy-first="+allergyFirst);
  // no authorization was ever made at a revision other than the one immediately before its own write
  assertEquals(0,n("SELECT count(*) FROM medication_safety_assessments a WHERE a.patient_id=? AND a.kind='AUTHORIZE' AND NOT EXISTS (SELECT 1 FROM safety_revision_log l WHERE l.tenant_id=a.tenant_id AND l.patient_id=a.patient_id AND l.safety_revision=a.post_revision AND l.writer_module='M08' AND l.command_id=a.command_id)",p));
  assertEquals(1,n("SELECT CASE WHEN count(DISTINCT safety_revision)=count(*) AND max(safety_revision)-min(safety_revision)+1=count(*) THEN 1 ELSE 0 END FROM safety_revision_log WHERE patient_id=?",p),"revisions are gap-free and unique");
 }
 private void forced(boolean allergyHoldsLock)throws Exception{
  s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");long r=rev(p);
  var pool=Executors.newFixedThreadPool(2);var reached=new CountDownLatch(1);var go=new CountDownLatch(1);
  var gatedConn=gated(s.fx.scoped(a),reached,go,allergyHoldsLock?0:1);   // the order command reads the patient id in one short transaction first
  Future<String> first,second;
  if(allergyHoldsLock){
   first=pool.submit(()->{s.allergies(gatedConn).record(a,UUID.randomUUID(),p,allergy("F1"),s.now());return "allergy";});
   assertTrue(reached.await(20,TimeUnit.SECONDS));
   second=pool.submit(()->{try{s.svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());return "ok";}catch(SafetyRefused x){return x.code();}});
   Thread.sleep(150);go.countDown();
   assertEquals("stale_revision",second.get(30,TimeUnit.SECONDS),"barrier before commit: the order waits for the allergy, then sees it");
   assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));
  }else{
   first=pool.submit(()->{try{s.svc(gatedConn).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());return "ok";}catch(SafetyRefused x){return x.code();}});
   assertTrue(reached.await(20,TimeUnit.SECONDS));
   second=pool.submit(()->{s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("F2"),s.now());return "allergy";});
   Thread.sleep(150);go.countDown();
   assertEquals("ok",first.get(30,TimeUnit.SECONDS));second.get(30,TimeUnit.SECONDS);
   assertEquals(r,n("SELECT safety_revision FROM medication_safety_assessments WHERE order_id=?",o));
   assertTrue(s.svc(a).reassessmentQueue(seeing(a,p)).stream().anyMatch(x->x.get("orderId").equals(o.toString())),"barrier before commit: the later allergy queues the order");
  }
  first.get(30,TimeUnit.SECONDS);pool.shutdown();
 }
 @Test void r01ForcedSerialOrderAllergyThenOrder()throws Exception{ready();forced(true);}
 @Test void r01ForcedSerialOrderOrderThenAllergy()throws Exception{ready();forced(false);}

 // ------------------------------------------------------------------------------------------------ reconciliation
 private static ReconLine line(String disposition,boolean discrepancy){return new ReconLine("REPORTED","SYNTH-SRC",null,null,"Synthetic reported item","Synthetic dose text",Instant.parse("2026-11-01T08:00:00Z"),discrepancy,discrepancy?"Synthetic note":null,disposition);}
 @Test void reconciliationIsMakerCheckerAndUnresolvedLinesBlock()throws Exception{
  ready();s.configured();var a=s.fx.who(union(CAPS,Set.of("medication:reconcile:check")));var b=s.fx.who(Set.of("medication:facility","medication:reconcile:check","medication:read"));UUID p=patient();UUID enc=UUID.randomUUID();
  refused("invalid_reconciliation",()->s.svc(a).prepareReconciliation(a,UUID.randomUUID(),p,enc,List.of(new ReconLine("REPORTED",null,null,null,null,null,null,false,null,"CONTINUE")),s.now()));
  UUID r1=id(s.svc(a).prepareReconciliation(a,UUID.randomUUID(),p,enc,List.of(line("UNRESOLVED",true)),s.now()),"reconciliationId");
  refused("reconciliation_open",()->s.svc(a).prepareReconciliation(a,UUID.randomUUID(),p,enc,List.of(line("CONTINUE",false)),s.now()));
  // V1219: a second person confirms only where the hospital switched the rule on.
  var admin=s.fx.who(Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
  s.fx.inTx(admin,c->org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),"medication.reconciliation_second_person",0L,true,"HOSPITAL_POLICY",s.now()));
  refused("maker_checker_violation",()->s.svc(a).decideReconciliation(a,UUID.randomUUID(),r1,"CONFIRM",null,s.now()));
  refused("unresolved_lines",()->s.svc(b).decideReconciliation(b,UUID.randomUUID(),r1,"CONFIRM",null,s.now()));
  assertEquals("REJECTED",s.svc(b).decideReconciliation(b,UUID.randomUUID(),r1,"REJECT","SYNTH_REASON",s.now()).get("status"));
  UUID r2=id(s.svc(a).prepareReconciliation(a,UUID.randomUUID(),p,enc,List.of(line("CONTINUE",false),line("STOP",true)),s.now()),"reconciliationId");
  long before=rev(p);
  var z=s.svc(b).decideReconciliation(b,UUID.randomUUID(),r2,"CONFIRM",null,s.now());
  assertEquals("CONFIRMED",z.get("status"));assertEquals(before+1,rev(p));assertEquals(2,((List<?>)s.svc(a).reconciliations(seeing(a,p),p).stream().filter(x->"CONFIRMED".equals(x.get("status"))).findFirst().orElseThrow().get("lines")).size());
  s.fx.inTx(a,c->{exec(c,"UPDATE medication_reconciliations SET status='REJECTED',decided_by=?,decided_at=now() WHERE reconciliation_id=?",a.actorId(),r2);return null;});
  assertEquals("CONFIRMED",str("SELECT status FROM medication_reconciliations WHERE reconciliation_id=?",r2),"a decided row is outside the update policy");
  try(Connection c=admin()){assertEquals("23514",txSqlState(()->exec(c,"UPDATE medication_reconciliations SET status='REJECTED' WHERE reconciliation_id=?",r2)),"and the guard refuses even the table owner");}
 }

 // ------------------------------------------------------------------------------------------------ release ticket (R02)
 private record Issued(UUID patient,MedicationPgSupport.Authorized order,UUID ticket,UUID dispense){}
 private Issued issued()throws Exception{
  var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);var ph=s.pharmacy();UUID d=UUID.randomUUID();
  var t=s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),d,au.version(),p,DIGEST,unit("2"),s.now());
  assertEquals(au.revision(),t.get("safetyRevision"));
  return new Issued(p,au,id(t,"ticketId"),d);
 }
 /** RC-15: a death confirmed in the emergency room stops the signed medicines in the same transaction, and the pharmacy sees the stop at once. */
 @Test void aDeathConfirmedInTheEmergencyRoomStopsEveryMedicine()throws Exception{
  ready();s.configured();var i=issued();UUID p=i.patient();assertEquals("AUTHORIZED_FOR_HANDOVER",consume(i,UUID.randomUUID(),s.now()).get("decision"));
  var doctor=s.fx.who(Set.of("triage:read","triage:assess"));UUID theCase=UUID.randomUUID(),command=UUID.randomUUID();
  var stay=new MedicationStayEnding(x->s.fx.scoped(x),MedicationHttpHandler.over(s.on,drugs(s),s.evaluator));
  var broken=new org.medicuria.triage.EmergencyCaseEvents(()->s.fx.scoped(doctor).open()).stay(new org.medicuria.facility.api.StayEnding(){
   @Override public void stopMedicines(Connection c,TrustedAccessContext a,UUID cmd,UUID patient,UUID encounter,boolean death,Instant at){throw new SafetyRefused("unavailable");}});
  var events=new org.medicuria.triage.EmergencyCaseEvents(()->s.fx.scoped(doctor).open()).stay(stay);
  events.record(doctor,UUID.randomUUID(),theCase,p,"OUTCOME","DECEASED","Synthetic",s.now().minusSeconds(5));
  assertEquals("AUTHORIZED",str("SELECT status FROM medication_orders WHERE order_id=?",i.order().order()),"an outcome nobody confirmed stops nothing");
  assertThrows(RuntimeException.class,()->broken.record(doctor,UUID.randomUUID(),theCase,p,"OUTCOME_CONFIRMED","DECEASED",null,s.now()));
  assertEquals(0,n("SELECT count(*) FROM patient_death_marks WHERE patient_id=?",p),"medicines that cannot be stopped undo the confirmation");
  events.record(doctor,command,theCase,p,"OUTCOME_CONFIRMED","DECEASED",null,s.now());
  assertTrue(events.record(doctor,command,theCase,p,"OUTCOME_CONFIRMED","DECEASED",null,s.now()).replayed());
  assertEquals("DISCONTINUED",str("SELECT status FROM medication_orders WHERE order_id=?",i.order().order()));
  assertEquals(1,n("SELECT count(*) FROM medication_order_versions WHERE order_id=? AND reason_code='PATIENT_DIED'",i.order().order()));
  assertEquals("PATIENT_DIED",str("SELECT reason_code FROM medication_release_stops WHERE ticket_id=?",i.ticket()));
  assertEquals(1,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='medication.release.stop_requested'",i.ticket()));
  var ph=s.pharmacy();var seen=s.rel(ph).byDispense(ph,i.dispense());
  assertEquals(true,seen.get("patientDeceased"));assertNotNull(seen.get("stop"));
 }
 /** A death recorded before deaths stopped the orders: the pharmacy releases nothing and no dose is due, although the order still says it is active. */
 @Test void nothingIsReleasedOrDueForADeceasedPatient()throws Exception{
  ready();s.configured();var i=issued();UUID p=i.patient(),o=i.order().order();var a=s.prescriber();var ph=s.pharmacy();
  doses(a).issue(a,UUID.randomUUID(),o,i.order().version(),List.of(T1),s.now());
  assertEquals(1,s.fx.inTx(a,c->doses(a).dueDoses(c,a,p)).size());
  s.fx.inTx(a,c->{exec(c,"INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at) VALUES (?,?,?,1,'DECEASED','RECORDS',?,'Synthetic',now(),?,now())",a.tenantId(),a.facilityId(),p,UUID.randomUUID(),a.actorId());return null;});
  assertEquals("patient_deceased",consume(i,UUID.randomUUID(),s.now()).get("denialCode"));
  refused("patient_deceased",()->s.rel(ph).issue(ph,UUID.randomUUID(),o,UUID.randomUUID(),i.order().version(),p,DIGEST,unit("1"),s.now()));
  assertTrue(s.fx.inTx(a,c->doses(a).dueDoses(c,a,p)).isEmpty());
  assertTrue(s.fx.inTx(a,c->doses(a).dueInScope(c,a,null,T1.plusSeconds(60),10)).stream().noneMatch(d->d.patientId().equals(p)));
 }
 private Map<String,Object> consume(Issued i,UUID cmd,Instant at){var ph=s.pharmacy();return s.rel(ph).consume(ph,cmd,i.ticket(),i.dispense(),i.order().version(),DIGEST,at);}
 @Test void ticketIsOneUseAndReplaysAndABindingMismatchDoesNotBurnIt()throws Exception{
  ready();s.configured();var i=issued();var ph=s.pharmacy();
  refused("ticket_binding_mismatch",()->s.rel(ph).consume(ph,UUID.randomUUID(),i.ticket(),UUID.randomUUID(),i.order().version(),DIGEST,s.now()));
  refused("ticket_binding_mismatch",()->s.rel(ph).consume(ph,UUID.randomUUID(),i.ticket(),i.dispense(),i.order().version(),"b".repeat(64),s.now()));
  UUID cmd=UUID.randomUUID();var one=consume(i,cmd,s.now());assertEquals("AUTHORIZED_FOR_HANDOVER",one.get("decision"));
  assertEquals(true,consume(i,cmd,s.now()).get("replay"));
  refused("ticket_already_decided",()->consume(i,UUID.randomUUID(),s.now()));
  assertEquals(1,n("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=?",i.ticket()));
  assertEquals("23505",txSqlState(()->s.fx.inTx(ph,c->{exec(c,"INSERT INTO medication_release_decisions (tenant_id,facility_id,ticket_id,decision,safety_revision,decided_by,decided_at,command_id,authorization_ref) VALUES (?,?,?,'AUTHORIZED_FOR_HANDOVER',2,?,now(),?,?)",s.fx.tenant,s.fx.fac,i.ticket(),ph.actorId(),UUID.randomUUID(),AUTH);return null;})),"one decision per ticket in the database");
  refused("dispense_already_ticketed",()->s.rel(ph).issue(ph,UUID.randomUUID(),i.order().order(),i.dispense(),i.order().version(),i.patient(),DIGEST,unit("1"),s.now()));
 }
 @Test void concurrentConsumesProduceOneDecision()throws Exception{
  ready();s.configured();var i=issued();var pool=Executors.newFixedThreadPool(4);var b=new CyclicBarrier(4);List<Future<String>> fs=new ArrayList<>();
  for(int k=0;k<4;k++)fs.add(pool.submit(()->{b.await(10,TimeUnit.SECONDS);try{return (String)consume(i,UUID.randomUUID(),s.now()).get("decision");}catch(SafetyRefused x){return x.code();}}));
  List<String> out=new ArrayList<>();for(var f:fs)out.add(f.get(30,TimeUnit.SECONDS));pool.shutdown();Collections.sort(out);
  assertEquals(List.of("AUTHORIZED_FOR_HANDOVER","ticket_already_decided","ticket_already_decided","ticket_already_decided"),out);
 }
 @Test void expiryDeniesAndIsDurable()throws Exception{
  ready();s.configured();var i=issued();var z=consume(i,UUID.randomUUID(),s.now().plusSeconds(601));
  assertEquals("DENIED",z.get("decision"));assertEquals("ticket_expired",z.get("denialCode"));assertEquals(1,n("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=? AND decision='DENIED'",i.ticket()));
 }
 @Test void cancelBeforeConsumeDenies()throws Exception{
  ready();s.configured();var i=issued();var a=s.prescriber();
  s.svc(a).transition(a,UUID.randomUUID(),i.order().order(),i.order().version(),"CANCEL","SYNTH_REASON",s.now(),s.now());
  var z=consume(i,UUID.randomUUID(),s.now());assertEquals("DENIED",z.get("decision"));assertEquals("order_not_active",z.get("denialCode"));
  assertEquals(0,n("SELECT count(*) FROM medication_release_stops WHERE ticket_id=?",i.ticket()));
 }
 @Test void cancelAfterConsumeRaisesAStopAndItResolvesOnce()throws Exception{
  ready();s.configured();var i=issued();var a=s.prescriber();var ph=s.pharmacy();consume(i,UUID.randomUUID(),s.now());
  s.svc(a).transition(a,UUID.randomUUID(),i.order().order(),i.order().version(),"CANCEL","SYNTH_REASON",s.now(),s.now());
  assertEquals("SYNTH_REASON",str("SELECT reason_code FROM medication_release_stops WHERE ticket_id=?",i.ticket()),"the cancellation's reason, not the generic trigger reason");
  assertEquals(1,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='medication.release.stop_requested'",i.ticket()));
  assertNotNull(s.rel(ph).byDispense(ph,i.dispense()).get("stop"));
  s.rel(ph).resolveStop(ph,UUID.randomUUID(),i.ticket(),i.dispense(),"HANDOVER_DID_NOT_OCCUR",UUID.randomUUID(),s.now());
  refused("no_open_stop",()->s.rel(ph).resolveStop(ph,UUID.randomUUID(),i.ticket(),i.dispense(),"HANDOVER_OCCURRED",UUID.randomUUID(),s.now()));
 }
 @Test void safetyChangeBeforeConsumeDeniesAndAfterConsumeRaisesAStop()throws Exception{
  ready();s.configured();var i=issued();var a=s.prescriber();
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),i.patient(),allergy("A1"),s.now());
  assertEquals("safety_revision_changed",consume(i,UUID.randomUUID(),s.now()).get("denialCode"));
  var j=issuedAfterReassess(i);consume(j,UUID.randomUUID(),s.now());
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),i.patient(),allergy("A2"),s.now());
  assertEquals("SAFETY_REVISION_ADVANCED",str("SELECT reason_code FROM medication_release_stops WHERE ticket_id=?",j.ticket()),"raised in the writer's own transaction by the database");
  assertEquals(1,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='medication.release.stop_requested'",j.ticket()));
 }
 /** V1516: the new check passes, so the stop ends by itself and the pharmacy is told; the next change of the safety data stops the same release again. */
 @Test void aPassedNewCheckLiftsTheStopAndANewChangeStopsAgain()throws Exception{
  ready();s.configured();var i=issued();var a=s.prescriber();var ph=s.pharmacy();consume(i,UUID.randomUUID(),s.now());
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),i.patient(),allergy("A5"),s.now());
  assertNotNull(s.rel(ph).byDispense(ph,i.dispense()).get("stop"));
  s.verdict=Verdict.REVIEW_REQUIRED;s.svc(a).reassess(a,UUID.randomUUID(),i.order().order(),s.now());
  assertNotNull(s.rel(ph).byDispense(ph,i.dispense()).get("stop"),"a check that does not pass lifts nothing");
  s.verdict=Verdict.PASS;s.svc(a).reassess(a,UUID.randomUUID(),i.order().order(),s.now());
  assertNull(s.rel(ph).byDispense(ph,i.dispense()).get("stop"));
  assertEquals(1,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='medication.release.stop_requested' AND payload->>'lifted'='true'",i.ticket()));
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),i.patient(),allergy("A6"),s.now());
  assertNotNull(s.rel(ph).byDispense(ph,i.dispense()).get("stop"));
  assertEquals(3,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='medication.release.stop_requested'",i.ticket()));
 }
 private Issued issuedAfterReassess(Issued i)throws Exception{
  var a=s.prescriber();var ph=s.pharmacy();s.svc(a).reassess(a,UUID.randomUUID(),i.order().order(),s.now());UUID d=UUID.randomUUID();
  var t=s.rel(ph).issue(ph,UUID.randomUUID(),i.order().order(),d,i.order().version(),i.patient(),DIGEST,unit("1"),s.now());
  return new Issued(i.patient(),i.order(),id(t,"ticketId"),d);
 }
 @Test void issueRefusesReviewRequiredInactiveAndBadQuantities()throws Exception{
  ready();s.configured();var a=s.prescriber();var ph=s.pharmacy();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);
  refused("order_version_changed",()->s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version()+1,p,DIGEST,unit("1"),s.now()));
  refused("unit_mismatch",()->s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,new Quantity(new java.math.BigDecimal("1"),UNITS,"U2"),s.now()));
  refused("release_quantity_exceeded",()->s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("11"),s.now()));
  s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("9"),s.now());
  refused("release_quantity_exceeded",()->s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("2"),s.now()));
  assertEquals(1,n("SELECT count(*) FROM medication_release_tickets WHERE order_id=?",au.order()));
  s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("A3"),s.now());
  refused("order_review_required",()->s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("1"),s.now()));
 }
 @Test void issueRefusesWithoutAReleasePolicy()throws Exception{
  ready();s.fx.base();s.registryAndM07();s.activate(MedicationConfig.RULE_PACKAGE,rules());var a=s.prescriber();var ph=s.pharmacy();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);
  refused("release_policy_unconfigured",()->s.rel(ph).issue(ph,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("1"),s.now()));
 }
 @Test void handoverNeedsAnAuthorizedDecisionAndFitsTheTicket()throws Exception{
  ready();s.configured();var i=issued();var ph=s.pharmacy();UUID by=UUID.randomUUID();
  refused("no_authorized_decision",()->s.rel(ph).confirmHandover(ph,UUID.randomUUID(),i.ticket(),i.dispense(),by,s.now(),unit("1"),s.now()));
  consume(i,UUID.randomUUID(),s.now());
  refused("quantity_exceeds_ticket",()->s.rel(ph).confirmHandover(ph,UUID.randomUUID(),i.ticket(),i.dispense(),by,s.now(),unit("3"),s.now()));
  UUID cmd=UUID.randomUUID();s.rel(ph).confirmHandover(ph,cmd,i.ticket(),i.dispense(),by,s.now(),unit("2"),s.now());
  assertEquals(true,s.rel(ph).confirmHandover(ph,cmd,i.ticket(),i.dispense(),by,s.now(),unit("2"),s.now()).get("replay"));
  assertEquals(1,n("SELECT count(*) FROM medication_release_handovers WHERE ticket_id=?",i.ticket()));
  assertNotNull(s.rel(ph).byDispense(ph,i.dispense()).get("handover"));
  refused("not_found",()->s.rel(ph).byDispense(ph,UUID.randomUUID()));
  var far=s.fx.who(s.fx.tenant,s.fx.fac2,RELEASE_CAPS);refused("not_found",()->s.rel(far).byDispense(far,i.dispense()));
 }

 /** FHIR MedicationDispense.whenHandedOver: the prescriber sees when and how much pharmacy handed over, with medication:read only and only for patients in the care scope. */
 @Test void theDoctorSeesTheHandoverOfPatientsInTheCareScopeAndNothingElse()throws Exception{
  ready();s.configured();var i=issued();var ph=s.pharmacy();
  var doctor=seeing(s.fx.who(Set.of("medication:read")),i.patient());
  assertNull(fulfilment(doctor,i).get("handedOverAt"));assertNull(fulfilment(doctor,i).get("handedOverQuantity"));
  consume(i,UUID.randomUUID(),s.now());Instant at=s.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  s.rel(ph).confirmHandover(ph,UUID.randomUUID(),i.ticket(),i.dispense(),UUID.randomUUID(),at,unit("1"),s.now());
  var f=fulfilment(doctor,i);
  assertEquals(at.toString(),f.get("handedOverAt"));assertEquals("2",f.get("quantity"));assertEquals("1",f.get("handedOverQuantity"),"a partial handover is shown as what left the pharmacy");assertEquals("U1",f.get("handedOverUnitCode"));
  // more than one page of newer orders of another patient: the scope must filter before the limit
  var a=s.prescriber();UUID q=patient();s.assessAllergy(a,q);var other=s.authorized(a,q);s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),q,allergy("A4"),s.now());
  for(int n=0;n<201;n++)s.svc(a).draft(a,UUID.randomUUID(),input(q,UUID.randomUUID()),s.now());
  assertEquals(List.of(i.order().order().toString()),s.svc(doctor).worklist(doctor,null).stream().map(x->x.get("orderId")).toList());
  assertEquals(1,s.svc(doctor).worklist(doctor,i.patient()).size());assertTrue(s.svc(doctor).worklist(doctor,q).isEmpty());
  assertTrue(s.svc(doctor).reassessmentQueue(doctor).isEmpty());assertTrue(s.svc(doctor).reconciliations(doctor,q).isEmpty());
  refused("not_found",()->s.svc(doctor).detail(doctor,other.order()));
  for(var outside:List.of(s.fx.who(Set.of("medication:read")),seeing(s.fx.who(Set.of("medication:read")),UUID.randomUUID()))){
   assertTrue(s.svc(outside).worklist(outside,null).isEmpty());assertTrue(s.svc(outside).worklist(outside,i.patient()).isEmpty());assertTrue(s.svc(outside).reassessmentQueue(outside).isEmpty());
   refused("not_found",()->s.svc(outside).detail(outside,i.order().order()));
  }
  refused("permission_denied",()->s.svc(doctor).draft(doctor,UUID.randomUUID(),input(i.patient(),UUID.randomUUID()),s.now()));
  refused("permission_denied",()->s.rel(doctor).consume(doctor,UUID.randomUUID(),i.ticket(),i.dispense(),i.order().version(),DIGEST,s.now()));
 }
 private static Set<String> scoped(Set<String> caps){Set<String> x=new HashSet<>(caps);x.remove(MedicationModel.FACILITY);return x;}
 /** Two sessions with the same capabilities: the one whose care list holds the patient works, the other gets not_found for every command and writes nothing. An empty list is no patient. */
 @Test void everyCommandStaysInsideTheCareScopeOfTheSession()throws Exception{
  ready();s.configured();UUID p=patient();s.assessAllergy(s.prescriber(),p);Set<String> all=scoped(union(CAPS,union(RELEASE_CAPS,Set.of("medication:order:check","medication:reconcile:check"))));
  var doctor=seeing(s.fx.who(all),p);var au=s.authorized(doctor,p);UUID recon=id(s.svc(doctor).prepareReconciliation(doctor,UUID.randomUUID(),p,UUID.randomUUID(),List.of(line("CONTINUE",false)),s.now()),"reconciliationId");
  UUID dispense=UUID.randomUUID();UUID ticket=id(s.rel(doctor).issue(doctor,UUID.randomUUID(),au.order(),dispense,au.version(),p,DIGEST,unit("2"),s.now()),"ticketId");
  UUID draft=id(s.svc(doctor).draft(doctor,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  long before=writes(p),basis=rev(p);
  for(var x:List.of(s.fx.who(all),seeing(s.fx.who(all),UUID.randomUUID()))){
   refused("not_found",()->s.svc(x).draft(x,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()));
   refused("not_found",()->s.svc(x).revise(x,UUID.randomUUID(),draft,1,input(p,UUID.randomUUID()),s.now()));
   refused("not_found",()->s.svc(x).requestAssessment(x,UUID.randomUUID(),draft,1,s.now()));
   refused("not_found",()->s.svc(x).independentCheck(x,UUID.randomUUID(),draft,1,s.now()));
   refused("not_found",()->s.svc(x).authorize(x,UUID.randomUUID(),draft,1,basis,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now()));
   refused("not_found",()->s.svc(x).reassess(x,UUID.randomUUID(),au.order(),s.now()));
   refused("not_found",()->s.svc(x).transition(x,UUID.randomUUID(),au.order(),au.version(),"CANCEL","SYNTH_REASON",s.now(),s.now()));
   refused("not_found",()->s.svc(x).prepareReconciliation(x,UUID.randomUUID(),p,UUID.randomUUID(),List.of(line("CONTINUE",false)),s.now()));
   refused("not_found",()->s.svc(x).decideReconciliation(x,UUID.randomUUID(),recon,"CONFIRM",null,s.now()));
   refused("not_found",()->doses(x).issue(x,UUID.randomUUID(),au.order(),au.version(),List.of(T1),s.now()));
   refused("not_found",()->s.rel(x).issue(x,UUID.randomUUID(),au.order(),UUID.randomUUID(),au.version(),p,DIGEST,unit("1"),s.now()));
   refused("not_found",()->s.rel(x).consume(x,UUID.randomUUID(),ticket,dispense,au.version(),DIGEST,s.now()));
   refused("not_found",()->s.rel(x).confirmHandover(x,UUID.randomUUID(),ticket,dispense,UUID.randomUUID(),s.now(),unit("1"),s.now()));
   refused("not_found",()->s.rel(x).resolveStop(x,UUID.randomUUID(),ticket,dispense,"HANDOVER_DID_NOT_OCCUR",UUID.randomUUID(),s.now()));
   refused("not_found",()->s.rel(x).byDispense(x,dispense));
  }
  assertEquals(before,writes(p),"a refused command wrote nothing");
  assertTrue(n("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND detail_code='not_found'",p)>=28,"every refusal is audited");
  // pharmacy holds no care list: medication:facility, and only that, opens the release path
  var ph=s.fx.who(RELEASE_CAPS);assertEquals("AUTHORIZED_FOR_HANDOVER",s.rel(ph).consume(ph,UUID.randomUUID(),ticket,dispense,au.version(),DIGEST,s.now()).get("decision"));
  s.rel(ph).confirmHandover(ph,UUID.randomUUID(),ticket,dispense,UUID.randomUUID(),s.now(),unit("2"),s.now());assertNotNull(s.rel(ph).byDispense(ph,dispense).get("handover"));
  var elsewhere=s.fx.who(s.fx.tenant2,s.fx.fac3,union(CAPS,RELEASE_CAPS));refused("not_found",()->s.rel(elsewhere).consume(elsewhere,UUID.randomUUID(),ticket,dispense,au.version(),DIGEST,s.now()));
 }
 private static long writes(UUID p)throws Exception{return n("SELECT (SELECT count(*) FROM medication_orders WHERE patient_id=?)+(SELECT count(*) FROM medication_reconciliations WHERE patient_id=?)+(SELECT count(*) FROM medication_release_tickets WHERE patient_id=?)+(SELECT safety_revision FROM patient_safety_state WHERE patient_id=?)+(SELECT count(*) FROM medication_order_versions v JOIN medication_orders o USING(tenant_id,order_id) WHERE o.patient_id=?)",p,p,p,p,p);}
 /** The same actor gets the stored result of its own committed command after the patient left its list; another actor, a changed request and a new command do not. */
 @Test void anActorReplaysOnlyItsOwnCommandAfterThePatientLeftItsList()throws Exception{
  ready();s.configured();UUID p=patient();s.assessAllergy(s.prescriber(),p);var caps=scoped(CAPS);var in=seeing(s.fx.who(caps),p);UUID cmd=UUID.randomUUID();var order=input(p,UUID.randomUUID());
  var one=s.svc(in).draft(in,cmd,order,s.now());var out=seeing(in);var again=s.svc(out).draft(out,cmd,order,s.now());
  assertEquals(one.get("orderId"),again.get("orderId"));assertEquals(true,again.get("replay"));
  refused("command_id_reused",()->s.svc(out).draft(out,cmd,input(p,UUID.randomUUID()),s.now()));
  refused("not_found",()->s.svc(out).draft(out,UUID.randomUUID(),order,s.now()));
  var stranger=s.fx.who(caps);refused("not_found",()->s.svc(stranger).draft(stranger,cmd,order,s.now()));
  assertEquals(1,n("SELECT count(*) FROM medication_orders WHERE patient_id=?",p));
 }
 @SuppressWarnings("unchecked") private Map<String,Object> fulfilment(TrustedAccessContext a,Issued i){return ((List<Map<String,Object>>)s.svc(a).detail(a,i.order().order()).get("fulfilment")).get(0);}

 // ------------------------------------------------------------------------------------------------ dose issuance (M09 DoseOrderPort)
 private static final Instant T1=Instant.parse("2026-11-10T08:00:00Z"),T2=Instant.parse("2026-11-10T20:00:00Z");
 private MedicationDoses doses(TrustedAccessContext a){return new MedicationDoses(s.fx.scoped(a),s.on);}
 @Test void dosesAreMintedByTheOrderOwnerAndReplay()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);UUID c=UUID.randomUUID();
  var one=doses(a).issue(a,c,au.order(),au.version(),List.of(T2,T1),s.now());var two=doses(a).issue(a,c,au.order(),au.version(),List.of(T2,T1),s.now());
  assertEquals(true,two.get("replay"));assertEquals(SafetyJson.render(one.get("doses")),SafetyJson.render(two.get("doses")));assertEquals(2,n("SELECT count(*) FROM medication_order_doses WHERE order_id=?",au.order()));
  refused("command_id_reused",()->doses(a).issue(a,c,au.order(),au.version(),List.of(T1),s.now()));
  refused("conflict",()->doses(a).issue(a,UUID.randomUUID(),au.order(),au.version(),List.of(T1),s.now()));
  refused("invalid_order",()->doses(a).issue(a,UUID.randomUUID(),au.order(),au.version(),List.of(T1,T1),s.now()));
  refused("stale_version",()->doses(a).issue(a,UUID.randomUUID(),au.order(),au.version()+1,List.of(Instant.parse("2026-11-11T08:00:00Z")),s.now()));
  var none=s.fx.who(Set.of("medication:read"));refused("permission_denied",()->doses(none).issue(none,UUID.randomUUID(),au.order(),au.version(),List.of(T1),s.now()));
  var off=new MedicationDoses(s.fx.scoped(a),new ModuleGate("M08",Map.<String,String>of()::get));refused("module_not_authorized",()->off.issue(a,UUID.randomUUID(),au.order(),au.version(),List.of(T1),s.now()));
  assertEquals(0,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='medication_order_dose' AND correlation_id<>? AND aggregate_id IN (SELECT dose_id FROM medication_order_doses WHERE order_id=?)",c,au.order()));
  assertEquals(2,n("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='medication_order_dose' AND correlation_id=?",c));
 }
 @Test void dosesRefuseDraftsAndReviewRequiredOrders()throws Exception{
  ready();s.configured();var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);
  UUID d=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");
  refused("order_not_active",()->doses(a).issue(a,UUID.randomUUID(),d,1,List.of(T1),s.now()));
  var au=s.authorized(a,p);s.allergies(s.fx.scoped(a)).record(a,UUID.randomUUID(),p,allergy("D1"),s.now());
  refused("order_review_required",()->doses(a).issue(a,UUID.randomUUID(),au.order(),au.version(),List.of(T1),s.now()));
  assertEquals("23514",txSqlState(()->s.fx.inTx(a,c->{exec(c,"INSERT INTO medication_order_doses (tenant_id,facility_id,dose_id,order_id,order_version,patient_id,scheduled_at,command_id,issued_by,issued_at,authorization_ref) VALUES (?,?,?,?,1,?,now(),?,?,now(),?)",s.fx.tenant,s.fx.fac,UUID.randomUUID(),d,p,UUID.randomUUID(),a.actorId(),AUTH);return null;})),"the database refuses a dose on a draft");
 }
 @SuppressWarnings("unchecked") private UUID firstDose(Map<String,Object> issued){return UUID.fromString((String)((Map<String,Object>)((List<Object>)issued.get("doses")).get(0)).get("doseId"));}
 @Test void lockDoseLocksTheOrderOnTheCallersTransactionAndDueDosesIsScoped()throws Exception{
  ready();s.configured();s.highAlert=false;var a=s.prescriber();UUID p=patient();s.assessAllergy(a,p);var au=s.authorized(a,p);
  UUID dose=firstDose(doses(a).issue(a,UUID.randomUUID(),au.order(),au.version(),List.of(T1),s.now()));
  try(Connection c=s.fx.scoped(a).open()){
   PatientSafetyState.lock(c,a,p);
   var v=doses(a).lockDose(c,a,dose).orElseThrow();
   assertEquals(au.order(),v.orderId());assertEquals("AUTHORIZED",v.status());assertEquals(au.version(),v.orderVersion());assertEquals(Set.of(),v.alertFlags());assertEquals(p,v.patientId());
   try(Connection other=s.fx.scoped(a).open()){
    exec(other,"SET LOCAL lock_timeout='200ms'");
    assertEquals("55P03",txSqlState(()->exec(other,"UPDATE medication_orders SET updated_at=now() WHERE order_id=?",au.order())),"the order row is held by the caller's transaction");
    other.rollback();
   }
   c.rollback();
  }
  var far=s.fx.who(s.fx.tenant,s.fx.fac2,union(CAPS,M07_CAPS));
  try(Connection c=s.fx.scoped(far).open()){assertTrue(doses(far).lockDose(c,far,dose).isEmpty());assertTrue(doses(far).dueDoses(c,far,p).isEmpty());c.rollback();}
  assertEquals(1,s.fx.inTx(a,c->doses(a).dueDoses(c,a,p)).size());
  s.svc(a).transition(a,UUID.randomUUID(),au.order(),au.version(),"HOLD","SYNTH_REASON",s.now(),s.now());
  var held=s.fx.inTx(a,c->doses(a).lockDose(c,a,dose)).orElseThrow();
  assertEquals("HELD",held.status());assertEquals(au.version()+1,held.orderVersion(),"the current version, so a stale M09 check is refused");
 }
 @Test void lockDoseReportsTheHighAlertFlagAndRefusesWhenDark()throws Exception{
  ready();s.configured();s.highAlert=true;var a=s.prescriber();var chk=s.fx.who(Set.of("medication:facility","medication:order:check","medication:read"));UUID p=patient();s.assessAllergy(a,p);
  UUID o=id(s.svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),s.now()),"orderId");s.svc(chk).independentCheck(chk,UUID.randomUUID(),o,1,s.now());s.svc(a).authorize(a,UUID.randomUUID(),o,1,rev(p),null,MedicationInteractions.ACK_NOT_CONFIGURED,null,s.now());
  UUID dose=firstDose(doses(a).issue(a,UUID.randomUUID(),o,2,List.of(T1),s.now()));
  assertEquals(Set.of(MedicationDoses.HIGH_ALERT_FLAG),s.fx.inTx(a,c->doses(a).lockDose(c,a,dose)).orElseThrow().alertFlags());
  var off=new MedicationDoses(s.fx.scoped(a),new ModuleGate("M08",Map.<String,String>of()::get));
  try(Connection c=s.fx.scoped(a).open()){refused("module_not_authorized",()->{try{off.lockDose(c,a,dose);}catch(SQLException e){throw new AssertionError(e);}});c.rollback();}
 }
}
