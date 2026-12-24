package org.medicuria.safety;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * THE shared patient_safety_state platform (architecture v2.1 s7 and s22.1; hazards H03/H04; test R01). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 *
 * WHO CALLS WHAT (M07 and every later module; nobody keeps a private safety store, nobody updates the table directly):
 *  Writers (M01 demographics used by rules, M06, M07, M08, M09 and core ingress for verified M11/M12 data):
 *      inside ONE explicit transaction on a connection bound by ScopedDbTransaction:
 *          Locked l = PatientSafetyState.lock(c, ctx, patientId);                       // 500 ms lock budget, SELECT ... FOR UPDATE, merged-patient refusal
 *          ... read the module's own inputs in LATER statements, decide, apply the module's own change ...
 *          PatientSafetyState.advance(c, ctx, l, change, ifMatchRevision, now);        // +1 revision, log row, input state, outbox event; idempotent by (module, commandId)
 *      then commit. Several patients: lockAll(...) takes the locks in sorted order.
 *  Deciders (M08 prescribing guard, M09 dose-time re-check, M13 release ticket):
 *          Snapshot s = PatientSafetyState.lockAndRead(c, ctx, patientId, requiredInputIds, now);   // lock first, then read; refuses if the registry is unconfigured
 *          if (!s.complete()) refuse / route to approved review      // missing or stale inputs are first-class, never "safe"
 *          record s.safetyRevision() and s.inputs()[*].entityVersion() in the decision, commit (M13: bind the one-use ticket to the revision).
 *  Display only (banner, worklists): readForDisplay(...) - no lock, labelled displayOnly, must never feed a decision.
 *
 * "Not assessed" is never turned into "none": a registered input with no state row, or whose state is in the unassessed set (NOT_ASSESSED, UNKNOWN and any
 * extra states the registry lists), is MISSING. A freshness rule that is unavailable makes the input STALE (fail closed); no rule is invented here.
 * An unconfigured (empty) registry refuses writes and decisions; it never means "allow".
 */
public final class PatientSafetyState {
 private PatientSafetyState(){}
 public static final String AGGREGATE_TYPE="patient_safety",EVENT_TYPE="patient_safety.revision_advanced";
 public static final int LOCK_TIMEOUT_MS=500;
 public static final Set<String> DEFAULT_UNASSESSED=Set.of("NOT_ASSESSED","UNKNOWN");
 private static final Pattern MODULE=Pattern.compile("^M[0-9]{2}$"),INPUT=Pattern.compile("^[a-z][a-z0-9_.]{2,63}$"),ENTITY=Pattern.compile("^[a-z][a-z0-9_]{2,63}$"),STATE=Pattern.compile("^[A-Z][A-Z0-9_]{1,63}$"),AUTH=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");

 public record Locked(UUID tenantId,UUID facilityId,UUID patientId,long revision){}
 /** The one rule for "this order needs review": no assessed revision, or the patient's safety revision has moved past it. M08 issuance and release and M09 check and administer all use it, on a revision read under the safety-row lock. */
 public static boolean orderReviewRequired(Long assessedPostRevision,long currentRevision){return assessedPostRevision==null||currentRevision>assessedPostRevision;}
 public record SafetyInputChange(String module,String inputId,String entityType,UUID entityId,long entityVersion,String state,Instant effectiveAt,String source,UUID commandId,String authorizationRef){}
 public record Advance(long safetyRevision,boolean replayed,UUID outboxEventId,int registryVersion){}
 public record InputView(String inputId,String sourceModule,String entityType,UUID entityId,Long entityVersion,String state,String source,Instant recordedAt,Instant effectiveAt,boolean missing,boolean stale,String staleReason){}
 public record Snapshot(UUID patientId,long safetyRevision,boolean registryConfigured,int registryVersion,boolean displayOnly,List<InputView> inputs,List<String> missingInputIds,List<String> staleInputIds){
  /** True only when the registry is configured and every requested input is present, assessed and fresh. */
  public boolean complete(){return registryConfigured&&missingInputIds.isEmpty()&&staleInputIds.isEmpty();}
 }

 private static void requireTx(Connection c) throws SQLException {if(c.getAutoCommit()||c.isReadOnly())throw new SafetyRefused("unavailable");}

