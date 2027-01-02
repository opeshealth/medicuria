package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.api.PatientBedReads;
import org.medicuria.facility.api.WorkByJob;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.medication.MedicationModel;
import org.medicuria.medication.api.AcceptedUnknownInputs;
import org.medicuria.medication.api.DoseRoundOrderReads;
import org.medicuria.medication.api.OrderSupply;
import org.medicuria.registration.api.PatientRecordNumbers;
import org.medicuria.safety.*;
import org.medicuria.safety.PatientSafetyState.Locked;
import org.medicuria.safety.PatientSafetyState.Snapshot;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M09 medication administration and dose records on PostgreSQL (V070/R070) over the shared patient_safety_state platform (V051/R051).
 * [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Every public method first asks the ModuleGate; the authorization reference is stored on every row and audit entry.
 *
 * Dose-time protocol (architecture s7, 22.1, 22.2; hazards H01/H03/H04): one READ COMMITTED transaction -> PatientSafetyState.lockAndRead (safety row first) -> order lock through the port ->
 * dose rows -> repeat every check against what is true NOW (M30 and M36 are read just before this transaction, again for each attempt, and their answers are used only when the locked order agrees) -> one effect row per (tenant, dose_id) -> revision advance when the registry lists the M09 input -> outbox -> audit -> commit.
 * A refusal rolls everything back and is audited in an independent transaction. Nothing here decides a clinical value: an order is compared for equality, windows and code sets come from the policy.
 */
public final class DoseAdministrationJdbc {
 /** Test seam for the crash-position matrix (T03). Production uses NONE. */
 @FunctionalInterface interface Fault{void at(String point);}
 static final Fault NONE=p->{};
 private final BedOccupancyJdbc.Connections connections;private final ModuleGate gate;private final DoseAdministrationPorts ports;private final Fault fault;
 public DoseAdministrationJdbc(BedOccupancyJdbc.Connections connections,ModuleGate gate,DoseAdministrationPorts ports){this(connections,gate,ports,NONE);}
 DoseAdministrationJdbc(BedOccupancyJdbc.Connections connections,ModuleGate gate,DoseAdministrationPorts ports,Fault fault){this.connections=Objects.requireNonNull(connections);this.gate=Objects.requireNonNull(gate);this.ports=Objects.requireNonNull(ports);this.fault=Objects.requireNonNull(fault);}

 public record CheckResult(UUID checkId,long orderVersion,long safetyRevision,Instant validUntil,boolean witnessRequired,boolean replayed){}
 public record WitnessResult(UUID attestationId,boolean replayed){}
 public record RecordResult(UUID doseId,String outcome,long checkedSafetyRevision,long committedSafetyRevision,boolean replayed){}
 public record CorrectionResult(UUID correctionId,int correctionSeq,long committedSafetyRevision,boolean replayed){}

 /** Test seam. */
 java.util.function.LongSupplier ticks=System::nanoTime;
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){return tx(work,fault);}
 private <T> T tx(Work<T> work,Fault fault){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new SafetyRefused("unavailable");
   try{T out=work.run(c);fault.at("before_commit");c.commit();fault.at("after_commit");return out;}
   catch(SafetyRefused r){rollback(c);throw r;}
   catch(SQLException e){rollback(c);throw new SafetyRefused(SafetySql.map(e));}
   catch(RuntimeException e){rollback(c);throw e;}
  }catch(SQLException e){throw new SafetyRefused("unavailable");}
 }
 private static void rollback(Connection c){try{c.rollback();}catch(SQLException ignored){}}
 private <T> T guarded(TrustedAccessContext a,UUID patient,String op,UUID command,String auth,String capability,Work<T> w){return guarded(a,patient,op,command,auth,capability,f->null,x->w);}
 /** early runs outside the transaction, once per attempt, after the capability check. Its refusals are audited like the others. */
 private <E,T> T guarded(TrustedAccessContext a,UUID patient,String op,UUID command,String auth,String capability,Function<EvidenceFreshness,E> early,Function<E,Work<T>> w){
  try{
   need(a,capability);
   scope(a,patient,command);
   for(int attempt=0;;attempt++){   // architecture s7: at most two whole-transaction retries; commands are idempotent by id
    EvidenceFreshness fresh=EvidenceFreshness.start(ticks);
    Work<T> work=w.apply(early.apply(fresh));
    try{return tx(c->{T out=work.run(c);fresh.require();return out;});}   // the last statement before the commit: evidence that aged while the lock was awaited is read again, never committed
    catch(SafetyRefused r){if(attempt>=2||!EvidenceFreshness.retryable(r.code()))throw r;}
   }
  }catch(SafetyRefused r){SafetyAudit.recordRefusal(connections,a,patient,DoseAdministrationModel.MODULE,op,command,auth,r.code());throw r;}
 }
 /** The same rule as M08 (MedicationSupport.scope): not_found outside the session's patients, except for the replay of a command this actor already committed. */
 private void scope(TrustedAccessContext a,UUID patient,UUID command){
  if(patient==null||MedicationModel.inScope(a,patient))return;
  if(command==null||!tx(c->ownCommand(c,a,command),NONE))throw new SafetyRefused("not_found");
 }
 private static boolean ownCommand(Connection c,TrustedAccessContext a,UUID command) throws SQLException {
  for(var t:Map.of("medication_dose_records","actor_id","medication_dose_checks","checked_by","medication_dose_witness_attestations","witness_id","medication_dose_corrections","actor_id").entrySet())
   if(SafetySql.one(c,"SELECT 1 FROM "+t.getKey()+" WHERE tenant_id=? AND facility_id=? AND command_id=? AND "+t.getValue()+"=?",r->1,a.tenantId(),a.facilityId(),command,a.actorId()).isPresent())return true;
  return false;
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new SafetyRefused("permission_denied");}
 private static String hash(Object input){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(String.valueOf(input).getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new SafetyRefused("unavailable");}
 }

 // ------------------------------------------------------------------------------------------------ policy (maker-checker, empty by default)
 public int proposePolicy(Connection c,TrustedAccessContext a,Map<String,Object> payload,String evidenceRef,Instant now) throws SQLException {
  String auth=gate.authorizationRef();need(a,DoseAdministrationModel.CAP_PROPOSE);
  DoseAdministrationModel.parsePolicy(1,payload);
  if(evidenceRef==null||!DoseAdministrationModel.REF.matcher(evidenceRef).matches())throw new SafetyRefused("invalid_policy");
  int next=SafetySql.one(c,"SELECT COALESCE(max(policy_version),0)+1 FROM medication_admin_policy WHERE tenant_id=?",r->r.getInt(1),a.tenantId()).orElse(1);
  SafetySql.exec(c,"INSERT INTO medication_admin_policy (tenant_id,policy_version,status,payload,evidence_ref,authorization_ref,proposed_by,proposed_at) VALUES (?,?,'DRAFT',?::jsonb,?,?,?,?)",a.tenantId(),next,SafetyJson.render(payload),evidenceRef,auth,a.actorId(),now);
  return next;
 }
 /**
  * Puts a drafted set of rules for giving medicines into force. The approver is another person than the author, unless the hospital lets one person do both (medication.policy_second_person). The rules in force before are retired in
  * the same transaction, so one set applies at any time.
  */
 public void approvePolicy(Connection c,TrustedAccessContext a,int version,Instant now) throws SQLException {
  gate.authorizationRef();need(a,DoseAdministrationModel.CAP_APPROVE);
  var d=SafetySql.one(c,"SELECT proposed_by,status,payload::text FROM medication_admin_policy WHERE tenant_id=? AND policy_version=? FOR UPDATE",r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getString(3)},a.tenantId(),version).orElseThrow(()->new SafetyRefused("not_found"));
  if(!"DRAFT".equals(d[1]))throw new SafetyRefused("policy_not_draft");
  boolean alone=a.actorId().equals(d[0]);
  if(alone&&WorkflowRules.on(c,a,WorkflowRule.MEDICATION_POLICY_SECOND_PERSON))throw new SafetyRefused("maker_checker_violation");
  // One person never puts rules in force that ask for fewer witnesses or identity checks than before, or the very first rules (V1610; the database checks it again).
  if(alone&&SafetySql.one(c,"SELECT medication_admin_policy_loosens((SELECT p.payload FROM medication_admin_policy p WHERE p.tenant_id=? AND p.approved_at IS NOT NULL ORDER BY p.approved_at DESC,p.policy_version DESC LIMIT 1),?::jsonb)",
    r->r.getBoolean(1),a.tenantId(),(String)d[2]).orElse(true))throw new SafetyRefused("witness_rules_need_second_person");
  DoseAdministrationModel.parsePolicy(version,SafetyJson.parseObject((String)d[2]));
  SafetySql.exec(c,"UPDATE medication_admin_policy SET status='RETIRED',retired_at=? WHERE tenant_id=? AND status='ACTIVE'",now,a.tenantId());
  SafetySql.exec(c,"UPDATE medication_admin_policy SET status='ACTIVE',approved_by=?,approved_at=? WHERE tenant_id=? AND policy_version=? AND status='DRAFT'",a.actorId(),now,a.tenantId(),version);
  if(alone)SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.policy.approve_one_person",null,gate.authorizationRef(),"OK",null);
 }
 /** Maker over HTTP: its own audited transaction. A commandId is usable once; a retry answers command_id_reused and never creates a second DRAFT. Ships no values: the payload is the hospital's. */
 public int proposePolicy(TrustedAccessContext a,UUID command,Map<String,Object> payload,String evidenceRef,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  return guarded(a,null,"medication.policy.propose",command,auth,DoseAdministrationModel.CAP_PROPOSE,c->{
   SafetyAudit.claimCommand(c,a,command);
   int v=proposePolicy(c,a,payload,evidenceRef,now);
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.policy.propose",command,auth,"OK",null);
   return v;
  });
 }
 /** Checker over HTTP: a different actor from the maker, enforced by approvePolicy; a refusal is audited. */
 public void approvePolicy(TrustedAccessContext a,UUID command,int version,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  guarded(a,null,"medication.policy.approve",command,auth,DoseAdministrationModel.CAP_APPROVE,c->{
   SafetyAudit.claimCommand(c,a,command);
   approvePolicy(c,a,version,now);
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.policy.approve",command,auth,"OK",null);
   return null;
  });
 }
 /** Checker reads a DRAFT before deciding. Audited; an absent or non-DRAFT version answers not_found. */
 public Map<String,Object> draftPolicy(TrustedAccessContext a,int version,Instant now){
  String auth=gate.authorizationRef();UUID command=UUID.randomUUID();
  return guarded(a,null,"medication.policy.read",command,auth,DoseAdministrationModel.CAP_APPROVE,c->{
   var draft=SafetySql.one(c,"SELECT policy_version,status,payload::text,evidence_ref,proposed_by FROM medication_admin_policy WHERE tenant_id=? AND policy_version=? AND status='DRAFT'",
    r->{var o=new java.util.LinkedHashMap<String,Object>();o.put("policyVersion",(long)r.getInt(1));o.put("status",r.getString(2));o.put("payload",SafetyJson.parseObject(r.getString(3)));o.put("evidenceRef",r.getString(4));o.put("proposedBy",r.getObject(5,UUID.class).toString());return (Map<String,Object>)o;},a.tenantId(),version).orElseThrow(()->new SafetyRefused("not_found"));
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.policy.read",command,auth,"OK",null);
   return draft;
  });
 }
 /**
  * Which versions of the policy exist and in what state (set-up page). The content is given only to the people who propose or approve it. ownProposalAllowed says of a
  * draft whether its author may approve it, by the same rule as approvePolicy: the hospital switched the second person off, and the draft loosens no witness or identity rule.
  */
 public Map<String,Object> policyVersions(TrustedAccessContext a){
  gate.authorizationRef();need(a,"facility:view");
  boolean content=a.capabilities().contains(DoseAdministrationModel.CAP_PROPOSE)||a.capabilities().contains(DoseAdministrationModel.CAP_APPROVE);
  return Map.of("items",tx(c->SafetySql.query(c,"SELECT d.policy_version,d.status,d.payload::text,d.evidence_ref,d.proposed_by,d.approved_by,"
   +(WorkflowRules.on(c,a,WorkflowRule.MEDICATION_POLICY_SECOND_PERSON)?"false":"d.status='DRAFT' AND NOT medication_admin_policy_loosens((SELECT p.payload FROM medication_admin_policy p WHERE p.tenant_id=d.tenant_id AND p.approved_at IS NOT NULL ORDER BY p.approved_at DESC,p.policy_version DESC LIMIT 1),d.payload)")
   +" FROM medication_admin_policy d WHERE d.tenant_id=? ORDER BY d.policy_version DESC",r->{
   Map<String,Object> o=new java.util.LinkedHashMap<>();UUID by=r.getObject(5,UUID.class),ok=r.getObject(6,UUID.class);
   o.put("policyVersion",(long)r.getInt(1));o.put("status",r.getString(2));
   if(content&&!"RETIRED".equals(r.getString(2)))o.put("payload",SafetyJson.parseObject(r.getString(3)));
   o.put("evidenceRef",r.getString(4));o.put("proposedBy",by.toString());o.put("proposedByMe",by.equals(a.actorId()));o.put("ownProposalAllowed",r.getBoolean(7));o.put("approvedBy",ok==null?null:ok.toString());return o;},a.tenantId())));
 }
 private static Policy policy(Connection c,TrustedAccessContext a) throws SQLException {
  var row=SafetySql.one(c,"SELECT policy_version,payload::text FROM medication_admin_policy WHERE tenant_id=? AND status='ACTIVE'",r->new Object[]{r.getInt(1),r.getString(2)},a.tenantId()).orElseThrow(()->new SafetyRefused("policy_unconfigured"));
  return DoseAdministrationModel.parsePolicy((Integer)row[0],SafetyJson.parseObject((String)row[1]));
 }

 // ------------------------------------------------------------------------------------------------ shared checks
 private static void privilege(Connection c,TrustedAccessContext a,Policy p,Instant now) throws SQLException {privilege(c,a,a.actorId(),p,now);}
 /** For the acting person: one of the policy's professional privileges, active now at this facility. */
 private static void privilege(Connection c,TrustedAccessContext a,UUID practitioner,Policy p,Instant now) throws SQLException {
  if(registered(c,a,practitioner,p,now))return;
  // authority.workByJobAllowed (V1214): the signed-in person's job (the capability was checked before) stands in for a missing register entry. The witness
  // beside the nurse is another person: witnessAtBedside asks for their own job. The database repeats this rule, stamps the row and lists the act.
  if(practitioner.equals(a.actorId())&&WorkByJob.allows(c,a,p.requiredPrivilegeCodes()))return;
  throw new SafetyRefused("no_active_privilege");
 }
 private static boolean registered(Connection c,TrustedAccessContext a,UUID practitioner,Policy p,Instant now) throws SQLException {
  for(String code:p.requiredPrivilegeCodes())
   if(SafetySql.one(c,"SELECT 1 FROM professional_authority_grants WHERE tenant_id=? AND facility_id=? AND practitioner_id=? AND privilege_code=? AND revoked_at IS NULL AND valid_from<=? AND (valid_until IS NULL OR valid_until>?) LIMIT 1",r->1,a.tenantId(),a.facilityId(),practitioner,code,now,now).isPresent())return true;
  return false;
 }
 private DoseOrder order(Connection c,TrustedAccessContext a,UUID doseId,UUID patient,long expectedVersion) throws SQLException {
  DoseOrder o=ports.orders().lockDose(c,a,doseId).orElseThrow(()->new SafetyRefused("not_found"));
  if(!doseId.equals(o.doseId()))throw new SafetyRefused("dose_source_unavailable");
  if(!patient.equals(o.patientId()))throw new SafetyRefused(MedicationModel.inScope(a,o.patientId())?"wrong_patient":"not_found");   // a dose of a patient outside the session is not confirmed to exist
  if(o.orderVersion()!=expectedVersion)throw new SafetyRefused("stale_version");
  return o;
 }
 private static boolean same(Coded x,Coded y){return x!=null&&y!=null&&Objects.equals(x.system(),y.system())&&Objects.equals(x.code(),y.code());}
 /** Right medication, dose and route: EQUALITY with the current order. No tolerance is computed or implied. */
 private static void rights(DoseOrder o,Coded medication,BigDecimal dose,Coded unit,Coded route){
  if(!same(o.medication(),medication))throw new SafetyRefused("wrong_medication");
  if(o.doseValue()==null||dose==null||o.doseValue().compareTo(dose)!=0||!same(o.unit(),unit))throw new SafetyRefused("wrong_dose");
  if(!same(o.route(),route))throw new SafetyRefused("wrong_route");
 }
 /** t is when the dose was given, never when it is typed in: a dose given in time and recorded afterwards is a late entry, not a late dose. */
 // alreadyGiven: a dose that WAS given after the limit is a fact. Refusing it would leave it without a record, and the patient could get it twice. True: given late.
 private static boolean rightTime(DoseOrder o,Policy p,Instant t,boolean alreadyGiven){
  // The person enters whole minutes, so the minute of the signature counts as after it.
  if(o.prescribedAt()!=null&&t.isBefore(o.prescribedAt().truncatedTo(java.time.temporal.ChronoUnit.MINUTES)))throw new SafetyRefused("given_before_prescription");
  if(o.scheduledAt()==null||t.isBefore(o.scheduledAt().minusSeconds(p.earlyToleranceSeconds())))throw new SafetyRefused("outside_time_window");
  // Said apart from "too soon": waiting does not help. Either it was given in time and the nurse enters that time, or the doctor gives a new time (MedicationDoses.replace). The limit is the same.
  if(alreadyGiven&&t.isAfter(o.scheduledAt().plusSeconds(p.lateToleranceSeconds())))return true;
  if(t.isAfter(o.scheduledAt().plusSeconds(p.lateToleranceSeconds())))throw new SafetyRefused("dose_too_late");
  return false;
 }
 /** The doctor gave a new time for this dose: it is closed, whatever would be recorded on it. */
 private static void notReplaced(DoseOrder o){
  if(DoseAdministrationPorts.DOSE_REPLACED.equals(o.orderStatus()))throw new SafetyRefused("dose_replaced");
 }
 /** True when the order was stopped by the death and this dose was given before it: a fact of the past, so the order needs no new review (the stop itself moved the revision).
  *  An active order answers false and goes through every check. Everything else is refused: nothing is ever given on a stopped order. */
 private boolean givenBeforeDeath(Connection c,TrustedAccessContext a,DoseOrder o,Instant given,boolean stated) throws SQLException {
  if(DoseAdministrationPorts.ORDER_ACTIVE.equals(o.orderStatus()))return false;
  if(!DoseAdministrationPorts.ORDER_STOPPED_BY_DEATH.equals(o.orderStatus())||!stated||given==null)throw new SafetyRefused("order_not_active");
  Instant death=ports.orders().stoppedByDeathAt(c,a,o.doseId()).orElseThrow(()->new SafetyRefused("order_not_active"));
  if(given.isAfter(death))throw new SafetyRefused("given_after_death");
  return true;
 }
 private static void systems(Policy p,Coded unit,Coded route,Coded site){
  if(unit!=null&&!p.doseUnitSystems().contains(unit.system()))throw new SafetyRefused("terminology_system_not_allowed");
  if(route!=null&&!p.routeSystems().contains(route.system()))throw new SafetyRefused("terminology_system_not_allowed");
  // The hospital's own site list has its own system; any other system must be one the policy allows.
  if(site!=null&&DoseAdministrationModel.SITE_SYSTEM.equals(site.system())){if(p.administrationSites().stream().noneMatch(s->s.code().equals(site.code())))throw new SafetyRefused("site_not_allowed");}
  else if(site!=null&&!p.siteSystems().contains(site.system()))throw new SafetyRefused("terminology_system_not_allowed");
 }
 /** What M30 and M36 answered for the order as it was just before the lock. order is null when it could not be read. */
 private record Early(DoseOrder order,ContentDecision content,Verdict verdict,EvidenceFreshness fresh){}
 /** M30 and M36 are asked before the transaction opens, so that no external call runs under the patient lock (the M08 rule). Nothing is decided here. */
 private Early early(TrustedAccessContext a,UUID doseId,String scanRef,EvidenceFreshness fresh){
  DoseOrder o;
  try{o=tx(c->ports.orders().readDose(c,a,doseId).orElse(null),NONE);}
  catch(SafetyRefused r){o=null;}   // the locked read below gives the real refusal, and a replay needs no content
  if(o==null||!MedicationModel.inScope(a,o.patientId()))return new Early(null,null,Verdict.UNKNOWN,fresh);   // M30 and M36 are not asked about a patient outside the session; order() refuses
  Attestation scan=scanRef==null?new Attestation(Verdict.UNKNOWN,null):ports.bedside().attest(a,o,scanRef,scanAge(a));
  if(scan.remaining()!=null)fresh.within(scan.remaining());
  return new Early(o,ports.formulary().decide(a,o.medication(),o.medicationVersion()),scan.verdict(),fresh);
 }
 private java.time.Duration scanAge(TrustedAccessContext a){
  Integer s=tx(c->FacilitySafetySettings.current(c,a),NONE).values().scanMaxAgeSeconds();
  return s==null?null:java.time.Duration.ofSeconds(s);
 }
 /** The early answers count only for the same dose, patient, order version and medicine version as the locked order. */
 private static List<ContentPin> content(Early e,DoseOrder locked){
  DoseOrder o=e.order();
  if(o==null)throw new SafetyRefused("content_unavailable");
  if(!locked.doseId().equals(o.doseId())||!locked.patientId().equals(o.patientId())||!locked.orderId().equals(o.orderId())||locked.orderVersion()!=o.orderVersion()||!same(locked.medication(),o.medication())||!Objects.equals(locked.medicationVersion(),o.medicationVersion()))throw new SafetyRefused("stale_version");
  e.fresh().use();
  var d=e.content();
  switch(d.status()){
   case APPROVED->{return d.pins();}
   case WITHDRAWN->throw new SafetyRefused("medication_withdrawn");
   default->throw new SafetyRefused("content_unavailable");
  }
 }
 /** An order its owner marks CONTROLLED always needs a witness (AGENTS.md section 5: never a setting); the policy adds other flags. */
 private static final String CONTROLLED_FLAG="CONTROLLED";
 /** The hospital added the medicine to its own witness list (V1507). It only adds a witness, it never takes one away. */
 private static final String WITNESS_LIST_FLAG="HOSPITAL_WITNESS_LIST";
 private static boolean witnessRequired(DoseOrder o,Policy p){
  if(o.alertFlags()==null)throw new SafetyRefused("alert_flags_unavailable");
  return o.alertFlags().contains(CONTROLLED_FLAG)||o.alertFlags().contains(WITNESS_LIST_FLAG)||o.alertFlags().stream().anyMatch(p.witnessRequiredFlags()::contains);
 }
 private static String inputsJson(Snapshot s){
  List<Object> out=new ArrayList<>();
  for(var i:s.inputs()){Map<String,Object> m=new LinkedHashMap<>();m.put("inputId",i.inputId());m.put("entityType",i.entityType());m.put("entityId",i.entityId()==null?null:i.entityId().toString());m.put("entityVersion",i.entityVersion());m.put("state",i.state());out.add(m);}
  return SafetyJson.render(out);
 }
 private static boolean exists(Connection c,TrustedAccessContext a,UUID dose) throws SQLException {
  var patient=SafetySql.one(c,"SELECT patient_id FROM medication_dose_records WHERE tenant_id=? AND dose_id=?",r->r.getObject(1,UUID.class),a.tenantId(),dose);
  if(patient.isPresent()&&!MedicationModel.inScope(a,patient.get()))throw new SafetyRefused("not_found");
  return patient.isPresent();
 }
 private static String priorTable(Connection c,TrustedAccessContext a,UUID command) throws SQLException {
  for(String t:List.of("medication_dose_records","medication_dose_checks","medication_dose_witness_attestations","medication_dose_corrections"))
   if(SafetySql.one(c,"SELECT 1 FROM "+t+" WHERE tenant_id=? AND facility_id=? AND command_id=?",r->1,a.tenantId(),a.facilityId(),command).isPresent())return t;
  return null;
 }
 /** Advances the shared revision only when the reviewed registry names the M09 input; which administrations count is the registry's decision, not this module's. */
 private static long advanceIfRegistered(Connection c,TrustedAccessContext a,Locked l,UUID dose,long entityVersion,String state,UUID command,String auth,Instant now) throws SQLException {
  var reg=SafetyGovernedConfig.active(c,a.tenantId(),SafetyGovernedConfig.REGISTRY);
  if(reg.isEmpty())return l.revision();
  @SuppressWarnings("unchecked") var inputs=(List<Map<String,Object>>)(List<?>)reg.get().payload().get("inputs");
  boolean listed=inputs.stream().anyMatch(i->DoseAdministrationModel.INPUT_ID.equals(i.get("inputId"))&&DoseAdministrationModel.MODULE.equals(i.get("sourceModule")));
  if(!listed)return l.revision();
  return PatientSafetyState.advance(c,a,l,new PatientSafetyState.SafetyInputChange(DoseAdministrationModel.MODULE,DoseAdministrationModel.INPUT_ID,DoseAdministrationModel.ENTITY_TYPE,dose,entityVersion,state,now,"M09",command,auth),null,now).safetyRevision();
 }
 /**
  * What the stock of the department needs to know about a dose (owner, 28 December 2026: a dose given on the ward lowers the stock of the department):
  * who supplies its order ({@link OrderSupply}), the hospital number of the patient, the ward the patient is in now, and who wrote this.
  * Read in the transaction of the dose, so the event says what was true when it was written. DoseStockRelay carries it to the stores.
  */
 private static void stockFacts(Connection c,TrustedAccessContext a,Map<String,Object> ev,UUID order,long orderVersion,UUID patient) throws SQLException {
  ev.put("supplySource",OrderSupply.of(c,a.tenantId(),order,(int)orderVersion));
  ev.put("actorId",a.actorId().toString());
  String number=PatientRecordNumbers.of(c,patient);
  if(number!=null)ev.put("patientNumber",number);
  PatientBedReads.Ward ward=PatientBedReads.ward(c,a.tenantId(),a.facilityId(),patient);
  if(ward!=null){ev.put("wardCode",ward.code());ev.put("wardName",ward.name());}
 }
 private static void outbox(Connection c,TrustedAccessContext a,UUID dose,long revision,String type,UUID command,Map<String,Object> payload) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),DoseAdministrationModel.AGGREGATE,dose,revision,type,command,SafetyJson.render(payload));
 }

 // ------------------------------------------------------------------------------------------------ M09-S02 bedside verification
 public CheckResult check(TrustedAccessContext a,UUID command,CheckInput in,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  if(in==null||in.doseId()==null||in.patientId()==null||in.orderVersion()<1||in.identityMethod()==null||!DoseAdministrationModel.TOKEN.matcher(in.identityMethod()).matches()||(in.scanRef()!=null&&!DoseAdministrationModel.REF.matcher(in.scanRef()).matches())
     ||!DoseAdministrationModel.valid(in.medication())||in.doseValue()==null||!DoseAdministrationModel.valid(in.unit())||!DoseAdministrationModel.valid(in.route())
     ||(in.scanUnavailableReason()!=null&&!HospitalWords.CODE.matcher(in.scanUnavailableReason()).matches()))throw new SafetyRefused("invalid_check");
  if(in.alreadyGiven()&&in.givenAt()==null)throw new SafetyRefused("invalid_check");
  if(in.givenAt()!=null&&in.givenAt().isAfter(now))throw new SafetyRefused("given_in_future");
  String h=hash(a.actorId()+"|"+(in.givenAt()==null?in.toString().replace(", givenAt=null, alreadyGiven=false]","]"):in));   // without a time the hash is the one stored before V1390, so an old retry still replays
  return guarded(a,in.patientId(),"medication.check",command,auth,DoseAdministrationModel.CAP_CHECK,f->early(a,in.doseId(),in.scanRef(),f),e->c->{
   Policy p=policy(c,a);   // governed configuration, not a patient safety input: reading it before the lock does not affect the decision's isolation
   Snapshot s=PatientSafetyState.lockAndRead(c,a,in.patientId(),p.requiredSafetyInputIds(),now);
   fault.at("after_lock");
   String prior=priorTable(c,a,command);
   if(prior!=null){
    var row=SafetySql.one(c,"SELECT check_id,order_version,safety_revision,valid_until,witness_required,request_hash FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND command_id=?",
     r->new Object[]{r.getObject(1,UUID.class),r.getLong(2),r.getLong(3),r.getTimestamp(4).toInstant(),r.getBoolean(5),r.getString(6)},a.tenantId(),a.facilityId(),command);
    if(row.isEmpty()||!h.equals(row.get()[5]))throw new SafetyRefused("command_id_reused");
    return new CheckResult((UUID)row.get()[0],(Long)row.get()[1],(Long)row.get()[2],(Instant)row.get()[3],(Boolean)row.get()[4],true);
   }
   if(exists(c,a,in.doseId()))throw new SafetyRefused("dose_already_recorded");
   DoseOrder o=order(c,a,in.doseId(),in.patientId(),in.orderVersion());notReplaced(o);
   boolean beforeDeath=givenBeforeDeath(c,a,o,in.givenAt(),in.alreadyGiven());
   if(!beforeDeath&&PatientSafetyState.orderReviewRequired(o.assessedPostRevision(),s.safetyRevision()))throw new SafetyRefused("order_review_required");   // the same condition M08 applies to issuance and release
   // What the prescriber named as impossible to know when signing does not stop the nurse (V1217); anything else missing still does.
   if(!s.complete()&&!AcceptedUnknownInputs.covers(c,a.tenantId(),o.orderId(),s.missingInputIds(),s.staleInputIds()))throw new SafetyRefused("safety_inputs_incomplete");
   privilege(c,a,p,now);List<ContentPin> pins=content(e,o);systems(p,in.unit(),in.route(),null);
   rights(o,in.medication(),in.doseValue(),in.unit(),in.route());boolean givenLate=rightTime(o,p,in.givenAt()==null?now:in.givenAt(),in.alreadyGiven());
   boolean witness=witnessRequired(o,p);
   if(!p.identityMethods().contains(in.identityMethod()))throw new SafetyRefused("invalid_check");
   boolean manual=p.manualIdentityMethods().contains(in.identityMethod());
   if(manual&&in.scanRef()!=null||!manual&&in.scanUnavailableReason()!=null)throw new SafetyRefused("invalid_check");
   if(manual){   // a stated reason, and a second person before the dose is given where the hospital asks for one (V1390, on by default); a controlled medicine always keeps its witness
    if(in.scanUnavailableReason()==null)throw new SafetyRefused("scan_reason_required");
    if(!DoseAdministrationModel.SCAN_UNAVAILABLE.contains(in.scanUnavailableReason())&&!HospitalWords.known(c,a,"scanReasons",in.scanUnavailableReason()))throw new SafetyRefused("invalid_check");   // the hospital's own reasons (V1621)
    witness=witness||WorkflowRules.on(c,a,WorkflowRule.MEDICATION_MANUAL_DOSE_SECOND_PERSON);
   }
   if(!manual){
    if(in.scanRef()==null)throw new SafetyRefused("bedside_verification_unavailable");
    if(ports.bedside().scanIsSingleUse()&&SafetySql.one(c,"SELECT 1 FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND attestation_ref=? AND dose_id<>? LIMIT 1",r->1,a.tenantId(),a.facilityId(),in.scanRef(),in.doseId()).isPresent())throw new SafetyRefused("bedside_verification_unavailable");
    switch(e.verdict()){   // for this patient and medicine: content() compared them with the locked order
     case MATCH->{}
     case PATIENT_MISMATCH->throw new SafetyRefused("wrong_patient");
     case PRODUCT_MISMATCH->throw new SafetyRefused("wrong_medication");
     default->throw new SafetyRefused("bedside_verification_unavailable");
    }
   }
   UUID id=UUID.randomUUID();Instant until=now.plusSeconds(p.checkValidSeconds());
   SafetySql.exec(c,"INSERT INTO medication_dose_checks (tenant_id,facility_id,check_id,command_id,request_hash,dose_id,patient_id,order_id,order_version,safety_revision,safety_inputs,policy_version,verification_source,identity_method,attestation_ref,right_patient,right_medication,right_dose,right_route,right_time,witness_required,checked_by,checked_at,valid_until,authorization_ref,scan_unavailable_reason,given_at,given_late) VALUES (?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,true,true,true,true,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,h,in.doseId(),in.patientId(),o.orderId(),o.orderVersion(),s.safetyRevision(),inputsJson(s),p.version(),manual?"MANUAL":"DEVICE",in.identityMethod(),in.scanRef(),!givenLate,witness,a.actorId(),now,until,auth,in.scanUnavailableReason(),in.givenAt(),givenLate);
   ContentPin.record(c,a,ContentPin.DOSE_CHECK,id,pins,now,auth);
   SafetyAudit.record(c,a,in.patientId(),DoseAdministrationModel.MODULE,"medication.check",command,auth,"OK",givenLate?"given_late":null);
   return new CheckResult(id,o.orderVersion(),s.safetyRevision(),until,witness,false);
  });
 }

 // ------------------------------------------------------------------------------------------------ independent double-check, performed under the witness's own session
 public WitnessResult witness(TrustedAccessContext a,UUID command,WitnessInput in,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  if(in==null||in.doseId()==null||in.patientId()==null||in.purpose()==null||!DoseAdministrationModel.PURPOSES.contains(in.purpose())||("CORRECTION".equals(in.purpose())&&in.checkId()!=null))throw new SafetyRefused("invalid_witness");
  String h=hash(a.actorId()+"|"+in);
  return guarded(a,in.patientId(),"medication.witness",command,auth,DoseAdministrationModel.CAP_WITNESS,c->{
   Policy p=policy(c,a);
   PatientSafetyState.lock(c,a,in.patientId());
   String prior=priorTable(c,a,command);
   if(prior!=null){
    var row=SafetySql.one(c,"SELECT attestation_id,request_hash FROM medication_dose_witness_attestations WHERE tenant_id=? AND facility_id=? AND command_id=?",r->new Object[]{r.getObject(1,UUID.class),r.getString(2)},a.tenantId(),a.facilityId(),command);
    if(row.isEmpty()||!h.equals(row.get()[1]))throw new SafetyRefused("command_id_reused");
    return new WitnessResult((UUID)row.get()[0],true);
   }
   privilege(c,a,p,now);
   if(in.checkId()!=null){
    var ck=SafetySql.one(c,"SELECT dose_id,patient_id,checked_by FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=?",r->new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class)},a.tenantId(),a.facilityId(),in.checkId()).orElseThrow(()->new SafetyRefused("not_found"));
    if(!MedicationModel.inScope(a,(UUID)ck[1]))throw new SafetyRefused("not_found");
    if(!in.doseId().equals(ck[0])||!in.patientId().equals(ck[1]))throw new SafetyRefused("witness_invalid");
    if(a.actorId().equals(ck[2]))throw new SafetyRefused("witness_same_as_actor");
   }else if("ADMINISTRATION".equals(in.purpose())&&p.downtimeProcedureRef()==null)throw new SafetyRefused("check_required");
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO medication_dose_witness_attestations (tenant_id,facility_id,attestation_id,command_id,request_hash,dose_id,patient_id,purpose,check_id,witness_id,attested_at,authorization_ref,verification_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'OWN_SESSION')",
    a.tenantId(),a.facilityId(),id,command,h,in.doseId(),in.patientId(),in.purpose(),in.checkId(),a.actorId(),now,auth);
   SafetyAudit.record(c,a,in.patientId(),DoseAdministrationModel.MODULE,"medication.witness",command,auth,"OK",null);
   return new WitnessResult(id,false);
  });
 }
 /**
  * The witness beside the nurse (drawing 3-nurse): they type their staff ID and PIN, the sign-in service checks the PIN and signs a proof, and the nurse's session
  * records the attestation (V1161). The proof is verified here for this witness and this check of this nurse. The witness needs the same active professional
  * privilege as when they confirm from their own sign-in; where the hospital lets staff work by their approved job (V1214), that job, which the sign-in service
  * read and signed in the proof, stands in for a missing register entry (V1390). The witness is never the nurse. A retry of the same command replays, with or without a new proof.
  */
 public WitnessResult witnessAtBedside(TrustedAccessContext a,UUID command,BedsideWitnessInput in,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  if(in==null||in.doseId()==null||in.patientId()==null||in.checkId()==null||in.witnessId()==null||in.pinProof()==null)throw new SafetyRefused("invalid_witness");
  String h=hash(a.actorId()+"|BEDSIDE_PIN|"+in.doseId()+"|"+in.patientId()+"|"+in.checkId()+"|"+in.witnessId());
  return guarded(a,in.patientId(),"medication.witness_bedside",command,auth,DoseAdministrationModel.CAP_ADMINISTER,c->{
   Policy p=policy(c,a);
   PatientSafetyState.lock(c,a,in.patientId());
   String prior=priorTable(c,a,command);
   if(prior!=null){
    var row=SafetySql.one(c,"SELECT attestation_id,request_hash FROM medication_dose_witness_attestations WHERE tenant_id=? AND facility_id=? AND command_id=?",r->new Object[]{r.getObject(1,UUID.class),r.getString(2)},a.tenantId(),a.facilityId(),command);
    if(row.isEmpty()||!h.equals(row.get()[1]))throw new SafetyRefused("command_id_reused");
    return new WitnessResult((UUID)row.get()[0],true);
   }
   if(!p.bedsideWitnessPin())throw new SafetyRefused("witness_pin_not_allowed");
   if(a.actorId().equals(in.witnessId()))throw new SafetyRefused("witness_same_as_actor");
   var ck=SafetySql.one(c,"SELECT dose_id,patient_id,checked_by,valid_until FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getTimestamp(4).toInstant()},a.tenantId(),a.facilityId(),in.checkId()).orElseThrow(()->new SafetyRefused("not_found"));
   if(!in.doseId().equals(ck[0])||!in.patientId().equals(ck[1]))throw new SafetyRefused("witness_invalid");
   if(!a.actorId().equals(ck[2]))throw new SafetyRefused("check_not_own");
   if(now.isAfter((Instant)ck[3]))throw new SafetyRefused("check_expired");
   if(exists(c,a,in.doseId()))throw new SafetyRefused("dose_already_recorded");
   String proof=ports.witnessPin().verify(in.pinProof(),in.witnessId(),WitnessPinProof.requestHash(in.checkId(),in.doseId(),in.patientId(),a.actorId()),now);
   boolean byJob=!registered(c,a,in.witnessId(),p,now);
   if(byJob&&!(ports.witnessPin().jobAttested(in.pinProof())&&WorkByJob.allowsWitness(c,a,in.witnessId(),p.requiredPrivilegeCodes())))throw new SafetyRefused("no_active_privilege");
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO medication_dose_witness_attestations (tenant_id,facility_id,attestation_id,command_id,request_hash,dose_id,patient_id,purpose,check_id,witness_id,attested_at,authorization_ref,verification_mode,recorded_by,pin_proof_hash,witness_by_job) VALUES (?,?,?,?,?,?,?,'ADMINISTRATION',?,?,?,?,'BEDSIDE_PIN',?,?,?)",
    a.tenantId(),a.facilityId(),id,command,h,in.doseId(),in.patientId(),in.checkId(),in.witnessId(),now,auth,a.actorId(),proof,byJob);
   SafetyAudit.record(c,a,in.patientId(),DoseAdministrationModel.MODULE,"medication.witness_bedside",command,auth,"OK",null);
   return new WitnessResult(id,false);
  });
 }
 private static UUID witnessOf(Connection c,TrustedAccessContext a,UUID attestation,UUID dose,String purpose) throws SQLException {
  var w=SafetySql.one(c,"SELECT witness_id,dose_id,purpose FROM medication_dose_witness_attestations WHERE tenant_id=? AND facility_id=? AND attestation_id=?",r->new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3)},a.tenantId(),a.facilityId(),attestation).orElseThrow(()->new SafetyRefused("witness_invalid"));
  if(!dose.equals(w[1])||!purpose.equals(w[2]))throw new SafetyRefused("witness_invalid");
  if(a.actorId().equals(w[0]))throw new SafetyRefused("witness_same_as_actor");
  return (UUID)w[0];
 }

 private static RecordResult replayRecord(Connection c,TrustedAccessContext a,UUID command,String h,String prior) throws SQLException {
  if(!"medication_dose_records".equals(prior))throw new SafetyRefused("command_id_reused");
  var row=SafetySql.one(c,"SELECT dose_id,outcome,checked_safety_revision,committed_safety_revision,request_hash FROM medication_dose_records WHERE tenant_id=? AND facility_id=? AND command_id=?",
   r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getLong(3),r.getLong(4),r.getString(5)},a.tenantId(),a.facilityId(),command).orElseThrow(()->new SafetyRefused("command_id_reused"));
  if(!h.equals(row[4]))throw new SafetyRefused("command_id_reused");
  return new RecordResult((UUID)row[0],(String)row[1],(Long)row[2],(Long)row[3],true);
 }

 // ------------------------------------------------------------------------------------------------ M09-S03 POST /medication-administrations (capability medication.administer, event MedicationAdministered)
 /** A dose as the phone app in use sends it, without the typed details. */
 public RecordResult administer(TrustedAccessContext a,UUID command,AdministerInput in,Instant now){return administer(a,command,in,EntryDetails.NONE,DoseAdministrationModel.PHONE,false,null,now);}
 /**
  * details is what the nurse typed besides the five rights (V1161), stored as entered. A dose given is never lost: without the batch, expiry or place the hospital
  * asks for it is kept with a mark for the ward manager (V1572), and notKnownReason says why (V1610). Only a form that asked the nurse for them (detailsAsked) and sends neither the
  * details nor a reason is refused; the phone in use, a downtime paper and a page opened before the update do not say so.
  */
 public RecordResult administer(TrustedAccessContext a,UUID command,AdministerInput in,EntryDetails details,String enteredOn,boolean detailsAsked,String notKnownReason,Instant now){
  if(enteredOn!=null&&!DoseAdministrationModel.PHONE.equals(enteredOn))throw new SafetyRefused("invalid_administration");
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  if(in==null||in.doseId()==null||in.patientId()==null||in.orderVersion()<1||in.safetyRevision()<1||!DoseAdministrationModel.valid(in.medication())||in.doseValue()==null||!DoseAdministrationModel.valid(in.unit())||!DoseAdministrationModel.valid(in.route())
     ||(in.site()!=null&&!DoseAdministrationModel.valid(in.site()))||in.occurredAt()==null||in.occurredAt().isAfter(now)||in.entryMode()==null||!DoseAdministrationModel.ENTRY_MODES.contains(in.entryMode())
     ||(in.lateReasonCode()!=null&&!DoseAdministrationModel.REASON.matcher(in.lateReasonCode()).matches())||(in.downtimeRef()!=null&&!DoseAdministrationModel.REF.matcher(in.downtimeRef()).matches())||details==null||!details.valid()
     ||!DoseAdministrationModel.text(notKnownReason,200)||notKnownReason!=null&&notKnownReason.strip().length()<3)throw new SafetyRefused("invalid_administration");
  boolean downtime="DOWNTIME".equals(in.entryMode());
  if(downtime!=(in.downtimeRef()!=null)||("REALTIME".equals(in.entryMode()))!=(in.lateReasonCode()==null))throw new SafetyRefused("invalid_administration");
  if(downtime&&in.checkId()!=null)throw new SafetyRefused("invalid_administration");
  String h=hash(a.actorId()+"|"+in+(EntryDetails.NONE.equals(details)?"":"|"+details)+(notKnownReason==null?"":"|"+notKnownReason.strip()));   // without details the hash is the one stored before V1161, so an old retry still replays
  return guarded(a,in.patientId(),"medication.administer",command,auth,DoseAdministrationModel.CAP_ADMINISTER,f->downtime?null:early(a,in.doseId(),null,f),e->c->{
   // DOWNTIME skips the bedside, content and check steps below. Whether and how that may happen is an open clinical decision, so it is refused while the M36 and M30 ports do not exist.
   if(downtime&&!ports.bedsideAndContentIntegrated())throw new SafetyRefused("downtime_entry_unavailable");
   Policy p=policy(c,a);
   if(downtime&&!in.downtimeRef().equals(p.downtimeProcedureRef()))throw new SafetyRefused("downtime_not_approved");
   // Retrospective downtime documentation records what already happened, so an unavailable safety source must not lose the record; it is stored as NOT_EVALUATED. Everything else repeats the check under the lock.
   Snapshot s=downtime?null:PatientSafetyState.lockAndRead(c,a,in.patientId(),p.requiredSafetyInputIds(),now);
   Locked l=downtime?PatientSafetyState.lock(c,a,in.patientId()):new Locked(a.tenantId(),a.facilityId(),in.patientId(),s.safetyRevision());
   fault.at("after_lock");
   String prior=priorTable(c,a,command);
   if(prior!=null)return replayRecord(c,a,command,h,prior);
   if(exists(c,a,in.doseId()))throw new SafetyRefused("dose_already_recorded");
   DoseOrder o=order(c,a,in.doseId(),in.patientId(),in.orderVersion());notReplaced(o);
   // After a death only the very time that the check judged counts, or the paper record of a downtime.
   boolean beforeDeath=givenBeforeDeath(c,a,o,in.occurredAt(),downtime||in.checkId()!=null&&SafetySql.one(c,"SELECT 1 FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=? AND dose_id=? AND given_at=?",
    r->1,a.tenantId(),a.facilityId(),in.checkId(),in.doseId(),in.occurredAt()).isPresent());
   if(beforeDeath&&"REALTIME".equals(in.entryMode()))throw new SafetyRefused("late_entry_required");
   if(!beforeDeath&&PatientSafetyState.orderReviewRequired(o.assessedPostRevision(),l.revision()))throw new SafetyRefused("order_review_required");
   if(in.safetyRevision()!=l.revision())throw new SafetyRefused("stale_revision");
   if(s!=null&&!s.complete()&&!AcceptedUnknownInputs.covers(c,a.tenantId(),o.orderId(),s.missingInputIds(),s.staleInputIds()))throw new SafetyRefused("safety_inputs_incomplete");
   privilege(c,a,p,now);
   List<ContentPin> pins=downtime?List.of():content(e,o);
   systems(p,in.unit(),in.route(),in.site());
   boolean siteMissing=in.site()==null&&DoseAdministrationModel.siteAsked(p,in.route());
   boolean packMissing=(details.batchNumber()==null||details.productExpiry()==null)&&WorkflowRules.on(c,a,WorkflowRule.MEDICATION_DOSE_BATCH_AND_EXPIRY);
   if(detailsAsked&&notKnownReason==null&&enteredOn==null&&!downtime){
    if(packMissing)throw new SafetyRefused("batch_and_expiry_required");
    if(siteMissing)throw new SafetyRefused("site_required");
   }
   rights(o,in.medication(),in.doseValue(),in.unit(),in.route());
   // Given late only at the very time the nurse stated and the check judged; a paper record of a downtime states it by itself.
   boolean stated=downtime||in.checkId()!=null&&SafetySql.one(c,"SELECT 1 FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=? AND dose_id=? AND given_late AND given_at=?",
    r->1,a.tenantId(),a.facilityId(),in.checkId(),in.doseId(),in.occurredAt()).isPresent();
   boolean givenLate=rightTime(downtime?o.withoutPrescriptionTime():o,p,in.occurredAt(),stated);   // a paper record may be older than the order in the system
   if(givenLate&&"REALTIME".equals(in.entryMode()))throw new SafetyRefused("late_entry_required");
   boolean late=Duration.between(in.occurredAt(),now).getSeconds()>p.lateEntryAfterSeconds();
   if(late&&"REALTIME".equals(in.entryMode()))throw new SafetyRefused("late_entry_required");
   if(in.lateReasonCode()!=null&&!p.reasonCodes().get("LATE").contains(in.lateReasonCode()))throw new SafetyRefused("reason_not_allowed");
   boolean checkNeedsWitness=false;
   if(!downtime){
    if(in.checkId()==null)throw new SafetyRefused("check_required");
    var ck=SafetySql.one(c,"SELECT dose_id,order_version,safety_revision,checked_by,valid_until,witness_required FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=?",
     r->new Object[]{r.getObject(1,UUID.class),r.getLong(2),r.getLong(3),r.getObject(4,UUID.class),r.getTimestamp(5).toInstant(),r.getBoolean(6)},a.tenantId(),a.facilityId(),in.checkId()).orElseThrow(()->new SafetyRefused("check_required"));
    if(!in.doseId().equals(ck[0]))throw new SafetyRefused("check_required");
    if((Long)ck[1]!=o.orderVersion())throw new SafetyRefused("stale_version");
    if((Long)ck[2]!=l.revision())throw new SafetyRefused("stale_revision");
    if(!a.actorId().equals(ck[3]))throw new SafetyRefused("check_not_own");
    if(now.isAfter((Instant)ck[4]))throw new SafetyRefused("check_expired");
    e.fresh().within(Duration.between(now,(Instant)ck[4]));
    checkNeedsWitness=(Boolean)ck[5];   // also true for a manual check where the hospital asks for a second person (V161, V1390)
   }
   boolean witness=witnessRequired(o,p)||checkNeedsWitness;
   // W1-01: the witness attested THIS check under their own session; the attestation is found here, so nobody copies an identifier from one screen to another.
   UUID attestation=in.witnessAttestationId();
   if(attestation==null&&witness&&in.checkId()!=null)
    attestation=SafetySql.one(c,"SELECT w.attestation_id FROM medication_dose_witness_attestations w WHERE w.tenant_id=? AND w.facility_id=? AND w.check_id=? AND w.dose_id=? AND w.purpose='ADMINISTRATION' AND w.witness_id<>? ORDER BY w.attested_at DESC LIMIT 1",
     r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),in.checkId(),in.doseId(),a.actorId()).orElse(null);
   if(witness&&attestation==null)throw new SafetyRefused("witness_required");
   UUID witnessId=attestation==null?null:witnessOf(c,a,attestation,in.doseId(),"ADMINISTRATION");
   long committed=advanceIfRegistered(c,a,l,in.doseId(),1,"ADMINISTERED",command,auth,now);
   SafetySql.exec(c,"INSERT INTO medication_dose_records (tenant_id,facility_id,dose_id,command_id,request_hash,patient_id,order_id,order_version,outcome,check_id,entry_mode,medication_system,medication_code,medication_version,medication_display,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,site_system,site_code,occurred_at,late_reason_code,downtime_ref,witness_attestation_id,witness_id,actor_id,recorded_at,safety_snapshot_state,safety_inputs,checked_safety_revision,committed_safety_revision,policy_version,authorization_ref,batch_number,product_expiry,infusion_rate,pain_score,wasted_amount,comment_text,supplied_by,given_late,entered_on,missing_details,details_reason) VALUES (?,?,?,?,?,?,?,?,'ADMINISTERED',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ? THEN ARRAY['SITE'] END,?)",
    a.tenantId(),a.facilityId(),in.doseId(),command,h,in.patientId(),o.orderId(),o.orderVersion(),in.checkId(),in.entryMode(),o.medication().system(),o.medication().code(),o.medicationVersion(),o.medicationDisplay(),in.doseValue(),in.unit().system(),in.unit().code(),in.route().system(),in.route().code(),
    in.site()==null?null:in.site().system(),in.site()==null?null:in.site().code(),in.occurredAt(),in.lateReasonCode(),in.downtimeRef(),attestation,witnessId,a.actorId(),now,downtime?"NOT_EVALUATED":"COMPLETE",downtime?"[]":inputsJson(s),l.revision(),committed,p.version(),auth,
    DoseAdministrationModel.strip(details.batchNumber()),details.productExpiry(),DoseAdministrationModel.strip(details.rate()),details.painScore(),DoseAdministrationModel.strip(details.wastedAmount()),DoseAdministrationModel.strip(details.comment()),details.suppliedBy(),givenLate,enteredOn,siteMissing,packMissing||siteMissing?DoseAdministrationModel.strip(notKnownReason):null);
   ContentPin.record(c,a,ContentPin.DOSE_RECORD,in.doseId(),pins,now,auth);
   fault.at("after_effect");
   Map<String,Object> ev=new LinkedHashMap<>();ev.put("doseId",in.doseId().toString());ev.put("patientId",in.patientId().toString());ev.put("orderId",o.orderId().toString());ev.put("orderVersion",o.orderVersion());ev.put("entryMode",in.entryMode());ev.put("safetyRevision",committed);if(givenLate)ev.put("givenLate",true);
   stockFacts(c,a,ev,o.orderId(),o.orderVersion(),in.patientId());
   ev.put("medicineCode",o.medication().code());ev.put("medicineName",o.medicationDisplay());ev.put("doseValue",in.doseValue().toPlainString());ev.put("doseUnit",in.unit().code());
   if(o.encounterId()!=null)ev.put("encounterId",o.encounterId().toString());
   if(details.suppliedBy()!=null)ev.put("suppliedBy",details.suppliedBy());
   outbox(c,a,in.doseId(),1,DoseAdministrationModel.EVENT_GIVEN,command,ev);
   fault.at("after_outbox");
   SafetyAudit.record(c,a,in.patientId(),DoseAdministrationModel.MODULE,"medication.administer",command,auth,"OK",givenLate?"given_late":null);
   return new RecordResult(in.doseId(),"ADMINISTERED",l.revision(),committed,false);
  });
 }

 // ------------------------------------------------------------------------------------------------ M09-S04 omitted / refused / held
 public RecordResult recordNotGiven(TrustedAccessContext a,UUID command,NotGivenInput in,Instant now){return recordNotGiven(a,command,in,null,now);}
 /** details: the nurse's own words besides the reason code (V1161), or null. */
 public RecordResult recordNotGiven(TrustedAccessContext a,UUID command,NotGivenInput in,String details,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  if(in==null||in.doseId()==null||in.patientId()==null||in.orderVersion()<1||in.outcome()==null||!DoseAdministrationModel.NOT_GIVEN.contains(in.outcome())||in.reasonCode()==null||!DoseAdministrationModel.REASON.matcher(in.reasonCode()).matches()
     ||(in.escalationRef()!=null&&!DoseAdministrationModel.REF.matcher(in.escalationRef()).matches())||in.occurredAt()==null||in.occurredAt().isAfter(now)||!DoseAdministrationModel.text(details,DoseAdministrationModel.NOTE_MAX))throw new SafetyRefused("invalid_outcome");
  String h=hash(a.actorId()+"|"+in+(details==null?"":"|"+details));
  return guarded(a,in.patientId(),"medication.outcome",command,auth,DoseAdministrationModel.CAP_OUTCOME,c->{
   Policy p=policy(c,a);
   // Documenting that a dose was NOT given must stay possible when a safety input is missing, so this takes the lock without demanding a complete snapshot.
   Locked l=PatientSafetyState.lock(c,a,in.patientId());
   String prior=priorTable(c,a,command);
   if(prior!=null)return replayRecord(c,a,command,h,prior);
   if(exists(c,a,in.doseId()))throw new SafetyRefused("dose_already_recorded");
   DoseOrder o=order(c,a,in.doseId(),in.patientId(),in.orderVersion());notReplaced(o);
   privilege(c,a,p,now);
   if(!p.reasonCodes().get(in.outcome()).contains(in.reasonCode()))throw new SafetyRefused("reason_not_allowed");
   if(p.typedReferenceOutcomes().contains(in.outcome())&&(in.escalationRef()==null||in.reviewAt()==null))throw new SafetyRefused("escalation_required");
   long committed=advanceIfRegistered(c,a,l,in.doseId(),1,in.outcome(),command,auth,now);
   SafetySql.exec(c,"INSERT INTO medication_dose_records (tenant_id,facility_id,dose_id,command_id,request_hash,patient_id,order_id,order_version,outcome,entry_mode,medication_system,medication_code,medication_version,medication_display,occurred_at,reason_code,escalation_ref,review_at,actor_id,recorded_at,safety_snapshot_state,safety_inputs,checked_safety_revision,committed_safety_revision,policy_version,authorization_ref,details_text) VALUES (?,?,?,?,?,?,?,?,?,'REALTIME',?,?,?,?,?,?,?,?,?,?,'NOT_EVALUATED','[]'::jsonb,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),in.doseId(),command,h,in.patientId(),o.orderId(),o.orderVersion(),in.outcome(),o.medication().system(),o.medication().code(),o.medicationVersion(),o.medicationDisplay(),in.occurredAt(),in.reasonCode(),in.escalationRef(),in.reviewAt(),a.actorId(),now,l.revision(),committed,p.version(),auth,DoseAdministrationModel.strip(details));
   Map<String,Object> ev=new LinkedHashMap<>();ev.put("doseId",in.doseId().toString());ev.put("patientId",in.patientId().toString());ev.put("outcome",in.outcome());ev.put("reasonCode",in.reasonCode());ev.put("safetyRevision",committed);
   outbox(c,a,in.doseId(),1,DoseAdministrationModel.EVENT_NOT_GIVEN,command,ev);
   SafetyAudit.record(c,a,in.patientId(),DoseAdministrationModel.MODULE,"medication.outcome",command,auth,"OK",null);
   return new RecordResult(in.doseId(),in.outcome(),l.revision(),committed,false);
  });
 }

 // ------------------------------------------------------------------------------------------------ M09-S05 correction: a separate linked record, never an overwrite
 public CorrectionResult correct(TrustedAccessContext a,UUID command,UUID dose,long ifMatchSeq,CorrectionInput in,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);Objects.requireNonNull(dose);
  if(in==null||in.kind()==null||!DoseAdministrationModel.CORRECTION_KINDS.contains(in.kind())||in.reasonCode()==null||!DoseAdministrationModel.REASON.matcher(in.reasonCode()).matches()||ifMatchSeq<0
     ||((in.doseValue()==null)!=(in.unit()==null))||(in.unit()!=null&&!DoseAdministrationModel.valid(in.unit()))||(in.route()!=null&&!DoseAdministrationModel.valid(in.route()))||(in.site()!=null&&!DoseAdministrationModel.valid(in.site()))||(in.occurredAt()!=null&&in.occurredAt().isAfter(now)))throw new SafetyRefused("invalid_correction");
  boolean values=in.doseValue()!=null||in.route()!=null||in.site()!=null||in.occurredAt()!=null;
  if("AMEND".equals(in.kind())!=values)throw new SafetyRefused("invalid_correction");
  String h=hash(a.actorId()+"|"+dose+"|"+in);
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_id FROM medication_dose_records WHERE tenant_id=? AND dose_id=?",r->r.getObject(1,UUID.class),a.tenantId(),dose).orElse(null));
  if(patient==null)throw new SafetyRefused("not_found");
  return guarded(a,patient,"medication.correct",command,auth,DoseAdministrationModel.CAP_CORRECT,c->{
   Policy p=policy(c,a);
   Locked l=PatientSafetyState.lock(c,a,patient);
   String prior=priorTable(c,a,command);
   if(prior!=null){
    var row=SafetySql.one(c,"SELECT correction_id,correction_seq,committed_safety_revision,request_hash FROM medication_dose_corrections WHERE tenant_id=? AND facility_id=? AND command_id=?",r->new Object[]{r.getObject(1,UUID.class),r.getInt(2),r.getLong(3),r.getString(4)},a.tenantId(),a.facilityId(),command);
    if(row.isEmpty()||!h.equals(row.get()[3]))throw new SafetyRefused("command_id_reused");
    return new CorrectionResult((UUID)row.get()[0],(Integer)row.get()[1],(Long)row.get()[2],true);
   }
   String outcome=SafetySql.one(c,"SELECT outcome FROM medication_dose_records WHERE tenant_id=? AND dose_id=?",r->r.getString(1),a.tenantId(),dose).orElseThrow(()->new SafetyRefused("not_found"));
   var last=SafetySql.one(c,"SELECT correction_seq,kind FROM medication_dose_corrections WHERE tenant_id=? AND dose_id=? ORDER BY correction_seq DESC LIMIT 1",r->new Object[]{r.getInt(1),r.getString(2)},a.tenantId(),dose);
   int cur=last.map(x->(Integer)x[0]).orElse(0);
   if(last.isPresent()&&"ENTERED_IN_ERROR".equals(last.get()[1]))throw new SafetyRefused("record_closed");
   if(cur!=ifMatchSeq)throw new SafetyRefused("stale_version");
   if("AMEND".equals(in.kind())&&!"ADMINISTERED".equals(outcome))throw new SafetyRefused("correction_not_applicable");
   privilege(c,a,p,now);
   if(!p.reasonCodes().get("CORRECTION").contains(in.reasonCode()))throw new SafetyRefused("reason_not_allowed");
   systems(p,in.unit(),in.route(),in.site());
   if(p.correctionWitnessRequired()&&in.witnessAttestationId()==null)throw new SafetyRefused("witness_required");
   UUID witnessId=in.witnessAttestationId()==null?null:witnessOf(c,a,in.witnessAttestationId(),dose,"CORRECTION");
   int seq=cur+1;UUID id=UUID.randomUUID();
   long committed=advanceIfRegistered(c,a,l,dose,seq+1L,"AMEND".equals(in.kind())?"CORRECTED":"ENTERED_IN_ERROR",command,auth,now);
   SafetySql.exec(c,"INSERT INTO medication_dose_corrections (tenant_id,facility_id,correction_id,command_id,request_hash,dose_id,correction_seq,patient_id,kind,reason_code,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,site_system,site_code,occurred_at,witness_attestation_id,witness_id,actor_id,recorded_at,committed_safety_revision,policy_version,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,h,dose,seq,patient,in.kind(),in.reasonCode(),in.doseValue(),in.unit()==null?null:in.unit().system(),in.unit()==null?null:in.unit().code(),in.route()==null?null:in.route().system(),in.route()==null?null:in.route().code(),in.site()==null?null:in.site().system(),in.site()==null?null:in.site().code(),in.occurredAt(),in.witnessAttestationId(),witnessId,a.actorId(),now,committed,p.version(),auth);
   Map<String,Object> ev=new LinkedHashMap<>();ev.put("doseId",dose.toString());ev.put("patientId",patient.toString());ev.put("correctionSeq",seq);ev.put("kind",in.kind());ev.put("safetyRevision",committed);
   // For the stock of the department: who supplied the order of this dose, and the corrected dose where the correction changes it.
   Object[] of=SafetySql.one(c,"SELECT order_id,order_version FROM medication_dose_records WHERE tenant_id=? AND dose_id=?",r->new Object[]{r.getObject(1,UUID.class),r.getInt(2)},a.tenantId(),dose).orElse(null);
   if(of!=null)stockFacts(c,a,ev,(UUID)of[0],((Integer)of[1]).longValue(),patient);
   if(in.doseValue()!=null){ev.put("doseValue",in.doseValue().toPlainString());ev.put("doseUnit",in.unit().code());}
   outbox(c,a,dose,seq+1L,DoseAdministrationModel.EVENT_CORRECTED,command,ev);
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.correct",command,auth,"OK",null);
   return new CorrectionResult(id,seq,committed,false);
  });
 }

 // ------------------------------------------------------------------------------------------------ reads (each one audited)
 private static final String REC="dose_id,patient_id,order_id,order_version,outcome,entry_mode,medication_system,medication_code,medication_version,medication_display,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,site_system,site_code,occurred_at,reason_code,escalation_ref,review_at,late_reason_code,downtime_ref,witness_id,actor_id,recorded_at,safety_snapshot_state,checked_safety_revision,committed_safety_revision,batch_number,product_expiry,infusion_rate,pain_score,wasted_amount,comment_text,details_text,supplied_by,medication_dose_given_late(tenant_id,dose_id),entered_on,array_to_string(missing_details,','),details_reason";
 private static String coded(String s,String c){return s==null?null:s+" | "+c;}
 private static BigDecimal plain(BigDecimal d){return d==null?null:new BigDecimal(d.stripTrailingZeros().toPlainString());}
 /** The mark of V1572 as a list; empty when nothing is missing. */
 private static List<Object> missing(String joined){return joined==null||joined.isEmpty()?List.of():new ArrayList<>(List.of(joined.split(",")));}
 private static Map<String,Object> recordMap(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("doseId",r.getString(1));m.put("patientId",r.getString(2));m.put("orderId",r.getString(3));m.put("orderVersion",r.getLong(4));m.put("outcome",r.getString(5));m.put("entryMode",r.getString(6));
  m.put("medicationSystem",r.getString(7));m.put("medicationCode",r.getString(8));m.put("medicationVersion",r.getString(9));m.put("medicationDisplay",r.getString(10));
  BigDecimal v=plain(r.getBigDecimal(11));m.put("doseValue",v==null?null:v.toPlainString());m.put("doseUnitSystem",r.getString(12));m.put("doseUnitCode",r.getString(13));m.put("routeSystem",r.getString(14));m.put("routeCode",r.getString(15));m.put("siteSystem",r.getString(16));m.put("siteCode",r.getString(17));
  m.put("occurredAt",r.getTimestamp(18).toInstant().toString());m.put("reasonCode",r.getString(19));m.put("escalationRef",r.getString(20));m.put("reviewAt",r.getTimestamp(21)==null?null:r.getTimestamp(21).toInstant().toString());m.put("lateReasonCode",r.getString(22));m.put("downtimeRef",r.getString(23));
  m.put("witnessId",r.getString(24));m.put("actorId",r.getString(25));m.put("recordedAt",r.getTimestamp(26).toInstant().toString());m.put("safetySnapshotState",r.getString(27));m.put("checkedSafetyRevision",r.getLong(28));m.put("committedSafetyRevision",r.getLong(29));
  long pain=r.getLong(33);Long painScore=r.wasNull()?null:pain;
  m.put("batchNumber",r.getString(30));m.put("productExpiry",r.getString(31));m.put("rate",r.getString(32));m.put("painScore",painScore);m.put("wastedAmount",r.getString(34));m.put("comment",r.getString(35));m.put("details",r.getString(36));m.put("suppliedBy",r.getString(37));m.put("givenLate",r.getBoolean(38));
  m.put("enteredOn",r.getString(39));m.put("missingDetails",missing(r.getString(40)));m.put("missingReason",r.getString(41));
  return m;
 }
 private static Optional<Map<String,Object>> record(Connection c,TrustedAccessContext a,UUID dose) throws SQLException {
  return SafetySql.one(c,"SELECT "+REC+" FROM medication_dose_records WHERE tenant_id=? AND dose_id=?",DoseAdministrationJdbc::recordMap,a.tenantId(),dose);
 }
 /** The corrections of one dose, oldest first. The dose record itself is never edited. */
 private static List<Map<String,Object>> corrections(Connection c,TrustedAccessContext a,UUID dose) throws SQLException {
  return SafetySql.query(c,"SELECT correction_id,correction_seq,kind,reason_code,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,site_system,site_code,occurred_at,witness_id,actor_id,recorded_at FROM medication_dose_corrections WHERE tenant_id=? AND dose_id=? ORDER BY correction_seq",r->{
   Map<String,Object> m=new LinkedHashMap<>();m.put("correctionId",r.getString(1));m.put("correctionSeq",r.getInt(2));m.put("kind",r.getString(3));m.put("reasonCode",r.getString(4));BigDecimal v=plain(r.getBigDecimal(5));m.put("doseValue",v==null?null:v.toPlainString());m.put("doseUnitSystem",r.getString(6));m.put("doseUnitCode",r.getString(7));m.put("routeSystem",r.getString(8));m.put("routeCode",r.getString(9));m.put("siteSystem",r.getString(10));m.put("siteCode",r.getString(11));
   m.put("occurredAt",r.getTimestamp(12)==null?null:r.getTimestamp(12).toInstant().toString());m.put("witnessId",r.getString(13));m.put("actorId",r.getString(14));m.put("recordedAt",r.getTimestamp(15).toInstant().toString());return m;},a.tenantId(),dose);
 }
 private static void patientVisible(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM patient_safety_state WHERE tenant_id=? AND patient_id=?",r->1,a.tenantId(),patient).isEmpty())throw new SafetyRefused("not_found");
 }

 /** What the round shows beside a dose and M09 does not own: read once per answer, through the api packages of the wards (M04) and of prescribing (M08). Display only. */
 private record RoundContext(Map<UUID,String> numbers,Map<UUID,PatientBedReads.Place> beds,Map<UUID,DoseRoundOrderReads.Order> orders,Map<String,Instant> lastGiven,Set<String> lastGivenLate){
  void patient(Map<String,Object> m,UUID patient,String weight){
   var place=beds.get(patient);
   m.put("recordNumber",numbers.get(patient));m.put("ward",place==null?null:place.ward());m.put("bed",place==null?null:place.bed());m.put("weight",weight);
  }
  String weight(DoseOrder o){var x=orders.get(o.orderId());return x==null?null:x.weight();}
  /** The weight on the patient's newest prescription that has one. */
  String weight(UUID patient){return orders.values().stream().filter(x->patient.equals(x.patientId())&&x.weight()!=null).map(DoseRoundOrderReads.Order::weight).findFirst().orElse(null);}
  void dose(Map<String,Object> m,DoseOrder o,Policy p){
   var x=orders.get(o.orderId());var last=lastGiven.get(key(o.patientId(),o.medication().system(),o.medication().code()));
   m.put("lastGivenAt",last==null?null:last.toString());m.put("lastGivenLate",lastGivenLate.contains(key(o.patientId(),o.medication().system(),o.medication().code())));m.put("reason",x==null?null:x.indication());m.put("prescriberId",x==null?null:x.prescriberId().toString());m.put("pharmacyState",x==null?null:x.pharmacyState());
   m.put("witnessRequired",o.alertFlags()==null?null:(Object)witnessRequired(o,p));
   m.put("controlled",o.alertFlags()==null?null:(Object)o.alertFlags().contains(CONTROLLED_FLAG));
  }
  static String key(UUID patient,String system,String code){return patient+"|"+system+"|"+code;}
 }
 /** Reads what the round shows beside the doses (record number, bed, prescription, last dose given) once for the whole answer. Display only: no decision uses it. */
 private static RoundContext roundContext(Connection c,TrustedAccessContext a,Set<UUID> patients,List<DoseOrder> doses) throws SQLException {
  Map<String,Instant> last=new HashMap<>();Set<String> late=new HashSet<>();
  // The last time each medicine was given here: the corrected time where the nurse corrected it, and never a record entered in error.
  SafetySql.query(c,"SELECT DISTINCT ON (r.patient_id,r.medication_system,r.medication_code) r.patient_id,r.medication_system,r.medication_code,medication_dose_given_at(r.tenant_id,r.dose_id) AS at,medication_dose_given_late(r.tenant_id,r.dose_id)"
    +" FROM medication_dose_records r WHERE r.tenant_id=? AND r.facility_id=? AND r.patient_id=ANY(?) AND r.outcome='ADMINISTERED'"
    +" AND NOT EXISTS (SELECT 1 FROM medication_dose_corrections e WHERE e.tenant_id=r.tenant_id AND e.dose_id=r.dose_id AND e.kind='ENTERED_IN_ERROR') ORDER BY 1,2,3,4 DESC",
   r->{String k=RoundContext.key(r.getObject(1,UUID.class),r.getString(2),r.getString(3));if(r.getBoolean(5))late.add(k);return last.put(k,r.getTimestamp(4).toInstant());},a.tenantId(),a.facilityId(),c.createArrayOf("uuid",patients.toArray()));
  Set<UUID> orders=new LinkedHashSet<>();for(DoseOrder o:doses)orders.add(o.orderId());
  return new RoundContext(PatientRecordNumbers.of(c,patients),PatientBedReads.current(c,a.tenantId(),a.facilityId(),patients),DoseRoundOrderReads.forOrders(c,a.tenantId(),a.facilityId(),orders),last,late);
 }

 /** M09-S01. Status is always text. The safety view is display-only and never feeds a decision. */
 public Map<String,Object> administrationRecord(TrustedAccessContext a,UUID patient,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,patient,"medication.read.mar",null,auth,DoseAdministrationModel.CAP_READ,c->{
   patientVisible(c,a,patient);
   Policy p=policy(c,a);
   List<DoseOrder> doses=ports.orders().dueDoses(c,a,patient).stream().filter(o->patient.equals(o.patientId())).toList();
   RoundContext ctx=roundContext(c,a,Set.of(patient),doses);
   Map<UUID,Map<String,Object>> records=new HashMap<>();
   for(var m:SafetySql.query(c,"SELECT "+REC+" FROM medication_dose_records WHERE tenant_id=? AND patient_id=?",DoseAdministrationJdbc::recordMap,a.tenantId(),patient))records.put(UUID.fromString((String)m.get("doseId")),m);
   // An entry taken back keeps its outcome, for a record is never changed; it is marked, so no page shows the dose as given.
   Set<UUID> takenBack=new HashSet<>(SafetySql.query(c,"SELECT k.dose_id FROM medication_dose_corrections k JOIN medication_dose_records r ON r.tenant_id=k.tenant_id AND r.dose_id=k.dose_id WHERE k.tenant_id=? AND r.patient_id=? AND k.kind='ENTERED_IN_ERROR'",r->r.getObject(1,UUID.class),a.tenantId(),patient));
   records.forEach((dose,m)->m.put("enteredInError",takenBack.contains(dose)));
   List<Object> out=new ArrayList<>();
   for(DoseOrder o:doses){
    var rec=records.get(o.doseId());
    boolean checked=rec==null&&SafetySql.one(c,"SELECT 1 FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND dose_id=? AND order_version=? AND valid_until>=? LIMIT 1",r->1,a.tenantId(),a.facilityId(),o.doseId(),o.orderVersion(),now).isPresent();
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("doseId",o.doseId().toString());m.put("orderId",o.orderId().toString());m.put("orderVersion",o.orderVersion());m.put("orderStatus",o.orderStatus());m.put("medication",coded(o.medication().system(),o.medication().code()));m.put("medicationDisplay",o.medicationDisplay());
    m.put("doseValue",o.doseValue()==null?null:plain(o.doseValue()).toPlainString());m.put("unit",o.unit()==null?null:coded(o.unit().system(),o.unit().code()));m.put("route",o.route()==null?null:coded(o.route().system(),o.route().code()));m.put("scheduledAt",o.scheduledAt()==null?null:o.scheduledAt().toString());
    boolean closed=rec==null&&DoseAdministrationPorts.DOSE_REPLACED.equals(o.orderStatus());
    boolean stopped=rec==null&&DoseAdministrationPorts.ORDER_STOPPED_BY_DEATH.equals(o.orderStatus());   // never due and never late: the patient died
    m.put("status",rec!=null?rec.get("outcome"):closed?"REPLACED":stopped?"STOPPED":checked?"CHECKED":"DUE");
    m.put("late",rec==null&&!closed&&!stopped&&o.scheduledAt()!=null&&now.isAfter(o.scheduledAt().plusSeconds(p.lateToleranceSeconds())));
    m.put("record",rec);
    ctx.dose(m,o,p);
    out.add(m);
   }
   var snap=PatientSafetyState.readForDisplay(c,a,patient,p.requiredSafetyInputIds(),now);
   Map<String,Object> s=new LinkedHashMap<>();s.put("revision",snap.safetyRevision());s.put("registryConfigured",snap.registryConfigured());s.put("complete",snap.complete());s.put("missingInputIds",snap.missingInputIds());s.put("staleInputIds",snap.staleInputIds());s.put("displayOnly",true);
   Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",patient.toString());ctx.patient(m,patient,ctx.weight(patient));m.put("doses",out);m.put("safety",s);
   putWithoutTimes(m,c,a,ports.orders(),Set.of(patient),now);
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.read.mar",null,auth,"OK",null);
   return m;
  });
 }

 /** The orders of the round that have no dose to come (no times yet, times ended) and the as-needed ones, at most 200: display only. A source that cannot answer refuses, so the round never looks empty by mistake. */
 private static final int WITHOUT_TIMES_CAP=200;
 /**
  * Adds the orders of the caller's patients that have no scheduled time, up to a limit, and says when the list was cut, so that a missing line is never
  * taken for "nothing to give".
  */
 private static void putWithoutTimes(Map<String,Object> out,Connection c,TrustedAccessContext a,DoseOrderPort source,Set<UUID> patients,Instant now) throws SQLException {
  var rows=source.withoutTimes(c,a,patients,now,WITHOUT_TIMES_CAP+1);
  var shown=rows.stream().limit(WITHOUT_TIMES_CAP).filter(o->MedicationModel.inScope(a,o.patientId())).toList();
  Set<UUID> people=new LinkedHashSet<>();for(var o:shown)people.add(o.patientId());
  var beds=PatientBedReads.current(c,a.tenantId(),a.facilityId(),people);
  List<Object> list=new ArrayList<>();
  for(var o:shown){
   var bed=beds.get(o.patientId());Map<String,Object> m=new LinkedHashMap<>();
   m.put("orderId",o.orderId().toString());m.put("orderVersion",o.orderVersion());m.put("patientId",o.patientId().toString());m.put("encounterId",o.encounterId().toString());m.put("prescriberId",o.prescriberId().toString());
   m.put("medicationDisplay",o.display());m.put("doseValue",o.doseValue()==null?null:plain(o.doseValue()).toPlainString());m.put("unit",o.unitCode());m.put("route",o.routeCode());m.put("frequency",o.frequencyCode());
   m.put("need",o.need());m.put("lastGivenAt",o.lastGivenAt()==null?null:o.lastGivenAt().toString());m.put("againFrom",o.againFrom()==null?null:o.againFrom().toString());m.put("ward",bed==null?null:bed.ward());m.put("bed",bed==null?null:bed.bed());
   list.add(m);
  }
  out.put("withoutTimes",list);out.put("withoutTimesTruncated",rows.size()>WITHOUT_TIMES_CAP);
 }

 static final int WORKLIST_CAP=1000;
 private static boolean overdue(DoseOrder o,Policy p,Instant now){return o.scheduledAt()!=null&&now.isAfter(o.scheduledAt().plusSeconds(p.lateToleranceSeconds()));}
 /** Staff worklist: doses not yet recorded whose time has come (within the policy's early tolerance) for the caller's care scope, earliest first.
  * Scope is the M08/M09 rule: medication:facility sees the facility, otherwise only permitted patients; no scope is an empty list. Paged, with a total. */
 public Map<String,Object> worklist(TrustedAccessContext a,int page,int size,Instant now){
  String auth=gate.authorizationRef();
  if(page<0||page>10_000||size<1||size>100)throw new IllegalArgumentException("page");
  return guarded(a,null,"medication.read.worklist",null,auth,DoseAdministrationModel.CAP_READ,c->{
   boolean facilityWide=a.capabilities().contains(MedicationModel.FACILITY);
   List<DoseOrder> due=new ArrayList<>();boolean truncated=false;Policy p=null;
   if(facilityWide||!a.permittedPatientIds().isEmpty()){
    p=policy(c,a);
    var doses=ports.orders().dueInScope(c,a,facilityWide?null:a.permittedPatientIds(),now.plusSeconds(p.earlyToleranceSeconds()),WORKLIST_CAP+1);
    truncated=doses.size()>WORKLIST_CAP;
    var shown=doses.stream().limit(WORKLIST_CAP).filter(o->DoseAdministrationPorts.ORDER_ACTIVE.equals(o.orderStatus())&&MedicationModel.inScope(a,o.patientId())).toList();
    Set<UUID> recorded=new HashSet<>();
    if(!shown.isEmpty())recorded.addAll(SafetySql.query(c,"SELECT dose_id FROM medication_dose_records WHERE tenant_id=? AND facility_id=? AND dose_id=ANY(?)",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),c.createArrayOf("uuid",shown.stream().map(DoseOrder::doseId).toArray())));
    for(DoseOrder o:shown)if(!recorded.contains(o.doseId()))due.add(o);
   }
   int from=(int)Math.min((long)page*size,due.size()),to=Math.min(from+size,due.size());
   List<DoseOrder> onPage=due.subList(from,to);List<Object> items=new ArrayList<>();long late=0;
   for(DoseOrder o:due)if(overdue(o,p,now))late++;
   if(!onPage.isEmpty()){
    Set<UUID> patients=new LinkedHashSet<>();for(DoseOrder o:onPage)patients.add(o.patientId());
    RoundContext ctx=roundContext(c,a,patients,onPage);
    for(DoseOrder o:onPage){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("doseId",o.doseId().toString());m.put("patientId",o.patientId().toString());m.put("encounterId",o.encounterId()==null?null:o.encounterId().toString());m.put("orderId",o.orderId().toString());m.put("medicationDisplay",o.medicationDisplay());
     m.put("doseValue",o.doseValue()==null?null:plain(o.doseValue()).toPlainString());m.put("unit",o.unit()==null?null:coded(o.unit().system(),o.unit().code()));m.put("route",o.route()==null?null:coded(o.route().system(),o.route().code()));
     m.put("scheduledAt",o.scheduledAt()==null?null:o.scheduledAt().toString());m.put("overdue",overdue(o,p,now));
     ctx.patient(m,o.patientId(),ctx.weight(o));ctx.dose(m,o,p);
     items.add(m);
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",items);out.put("page",(long)page);out.put("size",(long)size);out.put("total",(long)due.size());
   out.put("overdue",late);out.put("truncated",truncated);
   putWithoutTimes(out,c,a,ports.orders(),facilityWide?null:a.permittedPatientIds(),now);
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.read.worklist",null,auth,"OK",null);
   return out;
  });
 }

 static final int DAY_SUMMARY_CAP=5000,WINDOW_DAYS=2;   // a protocol bound of the day summary (one hospital day plus a time-zone change), not a hospital choice
 /**
  * Drawing 3-nurse Reports ("Doses given", "Doses by route"): doses recorded from (inclusive) to (exclusive), a window of at most 48 hours that
  * the client sets to the hospital day. Counts only, by outcome and by route code; same scope rule as the worklist (medication:facility sees the
  * facility, otherwise only permitted patients). Read only and audited.
  */
 public Map<String,Object> daySummary(TrustedAccessContext a,Instant from,Instant to,Instant now){
  String auth=gate.authorizationRef();
  if(from==null||to==null||!to.isAfter(from)||to.isAfter(from.plus(WINDOW_DAYS,java.time.temporal.ChronoUnit.DAYS))||from.isAfter(now.plus(1,java.time.temporal.ChronoUnit.DAYS)))throw new IllegalArgumentException("window");
  return guarded(a,null,"medication.read.day_summary",null,auth,DoseAdministrationModel.CAP_READ,c->{
   boolean facilityWide=a.capabilities().contains(MedicationModel.FACILITY);
   Map<String,Object> byOutcome=new LinkedHashMap<>();Map<String,Object> byRoute=new LinkedHashMap<>();long total=0,given=0;boolean truncated=false;
   if(facilityWide||!a.permittedPatientIds().isEmpty()){
    var rows=SafetySql.query(c,"SELECT patient_id,outcome,route_code FROM medication_dose_records WHERE tenant_id=? AND facility_id=? AND recorded_at>=? AND recorded_at<? ORDER BY recorded_at LIMIT ?",
     r->new String[]{r.getString(1),r.getString(2),r.getString(3)},a.tenantId(),a.facilityId(),from,to,DAY_SUMMARY_CAP+1);
    truncated=rows.size()>DAY_SUMMARY_CAP;
    for(String[] r:rows.stream().limit(DAY_SUMMARY_CAP).toList()){
     if(!MedicationModel.inScope(a,UUID.fromString(r[0])))continue;
     total++;byOutcome.merge(r[1],1L,(x,y)->(Long)x+(Long)y);
     if("ADMINISTERED".equals(r[1])){given++;byRoute.merge(r[2]==null?"UNSPECIFIED":r[2],1L,(x,y)->(Long)x+(Long)y);}
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("from",from.toString());out.put("to",to.toString());out.put("recorded",total);out.put("given",given);
   out.put("byOutcome",byOutcome);out.put("byRoute",byRoute);out.put("truncated",truncated);
   // The doses kept without the batch, expiry or place the hospital asks for (V1572), newest first: the ward manager has them completed.
   List<Object> incomplete=new ArrayList<>();
   if(facilityWide||!a.permittedPatientIds().isEmpty())
    for(Object[] r:SafetySql.query(c,"SELECT patient_id,dose_id,medication_display,occurred_at,actor_id,entered_on,array_to_string(missing_details,','),details_reason FROM medication_dose_records WHERE tenant_id=? AND facility_id=? AND recorded_at>=? AND recorded_at<? AND missing_details IS NOT NULL ORDER BY recorded_at DESC LIMIT ?",
      r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getTimestamp(4).toInstant().toString(),r.getString(5),r.getString(6),r.getString(7),r.getString(8)},a.tenantId(),a.facilityId(),from,to,WITNESS_CAP)){
     if(!MedicationModel.inScope(a,(UUID)r[0]))continue;
     Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",r[0].toString());m.put("doseId",r[1]);m.put("medicationDisplay",r[2]);m.put("occurredAt",r[3]);m.put("actorId",r[4]);m.put("enteredOn",r[5]);m.put("missingDetails",missing((String)r[6]));m.put("missingReason",r[7]);
     incomplete.add(m);
    }
   out.put("incomplete",incomplete);
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.read.day_summary",null,auth,"OK",null);
   return out;
  });
 }
 // ------------------------------------------------------------------------------------------------ the independent double-check, from the witness's side (W1-01)
 static final int WITNESS_CAP=200;
 /**
  * "Doses awaiting my witness": bedside checks made by SOMEONE ELSE that need a second person, are still valid, have no administration witness yet and whose dose is not recorded.
  * Same scope rule as the worklist. Display only: the witness command repeats every check under the lock, and the database refuses a witness who is the checker.
  * The order owner's description of each dose is shown when it answers; a dose it cannot describe is still listed, never hidden.
  */
 public Map<String,Object> witnessRequests(TrustedAccessContext a,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,null,"medication.read.witness_requests",null,auth,DoseAdministrationModel.CAP_WITNESS,c->{
   boolean facilityWide=a.capabilities().contains(MedicationModel.FACILITY);
   List<Map<String,Object>> items=new ArrayList<>();
   if(facilityWide||!a.permittedPatientIds().isEmpty()){
    var rows=SafetySql.query(c,"SELECT k.check_id,k.dose_id,k.patient_id,k.order_version,k.checked_by,k.checked_at,k.valid_until,k.verification_source,k.scan_unavailable_reason FROM medication_dose_checks k"
     +" WHERE k.tenant_id=? AND k.facility_id=? AND k.witness_required AND k.valid_until>? AND k.checked_by<>?"
     +" AND NOT EXISTS (SELECT 1 FROM medication_dose_witness_attestations w WHERE w.tenant_id=k.tenant_id AND w.facility_id=k.facility_id AND w.check_id=k.check_id AND w.purpose='ADMINISTRATION')"
     +" AND NOT EXISTS (SELECT 1 FROM medication_dose_records d WHERE d.tenant_id=k.tenant_id AND d.dose_id=k.dose_id)"
     +" ORDER BY k.valid_until LIMIT ?",
     r->{Map<String,Object> m=new LinkedHashMap<>();m.put("checkId",r.getString(1));m.put("doseId",r.getString(2));m.put("patientId",r.getString(3));m.put("orderVersion",r.getLong(4));m.put("checkedBy",r.getString(5));
      m.put("checkedAt",r.getTimestamp(6).toInstant().toString());m.put("validUntil",r.getTimestamp(7).toInstant().toString());m.put("verificationSource",r.getString(8));m.put("scanUnavailableReason",r.getString(9));return m;},
     a.tenantId(),a.facilityId(),now,a.actorId(),WITNESS_CAP+1);
    for(var m:rows){
     if(items.size()>=WITNESS_CAP)break;
     if(!MedicationModel.inScope(a,UUID.fromString((String)m.get("patientId"))))continue;
     DoseOrder o=null;
     try{o=ports.orders().readDose(c,a,UUID.fromString((String)m.get("doseId"))).orElse(null);}catch(SafetyRefused ignored){}
     boolean described=o!=null&&o.patientId().toString().equals(m.get("patientId"));
     m.put("medicationDisplay",described?o.medicationDisplay():null);
     m.put("doseValue",described&&o.doseValue()!=null?plain(o.doseValue()).toPlainString():null);
     m.put("unit",described&&o.unit()!=null?coded(o.unit().system(),o.unit().code()):null);
     m.put("route",described&&o.route()!=null?coded(o.route().system(),o.route().code()):null);
     m.put("scheduledAt",described&&o.scheduledAt()!=null?o.scheduledAt().toString():null);
     m.put("orderDescribed",described);
     items.add(m);
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",new ArrayList<Object>(items));out.put("total",(long)items.size());out.put("more",items.size()>=WITNESS_CAP);
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.read.witness_requests",null,auth,"OK",null);
   return out;
  });
 }
 // ------------------------------------------------------------------------------------------------ drawing 21: corrections waiting for a countersignature (V1060)
 public record CountersignResult(UUID countersignId,boolean replayed){}
 /**
  * Corrections recorded without a witness (allowed only when the active policy does not require one) that nobody has countersigned yet.
  * Same scope rule as the witness list. The reader's own corrections are listed too (marked own) so they can see what waits; only another
  * person can countersign them (the database refuses the corrector).
  */
 public Map<String,Object> correctionsAwaitingCountersign(TrustedAccessContext a,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,null,"medication.read.countersign_queue",null,auth,DoseAdministrationModel.CAP_READ,c->{
   boolean facilityWide=a.capabilities().contains(MedicationModel.FACILITY);
   boolean two=WorkflowRules.on(c,a,WorkflowRule.MEDICATION_CORRECTION_SECOND_PERSON);
   List<Map<String,Object>> items=new ArrayList<>();
   if(facilityWide||!a.permittedPatientIds().isEmpty()){
    var rows=SafetySql.query(c,"SELECT k.correction_id,k.dose_id,k.patient_id,k.correction_seq,k.kind,k.reason_code,k.dose_value,k.dose_unit_code,k.route_code,k.occurred_at,k.actor_id,k.recorded_at,"
     // The original dose record (never changed) gives the medicine name and what was first recorded (drawing 21 "Medicine and time", "What was recorded").
     +" d.medication_display,d.dose_value,d.dose_unit_code,d.route_code,d.occurred_at FROM medication_dose_corrections k"
     +" LEFT JOIN medication_dose_records d ON d.tenant_id=k.tenant_id AND d.facility_id=k.facility_id AND d.dose_id=k.dose_id"
     +" WHERE k.tenant_id=? AND k.facility_id=? AND k.witness_id IS NULL"
     +" AND NOT EXISTS (SELECT 1 FROM medication_dose_correction_countersigns s WHERE s.tenant_id=k.tenant_id AND s.facility_id=k.facility_id AND s.correction_id=k.correction_id)"
     +" ORDER BY k.recorded_at LIMIT ?",
     r->{Map<String,Object> m=new LinkedHashMap<>();m.put("correctionId",r.getString(1));m.put("doseId",r.getString(2));m.put("patientId",r.getString(3));m.put("correctionSeq",r.getInt(4));m.put("kind",r.getString(5));m.put("reasonCode",r.getString(6));
      BigDecimal v=plain(r.getBigDecimal(7));m.put("doseValue",v==null?null:v.toPlainString());m.put("doseUnitCode",r.getString(8));m.put("routeCode",r.getString(9));
      Timestamp at=r.getTimestamp(10);m.put("occurredAt",at==null?null:at.toInstant().toString());m.put("correctedBy",r.getString(11));m.put("recordedAt",r.getTimestamp(12).toInstant().toString());
      m.put("medicationDisplay",r.getString(13));BigDecimal ov=plain(r.getBigDecimal(14));m.put("originalDoseValue",ov==null?null:ov.toPlainString());m.put("originalDoseUnitCode",r.getString(15));
      m.put("originalRouteCode",r.getString(16));Timestamp oat=r.getTimestamp(17);m.put("originalOccurredAt",oat==null?null:oat.toInstant().toString());return m;},
     a.tenantId(),a.facilityId(),WITNESS_CAP+1);
    for(var m:rows){
     if(items.size()>=WITNESS_CAP)break;
     if(!MedicationModel.inScope(a,UUID.fromString((String)m.get("patientId"))))continue;
     boolean own=a.actorId().toString().equals(m.get("correctedBy"));m.put("own",own);
     m.put("mayCountersign",!own||!two&&oneIsEnough(c,a,UUID.fromString((String)m.get("doseId"))));
     items.add(m);
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",new ArrayList<Object>(items));out.put("total",(long)items.size());out.put("more",items.size()>=WITNESS_CAP);
   SafetyAudit.record(c,a,null,DoseAdministrationModel.MODULE,"medication.read.countersign_queue",null,auth,"OK",null);
   return out;
  });
 }
 /** Whether one person may ever be enough for a correction of this dose: it was given, not from a downtime paper, and needed no witness (a controlled medicine always does). */
 private static boolean oneIsEnough(Connection c,TrustedAccessContext a,UUID dose)throws SQLException{
  return SafetySql.one(c,"SELECT 1 FROM medication_dose_records WHERE tenant_id=? AND facility_id=? AND dose_id=? AND outcome='ADMINISTERED' AND entry_mode<>'DOWNTIME' AND witness_id IS NULL",r->1,a.tenantId(),a.facilityId(),dose).isPresent();
 }
 /** A different person countersigns an unwitnessed correction, unless the hospital lets the person who corrected do it (medication.correction_second_person). Add-only: one countersignature per correction; idempotent by command id. */
 public CountersignResult countersign(TrustedAccessContext a,UUID command,UUID correction,String note,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);Objects.requireNonNull(correction);
  if(note!=null&&(note.isBlank()||note.length()>512))throw new SafetyRefused("invalid_correction");
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_id FROM medication_dose_corrections WHERE tenant_id=? AND facility_id=? AND correction_id=?",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),correction).orElse(null),NONE);
  if(patient==null||!MedicationModel.inScope(a,patient))throw new SafetyRefused("not_found");
  return guarded(a,patient,"medication.countersign_correction",command,auth,DoseAdministrationModel.CAP_WITNESS,c->{
   // One countersignature at a time per correction, held to the commit: the second person sees the first one, and a repeated command finds its own answer. No row lock on
   // the correction: that needs the UPDATE right, which this service never has because a correction never changes. UNIQUE (correction_id) of V1060 stays the last barrier.
   SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))",r->1,"dose-correction-countersign:"+a.tenantId()+":"+a.facilityId()+":"+correction);
   var prior=SafetySql.one(c,"SELECT countersign_id,correction_id,countersigned_by FROM medication_dose_correction_countersigns WHERE tenant_id=? AND facility_id=? AND command_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class)},a.tenantId(),a.facilityId(),command);
   if(prior.isPresent()){
    if(!correction.equals(prior.get()[1])||!a.actorId().equals(prior.get()[2]))throw new SafetyRefused("command_id_reused");
    return new CountersignResult((UUID)prior.get()[0],true);
   }
   var k=SafetySql.one(c,"SELECT dose_id,actor_id,witness_id,correction_seq FROM medication_dose_corrections WHERE tenant_id=? AND facility_id=? AND correction_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getInt(4)},a.tenantId(),a.facilityId(),correction).orElseThrow(()->new SafetyRefused("not_found"));
   boolean alone=a.actorId().equals(k[1]);
   if(alone&&(WorkflowRules.on(c,a,WorkflowRule.MEDICATION_CORRECTION_SECOND_PERSON)||!oneIsEnough(c,a,(UUID)k[0])))throw new SafetyRefused("witness_same_as_actor");
   if(k[2]!=null)throw new SafetyRefused("correction_not_applicable");
   if(SafetySql.one(c,"SELECT 1 FROM medication_dose_correction_countersigns WHERE tenant_id=? AND facility_id=? AND correction_id=?",r->1,a.tenantId(),a.facilityId(),correction).isPresent())throw new SafetyRefused("conflict");
   UUID id=UUID.randomUUID();UUID dose=(UUID)k[0];
   SafetySql.exec(c,"INSERT INTO medication_dose_correction_countersigns (tenant_id,facility_id,countersign_id,command_id,correction_id,dose_id,patient_id,corrected_by,countersigned_by,countersigned_at,note,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,correction,dose,patient,k[1],a.actorId(),now,note==null?null:note.strip(),auth);
   Map<String,Object> ev=new LinkedHashMap<>();ev.put("doseId",dose.toString());ev.put("patientId",patient.toString());ev.put("correctionId",correction.toString());ev.put("correctionSeq",k[3]);ev.put("countersignId",id.toString());
   outbox(c,a,dose,((Integer)k[3])+1L,DoseAdministrationModel.EVENT_COUNTERSIGNED,command,ev);
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.countersign_correction",command,auth,"OK",alone?"one_person":null);
   return new CountersignResult(id,false);
  });
 }
 /** For the person who made the check: whether a second person has witnessed it yet, so the attestation is handed over without anyone copying an identifier. Only the checker may read it. */
 public Map<String,Object> checkWitness(TrustedAccessContext a,UUID check,Instant now){
  String auth=gate.authorizationRef();
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_id FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=? AND checked_by=?",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),check,a.actorId()).orElse(null),NONE);
  if(patient==null||!MedicationModel.inScope(a,patient))throw new SafetyRefused("not_found");
  return guarded(a,patient,"medication.read.check_witness",null,auth,DoseAdministrationModel.CAP_CHECK,c->{
   var k=SafetySql.one(c,"SELECT dose_id,witness_required,valid_until FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND check_id=? AND checked_by=?",r->new Object[]{r.getString(1),r.getBoolean(2),r.getTimestamp(3).toInstant()},a.tenantId(),a.facilityId(),check,a.actorId()).orElseThrow(()->new SafetyRefused("not_found"));
   var w=SafetySql.one(c,"SELECT w.attestation_id,w.witness_id,w.attested_at,COALESCE(w.verification_mode,'OWN_SESSION') FROM medication_dose_witness_attestations w WHERE w.tenant_id=? AND w.facility_id=? AND w.check_id=? AND w.purpose='ADMINISTRATION' AND w.witness_id<>?"
     +" AND NOT EXISTS (SELECT 1 FROM medication_dose_records d WHERE d.tenant_id=w.tenant_id AND d.witness_attestation_id=w.attestation_id) ORDER BY w.attested_at DESC LIMIT 1",
    r->{Map<String,Object> m=new LinkedHashMap<>();m.put("attestationId",r.getString(1));m.put("witnessId",r.getString(2));m.put("attestedAt",r.getTimestamp(3).toInstant().toString());m.put("verificationMode",r.getString(4));return m;},a.tenantId(),a.facilityId(),check,a.actorId());
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("checkId",check.toString());out.put("doseId",k[0]);out.put("witnessRequired",k[1]);out.put("validUntil",((Instant)k[2]).toString());out.put("expired",now.isAfter((Instant)k[2]));
   out.put("attestation",w.orElse(null));
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.read.check_witness",null,auth,"OK",null);
   return out;
  });
 }
 /** For a correction: the CORRECTION attestations other people made for this dose that no correction has used yet. The corrector picks one by the witness's name. */
 public Map<String,Object> correctionWitnesses(TrustedAccessContext a,UUID dose,Instant now){
  String auth=gate.authorizationRef();
  UUID patient=patientOf(a,dose);
  return guarded(a,patient,"medication.read.correction_witnesses",null,auth,DoseAdministrationModel.CAP_CORRECT,c->{
   var items=SafetySql.query(c,"SELECT w.attestation_id,w.witness_id,w.attested_at FROM medication_dose_witness_attestations w WHERE w.tenant_id=? AND w.facility_id=? AND w.dose_id=? AND w.purpose='CORRECTION' AND w.witness_id<>?"
     +" AND NOT EXISTS (SELECT 1 FROM medication_dose_corrections k WHERE k.tenant_id=w.tenant_id AND k.facility_id=w.facility_id AND k.witness_attestation_id=w.attestation_id) ORDER BY w.attested_at DESC LIMIT 20",
    r->{Map<String,Object> m=new LinkedHashMap<>();m.put("attestationId",r.getString(1));m.put("witnessId",r.getString(2));m.put("attestedAt",r.getTimestamp(3).toInstant().toString());return m;},a.tenantId(),a.facilityId(),dose,a.actorId());
   Map<String,Object> out=new LinkedHashMap<>();out.put("doseId",dose.toString());out.put("items",new ArrayList<Object>(items));
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.read.correction_witnesses",null,auth,"OK",null);
   return out;
  });
 }
 /** W1-04: the governed pick lists of the ACTIVE policy (identity methods, reasons), with their reviewed wording. Nothing is listed when no policy is active: the screens then say so. */
 public Map<String,Object> pickLists(TrustedAccessContext a,Instant now){
  String auth=gate.authorizationRef();
  // The people who propose or approve these lists read them without medication:read, which opens the patients' doses.
  String right=a.capabilities().contains(DoseAdministrationModel.CAP_PROPOSE)?DoseAdministrationModel.CAP_PROPOSE:a.capabilities().contains(DoseAdministrationModel.CAP_APPROVE)?DoseAdministrationModel.CAP_APPROVE:DoseAdministrationModel.CAP_READ;
  return guarded(a,null,"medication.read.pick_lists",null,auth,right,c->{
   Policy p=policy(c,a);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("policyVersion",(long)p.version());
   List<Object> ids=new ArrayList<>();
   for(String m:p.identityMethods()){Map<String,Object> x=new LinkedHashMap<>();x.put("code",m);x.put("manual",p.manualIdentityMethods().contains(m));ids.add(x);}
   out.put("identityMethods",ids);
   Map<String,Object> reasons=new LinkedHashMap<>();
   for(String k:List.of("OMITTED","REFUSED","HELD","LATE","CORRECTION"))reasons.put(k,new ArrayList<Object>(p.reasonCodes().get(k)));
   out.put("reasonCodes",reasons);
   out.put("escalationRequiredOutcomes",new ArrayList<Object>(p.typedReferenceOutcomes()));
   out.put("correctionWitnessRequired",p.correctionWitnessRequired());
   out.put("downtimeProcedureConfigured",p.downtimeProcedureRef()!=null);
   Map<String,Object> labels=new LinkedHashMap<>();for(var e:p.labels().entrySet())labels.put(e.getKey(),new LinkedHashMap<String,Object>(e.getValue()));
   out.put("labels",labels);
   List<Object> sites=new ArrayList<>();
   for(var s:p.administrationSites()){Map<String,Object> x=new LinkedHashMap<>();x.put("system",DoseAdministrationModel.SITE_SYSTEM);x.put("code",s.code());x.put("en",s.en());x.put("fr",s.fr());x.put("uses",new ArrayList<Object>(new TreeSet<>(s.uses())));sites.add(x);}
   out.put("administrationSites",sites);
   out.put("manualDoseSecondPerson",WorkflowRules.on(c,a,WorkflowRule.MEDICATION_MANUAL_DOSE_SECOND_PERSON));
   out.put("bedsideWitnessPin",p.bedsideWitnessPin()&&ports.witnessPinConfigured());
   out.put("batchAndExpiryRequired",WorkflowRules.on(c,a,WorkflowRule.MEDICATION_DOSE_BATCH_AND_EXPIRY));
   // Said before the form is filled in. Only for the screen: every check, dose and outcome asks again.
   out.put("mayRecordDoses",registered(c,a,a.actorId(),p,now)||WorkByJob.allows(c,a,p.requiredPrivilegeCodes()));
   return out;
  });
 }

 UUID patientOf(TrustedAccessContext a,UUID dose){
  UUID p=tx(c->SafetySql.one(c,"SELECT patient_id FROM medication_dose_records WHERE tenant_id=? AND dose_id=?",r->r.getObject(1,UUID.class),a.tenantId(),dose).orElse(null));
  if(p==null||!MedicationModel.inScope(a,p))throw new SafetyRefused("not_found");
  return p;
 }

 /** M09-S05: the original record, every linked correction and every check. */
 public Map<String,Object> history(TrustedAccessContext a,UUID dose,Instant now){
  String auth=gate.authorizationRef();
  UUID patient=patientOf(a,dose);
  return guarded(a,patient,"medication.read.history",null,auth,DoseAdministrationModel.CAP_READ,c->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("record",record(c,a,dose).orElseThrow(()->new SafetyRefused("not_found")));m.put("corrections",corrections(c,a,dose));
   m.put("checks",SafetySql.query(c,"SELECT check_id,verification_source,identity_method,checked_by,checked_at,valid_until,safety_revision FROM medication_dose_checks WHERE tenant_id=? AND facility_id=? AND dose_id=? ORDER BY checked_at",r->{Map<String,Object> x=new LinkedHashMap<>();x.put("checkId",r.getString(1));x.put("verificationSource",r.getString(2));x.put("identityMethod",r.getString(3));x.put("checkedBy",r.getString(4));x.put("checkedAt",r.getTimestamp(5).toInstant().toString());x.put("validUntil",r.getTimestamp(6).toInstant().toString());x.put("safetyRevision",r.getLong(7));return x;},a.tenantId(),a.facilityId(),dose));
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.read.history",null,auth,"OK",null);
   return m;
  });
 }

 private static Map<String,Object> concept(String system,String code){return MedicationModel.fhirConcept(system,code,null);}
 /** medication[x] is required (1..1): the coded medicine with its name as recorded; a dose not given and written without a code says so in words. */
 private static Map<String,Object> medicine(String system,String code,String name){return code==null&&name==null?Map.of("text","Medicine not recorded; see the request"):MedicationModel.fhirConcept(system,code,name);}
 private static Map<String,Object> ref(String ref){return Map.of("reference",ref);}
 private static Map<String,Object> performer(String function,String actor){
  Map<String,Object> g=new LinkedHashMap<>();g.put("system","http://terminology.hl7.org/CodeSystem/med-admin-perform-function");g.put("code",function);
  Map<String,Object> m=new LinkedHashMap<>();m.put("function",Map.of("coding",List.of(g)));m.put("actor",ref("Practitioner/"+actor));return m;
 }
 /** HL7 FHIR R4 MedicationAdministration, reflecting the latest linked correction. status: completed | not-done | entered-in-error. */
 public Map<String,Object> fhir(TrustedAccessContext a,UUID dose,Instant now){
  String auth=gate.authorizationRef();
  UUID patient=patientOf(a,dose);
  return guarded(a,patient,"medication.read.fhir",null,auth,DoseAdministrationModel.CAP_READ,c->{
   var r=record(c,a,dose).orElseThrow(()->new SafetyRefused("not_found"));
   String doseValue=(String)r.get("doseValue"),unitS=(String)r.get("doseUnitSystem"),unitC=(String)r.get("doseUnitCode"),routeS=(String)r.get("routeSystem"),routeC=(String)r.get("routeCode"),siteS=(String)r.get("siteSystem"),siteC=(String)r.get("siteCode"),when=(String)r.get("occurredAt"),witness=(String)r.get("witnessId"),status="ADMINISTERED".equals(r.get("outcome"))?"completed":"not-done";
   for(var k:corrections(c,a,dose)){
    if("ENTERED_IN_ERROR".equals(k.get("kind")))status="entered-in-error";
    if(k.get("doseValue")!=null){doseValue=(String)k.get("doseValue");unitS=(String)k.get("doseUnitSystem");unitC=(String)k.get("doseUnitCode");}
    if(k.get("routeSystem")!=null){routeS=(String)k.get("routeSystem");routeC=(String)k.get("routeCode");}
    if(k.get("siteSystem")!=null){siteS=(String)k.get("siteSystem");siteC=(String)k.get("siteCode");}
    if(k.get("occurredAt")!=null)when=(String)k.get("occurredAt");
    if(k.get("witnessId")!=null)witness=(String)k.get("witnessId");
   }
   Map<String,Object> f=new LinkedHashMap<>();
   f.put("resourceType","MedicationAdministration");f.put("id",dose.toString());
   Map<String,Object> id=new LinkedHashMap<>();id.put("system","urn:medicuria:dose-id");id.put("value",dose.toString());f.put("identifier",List.of(id));
   f.put("status",status);
   if(r.get("reasonCode")!=null)f.put("statusReason",List.of(Map.of("text",r.get("reasonCode"))));
   f.put("medicationCodeableConcept",medicine((String)r.get("medicationSystem"),(String)r.get("medicationCode"),(String)r.get("medicationDisplay")));
   f.put("subject",ref("Patient/"+r.get("patientId")));f.put("effectiveDateTime",when);
   List<Object> perf=new ArrayList<>();perf.add(performer("performer",(String)r.get("actorId")));if(witness!=null)perf.add(performer("witness",witness));f.put("performer",perf);
   f.put("request",ref("MedicationRequest/"+r.get("orderId")));
   if(doseValue!=null){
    Map<String,Object> q=new LinkedHashMap<>();q.put("value",new BigDecimal(doseValue));q.put("system",MedicationModel.fhirSystem(unitS));q.put("code",unitC);
    Map<String,Object> d=new LinkedHashMap<>();if(siteS!=null)d.put("site",concept(siteS,siteC));if(routeC!=null)d.put("route",concept(routeS,routeC));d.put("dose",q);f.put("dosage",d);
   }
   SafetyAudit.record(c,a,patient,DoseAdministrationModel.MODULE,"medication.read.fhir",null,auth,"OK",null);
   return f;
  });
 }
}
