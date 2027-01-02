package org.medicuria.medication;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.medication.MedicationPorts.*;
import org.medicuria.medication.api.AcceptedUnknownInputs;
import org.medicuria.safety.*;
import org.medicuria.safety.PatientSafetyState.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.ServicePayment;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M08 prescribing and reconciliation on PostgreSQL (V060-V062, R060-R062). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Every public method first asks the ModuleGate. Authorization reference is stored on every row and audit entry.
 *
 * Decision protocol (architecture s7, s22.1): one transaction, PatientSafetyState.lock, read the rule package, lockAndRead the inputs that package requires, refuse or route to review unless snapshot.complete() or the prescriber named what is missing (V1217),
 * evaluate, record safetyRevision and the input versions, PatientSafetyState.advance, commit. Reads and display never feed a decision.
 * An order is in the reassessment queue when the patient's revision has passed the revision its last passing assessment left: the queue is derived under no lock and needs no dispatcher, so it cannot miss a change.
 * Hazards: H02 stale allergy/order, H04 incorrect unit/dose/rule.
 */
public final class MedicationJdbc extends MedicationSupport {
 private final DrugReferencePort drugs;private final RuleEvaluator evaluator;private final PatientStatePort states;
 public MedicationJdbc(BedOccupancyJdbc.Connections connections,ModuleGate gate,DrugReferencePort drugs,RuleEvaluator evaluator){this(connections,gate,drugs,evaluator,MedicationPorts.NO_PATIENT_STATE);}
 public MedicationJdbc(BedOccupancyJdbc.Connections connections,ModuleGate gate,DrugReferencePort drugs,RuleEvaluator evaluator,PatientStatePort states){
  super(connections,gate);this.drugs=Objects.requireNonNull(drugs);this.evaluator=Objects.requireNonNull(evaluator);this.states=Objects.requireNonNull(states);
 }

 // ------------------------------------------------------------------------------------------------ content
 private static final String VERSION_COLS="formulary_entry_id,formulary_version,medication_display,form_system,form_code,high_alert,priority,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,frequency_system,frequency_code,as_needed,duration_value,duration_unit_system,duration_unit_code,dispense_quantity_value,dispense_unit_system,dispense_unit_code,indication_diagnosis_id,indication_text,weight_value,weight_unit_system,weight_unit_code,controlled";
 private static Quantity q(ResultSet r,int i) throws SQLException {BigDecimal v=r.getBigDecimal(i);return v==null?null:new Quantity(v,r.getString(i+1),r.getString(i+2));}
 private static OrderContent content(ResultSet r,UUID patient,UUID encounter) throws SQLException {
  OrderInput in=new OrderInput(patient,encounter,r.getObject(1,UUID.class),r.getLong(2),r.getString(7),q(r,8),new Coding(r.getString(11),r.getString(12)),new Coding(r.getString(13),r.getString(14)),r.getBoolean(15),q(r,16),q(r,19),r.getObject(22,UUID.class),r.getString(23),q(r,24));
  return new OrderContent(in,r.getString(3),r.getString(4),r.getString(5),r.getBoolean(6),r.getBoolean(27));   // empty on a version written before V1390 reads as false
 }
 static OrderContent load(Connection c,TrustedAccessContext a,OrderHead h) throws SQLException {
  return SafetySql.one(c,"SELECT "+VERSION_COLS+" FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->content(r,h.patientId(),h.encounterId()),a.tenantId(),h.orderId(),h.version()).orElseThrow(()->new SafetyRefused("unavailable"));
 }
 /** Adds one version of an order. Versions are only ever added: a change to an order is a new row. */
 private static void insertVersion(Connection c,TrustedAccessContext a,UUID order,int version,String status,UUID command,OrderContent x,String reason,Instant effective,Instant now,String auth) throws SQLException {
  OrderInput o=x.in();
  SafetySql.exec(c,"INSERT INTO medication_order_versions (tenant_id,facility_id,order_id,version,status,command_id,"+VERSION_COLS+",reason_code,effective_at,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),order,version,status,command,o.formularyEntryId(),o.formularyVersion(),x.display(),x.formSystem(),x.formCode(),x.highAlert(),o.priority(),o.dose().value(),o.dose().unitSystem(),o.dose().unitCode(),
   o.route().system(),o.route().code(),o.frequency().system(),o.frequency().code(),o.asNeeded(),
   o.duration()==null?null:o.duration().value(),o.duration()==null?null:o.duration().unitSystem(),o.duration()==null?null:o.duration().unitCode(),
   o.dispense()==null?null:o.dispense().value(),o.dispense()==null?null:o.dispense().unitSystem(),o.dispense()==null?null:o.dispense().unitCode(),
   o.indicationDiagnosisId(),o.indicationText(),
   o.weight()==null?null:o.weight().value(),o.weight()==null?null:o.weight().unitSystem(),o.weight()==null?null:o.weight().unitCode(),x.controlled(),
   reason,effective,a.actorId(),now,auth);
 }
 private static void validateCodes(DrugReferencePort drugs,TrustedAccessContext a,OrderInput o){
  drugs.validateCoding(a,"DOSE_UNIT",o.dose().unitSystem(),o.dose().unitCode());
  drugs.validateCoding(a,"ROUTE",o.route().system(),o.route().code());
  drugs.validateCoding(a,"FREQUENCY",o.frequency().system(),o.frequency().code());
  if(o.duration()!=null)drugs.validateCoding(a,"DURATION_UNIT",o.duration().unitSystem(),o.duration().unitCode());
  if(o.dispense()!=null)drugs.validateCoding(a,"DISPENSE_UNIT",o.dispense().unitSystem(),o.dispense().unitCode());
  if(o.weight()!=null)drugs.validateCoding(a,"WEIGHT_UNIT",o.weight().unitSystem(),o.weight().unitCode());
 }
 /** M30 is consulted before the transaction opens so that no external call runs under the patient lock. */
 private OrderContent resolve(TrustedAccessContext a,OrderInput o){
  DrugReferencePort view=drugs.forDecision(a);
  validateCodes(view,a,o);
  ResolvedDrug d=view.resolve(a,o.formularyEntryId(),o.formularyVersion());
  if(d==null||!d.active())throw new SafetyRefused("formulary_entry_not_active");
  return new OrderContent(o,d.display(),d.formSystem(),d.formCode(),d.highAlert(),d.controlled());
 }
 private static String orderHash(OrderInput o){
  return MedicationModel.fingerprint(o.patientId(),o.encounterId(),o.formularyEntryId(),o.formularyVersion(),o.priority(),o.dose(),o.route(),o.frequency(),o.asNeeded(),o.duration(),o.dispense(),o.indicationDiagnosisId(),o.indicationText(),o.weight());
 }
 private static Map<String,Object> orderResult(UUID order,int version,String status,Long safetyRevision){return map("orderId",order.toString(),"version",(long)version,"status",status,"fhirStatus",MedicationModel.fhirStatus(status),"safetyRevision",safetyRevision);}
 /** supplySource travels with every change of the order, so the pharmacy feed leaves out an order that the department supplies from its own stock. */
 private static void orderEvent(Connection c,TrustedAccessContext a,UUID order,UUID patient,int version,String status,Long revision,UUID command) throws SQLException {
  // The supplier of this very version: a controlled medicine of a ward order stays with the pharmacy unless the hospital keeps it on the ward (V1641).
  String supply=org.medicuria.medication.api.OrderSupply.of(c,a.tenantId(),order,version);
  event(c,a,"medication_order",order,version,"medication.order.changed",command,map("orderId",order.toString(),"patientId",patient.toString(),"version",(long)version,"status",status,"safetyRevision",revision,"supplySource",supply));
 }
 private static SafetyInputChange change(UUID entity,long entityVersion,String input,String entityType,String state,String source,UUID command,String auth,Instant now){
  return new SafetyInputChange(MedicationModel.MODULE,input,entityType,entity,entityVersion,state,now,source,command,auth);
 }

 // ------------------------------------------------------------------------------------------------ draft
 public Map<String,Object> draft(TrustedAccessContext a,UUID command,OrderInput raw,Instant now){return draft(a,command,raw,null,now);}
 /** Which orders are for the ward and which go home (as FHIR MedicationRequest.category). */
 public static final Set<String> CATEGORIES=Set.of("INPATIENT","OUTPATIENT","DISCHARGE");
 /**
  * category null: the service reads it from the stay. In a bed it is a ward order, also while the discharge is planned or signed: only the prescriber says that a
  * medicine goes home (category DISCHARGE). Without a bed it is decided when the order is signed.
  */
 public Map<String,Object> draft(TrustedAccessContext a,UUID command,OrderInput raw,String category,Instant now){
  if(category!=null&&!CATEGORIES.contains(category))throw new SafetyRefused("invalid_order");
  String auth=gate.authorizationRef();need(a,"medication:prescribe");
  OrderInput o=MedicationModel.validate(raw);Objects.requireNonNull(command);
  OrderContent x=MedicationModel.inScope(a,o.patientId())?resolve(a,o):null;String hash=category==null?orderHash(o):MedicationModel.fingerprint(orderHash(o),category);   // outside the scope guarded refuses, or replays without the content
  return guarded(a,o.patientId(),"medication.draft",command,auth,"medication:prescribe",c->{
   PatientSafetyState.lock(c,a,o.patientId());
   var prior=replay(c,a,command,"medication.draft",hash);if(prior.isPresent())return prior.get();
   living(c,a,o.patientId());
   var stay=org.medicuria.facility.api.StayReads.now(c,a.tenantId(),a.facilityId(),o.encounterId());
   String kind=category!=null?category:stay.inBed()?"INPATIENT":null;
   UUID order=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO medication_orders (tenant_id,facility_id,order_id,patient_id,encounter_id,prescriber_id,current_version,status,category) VALUES (?,?,?,?,?,?,1,'DRAFT',?)",a.tenantId(),a.facilityId(),order,o.patientId(),o.encounterId(),a.actorId(),kind);
   insertVersion(c,a,order,1,"DRAFT",command,x,null,null,now,auth);
   orderEvent(c,a,order,o.patientId(),1,"DRAFT",null,command);
   return finish(c,a,command,"medication.draft",hash,auth,o.patientId(),orderResult(order,1,"DRAFT",null));
  });
 }
 /** Changes a draft before it is signed: a new version, same patient and same stay. Needs medication:prescribe. Refuses a signed order and a version the prescriber did not see. */
 public Map<String,Object> revise(TrustedAccessContext a,UUID command,UUID order,int ifVersion,OrderInput raw,Instant now){
  String auth=gate.authorizationRef();need(a,"medication:prescribe");
  OrderInput o=MedicationModel.validate(raw);Objects.requireNonNull(command);
  UUID patient=patientOf(a,order);String hash=MedicationModel.fingerprint(order,ifVersion,orderHash(o));
  OrderContent x=MedicationModel.inScope(a,patient)?resolve(a,o):null;
  return guarded(a,patient,"medication.revise",command,auth,"medication:prescribe",c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.revise",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!h.patientId().equals(o.patientId())||!h.encounterId().equals(o.encounterId()))throw new SafetyRefused("invalid_order");
   if(!"DRAFT".equals(h.status()))throw new SafetyRefused("illegal_state");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   int v=h.version()+1;
   insertVersion(c,a,order,v,"DRAFT",command,x,null,null,now,auth);
   SafetySql.exec(c,"UPDATE medication_orders SET current_version=? WHERE tenant_id=? AND order_id=?",v,a.tenantId(),order);
   orderEvent(c,a,order,patient,v,"DRAFT",null,command);
   return finish(c,a,command,"medication.revise",hash,auth,patient,orderResult(order,v,"DRAFT",null));
  });
 }