 /** Step 1 of every write and of every decision: authenticate scope (done by the caller), then lock the single shared row. */
 public static Locked lock(Connection c,TrustedAccessContext a,UUID patient){
  try{return lock0(c,a,patient);}catch(SQLException e){throw new SafetyRefused(SafetySql.map(e));}
 }
 /** Locks the patient's safety row until the transaction ends. Refuses a merged record. */
 private static Locked lock0(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  Objects.requireNonNull(a);Objects.requireNonNull(patient);requireTx(c);
  SafetySql.one(c,"SELECT set_config('lock_timeout', ?, true)",r->r.getString(1),LOCK_TIMEOUT_MS+"ms");
  // Inert row created lazily if the registration hook or the backfill has not (self-healing; no clinical content).
  SafetySql.exec(c,"INSERT INTO patient_safety_state (tenant_id,facility_id,patient_id,safety_revision) SELECT tenant_id,home_facility_id,patient_id,1 FROM patient_master_index WHERE tenant_id=? AND patient_id=? ON CONFLICT (tenant_id,patient_id) DO NOTHING",
   a.tenantId(),patient);
  long revision=SafetySql.one(c,"SELECT safety_revision FROM patient_safety_state WHERE tenant_id=? AND patient_id=? FOR UPDATE",r->r.getLong(1),a.tenantId(),patient)
   .orElseThrow(()->new SafetyRefused("not_found"));
  // Later statement, after the lock: a merge may have completed while we waited.
  String status=SafetySql.one(c,"SELECT identity_status FROM patient_master_index WHERE tenant_id=? AND patient_id=?",r->r.getString(1),a.tenantId(),patient)
   .orElseThrow(()->new SafetyRefused("not_found"));
  if("MERGED".equals(status))throw new SafetyRefused("patient_merged");
  return new Locked(a.tenantId(),a.facilityId(),patient,revision);
 }

 /** Locks several patients in a deterministic order (deadlock avoidance); the result is in that sorted order. */
 public static List<Locked> lockAll(Connection c,TrustedAccessContext a,Collection<UUID> patients){
  List<UUID> sorted=new ArrayList<>(new TreeSet<>(patients));
  List<Locked> out=new ArrayList<>();
  for(UUID p:sorted)out.add(lock(c,a,p));
  return out;
 }

 private static void validate(SafetyInputChange ch){
  if(ch==null||ch.module()==null||!MODULE.matcher(ch.module()).matches()||ch.inputId()==null||!INPUT.matcher(ch.inputId()).matches()||ch.entityType()==null||!ENTITY.matcher(ch.entityType()).matches()
     ||ch.entityId()==null||ch.entityVersion()<1||ch.state()==null||!STATE.matcher(ch.state()).matches()||ch.effectiveAt()==null||ch.source()==null||ch.source().isBlank()||ch.source().length()>128
     ||ch.commandId()==null||ch.authorizationRef()==null||!AUTH.matcher(ch.authorizationRef()).matches())throw new SafetyRefused("invalid_safety_change");
 }
 @SuppressWarnings("unchecked")
 static List<Map<String,Object>> inputs(SafetyGovernedConfig.Config registry){
  return (List<Map<String,Object>>)(List<?>)registry.payload().get("inputs");
 }

