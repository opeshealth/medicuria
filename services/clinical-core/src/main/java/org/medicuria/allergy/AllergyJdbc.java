package org.medicuria.allergy;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.allergy.AllergyModel.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.*;
import org.medicuria.safety.PatientSafetyState.Locked;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M07 allergies, intolerances and reconciliation on PostgreSQL (V052/R052) over the shared patient_safety_state platform (V051/R051).
 * [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Every public method first asks the ModuleGate: without MEDICURIA_M07_ENABLED=true AND a non-empty
 * MEDICURIA_M07_AUTHORIZATION_REF the only outcome is module_not_authorized. The authorization reference is stored on every ledger row and audit row.
 *
 * Write protocol (architecture s7): one transaction -&gt; lock the patient's safety row (500 ms budget) -&gt; read inputs in later statements -&gt; apply the change
 * -&gt; PatientSafetyState.advance (+1 safety revision, log row, outbox event) -&gt; module audit + M07 outbox event -&gt; commit. A refusal rolls everything back and is
 * audited in an independent transaction. Corrections append a new version; nothing is updated or deleted except the one head row and the one-way
 * reconciliation decision. The module authors no clinical content: terminology systems, the feed policy and the code map come from governed configuration
 * and an empty configuration refuses.
 */
public final class AllergyJdbc {
 private final BedOccupancyJdbc.Connections connections;private final ModuleGate gate;
 public AllergyJdbc(BedOccupancyJdbc.Connections connections,ModuleGate gate){this.connections=Objects.requireNonNull(connections);this.gate=Objects.requireNonNull(gate);}

 public record Result(UUID allergyId,int version,long listVersion,long safetyRevision,String assessmentState,boolean replayed){}
 public record AssessmentResult(UUID assessmentId,long listVersion,long safetyRevision,String assessmentState,boolean replayed){}
 public record ReconResult(UUID reconciliationId,String status,long basisListVersion,boolean replayed,List<String> advisories){}
 public record DecisionResult(String status,long listVersion,long safetyRevision,boolean replayed){}
 record Head(long listVersion,String state,UUID assessmentId,Instant updatedAt){}
 record Item(UUID allergyId,int version,UUID patientId,Entry e,UUID recordedBy,Instant recordedAt,long listVersion,UUID reconciliationId,UUID commandId){}

 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new SafetyRefused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(SafetyRefused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new SafetyRefused(SafetySql.map(e));}
   catch(RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new SafetyRefused("unavailable");}
 }
 /** The patient of an allergy or of an allergy reconciliation, or null when this session may not see it. */
 UUID patientOf(TrustedAccessContext a,UUID allergyOrReconciliation){
  try{return tx(c->SafetySql.one(c,"SELECT patient_record_holder(patient_id) FROM allergy_intolerance_versions WHERE tenant_id=? AND allergy_id=? UNION SELECT patient_id FROM allergy_reconciliations WHERE tenant_id=? AND reconciliation_id=? LIMIT 1",
   r->r.getObject(1,UUID.class),a.tenantId(),allergyOrReconciliation,a.tenantId(),allergyOrReconciliation).orElse(null));}catch(RuntimeException unread){return null;}
 }
 /** Maker over HTTP for safety_governed_config. A commandId is usable once. The authorization reference comes from the gate, never from the caller. Ships no values: the payload is the hospital's. */
 public int proposeConfig(TrustedAccessContext a,UUID command,String kind,Map<String,Object> payload,String evidenceRef,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  return guarded(a,null,"safety.config.propose",command,auth,"safety:config:propose",c->{
   SafetyAudit.claimCommand(c,a,command);
   int v=SafetyGovernedConfig.propose(c,a,kind,payload,evidenceRef,auth,now);
   SafetyAudit.record(c,a,null,AllergyModel.MODULE,"safety.config.propose",command,auth,"OK",null);
   return v;
  });
 }
 /** Checker over HTTP: a different actor from the maker, enforced by SafetyGovernedConfig.approve; a refusal is audited. */
 public void approveConfig(TrustedAccessContext a,UUID command,String kind,int version,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);
  guarded(a,null,"safety.config.approve",command,auth,"safety:config:approve",c->{
   SafetyAudit.claimCommand(c,a,command);
   SafetyGovernedConfig.approve(c,a,kind,version,now);
   SafetyAudit.record(c,a,null,AllergyModel.MODULE,"safety.config.approve",command,auth,"OK",null);
   return null;
  });
 }
 /** Checker reads a DRAFT before deciding. Audited; an absent or non-DRAFT version answers not_found. */
 public Map<String,Object> draftConfig(TrustedAccessContext a,String kind,int version,Instant now){
  String auth=gate.authorizationRef();UUID command=UUID.randomUUID();
  return guarded(a,null,"safety.config.read",command,auth,"safety:config:approve",c->{
   var draft=SafetyGovernedConfig.draft(c,a.tenantId(),kind,version).orElseThrow(()->new SafetyRefused("not_found"));
   SafetyAudit.record(c,a,null,AllergyModel.MODULE,"safety.config.read",command,auth,"OK",null);
   return draft;
  });
 }
 /** The state of the governed safety configuration, for the set-up page. Reads only, no patient data. */
 public Map<String,Object> configVersions(TrustedAccessContext a){
  gate.authorizationRef();
  return Map.of("items",tx(c->SafetyGovernedConfig.list(c,a)));
 }
 private <T> T guarded(TrustedAccessContext a,UUID patient,String op,UUID command,String auth,String capability,Work<T> w){
  try{
   need(a,capability);
   if(org.medicuria.security.PatientScopePolicy.outsideOwnPatients(a,patient))throw new SafetyRefused("permission_denied");
   // Architecture s7: a lock-budget miss or a serialization conflict is retried as a WHOLE transaction at most twice (commands are idempotent by id); then 503.
   for(int attempt=0;;attempt++){
    try{return tx(w);}
    catch(SafetyRefused r){if(attempt>=2||!(r.code().equals("lock_timeout")||r.code().equals("serialization_conflict")))throw r;}
   }
  }
  catch(SafetyRefused r){SafetyAudit.recordRefusal(connections,a,patient,AllergyModel.MODULE,op,command,auth,r.code());throw r;}
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new SafetyRefused("permission_denied");}

 // ------------------------------------------------------------------------------------------------ reading helpers
 private static final String ITEM_COLS="v.allergy_id,v.version,v.patient_id,v.intolerance_type,v.category,v.criticality,v.verification_status,v.clinical_status,v.substance_system,v.substance_code,v.substance_version,v.substance_display,v.substance_text,v.reactions::text,v.onset_on,v.source_type,v.source_ref,v.reason_code,v.recorded_by,v.recorded_at,v.list_version,v.reconciliation_id,v.command_id";
 @SuppressWarnings("unchecked")
 private static Item item(ResultSet r) throws SQLException {
  List<Reaction> rs=new ArrayList<>();
  Object parsed=SafetyJson.parse(r.getString(14).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  for(Object o:(List<Object>)parsed){var m=(Map<String,Object>)o;rs.add(new Reaction((String)m.get("system"),(String)m.get("code"),(String)m.get("display"),(String)m.get("severity")));}
  java.sql.Date d=r.getDate(15);
  Entry e=new Entry(r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getString(9),r.getString(10),r.getString(11),r.getString(12),r.getString(13),List.copyOf(rs),
   d==null?null:d.toLocalDate(),r.getString(16),r.getString(17),r.getString(18));
  return new Item(r.getObject(1,UUID.class),r.getInt(2),r.getObject(3,UUID.class),e,r.getObject(19,UUID.class),r.getTimestamp(20).toInstant(),r.getLong(21),r.getObject(22,UUID.class),r.getObject(23,UUID.class));
 }
 /** The newest version of every entry on the patient's chart, as the caller's transaction sees it. */
 private static List<Item> currentItems(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  // The allergies of a record merged into this one belong to the same person and are listed too (V1236).
  // After an M01 merge reversal, an entry two people assigned to the other patient moves to that patient's chart (PatientMergeReversal).
  String table="allergy_intolerance_versions";
  return SafetySql.query(c,"SELECT "+ITEM_COLS+" FROM allergy_intolerance_versions v WHERE v.tenant_id=? AND v.patient_id IN "+org.medicuria.registration.PatientMergeReversal.chartFiledUnder(table)
   +" AND "+org.medicuria.registration.PatientMergeReversal.chartOwner(table,"v.allergy_id::text||':'||v.version","v.patient_id")+" IN "+org.medicuria.registration.PatientMergeReversal.CHART
   +" AND v.version=(SELECT max(m.version) FROM allergy_intolerance_versions m WHERE m.tenant_id=v.tenant_id AND m.facility_id=v.facility_id AND m.allergy_id=v.allergy_id) ORDER BY v.recorded_at,v.allergy_id",
   AllergyJdbc::item,a.tenantId(),patient,patient,patient);
 }
 private static Optional<Head> head(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  return SafetySql.one(c,"SELECT list_version,assessment_state,assessment_id,updated_at FROM allergy_list_state WHERE tenant_id=? AND patient_id=?",
   r->new Head(r.getLong(1),r.getString(2),r.getObject(3,UUID.class),r.getTimestamp(4).toInstant()),a.tenantId(),patient);
 }
 private static Map<String,Object> config(Connection c,TrustedAccessContext a,String kind,String missingCode) throws SQLException {
  return SafetyGovernedConfig.active(c,a.tenantId(),kind).orElseThrow(()->new SafetyRefused(missingCode)).payload();
 }
 /** Prior use of a command id across the M07 ledgers. Order matters: a decision or a version row can share its command id with a derived assessment row. */
 private static String priorKind(Connection c,TrustedAccessContext a,UUID command) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND decision_command_id=?",r->1,a.tenantId(),a.facilityId(),command).isPresent())return "DECISION";
  if(SafetySql.one(c,"SELECT 1 FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND command_id=?",r->1,a.tenantId(),a.facilityId(),command).isPresent())return "RECON";
  if(SafetySql.one(c,"SELECT 1 FROM allergy_intolerance_versions WHERE tenant_id=? AND facility_id=? AND command_id=?",r->1,a.tenantId(),a.facilityId(),command).isPresent())return "VERSION";
  if(SafetySql.one(c,"SELECT 1 FROM allergy_assessments WHERE tenant_id=? AND facility_id=? AND command_id=?",r->1,a.tenantId(),a.facilityId(),command).isPresent())return "ASSESSMENT";
  return null;
 }
 private static long revisionOf(Connection c,TrustedAccessContext a,UUID patient,UUID command) throws SQLException {
  return SafetySql.one(c,"SELECT safety_revision FROM safety_revision_log WHERE tenant_id=? AND patient_id=? AND writer_module='M07' AND command_id=?",r->r.getLong(1),a.tenantId(),patient,command).orElse(0L);
 }

 // ------------------------------------------------------------------------------------------------ writing helpers
 private static String reactionsJson(List<Reaction> rs){
  List<Object> out=new ArrayList<>();
  for(Reaction r:rs){Map<String,Object> m=new LinkedHashMap<>();m.put("system",r.system());m.put("code",r.code());if(r.display()!=null)m.put("display",r.display());if(r.severity()!=null)m.put("severity",r.severity());out.add(m);}
  return SafetyJson.render(out);
 }
 /** Adds one version row. A change is always a new version; an older row is never edited. */
 private static void insertVersion(Connection c,TrustedAccessContext a,UUID allergyId,int version,UUID command,UUID patient,Entry e,long listVersion,Instant now,String auth,UUID reconciliation) throws SQLException {
  SafetySql.exec(c,"INSERT INTO allergy_intolerance_versions (tenant_id,facility_id,allergy_id,version,command_id,patient_id,intolerance_type,category,criticality,clinical_status,verification_status,substance_system,substance_code,substance_version,substance_display,substance_text,reactions,onset_on,source_type,source_ref,reason_code,reconciliation_id,recorded_by,recorded_at,list_version,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),allergyId,version,command,patient,e.type(),e.category(),e.criticality(),e.clinicalStatus(),e.verificationStatus(),e.substanceSystem(),e.substanceCode(),e.substanceVersion(),
   e.substanceDisplay(),e.substanceText(),reactionsJson(e.reactions()),e.onsetOn(),e.sourceType(),e.sourceRef(),e.reasonCode(),reconciliation,a.actorId(),now,listVersion,auth);
 }
 private static UUID insertAssessment(Connection c,TrustedAccessContext a,UUID command,UUID patient,String kind,String basis,String reason,String sourceType,String sourceRef,UUID supersedes,long listVersion,long revision,Instant now,String auth) throws SQLException {
  UUID id=UUID.randomUUID();
  SafetySql.exec(c,"INSERT INTO allergy_assessments (tenant_id,facility_id,assessment_id,command_id,patient_id,kind,basis,reason_code,source_type,source_ref,supersedes_assessment_id,recorded_by,recorded_at,list_version,safety_revision,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,patient,kind,basis,reason,sourceType,sourceRef,supersedes,a.actorId(),now,listVersion,revision,auth);
  return id;
 }
 private static void writeHead(Connection c,TrustedAccessContext a,UUID patient,Optional<Head> old,long newVersion,String state,UUID assessmentId) throws SQLException {
  if(old.isEmpty())SafetySql.exec(c,"INSERT INTO allergy_list_state (tenant_id,facility_id,patient_id,list_version,assessment_state,assessment_id) VALUES (?,?,?,?,?,?)",a.tenantId(),a.facilityId(),patient,newVersion,state,assessmentId);
  else if(SafetySql.exec(c,"UPDATE allergy_list_state SET list_version=?,assessment_state=?,assessment_id=? WHERE tenant_id=? AND patient_id=? AND list_version=?",newVersion,state,assessmentId,a.tenantId(),patient,old.get().listVersion())!=1)throw new SafetyRefused("stale_revision");
 }
 /**
  * Writes the "list changed" event to the outbox and, for the same event, what the kitchen may be told. Both belong to the transaction of the change, so
  * neither can exist without the other.
  */
 private static void listEvent(Connection c,TrustedAccessContext a,UUID patient,long listVersion,String state,long revision,UUID command) throws SQLException {
  UUID eventId=UUID.randomUUID();
  Map<String,Object> p=new LinkedHashMap<>();p.put("patientId",patient.toString());p.put("listVersion",listVersion);p.put("assessmentState",state);p.put("safetyRevision",revision);
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'allergy_list',?,?,'allergy.list_changed',1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),eventId,patient,listVersion,command,SafetyJson.render(p));
  SafetySql.exec(c,"INSERT INTO public.m07_nutrition_feed_events (tenant_id,facility_id,outbox_event_id,patient_id,list_version,projection) VALUES (?,?,?,?,?,?::jsonb)",
   a.tenantId(),a.facilityId(),eventId,patient,listVersion,SafetyJson.render(nutritionProjection(c,a,patient)));
 }
 private static PatientSafetyState.SafetyInputChange change(UUID patient,long listVersion,String state,String source,UUID command,String auth,Instant now){
  return new PatientSafetyState.SafetyInputChange(AllergyModel.MODULE,AllergyModel.INPUT_ID,AllergyModel.ENTITY_TYPE,patient,listVersion,state,now,source,command,auth);
 }
 private static long liveCount(List<Item> items){return items.stream().filter(i->AllergyModel.live(i.e())).count();}
 private static void duplicateCheck(Entry e,List<Item> items,UUID except) throws SQLException {
  for(Item i:items)if(!i.allergyId().equals(except)&&AllergyModel.live(i.e())&&AllergyModel.sameSubstance(i.e(),e))throw new SafetyRefused("duplicate_active_entry");
 }

 // ------------------------------------------------------------------------------------------------ commands
 /** allergy.record: appends version 1 of a new entry; moves the list to HAS_ALLERGIES (an explicit no-known-allergies assessment is closed by the entry). */
 public Result record(TrustedAccessContext a,UUID command,UUID patient,Entry raw,Instant now){
  String auth=gate.authorizationRef();
  Entry e=AllergyModel.normalize(raw);AllergyModel.validate(e,Mode.RECORD,HospitalDay.of(a,now));
  Objects.requireNonNull(command);Objects.requireNonNull(patient);
  return guarded(a,patient,"allergy.record",command,auth,"allergy:record",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   String prior=priorKind(c,a,command);
   if(prior!=null){
    if(!"VERSION".equals(prior))throw new SafetyRefused("command_id_reused");
    var rows=SafetySql.query(c,"SELECT "+ITEM_COLS+" FROM allergy_intolerance_versions v WHERE v.tenant_id=? AND v.facility_id=? AND v.command_id=?",AllergyJdbc::item,a.tenantId(),a.facilityId(),command);
    if(rows.size()!=1||rows.get(0).version()!=1||!rows.get(0).patientId().equals(patient)||!sameContent(rows.get(0).e(),e))throw new SafetyRefused("command_id_reused");
    var h=head(c,a,patient).orElseThrow(()->new SafetyRefused("unavailable"));
    return new Result(rows.get(0).allergyId(),1,rows.get(0).listVersion(),revisionOf(c,a,patient,command),h.state(),true);
   }
   AllergyModel.checkBindings(e,config(c,a,SafetyGovernedConfig.M07_TERMINOLOGY,"terminology_unconfigured"));
   Optional<Head> old=head(c,a,patient);List<Item> items=currentItems(c,a,patient);
   duplicateCheck(e,items,null);
   long newLv=old.map(h->h.listVersion()+1).orElse(1L);
   var adv=PatientSafetyState.advance(c,a,l,change(patient,newLv,"HAS_ALLERGIES",e.sourceType(),command,auth,now),null,now);
   boolean stateChange=old.isEmpty()||!"HAS_ALLERGIES".equals(old.get().state());
   UUID assessment=stateChange?insertAssessment(c,a,command,patient,"HAS_ALLERGIES","DERIVED_ENTRY_RECORDED",null,"SYSTEM_DERIVED",null,old.map(Head::assessmentId).orElse(null),newLv,adv.safetyRevision(),now,auth):old.get().assessmentId();
   UUID allergyId=UUID.randomUUID();
   insertVersion(c,a,allergyId,1,command,patient,e,newLv,now,auth,null);
   writeHead(c,a,patient,old,newLv,"HAS_ALLERGIES",assessment);
   listEvent(c,a,patient,newLv,"HAS_ALLERGIES",adv.safetyRevision(),command);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.record",command,auth,"OK",null);
   return new Result(allergyId,1,newLv,adv.safetyRevision(),"HAS_ALLERGIES",false);
  });
 }

 private static boolean sameContent(Entry stored,Entry incoming){
  // The stored row carries the reason of the correction; compare the clinically meaningful content including reason.
  return stored.equals(incoming);
 }

 /** allergy.correct: appends the next version (If-Match = the version the caller saw). Statuses move only through here; entered-in-error is terminal. */
 public Result correct(TrustedAccessContext a,UUID command,UUID allergyId,long ifMatchVersion,Entry raw,Instant now){
  String auth=gate.authorizationRef();
  Entry e=AllergyModel.normalize(raw);AllergyModel.validate(e,Mode.CORRECT,HospitalDay.of(a,now));
  Objects.requireNonNull(command);Objects.requireNonNull(allergyId);
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_record_holder(patient_id) FROM allergy_intolerance_versions WHERE tenant_id=? AND allergy_id=? ORDER BY version DESC LIMIT 1",r->r.getObject(1,UUID.class),a.tenantId(),allergyId).orElse(null));
  if(patient==null)throw new SafetyRefused("not_found");
  return guarded(a,patient,"allergy.correct",command,auth,"allergy:correct",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   String prior=priorKind(c,a,command);
   if(prior!=null){
    if(!"VERSION".equals(prior))throw new SafetyRefused("command_id_reused");
    var rows=SafetySql.query(c,"SELECT "+ITEM_COLS+" FROM allergy_intolerance_versions v WHERE v.tenant_id=? AND v.facility_id=? AND v.command_id=?",AllergyJdbc::item,a.tenantId(),a.facilityId(),command);
    if(rows.size()!=1||rows.get(0).version()<2||!rows.get(0).allergyId().equals(allergyId)||!sameContent(rows.get(0).e(),e))throw new SafetyRefused("command_id_reused");
    var h=head(c,a,patient).orElseThrow(()->new SafetyRefused("unavailable"));
    return new Result(allergyId,rows.get(0).version(),rows.get(0).listVersion(),revisionOf(c,a,patient,command),h.state(),true);
   }
   List<Item> items=currentItems(c,a,patient);
   Item cur=items.stream().filter(i->i.allergyId().equals(allergyId)).findFirst().orElseThrow(()->new SafetyRefused("not_found"));
   if("entered-in-error".equals(cur.e().verificationStatus()))throw new SafetyRefused("entry_closed");
   if(cur.version()!=ifMatchVersion)throw new SafetyRefused("stale_version");
   AllergyModel.checkBindings(e,config(c,a,SafetyGovernedConfig.M07_TERMINOLOGY,"terminology_unconfigured"));
   if(sameClinicalContent(cur.e(),e))throw new SafetyRefused("no_change");
   if(AllergyModel.live(e))duplicateCheck(e,items,allergyId);
   // The kept record may never have had a list of its own when the entry came with a merged record.
   Optional<Head> old=head(c,a,patient);String was=old.map(Head::state).orElse(null);
   List<Item> after=new ArrayList<>();for(Item i:items)after.add(i.allergyId().equals(allergyId)?new Item(i.allergyId(),i.version()+1,i.patientId(),e,a.actorId(),now,0,null,command):i);
   String newState=liveCount(after)>0?"HAS_ALLERGIES":was==null||"HAS_ALLERGIES".equals(was)?"UNKNOWN":was;
   long newLv=old.map(h->h.listVersion()+1).orElse(1L);
   var adv=PatientSafetyState.advance(c,a,l,change(patient,newLv,newState,e.sourceType(),command,auth,now),null,now);
   UUID assessment=old.map(Head::assessmentId).orElse(null);
   if(!newState.equals(was)){
    boolean has="HAS_ALLERGIES".equals(newState);
    assessment=insertAssessment(c,a,command,patient,newState,has?"DERIVED_ENTRY_RECORDED":"DERIVED_LAST_ENTRY_CLOSED",has?null:"LAST_ENTRY_CLOSED","SYSTEM_DERIVED",null,assessment,newLv,adv.safetyRevision(),now,auth);
   }
   // Every version stays with the record the entry was filed under, so a reversed merge returns the whole entry.
   insertVersion(c,a,allergyId,cur.version()+1,command,cur.patientId(),e,newLv,now,auth,null);
   writeHead(c,a,patient,old,newLv,newState,assessment);
   listEvent(c,a,patient,newLv,newState,adv.safetyRevision(),command);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.correct",command,auth,"OK",null);
   return new Result(allergyId,cur.version()+1,newLv,adv.safetyRevision(),newState,false);
  });
 }
 private static boolean sameClinicalContent(Entry a,Entry b){
  return a.equals(new Entry(b.type(),b.category(),b.criticality(),b.verificationStatus(),b.clinicalStatus(),b.substanceSystem(),b.substanceCode(),b.substanceVersion(),b.substanceDisplay(),b.substanceText(),b.reactions(),b.onsetOn(),a.sourceType(),a.sourceRef(),a.reasonCode()));
 }

 /** allergy.assess: an EXPLICIT, attributed act: patient reports no known allergies, or the assessment could not be completed (UNKNOWN with a reason). */
 public AssessmentResult assess(TrustedAccessContext a,UUID command,UUID patient,String kind,String reasonCode,String sourceType,String sourceRef,Instant now){
  String auth=gate.authorizationRef();
  Objects.requireNonNull(command);Objects.requireNonNull(patient);
  String reason=reasonCode==null||reasonCode.isBlank()?null:reasonCode.strip(),ref=sourceRef==null||sourceRef.isBlank()?null:sourceRef.strip();
  if(kind==null||!Set.of("NO_KNOWN_ALLERGIES","UNKNOWN").contains(kind)||sourceType==null||!AllergyModel.SOURCES.contains(sourceType)||(ref!=null&&!AllergyModel.REF.matcher(ref).matches())
     ||(reason!=null&&!AllergyModel.REASON.matcher(reason).matches())||("UNKNOWN".equals(kind)&&reason==null))throw new SafetyRefused("invalid_assessment");
  return guarded(a,patient,"allergy.assess",command,auth,"allergy:assess",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   String prior=priorKind(c,a,command);
   if(prior!=null){
    var row=SafetySql.one(c,"SELECT assessment_id,kind,reason_code,source_type,source_ref,patient_id,list_version,basis FROM allergy_assessments WHERE tenant_id=? AND facility_id=? AND command_id=?",
     r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getObject(6,UUID.class),r.getLong(7),r.getString(8)},a.tenantId(),a.facilityId(),command);
    if(!"ASSESSMENT".equals(prior)||row.isEmpty()||!"EXPLICIT".equals(row.get()[7])||!patient.equals(row.get()[5])||!kind.equals(row.get()[1])||!Objects.equals(reason,row.get()[2])||!sourceType.equals(row.get()[3])||!Objects.equals(ref,row.get()[4]))throw new SafetyRefused("command_id_reused");
    var h=head(c,a,patient).orElseThrow(()->new SafetyRefused("unavailable"));
    return new AssessmentResult((UUID)row.get()[0],(Long)row.get()[6],revisionOf(c,a,patient,command),h.state(),true);
   }
   Optional<Head> old=head(c,a,patient);List<Item> items=currentItems(c,a,patient);
   if(liveCount(items)>0)throw new SafetyRefused("active_entries_exist");
   long newLv=old.map(h->h.listVersion()+1).orElse(1L);
   var adv=PatientSafetyState.advance(c,a,l,change(patient,newLv,kind,sourceType,command,auth,now),null,now);
   UUID id=insertAssessment(c,a,command,patient,kind,"EXPLICIT",reason,sourceType,ref,old.map(Head::assessmentId).orElse(null),newLv,adv.safetyRevision(),now,auth);
   writeHead(c,a,patient,old,newLv,kind,id);
   listEvent(c,a,patient,newLv,kind,adv.safetyRevision(),command);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.assess",command,auth,"OK",null);
   return new AssessmentResult(id,newLv,adv.safetyRevision(),kind,false);
  });
 }

 // ------------------------------------------------------------------------------------------------ merged records (M01)
 /**
  * Two records became one, were separated, or an allergy was given to the other patient: the list of {@code patient} may now hold other entries. The list
  * state, the safety revision and the food-allergy feed follow, so prescriptions already signed are assessed again before the next dose. No entry is copied.
  * Nothing to do while neither record holds an allergy. Without an active safety registry no dose can be decided at all, and every read still shows the entries.
  */
 public void recordsChanged(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID other,Instant now) throws SQLException {
  if(!gate.enabled())return;
  String auth=gate.authorizationRef();
  Locked l=PatientSafetyState.lock(c,a,patient);
  Optional<Head> old=head(c,a,patient);List<Item> items=currentItems(c,a,patient);
  String was=old.map(Head::state).orElse(null);
  String state=liveCount(items)>0?"HAS_ALLERGIES":"HAS_ALLERGIES".equals(was)?"UNKNOWN":was;
  if(state==null||state.equals(was)&&liveCount(currentItems(c,a,other))==0)return;
  long newLv=old.map(h->h.listVersion()+1).orElse(1L);
  UUID step=UUID.nameUUIDFromBytes(("M07:records|"+command+"|"+patient).getBytes(java.nio.charset.StandardCharsets.UTF_8)); // one decision can change both records
  PatientSafetyState.Advance adv;
  try{adv=PatientSafetyState.advance(c,a,l,change(patient,newLv,state,"SYSTEM_DERIVED",step,auth,now),null,now);}
  catch(SafetyRefused r){if(Set.of("safety_registry_unconfigured","input_not_registered").contains(r.code()))return;throw r;}
  boolean has="HAS_ALLERGIES".equals(state);
  UUID assessment=state.equals(was)?old.get().assessmentId()
   :insertAssessment(c,a,step,patient,state,has?"DERIVED_ENTRY_RECORDED":"DERIVED_LAST_ENTRY_CLOSED",has?"RECORDS_MERGED":"RECORDS_SEPARATED","SYSTEM_DERIVED",null,old.map(Head::assessmentId).orElse(null),newLv,adv.safetyRevision(),now,auth);
  writeHead(c,a,patient,old,newLv,state,assessment);
  listEvent(c,a,patient,newLv,state,adv.safetyRevision(),step);
  SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.records_changed",step,auth,"OK",null);
 }

 // ------------------------------------------------------------------------------------------------ reconciliation (maker-checker)
 private static Map<String,Object> incomingMap(Entry e){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("type",e.type());m.put("category",e.category());m.put("criticality",e.criticality());m.put("verificationStatus",e.verificationStatus());m.put("clinicalStatus",e.clinicalStatus());
  m.put("substanceSystem",e.substanceSystem());m.put("substanceCode",e.substanceCode());m.put("substanceVersion",e.substanceVersion());m.put("substanceDisplay",e.substanceDisplay());m.put("substanceText",e.substanceText());
  List<Object> rs=new ArrayList<>();
  for(Reaction r:e.reactions()){Map<String,Object> x=new LinkedHashMap<>();x.put("system",r.system());x.put("code",r.code());x.put("display",r.display());x.put("severity",r.severity());rs.add(x);}
  m.put("reactions",rs);m.put("onsetOn",e.onsetOn()==null?null:e.onsetOn().toString());m.put("sourceType",e.sourceType());m.put("sourceRef",e.sourceRef());
  return m;
 }
 @SuppressWarnings("unchecked")
 private static Entry incomingEntry(Map<String,Object> m){
  List<Reaction> rs=new ArrayList<>();
  for(Object o:(List<Object>)m.get("reactions")){var x=(Map<String,Object>)o;rs.add(new Reaction((String)x.get("system"),(String)x.get("code"),(String)x.get("display"),(String)x.get("severity")));}
  return new Entry((String)m.get("type"),(String)m.get("category"),(String)m.get("criticality"),(String)m.get("verificationStatus"),(String)m.get("clinicalStatus"),(String)m.get("substanceSystem"),(String)m.get("substanceCode"),
   (String)m.get("substanceVersion"),(String)m.get("substanceDisplay"),(String)m.get("substanceText"),List.copyOf(rs),m.get("onsetOn")==null?null:LocalDate.parse((String)m.get("onsetOn")),(String)m.get("sourceType"),(String)m.get("sourceRef"),null);
 }

 /** Projects the live count after applying the lines; used by prepare and by confirm. */
 private static long projectedLive(List<Item> items,List<Line> lines){
  Map<UUID,Line> byId=new HashMap<>();for(Line ln:lines)if(ln.allergyId()!=null)byId.put(ln.allergyId(),ln);
  long live=0;
  for(Item i:items){
   Line ln=byId.get(i.allergyId());
   boolean stays=AllergyModel.live(i.e());
   if(ln!=null&&Set.of("RESOLVE","REFUTE","ENTER_IN_ERROR").contains(ln.disposition()))stays=false;
   if(stays)live++;
  }
  for(Line ln:lines)if("ADD_INCOMING".equals(ln.disposition()))live++;
  return live;
 }

 /** Maker step: records the reviewed list and the intended change; nothing on the allergy list changes until a DIFFERENT actor confirms. */
 public ReconResult prepareReconciliation(TrustedAccessContext a,UUID command,UUID patient,ReconInput raw,Instant now){
  String auth=gate.authorizationRef();
  Objects.requireNonNull(command);Objects.requireNonNull(patient);
  if(raw==null||raw.contextType()==null||!AllergyModel.CONTEXTS.contains(raw.contextType())||raw.declaredState()==null||!AllergyModel.STATES.contains(raw.declaredState())
     ||raw.sourceType()==null||!AllergyModel.SOURCES.contains(raw.sourceType())||(raw.sourceRef()!=null&&!AllergyModel.REF.matcher(raw.sourceRef()).matches())
     ||(raw.reasonCode()!=null&&!AllergyModel.REASON.matcher(raw.reasonCode()).matches())||("UNKNOWN".equals(raw.declaredState())&&raw.reasonCode()==null)
     ||raw.lines()==null||raw.lines().size()>100)throw new SafetyRefused("invalid_reconciliation");
  List<Line> lines=new ArrayList<>();
  for(Line ln:raw.lines()){
   if(ln==null||ln.disposition()==null||!AllergyModel.DISPOSITIONS.contains(ln.disposition())||(ln.reasonCode()!=null&&!AllergyModel.REASON.matcher(ln.reasonCode()).matches()))throw new SafetyRefused("invalid_reconciliation");
   if("ADD_INCOMING".equals(ln.disposition())){
    if(ln.incoming()==null||ln.allergyId()!=null||ln.observedVersion()!=null)throw new SafetyRefused("invalid_reconciliation");
    Entry in=AllergyModel.normalize(ln.incoming());AllergyModel.validate(in,Mode.INCOMING,HospitalDay.of(a,now));
    lines.add(new Line(ln.disposition(),null,null,ln.reasonCode(),in));
   }else{
    if(ln.incoming()!=null||ln.allergyId()==null||ln.observedVersion()==null||ln.observedVersion()<1)throw new SafetyRefused("invalid_reconciliation");
    if(Set.of("REFUTE","ENTER_IN_ERROR").contains(ln.disposition())&&ln.reasonCode()==null)throw new SafetyRefused("reason_required");
    lines.add(ln);
   }
  }
  String ref=raw.sourceRef();
  return guarded(a,patient,"allergy.reconcile.prepare",command,auth,"allergy:reconcile",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   String prior=priorKind(c,a,command);
   if(prior!=null){
    var row=SafetySql.one(c,"SELECT reconciliation_id,status,basis_list_version,patient_id,declared_state,context_type FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND command_id=?",
     r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getLong(3),r.getObject(4,UUID.class),r.getString(5),r.getString(6)},a.tenantId(),a.facilityId(),command);
    if(!"RECON".equals(prior)||row.isEmpty()||!patient.equals(row.get()[3])||!raw.declaredState().equals(row.get()[4])||!raw.contextType().equals(row.get()[5]))throw new SafetyRefused("command_id_reused");
    return new ReconResult((UUID)row.get()[0],(String)row.get()[1],(Long)row.get()[2],true,List.of());
   }
   Map<String,Object> bindings=config(c,a,SafetyGovernedConfig.M07_TERMINOLOGY,"terminology_unconfigured");
   List<Item> items=currentItems(c,a,patient);Optional<Head> h=head(c,a,patient);
   Map<UUID,Item> byId=new HashMap<>();for(Item i:items)byId.put(i.allergyId(),i);
   Set<UUID> addressed=new HashSet<>();
   List<String> advisories=new ArrayList<>();
   for(Line ln:lines){
    if("ADD_INCOMING".equals(ln.disposition())){
     AllergyModel.checkBindings(ln.incoming(),bindings);
     for(Item i:items){
      boolean resolvedHere=lines.stream().anyMatch(x->i.allergyId().equals(x.allergyId())&&Set.of("RESOLVE","REFUTE","ENTER_IN_ERROR").contains(x.disposition()));
      if(AllergyModel.sameSubstance(i.e(),ln.incoming())){
       if(AllergyModel.live(i.e())&&!resolvedHere)throw new SafetyRefused("duplicate_active_entry");
       advisories.add("SAME_SUBSTANCE_AS_"+i.allergyId());
      }
     }
    }else{
     Item cur=byId.get(ln.allergyId());
     if(cur==null)throw new SafetyRefused("not_found");
     if(!addressed.add(ln.allergyId()))throw new SafetyRefused("invalid_reconciliation");
     if(cur.version()!=ln.observedVersion())throw new SafetyRefused("stale_basis");
     if("entered-in-error".equals(cur.e().verificationStatus()))throw new SafetyRefused("entry_closed");
    }
   }
   for(Item i:items)if(AllergyModel.live(i.e())&&!addressed.contains(i.allergyId()))throw new SafetyRefused("unreviewed_entries");
   long live=projectedLive(items,lines);
   if(("NO_KNOWN_ALLERGIES".equals(raw.declaredState())||"UNKNOWN".equals(raw.declaredState()))&&live>0||"HAS_ALLERGIES".equals(raw.declaredState())&&live==0)throw new SafetyRefused("declared_state_conflict");
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO allergy_reconciliations (tenant_id,facility_id,reconciliation_id,command_id,patient_id,context_type,context_ref,basis_list_version,basis_safety_revision,declared_state,reason_code,source_type,source_ref,status,prepared_by,prepared_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'SUBMITTED',?,?,?)",
    a.tenantId(),a.facilityId(),id,command,patient,raw.contextType(),raw.contextRef(),h.map(Head::listVersion).orElse(0L),l.revision(),raw.declaredState(),raw.reasonCode(),raw.sourceType(),ref,a.actorId(),now,auth);
   int no=1;
   for(Line ln:lines){
    SafetySql.exec(c,"INSERT INTO allergy_reconciliation_lines (tenant_id,facility_id,reconciliation_id,line_no,allergy_id,observed_version,disposition,reason_code,incoming) VALUES (?,?,?,?,?,?,?,?,?::jsonb)",
     a.tenantId(),a.facilityId(),id,no++,ln.allergyId(),ln.observedVersion(),ln.disposition(),ln.reasonCode(),ln.incoming()==null?null:SafetyJson.render(incomingMap(ln.incoming())));
   }
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.reconcile.prepare",command,auth,"OK",null);
   return new ReconResult(id,"SUBMITTED",h.map(Head::listVersion).orElse(0L),false,advisories);
  });
 }

 /** Checker step. decision = CONFIRM | REJECT (a DIFFERENT actor with allergy:reconcile:check) or CANCEL (the maker). */
 public DecisionResult decideReconciliation(TrustedAccessContext a,UUID command,UUID reconciliationId,String decision,String reasonCode,Instant now){
  String auth=gate.authorizationRef();
  Objects.requireNonNull(command);Objects.requireNonNull(reconciliationId);
  if(decision==null||!Set.of("CONFIRM","REJECT","CANCEL").contains(decision)||(reasonCode!=null&&!AllergyModel.REASON.matcher(reasonCode).matches())||("REJECT".equals(decision)&&reasonCode==null))throw new SafetyRefused("invalid_decision");
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_id FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND reconciliation_id=?",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),reconciliationId).orElse(null));
  if(patient==null)throw new SafetyRefused("not_found");
  return guarded(a,patient,"allergy.reconcile."+decision.toLowerCase(Locale.ROOT),command,auth,"CANCEL".equals(decision)?"allergy:reconcile":"allergy:reconcile:check",c->{
   Locked l=PatientSafetyState.lock(c,a,patient);
   var rec=SafetySql.one(c,"SELECT status,prepared_by,basis_list_version,declared_state,reason_code,source_type,source_ref,decision_command_id,applied_list_version FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND reconciliation_id=?",
    r->new Object[]{r.getString(1),r.getObject(2,UUID.class),r.getLong(3),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getObject(8,UUID.class),r.getObject(9)},a.tenantId(),a.facilityId(),reconciliationId).orElseThrow(()->new SafetyRefused("not_found"));
   String status=(String)rec[0];UUID maker=(UUID)rec[1];
   if(command.equals(rec[7])){
    String want="CONFIRM".equals(decision)?"CONFIRMED":"REJECT".equals(decision)?"REJECTED":"CANCELLED";
    if(!want.equals(status))throw new SafetyRefused("command_id_reused");
    var h=head(c,a,patient);
    return new DecisionResult(status,rec[8]==null?(h.isPresent()?h.get().listVersion():0):((Number)rec[8]).longValue(),revisionOf(c,a,patient,command),true);
   }
   String other=priorKind(c,a,command);
   if(other!=null)throw new SafetyRefused("command_id_reused");
   if(!"SUBMITTED".equals(status))throw new SafetyRefused("reconciliation_closed");
   if("CANCEL".equals(decision)){
    if(!a.actorId().equals(maker))throw new SafetyRefused("permission_denied");
   }else if(a.actorId().equals(maker)&&WorkflowRules.on(c,a,WorkflowRule.ALLERGY_RECONCILIATION_SECOND_PERSON))throw new SafetyRefused("maker_checker_violation");
   if(!"CONFIRM".equals(decision)){
    String st="REJECT".equals(decision)?"REJECTED":"CANCELLED";
    SafetySql.exec(c,"UPDATE allergy_reconciliations SET status=?,decided_by=?,decided_at=?,decision_command_id=?,decision_reason_code=? WHERE tenant_id=? AND facility_id=? AND reconciliation_id=? AND status='SUBMITTED'",
     st,a.actorId(),now,command,reasonCode,a.tenantId(),a.facilityId(),reconciliationId);
    SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.reconcile."+decision.toLowerCase(Locale.ROOT),command,auth,"OK",null);
    var h=head(c,a,patient);
    return new DecisionResult(st,h.map(Head::listVersion).orElse(0L),l.revision(),false);
   }
   // CONFIRM: re-validate everything against the CURRENT state; any drift voids the reconciliation (stale_basis) and nothing is applied.
   Optional<Head> old=head(c,a,patient);
   if(old.map(Head::listVersion).orElse(0L).longValue()!=((Long)rec[2]).longValue())throw new SafetyRefused("stale_basis");
   Map<String,Object> bindings=config(c,a,SafetyGovernedConfig.M07_TERMINOLOGY,"terminology_unconfigured");
   List<Line> lines=SafetySql.query(c,"SELECT disposition,allergy_id,observed_version,reason_code,incoming::text FROM allergy_reconciliation_lines WHERE tenant_id=? AND facility_id=? AND reconciliation_id=? ORDER BY line_no",
    r->new Line(r.getString(1),r.getObject(2,UUID.class),(Integer)r.getObject(3),r.getString(4),r.getString(5)==null?null:incomingEntry(SafetyJson.parseObject(r.getString(5)))),a.tenantId(),a.facilityId(),reconciliationId);
   List<Item> items=currentItems(c,a,patient);
   Map<UUID,Item> byId=new HashMap<>();for(Item i:items)byId.put(i.allergyId(),i);
   for(Line ln:lines){
    if("ADD_INCOMING".equals(ln.disposition())){
     AllergyModel.validate(ln.incoming(),Mode.INCOMING,HospitalDay.of(a,now));AllergyModel.checkBindings(ln.incoming(),bindings);
     for(Item i:items)if(AllergyModel.live(i.e())&&AllergyModel.sameSubstance(i.e(),ln.incoming())&&lines.stream().noneMatch(x->i.allergyId().equals(x.allergyId())&&Set.of("RESOLVE","REFUTE","ENTER_IN_ERROR").contains(x.disposition())))throw new SafetyRefused("duplicate_active_entry");
    }else{
     Item cur=byId.get(ln.allergyId());
     if(cur==null||cur.version()!=ln.observedVersion())throw new SafetyRefused("stale_basis");
    }
   }
   String declared=(String)rec[3];long live=projectedLive(items,lines);
   if(("NO_KNOWN_ALLERGIES".equals(declared)||"UNKNOWN".equals(declared))&&live>0||"HAS_ALLERGIES".equals(declared)&&live==0)throw new SafetyRefused("declared_state_conflict");
   long newLv=old.map(h->h.listVersion()+1).orElse(1L);
   var adv=PatientSafetyState.advance(c,a,l,change(patient,newLv,declared,(String)rec[5],command,auth,now),null,now);
   UUID assessment=insertAssessment(c,a,command,patient,declared,"RECONCILIATION",(String)rec[4],(String)rec[5],(String)rec[6],old.map(Head::assessmentId).orElse(null),newLv,adv.safetyRevision(),now,auth);
   String srcType=(String)rec[5],srcRef=(String)rec[6];
   for(Line ln:lines){
    if("ADD_INCOMING".equals(ln.disposition())){
     insertVersion(c,a,UUID.randomUUID(),1,command,patient,ln.incoming(),newLv,now,auth,reconciliationId);
    }else if(!"CONFIRM_CURRENT".equals(ln.disposition())){
     Item cur=byId.get(ln.allergyId());Entry p=cur.e();
     String reason=ln.reasonCode()==null?"RECONCILIATION_"+ln.disposition():ln.reasonCode();
     String verification=p.verificationStatus(),clinical=p.clinicalStatus();
     switch(ln.disposition()){
      case "RESOLVE"->clinical="resolved";
      case "REFUTE"->verification="refuted";
      default->{verification="entered-in-error";clinical=null;}
     }
     Entry next=new Entry(p.type(),p.category(),p.criticality(),verification,clinical,p.substanceSystem(),p.substanceCode(),p.substanceVersion(),p.substanceDisplay(),p.substanceText(),p.reactions(),p.onsetOn(),srcType,srcRef,reason);
     insertVersion(c,a,ln.allergyId(),cur.version()+1,command,cur.patientId(),next,newLv,now,auth,reconciliationId);
    }
   }
   writeHead(c,a,patient,old,newLv,declared,assessment);
   SafetySql.exec(c,"UPDATE allergy_reconciliations SET status='CONFIRMED',decided_by=?,decided_at=?,decision_command_id=?,decision_reason_code=?,applied_list_version=? WHERE tenant_id=? AND facility_id=? AND reconciliation_id=? AND status='SUBMITTED'",
    a.actorId(),now,command,reasonCode,newLv,a.tenantId(),a.facilityId(),reconciliationId);
   listEvent(c,a,patient,newLv,declared,adv.safetyRevision(),command);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.reconcile.confirm",command,auth,"OK",null);
   return new DecisionResult("CONFIRMED",newLv,adv.safetyRevision(),false);
  });
 }

 // ------------------------------------------------------------------------------------------------ reads (each read is audited)
 private static Map<String,Object> itemMap(Item i){
  Entry e=i.e();Map<String,Object> m=new LinkedHashMap<>();
  m.put("allergyId",i.allergyId().toString());m.put("version",i.version());m.put("type",e.type());m.put("category",e.category());m.put("criticality",e.criticality());
  m.put("verificationStatus",e.verificationStatus());m.put("clinicalStatus",e.clinicalStatus());
  Map<String,Object> sub=new LinkedHashMap<>();sub.put("system",e.substanceSystem());sub.put("code",e.substanceCode());sub.put("version",e.substanceVersion());sub.put("display",e.substanceDisplay());sub.put("text",e.substanceText());
  m.put("substance",sub);
  List<Object> rs=new ArrayList<>();
  for(Reaction r:e.reactions()){Map<String,Object> x=new LinkedHashMap<>();x.put("system",r.system());x.put("code",r.code());x.put("display",r.display());x.put("severity",r.severity());rs.add(x);}
  m.put("reactions",rs);m.put("onsetOn",e.onsetOn()==null?null:e.onsetOn().toString());m.put("sourceType",e.sourceType());m.put("sourceRef",e.sourceRef());m.put("reasonCode",e.reasonCode());
  m.put("recordedBy",i.recordedBy().toString());m.put("recordedAt",i.recordedAt().toString());m.put("listVersion",i.listVersion());m.put("reconciliationId",i.reconciliationId()==null?null:i.reconciliationId().toString());
  return m;
 }
 private static void patientVisible(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM patient_master_index WHERE tenant_id=? AND patient_id=?",r->1,a.tenantId(),patient).isEmpty())throw new SafetyRefused("not_found");
 }

 /** M07-S01: explicit assessment state (NOT_ASSESSED when nothing was ever recorded - never inferred as "none"), current entries, source and latest review. */
 public Map<String,Object> summary(TrustedAccessContext a,UUID patient,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,patient,"allergy.read.summary",null,auth,"allergy:read",c->{
   patientVisible(c,a,patient);
   Optional<Head> h=head(c,a,patient);List<Item> items=currentItems(c,a,patient);
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("patientId",patient.toString());m.put("assessmentState",liveCount(items)>0?"HAS_ALLERGIES":h.map(Head::state).orElse("NOT_ASSESSED"));m.put("listVersion",h.map(Head::listVersion).orElse(0L));
   Object assessment=null;
   if(h.isPresent()){
    assessment=SafetySql.one(c,"SELECT assessment_id,kind,basis,reason_code,source_type,source_ref,recorded_by,recorded_at FROM allergy_assessments WHERE tenant_id=? AND facility_id=? AND assessment_id=?",r->{
     Map<String,Object> x=new LinkedHashMap<>();x.put("assessmentId",r.getString(1));x.put("kind",r.getString(2));x.put("basis",r.getString(3));x.put("reasonCode",r.getString(4));x.put("sourceType",r.getString(5));x.put("sourceRef",r.getString(6));
     x.put("recordedBy",r.getString(7));x.put("recordedAt",r.getTimestamp(8).toInstant().toString());return x;},a.tenantId(),a.facilityId(),h.get().assessmentId()).orElse(null);
   }
   m.put("assessment",assessment);
   List<Object> list=new ArrayList<>();for(Item i:items)list.add(itemMap(i));
   m.put("entries",list);
   m.put("openReconciliationId",SafetySql.one(c,"SELECT reconciliation_id::text FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND patient_id=? AND status='SUBMITTED' ORDER BY prepared_at DESC LIMIT 1",r->r.getString(1),a.tenantId(),a.facilityId(),patient).orElse(null));
   var snap=PatientSafetyState.readForDisplay(c,a,patient,null,now);
   Map<String,Object> s=new LinkedHashMap<>();s.put("revision",snap.safetyRevision());s.put("registryConfigured",snap.registryConfigured());s.put("displayOnly",true);
   m.put("safety",s);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.read.summary",null,auth,"OK",null);
   if(h.isPresent())org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"allergy:read");
   return m;
  });
 }

 /** M07-S04: every version of one entry, oldest first, with author, reason and source. */
 public Map<String,Object> history(TrustedAccessContext a,UUID allergyId,Instant now){
  String auth=gate.authorizationRef();
  UUID patient=tx(c->SafetySql.one(c,"SELECT patient_record_holder(patient_id) FROM allergy_intolerance_versions WHERE tenant_id=? AND allergy_id=? LIMIT 1",r->r.getObject(1,UUID.class),a.tenantId(),allergyId).orElse(null));
  if(patient==null)throw new SafetyRefused("not_found");
  return guarded(a,patient,"allergy.read.history",null,auth,"allergy:read",c->{
   var versions=SafetySql.query(c,"SELECT "+ITEM_COLS+" FROM allergy_intolerance_versions v WHERE v.tenant_id=? AND v.allergy_id=? ORDER BY v.version",AllergyJdbc::item,a.tenantId(),allergyId);
   Map<String,Object> m=new LinkedHashMap<>();m.put("allergyId",allergyId.toString());m.put("patientId",patient.toString());
   List<Object> list=new ArrayList<>();for(Item i:versions)list.add(itemMap(i));m.put("versions",list);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.read.history",null,auth,"OK",null);
   org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"allergy:read");
   return m;
  });
 }

 /** M07-S03: reconciliations of a patient (newest first) with their lines. */
 public Map<String,Object> reconciliations(TrustedAccessContext a,UUID patient,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,patient,"allergy.read.reconciliations",null,auth,"allergy:read",c->{
   patientVisible(c,a,patient);
   var heads=SafetySql.query(c,"SELECT reconciliation_id,context_type,context_ref,basis_list_version,declared_state,reason_code,source_type,source_ref,status,prepared_by,prepared_at,decided_by,decided_at,decision_reason_code FROM allergy_reconciliations WHERE tenant_id=? AND facility_id=? AND patient_id=? ORDER BY prepared_at DESC LIMIT 20",
    r->{Map<String,Object> x=new LinkedHashMap<>();x.put("reconciliationId",r.getString(1));x.put("contextType",r.getString(2));x.put("contextRef",r.getString(3));x.put("basisListVersion",r.getLong(4));x.put("declaredState",r.getString(5));x.put("reasonCode",r.getString(6));
     x.put("sourceType",r.getString(7));x.put("sourceRef",r.getString(8));x.put("status",r.getString(9));x.put("preparedBy",r.getString(10));x.put("preparedAt",r.getTimestamp(11).toInstant().toString());x.put("decidedBy",r.getString(12));
     x.put("decidedAt",r.getTimestamp(13)==null?null:r.getTimestamp(13).toInstant().toString());x.put("decisionReasonCode",r.getString(14));return x;},a.tenantId(),a.facilityId(),patient);
   for(Map<String,Object> hd:heads){
    hd.put("lines",SafetySql.query(c,"SELECT line_no,allergy_id,observed_version,disposition,reason_code,incoming::text FROM allergy_reconciliation_lines WHERE tenant_id=? AND facility_id=? AND reconciliation_id=?::uuid ORDER BY line_no",
     r->{Map<String,Object> x=new LinkedHashMap<>();x.put("lineNo",r.getInt(1));x.put("allergyId",r.getString(2));x.put("observedVersion",r.getObject(3));x.put("disposition",r.getString(4));x.put("reasonCode",r.getString(5));
      x.put("incoming",r.getString(6)==null?null:SafetyJson.parseObject(r.getString(6)));return x;},a.tenantId(),a.facilityId(),hd.get("reconciliationId")));
   }
   Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",patient.toString());m.put("reconciliations",new ArrayList<Object>(heads));
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.read.reconciliations",null,auth,"OK",null);
   return m;
  });
 }

 /** Checker worklist (audit R-W3-02): reconciliations of this facility still waiting for a second person, oldest first. Needs both the check and the read
  * capability; it names patients only by identifier (the screen resolves names through the registry read) and gives the allergen names and reason codes of the lines. */
 public Map<String,Object> pending(TrustedAccessContext a,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,null,"allergy.read.pending",null,auth,"allergy:reconcile:check",c->{
   need(a,"allergy:read");
   var rows=SafetySql.query(c,"SELECT r.reconciliation_id,r.patient_id,r.context_type,r.basis_list_version,r.declared_state,r.prepared_by,r.prepared_at,"+
    "(SELECT count(*) FROM allergy_reconciliation_lines l WHERE l.tenant_id=r.tenant_id AND l.facility_id=r.facility_id AND l.reconciliation_id=r.reconciliation_id),"+
    // The allergens the correction touches (new entry: its submitted substance; existing entry: the substance of the version it was based on), and the reason codes
    // the preparer gave, so the second person sees what is being checked (drawing 21 "Allergy" and "Why" columns). Only readers holding allergy:read reach this.
    "(SELECT string_agg(DISTINCT COALESCE(NULLIF(l.incoming->>'substanceDisplay',''),NULLIF(l.incoming->>'substanceText',''),v.substance_display,v.substance_text),', ') "+
    " FROM allergy_reconciliation_lines l LEFT JOIN allergy_intolerance_versions v ON v.tenant_id=l.tenant_id AND v.facility_id=l.facility_id AND v.allergy_id=l.allergy_id AND v.version=l.observed_version "+
    " WHERE l.tenant_id=r.tenant_id AND l.facility_id=r.facility_id AND l.reconciliation_id=r.reconciliation_id),"+
    "(SELECT string_agg(DISTINCT l.reason_code,', ') FROM allergy_reconciliation_lines l WHERE l.tenant_id=r.tenant_id AND l.facility_id=r.facility_id AND l.reconciliation_id=r.reconciliation_id AND l.reason_code IS NOT NULL) "+
    "FROM allergy_reconciliations r WHERE r.tenant_id=? AND r.facility_id=? AND r.status='SUBMITTED' ORDER BY r.prepared_at,r.reconciliation_id LIMIT 100",
    r->{Map<String,Object> x=new LinkedHashMap<>();x.put("reconciliationId",r.getString(1));x.put("patientId",r.getString(2));x.put("contextType",r.getString(3));x.put("basisListVersion",r.getLong(4));
     x.put("declaredState",r.getString(5));x.put("preparedBy",r.getString(6));x.put("preparedAt",r.getTimestamp(7).toInstant().toString());x.put("lineCount",r.getLong(8));
     x.put("allergens",r.getString(9));x.put("reasonCodes",r.getString(10));
     x.put("preparedByMe",a.actorId().toString().equals(r.getString(6)));return x;},a.tenantId(),a.facilityId());
   Map<String,Object> m=new LinkedHashMap<>();m.put("reconciliations",new ArrayList<Object>(rows));
   SafetyAudit.record(c,a,null,AllergyModel.MODULE,"allergy.read.pending",null,auth,"OK",null);
   return m;
  });
 }

 /** Render only the recipient-approved fields for a particular clinical list revision. */
 private static Map<String,Object> nutritionProjection(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
   Optional<Head> h=head(c,a,patient);List<Item> items=currentItems(c,a,patient);
   var policy=SafetyGovernedConfig.active(c,a.tenantId(),SafetyGovernedConfig.M07_FEED_POLICY).map(SafetyGovernedConfig.Config::payload).orElse(null);
   var map=SafetyGovernedConfig.active(c,a.tenantId(),SafetyGovernedConfig.M07_FEED_CODE_MAP).map(SafetyGovernedConfig.Config::payload).orElse(null);
   List<AllergyFeedProjection.ItemView> views=new ArrayList<>();
   for(Item i:items)views.add(new AllergyFeedProjection.ItemView(i.e().type(),i.e().clinicalStatus(),i.e().verificationStatus(),i.e().substanceSystem(),i.e().substanceCode(),i.e().substanceVersion(),
    i.e().substanceDisplay()!=null?i.e().substanceDisplay():i.e().substanceText()));
   var res=AllergyFeedProjection.project(a.tenantId(),patient,h.map(x->new AllergyFeedProjection.HeadView(liveCount(items)>0?"HAS_ALLERGIES":x.state(),x.listVersion(),x.updatedAt())).orElse(null),views,policy,map);
   Map<String,Object> m=new LinkedHashMap<>();m.put("feedStatus",res.status());
   if(res.ready())m.put("feed",res.feed());
   if(res.reason()!=null)m.put("reason",res.reason());
   return m;
 }

 /** M26 pull projection. Returns {feedStatus: READY, feed:{AllergyFeed}} (with a reason when the feed is WITHDRAWN) or {feedStatus: NOT_FEEDABLE, reason} for an unassessed patient. */
 public Map<String,Object> feed(TrustedAccessContext a,UUID patient,Instant now){
  String auth=gate.authorizationRef();
  return guarded(a,patient,"allergy.read.feed",null,auth,"allergy:feed",c->{
   patientVisible(c,a,patient);
   var m=nutritionProjection(c,a,patient);
   SafetyAudit.record(c,a,patient,AllergyModel.MODULE,"allergy.read.feed",null,auth,"OK",null);
   return m;
  });
 }
}
