package org.medicuria.operations.blood;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.operations.blood.BloodModels.*;
import static org.medicuria.operations.blood.BloodWorkflow.Action;
import static org.medicuria.operations.blood.BloodWorkflow.State;

/**
 * M15 transactional blood bank and transfusion domain. One transaction owns aggregate, immutable ledgers, idempotency, audit and outbox.
 * Compatibility, screening and storage rules are CONFIGURED authority data (read-only to this runtime, shipped empty); an unconfigured
 * rule fails closed. Patient grouping and crossmatch verdicts come from independent laboratory evidence, never from the request.
 */
@Service
public final class BloodStore {
 private static final System.Logger LOG=System.getLogger(BloodStore.class.getName());
 private static final String ROLE="medicuria_operations_runtime";
 private static final String CODE="[A-Za-z0-9_.:/-]{1,160}";
 /** Input sanity bound (about ten years) on the validity window of a proposed policy row; the hospital enters the actual dates. */
 static final java.time.Duration MAX_VALIDITY=java.time.Duration.ofDays(3660);
 /** Clock tolerance between the reporting device and the server: a reaction onset more than five minutes in the future is refused as an entry error. */
 static final java.time.Duration ONSET_CLOCK_SKEW=java.time.Duration.ofSeconds(300);
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 /** M37's api: tells a staff member something inside this transaction. Null only where no messaging module is wired (store tests). */
 private final org.medicuria.operations.api.SystemMessages messages;
 /** A savepoint inside the blood transaction: a message that cannot be written is undone alone and never undoes the clinical record. */
 private final TransactionTemplate nested;
 public BloodStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,String role){this(jdbc,manager,json,role,null);}
 @org.springframework.beans.factory.annotation.Autowired
 public BloodStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,
                   @Value("${medicuria.ops.db-runtime-role}")String role,org.medicuria.operations.api.SystemMessages messages){
  if(!ROLE.equals(role))throw new IllegalStateException("blood_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;this.messages=messages;
  this.nested=new TransactionTemplate(manager);this.nested.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_NESTED);
 }
 /** Billing's word on payment before the service (V1336). Not wired in a unit test: nothing waits. */
 private org.medicuria.operations.api.ServicePaymentGate payments=org.medicuria.operations.api.ServicePaymentGate.UNCONNECTED;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void payments(org.medicuria.operations.api.ServicePaymentGate gate){this.payments=gate;}
 private <T> T scoped(OperationWorkflow.Actor actor,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit "+
    "AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!ROLE.equals(user)||!Boolean.TRUE.equals(restricted))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return op.get();
  }));
 }
 private static String code(String v,int max){
  if(v==null||v.length()>max||!v.matches(CODE))throw new WorkflowViolation("invalid_blood_reference");
  return v;
 }
 private static String group(String v){
  if(v==null||!v.matches("[A-Za-z0-9_.:/+-]{1,40}"))throw new WorkflowViolation("invalid_blood_reference");
  return v;
 }
 private static <T> T req(T v){if(v==null)throw new WorkflowViolation("missing_required_identifier");return v;}
 private static String digest(String v){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(v.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static String hashParts(Object...values){
  StringBuilder b=new StringBuilder();
  for(Object o:values){String v=o==null?"":o.toString();b.append(v.length()).append(':').append(v);}
  return digest(b.toString());
 }
 private static String resultsKey(List<Result> r){
  if(r==null)return "";
  StringBuilder b=new StringBuilder();
  for(Result x:r)b.append(x==null?"":x.testCode()+"="+x.resultCode()).append(';');
  return b.toString();
 }
 private static Timestamp ts(Instant i){return i==null?null:Timestamp.from(i);}

 // ---------- reads ----------
 /** A unit with its latest reservation, the bedside checks passed for it and the number of screening results recorded: one read for a whole list. */
 private static final String UNIT_FROM="SELECT u.unit_id,u.unit_ref,u.product_code,u.group_code,u.state,u.version,u.storage_code,u.received_at,u.expires_at,u.origin_ref,u.intake_storage_code,u.collected_at,"+
  "(SELECT count(*) FROM medicuria_operations.blood_screening_results s WHERE s.cell_id=u.cell_id AND s.facility_id=u.facility_id AND s.unit_id=u.unit_id) AS screened,"+
  "(SELECT max(t.recorded_at) FROM medicuria_operations.blood_transfusion_events t WHERE t.reservation_id=r.reservation_id AND t.kind='COMPLETE') AS completed_at,"+
  "medicuria_operations.patient_is_deceased(r.cell_id,r.facility_id,r.patient_ref::text) AS patient_deceased,r.reservation_id,r.patient_ref,r.request_ref,r.status AS reservation_status,r.reaction_open,r.issue_receiver,r.issued_at,r.reserved_at,r.ward_received_by,r.ward_received_at,r.emergency_release_id,"+
  "(r.emergency_release_id IS NOT NULL OR EXISTS(SELECT 1 FROM medicuria_operations.blood_requests q WHERE q.cell_id=r.cell_id AND q.facility_id=r.facility_id "+
  "AND q.request_id::text=r.request_ref AND q.urgency<>'ROUTINE')) AS urgent,"+
  "(SELECT count(*) FROM medicuria_operations.blood_bedside_checks c WHERE c.cell_id=u.cell_id AND c.facility_id=u.facility_id AND c.reservation_id=r.reservation_id AND c.outcome='PASS') AS passed "+
  "FROM medicuria_operations.blood_units u LEFT JOIN LATERAL (SELECT * FROM medicuria_operations.blood_reservations x WHERE x.cell_id=u.cell_id AND x.facility_id=u.facility_id "+
  "AND x.unit_id=u.unit_id ORDER BY x.reserved_at DESC LIMIT 1) r ON true WHERE u.cell_id=? AND u.facility_id=? ";
 /** Nothing is left to do with these units: destroyed, or transfused to the end without a reaction that waits for its review. */
 private static final String FINISHED="(u.state='DISCARDED' OR (u.state='ADMINISTERED' AND COALESCE(r.status,'')='COMPLETED' AND r.reaction_open IS NOT TRUE))";
 private List<UnitView> units(OperationWorkflow.Actor a,String more,Object...args){
  // Facility settings (drawn Settings > Blood bank): expiry warning window and reservation hold, read once for the list.
  long warnDays=org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_expiry_warning_days");
  long holdHours=org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_reservation_hold_hours");
  long lateDays=org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_reaction_report_days_after_end");
  List<Object> p=new ArrayList<>(Arrays.asList(a.cell(),a.facility()));p.addAll(Arrays.asList(args));
  return jdbc.query(UNIT_FROM+more,(rs,i)->{
   Instant exp=rs.getTimestamp("expires_at").toInstant(),now=Instant.now();
   UUID rid=rs.getObject("reservation_id",UUID.class);
   Instant reserved=inst(rs.getTimestamp("reserved_at")),completed=inst(rs.getTimestamp("completed_at"));
   ReservationView res=rid==null?null:new ReservationView(rid,rs.getObject("patient_ref",UUID.class),rs.getString("request_ref"),rs.getString("reservation_status"),
    rs.getBoolean("reaction_open"),rs.getInt("passed"),rs.getObject("issue_receiver",UUID.class),inst(rs.getTimestamp("issued_at")),
    reserved==null?null:reserved.plus(java.time.Duration.ofHours(holdHours)),rs.getObject("ward_received_by",UUID.class),inst(rs.getTimestamp("ward_received_at")),
    rs.getObject("emergency_release_id",UUID.class)!=null,completed==null?null:completed.plus(java.time.Duration.ofDays(lateDays)),
    // Only said, never done: the unit stays with the patient until a person of the blood bank frees it.
    "RESERVED".equals(rs.getString("state"))&&reserved!=null&&!reserved.plus(java.time.Duration.ofHours(holdHours)).isAfter(now),rs.getBoolean("patient_deceased"));
   return new UnitView(rs.getObject("unit_id",UUID.class),rs.getString("unit_ref"),rs.getString("product_code"),rs.getString("group_code"),rs.getString("state"),
    rs.getLong("version"),rs.getString("storage_code"),rs.getTimestamp("received_at").toInstant(),exp,!exp.isAfter(now),res,
    exp.isAfter(now)&&!exp.isAfter(now.plus(java.time.Duration.ofDays(warnDays))),rs.getString("origin_ref"),rs.getString("intake_storage_code"),
    inst(rs.getTimestamp("collected_at")),rs.getInt("screened"),null,false,rs.getBoolean("urgent"));
  },p.toArray());
 }
 private UnitView unitView(OperationWorkflow.Actor a,UUID id){
  var rows=units(a,"AND u.unit_id=?",id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 public List<UnitView> list(OperationWorkflow.Actor a,String state,int limit){return list(a,state,limit,0,false,null,null);}
 /**
  * Units still in use come first (soonest expiry first) and finished ones last, so a newly issued bag is never pushed off the page by used or
  * destroyed bags. The caller reads on with offset; open leaves finished units out; unitRef (letters without case) and patientRef find one bag
  * or one patient's bags directly.
  */
 public List<UnitView> list(OperationWorkflow.Actor a,String state,int limit,int offset,boolean open,String unitRef,UUID patientRef){
  a.require("m15:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  if(offset<0)throw new WorkflowViolation("invalid_range");
  if(state!=null)try{State.valueOf(state);}catch(RuntimeException e){throw new WorkflowViolation("invalid_range");}
  String ref=unitRef==null||unitRef.isBlank()?null:code(unitRef.strip(),160);
  return withPayment(a,scoped(a,()->units(a,"AND (?::text IS NULL OR u.state=?::text) AND (NOT ?::boolean OR NOT "+FINISHED+") AND (?::text IS NULL OR upper(u.unit_ref)=upper(?::text)) "+
   "AND (?::uuid IS NULL OR r.patient_ref=ANY(medicuria_operations.patient_records(u.cell_id,u.facility_id,?::uuid))) ORDER BY "+FINISHED+",u.expires_at,u.unit_id LIMIT ? OFFSET ?",
   state,state,open,ref,ref,patientRef,patientRef,limit,offset)));
 }
 public UnitView one(OperationWorkflow.Actor a,UUID id){
  a.require("m15:read");
  return withPayment(a,List.of(scoped(a,()->unitView(a,req(id))))).getFirst();
 }
 /** Says which reserved units would be refused at the issue because they are not paid, so the patient is sent to the cashier in time. The same rule as ISSUE; billing is asked outside the transaction. */
 private List<UnitView> withPayment(OperationWorkflow.Actor a,List<UnitView> list){
  Map<UUID,UUID> ask=new LinkedHashMap<>();
  for(UnitView u:list)if("RESERVED".equals(u.state())&&u.reservation()!=null&&"ACTIVE".equals(u.reservation().status())&&!u.urgent())ask.put(u.reservation().reservationId(),u.reservation().patientRef());
  if(ask.isEmpty())return list;
  Map<UUID,String> waiting;
  // The blood bank keeps its list when billing cannot answer; the issue asks again.
  try{waiting=payments.waiting(a,org.medicuria.operations.api.ServicePaymentGate.TRANSFUSION,ask);}
  catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"payment of reserved units not known: {0}",e.getClass().getSimpleName());return list;}
  return list.stream().map(u->u.reservation()!=null&&ask.containsKey(u.reservation().reservationId())&&waiting.containsKey(u.reservation().reservationId())?u.waiting(waiting.get(u.reservation().reservationId())):u).toList();
 }
 public List<ScreeningView> screening(OperationWorkflow.Actor a,UUID id){
  a.require("m15:read");
  return scoped(a,()->{
   unitView(a,req(id));
   return jdbc.query("SELECT test_code,result_code,recorded_by,recorded_at FROM medicuria_operations.blood_screening_results "+
    "WHERE cell_id=? AND facility_id=? AND unit_id=? ORDER BY test_code",
    (rs,i)->new ScreeningView(rs.getString(1),rs.getString(2),rs.getObject(3,UUID.class),rs.getTimestamp(4).toInstant()),
    a.cell(),a.facility(),id);
  });
 }
 public List<TransfusionEventView> transfusion(OperationWorkflow.Actor a,UUID id){
  a.require("m15:read");
  return scoped(a,()->{
   unitView(a,req(id));
   return jdbc.query("SELECT kind,observation_code,observation_ref,actor_id,recorded_at,reaction_category,reaction_severity,reaction_signs,reaction_onset_at,transfusion_stopped,imputability,event_note,volume_ml "+
    "FROM medicuria_operations.blood_transfusion_events WHERE cell_id=? AND facility_id=? AND unit_id=? ORDER BY recorded_at,event_id",
    (rs,i)->{java.sql.Array signs=rs.getArray(8);
     return new TransfusionEventView(rs.getString(1),rs.getString(2),rs.getString(3),rs.getObject(4,UUID.class),rs.getTimestamp(5).toInstant(),
      rs.getString(6),rs.getString(7),signs==null?null:List.of((String[])signs.getArray()),rs.getTimestamp(9)==null?null:rs.getTimestamp(9).toInstant(),
      (Boolean)rs.getObject(10),rs.getString(11),rs.getString(12),(Integer)rs.getObject(13));},
    a.cell(),a.facility(),id);
  });
 }
 /** Patient/unit traceability ledger. Restricted to m15:audit because it carries the patient reference. */
 public List<TraceView> trace(OperationWorkflow.Actor a,UUID id){
  a.require("m15:audit");
  return scoped(a,()->{
   unitView(a,req(id));
   return jdbc.query("SELECT unit_version,action,from_state,to_state,actor_id,patient_ref,occurred_at FROM medicuria_operations.blood_audit_events "+
    "WHERE cell_id=? AND facility_id=? AND unit_id=? ORDER BY unit_version",
    (rs,i)->new TraceView(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getObject(5,UUID.class),rs.getObject(6,UUID.class),
     rs.getTimestamp(7).toInstant()),a.cell(),a.facility(),id);
  });
 }
 // ---------------------------------------------------------------- M15 settings: authority rows under a second person (V210)
 private static final Map<String,String> POLICY_TABLE=Map.of("STORAGE","blood_storage_locations","SCREENING","blood_screening_policy","COMPATIBILITY","blood_compat_policy");
 private static final Map<String,String> POLICY_KEY=Map.of("STORAGE","location_id","SCREENING","policy_id","COMPATIBILITY","policy_id");
 /** The body exactly as the authority table needs it; any other key or a missing value is refused. No value is defaulted. */
 static Map<String,Object> policyBody(String kind,String action,Map<String,Object> b){
  if(b==null)throw new WorkflowViolation("invalid_blood_policy");
  if("REVOKE".equals(action)){if(!b.isEmpty())throw new WorkflowViolation("invalid_blood_policy");return Map.of();}
  Map<String,Object> out=new TreeMap<>();
  java.util.function.BiFunction<String,String,String> s=(k,pattern)->{Object v=b.get(k);if(!(v instanceof String x)||!x.matches(pattern))throw new WorkflowViolation("invalid_blood_policy");out.put(k,x);return x;};
  switch(kind){
   case "STORAGE"->{if(!b.keySet().equals(Set.of("storageCode")))throw new WorkflowViolation("invalid_blood_policy");s.apply("storageCode",CODE);}
   case "SCREENING"->{if(!b.keySet().equals(Set.of("productCode","testCode","acceptedResultCode")))throw new WorkflowViolation("invalid_blood_policy");
    s.apply("productCode","[A-Za-z0-9_.:/-]{1,80}");s.apply("testCode","[A-Za-z0-9_.:/-]{1,80}");s.apply("acceptedResultCode","[A-Za-z0-9_.:/-]{1,80}");}
   case "COMPATIBILITY"->{
    Set<String> keys=b.keySet();
    if(!keys.containsAll(Set.of("productCode","recipientGroupCode","unitGroupCode","crossmatchRequired"))||!Set.of("productCode","recipientGroupCode","unitGroupCode","crossmatchRequired","crossmatchAcceptedResult").containsAll(keys))
     throw new WorkflowViolation("invalid_blood_policy");
    s.apply("productCode","[A-Za-z0-9_.:/-]{1,80}");s.apply("recipientGroupCode","[A-Za-z0-9_.:/+-]{1,40}");s.apply("unitGroupCode","[A-Za-z0-9_.:/+-]{1,40}");
    if(!(b.get("crossmatchRequired") instanceof Boolean cross))throw new WorkflowViolation("invalid_blood_policy");
    // A rule for a patient whose group is not known serves emergency releases, where no crossmatch exists yet.
    if(cross&&BloodRequestStore.GROUP_NOT_KNOWN.equals(b.get("recipientGroupCode")))throw new WorkflowViolation("invalid_blood_policy");
    out.put("crossmatchRequired",cross);
    Object ok=b.get("crossmatchAcceptedResult");
    if(cross&&ok==null)throw new WorkflowViolation("invalid_blood_policy");
    if(ok!=null)s.apply("crossmatchAcceptedResult","[A-Za-z0-9_.:/-]{1,80}");
   }
   default->throw new WorkflowViolation("invalid_blood_policy");
  }
  return out;
 }
 private static Instant instant(String v){try{return Instant.parse(v);}catch(RuntimeException e){throw new WorkflowViolation("invalid_blood_policy");}}
 public Map<String,Object> propose(OperationWorkflow.Actor a,PolicyProposal r){
  a.require("m15:policy_propose");
  String kind=r.kind(),action=r.action();
  if(!POLICY_TABLE.containsKey(kind)||!Set.of("ADD","REVOKE").contains(action)||("REVOKE".equals(action))==(r.targetPolicyId()==null))throw new WorkflowViolation("invalid_blood_policy");
  Map<String,Object> body=policyBody(kind,action,r.body());
  if(r.sourceRef()==null||r.sourceRef().strip().length()<3||r.sourceRef().length()>160)throw new WorkflowViolation("invalid_blood_policy");
  Instant from=null,until=null;
  if("ADD".equals(action)){from=instant(r.validFrom());until=instant(r.validUntil());
   if(!until.isAfter(from)||until.isAfter(from.plus(MAX_VALIDITY)))throw new WorkflowViolation("invalid_blood_policy");}
  else if(r.validFrom()!=null||r.validUntil()!=null)throw new WorkflowViolation("invalid_blood_policy");
  Instant f=from,u=until;
  return scoped(a,()->{
   var prior=jdbc.queryForList("SELECT proposal_id,kind,action,target_policy_id,body::text AS body,source_ref,valid_from,valid_until,status,row_version FROM medicuria_operations.blood_policy_proposals "+
    "WHERE cell_id=? AND facility_id=? AND proposed_by=? AND command_id=?",a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(!kind.equals(p.get("kind"))||!action.equals(p.get("action"))||!Objects.equals(r.targetPolicyId(),p.get("target_policy_id"))||!json.readTree((String)p.get("body")).equals(json.valueToTree(body)))
     throw new WorkflowViolation("idempotency_collision");
    return proposalReply(p);
   }
   if("REVOKE".equals(action)){
    Long live=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations."+POLICY_TABLE.get(kind)+" WHERE cell_id=? AND facility_id=? AND "+POLICY_KEY.get(kind)+"=? AND revoked_at IS NULL",
     Long.class,a.cell(),a.facility(),r.targetPolicyId());
    if(live==null||live==0)throw new WorkflowViolation("not_found");
   }
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.blood_policy_proposals(proposal_id,cell_id,facility_id,kind,action,target_policy_id,body,source_ref,valid_from,valid_until,proposed_by,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?,?,?,?,?)",id,a.cell(),a.facility(),kind,action,r.targetPolicyId(),json.writeValueAsString(body),r.sourceRef().strip(),
    f==null?null:java.sql.Timestamp.from(f),u==null?null:java.sql.Timestamp.from(u),a.actor(),r.commandId());
   return proposalReply(jdbc.queryForMap("SELECT proposal_id,status,row_version FROM medicuria_operations.blood_policy_proposals WHERE proposal_id=?",id));
  });
 }
 private static Map<String,Object> proposalReply(Map<String,Object> p){
  return Map.of("proposalId",p.get("proposal_id").toString(),"status",p.get("status"),"version",((Number)p.get("row_version")).intValue());
 }
 public Map<String,Object> decide(OperationWorkflow.Actor a,UUID id,PolicyDecision d){
  a.require("m15:policy_approve");
  if(d.note()!=null&&d.note().length()>300)throw new WorkflowViolation("invalid_blood_policy");
  if(!d.approve()&&(d.note()==null||d.note().strip().length()<3))throw new WorkflowViolation("invalid_blood_policy");
  return scoped(a,()->{
   Map<String,Object> p;
   try{p=jdbc.queryForMap("SELECT proposal_id,kind,action,target_policy_id,body::text AS body,source_ref,valid_from,valid_until,proposed_by,status,row_version FROM medicuria_operations.blood_policy_proposals "+
    "WHERE cell_id=? AND facility_id=? AND proposal_id=? FOR UPDATE",a.cell(),a.facility(),req(id));}
   catch(org.springframework.dao.EmptyResultDataAccessException e){throw new WorkflowViolation("not_found");}
   if(a.actor().equals(p.get("proposed_by"))&&!oneMay(a,LISTS_RULE))throw new WorkflowViolation("second_person_required");
   if(((Number)p.get("row_version")).intValue()!=d.expectedVersion())throw new WorkflowViolation("stale_version");
   if(!"PROPOSED".equals(p.get("status")))throw new WorkflowViolation("proposal_already_decided");
   String kind=(String)p.get("kind"),table=POLICY_TABLE.get(kind);
   if(d.approve()){
    if("REVOKE".equals(p.get("action"))){
     if(jdbc.update("UPDATE medicuria_operations."+table+" SET revoked_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND "+POLICY_KEY.get(kind)+"=? AND revoked_at IS NULL",
      a.cell(),a.facility(),p.get("target_policy_id"))!=1)throw new WorkflowViolation("policy_already_revoked");
    }else{
     @SuppressWarnings("unchecked") Map<String,Object> b=json.readValue((String)p.get("body"),Map.class);
     UUID row=UUID.randomUUID();Object from=p.get("valid_from"),until=p.get("valid_until"),src=p.get("source_ref");
     switch(kind){
      case "STORAGE"->jdbc.update("INSERT INTO medicuria_operations.blood_storage_locations(location_id,cell_id,facility_id,storage_code,approved_by,source_ref,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,?)",
       row,a.cell(),a.facility(),b.get("storageCode"),a.actor(),src,from,until);
      case "SCREENING"->jdbc.update("INSERT INTO medicuria_operations.blood_screening_policy(policy_id,cell_id,facility_id,product_code,test_code,accepted_result_code,approved_by,source_ref,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,?,?,?)",
       row,a.cell(),a.facility(),b.get("productCode"),b.get("testCode"),b.get("acceptedResultCode"),a.actor(),src,from,until);
      default->jdbc.update("INSERT INTO medicuria_operations.blood_compat_policy(policy_id,cell_id,facility_id,product_code,recipient_group_code,unit_group_code,crossmatch_required,crossmatch_accepted_result,approved_by,source_ref,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
       row,a.cell(),a.facility(),b.get("productCode"),b.get("recipientGroupCode"),b.get("unitGroupCode"),b.get("crossmatchRequired"),b.get("crossmatchAcceptedResult"),a.actor(),src,from,until);
     }
    }
   }
   jdbc.update("UPDATE medicuria_operations.blood_policy_proposals SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,row_version=row_version+1 WHERE proposal_id=?",
    d.approve()?"APPROVED":"REJECTED",a.actor(),d.note()==null?null:d.note().strip(),id);
   return proposalReply(jdbc.queryForMap("SELECT proposal_id,status,row_version FROM medicuria_operations.blood_policy_proposals WHERE proposal_id=?",id));
  });
 }
 public List<Map<String,Object>> proposals(OperationWorkflow.Actor a,int limit){
  a.require("m15:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(var p:jdbc.queryForList("SELECT proposal_id,kind,action,target_policy_id,body::text AS body,source_ref,valid_from,valid_until,proposed_by,proposed_at,status,decided_by,decided_at,decision_note,row_version "+
     "FROM medicuria_operations.blood_policy_proposals WHERE cell_id=? AND facility_id=? ORDER BY proposed_at DESC,proposal_id LIMIT ?",a.cell(),a.facility(),limit)){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("proposalId",p.get("proposal_id").toString());m.put("kind",p.get("kind"));m.put("action",p.get("action"));
    m.put("targetPolicyId",p.get("target_policy_id")==null?null:p.get("target_policy_id").toString());m.put("body",json.readValue((String)p.get("body"),Map.class));
    m.put("sourceRef",p.get("source_ref"));m.put("validFrom",ts(p.get("valid_from")));m.put("validUntil",ts(p.get("valid_until")));
    m.put("proposedBy",p.get("proposed_by").toString());m.put("proposedAt",ts(p.get("proposed_at")));m.put("status",p.get("status"));
    m.put("decidedBy",p.get("decided_by")==null?null:p.get("decided_by").toString());m.put("decidedAt",ts(p.get("decided_at")));m.put("note",p.get("decision_note"));
    m.put("version",((Number)p.get("row_version")).intValue());out.add(m);
   }
   return out;
  });
 }
 /** Authority rows in force, for choosing what to revoke. */
 public List<Map<String,Object>> policies(OperationWorkflow.Actor a){
  a.require("m15:read");
  return scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   String live=" WHERE cell_id=? AND facility_id=? AND revoked_at IS NULL ORDER BY valid_from DESC LIMIT 200";
   for(var r:jdbc.queryForList("SELECT location_id AS id,storage_code AS label,valid_from,valid_until FROM medicuria_operations.blood_storage_locations"+live,a.cell(),a.facility()))out.add(row("STORAGE",r));
   for(var r:jdbc.queryForList("SELECT policy_id AS id,product_code||' · '||test_code||' = '||accepted_result_code AS label,valid_from,valid_until FROM medicuria_operations.blood_screening_policy"+live,a.cell(),a.facility()))out.add(row("SCREENING",r));
   for(var r:jdbc.queryForList("SELECT policy_id AS id,product_code||' · '||recipient_group_code||' ← '||unit_group_code||CASE WHEN crossmatch_required THEN ' · crossmatch '||crossmatch_accepted_result ELSE '' END AS label,valid_from,valid_until,crossmatch_accepted_result FROM medicuria_operations.blood_compat_policy"+live,a.cell(),a.facility())){
    var m=row("COMPATIBILITY",r);
    // The accepted crossmatch result, so the laboratory form can offer the hospital's own result codes instead of free typing.
    if(r.get("crossmatch_accepted_result")!=null)m.put("crossmatchAcceptedResult",r.get("crossmatch_accepted_result"));
    out.add(m);
   }
   return out;
  });
 }
 private static Map<String,Object> row(String kind,Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>();m.put("kind",kind);m.put("policyId",r.get("id").toString());m.put("label",r.get("label"));m.put("validFrom",ts(r.get("valid_from")));m.put("validUntil",ts(r.get("valid_until")));return m;
 }
 private static String ts(Object v){return v instanceof java.sql.Timestamp t?t.toInstant().toString():v instanceof java.time.OffsetDateTime o?o.toInstant().toString():v==null?null:v.toString();}

 public PolicyStatus policyStatus(OperationWorkflow.Actor a){
  a.require("m15:read");
  return scoped(a,()->new PolicyStatus(
   count("blood_storage_locations","valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a),
   count("blood_screening_policy","valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a),
   count("blood_compat_policy","valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a),
   count("blood_compat_policy",EMERGENCY_LIVE,a)));
 }
 /** Staff on shift here who may take custody of an issued unit (m15:custody_receive). Identifiers only; the caller is excluded because the issuer cannot receive. */
 public List<java.util.Map<String,Object>> custodyReceivers(OperationWorkflow.Actor a){
  a.require("m15:issue");
  return scoped(a,()->jdbc.query("SELECT actor_id,shift_until FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND (actor_id<>? OR ?) AND active "+
   "AND shift_from<=clock_timestamp() AND shift_until>clock_timestamp() AND valid_until>clock_timestamp() AND 'm15:custody_receive'=ANY(permissions) ORDER BY actor_id LIMIT 200",
   (rs,i)->{java.util.Map<String,Object> m=new java.util.LinkedHashMap<>();m.put("receiverId",rs.getObject(1,UUID.class));m.put("shiftUntil",rs.getTimestamp(2).toInstant().toString());return m;},
   a.cell(),a.facility(),a.actor(),oneMay(a,HANDOVER_RULE)));
 }
 private long count(String table,String valid,OperationWorkflow.Actor a){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=? AND revoked_at IS NULL AND "+valid,
   Long.class,a.cell(),a.facility());
  return n==null?0:n;
 }

 // ---------- idempotency / audit ----------
 private UUID start(OperationWorkflow.Actor a,UUID command,String hash){
  jdbc.update("INSERT INTO medicuria_operations.blood_commands (cell_id,facility_id,actor_id,command_id,request_sha256) VALUES(?,?,?,?,?) "+
   "ON CONFLICT(cell_id,facility_id,actor_id,command_id) DO NOTHING",a.cell(),a.facility(),a.actor(),command,hash);
  var row=jdbc.queryForMap("SELECT request_sha256,unit_id FROM medicuria_operations.blood_commands "+
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",a.cell(),a.facility(),a.actor(),command);
  if(!hash.equals(row.get("request_sha256")))throw new WorkflowViolation("idempotency_collision");
  return (UUID)row.get("unit_id");
 }
 private void finish(OperationWorkflow.Actor a,UUID cmd,UUID unit,long version){
  if(jdbc.update("UPDATE medicuria_operations.blood_commands SET unit_id=?,result_version=? WHERE cell_id=? AND facility_id=? AND actor_id=? "+
   "AND command_id=? AND result_version IS NULL",unit,version,a.cell(),a.facility(),a.actor(),cmd)!=1)throw new WorkflowViolation("idempotency_collision");
 }
 private void event(OperationWorkflow.Actor a,UUID cmd,UUID unit,long version,String action,String from,String to,UUID patient,UUID reservation,
                    String detailsHash,String outboxType){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.blood_audit_events (event_id,cell_id,facility_id,unit_id,unit_version,action,from_state,to_state,"+
   "actor_id,patient_ref,reservation_id,command_id,evidence_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
   evt,a.cell(),a.facility(),unit,version,action,from,to,a.actor(),patient,reservation,cmd,digest(detailsHash));
  // Outbox payload carries opaque ids and the state only: no patient reference, no free text.
  String payload=json.writeValueAsString(Map.of("unitId",unit.toString(),"module","M15","version",version,"state",to,"action",action));
  jdbc.update("INSERT INTO medicuria_operations.blood_outbox (event_id,cell_id,facility_id,unit_id,unit_version,event_type,payload) VALUES(?,?,?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),unit,version,outboxType==null?action:outboxType,payload);
 }

 /**
  * A reaction or a bedside mismatch reaches the doctors: the doctor who asked for the blood, and everyone on shift who reviews reactions
  * (m15:reaction_review), each get an internal message in their own inbox, in this transaction. The person who reports is not told their own
  * news. The text names the bag, never the patient. A message that fails is logged and undone alone: the report itself is always kept, stays in
  * the open-reactions list and in the outbox.
  */
 private void tellDoctors(OperationWorkflow.Actor a,UUID cmd,String unitRef,UUID reservation,String title,String body){
  if(messages==null)return;
  List<UUID> to=jdbc.query("SELECT q.requested_by FROM medicuria_operations.blood_reservations r JOIN medicuria_operations.blood_requests q ON q.cell_id=r.cell_id "+
   "AND q.facility_id=r.facility_id AND q.request_id::text=r.request_ref WHERE r.cell_id=? AND r.facility_id=? AND r.reservation_id=? "+
   "UNION SELECT g.actor_id FROM medicuria_operations.workforce_grants g WHERE g.cell_id=? AND g.facility_id=? AND g.active AND g.shift_from<=clock_timestamp() "+
   "AND g.shift_until>clock_timestamp() AND g.valid_until>clock_timestamp() AND 'm15:reaction_review'=ANY(g.permissions)",
   (rs,i)->rs.getObject(1,UUID.class),a.cell(),a.facility(),reservation,a.cell(),a.facility());
  if(to.stream().allMatch(a.actor()::equals)){
   // Nobody to tell on shift: every doctor who reviews reactions gets it, and the person at the bedside is told to call.
   LOG.log(System.Logger.Level.WARNING,"blood_alert_nobody_on_shift command="+cmd);
   to=jdbc.queryForList("SELECT DISTINCT g.actor_id FROM medicuria_operations.workforce_grants g WHERE g.cell_id=? AND g.facility_id=? AND g.active "+
    "AND g.valid_until>clock_timestamp() AND 'm15:reaction_review'=ANY(g.permissions)",UUID.class,a.cell(),a.facility());
   alert(a,cmd,a.actor(),"No doctor is on shift: call one now / Aucun médecin n’est de service : appelez-en un",
    "The alert for bag "+unitRef+" is saved, but no doctor is on shift in Medicuria. Call a doctor now. / L’alerte pour la poche "+unitRef+" est enregistrée, mais aucun médecin n’est de service dans Medicuria. Appelez un médecin maintenant.");
  }
  for(UUID who:to)if(!who.equals(a.actor()))alert(a,cmd,who,title,body.replace("{unit}",unitRef));
 }
 private void alert(OperationWorkflow.Actor a,UUID cmd,UUID who,String title,String body){
  try{
   nested.executeWithoutResult(s->messages.sendToStaff(a,"M15",UUID.nameUUIDFromBytes((cmd+"|"+who+"|blood-alert").getBytes(StandardCharsets.UTF_8)),who,title,body,"en"));
  }catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"blood_alert_not_delivered command="+cmd+" "+e.getClass().getSimpleName());}
 }

 // ---------- configured-policy helpers (fail closed) ----------
 private void approvedStorage(OperationWorkflow.Actor a,String storage){
  String s=code(storage,160);
  long configured=count("blood_storage_locations","valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a);
  if(configured==0)throw new WorkflowViolation("storage_policy_not_configured");
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_storage_locations WHERE cell_id=? AND facility_id=? AND storage_code=? "+
   "AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",Long.class,a.cell(),a.facility(),s);
  if(n==null||n<1)throw new WorkflowViolation("storage_not_approved");
 }
 private void receiverOnShift(OperationWorkflow.Actor a,UUID receiver){
  List<UUID> ok=jdbc.query("SELECT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND actor_id=? AND active "+
   "AND shift_from<=clock_timestamp() AND shift_until>clock_timestamp() AND valid_until>clock_timestamp() AND 'm15:custody_receive'=ANY(permissions)",
   (rs,i)->rs.getObject(1,UUID.class),a.cell(),a.facility(),receiver);
  if(ok.size()!=1)throw new WorkflowViolation("custody_receiver_not_on_shift");
 }
 private record Snap(UUID id,String unitRef,String product,String group,State state,long version,String storage,UUID intakeActor,Instant expires){}
 private Snap lock(OperationWorkflow.Actor a,UUID id){
  var f=jdbc.query("SELECT * FROM medicuria_operations.blood_units WHERE cell_id=? AND facility_id=? AND unit_id=? FOR UPDATE",
   (rs,i)->new Snap(rs.getObject("unit_id",UUID.class),rs.getString("unit_ref"),rs.getString("product_code"),rs.getString("group_code"),
    State.valueOf(rs.getString("state")),rs.getLong("version"),rs.getString("storage_code"),rs.getObject("intake_actor",UUID.class),
    rs.getTimestamp("expires_at").toInstant()),a.cell(),a.facility(),id);
  if(f.size()!=1)throw new WorkflowViolation("not_found");
  return f.getFirst();
 }
 private void setState(OperationWorkflow.Actor a,Snap u,State next,String storage){
  if(jdbc.update("UPDATE medicuria_operations.blood_units SET state=?,storage_code=?,version=version+1,last_actor=? "+
   "WHERE cell_id=? AND facility_id=? AND unit_id=? AND version=?",next.name(),storage,a.actor(),a.cell(),a.facility(),u.id(),u.version())!=1)
   throw new WorkflowViolation("stale_version");
 }
 static final Set<String> SAYS_POSITIVE=Set.of("POSITIVE","POS","REACTIVE","DETECTED","PRESENT");
 private void insertResults(OperationWorkflow.Actor a,UUID unit,List<Result> results){
  if(results==null||results.isEmpty()||results.size()>64)throw new WorkflowViolation("invalid_blood_reference");
  for(Result r:results){
   if(r==null)throw new WorkflowViolation("invalid_blood_reference");
   jdbc.update("INSERT INTO medicuria_operations.blood_screening_results (result_id,cell_id,facility_id,unit_id,test_code,result_code,recorded_by) VALUES(?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),unit,code(r.testCode(),80),code(r.resultCode(),80),a.actor());
  }
 }

 // ---------- commands ----------
 /** V1260: origin of a unit added without one (drawn "Add a unit"); shown as is, never guessed. */
 static final String NOT_RECORDED="NOT_RECORDED";
 /** V1260: the facility setting holding the shelf life, in days, of each product (used when a unit is received without an expiry). */
 static final Map<String,String> SHELF_LIFE=Map.of("WHOLE_BLOOD","blood_shelf_life_days_whole_blood","PACKED_RED_CELLS","blood_shelf_life_days_red_cells",
  "PLASMA","blood_shelf_life_days_plasma","PLATELETS","blood_shelf_life_days_platelets");
 public UnitView receive(OperationWorkflow.Actor a,Intake req){
  a.require("m15:intake");
  if(req==null)throw new WorkflowViolation("invalid_blood_action");
  UUID cmd=req(req.commandId());
  // V1260 (drawn registers): a missing bag number gets a local unit number; a missing origin is stored as NOT_RECORDED; a missing expiry is
  // collectedAt plus the facility's shelf life for the product. Each omission is part of the command hash, so a retry stays exactly-once.
  final String ref=req.unitRef()==null||req.unitRef().isBlank()?null:code(req.unitRef(),160);
  String product=code(req.productCode(),80),grp=group(req.groupCode());
  String origin=req.originRef()==null||req.originRef().isBlank()?NOT_RECORDED:code(req.originRef(),160);
  String intakeStorage=req.storageCode()==null||req.storageCode().isBlank()?null:code(req.storageCode(),160);
  if(req.collectedAt()!=null&&req.collectedAt().isAfter(Instant.now()))throw new WorkflowViolation("invalid_blood_reference");
  if(req.expiresAt()==null&&(req.collectedAt()==null||!SHELF_LIFE.containsKey(product)))throw new WorkflowViolation("invalid_blood_reference");
  if(req.expiresAt()!=null&&!req.expiresAt().isAfter(Instant.now()))throw new WorkflowViolation("unit_expired");
  String hash0=hashParts("RECEIVE",ref,product,grp,origin,req.collectedAt(),req.expiresAt(),resultsKey(req.results()));
  final String hash=intakeStorage==null?hash0:hashParts(hash0,"STORAGE",intakeStorage);   // appended only when present, so earlier hashes are unchanged
  return scoped(a,()->{
   UUID prior=start(a,cmd,hash);
   if(prior!=null)return unitView(a,prior);
   Instant expires=req.expiresAt();
   if(expires==null){
    expires=req.collectedAt().plus(java.time.Duration.ofDays(org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15",SHELF_LIFE.get(product))));
    if(!expires.isAfter(Instant.now()))throw new WorkflowViolation("unit_expired");
   }
   if(intakeStorage!=null)approvedStorage(a,intakeStorage);
   // A bag collected here keeps the number written on it: origin = a collected donor's bag number, so staff do not type it twice.
   String bag=ref!=null?null:jdbc.queryForList("SELECT d.bag_ref FROM medicuria_operations.blood_donors d WHERE d.cell_id=? AND d.facility_id=? AND d.status='COLLECTED' AND upper(d.bag_ref)=upper(?) "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_units u WHERE u.cell_id=d.cell_id AND u.facility_id=d.facility_id AND u.unit_ref=d.bag_ref)",
    String.class,a.cell(),a.facility(),origin).stream().findFirst().orElse(null);
   UUID id=UUID.randomUUID();
   String unitRef=ref!=null?ref:bag!=null?bag:"U-"+java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString().replace("-","")+"-"+id.toString().substring(0,8).toUpperCase(java.util.Locale.ROOT);
   jdbc.update("INSERT INTO medicuria_operations.blood_units (unit_id,cell_id,facility_id,unit_ref,product_code,group_code,origin_ref,collected_at,expires_at,"+
    "state,version,intake_actor,last_actor,intake_storage_code) VALUES(?,?,?,?,?,?,?,?,?,'RECEIVED',1,?,?,?)",
    id,a.cell(),a.facility(),unitRef,product,grp,origin,ts(req.collectedAt()),ts(expires),a.actor(),a.actor(),intakeStorage);
   if(req.results()!=null&&!req.results().isEmpty())insertResults(a,id,req.results());
   event(a,cmd,id,1,"RECEIVE",null,"RECEIVED",null,null,hash,null);
   finish(a,cmd,id,1);
   return unitView(a,id);
  });
 }

 /** A recorded mismatch is a hard stop for its reservation: the unit must be returned, reviewed and re-reserved. */
 private void requireNoBedsideMismatch(UUID reservation){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_bedside_checks WHERE reservation_id=? AND outcome='MISMATCH'",Long.class,reservation);
  if(n!=null&&n>0)throw new WorkflowViolation("bedside_mismatch_unresolved");
 }
 /**
  * The grouping, crossmatch and policy this reservation relied on are re-validated at the moment of issue and again at the moment
  * administration starts: a revoked or expired row blocks. So does any unrevoked laboratory result that contradicts them: a patient
  * grouping other than the policy's recipient group, or a crossmatch of this patient with this unit whose result is not the policy's
  * accepted one. A contradiction counts while it is valid and, if it is not older than the evidence relied on, after its validity ends
  * too; only the laboratory resolves it, by revoking the wrong row. The V091 fence makes an authority change already in progress resolve
  * before the check, and one that begins later wait for this transaction. Locks are taken after the unit, in a fixed order; each check
  * must be its own statement so that it reads what was committed while waiting.
  */
 private void requireLiveCompatibility(UUID reservation){
  fence(reservation);
  Boolean emergency=jdbc.queryForObject("SELECT emergency_release_id IS NOT NULL FROM medicuria_operations.blood_reservations WHERE reservation_id=?",Boolean.class,reservation);
  if(Boolean.TRUE.equals(emergency)){requireEmergencyStillSafe(reservation);return;}
  Long live=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_reservations r "+
   "JOIN medicuria_operations.blood_patient_evidence g ON g.evidence_id=r.grouping_evidence_id AND g.revoked_at IS NULL AND g.valid_from<=clock_timestamp() AND g.valid_until>clock_timestamp() "+
   "JOIN medicuria_operations.blood_compat_policy p ON p.policy_id=r.compat_policy_id AND p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp() "+
   "LEFT JOIN medicuria_operations.blood_patient_evidence x ON x.evidence_id=r.crossmatch_evidence_id "+
   "WHERE r.reservation_id=? AND (r.crossmatch_evidence_id IS NULL OR (x.revoked_at IS NULL AND x.valid_from<=clock_timestamp() AND x.valid_until>clock_timestamp()))",
   Long.class,reservation);
  if(live==null||live<1)throw new WorkflowViolation("evidence_revoked_or_expired");
  var conflicts=jdbc.queryForList("SELECT DISTINCT e.kind FROM medicuria_operations.blood_reservations r "+
   "JOIN medicuria_operations.blood_compat_policy p ON p.policy_id=r.compat_policy_id "+
   "JOIN medicuria_operations.blood_patient_evidence g ON g.evidence_id=r.grouping_evidence_id "+
   "LEFT JOIN medicuria_operations.blood_patient_evidence x ON x.evidence_id=r.crossmatch_evidence_id "+
   "JOIN medicuria_operations.blood_patient_evidence e ON e.cell_id=r.cell_id AND e.facility_id=r.facility_id AND e.patient_ref=r.patient_ref AND e.revoked_at IS NULL "+
   "WHERE r.reservation_id=? AND ((e.kind='GROUPING' AND e.group_code<>p.recipient_group_code AND (e.valid_until>clock_timestamp() OR e.valid_from>=g.valid_from)) "+
   "OR (e.kind='CROSSMATCH' AND e.unit_id=r.unit_id AND e.result_code IS DISTINCT FROM p.crossmatch_accepted_result "+
   "AND (e.valid_until>clock_timestamp() OR e.valid_from>=COALESCE(x.valid_from,g.valid_from))))",String.class,reservation);
  if(conflicts.contains("GROUPING"))throw new WorkflowViolation("patient_grouping_conflict");
  if(!conflicts.isEmpty())throw new WorkflowViolation("crossmatch_incompatible");
 }
 private void fence(UUID reservation){
  var keys=new TreeSet<>(jdbc.queryForList("SELECT unnest(ARRAY[patient_ref,compat_policy_id])::text "+
   "FROM medicuria_operations.blood_reservations WHERE reservation_id=?",String.class,reservation));
  for(String key:keys)jdbc.queryForList("SELECT pg_advisory_xact_lock_shared(hashtextextended(?,15))",key);
 }
 /**
  * A unit reserved on a signed emergency release (V1334): the hospital's rule that names it is still in force, and nothing the laboratory
  * has recorded since speaks against it. Any unrevoked crossmatch of this patient with this unit must carry an accepted result, the
  * patient's group results must agree, and a group now known must not be one the hospital's rules keep this unit away from.
  */
 private void requireEmergencyStillSafe(UUID reservation){
  Long live=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_reservations r JOIN medicuria_operations.blood_compat_policy p ON p.policy_id=r.compat_policy_id "+
   "AND p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp() WHERE r.reservation_id=?",Long.class,reservation);
  if(live==null||live<1)throw new WorkflowViolation("evidence_revoked_or_expired");
  String from=" FROM medicuria_operations.blood_reservations r JOIN medicuria_operations.blood_units u ON u.cell_id=r.cell_id AND u.facility_id=r.facility_id AND u.unit_id=r.unit_id "+
   "JOIN medicuria_operations.blood_patient_evidence e ON e.cell_id=r.cell_id AND e.facility_id=r.facility_id AND e.patient_ref=r.patient_ref AND e.revoked_at IS NULL WHERE r.reservation_id=? ";
  String rule="SELECT 1 FROM medicuria_operations.blood_compat_policy p WHERE p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.product_code=u.product_code "+
   "AND p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp() ";
  Long bad=jdbc.queryForObject("SELECT count(*)"+from+"AND e.kind='CROSSMATCH' AND e.unit_id=r.unit_id AND NOT EXISTS("+rule+"AND p.crossmatch_accepted_result=e.result_code)",Long.class,reservation);
  if(bad!=null&&bad>0)throw new WorkflowViolation("crossmatch_incompatible");
  Long groups=jdbc.queryForObject("SELECT count(DISTINCT e.group_code)"+from+"AND e.kind='GROUPING' AND e.valid_until>clock_timestamp()",Long.class,reservation);
  if(groups!=null&&groups>1)throw new WorkflowViolation("patient_grouping_conflict");
  Long wrong=jdbc.queryForObject("SELECT count(*)"+from+"AND e.kind='GROUPING' AND e.valid_until>clock_timestamp() AND EXISTS("+rule+"AND p.recipient_group_code=e.group_code) "+
   "AND NOT EXISTS("+rule+"AND p.recipient_group_code=e.group_code AND p.unit_group_code=u.group_code)",Long.class,reservation);
  if(wrong!=null&&wrong>0)throw new WorkflowViolation("incompatible_unit");
 }
 /** What an ordinary reservation relies on. */
 private record Basis(UUID grouping,UUID crossmatch,UUID policy){}
 /** The patient's group, the hospital's rule and the crossmatch it asks for. When one is still missing and a doctor signed an emergency release, null: the release is the basis. */
 private Basis basis(OperationWorkflow.Actor a,Snap u,UUID patient,boolean released){
  var groupings=jdbc.queryForList("SELECT evidence_id,group_code FROM medicuria_operations.blood_patient_evidence WHERE cell_id=? AND facility_id=? "+
   "AND patient_ref=? AND kind='GROUPING' AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a.cell(),a.facility(),patient);
  // Records merged into this one count for a conflict: two different verified groups of one person stop the reservation. A group known only under a
  // closed record is not used by itself: the sample is grouped again under the record that was kept. An emergency release looks at this record only, as before.
  if(released&&groupings.isEmpty())return null;
  Set<Object> codes=new HashSet<>(jdbc.queryForList("SELECT DISTINCT group_code FROM medicuria_operations.blood_patient_evidence WHERE cell_id=? AND facility_id=? "+
   "AND patient_ref=ANY(medicuria_operations.patient_records(?,?,?)) AND kind='GROUPING' AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",String.class,
   a.cell(),a.facility(),a.cell(),a.facility(),patient));
  if(released){codes.clear();for(var g:groupings)codes.add(g.get("group_code"));}
  if(codes.size()>1)throw new WorkflowViolation("patient_grouping_conflict");
  if(groupings.isEmpty())throw new WorkflowViolation("patient_grouping_evidence_required");
  if(codes.size()!=1)throw new WorkflowViolation("patient_grouping_conflict");
  String recipient=(String)groupings.getFirst().get("group_code");UUID groupingId=(UUID)groupings.getFirst().get("evidence_id");
  long anyPolicy=count("blood_compat_policy","recipient_group_code<>'"+BloodRequestStore.GROUP_NOT_KNOWN+"' AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a);
  if(anyPolicy==0){if(released)return null;throw new WorkflowViolation("compatibility_policy_not_configured");}
  var pol=jdbc.queryForList("SELECT policy_id,crossmatch_required,crossmatch_accepted_result FROM medicuria_operations.blood_compat_policy WHERE cell_id=? AND facility_id=? "+
   "AND product_code=? AND recipient_group_code=? AND unit_group_code=? AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   a.cell(),a.facility(),u.product(),recipient,u.group());
  if(pol.isEmpty())throw new WorkflowViolation("incompatible_unit");
  var policy=pol.getFirst();UUID crossId=null;
  boolean crossRequired=pol.stream().anyMatch(p->Boolean.TRUE.equals(p.get("crossmatch_required")));
  if(crossRequired){
   policy=pol.stream().filter(p->Boolean.TRUE.equals(p.get("crossmatch_required"))).findFirst().orElseThrow();
   String okResult=(String)policy.get("crossmatch_accepted_result");
   var cms=jdbc.queryForList("SELECT evidence_id,result_code FROM medicuria_operations.blood_patient_evidence WHERE cell_id=? AND facility_id=? AND patient_ref=? "+
    "AND kind='CROSSMATCH' AND unit_id=? AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a.cell(),a.facility(),patient,u.id());
   if(cms.isEmpty()){if(released)return null;throw new WorkflowViolation("crossmatch_evidence_required");}
   for(var c:cms)if(!okResult.equals(c.get("result_code")))throw new WorkflowViolation("crossmatch_incompatible");
   crossId=(UUID)cms.getFirst().get("evidence_id");
  }
  return new Basis(groupingId,crossId,(UUID)policy.get("policy_id"));
 }
 private static final String EMERGENCY_LIVE="recipient_group_code='"+BloodRequestStore.GROUP_NOT_KNOWN+"' AND NOT crossmatch_required AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()";
 /** The hospital's own rule that lets this unit go to a patient whose group is not known (recipient GROUP_NOT_KNOWN). Nothing is shipped or assumed. */
 private UUID emergencyRule(OperationWorkflow.Actor a,Snap u){
  if(count("blood_compat_policy",EMERGENCY_LIVE,a)==0)throw new WorkflowViolation("emergency_units_not_configured");
  return jdbc.queryForList("SELECT policy_id FROM medicuria_operations.blood_compat_policy WHERE cell_id=? AND facility_id=? AND product_code=? AND unit_group_code=? AND revoked_at IS NULL AND "+EMERGENCY_LIVE+
   " ORDER BY valid_until DESC,policy_id LIMIT 1",UUID.class,a.cell(),a.facility(),u.product(),u.group()).stream().findFirst().orElseThrow(()->new WorkflowViolation("emergency_unit_not_allowed"));
 }
 private record Done(UnitView view,boolean mismatch){}

 public UnitView change(OperationWorkflow.Actor a,UUID unitId,Change req){
  req(unitId);
  if(req==null||req.expectedVersion()<1)throw new WorkflowViolation("invalid_blood_action");
  req(req.commandId());
  final Action action;
  try{action=Action.valueOf(req.action());}catch(RuntimeException e){throw new WorkflowViolation("invalid_blood_action");}
  if(action==Action.SCREEN_REVIEW)requireChecker(a);else a.require(action.permission);
  String base=hashParts("CHANGE",unitId,action,req.expectedVersion(),req.reasonCode(),req.storageCode(),resultsKey(req.results()),req.patientRef(),
   req.requestRef(),req.receiverId(),req.transportRef(),req.conditionCode(),req.disposition(),req.scannedUnitRef(),req.scannedPatientRef(),
   req.observationCode(),req.observationRef(),req.reaction(),req.review());
  final String hash1=req.volumeMl()==null?base:hashParts(base,"VOLUME",req.volumeMl());   // appended only when present, so earlier command hashes are unchanged
  // V1260: a free-text note belongs to an observation only (drawn "Observations before"); appended to the hash only when present.
  final String obsNote=note(req.note());
  if(obsNote!=null&&action!=Action.RECORD_OBSERVATION&&action!=Action.ESCALATE_REACTION)throw new WorkflowViolation("invalid_blood_reference");
  final String unpaid=note(req.paymentOverrideReason());
  if(unpaid!=null&&action!=Action.ISSUE)throw new WorkflowViolation("invalid_blood_reference");
  final String hash=obsNote==null?hash1:hashParts(hash1,"NOTE",obsNote);
  final String commandHash=unpaid==null?hash:hashParts(hash,"UNPAID",unpaid);
  // The drawn "Escalate to doctor" always carries its reason.
  if(action==Action.ESCALATE_REACTION&&(obsNote==null||obsNote.length()<3))throw new WorkflowViolation("invalid_reaction_detail");
  // Volume transfused belongs to completion only; the bound is technical (V443), not a clinical rule.
  if(req.volumeMl()!=null&&(action!=Action.COMPLETE_TRANSFUSION||req.volumeMl()<1||req.volumeMl()>2000))throw new WorkflowViolation("invalid_blood_reference");
  Done done=scoped(a,()->{
   UUID prior=start(a,req.commandId(),commandHash);
   if(prior==null&&action==Action.SCREEN_REVIEW)checkerAllowed(a);
   if(prior!=null){
    if(!prior.equals(unitId))throw new WorkflowViolation("idempotency_collision");
    UnitView v=unitView(a,prior);
    if(v.version()!=req.expectedVersion()+1)throw new WorkflowViolation("idempotency_result_superseded");
    Long mm=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_audit_events WHERE cell_id=? AND facility_id=? AND unit_id=? "+
     "AND unit_version=? AND action='BEDSIDE_MISMATCH'",Long.class,a.cell(),a.facility(),unitId,v.version());
    return new Done(v,mm!=null&&mm>0);
   }
   Snap u=lock(a,unitId);
   // The right to the second check was checked above (requireChecker, checkerAllowed): the reviewer or a qualified colleague.
   if(action==Action.SCREEN_REVIEW)BloodWorkflow.state(action,u.state(),u.version(),req.expectedVersion());
   else BloodWorkflow.authorize(action,u.state(),u.version(),req.expectedVersion(),a);
   boolean mismatch=false;
   String auditAction=action.name();String outboxType=null;
   UUID patient=null,reservation=null;
   State next=u.state();String storage=u.storage();
   switch(action){
    case RECORD_SCREENING -> insertResults(a,unitId,req.results());
    case SCREEN_REVIEW -> {
     boolean oneReleases=oneMay(a,RELEASE_RULE),own=a.actor().equals(u.intakeActor());
     if(own&&!oneReleases)throw new WorkflowViolation("maker_checker_denied");
     Long self=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_screening_results WHERE cell_id=? AND facility_id=? AND unit_id=? AND recorded_by=?",
      Long.class,a.cell(),a.facility(),unitId,a.actor());
     if(self!=null&&self>0&&!oneReleases)throw new WorkflowViolation("maker_checker_denied");
     if(own||self!=null&&self>0)auditAction="SCREEN_REVIEW_ONE_PERSON";
     var rules=jdbc.queryForList("SELECT test_code,accepted_result_code FROM medicuria_operations.blood_screening_policy WHERE cell_id=? AND facility_id=? "+
      "AND product_code=? AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",a.cell(),a.facility(),u.product());
     if(rules.isEmpty())throw new WorkflowViolation("screening_policy_not_configured");
     Map<String,Set<String>> accepted=new HashMap<>();
     for(var r:rules)accepted.computeIfAbsent((String)r.get("test_code"),k->new HashSet<>()).add((String)r.get("accepted_result_code"));
     Map<String,String> got=new HashMap<>();
     jdbc.query("SELECT test_code,result_code FROM medicuria_operations.blood_screening_results WHERE cell_id=? AND facility_id=? AND unit_id=?",
      rs->{got.put(rs.getString(1),rs.getString(2));},a.cell(),a.facility(),unitId);
     boolean allOk=true;
     // The hospital's required screening tests (setting blood_screening_tests_required): each needs a recorded result before review.
     for(String need:org.medicuria.operations.api.FacilitySettingValues.codes(jdbc,a.cell(),a.facility(),"M15","blood_screening_tests_required")){
      String found=got.get(need);
      if(found==null)throw new WorkflowViolation("screening_incomplete");
      // No screening rule says which result of this test is good: a result that says positive still holds the bag.
      if(!accepted.containsKey(need)&&SAYS_POSITIVE.contains(found.toUpperCase(Locale.ROOT)))allOk=false;
     }
     for(var e:accepted.entrySet()){
      String g=got.get(e.getKey());
      if(g==null)throw new WorkflowViolation("screening_incomplete");
      if(!e.getValue().contains(g))allOk=false;
     }
     if(allOk){
      approvedStorage(a,req.storageCode());
      if(!u.expires().isAfter(Instant.now()))throw new WorkflowViolation("unit_expired");
      next=State.AVAILABLE;storage=req.storageCode();
     }else{next=State.QUARANTINED;storage=null;auditAction="SCREEN_REVIEW_QUARANTINED";}
    }
    case QUARANTINE -> {code(req.reasonCode(),160);next=State.QUARANTINED;storage=null;}
    case DISCARD -> {code(req.reasonCode(),160);next=State.DISCARDED;storage=null;}
    case RESERVE -> {
     patient=req(req.patientRef());
     // The number shown on the request list (first 8 characters) is joined to its full request, so issue moves the request on too.
     String request=BloodRequestStore.fullRef(jdbc,a,code(req.requestRef(),160),patient);
     if(!u.expires().isAfter(Instant.now()))throw new WorkflowViolation("unit_expired");
     UUID release=BloodRequestStore.signedRelease(jdbc,a,request,patient);
     Basis basis=basis(a,u,patient,release!=null);
     UUID rule=basis==null?emergencyRule(a,u):basis.policy();
     if(basis==null){
      // As many units as the doctor asked for, no more: another bag needs another request.
      Boolean left=jdbc.queryForObject("SELECT (SELECT count(*) FROM medicuria_operations.blood_reservations x WHERE x.cell_id=q.cell_id AND x.facility_id=q.facility_id AND x.request_ref=q.request_id::text "+
       "AND x.status NOT IN('RELEASED','RETURNED'))<q.units FROM medicuria_operations.blood_requests q WHERE q.cell_id=? AND q.facility_id=? AND q.request_id::text=?",Boolean.class,a.cell(),a.facility(),request);
      if(!Boolean.TRUE.equals(left))throw new WorkflowViolation("emergency_release_used");
     }
     reservation=UUID.randomUUID();
     jdbc.update("INSERT INTO medicuria_operations.blood_reservations (reservation_id,cell_id,facility_id,unit_id,patient_ref,request_ref,grouping_evidence_id,"+
      "crossmatch_evidence_id,compat_policy_id,status,reserved_by,emergency_release_id) VALUES(?,?,?,?,?,?,?,?,?,'ACTIVE',?,?)",
      reservation,a.cell(),a.facility(),unitId,patient,request,basis==null?null:basis.grouping(),basis==null?null:basis.crossmatch(),rule,a.actor(),basis==null?release:null);
     if(basis==null){requireLiveCompatibility(reservation);auditAction="EMERGENCY_RESERVE";}
     next=State.RESERVED;
     BloodRequestStore.advanceFromUnit(jdbc,a,request,patient,"RESERVED",unitId,req.commandId()); // V630 request link
    }
    case RELEASE_RESERVATION -> {
     var r=reservationFor(a,unitId,"ACTIVE");reservation=r.id();patient=r.patient();
     closeReservation(a,reservation,"RELEASED");
     next=State.AVAILABLE;
    }
    case ISSUE -> {
     var r=reservationFor(a,unitId,"ACTIVE");reservation=r.id();patient=r.patient();
     UUID receiver=req(req.receiverId());
     // One person may carry the bag they issue only where the hospital chose it (blood_handover_needs_second_person, V1691).
     if(receiver.equals(a.actor())){if(!oneMay(a,HANDOVER_RULE))throw new WorkflowViolation("custody_receiver_must_be_independent");auditAction="ISSUE_ONE_PERSON";}
     receiverOnShift(a,receiver);
     String transport=code(req.transportRef(),160);
     if(!u.expires().isAfter(Instant.now()))throw new WorkflowViolation("unit_expired");
     requireLiveCompatibility(reservation);
     // Paid before the blood leaves the bank (V1336); once it has left, no later step asks. An emergency release and an urgent request never wait.
     Boolean urgent=jdbc.queryForObject("SELECT r.emergency_release_id IS NOT NULL OR EXISTS(SELECT 1 FROM medicuria_operations.blood_requests q WHERE q.cell_id=r.cell_id AND q.facility_id=r.facility_id "+
      "AND q.request_id::text=r.request_ref AND q.urgency<>'ROUTINE') FROM medicuria_operations.blood_reservations r WHERE r.reservation_id=?",Boolean.class,reservation);
     var paid=payments.ask(a,org.medicuria.operations.api.ServicePaymentGate.TRANSFUSION,reservation,patient,Boolean.TRUE.equals(urgent),unpaid);
     // Both facts stay readable when one person issued and carried a bag that was not paid.
     if("OVERRIDE".equals(paid.basis()))auditAction=receiver.equals(a.actor())?"ISSUE_UNPAID_ONE_PERSON":"ISSUE_WITHOUT_PAYMENT";
     jdbc.update("UPDATE medicuria_operations.blood_reservations SET status='ISSUED',issued_by=?,issue_receiver=?,transport_ref=?,payment_basis=?,payment_state=?,payment_reason=?,issued_at=clock_timestamp(),updated_at=clock_timestamp() "+
      "WHERE reservation_id=?",a.actor(),receiver,transport,paid.basis(),paid.state(),paid.reason(),reservation);
     next=State.ISSUED;storage=null;
     BloodRequestStore.advanceFromUnit(jdbc,a,jdbc.queryForObject("SELECT request_ref FROM medicuria_operations.blood_reservations WHERE reservation_id=?",String.class,reservation),
      patient,"ISSUED",unitId,req.commandId()); // V630 request link
    }
    case RECEIVE_ON_WARD -> {
     // The bag has arrived: signed once, by someone other than the issuer unless the hospital chose otherwise (the database checks the same). The unit stays ISSUED.
     var r=reservationFor(a,unitId,"ISSUED");reservation=r.id();patient=r.patient();
     var was=jdbc.queryForMap("SELECT issued_by,ward_received_by FROM medicuria_operations.blood_reservations WHERE reservation_id=?",reservation);
     if(was.get("ward_received_by")!=null)throw new WorkflowViolation("ward_receipt_already_recorded");
     if(a.actor().equals(was.get("issued_by"))){if(!oneMay(a,HANDOVER_RULE))throw new WorkflowViolation("custody_receiver_must_be_independent");auditAction="RECEIVE_ON_WARD_ONE_PERSON";}
     jdbc.update("UPDATE medicuria_operations.blood_reservations SET ward_received_by=?,ward_received_at=clock_timestamp(),updated_at=clock_timestamp() WHERE reservation_id=?",a.actor(),reservation);
    }
    case RETURN -> {
     var r=reservationFor(a,unitId,"ISSUED");reservation=r.id();patient=r.patient();
     jdbc.update("UPDATE medicuria_operations.blood_reservations SET status='RETURNED',returned_by=?,return_condition=?,returned_at=clock_timestamp(),updated_at=clock_timestamp() WHERE reservation_id=?",
      a.actor(),code(req.conditionCode(),80),reservation);
     next=State.RETURNED;storage=null;
    }
    case RETURN_REVIEW -> {
     var r=reservationFor(a,unitId,"RETURNED");reservation=r.id();patient=r.patient();
     UUID returner=jdbc.queryForObject("SELECT returned_by FROM medicuria_operations.blood_reservations WHERE reservation_id=?",UUID.class,reservation);
     if(a.actor().equals(returner)){if(!oneMay(a,RELEASE_RULE))throw new WorkflowViolation("maker_checker_denied");auditAction="RETURN_REVIEW_ONE_PERSON";}
     code(req.reasonCode(),160);
     if("AVAILABLE".equals(req.disposition())){
      approvedStorage(a,req.storageCode());
      if(!u.expires().isAfter(Instant.now()))throw new WorkflowViolation("unit_expired");
      next=State.AVAILABLE;storage=req.storageCode();
     }else if("DISCARD".equals(req.disposition())){next=State.DISCARDED;storage=null;}
     else throw new WorkflowViolation("invalid_blood_action");
    }
    case BEDSIDE_CHECK -> {
     var r=reservationFor(a,unitId,"ISSUED");reservation=r.id();patient=r.patient();
     UUID scannedPatient=req(req.scannedPatientRef());String scannedUnit=code(req.scannedUnitRef(),160);
     requireNoBedsideMismatch(reservation);
     Long mine=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_bedside_checks WHERE reservation_id=? AND actor_id=? AND outcome='PASS'",Long.class,reservation,a.actor());
     Long passed=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_bedside_checks WHERE reservation_id=? AND outcome='PASS'",Long.class,reservation);
     // Two scans are always needed. The hospital chooses whether the second one may be of the same person (V1780).
     if(mine!=null&&mine>0){if(!oneMay(a,BEDSIDE_RULE))throw new WorkflowViolation("bedside_checker_must_be_independent");auditAction="BEDSIDE_CHECK_ONE_PERSON";}
     if(passed!=null&&passed>=2)throw new WorkflowViolation("bedside_checks_complete");
     boolean match=scannedUnit.equals(u.unitRef())&&scannedPatient.equals(patient);
     mismatch=!match;
     jdbc.update("INSERT INTO medicuria_operations.blood_bedside_checks (check_id,cell_id,facility_id,reservation_id,unit_id,check_no,actor_id,scanned_patient_ref,scanned_unit_ref,outcome) "+
      "VALUES(?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),reservation,unitId,match?(int)(passed==null?0:passed)+1:null,a.actor(),scannedPatient,scannedUnit,match?"PASS":"MISMATCH");
     if(mismatch){auditAction="BEDSIDE_MISMATCH";outboxType="BEDSIDE_MISMATCH_ESCALATION";}
    }
    case ADMINISTER -> {
     var r=reservationFor(a,unitId,"ISSUED");reservation=r.id();patient=r.patient();
     requireNoBedsideMismatch(reservation);
     Long passed=jdbc.queryForObject("SELECT CASE WHEN bool_or(single_person_allowed) THEN count(*) ELSE count(DISTINCT actor_id) END FROM medicuria_operations.blood_bedside_checks WHERE reservation_id=? AND outcome='PASS'",Long.class,reservation);
     if(passed==null||passed<2)throw new WorkflowViolation("bedside_checks_incomplete");
     requireLiveCompatibility(reservation);
     closeReservation(a,reservation,"ADMINISTERED");
     jdbc.update("INSERT INTO medicuria_operations.blood_transfusion_events (event_id,cell_id,facility_id,reservation_id,unit_id,kind,actor_id) VALUES(?,?,?,?,?,'START',?)",
      UUID.randomUUID(),a.cell(),a.facility(),reservation,unitId,a.actor());
     next=State.ADMINISTERED;
    }
    case RECORD_OBSERVATION, REPORT_REACTION, ESCALATE_REACTION, REVIEW_REACTION, COMPLETE_TRANSFUSION -> {
     // A reaction can show itself hours or days after the bag is empty, so its three steps also work on a finished transfusion.
     var r=switch(action){case REPORT_REACTION,ESCALATE_REACTION,REVIEW_REACTION->transfusionOf(a,unitId);default->reservationFor(a,unitId,"ADMINISTERED");};
     reservation=r.id();patient=r.patient();
     String kind;String obsCode=req.observationCode()==null?null:code(req.observationCode(),80);
     String obsRef=req.observationRef()==null?null:code(req.observationRef(),160);
     ReactionDetail rx=null;ReviewDetail rv=null;
     switch(action){
      case RECORD_OBSERVATION -> {kind="OBSERVATION";if(obsCode==null)throw new WorkflowViolation("invalid_blood_reference");}
      case REPORT_REACTION -> {
       kind="REACTION";rx=reaction(req.reaction());
       if(obsCode==null)obsCode=rx.category();
       if(r.reactionOpen())throw new WorkflowViolation("reaction_already_open");
       requireReportInTime(a,reservation);
       jdbc.update("UPDATE medicuria_operations.blood_reservations SET reaction_open=true,updated_at=clock_timestamp() WHERE reservation_id=?",reservation);
       outboxType="REACTION_ESCALATION";
      }
      case ESCALATE_REACTION -> {
       // Kept on the transfusion timeline with its reason; the reaction stays open until a physician has reviewed it.
       if(!r.reactionOpen())throw new WorkflowViolation("no_open_reaction");
       kind="OBSERVATION";obsCode="ESCALATED_TO_DOCTOR";outboxType="REACTION_ESCALATION";
      }
      case REVIEW_REACTION -> {
       kind="REACTION_REVIEW";rv=review(req.review());
       if(obsCode==null)obsCode=rv.imputability();
       if(!r.reactionOpen())throw new WorkflowViolation("no_open_reaction");
       UUID reporter=jdbc.queryForObject("SELECT actor_id FROM medicuria_operations.blood_transfusion_events WHERE reservation_id=? AND kind='REACTION' ORDER BY recorded_at DESC,event_id LIMIT 1",UUID.class,reservation);
       if(a.actor().equals(reporter)){if(!oneMay(a,REVIEW_RULE))throw new WorkflowViolation("maker_checker_denied");auditAction="REVIEW_REACTION_ONE_PERSON";}
       jdbc.update("UPDATE medicuria_operations.blood_reservations SET reaction_open=false,updated_at=clock_timestamp() WHERE reservation_id=?",reservation);
      }
      default -> {
       kind="COMPLETE";
       if(r.reactionOpen())throw new WorkflowViolation("reaction_review_pending");
       closeReservation(a,reservation,"COMPLETED");
      }
     }
     String category=rx!=null?rx.category():rv!=null?rv.category():null,severity=rx!=null?rx.severity():rv!=null?rv.severity():null;
     String note=rx!=null?rx.note():rv!=null?rv.note():obsNote;
     final List<String> signs=rx==null?null:rx.signs();
     final String fKind=kind,fObs=obsCode;final ReactionDetail frx=rx;final ReviewDetail frv=rv;final UUID resId=r.id();final Integer fVol=req.volumeMl();
     jdbc.update(con->{
      var ps=con.prepareStatement("INSERT INTO medicuria_operations.blood_transfusion_events (event_id,cell_id,facility_id,reservation_id,unit_id,kind,observation_code,observation_ref,actor_id,"+
       "reaction_category,reaction_severity,reaction_signs,reaction_onset_at,transfusion_stopped,imputability,event_note,volume_ml) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      ps.setObject(1,UUID.randomUUID());ps.setObject(2,a.cell());ps.setObject(3,a.facility());ps.setObject(4,resId);ps.setObject(5,unitId);ps.setString(6,fKind);
      ps.setString(7,fObs);ps.setString(8,obsRef);ps.setObject(9,a.actor());ps.setString(10,category);ps.setString(11,severity);
      ps.setArray(12,signs==null?null:con.createArrayOf("text",signs.toArray()));
      ps.setTimestamp(13,frx==null?null:Timestamp.from(frx.onsetAt()));
      if(frx==null)ps.setNull(14,java.sql.Types.BOOLEAN);else ps.setBoolean(14,frx.transfusionStopped());
      ps.setString(15,frv==null?null:frv.imputability());ps.setString(16,note);
      if(fVol==null)ps.setNull(17,java.sql.Types.INTEGER);else ps.setInt(17,fVol);
      return ps;});
    }
   }
   setState(a,u,next,storage);
   event(a,req.commandId(),unitId,u.version()+1,auditAction,u.state().name(),next.name(),patient,reservation,commandHash,outboxType);
   finish(a,req.commandId(),unitId,u.version()+1);
   if(mismatch)tellDoctors(a,req.commandId(),u.unitRef(),reservation,"Blood bag does not match the patient / Poche de sang : discordance",
    "Bedside check of bag {unit}: the patient or the bag did not match. The bag is stopped and must go back to the blood bank. / "+
    "Contrôle au chevet de la poche {unit} : le patient ou la poche ne correspond pas. La poche est arrêtée et doit retourner à la banque de sang.");
   else if("REACTION_ESCALATION".equals(outboxType))tellDoctors(a,req.commandId(),u.unitRef(),reservation,"Transfusion reaction: see the patient now / Réaction transfusionnelle : voir le patient",
    "Suspected transfusion reaction with bag {unit}. See the patient now, then review it in Blood bank > Transfusion reactions. / "+
    "Réaction transfusionnelle suspectée avec la poche {unit}. Voir le patient maintenant, puis faire la revue dans Banque de sang > Réactions transfusionnelles.");
   return new Done(unitView(a,unitId),mismatch);
  });
  if(done.mismatch())throw new WorkflowViolation("bedside_identity_mismatch");
  return done.view();
 }
 /** The transfusion of a bag: the running one, otherwise the one that is finished. */
 private Res transfusionOf(OperationWorkflow.Actor a,UUID unit){
  Boolean running=jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.blood_reservations WHERE cell_id=? AND facility_id=? AND unit_id=? AND status='ADMINISTERED')",Boolean.class,a.cell(),a.facility(),unit);
  return reservationFor(a,unit,Boolean.TRUE.equals(running)?"ADMINISTERED":"COMPLETED");
 }
 /** The hospital chooses for how many days after the end a reaction is reported here (blood_reaction_report_days_after_end). A running transfusion has no end yet. */
 private void requireReportInTime(OperationWorkflow.Actor a,UUID reservation){
  Timestamp end=jdbc.queryForObject("SELECT max(recorded_at) FROM medicuria_operations.blood_transfusion_events WHERE reservation_id=? AND kind='COMPLETE'",Timestamp.class,reservation);
  if(end==null)return;
  long days=org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_reaction_report_days_after_end");
  if(Instant.now().isAfter(end.toInstant().plus(java.time.Duration.ofDays(days))))throw new WorkflowViolation("reaction_report_too_late");
 }
 private record Res(UUID id,UUID patient,boolean reactionOpen){}
 private Res reservationFor(OperationWorkflow.Actor a,UUID unit,String status){
  var f=jdbc.query("SELECT reservation_id,patient_ref,reaction_open FROM medicuria_operations.blood_reservations WHERE cell_id=? AND facility_id=? AND unit_id=? AND status=? "+
   "ORDER BY reserved_at DESC LIMIT 1 FOR UPDATE",(rs,i)->new Res(rs.getObject(1,UUID.class),rs.getObject(2,UUID.class),rs.getBoolean(3)),a.cell(),a.facility(),unit,status);
  if(f.isEmpty())throw new WorkflowViolation("invalid_state_transition");
  return f.getFirst();
 }
 /**
  * The blood bank's own RELEASE_RESERVATION step for every bag still kept for a cancelled request, in the caller's transaction: the bag is free for
  * another patient at once. The caller calls it before it locks the request, because a reservation locks the bag first and the request second.
  * Returns how many bags were put back.
  */
 static int releaseForCancelled(JdbcTemplate jdbc,OperationWorkflow.Actor a,UUID request,UUID command){
  var kept=jdbc.queryForList("SELECT u.unit_id,u.version,r.reservation_id,r.patient_ref FROM medicuria_operations.blood_units u JOIN medicuria_operations.blood_reservations r "+
   "ON r.cell_id=u.cell_id AND r.facility_id=u.facility_id AND r.unit_id=u.unit_id WHERE u.cell_id=? AND u.facility_id=? AND u.state='RESERVED' AND r.status='ACTIVE' AND r.request_ref=? "+
   "ORDER BY u.unit_id FOR UPDATE OF u,r",a.cell(),a.facility(),request.toString());
  for(var bag:kept){
   UUID unit=(UUID)bag.get("unit_id"),event=UUID.randomUUID();long version=((Number)bag.get("version")).longValue()+1;
   jdbc.update("UPDATE medicuria_operations.blood_reservations SET status='RELEASED',updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND reservation_id=?",
    a.cell(),a.facility(),bag.get("reservation_id"));
   jdbc.update("UPDATE medicuria_operations.blood_units SET state='AVAILABLE',version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND unit_id=?",version,a.actor(),a.cell(),a.facility(),unit);
   jdbc.update("INSERT INTO medicuria_operations.blood_audit_events (event_id,cell_id,facility_id,unit_id,unit_version,action,from_state,to_state,"+
    "actor_id,patient_ref,reservation_id,command_id,evidence_hash) VALUES(?,?,?,?,?,'RELEASE_RESERVATION','RESERVED','AVAILABLE',?,?,?,?,?)",
    event,a.cell(),a.facility(),unit,version,a.actor(),bag.get("patient_ref"),bag.get("reservation_id"),command,digest(request+"|CANCELLED|"+unit+"|"+version));
   jdbc.update("INSERT INTO medicuria_operations.blood_outbox (event_id,cell_id,facility_id,unit_id,unit_version,event_type,payload) VALUES(?,?,?,?,?,'RELEASE_RESERVATION',?::jsonb)",
    event,a.cell(),a.facility(),unit,version,"{\"unitId\":\""+unit+"\",\"module\":\"M15\",\"version\":"+version+",\"state\":\"AVAILABLE\",\"action\":\"RELEASE_RESERVATION\"}");
  }
  return kept.size();
 }
 private void closeReservation(OperationWorkflow.Actor a,UUID reservation,String status){
  jdbc.update("UPDATE medicuria_operations.blood_reservations SET status=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND reservation_id=?",
   status,a.cell(),a.facility(),reservation);
 }

 // ---------- structured reaction (W5-05) ----------
 /** ISBT haemovigilance categories, severity grades and imputability levels; the screen offers exactly these. Signs are codes from the same screen list. */
 static final Set<String> REACTION_CATEGORIES=Set.of("FEBRILE_NON_HAEMOLYTIC","ALLERGIC","ANAPHYLACTIC","ACUTE_HAEMOLYTIC","DELAYED_HAEMOLYTIC","TACO","TRALI","TAD",
  "HYPOTENSIVE","BACTERIAL_CONTAMINATION","OTHER","NOT_YET_KNOWN");
 // V1260: NOT_YET_GRADED for a reaction reported from the drawn form, which carries no grade; the physician grades it at review.
 static final Set<String> REACTION_SEVERITIES=Set.of("NON_SEVERE","SEVERE","LIFE_THREATENING","DEATH","NOT_YET_GRADED");
 static final Set<String> IMPUTABILITY=Set.of("DEFINITE","PROBABLE","POSSIBLE","UNLIKELY","EXCLUDED","NOT_ASSESSABLE");
 private static String note(String v){
  if(v==null||v.isBlank())return null;
  String n=v.strip();
  if(n.length()>500||n.chars().anyMatch(c->Character.isISOControl(c)&&c!='\n'))throw new WorkflowViolation("invalid_reaction_detail");
  return n;
 }
 static ReactionDetail reaction(ReactionDetail d){
  if(d==null||!REACTION_CATEGORIES.contains(d.category())||!REACTION_SEVERITIES.contains(d.severity())||d.onsetAt()==null||d.transfusionStopped()==null)
   throw new WorkflowViolation("invalid_reaction_detail");
  if(d.onsetAt().isAfter(Instant.now().plus(ONSET_CLOCK_SKEW)))throw new WorkflowViolation("invalid_reaction_detail");
  List<String> signs=d.signs()==null?List.of():d.signs();
  if(signs.size()>24||signs.stream().anyMatch(x->x==null||!x.matches("[A-Z0-9_]{2,40}")))throw new WorkflowViolation("invalid_reaction_detail");
  return new ReactionDetail(d.category(),d.severity(),List.copyOf(new TreeSet<>(signs)),d.onsetAt(),d.transfusionStopped(),note(d.note()));
 }
 static ReviewDetail review(ReviewDetail d){
  if(d==null||!IMPUTABILITY.contains(d.imputability())||(d.category()!=null&&!REACTION_CATEGORIES.contains(d.category()))||(d.severity()!=null&&!REACTION_SEVERITIES.contains(d.severity())))
   throw new WorkflowViolation("invalid_reaction_detail");
  return new ReviewDetail(d.imputability(),d.category(),d.severity(),note(d.note()));
 }
 /** Physician worklist: every transfusion with an open reaction, newest report first. One reported after the bag was finished (a late reaction) waits here too. */
 public List<OpenReaction> openReactions(OperationWorkflow.Actor a){
  a.require("m15:read");
  return scoped(a,()->jdbc.query("SELECT u.unit_id,u.unit_ref,u.product_code,u.group_code,r.patient_ref,u.version,e.reaction_category,e.reaction_severity,e.transfusion_stopped,e.reaction_onset_at,e.actor_id,e.recorded_at "+
   "FROM medicuria_operations.blood_reservations r JOIN medicuria_operations.blood_units u ON u.cell_id=r.cell_id AND u.facility_id=r.facility_id AND u.unit_id=r.unit_id "+
   "LEFT JOIN LATERAL (SELECT * FROM medicuria_operations.blood_transfusion_events x WHERE x.reservation_id=r.reservation_id AND x.kind='REACTION' ORDER BY x.recorded_at DESC,x.event_id LIMIT 1) e ON true "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.reaction_open AND r.status IN('ADMINISTERED','COMPLETED') ORDER BY e.recorded_at DESC NULLS LAST LIMIT 200",
   (rs,i)->new OpenReaction(rs.getObject(1,UUID.class),rs.getString(2),rs.getString(3),rs.getString(4),rs.getObject(5,UUID.class),rs.getLong(6),rs.getString(7),rs.getString(8),
    (Boolean)rs.getObject(9),rs.getTimestamp(10)==null?null:rs.getTimestamp(10).toInstant(),rs.getObject(11,UUID.class),rs.getTimestamp(12)==null?null:rs.getTimestamp(12).toInstant()),
   a.cell(),a.facility()));
 }

 // ---------- laboratory grouping and crossmatch (W5-03): recorded by one person, verified by another ----------
 static final String LAB_ISSUER="medicuria-m15-lab-two-person",LAB_ISSUER_ONE="medicuria-m15-lab-one-person";
 private static final String LAB_COLS="l.result_id,l.kind,l.patient_ref,l.group_code,l.unit_id,u.unit_ref,l.result_code,l.sample_ref,l.valid_until,l.recorded_by,l.recorded_at,l.status,"+
  "l.decided_by,l.decided_at,l.decision_note,l.revoked_by,l.revoked_at,l.revoke_reason,l.row_version,l.single_person,l.second_checked_by,l.second_checked_at,"+
  "COALESCE(l.valid_until>l.recorded_at+make_interval(hours=>(l.sample_validity_days+1)*24),false),l.past_validity_reason";
 private static final String LAB_FROM=" FROM medicuria_operations.blood_lab_results l LEFT JOIN medicuria_operations.blood_units u ON u.cell_id=l.cell_id AND u.facility_id=l.facility_id AND u.unit_id=l.unit_id ";
 private static Instant inst(java.sql.Timestamp t){return t==null?null:t.toInstant();}
 private static LabResultView labRow(java.sql.ResultSet rs,int i)throws java.sql.SQLException{
  return new LabResultView(rs.getObject(1,UUID.class),rs.getString(2),rs.getObject(3,UUID.class),rs.getString(4),rs.getObject(5,UUID.class),rs.getString(6),rs.getString(7),
   rs.getString(8),inst(rs.getTimestamp(9)),rs.getObject(10,UUID.class),inst(rs.getTimestamp(11)),rs.getString(12),rs.getObject(13,UUID.class),inst(rs.getTimestamp(14)),
   rs.getString(15),rs.getObject(16,UUID.class),inst(rs.getTimestamp(17)),rs.getString(18),rs.getInt(19),
   rs.getBoolean(20),rs.getObject(21,UUID.class),inst(rs.getTimestamp(22)),rs.getBoolean(23),rs.getString(24),null);
 }
 private LabResultView labView(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.query("SELECT "+LAB_COLS+LAB_FROM+"WHERE l.cell_id=? AND l.facility_id=? AND l.result_id=?",BloodStore::labRow,a.cell(),a.facility(),id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 public List<LabResultView> labResults(OperationWorkflow.Actor a,int limit){return labResults(a,limit,null);}
 /** patientRef: only this patient's results, those kept under a record merged into it included; askedPatientRef then names the patient asked for. */
 public List<LabResultView> labResults(OperationWorkflow.Actor a,int limit,UUID patientRef){
  a.require("m15:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  var rows=scoped(a,()->jdbc.query("SELECT "+LAB_COLS+LAB_FROM+"WHERE l.cell_id=? AND l.facility_id=? AND (?::uuid IS NULL OR l.patient_ref=ANY(medicuria_operations.patient_records(l.cell_id,l.facility_id,?::uuid))) "+
   "ORDER BY (l.status='RECORDED') DESC,l.recorded_at DESC,l.result_id LIMIT ?",BloodStore::labRow,a.cell(),a.facility(),patientRef,patientRef,limit));
  return patientRef==null?rows:rows.stream().map(r->r.askedFor(patientRef)).toList();
 }
 /** Does this patient have an emergency blood request that is still open? Its blood is never stopped by the validity of a sample. */
 private boolean emergencyOpen(OperationWorkflow.Actor a,UUID patient){
  Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND patient_ref=? AND urgency='EMERGENCY' "+
   "AND status NOT IN('CLOSED','CANCELLED','REFUSED')",Long.class,a.cell(),a.facility(),patient);
  return open!=null&&open>0;
 }
 /** Maker: the laboratory types the result exactly as reported. Nothing is pre-filled and nothing counts until a second person verifies it. */
 public LabResultView recordLab(OperationWorkflow.Actor a,LabResult r){
  a.require("m15:intake");
  if(r==null)throw new WorkflowViolation("invalid_blood_action");
  UUID cmd=req(r.commandId()),patient=req(r.patientRef());
  String kind=r.kind();
  final String grp,result;final UUID unit;
  if("GROUPING".equals(kind)){
   if(r.unitId()!=null||r.resultCode()!=null)throw new WorkflowViolation("invalid_blood_reference");
   grp=group(r.groupCode());result=null;unit=null;
   if(BloodRequestStore.GROUP_NOT_KNOWN.equals(grp))throw new WorkflowViolation("invalid_blood_reference");
  }else if("CROSSMATCH".equals(kind)){
   if(r.groupCode()!=null)throw new WorkflowViolation("invalid_blood_reference");
   grp=null;result=code(r.resultCode(),80);unit=req(r.unitId());
  }else throw new WorkflowViolation("invalid_blood_action");
  String sample=code(r.sampleRef(),160);
  // PostgreSQL keeps microseconds: normalise first so a replay of the same command compares equal to the stored row.
  Instant until=req(r.validUntil()).truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  if(!until.isAfter(Instant.now()))throw new WorkflowViolation("invalid_range");
  final String longer=note(r.pastValidityReason());
  if(longer!=null&&(longer.length()<3||longer.length()>300))throw new WorkflowViolation("invalid_blood_reference");
  return scoped(a,()->{
   var prior=jdbc.queryForList("SELECT result_id,kind,patient_ref,group_code,unit_id,result_code,sample_ref,valid_until FROM medicuria_operations.blood_lab_results "+
    "WHERE cell_id=? AND facility_id=? AND recorded_by=? AND command_id=?",a.cell(),a.facility(),a.actor(),cmd);
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(!kind.equals(p.get("kind"))||!patient.equals(p.get("patient_ref"))||!Objects.equals(grp,p.get("group_code"))||!Objects.equals(unit,p.get("unit_id"))
       ||!Objects.equals(result,p.get("result_code"))||!sample.equals(p.get("sample_ref"))||!until.equals(((java.sql.Timestamp)p.get("valid_until")).toInstant()))
     throw new WorkflowViolation("idempotency_collision");
    return labView(a,(UUID)p.get("result_id"));
   }
   // V1690: the hospital's validity of a sample (blood_sample_validity_days). Its last day counts to the end, so a date chosen as a day is accepted; the database checks the same.
   long days=org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_sample_validity_days");
   // As shipped (blood_sample_after_validity = WARN) a later end is accepted and marked; it is refused only where the hospital chose REFUSE, and never for a patient
   // with an open emergency request.
   boolean past=until.isAfter(Instant.now().plus(java.time.Duration.ofDays(days+1)));
   if(past&&"REFUSE".equals(org.medicuria.operations.api.FacilitySettingValues.storedOrDefault(jdbc,a.cell(),a.facility(),"M15","blood_sample_after_validity"))&&!emergencyOpen(a,patient))
    throw new WorkflowViolation("blood_sample_validity_too_long");
   if(unit!=null)unitView(a,unit);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.blood_lab_results(result_id,cell_id,facility_id,kind,patient_ref,group_code,unit_id,result_code,sample_ref,valid_until,recorded_by,command_id,past_validity_reason) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),kind,patient,grp,unit,result,sample,Timestamp.from(until),a.actor(),cmd,past?longer:null);
   return labView(a,id);
  });
 }
 /** M15 settings: each asks for a second person as shipped (1). 0: the same person may, and the audit log says so (V1780). */
 static final String HANDOVER_RULE="blood_handover_needs_second_person",LISTS_RULE="blood_lists_need_second_person",ANSWER_RULE="blood_request_answer_needs_second_person";
 static final String RELEASE_RULE="blood_release_needs_second_person",BEDSIDE_RULE="blood_bedside_needs_second_person",REVIEW_RULE="blood_review_needs_second_person";
 private boolean oneMay(OperationWorkflow.Actor a,String rule){return org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15",rule)==0;}
 private static final String REVIEWER="m15:screen_review",SECOND_CHECK="m15:second_check";
 /** The second check of a result or of a received unit: the reviewer, or a qualified colleague who holds the second check. */
 private static void requireChecker(OperationWorkflow.Actor a){if(!a.permissions().contains(SECOND_CHECK))a.require(REVIEWER);}
 /** The hospital decides whether a colleague's second check counts (setting blood_second_check_by_colleague). Call inside the scoped transaction. */
 private void checkerAllowed(OperationWorkflow.Actor a){
  if(!a.permissions().contains(REVIEWER)&&org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_second_check_by_colleague")==0)
   throw new WorkflowViolation("capability_denied");
 }
 /** Checker: VERIFY (a different person) writes the evidence row the reservation reads; REJECT closes the result; REVOKE withdraws verified evidence, which blocks issue and administration. */
 public LabResultView decideLab(OperationWorkflow.Actor a,UUID id,LabDecision d){
  requireChecker(a);
  if(d==null||d.expectedVersion()<1||d.decision()==null)throw new WorkflowViolation("invalid_blood_action");
  String decision=d.decision();
  if(!Set.of("VERIFY","REJECT","REVOKE","CONFIRM").contains(decision))throw new WorkflowViolation("invalid_blood_action");
  String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
  // Taking back a verified result stays with the reviewer.
  if("REVOKE".equals(decision))a.require(REVIEWER);
  if(note!=null&&(note.length()>300||note.chars().anyMatch(Character::isISOControl)))throw new WorkflowViolation("invalid_blood_action");
  if("REJECT".equals(decision)&&(note==null||note.length()<3))throw new WorkflowViolation("invalid_blood_action");
  String reason="REVOKE".equals(decision)?code(d.reasonCode(),160):null;
  return scoped(a,()->{
   checkerAllowed(a);
   var rows=jdbc.queryForList("SELECT kind,patient_ref,group_code,unit_id,result_code,sample_ref,valid_until,recorded_by,status,row_version,evidence_id,single_person,second_checked_by FROM medicuria_operations.blood_lab_results "+
    "WHERE cell_id=? AND facility_id=? AND result_id=? FOR UPDATE",a.cell(),a.facility(),req(id));
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   var p=rows.getFirst();
   if(((Number)p.get("row_version")).intValue()!=d.expectedVersion())throw new WorkflowViolation("stale_version");
   String status=(String)p.get("status");
   if("CONFIRM".equals(decision)){
    // The later second check of a result one person validated alone. A wrong result is withdrawn (REVOKE) instead.
    if(!"VERIFIED".equals(status)||!Boolean.TRUE.equals(p.get("single_person"))||p.get("second_checked_by")!=null)throw new WorkflowViolation("second_check_not_needed");
    if(a.actor().equals(p.get("recorded_by")))throw new WorkflowViolation("second_person_required");
    jdbc.update("UPDATE medicuria_operations.blood_lab_results SET second_checked_by=?,second_checked_at=clock_timestamp(),row_version=row_version+1 WHERE result_id=?",a.actor(),id);
    return labView(a,id);
   }
   if("REVOKE".equals(decision)){
    if(!"VERIFIED".equals(status))throw new WorkflowViolation("invalid_state_transition");
    jdbc.update("UPDATE medicuria_operations.blood_patient_evidence SET revoked_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND evidence_id=? AND revoked_at IS NULL",
     a.cell(),a.facility(),p.get("evidence_id"));
    jdbc.update("UPDATE medicuria_operations.blood_lab_results SET status='REVOKED',revoked_by=?,revoked_at=clock_timestamp(),revoke_reason=?,row_version=row_version+1 WHERE result_id=?",
     a.actor(),reason,id);
    return labView(a,id);
   }
   if(!"RECORDED".equals(status))throw new WorkflowViolation("lab_result_already_decided");
   // Two people by default; the hospital may let one person do both (a night with one technician, who holds only the second check: checkerAllowed
   // above says whether a colleague may check at all). The database reads the same setting, the row says so for good, and another person confirms it afterwards.
   boolean alone=a.actor().equals(p.get("recorded_by"));
   if(alone&&org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_lab_one_person_allowed")==0)throw new WorkflowViolation("second_person_required");
   UUID evidence=null;
   if("VERIFY".equals(decision)){
    if(!((java.sql.Timestamp)p.get("valid_until")).toInstant().isAfter(Instant.now()))throw new WorkflowViolation("lab_result_expired");
    evidence=UUID.randomUUID();
    jdbc.update("INSERT INTO medicuria_operations.blood_patient_evidence(evidence_id,cell_id,facility_id,patient_ref,kind,group_code,unit_id,result_code,external_ref,authority_issuer,approved_by,valid_from,valid_until) "+
     "VALUES(?,?,?,?,?,?,?,?,?,?,?,clock_timestamp(),?)",evidence,a.cell(),a.facility(),p.get("patient_ref"),p.get("kind"),p.get("group_code"),p.get("unit_id"),p.get("result_code"),
     p.get("sample_ref"),alone?LAB_ISSUER_ONE:LAB_ISSUER,a.actor(),p.get("valid_until"));
   }
   jdbc.update("UPDATE medicuria_operations.blood_lab_results SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,evidence_id=?,single_person=?,row_version=row_version+1 WHERE result_id=?",
    "VERIFY".equals(decision)?"VERIFIED":"REJECTED",a.actor(),note,evidence,alone,id);
   return labView(a,id);
  });
 }
}