 /** Step 2 of a write (the lock is already held and the module's own change is already applied in this transaction). */
 public static Advance advance(Connection c,TrustedAccessContext a,Locked lock,SafetyInputChange ch,Long ifMatchRevision,Instant now){
  try{return advance0(c,a,lock,ch,ifMatchRevision,now);}catch(SQLException e){throw new SafetyRefused(SafetySql.map(e));}
 }
 /** Raises the revision by one and writes the log, the input state and the outbox event, in the caller's transaction. */
 private static Advance advance0(Connection c,TrustedAccessContext a,Locked lock,SafetyInputChange ch,Long ifMatchRevision,Instant now) throws SQLException {
  requireTx(c);validate(ch);
  if(lock==null||!lock.tenantId().equals(a.tenantId())||!lock.facilityId().equals(a.facilityId()))throw new SafetyRefused("forbidden");
  var prior=SafetySql.one(c,"SELECT safety_revision,outbox_event_id,registry_version FROM safety_revision_log WHERE tenant_id=? AND patient_id=? AND writer_module=? AND command_id=?",
   r->new Advance(r.getLong(1),true,r.getObject(2,UUID.class),r.getInt(3)),a.tenantId(),lock.patientId(),ch.module(),ch.commandId());
  if(prior.isPresent())return prior.get();   // replay: never a second increment
  if(ifMatchRevision!=null&&ifMatchRevision!=lock.revision())throw new SafetyRefused("stale_revision");
  var registry=SafetyGovernedConfig.active(c,a.tenantId(),SafetyGovernedConfig.REGISTRY).orElseThrow(()->new SafetyRefused("safety_registry_unconfigured"));
  boolean registered=inputs(registry).stream().anyMatch(i->ch.inputId().equals(i.get("inputId"))&&ch.module().equals(i.get("sourceModule")));
  if(!registered)throw new SafetyRefused("input_not_registered");
  long next=lock.revision()+1;UUID event=UUID.randomUUID();
  if(SafetySql.exec(c,"UPDATE patient_safety_state SET safety_revision=?,last_writer_module=?,last_writer_command_id=? WHERE tenant_id=? AND patient_id=? AND safety_revision=?",
     next,ch.module(),ch.commandId(),a.tenantId(),lock.patientId(),lock.revision())!=1)throw new SafetyRefused("stale_revision");
  SafetySql.exec(c,"INSERT INTO safety_revision_log (tenant_id,facility_id,patient_id,safety_revision,writer_module,command_id,actor_id,entity_type,entity_id,entity_version,registry_version,registry_input_ids,authorization_ref,outbox_event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),lock.patientId(),next,ch.module(),ch.commandId(),a.actorId(),ch.entityType(),ch.entityId(),ch.entityVersion(),registry.version(),
   c.createArrayOf("text",new String[]{ch.inputId()}),ch.authorizationRef(),event);
  SafetySql.exec(c,"INSERT INTO safety_input_state (tenant_id,facility_id,patient_id,input_id,entity_type,entity_id,entity_version,state,source,recorded_at,effective_at,registry_version,safety_revision,writer_module) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) "+
   "ON CONFLICT (tenant_id,patient_id,input_id) DO UPDATE SET entity_type=EXCLUDED.entity_type,entity_id=EXCLUDED.entity_id,entity_version=EXCLUDED.entity_version,state=EXCLUDED.state,source=EXCLUDED.source,recorded_at=EXCLUDED.recorded_at,effective_at=EXCLUDED.effective_at,registry_version=EXCLUDED.registry_version,safety_revision=EXCLUDED.safety_revision,writer_module=EXCLUDED.writer_module",
   a.tenantId(),a.facilityId(),lock.patientId(),ch.inputId(),ch.entityType(),ch.entityId(),ch.entityVersion(),ch.state(),ch.source(),now,ch.effectiveAt(),registry.version(),next,ch.module());
  String payload=SafetyJson.render(orderedPayload(lock.patientId(),next,ch,registry.version()));
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),event,AGGREGATE_TYPE,lock.patientId(),next,EVENT_TYPE,ch.commandId(),payload);
  return new Advance(next,false,event,registry.version());
 }

 /** Event contract (schema_version 1). aggregate_id = patient, aggregate_revision = safety_revision: strictly +1 per patient, so a consumer detects a gap and quarantines. No PHI beyond identifiers. */
 static Map<String,Object> orderedPayload(UUID patient,long revision,SafetyInputChange ch,int registryVersion){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("patientId",patient.toString());m.put("safetyRevision",revision);m.put("writerModule",ch.module());m.put("entityType",ch.entityType());
  m.put("entityId",ch.entityId().toString());m.put("entityVersion",ch.entityVersion());m.put("registryVersion",registryVersion);m.put("registryInputIds",List.of(ch.inputId()));
  return m;
 }

 /** For deciders: lock FIRST, read in later statements. */
 public static Snapshot lockAndRead(Connection c,TrustedAccessContext a,UUID patient,Collection<String> requiredInputIds,Instant now){
  Locked l=lock(c,a,patient);
  try{return read(c,a,l.patientId(),l.revision(),requiredInputIds,now,false);}catch(SQLException e){throw new SafetyRefused(SafetySql.map(e));}
 }
 /** For display only: no lock, a point-in-time view that must not feed a decision. */
 public static Snapshot readForDisplay(Connection c,TrustedAccessContext a,UUID patient,Collection<String> requiredInputIds,Instant now){
  try{return readForDisplay0(c,a,patient,requiredInputIds,now);}catch(SQLException e){throw new SafetyRefused(SafetySql.map(e));}
 }
 private static Snapshot readForDisplay0(Connection c,TrustedAccessContext a,UUID patient,Collection<String> requiredInputIds,Instant now) throws SQLException {
  requireTx(c);
  long revision=SafetySql.one(c,"SELECT safety_revision FROM patient_safety_state WHERE tenant_id=? AND patient_id=?",r->r.getLong(1),a.tenantId(),patient).orElse(0L);
  return read(c,a,patient,revision,requiredInputIds,now,true);
 }

 /** Reads the inputs and sorts out what is missing and what is too old. Only a display may read while the registry is not configured. */
 @SuppressWarnings("unchecked")
 private static Snapshot read(Connection c,TrustedAccessContext a,UUID patient,long revision,Collection<String> required,Instant now,boolean display) throws SQLException {
  var registry=SafetyGovernedConfig.active(c,a.tenantId(),SafetyGovernedConfig.REGISTRY);
  if(registry.isEmpty()){
   if(!display)throw new SafetyRefused("safety_registry_unconfigured");
   return new Snapshot(patient,revision,false,0,true,List.of(),List.of(),List.of());
  }
  Map<String,Map<String,Object>> byId=new LinkedHashMap<>();
  for(var in:inputs(registry.get()))byId.put((String)in.get("inputId"),in);
  List<String> wanted=required==null?new ArrayList<>(byId.keySet()):new ArrayList<>(new LinkedHashSet<>(required));
  for(String w:wanted)if(!byId.containsKey(w))throw new SafetyRefused("input_not_registered");
  Map<String,Long> maxAge=new HashMap<>();
  var fresh=SafetyGovernedConfig.active(c,a.tenantId(),SafetyGovernedConfig.FRESHNESS);
  if(fresh.isPresent())for(Object o:(List<Object>)fresh.get().payload().get("rules")){var m=(Map<String,Object>)o;maxAge.put((String)m.get("ruleRef"),(Long)m.get("maxAgeSeconds"));}
  Map<String,Object[]> state=new HashMap<>();
  SafetySql.query(c,"SELECT input_id,entity_type,entity_id,entity_version,state,source,recorded_at,effective_at FROM safety_input_state WHERE tenant_id=? AND patient_id=?",
   r->{state.put(r.getString(1),new Object[]{r.getString(2),r.getObject(3,UUID.class),r.getLong(4),r.getString(5),r.getString(6),r.getTimestamp(7).toInstant(),r.getTimestamp(8).toInstant()});return null;},a.tenantId(),patient);
  List<InputView> views=new ArrayList<>();List<String> missing=new ArrayList<>(),stale=new ArrayList<>();
  for(String id:wanted){
   var def=byId.get(id);String module=(String)def.get("sourceModule");
   Set<String> unassessed=new HashSet<>(DEFAULT_UNASSESSED);
   if(def.get("unassessedStates") instanceof List<?> extra)for(Object e:extra)unassessed.add((String)e);
   Object[] s=state.get(id);
   if(s==null||unassessed.contains((String)s[3])){
    missing.add(id);
    views.add(new InputView(id,module,s==null?null:(String)s[0],s==null?null:(UUID)s[1],s==null?null:(Long)s[2],s==null?"NOT_ASSESSED":(String)s[3],s==null?null:(String)s[4],s==null?null:(Instant)s[5],s==null?null:(Instant)s[6],true,false,null));
    continue;
   }
   boolean isStale=false;String why=null;
   String ref=(String)def.get("freshnessRuleRef");
   if(ref!=null){
    Long limit=maxAge.get(ref);
    if(limit==null){isStale=true;why="RULE_UNAVAILABLE";}
    else if(Duration.between((Instant)s[6],now).getSeconds()>limit){isStale=true;why="EXPIRED";}
   }
   if(isStale)stale.add(id);
   views.add(new InputView(id,module,(String)s[0],(UUID)s[1],(Long)s[2],(String)s[3],(String)s[4],(Instant)s[5],(Instant)s[6],false,isStale,why));
  }
  return new Snapshot(patient,revision,true,registry.get().version(),display,List.copyOf(views),List.copyOf(missing),List.copyOf(stale));
 }
}