 // ------------------------------------------------------------------------------------------------ the safety guard
 /** refusal: why the rules could not run, kept only when the snapshot is incomplete (then evaluation is null). */
 private record Guard(RulePackage rules,Snapshot snapshot,Evaluation evaluation,SafetyRefused refusal){
  boolean complete(){return snapshot.complete();}
  List<String> gaps(){return MedicationUnknownInputs.gaps(snapshot,evaluation);}
  boolean rejected(){return evaluation!=null&&evaluation.verdict()==Verdict.REJECT;}
 }
 private record Target(UUID patient,java.util.function.Supplier<RuleEvaluator> evaluator){}
 /** The patient to lock, and how to fetch the rule content for this order's medicine before that lock, again for each attempt. Not fetched outside the patient scope: there guarded refuses, or replays without it, and an M30 refusal must not confirm the order. */
 private Target target(TrustedAccessContext a,UUID order){
  record Row(UUID patient,UUID entry,long version,boolean existing){}
  Row r=tx(c->SafetySql.one(c,"SELECT o.patient_id,v.formulary_entry_id,v.formulary_version,o.status IN ('AUTHORIZED','HELD') FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version WHERE o.tenant_id=? AND o.order_id=?",
   x->new Row(x.getObject(1,UUID.class),x.getObject(2,UUID.class),x.getLong(3),x.getBoolean(4)),a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found")));
  return new Target(r.patient(),()->!MedicationModel.inScope(a,r.patient())?null:r.existing()?evaluator.forExisting(a,r.entry(),r.version()):evaluator.forDecision(a,r.entry(),r.version()));
 }
 /** The active recorded allergies of a patient, with those of every record merged into it; the same rows feed the rules and the list the prescriber reads. Parameters: tenant, then the patient four times. */
 private static final String ACTIVE_ALLERGIES=" FROM allergy_intolerance_versions v WHERE v.tenant_id=? AND v.patient_id IN "
    // An allergy assigned to this patient after an M01 merge reversal is checked too. One assigned away is still checked: a check errs toward warning.
    +org.medicuria.registration.PatientMergeReversal.chartFiledUnder("allergy_intolerance_versions")
    +" AND (v.patient_id IN "+org.medicuria.registration.PatientMergeReversal.CHART+" OR "+org.medicuria.registration.PatientMergeReversal.chartOwner("allergy_intolerance_versions","v.allergy_id::text||':'||v.version","v.patient_id")+" IN "+org.medicuria.registration.PatientMergeReversal.CHART+") AND v.version=(SELECT max(m.version) FROM allergy_intolerance_versions m WHERE m.tenant_id=v.tenant_id AND m.facility_id=v.facility_id AND m.allergy_id=v.allergy_id) AND COALESCE(v.clinical_status,'active')='active' AND v.verification_status NOT IN ('refuted','entered-in-error')";
 private static List<MedicationAllergyReading.Allergy> recordedAllergies(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  // A coded allergy recorded without its words is shown by its code: it is never left out of the list.
  return SafetySql.query(c,"SELECT v.allergy_id,v.version,COALESCE(v.substance_display,v.substance_text,v.substance_code),v.intolerance_type,v.criticality,v.verification_status,v.substance_code IS NOT NULL"+ACTIVE_ALLERGIES+" ORDER BY 3,1",
   r->new MedicationAllergyReading.Allergy(r.getObject(1,UUID.class),r.getInt(2),r.getString(3),r.getString(4),r.getString(5),r.getString(6),r.getBoolean(7)),a.tenantId(),patient,patient,patient,patient);
 }
 /** What the prescriber reads before signing. Display only: authorize reads the list again under the patient lock and refuses a digest of an older one. */
 public Map<String,Object> allergyCheck(TrustedAccessContext a,UUID patient){
  gate.authorizationRef();need(a,"medication:read");
  if(outside(a,patient))throw new SafetyRefused("not_found");
  return tx(c->{
   currentRevision(c,a,patient);   // not_found for a patient this hospital does not hold, instead of an empty list that reads as "no allergy"
   var list=recordedAllergies(c,a,patient);String status=MedicationAllergyReading.status(c,a,patient);
   return map("patientId",patient.toString(),"allergies",MedicationAllergyReading.json(list),"confirmationRequired",MedicationAllergyReading.required(c,a,list,status),"allergyListDigest",MedicationAllergyReading.digest(list),
    "allergyStatus",status,"statusMustBeRecorded",MedicationAllergyReading.statusMustBeRecorded(c,a,list,status),"patientState",states.of(c,a,patient,Instant.now()).json());
  });
 }
 /** The routes the prescriber may choose for a formulary entry, from the reviewed rule package. No patient data. */
 public Map<String,Object> entryRoutes(TrustedAccessContext a,UUID entry,long version){
  gate.authorizationRef();need(a,"medication:prescribe");
  EntryRoutes r=drugs.routes(a,entry,version);List<Object> choices=new ArrayList<>();
  for(Coding x:r.choices())choices.add(map("system",x.system(),"code",x.code()));
  List<Object> weights=new ArrayList<>();
  for(Coding x:r.weightUnits())weights.add(map("system",x.system(),"code",x.code()));
  return map("formularyEntryId",entry.toString(),"formularyVersion",version,"entryRoute",r.entryRoute(),"choices",choices,"weightUnits",weights,"doseLimit",r.doseLimit());
 }
 private PatientFacts patientFacts(Connection c,TrustedAccessContext a,UUID patient,UUID order,Instant now) throws SQLException {
  List<String> codes=new ArrayList<>();boolean uncoded=false;
  for(String code:SafetySql.query(c,"SELECT COALESCE(v.substance_system||'|'||v.substance_code,'')"+ACTIVE_ALLERGIES+" ORDER BY 1",r->r.getString(1),a.tenantId(),patient,patient,patient,patient))
   if(code.isEmpty())uncoded=true;else codes.add(code);
  return new PatientFacts(codes,uncoded,SafetySql.query(c,"SELECT DISTINCT v.formulary_entry_id::text FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version WHERE o.tenant_id=? AND o.patient_id IN "+org.medicuria.registration.PatientMergeReversal.CHART+" AND o.status IN ('AUTHORIZED','HELD') AND o.order_id<>? ORDER BY 1",r->r.getString(1),a.tenantId(),patient,order),states.of(c,a,patient,now));
 }
 /**
  * Runs the rules for one order under the patient's safety lock.
  * With missing or stale inputs the result is kept as incomplete, with the refusal, so the caller can ask the prescriber; with complete inputs a rule failure is raised.
  */
 private Guard evaluate(Connection c,TrustedAccessContext a,UUID patient,UUID order,RuleEvaluator evaluator,OrderContent x,Instant now) throws SQLException {
  PatientSafetyState.lock(c,a,patient);
  RulePackage rules=MedicationConfig.activeRules(c,a.tenantId()).orElseThrow(()->new SafetyRefused("rule_package_unconfigured"));
  @SuppressWarnings("unchecked") List<String> required=(List<String>)rules.payload().get("requiredInputIds");
  Snapshot s=PatientSafetyState.lockAndRead(c,a,patient,required,now);
  if(s.displayOnly())throw new SafetyRefused("unavailable");
  // The rules run also when something is missing: what is known still warns (V1217).
  try{
   Evaluation e=evaluator.evaluate(rules,x,s,patientFacts(c,a,patient,order,now));
   if(e==null||e.verdict()==null)throw new SafetyRefused("rule_evaluator_unconfigured");
   return new Guard(rules,s,e,null);
  }catch(SafetyRefused refusal){
   if(s.complete())throw refusal;
   return new Guard(rules,s,null,refusal);
  }
 }
 private static String inputVersionsJson(Snapshot s){
  List<Object> out=new ArrayList<>();
  for(InputView v:s.inputs())out.add(map("inputId",v.inputId(),"sourceModule",v.sourceModule(),"entityId",str(v.entityId()),"entityVersion",v.entityVersion(),"state",v.state(),"missing",v.missing(),"stale",v.stale()));
  return SafetyJson.render(out);
 }
 private static String findingsJson(Evaluation e){
  List<Object> out=new ArrayList<>();
  if(e!=null)for(Finding f:e.findings())out.add(map("code",f.code(),"severity",f.severity(),"detailRef",f.detailRef()));
  return SafetyJson.render(out);
 }
 /** What an override reason answered: the findings, the patient facts that produced them, and the allergy list. Null when the evaluator does not name its facts. */
 private static String overrideBasis(Connection c,TrustedAccessContext a,UUID patient,Guard g) throws SQLException {
  return g.evaluation()==null||g.evaluation().basis()==null?null:MedicationModel.fingerprint(findingsJson(g.evaluation()),g.evaluation().basis(),MedicationAllergyReading.digest(recordedAllergies(c,a,patient)));
 }
 /** The reason given at the latest signing, only when it answered exactly this and the hospital still accepts it. The database compares the same (V1217). */
 private static Optional<String> sameOverride(Connection c,TrustedAccessContext a,OrderHead h,Guard g) throws SQLException {
  String basis=overrideBasis(c,a,h.patientId(),g);
  if(basis==null)return Optional.empty();
  var signed=SafetySql.one(c,"SELECT outcome,override_basis,override_reason_code FROM medication_safety_assessments WHERE tenant_id=? AND order_id=? AND kind='AUTHORIZE' ORDER BY order_version DESC LIMIT 1",r->new String[]{r.getString(1),r.getString(2),r.getString(3)},a.tenantId(),h.orderId());
  if(signed.isEmpty()||!"OVERRIDDEN".equals(signed.get()[0])||!basis.equals(signed.get()[1]))return Optional.empty();
  return g.rules().payload().get("overrideReasonCodes") instanceof List<?> l&&l.contains(signed.get()[2])?Optional.of(signed.get()[2]):Optional.empty();
 }
 private static UUID recordAssessment(Connection c,TrustedAccessContext a,OrderHead h,int orderVersion,UUID command,String kind,Guard g,String outcome,String override,List<String> accepted,Long post,Instant now,String auth) throws SQLException {
  return recordAssessment(c,a,h,orderVersion,command,kind,g,outcome,override,accepted,post,null,List.of(),null,now,auth);
 }
 /** triggeredBy: the command of the person after whose action the service assessed the order by itself (V1230); null when a person asked for the assessment.
  *  matches and matchReason: the new allergies the medicine matches at a reassessment, and why the prescriber goes on (V1390). */
 private static UUID recordAssessment(Connection c,TrustedAccessContext a,OrderHead h,int orderVersion,UUID command,String kind,Guard g,String outcome,String override,List<String> accepted,Long post,UUID triggeredBy,List<MedicationAllergyMatch.Match> matches,String matchReason,Instant now,String auth) throws SQLException {
  UUID id=UUID.randomUUID();Snapshot s=g.snapshot();
  SafetySql.exec(c,"INSERT INTO medication_safety_assessments (tenant_id,facility_id,assessment_id,order_id,order_version,patient_id,command_id,kind,safety_revision,post_revision,registry_version,rule_package_version,rule_package_hash,input_versions,missing_input_ids,stale_input_ids,snapshot_complete,outcome,findings,override_reason_code,accepted_unknown_inputs,override_basis,triggered_by_command,matched_allergies,allergy_match_reason,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?::jsonb,?,?,?,?,?::jsonb,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,h.orderId(),orderVersion,h.patientId(),command,kind,s.safetyRevision(),post,s.registryVersion(),g.rules().version(),g.rules().hash(),inputVersionsJson(s),
   c.createArrayOf("text",s.missingInputIds().toArray()),c.createArrayOf("text",s.staleInputIds().toArray()),s.complete(),outcome,findingsJson(g.evaluation()),override,c.createArrayOf("text",accepted.toArray()),"OVERRIDDEN".equals(outcome)?overrideBasis(c,a,h.patientId(),g):null,triggeredBy,matches.isEmpty()?null:SafetyJson.render(MedicationAllergyMatch.json(matches)),matches.isEmpty()?null:matchReason,a.actorId(),now,auth);
  if(g.evaluation()!=null)ContentPin.record(c,a,ContentPin.ASSESSMENT,id,g.evaluation().contentPins(),now,auth);
  return id;
 }
 private static Map<String,Object> assessmentResult(UUID id,String outcome,Guard g,Long post){
  return map("assessmentId",id.toString(),"outcome",outcome,"safetyRevision",g.snapshot().safetyRevision(),"postRevision",post,"registryVersion",(long)g.snapshot().registryVersion(),"rulePackageVersion",(long)g.rules().version(),"rulePackageHash",g.rules().hash(),
   "missingInputIds",g.snapshot().missingInputIds(),"staleInputIds",g.snapshot().staleInputIds());
 }
 private static String outcomeOf(Guard g){
  if(!g.complete())return "INPUTS_INCOMPLETE";
  return switch(g.evaluation().verdict()){case PASS->"PASS";case REVIEW_REQUIRED->"REVIEW_REQUIRED";case REJECT->"REJECT";};
 }

 /** S03 "Request safety assessment". An incomplete snapshot is not an error here: it is recorded and routed to review, and the order cannot be authorized on it. */
 public Map<String,Object> requestAssessment(TrustedAccessContext a,UUID command,UUID order,int ifVersion,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:assess");
  String hash=MedicationModel.fingerprint(order,ifVersion);Target t=target(a,order);UUID patient=t.patient();
  return guarded(a,patient,"medication.assess",command,auth,"medication:assess",t.evaluator(),(rulesOf,fresh)->c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.assess",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!Set.of("DRAFT","HELD").contains(h.status()))throw new SafetyRefused("illegal_state");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   fresh.use();Guard g=evaluate(c,a,patient,order,rulesOf,load(c,a,h),now);
   String outcome=outcomeOf(g);
   UUID id=recordAssessment(c,a,h,h.version(),command,"REQUEST",g,outcome,null,List.of(),null,now,auth);
   Map<String,Object> out=assessmentResult(id,outcome,g,null);List<String> gaps=g.gaps();
   out.put("unknownInputs",gaps);out.put("doctorMayProceed",!gaps.isEmpty()&&!g.rejected()&&MedicationUnknownInputs.allowed(c,a));
   return finish(c,a,command,"medication.assess",hash,auth,patient,out);
  });
 }

 /** Independent double-check of one exact version. Bound to that version: any revision needs a fresh check. */
 public Map<String,Object> independentCheck(TrustedAccessContext a,UUID command,UUID order,int ifVersion,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:order:check");
  String hash=MedicationModel.fingerprint(order,ifVersion);UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.check",command,auth,"medication:order:check",c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.check",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!Set.of("DRAFT","HELD").contains(h.status()))throw new SafetyRefused("illegal_state");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(a.actorId().equals(h.prescriberId()))throw new SafetyRefused("maker_checker_violation");
   SafetySql.exec(c,"INSERT INTO medication_independent_checks (tenant_id,facility_id,order_id,order_version,checked_by,command_id,checked_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),order,h.version(),a.actorId(),command,now,auth);
   return finish(c,a,command,"medication.check",hash,auth,patient,map("orderId",order.toString(),"checkedVersion",(long)h.version()));
  });
 }

 /** S04 "Authorize reviewed order". basisRevision is the revision the reviewer saw: if the patient has moved on the answer is stale_revision and the reviewer must look again (R01, no stale authorization presented as current). */
 /**
  * S04 "Authorize reviewed order". Drug-drug interactions are screened under the same lock (MedicationInteractions): with no approved interaction content the prescriber must send
  * interactionAcknowledgement=SCREENING_NOT_CONFIGURED ("not checked"); a finding the content marks OVERRIDE_REQUIRED needs interactionOverrideReasonCode from the content's reviewed list.
  * acceptedUnknown names the missing safety information the prescriber goes on without (MedicationUnknownInputs); confirming that the allergies cannot be known names that input by itself.
  * allergiesRead is the digest of the allergy list the prescriber read (MedicationAllergyReading); required when the patient has a recorded allergy, or was never assessed, and the hospital setting is on.
  */
 public Map<String,Object> authorize(TrustedAccessContext a,UUID command,UUID order,int ifVersion,long basisRevision,String overrideReason,String interactionAck,String interactionOverride,Instant now){return authorize(a,command,order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride,null,now);}
 public Map<String,Object> authorize(TrustedAccessContext a,UUID command,UUID order,int ifVersion,long basisRevision,String overrideReason,String interactionAck,String interactionOverride,String allergiesRead,Instant now){return authorize(a,command,order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride,allergiesRead,null,now);}
 public Map<String,Object> authorize(TrustedAccessContext a,UUID command,UUID order,int ifVersion,long basisRevision,String overrideReason,String interactionAck,String interactionOverride,String allergiesRead,Collection<String> acceptedUnknown,Instant now){return authorize(a,command,order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride,allergiesRead,acceptedUnknown,null,now);}
 /** allergyMatchReason: why the prescriber goes on although the medicine matches a recorded allergy by name or family (MedicationAllergyMatch); asked only then. */
 public Map<String,Object> authorize(TrustedAccessContext a,UUID command,UUID order,int ifVersion,long basisRevision,String overrideReason,String interactionAck,String interactionOverride,String allergiesRead,Collection<String> acceptedUnknown,String allergyMatchReason,Instant now){
  Map<String,Object> out=sign(a,command,order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride,allergiesRead,acceptedUnknown,MedicationAllergyMatch.reason(allergyMatchReason),now);
  recheckOthers(a,command,null,order,now);
  return out;
 }
 /**
  * Signs an order: DRAFT or HELD becomes AUTHORIZED. Needs medication:authorize, and medication:override to answer a warning.
  * Under one patient lock it runs the rules, the interaction screening, the allergy reading and, where the hospital asks for it, the second check of a high-alert medicine.
  * The same transaction writes the new version, the assessment, the safety revision, the outbox event and the ward doses.
  */
 private Map<String,Object> sign(TrustedAccessContext a,UUID command,UUID order,int ifVersion,long basisRevision,String overrideReason,String interactionAck,String interactionOverride,String allergiesRead,Collection<String> acceptedUnknown,String matchReason,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:authorize");
  if(overrideReason!=null)MedicationModel.reason(overrideReason);
  if(interactionOverride!=null)MedicationModel.reason(interactionOverride);
  if(interactionAck!=null&&!MedicationInteractions.ACK_NOT_CONFIGURED.equals(interactionAck))throw new SafetyRefused("invalid_request");
  if(allergiesRead!=null&&!allergiesRead.matches("[0-9a-f]{64}"))throw new SafetyRefused("invalid_request");
  SortedSet<String> named=MedicationUnknownInputs.named(acceptedUnknown);
  // Without a confirmation the fingerprint is the one of before V1211, so a command sent then still replays.
  String asked=!named.isEmpty()?MedicationModel.fingerprint(order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride,allergiesRead,List.copyOf(named)):allergiesRead==null?MedicationModel.fingerprint(order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride):MedicationModel.fingerprint(order,ifVersion,basisRevision,overrideReason,interactionAck,interactionOverride,allergiesRead);
  String hash=matchReason==null?asked:MedicationModel.fingerprint(asked,matchReason);Target t=target(a,order);UUID patient=t.patient();
  return guarded(a,patient,"medication.authorize",command,auth,"medication:authorize",t.evaluator(),(rulesOf,fresh)->c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.authorize",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!Set.of("DRAFT","HELD").contains(h.status()))throw new SafetyRefused("illegal_state");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(l.revision()!=basisRevision)throw new SafetyRefused("stale_revision");
   living(c,a,patient);
   OrderContent x=load(c,a,h);
   fresh.use();Guard g=evaluate(c,a,patient,order,rulesOf,x,now);
   var allergies=recordedAllergies(c,a,patient);String allergyStatus=MedicationAllergyReading.status(c,a,patient);
   if(g.rejected())throw new SafetyRefused("rule_rejected");
   // Missing information: the prescriber goes on only when everything missing was named, and the hospital allows it (V1217). The digest itself is compared below.
   SortedSet<String> known=new TreeSet<>(named);
   if(allergiesRead!=null&&MedicationAllergyReading.unknown(allergies,allergyStatus))known.add(MedicationUnknownInputs.ALLERGY_STATUS);
   List<String> gaps=g.gaps();boolean goOn=!gaps.isEmpty()&&known.containsAll(gaps)&&MedicationUnknownInputs.allowed(c,a);
   if(!g.complete()&&!goOn)throw new SafetyRefused("safety_inputs_incomplete");
   if(g.evaluation()==null)throw g.refusal();
   boolean undecidedAccepted=goOn&&MedicationUnknownInputs.undecided(g.evaluation());
   String outcome=g.evaluation().verdict()==Verdict.PASS||undecidedAccepted&&!MedicationUnknownInputs.fired(g.evaluation())?"PASS":"REVIEW_REQUIRED";
   if("REVIEW_REQUIRED".equals(outcome)){
    if(overrideReason==null)throw new SafetyRefused("review_required");
    need(a,"medication:override");
    @SuppressWarnings("unchecked") List<String> allowed=(List<String>)g.rules().payload().get("overrideReasonCodes");
    if(!(g.evaluation().overridable()||undecidedAccepted)||!allowed.contains(overrideReason))throw new SafetyRefused("override_not_permitted");
    outcome="OVERRIDDEN";
   }else if(overrideReason!=null)throw new SafetyRefused("override_not_permitted");
   MedicationInteractions.Screen interactions=MedicationInteractions.screen(c,a,patient,order,h.version());
   MedicationInteractions.enforce(interactions,a,interactionAck,interactionOverride);
   MedicationAllergyReading.enforce(MedicationAllergyReading.required(c,a,allergies,allergyStatus),allergies,allergiesRead);
   // V1357: the medicine itself matches a recorded allergy by name or family. The doctor goes on with a reason; the setting is the one of the reading.
   var matches=MedicationAllergyMatch.find(x.display(),allergies,MedicationAllergyMatch.families(c));
   if(!matches.isEmpty()&&matchReason==null&&MedicationAllergyReading.required(c,a,allergies,allergyStatus))throw new SafetyRefused(MedicationAllergyMatch.NOT_ANSWERED);
   // V1219: a second person checks a high-alert prescription only where the hospital asks for it. The automatic checks above always ran.
   if(x.highAlert()&&WorkflowRules.on(c,a,WorkflowRule.MEDICATION_HIGH_ALERT_SECOND_CHECK)){
    var checker=SafetySql.one(c,"SELECT checked_by FROM medication_independent_checks WHERE tenant_id=? AND order_id=? AND order_version=?",r->r.getObject(1,UUID.class),a.tenantId(),order,h.version());
    if(checker.isEmpty())throw new SafetyRefused("independent_check_required");
    if(checker.get().equals(a.actorId()))throw new SafetyRefused("maker_checker_violation");
   }
   int v=h.version()+1;
   Advance adv=PatientSafetyState.advance(c,a,l,change(order,v,MedicationModel.INPUT_ACTIVE_ORDERS,MedicationModel.ENTITY_TYPE,"ORDERS_CHANGED","M08:authorize",command,auth,now),l.revision(),now);
   insertVersion(c,a,order,v,"AUTHORIZED",command,x,overrideReason,null,now,auth);
   UUID id=recordAssessment(c,a,h,v,command,"AUTHORIZE",g,outcome,"OVERRIDDEN".equals(outcome)?overrideReason:null,goOn?gaps:List.of(),adv.safetyRevision(),now,auth);
   MedicationInteractions.record(c,a,command,order,v,patient,MedicationInteractions.STAGE_PRESCRIBE,interactions,interactionOverride,now,auth);
   MedicationAllergyReading.record(c,a,command,order,v,patient,allergies,allergyStatus,allergiesRead!=null,matches,matchReason,now,auth);
   SafetySql.exec(c,"UPDATE medication_orders SET current_version=?,status='AUTHORIZED',authorized_by=?,assessed_post_revision=? WHERE tenant_id=? AND order_id=?",v,a.actorId(),adv.safetyRevision(),a.tenantId(),order);
   orderEvent(c,a,order,patient,v,"AUTHORIZED",adv.safetyRevision(),command);
   int doses=scheduleDoses(c,a,order,h.encounterId(),x,command,now);
   Map<String,Object> out=orderResult(order,v,"AUTHORIZED",l.revision());
   out.put("postRevision",adv.safetyRevision());out.put("assessmentId",id.toString());out.put("outcome",outcome);out.put("interactionScreening",interactions.status());out.put("dosesScheduled",(long)doses);
   return finish(c,a,command,"medication.authorize",hash,auth,patient,out);
  });
 }

 /** A recorded death ends prescribing; stopping, dose records and results stay possible. */
 private static void living(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  if(org.medicuria.registration.api.DeathMarks.deceased(c,a.tenantId(),patient))throw new SafetyRefused(org.medicuria.registration.api.DeathMarks.REFUSAL);
 }
 /**
  * The doses of a ward order, in the transaction that signs it, at the hospital's round times (V1240). Nothing for an as-needed order, an order to take home, a patient
  * who is not in a bed, or a frequency that cannot be turned into times: the medicine round lists those that wait for times. An order signed again after a pause keeps the
  * doses it still has, and the end of its course is counted from the first signature.
  */
 private static int scheduleDoses(Connection c,TrustedAccessContext a,UUID order,UUID encounter,OrderContent x,UUID command,Instant now) throws SQLException {
  if(x.in().asNeeded())return 0;
  String category=SafetySql.one(c,"SELECT COALESCE(category,'') FROM medication_orders WHERE tenant_id=? AND order_id=?",r->r.getString(1),a.tenantId(),order).orElse("");
  var stay=org.medicuria.facility.api.StayReads.now(c,a.tenantId(),a.facilityId(),encounter);
  if(!stay.inBed()||!category.isEmpty()&&!category.equals("INPATIENT"))return 0;
  return MedicationDoses.generate(c,a,order,x,command,now);
 }
 /** Reasons of a stop that the end of the stay makes. */
 public static final String STOP_DEATH="PATIENT_DIED",STOP_STAY="STAY_ENDED";
 /**
  * The stay ended: its open orders stop here, on the caller's transaction, so no dose stays due. A death stops every open order of the patient; otherwise the ward orders of
  * this visit stop and what goes home stays. The service's own step after a person's permitted command, like recheckOthers: no medication capability is asked or given.
  */
 void stopForStay(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,boolean death,Instant now) throws SQLException {
  if(!gate.enabled())return;
  String auth=gate.authorizationRef(),reason=death?STOP_DEATH:STOP_STAY;
  // An order written before V1240 has no category: it was for the ward when it has doses.
  String which=" FROM medication_orders o WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=? AND o.status IN ('DRAFT','AUTHORIZED','HELD') AND (? OR (o.encounter_id=? AND (o.category='INPATIENT' OR (o.category IS NULL AND EXISTS "
   +"(SELECT 1 FROM medication_order_doses d WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id)))))";
  if(SafetySql.one(c,"SELECT 1"+which+" LIMIT 1",r->1,a.tenantId(),a.facilityId(),patient,death,encounter).isEmpty())return;
  PatientSafetyState.lock(c,a,patient);
  for(UUID order:SafetySql.query(c,"SELECT o.order_id"+which+" ORDER BY o.order_id",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),patient,death,encounter)){
   UUID step=UUID.nameUUIDFromBytes(("M08:stay|"+command+"|"+order).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   OrderHead h=lockOrder(c,a,order);
   boolean draft="DRAFT".equals(h.status());String target=draft?"CANCELLED":"DISCONTINUED",op=draft?"medication.cancel":"medication.discontinue";
   int v=h.version()+1;OrderContent x=load(c,a,h);Long revision=null;
   raiseStops(c,a,order,reason,step);
   if(!draft){
    long seen=currentRevision(c,a,patient);
    revision=PatientSafetyState.advance(c,a,new Locked(a.tenantId(),a.facilityId(),patient,seen),change(order,v,MedicationModel.INPUT_ACTIVE_ORDERS,MedicationModel.ENTITY_TYPE,"ORDERS_CHANGED","M08:"+op,step,auth,now),seen,now).safetyRevision();
   }
   insertVersion(c,a,order,v,target,step,x,reason,now,now,auth);
   SafetySql.exec(c,"UPDATE medication_orders SET current_version=?,status=? WHERE tenant_id=? AND order_id=?",v,target,a.tenantId(),order);
   orderEvent(c,a,order,patient,v,target,revision,step);
   SafetyAudit.record(c,a,patient,MedicationModel.MODULE,op,step,auth,"OK",reason.toLowerCase(Locale.ROOT));
  }
 }

 /** Refusals of one order that say nothing about the next one. */
 private static final Set<String> THIS_ORDER_ONLY=Set.of("not_review_required","illegal_state","not_found",MedicationAllergyReading.CHANGED,"formulary_entry_not_active","stale_version");
 /**
  * A new prescription, a stop, a reconciliation, an allergy change or a recorded dose moves the patient's safety revision on, and the pharmacy and the ward then refuse every
  * other order until it is assessed again. This runs that assessment for them at once. What passes is cleared; everything else stays in the doctor's list.
  * It runs right after the commit, one transaction for each order, because the rule content is read before the patient lock and because each one then takes
  * the usual locks (patient, then order): two doctors can wait for each other but never block each other. It changes no version, no quantity and no release, so
  * an order that is partly dispensed keeps what was given. A failure here never undoes the change that was saved: the orders just wait for the doctor.
  * patient may be null when except names the order. Repeating the command repeats only what is left.
  * This is the service's own step, so a nurse who records a dose does not need medication:assess and does not receive it: the person cannot ask for an assessment,
  * give a reason or change the outcome. It is kept as what it is: operation medication.reassess.automatic, with the person whose action caused it and the command of
  * that action (triggered_by_command). Patient scope, row-level security, the module gate and every check are the same as for a doctor.
  */
 public void recheckOthers(TrustedAccessContext a,UUID command,UUID ofPatient,UUID except,Instant now){
  if(!gate.enabled())return;
  // The person's own act is saved already. With several prescriptions, or a slow content service, this took longer than the web server waits, and a nurse who
  // recorded a refused dose read that it was not known whether it was saved. So the answer waits a short time only; the assessment goes on by itself.
  Thread work=Thread.ofVirtual().name("medication-recheck").start(()->recheckNow(a,command,ofPatient,except,now));
  try{work.join(RECHECK_ANSWER_WAIT);}catch(InterruptedException e){Thread.currentThread().interrupt();}
 }
 /** Software timing, not a hospital choice: usually the assessment is done within it, and the page that is read next shows its result. */
 private static final java.time.Duration RECHECK_ANSWER_WAIT=java.time.Duration.ofSeconds(2);
 private void recheckNow(TrustedAccessContext a,UUID command,UUID ofPatient,UUID except,Instant now){
  try{
   UUID patient=ofPatient!=null?ofPatient:patientOf(a,except);
   if(outside(a,patient))return;
   tellPrescribers(a,command,patient);
   List<UUID> waiting=tx(c->SafetySql.query(c,"SELECT o.order_id FROM medication_orders o JOIN patient_safety_state s ON s.tenant_id=o.tenant_id AND s.patient_id=o.patient_id WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=? AND o.status IN ('AUTHORIZED','HELD') AND s.safety_revision>COALESCE(o.assessed_post_revision,0) ORDER BY o.order_id",
    r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),patient));
   for(UUID order:waiting){
    if(order.equals(except))continue;
    try{reassess(a,UUID.nameUUIDFromBytes(("M08:recheck|"+command+"|"+order).getBytes(java.nio.charset.StandardCharsets.UTF_8)),order,null,now,command);}
    catch(SafetyRefused r){if(!THIS_ORDER_ONLY.contains(r.code()))return;}   // the content service or the lock is not available: the next order would only wait for the same answer
   }
  }catch(RuntimeException left){/* the orders stay in the reassessment list, which is derived from the revision */}
 }

 /**
  * An allergy recorded or changed after the signing stops an order until its prescriber answers: the prescriber gets one message (M37, PharmacyQuestionRelay). The
  * event id is made of the patient, the prescriber and the allergy list, so one list gives one message for all their orders, whatever is repeated later. On its own,
  * before the re-check: that one needs the content service and may not get this far. A failure undoes nothing; the next change of the patient tries again.
  */
 private void tellPrescribers(TrustedAccessContext a,UUID command,UUID patient){
  try{
   tx(c->{
    var allergies=recordedAllergies(c,a,patient);Set<UUID> told=new HashSet<>();
    if(allergies.isEmpty())return null;
    for(UUID[] o:SafetySql.query(c,"SELECT o.order_id,o.prescriber_id FROM medication_orders o WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=? AND o.status IN ('AUTHORIZED','HELD') ORDER BY o.order_id",
      r->new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)},a.tenantId(),a.facilityId(),patient)){
     if(told.contains(o[1])||!stoppedByNewAllergy(c,a,o[0],allergies))continue;
     told.add(o[1]);
     UUID event=UUID.nameUUIDFromBytes(("M08:allergy|"+patient+"|"+o[1]+"|"+MedicationAllergyReading.digest(allergies)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
     SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb) ON CONFLICT DO NOTHING",
      a.tenantId(),a.facilityId(),event,PharmacyQuestionRelay.AGGREGATE,event,PharmacyQuestionRelay.ALLERGY,command,SafetyJson.render(map("recipientId",o[1].toString())));
    }
    return null;
   });
  }catch(RuntimeException left){System.getLogger(MedicationJdbc.class.getName()).log(System.Logger.Level.WARNING,"The prescribers were not told of a new allergy; the orders stay in their reassessment list");}
 }
 /** Signed without this allergy, and not answered since: a doctor's own reassessment after the allergy clears the order. */
 private static boolean stoppedByNewAllergy(Connection c,TrustedAccessContext a,UUID order,List<MedicationAllergyReading.Allergy> allergies) throws SQLException {
  return MedicationAllergyReading.newSinceSigning(c,a,order,allergies)
   &&SafetySql.one(c,"SELECT 1 FROM medication_orders o JOIN patient_safety_state s ON s.tenant_id=o.tenant_id AND s.patient_id=o.patient_id WHERE o.tenant_id=? AND o.order_id=? AND s.safety_revision>COALESCE(o.assessed_post_revision,0)",r->1,a.tenantId(),order).isPresent();
 }

 /** S07 "Reassess affected order". A PASS clears the order from the queue, and so does the reason given at signing when it answers exactly the same findings. No new version and no revision: assessing changes no input. */
 public Map<String,Object> reassess(TrustedAccessContext a,UUID command,UUID order,Instant now){return reassess(a,command,order,null,now);}
 /**
  * allergyMatchReason: why the prescriber goes on although the medicine matches an allergy that was recorded or changed after the signing (MedicationAllergyMatch). The
  * same question as at signing; without the reason the order is not cleared. Match and reason are kept on the assessment.
  */
 public Map<String,Object> reassess(TrustedAccessContext a,UUID command,UUID order,String allergyMatchReason,Instant now){return reassess(a,command,order,MedicationAllergyMatch.reason(allergyMatchReason),now,null);}
 /** triggeredBy is set when the service does it by itself: nobody is looking at the order, so an allergy that the prescriber did not read when signing it is never cleared this way. */
 private Map<String,Object> reassess(TrustedAccessContext a,UUID command,UUID order,String matchReason,Instant now,UUID triggeredBy){
  boolean automatic=triggeredBy!=null;String op=automatic?"medication.reassess.automatic":"medication.reassess",capability=automatic?null:"medication:assess";
  String auth=gate.authorizationRef();Objects.requireNonNull(command);if(!automatic)need(a,"medication:assess");
  String hash=matchReason==null?MedicationModel.fingerprint(order):MedicationModel.fingerprint(order,matchReason);Target t=target(a,order);UUID patient=t.patient();
  return guarded(a,patient,op,command,auth,capability,t.evaluator(),(rulesOf,fresh)->c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,op,hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!Set.of("AUTHORIZED","HELD").contains(h.status()))throw new SafetyRefused("illegal_state");
   if(h.assessedPost()!=null&&h.assessedPost()>=l.revision())throw new SafetyRefused("not_review_required");
   var allergies=recordedAllergies(c,a,patient);boolean newAllergy=MedicationAllergyReading.newSinceSigning(c,a,order,allergies);
   if(automatic&&newAllergy)throw new SafetyRefused(MedicationAllergyReading.CHANGED);
   OrderContent x=load(c,a,h);
   List<MedicationAllergyMatch.Match> matches=newAllergy?MedicationAllergyMatch.find(x.display(),allergies,MedicationAllergyMatch.families(c)):List.of();
   fresh.use();Guard g=evaluate(c,a,patient,order,rulesOf,x,now);
   String outcome=outcomeOf(g);List<String> gaps=g.gaps();
   // The prescriber already said, when signing this order, that this information could not be known: the same gap does not stop the order again.
   boolean answerable=g.evaluation()!=null&&!g.rejected()&&(g.evaluation().verdict()==Verdict.PASS||g.evaluation().overridable()||MedicationUnknownInputs.undecided(g.evaluation()));
   boolean covered=!gaps.isEmpty()&&answerable&&AcceptedUnknownInputs.forOrder(c,a.tenantId(),order).containsAll(gaps)&&MedicationUnknownInputs.allowed(c,a);
   String reason=null;
   if(covered&&!MedicationUnknownInputs.fired(g.evaluation()))outcome="PASS";
   else if(answerable&&(covered||gaps.isEmpty())&&g.evaluation().verdict()==Verdict.REVIEW_REQUIRED){
    reason=sameOverride(c,a,h,g).orElse(null);
    if(reason!=null)outcome="OVERRIDDEN";
   }
   boolean cleared=Set.of("PASS","OVERRIDDEN").contains(outcome);
   if(cleared&&!matches.isEmpty()&&matchReason==null)throw new SafetyRefused(MedicationAllergyMatch.NOT_ANSWERED);
   UUID id=recordAssessment(c,a,h,h.version(),command,"REASSESS",g,outcome,reason,covered&&cleared?gaps:List.of(),null,triggeredBy,matches,matchReason,now,auth);
   if(cleared){
    SafetySql.exec(c,"UPDATE medication_orders SET assessed_post_revision=? WHERE tenant_id=? AND order_id=?",l.revision(),a.tenantId(),order);
    MedicationRelease.liftStops(c,a,h,patient,order,command,now);
   }
   return finish(c,a,command,op,hash,auth,patient,assessmentResult(id,outcome,g,null));
  });
 }

 // ------------------------------------------------------------------------------------------------ lifecycle
 /**
  * S06 hold, cancel, discontinue, and complete. Cancellation is a lifecycle state and separate from fulfilment: a consumed ticket gets a stop row and a stop_requested event in this transaction (architecture 22.2).
  * A draft never reached the active list, so cancelling one advances no revision and needs no registry.
  */
 public Map<String,Object> transition(TrustedAccessContext a,UUID command,UUID order,int ifVersion,String action,String reasonCode,Instant effectiveAt,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:lifecycle");
  if(action==null||!MedicationModel.TRANSITIONS.contains(action))throw new SafetyRefused("invalid_order");
  MedicationModel.reason(reasonCode);
  if(effectiveAt==null)throw new SafetyRefused("invalid_order");
  String target=switch(action){case "HOLD"->"HELD";case "COMPLETE"->"COMPLETED";case "DISCONTINUE"->"DISCONTINUED";default->"CANCELLED";};
  String op="medication."+action.toLowerCase(Locale.ROOT),hash=MedicationModel.fingerprint(order,ifVersion,action,reasonCode,effectiveAt);UUID patient=patientOf(a,order);
  Map<String,Object> done=guarded(a,patient,op,command,auth,"medication:lifecycle",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,op,hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   boolean legal=switch(action){case "HOLD"->"AUTHORIZED".equals(h.status());case "CANCEL"->Set.of("DRAFT","AUTHORIZED","HELD").contains(h.status());default->Set.of("AUTHORIZED","HELD").contains(h.status());};
   if(!legal)throw new SafetyRefused("illegal_state");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   int v=h.version()+1;OrderContent x=load(c,a,h);Long revision=null;
   if(!"COMPLETE".equals(action))raiseStops(c,a,order,reasonCode,command);
   if(!"DRAFT".equals(h.status())){
    Advance adv=PatientSafetyState.advance(c,a,l,change(order,v,MedicationModel.INPUT_ACTIVE_ORDERS,MedicationModel.ENTITY_TYPE,"ORDERS_CHANGED","M08:"+op,command,auth,now),l.revision(),now);
    revision=adv.safetyRevision();
   }
   insertVersion(c,a,order,v,target,command,x,reasonCode,effectiveAt,now,auth);
   SafetySql.exec(c,"UPDATE medication_orders SET current_version=?,status=? WHERE tenant_id=? AND order_id=?",v,target,a.tenantId(),order);
   orderEvent(c,a,order,patient,v,target,revision,command);
   return finish(c,a,command,op,hash,auth,patient,orderResult(order,v,target,revision));
  });
  recheckOthers(a,command,patient,order,now);
  return done;
 }
 /**
  * After a recall or a serious restriction: every authorized order of the session's patients is compared with M30, and an affected one is held through the normal lifecycle, so open releases get their stop row.
  * No dose, medicine or version is changed: the prescriber decides what replaces the order. M30 is asked before any lock. Repeating the command is safe, because a held order is no longer selected.
  * notChecked counts orders M30 could not answer for, or that another user was changing. They are neither held nor cleared, and the review must be run again.
  */
 public Map<String,Object> contentReview(TrustedAccessContext a,UUID command,Instant now){
  gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:lifecycle");need(a,"medication:read");
  record Row(UUID order,UUID patient,int version,UUID entry,long formulary,String display){}
  final int max=500;
  var found=tx(c->SafetySql.query(c,"SELECT o.order_id,o.patient_id,o.current_version,v.formulary_entry_id,v.formulary_version,v.medication_display FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version WHERE o.tenant_id=? AND o.facility_id=? AND o.status='AUTHORIZED' AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("o.patient_id",a.permittedPatientIds())+") ORDER BY o.updated_at DESC,o.order_id LIMIT "+(max+1),
   r->new Row(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getInt(3),r.getObject(4,UUID.class),r.getLong(5),r.getString(6)),a.tenantId(),a.facilityId(),a.capabilities().contains(MedicationModel.FACILITY),scope(c,a)));
  Map<String,Optional<String>> answers=new HashMap<>();List<Object> held=new ArrayList<>();long checked=0,notChecked=0;
  for(Row r:found.size()>max?found.subList(0,max):found){
   String key=r.entry()+"/"+r.formulary();
   if(!answers.containsKey(key)){
    Optional<String> stop;
    try{stop=evaluator.contentStop(a,r.entry(),r.formulary());}catch(SafetyRefused x){stop=null;}
    answers.put(key,stop);
   }
   Optional<String> stop=answers.get(key);
   if(stop==null){notChecked++;continue;}
   if(stop.isPresent()){
    try{transition(a,UUID.nameUUIDFromBytes((command+"|"+r.order()+"|"+r.version()).getBytes(java.nio.charset.StandardCharsets.UTF_8)),r.order(),r.version(),"HOLD",stop.get(),now,now);}
    catch(SafetyRefused x){notChecked++;continue;}
    held.add(map("orderId",r.order().toString(),"patientId",r.patient().toString(),"medication",r.display(),"reasonCode",stop.get()));
   }
   checked++;
  }
  return map("checked",checked,"notChecked",notChecked,"more",found.size()>max,"held",held);
 }
 /** Consumed tickets of this order with no stop in force. Raised before advance so that the order's own reason is the one recorded. */
 private static void raiseStops(Connection c,TrustedAccessContext a,UUID order,String reason,UUID command) throws SQLException {
  record T(UUID ticket,UUID dispense,boolean handedOver,Integer lifts){}
  var open=SafetySql.query(c,"SELECT k.ticket_id,k.dispense_id,EXISTS(SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id=k.tenant_id AND h.ticket_id=k.ticket_id),s.lift_count FROM medication_release_tickets k JOIN medication_release_decisions d ON d.tenant_id=k.tenant_id AND d.ticket_id=k.ticket_id AND d.decision='AUTHORIZED_FOR_HANDOVER' LEFT JOIN medication_release_stops s ON s.tenant_id=k.tenant_id AND s.ticket_id=k.ticket_id WHERE k.tenant_id=? AND k.order_id=? AND (s.ticket_id IS NULL OR s.lifted_at IS NOT NULL AND s.resolution IS NULL)",
   r->new T(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getBoolean(3),r.getObject(4,Integer.class)),a.tenantId(),order);
  for(T t:open){
   if(t.lifts()==null)SafetySql.exec(c,"INSERT INTO medication_release_stops (tenant_id,facility_id,ticket_id,order_id,reason_code,requested_by) VALUES (?,?,?,?,?,?)",a.tenantId(),a.facilityId(),t.ticket(),order,reason,a.actorId());
   // An earlier stop of this release was lifted by a passed re-check (V1516): it is raised again, now with this reason.
   else SafetySql.exec(c,"UPDATE medication_release_stops SET lifted_at=NULL,reason_code=?,requested_by=?,requested_at=transaction_timestamp() WHERE tenant_id=? AND ticket_id=?",reason,a.actorId(),a.tenantId(),t.ticket());
   event(c,a,"medication_release",t.ticket(),(t.handedOver()?4:3)+(t.lifts()==null?0:2*t.lifts()),"medication.release.stop_requested",command,map("ticketId",t.ticket().toString(),"dispenseId",t.dispense().toString(),"orderId",order.toString(),"reasonCode",reason));
  }
 }

 // ------------------------------------------------------------------------------------------------ reconciliation
 public Map<String,Object> prepareReconciliation(TrustedAccessContext a,UUID command,UUID patient,UUID encounter,List<ReconLine> raw,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:reconcile");
  List<ReconLine> lines=MedicationModel.validateLines(raw);
  if(patient==null||encounter==null)throw new SafetyRefused("invalid_reconciliation");
  String hash=MedicationModel.fingerprint(patient,encounter,lines);
  return guarded(a,patient,"medication.reconcile.prepare",command,auth,"medication:reconcile",c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.reconcile.prepare",hash);if(prior.isPresent())return prior.get();
   if(SafetySql.one(c,"SELECT 1 FROM medication_reconciliations WHERE tenant_id=? AND patient_id=? AND status='SUBMITTED'",r->1,a.tenantId(),patient).isPresent())throw new SafetyRefused("reconciliation_open");
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO medication_reconciliations (tenant_id,facility_id,reconciliation_id,command_id,patient_id,encounter_id,status,prepared_by,prepared_at,authorization_ref) VALUES (?,?,?,?,?,?,'SUBMITTED',?,?,?)",a.tenantId(),a.facilityId(),id,command,patient,encounter,a.actorId(),now,auth);
   int n=1;
   for(ReconLine l:lines)SafetySql.exec(c,"INSERT INTO medication_reconciliation_lines (tenant_id,facility_id,reconciliation_id,line_no,source_type,source_ref,formulary_entry_id,formulary_version,reported_text,dose_text,last_dose_at,discrepancy,discrepancy_note,disposition) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,n++,l.sourceType(),l.sourceRef(),l.formularyEntryId(),l.formularyVersion(),l.reportedText(),l.doseText(),l.lastDoseAt(),l.discrepancy(),l.discrepancyNote(),l.disposition());
   return finish(c,a,command,"medication.reconcile.prepare",hash,auth,patient,map("reconciliationId",id.toString(),"status","SUBMITTED"));
  });
 }
 /**
  * Confirms or rejects a prepared medicine reconciliation. Needs medication:reconcile:check.
  * Refuses to confirm while a line is unresolved, and refuses the preparer when the hospital asks for a second person. Confirming raises the patient's safety revision, so the open orders are checked again.
  */
 public Map<String,Object> decideReconciliation(TrustedAccessContext a,UUID command,UUID reconciliation,String decision,String reasonCode,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:reconcile:check");
  if(!Set.of("CONFIRM","REJECT").contains(String.valueOf(decision)))throw new SafetyRefused("invalid_reconciliation");
  if("REJECT".equals(decision))MedicationModel.reason(reasonCode);else if(reasonCode!=null)throw new SafetyRefused("invalid_reconciliation");
  String hash=MedicationModel.fingerprint(reconciliation,decision,reasonCode);
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_id FROM medication_reconciliations WHERE tenant_id=? AND reconciliation_id=?",r->r.getObject(1,UUID.class),a.tenantId(),reconciliation).orElseThrow(()->new SafetyRefused("not_found")));
  Map<String,Object> done=guarded(a,patient,"medication.reconcile.decide",command,auth,"medication:reconcile:check",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.reconcile.decide",hash);if(prior.isPresent())return prior.get();
   var row=SafetySql.one(c,"SELECT status,prepared_by FROM medication_reconciliations WHERE tenant_id=? AND reconciliation_id=? FOR UPDATE",r->new Object[]{r.getString(1),r.getObject(2,UUID.class)},a.tenantId(),reconciliation).orElseThrow(()->new SafetyRefused("not_found"));
   if(!"SUBMITTED".equals(row[0]))throw new SafetyRefused("reconciliation_closed");
   if(a.actorId().equals(row[1])&&WorkflowRules.on(c,a,WorkflowRule.MEDICATION_RECONCILIATION_SECOND_PERSON))throw new SafetyRefused("maker_checker_violation");
   Long revision=null;String status="CONFIRM".equals(decision)?"CONFIRMED":"REJECTED";
   if("CONFIRMED".equals(status)){
    if(SafetySql.one(c,"SELECT 1 FROM medication_reconciliation_lines WHERE tenant_id=? AND reconciliation_id=? AND disposition='UNRESOLVED' LIMIT 1",r->1,a.tenantId(),reconciliation).isPresent())throw new SafetyRefused("unresolved_lines");
    Advance adv=PatientSafetyState.advance(c,a,l,change(reconciliation,1,MedicationModel.INPUT_RECONCILED,MedicationModel.RECON_ENTITY,"RECONCILED","M08:reconcile",command,auth,now),l.revision(),now);
    revision=adv.safetyRevision();
   }
   SafetySql.exec(c,"UPDATE medication_reconciliations SET status=?,decided_by=?,decided_at=?,decision_reason_code=? WHERE tenant_id=? AND reconciliation_id=?",status,a.actorId(),now,reasonCode,a.tenantId(),reconciliation);
   return finish(c,a,command,"medication.reconcile.decide",hash,auth,patient,map("reconciliationId",reconciliation.toString(),"status",status,"safetyRevision",revision));
  });
  recheckOthers(a,command,patient,null,now);
  return done;
 }

 // ------------------------------------------------------------------------------------------------ reads (display only: none of these feeds a decision)
 private static final String REVIEW="(o.status IN ('AUTHORIZED','HELD') AND s.safety_revision > COALESCE(o.assessed_post_revision,0))";
 private static final String WORK_COLS="o.order_id,o.patient_id,o.status,o.current_version,o.prescriber_id,o.updated_at,v.medication_display,v.priority,"+REVIEW+",s.safety_revision,o.assessed_post_revision,EXISTS(SELECT 1 FROM medication_release_stops p WHERE p.tenant_id=o.tenant_id AND p.order_id=o.order_id AND p.resolution IS NULL AND p.lifted_at IS NULL),medication_order_given_late_at(o.tenant_id,o.order_id)";
 private static final String WORK_FROM=" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version JOIN patient_safety_state s ON s.tenant_id=o.tenant_id AND s.patient_id=o.patient_id WHERE o.tenant_id=? AND o.facility_id=?";
 private static Map<String,Object> workRow(ResultSet r) throws SQLException {
  long assessed=r.getLong(11);Long a=r.wasNull()?null:assessed;
  return map("orderId",r.getObject(1,UUID.class).toString(),"patientId",r.getObject(2,UUID.class).toString(),"status",r.getString(3),"version",(long)r.getInt(4),"prescriberId",r.getObject(5,UUID.class).toString(),"updatedAt",r.getTimestamp(6).toInstant().toString(),
   "medication",r.getString(7),"priority",r.getString(8),"reviewRequired",r.getBoolean(9),"currentRevision",r.getLong(10),"assessedRevision",a,"openStop",r.getBoolean(12),
   "givenLateAt",r.getTimestamp(13)==null?null:r.getTimestamp(13).toInstant().toString());   // the last dose given of this order, when it was given after its time limit
 }
 /** One patient's list also says which visit each order belongs to and how the medicine is taken, so a chart need not open every order. */
 private static final String TAKEN_COLS=",o.encounter_id,v.dose_value,v.dose_unit_code,v.route_code,v.frequency_code,o.created_at";
 private static Map<String,Object> patientRow(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>(workRow(r));
  m.put("encounterId",r.getObject(14,UUID.class).toString());m.put("dose",r.getBigDecimal(15).stripTrailingZeros().toPlainString());m.put("doseUnit",r.getString(16));
  m.put("route",r.getString(17));m.put("frequency",r.getString(18));m.put("createdAt",r.getTimestamp(19).toInstant().toString());
  return m;
 }
 /** Every read is limited to the patients of the session, before any LIMIT; an empty list means no patient (PatientCareScopePort) unless the session also holds medication:facility. */
 private static Array scope(Connection c,TrustedAccessContext a) throws SQLException{return org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds());}
 private static boolean outside(TrustedAccessContext a,UUID patient){return !MedicationModel.inScope(a,patient);}
 /** The orders of one patient (every status), or with patient null the facility's drafts, signed and held orders the caller may see. Needs medication:read. At most 200 rows, newest first. */
 public List<Map<String,Object>> worklist(TrustedAccessContext a,UUID patient){
  String auth=gate.authorizationRef();need(a,"medication:read");
  if(patient!=null&&outside(a,patient))return List.of();
  // Reading one patient's medicines leaves its trace with the read, like the allergies do.
  if(patient!=null)return tx(c->{var rows=SafetySql.query(c,"SELECT "+WORK_COLS+TAKEN_COLS+WORK_FROM+" AND o.patient_id=? ORDER BY o.updated_at DESC LIMIT 200",MedicationJdbc::patientRow,a.tenantId(),a.facilityId(),patient);
   if(!rows.isEmpty()){SafetyAudit.record(c,a,patient,MedicationModel.MODULE,"medication.read.list",null,auth,"OK",null);org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"medication:read");}
   return rows;});
  // stayEnded: the visit of the order is over (discharged, died, bed given back). The row stays, since the pharmacy and the doctor still read a discharge
  // prescription here; a ward list leaves it out, so no nurse is asked to give a dose to a patient who has gone home.
  return tx(c->SafetySql.query(c,"SELECT "+WORK_COLS+","+org.medicuria.facility.api.StayReads.ended("o")+WORK_FROM+" AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("o.patient_id",a.permittedPatientIds())+") AND o.status IN ('DRAFT','AUTHORIZED','HELD') ORDER BY o.updated_at DESC LIMIT 200",
   r->{Map<String,Object> m=new LinkedHashMap<>(workRow(r));m.put("stayEnded",r.getBoolean(14));return m;},a.tenantId(),a.facilityId(),a.capabilities().contains(MedicationModel.FACILITY),scope(c,a)));
 }
 /**
  * The payment state of the reader's own authorized prescriptions, so a doctor sees whether the medicine was paid: billing's word (UNKNOWN when it did
  * not answer) and whether the patient pays later. Never an amount. Whether the pharmacy waits for the payment is the pharmacy's own rule.
  */
 public List<Map<String,Object>> withPayment(TrustedAccessContext a,List<Map<String,Object>> rows,ServicePayment.Billing billing){
  var own=rows.stream().filter(r->"AUTHORIZED".equals(r.get("status"))&&a.actorId().toString().equals(r.get("prescriberId"))).toList();
  if(own.isEmpty())return rows;
  Set<UUID> patients=new HashSet<>();own.forEach(r->patients.add(UUID.fromString((String)r.get("patientId"))));
  Set<UUID> later=tx(c->ServicePayment.paysLater(c,a,patients));
  var answer=billing.read(a,ServicePayment.MEDICINE,own.stream().map(r->UUID.fromString((String)r.get("orderId"))).toList(),patients);
  for(var r:own){
   UUID patient=UUID.fromString((String)r.get("patientId"));
   r.put("paymentState",answer==null?ServicePayment.UNKNOWN:answer.together(List.of(UUID.fromString((String)r.get("orderId")))));
   r.put("paysLater",later.contains(patient)||answer!=null&&answer.later(patient,List.of(UUID.fromString((String)r.get("orderId"))))||ServicePayment.urgent(((String)r.get("priority")).toUpperCase(Locale.ROOT)));
  }
  return rows;
 }
 /** S07. Which inputs changed comes from the revision log, so nothing can be queued without a recorded change. */
 public List<Map<String,Object>> reassessmentQueue(TrustedAccessContext a){
  gate.authorizationRef();need(a,"medication:read");
  return tx(c->{
   var rows=SafetySql.query(c,"SELECT "+WORK_COLS+WORK_FROM+" AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("o.patient_id",a.permittedPatientIds())+") AND "+REVIEW+" ORDER BY o.updated_at LIMIT 200",MedicationJdbc::workRow,a.tenantId(),a.facilityId(),a.capabilities().contains(MedicationModel.FACILITY),scope(c,a));
   List<Map<String,Object>> out=new ArrayList<>();
   for(var row:rows){
    Map<String,Object> m=new LinkedHashMap<>(row);
    long from=row.get("assessedRevision")==null?0L:(Long)row.get("assessedRevision");
    m.put("changedInputs",SafetySql.query(c,"SELECT safety_revision,writer_module,registry_input_ids::text FROM safety_revision_log WHERE tenant_id=? AND patient_id=? AND safety_revision>? ORDER BY safety_revision",
     r->map("safetyRevision",r.getLong(1),"writerModule",r.getString(2),"inputIds",r.getString(3)),a.tenantId(),UUID.fromString((String)row.get("patientId")),from));
    out.add(m);
   }
   return out;
  });
 }
 // ---------------------------------------------------------------- review due (drawing 21, Medication reassessment; V961)
 /** The hospital's review-due setting in force: enabled, hours after authorisation or last reassessment, version (0 = default). */
 private static Map<String,Object> reviewSetting(Connection c,TrustedAccessContext a) throws SQLException{
  return SafetySql.one(c,"SELECT enabled,review_after_hours,version,changed_at FROM medication_review_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",
    r->map("enabled",r.getBoolean(1),"reviewAfterHours",(long)r.getInt(2),"version",r.getLong(3),"changedAt",r.getTimestamp(4).toInstant().toString()),a.tenantId(),a.facilityId())
   .orElseGet(()->{try{return map("enabled",true,"reviewAfterHours",SafetySql.one(c,"SELECT medication_review_default_hours()",r->r.getLong(1)).orElseThrow(),"version",0L,"changedAt",null);}
    catch(SQLException e){throw new IllegalStateException(e);}});
 }
 /** The review-due setting in force. Whoever may change it reads it without medication:read, which opens the prescriptions. */
 public Map<String,Object> reviewSettings(TrustedAccessContext a){
  gate.authorizationRef();if(!a.capabilities().contains("clinical:workflow_rules"))need(a,"medication:read");
  return tx(c->reviewSetting(c,a));
 }
 /** A new version of the setting (clinical:workflow_rules, the hospital-settings capability). Same command id: same answer. */
 public Map<String,Object> changeReviewSettings(TrustedAccessContext a,UUID command,Long seenVersion,boolean enabled,int hours,String reasonCode,Instant now){
  gate.authorizationRef();need(a,"clinical:workflow_rules");
  if(command==null||hours<12||hours>720||reasonCode==null||!reasonCode.matches("[A-Z][A-Z0-9_]{2,63}")||(seenVersion!=null&&seenVersion<0))throw new SafetyRefused("invalid_settings");
  return tx(c->{
   SafetySql.query(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))",r->r.getObject(1),"medication-review|"+a.tenantId()+"|"+a.facilityId());
   var prior=SafetySql.one(c,"SELECT version,enabled,review_after_hours,changed_by,reason_code FROM medication_review_settings WHERE tenant_id=? AND facility_id=? AND command_id=?",
    r->new Object[]{r.getLong(1),r.getBoolean(2),r.getInt(3),r.getObject(4,UUID.class),r.getString(5)},a.tenantId(),a.facilityId(),command);
   if(prior.isPresent()){
    Object[] p=prior.get();
    if((Boolean)p[1]!=enabled||(Integer)p[2]!=hours||!a.actorId().equals(p[3])||!reasonCode.equals(p[4]))throw new SafetyRefused("command_id_reused");
    var m=reviewSetting(c,a);m.put("replay",true);return m;
   }
   long inForce=SafetySql.one(c,"SELECT COALESCE(max(version),0) FROM medication_review_settings WHERE tenant_id=? AND facility_id=?",r->r.getLong(1),a.tenantId(),a.facilityId()).orElse(0L);
   if(seenVersion!=null&&inForce!=seenVersion)throw new SafetyRefused("stale_version");
   long version=inForce+1;
   SafetySql.exec(c,"INSERT INTO medication_review_settings(tenant_id,facility_id,version,command_id,enabled,review_after_hours,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,enabled,hours,reasonCode,a.actorId(),java.sql.Timestamp.from(now));
   event(c,a,"medication_review_setting",a.facilityId(),version,"medication.review_setting.changed",command,map("facilityId",a.facilityId().toString(),"version",version,"enabled",enabled,"reviewAfterHours",(long)hours));
   // Audit row in this transaction, with the reason; the old and new hours stay in the versions of the setting.
   SafetyAudit.record(c,a,null,MedicationModel.MODULE,"medication.review_setting.change",command,gate.authorizationRef(),"OK",reasonCode.toLowerCase(Locale.ROOT));
   var m=reviewSetting(c,a);m.put("replay",false);return m;
  });
 }
 /** Authorised orders in the caller's care scope whose review is due: authorised or last reassessed more than the setting's hours ago. Read-only. */
 public List<Map<String,Object>> reviewDue(TrustedAccessContext a,Instant now){
  gate.authorizationRef();need(a,"medication:read");
  return tx(c->{
   var setting=reviewSetting(c,a);
   if(!Boolean.TRUE.equals(setting.get("enabled")))return List.<Map<String,Object>>of();
   long hours=(Long)setting.get("reviewAfterHours");
   var cutoff=java.sql.Timestamp.from(now.minusSeconds(hours*3600L));
   return SafetySql.query(c,"SELECT "+WORK_COLS+",(SELECT min(x.recorded_at) FROM medication_order_versions x WHERE x.tenant_id=o.tenant_id AND x.order_id=o.order_id AND x.status='AUTHORIZED')"
     +WORK_FROM+" AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("o.patient_id",a.permittedPatientIds())+") AND o.status='AUTHORIZED' AND o.updated_at<? ORDER BY o.updated_at LIMIT 200",
    r->{Map<String,Object> m=new LinkedHashMap<>(workRow(r));var started=r.getTimestamp(14);m.put("startedAt",started==null?null:started.toInstant().toString());
     m.put("reviewDueAt",r.getTimestamp(6).toInstant().plusSeconds(hours*3600L).toString());return m;},
    a.tenantId(),a.facilityId(),a.capabilities().contains(MedicationModel.FACILITY),scope(c,a),cutoff);
  });
 }
 /** Everything the order page shows: sig, versions, assessments, content pins, fulfilment, allergies as they are now. Needs medication:read. A patient outside the caller's list answers not_found, like an order that does not exist. */
 public Map<String,Object> detail(TrustedAccessContext a,UUID order){
  gate.authorizationRef();need(a,"medication:read");
  return tx(c->{
   OrderHead h=SafetySql.one(c,HEAD,MedicationSupport::head,a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found"));
   if(outside(a,h.patientId()))throw new SafetyRefused("not_found");
   OrderContent x=load(c,a,h);
   Instant authored=SafetySql.one(c,"SELECT recorded_at FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->r.getTimestamp(1).toInstant(),a.tenantId(),order,h.version()).orElseThrow(()->new SafetyRefused("unavailable"));
   long rev=currentRevision(c,a,h.patientId());
   Map<String,Object> m=map("orderId",order.toString(),"patientId",h.patientId().toString(),"encounterId",h.encounterId().toString(),"status",h.status(),"version",(long)h.version(),"prescriberId",h.prescriberId().toString(),"authorizedBy",str(h.authorizedBy()),
    "currentRevision",rev,"assessedRevision",h.assessedPost(),"reviewRequired",Set.of("AUTHORIZED","HELD").contains(h.status())&&rev>(h.assessedPost()==null?0L:h.assessedPost()),"highAlert",x.highAlert(),"dose",x.in().dose().json());
    // What "prescribe again" starts from.
    m.put("medicationDisplay",x.display());m.put("formularyEntryId",x.in().formularyEntryId().toString());m.put("formularyVersion",x.in().formularyVersion());
    // Additive display fields for the pharmacy prescription detail (same read, no decision use): sig, indication and the recorded weight.
    m.put("route",MedicationSupport.map("system",x.in().route().system(),"code",x.in().route().code()));
    m.put("frequency",MedicationSupport.map("system",x.in().frequency().system(),"code",x.in().frequency().code()));
    m.put("duration",x.in().duration()==null?null:x.in().duration().json());
    m.put("dispenseQuantity",x.in().dispense()==null?null:x.in().dispense().json());
    m.put("asNeeded",x.in().asNeeded());
    m.put("indicationText",x.in().indicationText());
    m.put("indicationDiagnosisId",x.in().indicationDiagnosisId()==null?null:x.in().indicationDiagnosisId().toString());
    m.put("weight",x.in().weight()==null?null:x.in().weight().json());
   m.put("fhir",MedicationModel.fhir(order,h.status(),x,h.prescriberId(),authored));
   m.put("independentCheck",SafetySql.one(c,"SELECT checked_by FROM medication_independent_checks WHERE tenant_id=? AND order_id=? AND order_version=?",r->r.getObject(1,UUID.class).toString(),a.tenantId(),order,h.version()).orElse(null));
   m.put("versions",SafetySql.query(c,"SELECT version,status,reason_code,effective_at,recorded_by,recorded_at FROM medication_order_versions WHERE tenant_id=? AND order_id=? ORDER BY version",r->{
     Timestamp e=r.getTimestamp(4);
     return map("version",(long)r.getInt(1),"status",r.getString(2),"reasonCode",r.getString(3),"effectiveAt",e==null?null:e.toInstant().toString(),"recordedBy",r.getObject(5,UUID.class).toString(),"recordedAt",r.getTimestamp(6).toInstant().toString());},a.tenantId(),order));
   m.put("contentPins",SafetySql.query(c,"SELECT p.decision_id,p.subject_type,p.subject_key,p.subject_id,p.subject_version,p.activation_id,p.previous_activation_id,p.definition_hash FROM medication_content_pins p JOIN medication_safety_assessments s ON s.tenant_id=p.tenant_id AND s.assessment_id=p.decision_id WHERE p.tenant_id=? AND p.decision_kind='SAFETY_ASSESSMENT' AND s.order_id=? ORDER BY p.recorded_at DESC,p.decision_id,p.subject_type",r->
     map("assessmentId",r.getObject(1,UUID.class).toString(),"subjectType",r.getString(2),"subjectKey",r.getString(3),"subjectId",r.getObject(4,UUID.class).toString(),"subjectVersion",(long)r.getInt(5),"activationId",r.getObject(6,UUID.class).toString(),"previousActivationId",str(r.getObject(7,UUID.class)),"definitionHash",r.getString(8)),a.tenantId(),order));
   m.put("assessments",SafetySql.query(c,"SELECT assessment_id,order_version,kind,safety_revision,post_revision,rule_package_version,rule_package_hash,outcome,missing_input_ids::text,stale_input_ids::text,input_versions::text,findings::text,override_reason_code,recorded_by,recorded_at,accepted_unknown_inputs FROM medication_safety_assessments WHERE tenant_id=? AND order_id=? ORDER BY recorded_at DESC,assessment_id",r->{
     long p=r.getLong(5);Long post=r.wasNull()?null:p;
     return map("assessmentId",r.getObject(1,UUID.class).toString(),"orderVersion",(long)r.getInt(2),"kind",r.getString(3),"safetyRevision",r.getLong(4),"postRevision",post,"rulePackageVersion",(long)r.getInt(6),"rulePackageHash",r.getString(7),"outcome",r.getString(8),
      "missingInputIds",r.getString(9),"staleInputIds",r.getString(10),"inputVersions",SafetyJson.parse(r.getString(11).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"findings",SafetyJson.parse(r.getString(12).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"overrideReasonCode",r.getString(13),"recordedBy",r.getObject(14,UUID.class).toString(),"recordedAt",r.getTimestamp(15).toInstant().toString(),"acceptedUnknownInputs",List.of((Object[])r.getArray(16).getArray()));},a.tenantId(),order));
   m.put("fulfilment",SafetySql.query(c,"SELECT k.ticket_id,k.dispense_id,k.order_version,k.quantity_value,k.quantity_unit_code,k.expires_at,d.decision,d.denial_code,h.occurred_at,s.reason_code,s.resolution,h.quantity_value,h.quantity_unit_code FROM medication_release_tickets k LEFT JOIN medication_release_decisions d ON d.tenant_id=k.tenant_id AND d.ticket_id=k.ticket_id LEFT JOIN medication_release_handovers h ON h.tenant_id=k.tenant_id AND h.ticket_id=k.ticket_id LEFT JOIN medication_release_stops s ON s.tenant_id=k.tenant_id AND s.ticket_id=k.ticket_id AND (s.lifted_at IS NULL OR s.resolution IS NOT NULL) WHERE k.tenant_id=? AND k.order_id=? ORDER BY k.issued_at",r->{
     Timestamp hand=r.getTimestamp(9);var given=r.getBigDecimal(12);
     return map("ticketId",r.getObject(1,UUID.class).toString(),"dispenseId",r.getObject(2,UUID.class).toString(),"orderVersion",(long)r.getInt(3),"quantity",r.getBigDecimal(4).stripTrailingZeros().toPlainString(),"unitCode",r.getString(5),"expiresAt",r.getTimestamp(6).toInstant().toString(),"decision",r.getString(7),"denialCode",r.getString(8),"handedOverAt",hand==null?null:hand.toInstant().toString(),"handedOverQuantity",given==null?null:given.stripTrailingZeros().toPlainString(),"handedOverUnitCode",r.getString(13),"stopReason",r.getString(10),"stopResolution",r.getString(11));},a.tenantId(),order));
   m.put("allergiesRead",MedicationAllergyReading.latest(c,a,order));
   // Compared with the list as it is now, also for a signed order: the pharmacist and the nurse see an allergy that was recorded later.
   var recorded=recordedAllergies(c,a,h.patientId());var matches=MedicationAllergyMatch.find(x.display(),recorded,MedicationAllergyMatch.families(c));
   m.put("allergyMatches",MedicationAllergyMatch.json(matches));
   m.put("allergyMatchReasonRequired",!matches.isEmpty()&&MedicationAllergyReading.required(c,a,recorded,MedicationAllergyReading.status(c,a,h.patientId())));
   m.put("unknownInputsAllowed",MedicationUnknownInputs.allowed(c,a));
   // The first dose of an urgent or once-only order that is too late to give: the prescriber may give one new time for it.
   m.put("missedDose","AUTHORIZED".equals(h.status())?MedicationDoses.missed(c,a,order,x,Instant.now()).map(MedicationDoses.Missed::json).orElse(null):null);
   m.put("givenLate",MedicationDoses.givenLate(c,a,order));
   m.put("repeatedEarly",MedicationDoses.repeatedEarly(c,a,order));
   m.put("administrations",null);   // given doses belong to M09 and are not read here: null means not available, never "none given"
   return m;
  });
 }
 /** The latest 50 reconciliations of a patient with their lines. Needs medication:read; a patient outside the caller's list gives an empty list. */
 public List<Map<String,Object>> reconciliations(TrustedAccessContext a,UUID patient){
  gate.authorizationRef();need(a,"medication:read");
  if(outside(a,patient))return List.of();
  return tx(c->{
   var heads=SafetySql.query(c,"SELECT reconciliation_id,encounter_id,status,prepared_by,prepared_at,decided_by,decision_reason_code FROM medication_reconciliations WHERE tenant_id=? AND facility_id=? AND patient_id=? ORDER BY prepared_at DESC LIMIT 50",r->map("reconciliationId",r.getObject(1,UUID.class).toString(),"encounterId",r.getObject(2,UUID.class).toString(),"status",r.getString(3),"preparedBy",r.getObject(4,UUID.class).toString(),"preparedAt",r.getTimestamp(5).toInstant().toString(),"decidedBy",str(r.getObject(6,UUID.class)),"decisionReasonCode",r.getString(7)),a.tenantId(),a.facilityId(),patient);
   List<Map<String,Object>> out=new ArrayList<>();
   for(var h:heads){
    Map<String,Object> m=new LinkedHashMap<>(h);
    m.put("lines",SafetySql.query(c,"SELECT line_no,source_type,source_ref,formulary_entry_id,formulary_version,reported_text,dose_text,last_dose_at,discrepancy,discrepancy_note,disposition FROM medication_reconciliation_lines WHERE tenant_id=? AND reconciliation_id=? ORDER BY line_no",r->{
      long fv=r.getLong(5);Long ver=r.wasNull()?null:fv;Timestamp t=r.getTimestamp(8);
      return map("lineNo",(long)r.getInt(1),"sourceType",r.getString(2),"sourceRef",r.getString(3),"formularyEntryId",str(r.getObject(4,UUID.class)),"formularyVersion",ver,"reportedText",r.getString(6),"doseText",r.getString(7),"lastDoseAt",t==null?null:t.toInstant().toString(),"discrepancy",r.getBoolean(9),"discrepancyNote",r.getString(10),"disposition",r.getString(11));},a.tenantId(),UUID.fromString((String)h.get("reconciliationId"))));
    out.add(m);
   }
   return out;
  });
 }

 // ------------------------------------------------------------------------------------------------ drug-drug interaction screening (MedicationInteractions)
 /** What screening says about the order as it is now. Display only: authorize and the pharmacy review repeat it under the patient lock. */
 public Map<String,Object> interactionScreen(TrustedAccessContext a,UUID order){
  gate.authorizationRef();need(a,"medication:read");
  return tx(c->{
   OrderHead h=SafetySql.one(c,HEAD,MedicationSupport::head,a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found"));
   if(outside(a,h.patientId()))throw new SafetyRefused("not_found");
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("orderId",order.toString());m.put("orderVersion",(long)h.version());m.put("orderStatus",h.status());
   m.putAll(MedicationInteractions.json(MedicationInteractions.screen(c,a,h.patientId(),order,h.version())));
   m.put("pharmacyReview",MedicationInteractions.latestReview(c,a,order,h.version()));
   // Governed override reasons of the ACTIVE rule package, so the prescriber picks one instead of typing it; empty when none is approved.
   m.put("ruleOverrideReasonCodes",MedicationConfig.activeRules(c,a.tenantId()).map(r->r.payload().get("overrideReasonCodes")).filter(List.class::isInstance).orElse(List.of()));
   return m;
  });
 }
 /** Pharmacy verification before release: the pharmacist screens the AUTHORIZED order version, acknowledges "not configured" or records an override reason; MedicationRelease.issue requires it. */
 public Map<String,Object> reviewInteractions(TrustedAccessContext a,UUID command,UUID order,int ifVersion,String ack,String overrideReason,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:release:request");
  if(overrideReason!=null)MedicationModel.reason(overrideReason);
  if(ack!=null&&!MedicationInteractions.ACK_NOT_CONFIGURED.equals(ack))throw new SafetyRefused("invalid_request");
  String hash=MedicationModel.fingerprint(order,ifVersion,ack,overrideReason);UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.interaction.review",command,auth,"medication:release:request",c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.interaction.review",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   var s=MedicationInteractions.screen(c,a,patient,order,h.version());
   MedicationInteractions.enforce(s,a,ack,overrideReason);
   UUID id=MedicationInteractions.record(c,a,command,order,h.version(),patient,MedicationInteractions.STAGE_PHARMACY,s,overrideReason,now,auth);
   return finish(c,a,command,"medication.interaction.review",hash,auth,patient,map("screenId",id.toString(),"orderId",order.toString(),"orderVersion",(long)h.version(),"status",s.status()));
  });
 }

 /**
  * The ACTIVE approved interaction list for display (drawn pharmacy interaction list): its pairs of formulary entries with
  * severity, reviewed code and action, and the version they were approved as. Display only: prescribing and pharmacy review
  * repeat the screening under the patient lock, and this read changes no decision. With no ACTIVE content the status is
  * NOT_CONFIGURED and the pairs list is empty (never read as "no interactions").
  */
 public Map<String,Object> interactionList(TrustedAccessContext a){
  gate.authorizationRef();need(a,"medication:read");
  return tx(c->{
   var active=MedicationInteractions.active(c,a.tenantId());
   Map<String,Object> m=new LinkedHashMap<>();
   if(active.isEmpty()){m.put("status","NOT_CONFIGURED");m.put("contentVersion",null);m.put("pairs",List.of());m.put("overrideReasonCodes",List.of());return m;}
   m.put("status","CONFIGURED");m.put("contentVersion",(long)active.get().version());
   List<Object> pairs=new ArrayList<>();
   for(var p:active.get().pairs())pairs.add(map("a",p.a().stream().map(UUID::toString).sorted().toList(),"b",p.b().stream().map(UUID::toString).sorted().toList(),"severity",p.severity(),"code",p.code(),"action",p.action()));
   m.put("pairs",pairs);m.put("overrideReasonCodes",new ArrayList<Object>(active.get().overrideReasonCodes()));
   return m;
  });
 }

 // ------------------------------------------------------------------------------------------------ governed configuration
 /** Audit row of a permitted change of the governed configuration, in its transaction; the kind is the detail. Refusals are recorded by guarded. */
 private static void configAudit(Connection c,TrustedAccessContext a,String operation,String kind,String auth)throws SQLException{
  SafetyAudit.record(c,a,null,MedicationModel.MODULE,operation,null,auth,"OK",kind.toLowerCase(Locale.ROOT));
 }
 public Map<String,Object> proposeConfig(TrustedAccessContext a,String kind,Map<String,Object> payload,String evidenceRef,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,null,"medication.config.propose",null,auth,"medication:config:propose",c->{long version=MedicationConfig.propose(c,a,kind,payload,evidenceRef,auth,now);configAudit(c,a,"medication.config.propose",kind,auth);return map("kind",kind,"version",version,"status","DRAFT");});
 }
 public Map<String,Object> approveConfig(TrustedAccessContext a,String kind,int version,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,null,"medication.config.approve",null,auth,"medication:config:approve",c->{boolean alone=MedicationConfig.approve(c,a,kind,version,now);configAudit(c,a,"medication.config.approve",kind,auth);if(alone)configAudit(c,a,"medication.config.one_person",kind,auth);return map("kind",kind,"version",(long)version,"status","ACTIVE");});
 }
 public Map<String,Object> retireConfig(TrustedAccessContext a,String kind,int version,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,null,"medication.config.retire",null,auth,"medication:config:approve",c->{MedicationConfig.retire(c,a,kind,version,now);configAudit(c,a,"medication.config.retire",kind,auth);return map("kind",kind,"version",(long)version,"status","RETIRED");});
 }
 /** The rule versions of the hospital. The people who propose or approve them read them without medication:read. */
 public List<Map<String,Object>> listConfig(TrustedAccessContext a){
  gate.authorizationRef();if(!a.capabilities().contains("medication:config:propose")&&!a.capabilities().contains("medication:config:approve"))need(a,"medication:read");
  return tx(c->MedicationConfig.list(c,a));
 }
}
