package org.medicuria.operations.devices;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.operations.devices.M36Models.*;

/**
 * M36 transactional device / analyzer / gateway integration domain. Every mutation runs as the restricted runtime role under
 * cell+facility FORCE RLS and writes aggregate + idempotency + audit + outbox in ONE transaction. Nothing here decodes a vendor
 * protocol, issues a credential, looks up a patient, or invents a clinical value: unknown/unconfigured => quarantine or refusal.
 */
@Service
public class M36Service {
 private static final String ROLE="medicuria_operations_runtime";
 private static final String CODE="[A-Za-z0-9_.:/-]{1,160}";
 private static final String UNIT="[A-Za-z0-9_.:/%^*-]{1,40}";
 private static final SecureRandom RANDOM=new SecureRandom();
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 private final int diagnosticSeconds;
 public M36Service(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,String role){this(jdbc,manager,json,role,300);}
 @Autowired
 public M36Service(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,
                   @Value("${medicuria.ops.db-runtime-role}")String role,
                   @Value("${medicuria.ops.m36.diagnostic-timeout-seconds:300}")int diagnosticSeconds){
  if(!ROLE.equals(role))throw new IllegalStateException("m36_non_owner_runtime_required");
  if(diagnosticSeconds<1||diagnosticSeconds>3600)throw new IllegalStateException("m36_diagnostic_timeout_invalid");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;this.diagnosticSeconds=diagnosticSeconds;
 }
 // ---------- plumbing ----------
 /**
  * Checks the permission first, then runs {@code op} in one transaction bound to the caller's cell and facility (row-level security), refused
  * under any database role other than the restricted runtime role.
  */
 private <T> T scoped(OperationWorkflow.Actor actor,String permission,Supplier<T> op){
  actor.require(permission);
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
 private static String code(String v,String err){
  if(v==null||!v.matches(CODE))throw new WorkflowViolation(err);
  return v;
 }
 private static String optCode(String v,String err){return v==null?null:code(v,err);}
 private static void need(Object v,String err){if(v==null)throw new WorkflowViolation(err);}
 private static String sha(String v){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(v.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static String hash(String...parts){
  StringBuilder b=new StringBuilder();
  for(String p:parts){String v=p==null?"":p;b.append(v.length()).append(':').append(v);}
  return sha(b.toString());
 }
 private static Timestamp ts(Instant i){return i==null?null:Timestamp.from(i);}
 private List<Map<String,Object>> rows(String sql,Object...args){
  List<Map<String,Object>> out=new ArrayList<>();
  for(Map<String,Object> r:jdbc.queryForList(sql,args)){
   Map<String,Object> m=new LinkedHashMap<>();
   r.forEach((k,v)->m.put(k,v instanceof Timestamp t?t.toInstant():v));
   out.add(m);
  }
  return out;
 }
 private Map<String,Object> one(String sql,Object...args){
  var f=rows(sql,args);
  if(f.size()!=1)throw new WorkflowViolation("not_found");
  return f.getFirst();
 }
 /** Returns the entity already produced by this command (idempotent replay) or null when the command is new. */
 private UUID begin(OperationWorkflow.Actor a,UUID command,String hash){
  need(command,"idempotency_key_required");
  jdbc.update("INSERT INTO medicuria_operations.m36_commands(cell_id,facility_id,actor_id,command_id,request_sha256) "+
   "VALUES(?,?,?,?,?) ON CONFLICT(cell_id,facility_id,actor_id,command_id) DO NOTHING",
   a.cell(),a.facility(),a.actor(),command,hash);
  var row=jdbc.queryForMap("SELECT request_sha256,entity_id FROM medicuria_operations.m36_commands "+
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",a.cell(),a.facility(),a.actor(),command);
  if(!hash.equals(row.get("request_sha256")))throw new WorkflowViolation("idempotency_collision");
  return (UUID)row.get("entity_id");
 }
 /** Ties the command to what it produced, so a retry is answered by {@link #begin}. A second finish of the same command is refused. */
 private void finish(OperationWorkflow.Actor a,UUID command,UUID entity,long version){
  if(jdbc.update("UPDATE medicuria_operations.m36_commands SET entity_id=?,result_version=? WHERE cell_id=? AND facility_id=? "+
   "AND actor_id=? AND command_id=? AND entity_id IS NULL",entity,version,a.cell(),a.facility(),a.actor(),command)!=1)
   throw new WorkflowViolation("idempotency_collision");
 }
 /** The audit row and the outbox event of one change, with the same event id, in the caller's transaction. */
 private void audit(OperationWorkflow.Actor a,UUID command,String type,UUID entity,String action,String from,String to,
                    String eventType,Map<String,Object> payload){
  UUID ev=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.m36_audit_events(event_id,cell_id,facility_id,entity_type,entity_id,action,"+
   "from_state,to_state,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
   ev,a.cell(),a.facility(),type,entity,action,from,to,a.actor(),command);
  Map<String,Object> body=new LinkedHashMap<>(payload);
  body.put("entityId",entity.toString());body.put("actorId",a.actor().toString());
  jdbc.update("INSERT INTO medicuria_operations.m36_outbox(event_id,cell_id,facility_id,event_type,entity_id,payload) "+
   "VALUES(?,?,?,?,?,?::jsonb)",ev,a.cell(),a.facility(),eventType,entity,json.writeValueAsString(body));
 }
 /** A line of its own when one person did both steps, as the hospital allowed (V1672). For the audit only: no other service is told. */
 private void auditAlone(OperationWorkflow.Actor a,UUID command,String type,UUID entity,String from,String to){
  jdbc.update("INSERT INTO medicuria_operations.m36_audit_events(event_id,cell_id,facility_id,entity_type,entity_id,action,"+
   "from_state,to_state,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),type,entity,"DEVICE_DECIDED_WITHOUT_SECOND_PERSON",from,to,a.actor(),command);
 }
 private static int limit(int v){
  if(v<1||v>200)throw new WorkflowViolation("invalid_limit");
  return v;
 }
 // ---------- generic maker-checker decision ----------
 /**
  * Approve, reject or retire a proposal (model, policy, key, mapping). The proposer may not approve or reject it. Approving first retires the
  * version in force, so there is never more than one. Table and column names come from this class only, never from a request.
  */
 private Map<String,Object> decide(OperationWorkflow.Actor a,String permission,String table,String idCol,String type,
                                   UUID id,DecisionReq req,String retirePriorSql){
  if(req==null||req.decision()==null||!Set.of("APPROVE","REJECT","RETIRE").contains(req.decision()))
   throw new WorkflowViolation("invalid_decision");
  need(id,"not_found");
  String d=req.decision();
  return scoped(a,permission,()->{
   UUID prior=begin(a,req.commandId(),hash("decide",type,id.toString(),d));
   String view="SELECT * FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=? AND "+idCol+"=?";
   if(prior!=null)return one(view,a.cell(),a.facility(),prior);
   var cur=one(view+" FOR UPDATE",a.cell(),a.facility(),id);
   String from=(String)cur.get("decision");
   if(d.equals("RETIRE")){
    if(!from.equals("APPROVED"))throw new WorkflowViolation("invalid_state_transition");
   }else{
    if(!from.equals("PENDING"))throw new WorkflowViolation("decision_already_made");
    boolean enrolment=type.equals("MODEL")||type.equals("MAPPING");
    if(a.actor().equals(cur.get("proposed_by"))&&!(enrolment&&onePersonEnrols(a)))throw new WorkflowViolation("maker_checker_denied");
   }
   boolean alone=!d.equals("RETIRE")&&a.actor().equals(cur.get("proposed_by"));
   if(d.equals("APPROVE"))jdbc.update(retirePriorSql,a.cell(),a.facility(),id);
   String to=switch(d){case "APPROVE"->"APPROVED";case "REJECT"->"REJECTED";default->"RETIRED";};
   if(d.equals("RETIRE"))
    jdbc.update("UPDATE medicuria_operations."+table+" SET decision='RETIRED' WHERE cell_id=? AND facility_id=? AND "+idCol+"=?",
     a.cell(),a.facility(),id);
   else
    jdbc.update("UPDATE medicuria_operations."+table+" SET decision=?,decided_by=?,decided_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND "+idCol+"=?",to,a.actor(),a.cell(),a.facility(),id);
   finish(a,req.commandId(),id,1);
   audit(a,req.commandId(),type,id,d,from,to,"m36."+type.toLowerCase(Locale.ROOT)+"."+to.toLowerCase(Locale.ROOT),Map.of());
   if(alone)auditAlone(a,req.commandId(),type,id,from,to);
   return one(view,a.cell(),a.facility(),id);
  });
 }
 /** The hospital lets one person propose and approve a model or its fields, and enrol and activate a device (V1672; PostgreSQL reads the same setting). */
 private boolean onePersonEnrols(OperationWorkflow.Actor a){return oneMay(a,"device_enrolment_needs_second_person");}
 /** The same question for the link to a patient, a held reading and the release of a held device (V1675). */
 private boolean oneMay(OperationWorkflow.Actor a,String key){return org.medicuria.operations.FacilitySettings.number(jdbc,a.cell(),a.facility(),"M29",key)==0;}
 // ---------- approved model catalogue ----------
 public List<Map<String,Object>> models(OperationWorkflow.Actor a,int limit){
  int n=limit(limit);
  return scoped(a,"m36:read",()->rows("SELECT * FROM medicuria_operations.m36_device_models WHERE cell_id=? AND facility_id=? "+
   "ORDER BY proposed_at DESC,model_id LIMIT ?",a.cell(),a.facility(),n));
 }
 /** Proposes a device model for the hospital's catalogue. Needs m36:model_propose. A device can be enrolled only once its model is approved. */
 public Map<String,Object> proposeModel(OperationWorkflow.Actor a,ModelReq r){
  if(r==null)throw new WorkflowViolation("invalid_model");
  String v=code(r.vendorRef(),"invalid_model"),m=code(r.modelRef(),"invalid_model"),p=code(r.protocolRef(),"invalid_model");
  return scoped(a,"m36:model_propose",()->{
   UUID prior=begin(a,r.commandId(),hash("model",v,m,p));
   String q="SELECT * FROM medicuria_operations.m36_device_models WHERE cell_id=? AND facility_id=? AND model_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_device_models(model_id,cell_id,facility_id,vendor_ref,model_ref,protocol_ref,proposed_by) "+
    "VALUES(?,?,?,?,?,?,?)",id,a.cell(),a.facility(),v,m,p,a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"MODEL",id,"PROPOSE",null,"PENDING","m36.model.proposed",Map.of("vendorRef",v,"modelRef",m));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 public Map<String,Object> decideModel(OperationWorkflow.Actor a,UUID id,DecisionReq r){
  return decide(a,"m36:model_decide","m36_device_models","model_id","MODEL",id,r,
   "UPDATE medicuria_operations.m36_device_models o SET decision='RETIRED' FROM medicuria_operations.m36_device_models n "+
   "WHERE n.cell_id=? AND n.facility_id=? AND n.model_id=? AND o.cell_id=n.cell_id AND o.facility_id=n.facility_id "+
   "AND o.vendor_ref=n.vendor_ref AND o.model_ref=n.model_ref AND o.decision='APPROVED'");
 }
 // ---------- facility clock / heartbeat policy ----------
 /** The control panel's right: the clock and silence limits. The signing keys of the gateways stay with m36:policy_decide. */
 static final String SETTINGS_DECIDE="m36:settings_decide";
 public List<Map<String,Object>> policies(OperationWorkflow.Actor a){
  // Who proposes or decides the limits reads them without m36:read, which opens the devices of the patients.
  String right=a.permissions().contains("m36:policy_propose")?"m36:policy_propose":a.permissions().contains("m36:policy_decide")?"m36:policy_decide":a.permissions().contains(SETTINGS_DECIDE)?SETTINGS_DECIDE:"m36:read";
  return scoped(a,right,()->rows("SELECT * FROM medicuria_operations.m36_facility_policy WHERE cell_id=? AND facility_id=? "+
   "ORDER BY proposed_at DESC LIMIT 20",a.cell(),a.facility()));
 }
 /** Proposes how far a device clock may differ and after how long a silent device is stale. Without an approved policy every reading is quarantined. */
 public Map<String,Object> proposePolicy(OperationWorkflow.Actor a,PolicyReq r){
  if(r==null||r.maxClockSkewSeconds()==null||r.heartbeatStaleSeconds()==null||r.maxClockSkewSeconds()<1||
     r.maxClockSkewSeconds()>86400||r.heartbeatStaleSeconds()<1||r.heartbeatStaleSeconds()>604800)
   throw new WorkflowViolation("invalid_policy");
  return scoped(a,"m36:policy_propose",()->{
   UUID prior=begin(a,r.commandId(),hash("policy",""+r.maxClockSkewSeconds(),""+r.heartbeatStaleSeconds()));
   String q="SELECT * FROM medicuria_operations.m36_facility_policy WHERE cell_id=? AND facility_id=? AND policy_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_facility_policy(policy_id,cell_id,facility_id,max_clock_skew_seconds,"+
    "heartbeat_stale_seconds,proposed_by) VALUES(?,?,?,?,?,?)",id,a.cell(),a.facility(),r.maxClockSkewSeconds(),
    r.heartbeatStaleSeconds(),a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"POLICY",id,"PROPOSE",null,"PENDING","m36.policy.proposed",Map.of());
   return one(q,a.cell(),a.facility(),id);
  });
 }
 public Map<String,Object> decidePolicy(OperationWorkflow.Actor a,UUID id,DecisionReq r){
  return decide(a,a.permissions().contains("m36:policy_decide")?"m36:policy_decide":SETTINGS_DECIDE,"m36_facility_policy","policy_id","POLICY",id,r,
   "UPDATE medicuria_operations.m36_facility_policy o SET decision='RETIRED' FROM medicuria_operations.m36_facility_policy n "+
   "WHERE n.cell_id=? AND n.facility_id=? AND n.policy_id=? AND o.cell_id=n.cell_id AND o.facility_id=n.facility_id AND o.decision='APPROVED'");
 }
 private Map<String,Object> approvedPolicy(OperationWorkflow.Actor a){
  var f=rows("SELECT max_clock_skew_seconds,heartbeat_stale_seconds FROM medicuria_operations.m36_facility_policy "+
   "WHERE cell_id=? AND facility_id=? AND decision='APPROVED'",a.cell(),a.facility());
  return f.isEmpty()?null:f.getFirst();
 }
 /** UNKNOWN when nothing was heard or no policy is approved: a device is never shown as connected on a guess. */
 private static String connectivity(Instant seen,Map<String,Object> policy){
  if(seen==null||policy==null)return "UNKNOWN";
  long stale=((Number)policy.get("heartbeat_stale_seconds")).longValue();
  return Duration.between(seen,Instant.now()).getSeconds()<=stale?"CONNECTED":"STALE";
 }
 // ---------- gateways ----------
 /** Registers a gateway, the box that passes device readings on. Needs m36:gateway. */
 public Map<String,Object> createGateway(OperationWorkflow.Actor a,GatewayReq r){
  if(r==null)throw new WorkflowViolation("invalid_gateway");
  String ref=code(r.gatewayRef(),"invalid_gateway"),loc=code(r.locationRef(),"invalid_gateway");
  return scoped(a,"m36:gateway",()->{
   UUID prior=begin(a,r.commandId(),hash("gateway",ref,loc));
   String q="SELECT * FROM medicuria_operations.m36_gateways WHERE cell_id=? AND facility_id=? AND gateway_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_gateways(gateway_id,cell_id,facility_id,gateway_ref,location_ref,created_by) "+
    "VALUES(?,?,?,?,?,?)",id,a.cell(),a.facility(),ref,loc,a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"GATEWAY",id,"CREATE",null,"REGISTERED","m36.gateway.registered",Map.of("gatewayRef",ref));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 /**
  * Stores a gateway's own status report. Needs m36:gateway. A report that answers a diagnostic must be signed with the gateway's approved key
  * and closes that diagnostic; the same signed answer sent twice gives the first report back.
  */
 public Map<String,Object> reportGateway(OperationWorkflow.Actor a,UUID gatewayId,GatewayReportReq r){
  if(r==null||gatewayId==null||r.statusCode()==null||!Set.of("OK","DEGRADED","ERROR").contains(r.statusCode())||
     r.queueDepth()==null||r.queueDepth()<0||r.retryCount()==null||r.retryCount()<0)
   throw new WorkflowViolation("invalid_gateway_report");
  String err=optCode(r.errorCode(),"invalid_gateway_report"),fw=optCode(r.firmwareRef(),"invalid_gateway_report");
  if(("OK".equals(r.statusCode()))!=(err==null))throw new WorkflowViolation("invalid_gateway_report");
  boolean answers=r.diagnosticId()!=null;
  if(answers!=(r.keyId()!=null)||answers!=(r.signature()!=null)||answers&&(!r.signature().matches("[A-Za-z0-9+/]{86}==")||
     r.lastDeliveryAt()!=null&&r.lastDeliveryAt().getNano()%1_000_000!=0))throw new WorkflowViolation("invalid_gateway_report");
  if(answers)expireDiagnostics(a,"m36:gateway",gatewayId); // committed on its own, so a late result still leaves an audited timeout
  return scoped(a,"m36:gateway",()->{
   String fingerprint=hash("greport",gatewayId.toString(),r.statusCode(),""+r.queueDepth(),""+r.retryCount(),
    String.valueOf(r.lastDeliveryAt()),String.valueOf(r.clockDriftSeconds()),fw,err);
   UUID prior=begin(a,r.commandId(),answers?hash(fingerprint,r.diagnosticId().toString(),r.keyId().toString(),r.signature()):fingerprint);
   String q="SELECT * FROM medicuria_operations.m36_gateway_reports WHERE cell_id=? AND facility_id=? AND report_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   if(answers){
    UUID redelivered=verifyDiagnosticResult(a,gatewayId,r);
    if(redelivered!=null){finish(a,r.commandId(),redelivered,1);return one(q,a.cell(),a.facility(),redelivered);}
   }
   one("SELECT gateway_id FROM medicuria_operations.m36_gateways WHERE cell_id=? AND facility_id=? AND gateway_id=?",
    a.cell(),a.facility(),gatewayId);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_gateway_reports(report_id,cell_id,facility_id,gateway_id,reported_by,status_code,"+
    "queue_depth,retry_count,last_delivery_at,clock_drift_seconds,firmware_ref,error_code,diagnostic_id,signing_key_id,signature) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),gatewayId,a.actor(),r.statusCode(),r.queueDepth(),r.retryCount(),ts(r.lastDeliveryAt()),
    r.clockDriftSeconds(),fw,err,r.diagnosticId(),r.keyId(),r.signature());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"GATEWAY_REPORT",id,"REPORT",null,r.statusCode(),"m36.gateway.reported",
    Map.of("gatewayId",gatewayId.toString(),"status",r.statusCode()));
   if(answers){
    String to="ERROR".equals(r.statusCode())?"FAILED":"OBSERVED";
    jdbc.update("UPDATE medicuria_operations.m36_gateway_diagnostics SET state=?,closed_at=clock_timestamp() WHERE cell_id=? AND facility_id=? "+
     "AND diagnostic_id=?",to,a.cell(),a.facility(),r.diagnosticId());
    audit(a,r.commandId(),"DIAGNOSTIC",r.diagnosticId(),"RESULT","PICKED_UP",to,"m36.diagnostic."+to.toLowerCase(Locale.ROOT),
     Map.of("gatewayId",gatewayId.toString(),"reportId",id.toString(),"status",r.statusCode()));
   }
   return one(q,a.cell(),a.facility(),id);
  });
 }
 // ---------- gateway signing keys (public keys only) ----------
 public List<Map<String,Object>> gatewayKeys(OperationWorkflow.Actor a,UUID gatewayId){
  return scoped(a,"m36:read",()->rows("SELECT * FROM medicuria_operations.m36_gateway_keys WHERE cell_id=? AND facility_id=? "+
   "AND gateway_id=? ORDER BY proposed_at DESC LIMIT 20",a.cell(),a.facility(),gatewayId));
 }
 /** Proposes the public key a gateway signs with. Needs m36:gateway; another person approves it. A private key is never accepted. */
 public Map<String,Object> proposeGatewayKey(OperationWorkflow.Actor a,UUID gatewayId,GatewayKeyReq r){
  if(r==null||r.publicKey()==null)throw new WorkflowViolation("invalid_gateway_key");
  publicKey(r.publicKey());
  return scoped(a,"m36:gateway",()->{
   UUID prior=begin(a,r.commandId(),hash("gkey",gatewayId.toString(),r.publicKey()));
   String q="SELECT * FROM medicuria_operations.m36_gateway_keys WHERE cell_id=? AND facility_id=? AND key_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   requireGateway(a,gatewayId,"");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_gateway_keys(key_id,cell_id,facility_id,gateway_id,public_key,proposed_by) VALUES(?,?,?,?,?,?)",
    id,a.cell(),a.facility(),gatewayId,r.publicKey(),a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"GATEWAY_KEY",id,"PROPOSE",null,"PENDING","m36.gateway_key.proposed",Map.of("gatewayId",gatewayId.toString()));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 public Map<String,Object> decideGatewayKey(OperationWorkflow.Actor a,UUID id,DecisionReq r){
  return decide(a,"m36:policy_decide","m36_gateway_keys","key_id","GATEWAY_KEY",id,r,
   "UPDATE medicuria_operations.m36_gateway_keys o SET decision='RETIRED' FROM medicuria_operations.m36_gateway_keys n "+
   "WHERE n.cell_id=? AND n.facility_id=? AND n.key_id=? AND o.cell_id=n.cell_id AND o.facility_id=n.facility_id "+
   "AND o.gateway_id=n.gateway_id AND o.decision='APPROVED'");
 }
 private static PublicKey publicKey(String spki){
  try{return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(spki)));}
  catch(GeneralSecurityException|IllegalArgumentException e){throw new WorkflowViolation("invalid_gateway_key");}
 }
 // ---------- operator-requested gateway diagnostics (M36-S05) ----------
 // A request is only a request. The outcome exists only once the gateway's signed report is stored against it, or the deadline passes.
 private static final String DIAGNOSTIC="SELECT d.diagnostic_id,d.gateway_id,CASE WHEN d.state IN('REQUESTED','PICKED_UP') AND d.expires_at<=clock_timestamp() "+
  "THEN 'TIMED_OUT' ELSE d.state END AS state,d.requested_by,d.requested_at,d.expires_at,d.picked_up_at,d.closed_at,r.report_id,r.reported_at,r.status_code,"+
  "r.queue_depth,r.retry_count,r.last_delivery_at,r.clock_drift_seconds,r.firmware_ref,r.error_code "+
  "FROM medicuria_operations.m36_gateway_diagnostics d LEFT JOIN medicuria_operations.m36_gateway_reports r ON r.cell_id=d.cell_id "+
  "AND r.facility_id=d.facility_id AND r.gateway_id=d.gateway_id AND r.diagnostic_id=d.diagnostic_id WHERE d.cell_id=? AND d.facility_id=? ";
 private void requireGateway(OperationWorkflow.Actor a,UUID gatewayId,String lock){
  one("SELECT gateway_id FROM medicuria_operations.m36_gateways WHERE cell_id=? AND facility_id=? AND gateway_id=?"+lock,a.cell(),a.facility(),gatewayId);
 }
 /** Closes an open diagnostic whose deadline passed, with its own audit and outbox rows. Runs before every request, pickup and result. */
 private void expireDiagnostics(OperationWorkflow.Actor a,String permission,UUID gatewayId){
  scoped(a,permission,()->{
   for(var d:rows("SELECT diagnostic_id,state FROM medicuria_operations.m36_gateway_diagnostics WHERE cell_id=? AND facility_id=? AND gateway_id=? "+
     "AND state IN('REQUESTED','PICKED_UP') AND expires_at<=clock_timestamp() FOR UPDATE",a.cell(),a.facility(),gatewayId)){
    UUID id=(UUID)d.get("diagnostic_id");
    jdbc.update("UPDATE medicuria_operations.m36_gateway_diagnostics SET state='TIMED_OUT',closed_at=clock_timestamp() WHERE cell_id=? AND facility_id=? "+
     "AND diagnostic_id=?",a.cell(),a.facility(),id);
    audit(a,UUID.randomUUID(),"DIAGNOSTIC",id,"TIME_OUT",(String)d.get("state"),"TIMED_OUT","m36.diagnostic.timed_out",
     Map.of("gatewayId",gatewayId.toString()));
   }
   return Boolean.TRUE;
  });
 }
 /** Asks a gateway to prove its state by signing a fresh random challenge. Needs m36:diagnose and an approved gateway key; one open request per gateway. */
 public Map<String,Object> requestDiagnostic(OperationWorkflow.Actor a,UUID gatewayId,DiagnosticReq r){
  if(r==null)throw new WorkflowViolation("invalid_diagnostic");
  need(r.commandId(),"idempotency_key_required");
  expireDiagnostics(a,"m36:diagnose",gatewayId);
  return scoped(a,"m36:diagnose",()->{
   UUID prior=begin(a,r.commandId(),hash("diagnostic",gatewayId.toString()));
   String q=DIAGNOSTIC+"AND d.diagnostic_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   requireGateway(a,gatewayId,"");
   if(rows("SELECT key_id FROM medicuria_operations.m36_gateway_keys WHERE cell_id=? AND facility_id=? AND gateway_id=? AND decision='APPROVED'",
     a.cell(),a.facility(),gatewayId).isEmpty())throw new WorkflowViolation("gateway_key_required");
   UUID id=UUID.randomUUID();
   byte[] challenge=new byte[32];RANDOM.nextBytes(challenge);
   // One open diagnostic per gateway: a concurrent second request conflicts on the partial unique index instead of duplicating work.
   if(jdbc.update("INSERT INTO medicuria_operations.m36_gateway_diagnostics(diagnostic_id,cell_id,facility_id,gateway_id,challenge,requested_by,"+
     "requested_at,expires_at) SELECT ?,?,?,?,?,?,t,t+make_interval(secs=>?) FROM (SELECT clock_timestamp() AS t) n "+
     "ON CONFLICT(cell_id,facility_id,gateway_id) WHERE state IN('REQUESTED','PICKED_UP') DO NOTHING",
     id,a.cell(),a.facility(),gatewayId,HexFormat.of().formatHex(challenge),a.actor(),diagnosticSeconds)!=1)
    throw new WorkflowViolation("diagnostic_already_open");
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"DIAGNOSTIC",id,"REQUEST",null,"REQUESTED","m36.diagnostic.requested",Map.of("gatewayId",gatewayId.toString()));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 public List<Map<String,Object>> diagnostics(OperationWorkflow.Actor a,UUID gatewayId,int limit){
  int n=limit(limit);
  return scoped(a,"m36:read",()->rows(DIAGNOSTIC+"AND d.gateway_id=? ORDER BY d.requested_at DESC,d.diagnostic_id LIMIT ?",
   a.cell(),a.facility(),gatewayId,n));
 }
 /** Gateway pickup. Returns the challenge the gateway must sign, or an empty object when nothing is waiting. */
 public Map<String,Object> claimDiagnostic(OperationWorkflow.Actor a,UUID gatewayId,DiagnosticReq r){
  if(r==null)throw new WorkflowViolation("invalid_diagnostic");
  need(r.commandId(),"idempotency_key_required");
  expireDiagnostics(a,"m36:gateway",gatewayId);
  return scoped(a,"m36:gateway",()->{
   requireGateway(a,gatewayId,"");
   String q="SELECT diagnostic_id,gateway_id,challenge,state,expires_at FROM medicuria_operations.m36_gateway_diagnostics "+
    "WHERE cell_id=? AND facility_id=? AND ";
   var open=rows(q+"gateway_id=? AND (state='REQUESTED' OR (state='PICKED_UP' AND picked_up_by=?)) FOR UPDATE",
    a.cell(),a.facility(),gatewayId,a.actor());
   // Polling while nothing waits records no command. A gateway that lost the pickup response gets the same open request again.
   if(open.isEmpty())return Map.of();
   if("PICKED_UP".equals(open.getFirst().get("state")))return open.getFirst();
   UUID id=(UUID)open.getFirst().get("diagnostic_id");
   if(begin(a,r.commandId(),hash("diagnostic-claim",gatewayId.toString()))!=null)throw new WorkflowViolation("idempotency_collision");
   if(jdbc.update("UPDATE medicuria_operations.m36_gateway_diagnostics SET state='PICKED_UP',picked_up_by=?,picked_up_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND diagnostic_id=? AND requested_by<>?",a.actor(),a.cell(),a.facility(),id,a.actor())!=1)
    throw new WorkflowViolation("requester_cannot_report");
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"DIAGNOSTIC",id,"PICK_UP","REQUESTED","PICKED_UP","m36.diagnostic.picked_up",Map.of("gatewayId",gatewayId.toString()));
   return one(q+"diagnostic_id=?",a.cell(),a.facility(),id);
  });
 }
 /**
  * Text the gateway signs with Ed25519 (RFC 8032), UTF-8, one field per line, "-" when absent. It binds the result to this cell, facility,
  * gateway, request and challenge. No field can contain a line break. lastDeliveryAt is epoch milliseconds.
  */
 public static String diagnosticSigningText(UUID cell,UUID facility,UUID gateway,String challenge,GatewayReportReq r){
  return String.join("\n","m36-diagnostic-result-v1",cell.toString(),facility.toString(),gateway.toString(),r.diagnosticId().toString(),challenge,
   r.statusCode(),r.queueDepth().toString(),r.retryCount().toString(),r.lastDeliveryAt()==null?"-":""+r.lastDeliveryAt().toEpochMilli(),
   r.clockDriftSeconds()==null?"-":r.clockDriftSeconds().toString(),r.firmwareRef()==null?"-":r.firmwareRef(),r.errorCode()==null?"-":r.errorCode());
 }
 /** Locks and checks the diagnostic this report answers. Returns the stored report when the gateway redelivers the same signed result. */
 private UUID verifyDiagnosticResult(OperationWorkflow.Actor a,UUID gatewayId,GatewayReportReq r){
  var d=one("SELECT state,challenge,requested_by,picked_up_by,expires_at<=clock_timestamp() AS expired FROM medicuria_operations.m36_gateway_diagnostics "+
   "WHERE cell_id=? AND facility_id=? AND gateway_id=? AND diagnostic_id=? FOR UPDATE",a.cell(),a.facility(),gatewayId,r.diagnosticId());
  if(a.actor().equals(d.get("requested_by")))throw new WorkflowViolation("requester_cannot_report");
  var key=rows("SELECT public_key FROM medicuria_operations.m36_gateway_keys WHERE cell_id=? AND facility_id=? AND gateway_id=? AND key_id=? "+
   "AND decision='APPROVED'",a.cell(),a.facility(),gatewayId,r.keyId());
  boolean valid=false;
  if(!key.isEmpty())try{
   Signature s=Signature.getInstance("Ed25519");s.initVerify(publicKey((String)key.getFirst().get("public_key")));
   s.update(diagnosticSigningText(a.cell(),a.facility(),gatewayId,(String)d.get("challenge"),r).getBytes(StandardCharsets.UTF_8));
   valid=s.verify(Base64.getDecoder().decode(r.signature()));
  }catch(GeneralSecurityException|IllegalArgumentException e){valid=false;}
  if(!valid)throw new WorkflowViolation("diagnostic_signature_rejected");
  return switch((String)d.get("state")){
   case "REQUESTED"->throw new WorkflowViolation("diagnostic_not_picked_up");
   case "TIMED_OUT"->throw new WorkflowViolation("diagnostic_expired");
   case "PICKED_UP"->{
    if(Boolean.TRUE.equals(d.get("expired")))throw new WorkflowViolation("diagnostic_expired");
    yield null;
   }
   default->{
    var same=rows("SELECT report_id FROM medicuria_operations.m36_gateway_reports WHERE cell_id=? AND facility_id=? AND diagnostic_id=? AND signature=?",
     a.cell(),a.facility(),r.diagnosticId(),r.signature());
    if(same.isEmpty())throw new WorkflowViolation("diagnostic_closed");
    yield (UUID)same.getFirst().get("report_id");
   }
  };
 }
 /** S05 diagnostics: latest report per gateway plus derived connectivity (UNKNOWN when no approved policy or no report). */
 public List<Map<String,Object>> gateways(OperationWorkflow.Actor a,int limit){
  int n=limit(limit);
  return scoped(a,"m36:read",()->{
   var pol=approvedPolicy(a);
   List<Map<String,Object>> out=rows("SELECT g.gateway_id,g.gateway_ref,g.location_ref,g.created_at,r.reported_at,r.status_code,"+
    "r.queue_depth,r.retry_count,r.last_delivery_at,r.clock_drift_seconds,r.firmware_ref,r.error_code "+
    "FROM medicuria_operations.m36_gateways g LEFT JOIN LATERAL (SELECT * FROM medicuria_operations.m36_gateway_reports x "+
    "WHERE x.cell_id=g.cell_id AND x.facility_id=g.facility_id AND x.gateway_id=g.gateway_id ORDER BY x.reported_at DESC LIMIT 1) r ON true "+
    "WHERE g.cell_id=? AND g.facility_id=? ORDER BY g.gateway_ref LIMIT ?",a.cell(),a.facility(),n);
   for(var row:out)row.put("connectivity",connectivity((Instant)row.get("reported_at"),pol));
   return out;
  });
 }
 public List<Map<String,Object>> gatewayReports(OperationWorkflow.Actor a,UUID gatewayId,int limit){
  int n=limit(limit);
  return scoped(a,"m36:read",()->rows("SELECT * FROM medicuria_operations.m36_gateway_reports WHERE cell_id=? AND facility_id=? "+
   "AND gateway_id=? ORDER BY reported_at DESC LIMIT ?",a.cell(),a.facility(),gatewayId,n));
 }
 // ---------- devices ----------
 public List<Map<String,Object>> devices(OperationWorkflow.Actor a,String state,int limit){
  int n=limit(limit);
  if(state!=null&&!Set.of("ENROLLED","MAPPED","ACTIVE","QUARANTINED","RETIRED").contains(state))
   throw new WorkflowViolation("invalid_filter");
  return scoped(a,"m36:read",()->{
   var pol=approvedPolicy(a);
   var out=rows("SELECT d.device_id,d.model_id,m.vendor_ref,m.model_ref,m.protocol_ref,d.serial_ref,d.location_ref,d.firmware_ref,"+
    "d.gateway_id,d.state,d.version,d.state_reason,d.last_seen_at,d.created_by,d.updated_at "+
    "FROM medicuria_operations.m36_devices d JOIN medicuria_operations.m36_device_models m ON m.cell_id=d.cell_id AND m.facility_id=d.facility_id "+
    "AND m.model_id=d.model_id WHERE d.cell_id=? AND d.facility_id=? AND (?::text IS NULL OR d.state=?) "+
    "ORDER BY d.updated_at DESC,d.device_id LIMIT ?",a.cell(),a.facility(),state,state,n);
   for(var row:out)row.put("connectivity",connectivity((Instant)row.get("last_seen_at"),pol));
   return out;
  });
 }
 public Map<String,Object> device(OperationWorkflow.Actor a,UUID id){
  return scoped(a,"m36:read",()->one("SELECT * FROM medicuria_operations.m36_devices WHERE cell_id=? AND facility_id=? AND device_id=?",
   a.cell(),a.facility(),id));
 }
 /** Adds a device of an approved model (ENROLLED: its readings are not used yet). Needs m36:enrol. */
 public Map<String,Object> enrol(OperationWorkflow.Actor a,EnrolReq r){
  if(r==null||r.modelId()==null)throw new WorkflowViolation("invalid_device");
  String serial=code(r.serialRef(),"invalid_device"),loc=optCode(r.locationRef(),"invalid_device"),
   fw=optCode(r.firmwareRef(),"invalid_device"),cred=optCode(r.credentialRef(),"invalid_device");
  return scoped(a,"m36:enrol",()->{
   UUID prior=begin(a,r.commandId(),hash("enrol",r.modelId().toString(),serial,loc,fw,String.valueOf(r.gatewayId()),cred));
   String q="SELECT * FROM medicuria_operations.m36_devices WHERE cell_id=? AND facility_id=? AND device_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var model=one("SELECT decision FROM medicuria_operations.m36_device_models WHERE cell_id=? AND facility_id=? AND model_id=?",
    a.cell(),a.facility(),r.modelId());
   if(!"APPROVED".equals(model.get("decision")))throw new WorkflowViolation("model_not_approved");
   if(r.gatewayId()!=null)
    one("SELECT gateway_id FROM medicuria_operations.m36_gateways WHERE cell_id=? AND facility_id=? AND gateway_id=?",
     a.cell(),a.facility(),r.gatewayId());
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_devices(device_id,cell_id,facility_id,model_id,serial_ref,location_ref,firmware_ref,"+
    "gateway_id,credential_ref,created_by,last_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.modelId(),serial,loc,fw,r.gatewayId(),cred,a.actor(),a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"DEVICE",id,"ENROL",null,"ENROLLED","m36.device.enrolled",Map.of("modelId",r.modelId().toString()));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 /** Coarse permission for the action name; the exact per-state step is evaluated again inside the transaction. */
 private static String permissionFor(String action){
  if(action==null)throw new WorkflowViolation("invalid_device_action");
  return switch(action){
   case "ACTIVATE","RELEASE"->"m36:activate";
   case "RELOCATE"->"m36:enrol";
   case "MARK_MAPPED","QUARANTINE","RETIRE"->"m36:lifecycle";
   default->throw new WorkflowViolation("invalid_device_action");
  };
 }
 /**
  * One step in the life of a device ({@link M36Workflow#deviceStep}). Activating needs an approved mapping, a location and another person than
  * the one who enrolled it; releasing from quarantine another person than the last one who acted, unless the hospital chose otherwise. A device still tied to a patient cannot be retired.
  */
 public Map<String,Object> deviceAction(OperationWorkflow.Actor a,UUID id,DeviceActionReq r){
  if(r==null||id==null||r.expectedVersion()<1)throw new WorkflowViolation("invalid_device_action");
  String reason=optCode(r.reasonCode(),"invalid_device_action"),loc=optCode(r.locationRef(),"invalid_device_action");
  String perm=permissionFor(r.action());
  return scoped(a,perm,()->{
   UUID prior=begin(a,r.commandId(),hash("dev",id.toString(),r.action(),""+r.expectedVersion(),reason,loc));
   String q="SELECT * FROM medicuria_operations.m36_devices WHERE cell_id=? AND facility_id=? AND device_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var cur=one(q+" FOR UPDATE",a.cell(),a.facility(),id);
   String from=(String)cur.get("state");
   var step=M36Workflow.deviceStep(from,r.action());
   a.require(step.permission());
   if(((Number)cur.get("version")).longValue()!=r.expectedVersion())throw new WorkflowViolation("stale_version");
   if(step.needsReason()&&reason==null)throw new WorkflowViolation("reason_required");
   if(step.independentOfCreator()&&a.actor().equals(cur.get("created_by"))&&!onePersonEnrols(a))throw new WorkflowViolation("maker_checker_denied");
   boolean alone=step.independentOfCreator()&&a.actor().equals(cur.get("created_by"))||step.independentOfLastActor()&&a.actor().equals(cur.get("last_actor"));
   if(step.independentOfLastActor()&&alone&&!oneMay(a,"device_release_needs_second_person"))throw new WorkflowViolation("maker_checker_denied");
   if("RELOCATE".equals(r.action())&&loc==null)throw new WorkflowViolation("location_required");
   if("RETIRE".equals(r.action())){
    Integer open=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? "+
     "AND device_id=? AND state IN('PENDING_VERIFICATION','ACTIVE')",Integer.class,a.cell(),a.facility(),id);
    if(open!=null&&open>0)throw new WorkflowViolation("open_association_must_end_first");
   }
   if("ACTIVATE".equals(r.action())&&cur.get("location_ref")==null)throw new WorkflowViolation("location_required");
   if("MARK_MAPPED".equals(r.action())||"ACTIVATE".equals(r.action())){
    Integer ok=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m36_mappings WHERE cell_id=? AND facility_id=? AND device_id=? "+
     "AND decision='APPROVED'",Integer.class,a.cell(),a.facility(),id);
    if(ok==null||ok<1)throw new WorkflowViolation("approved_mapping_required");
   }
   String newLoc="RELOCATE".equals(r.action())?loc:(String)cur.get("location_ref");
   String newReason=step.needsReason()?reason:(step.next().equals("ACTIVE")?null:(String)cur.get("state_reason"));
   if(jdbc.update("UPDATE medicuria_operations.m36_devices SET state=?,version=version+1,state_reason=?,location_ref=?,last_actor=?,"+
    "updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND device_id=? AND version=?",
    step.next(),newReason,newLoc,a.actor(),a.cell(),a.facility(),id,r.expectedVersion())!=1)
    throw new WorkflowViolation("stale_version");
   finish(a,r.commandId(),id,r.expectedVersion()+1);
   audit(a,r.commandId(),"DEVICE",id,r.action(),from,step.next(),"m36.device."+r.action().toLowerCase(Locale.ROOT),
    Map.of("version",r.expectedVersion()+1));
   if(alone)auditAlone(a,r.commandId(),"DEVICE",id,from,step.next());
   return one(q,a.cell(),a.facility(),id);
  });
 }
 // ---------- mappings ----------
 public List<Map<String,Object>> mappings(OperationWorkflow.Actor a,UUID deviceId){
  return scoped(a,"m36:read",()->rows("SELECT * FROM medicuria_operations.m36_mappings WHERE cell_id=? AND facility_id=? AND device_id=? "+
   "ORDER BY proposed_at DESC,mapping_id",a.cell(),a.facility(),deviceId));
 }
 /** Proposes what a device's own code means here: which observation, in which unit. Needs m36:map_propose. Values are never converted. */
 public Map<String,Object> proposeMapping(OperationWorkflow.Actor a,UUID deviceId,MappingReq r){
  if(r==null||deviceId==null)throw new WorkflowViolation("invalid_mapping");
  String src=code(r.sourceCode(),"invalid_mapping"),obs=code(r.observationCode(),"invalid_mapping");
  if(r.unit()==null||!r.unit().matches(UNIT))throw new WorkflowViolation("invalid_mapping");
  return scoped(a,"m36:map_propose",()->{
   UUID prior=begin(a,r.commandId(),hash("map",deviceId.toString(),src,obs,r.unit()));
   String q="SELECT * FROM medicuria_operations.m36_mappings WHERE cell_id=? AND facility_id=? AND mapping_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var dev=one("SELECT state FROM medicuria_operations.m36_devices WHERE cell_id=? AND facility_id=? AND device_id=?",
    a.cell(),a.facility(),deviceId);
   if("RETIRED".equals(dev.get("state")))throw new WorkflowViolation("invalid_state_transition");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_mappings(mapping_id,cell_id,facility_id,device_id,source_code,observation_code,unit,proposed_by) "+
    "VALUES(?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),deviceId,src,obs,r.unit(),a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"MAPPING",id,"PROPOSE",null,"PENDING","m36.mapping.proposed",Map.of("deviceId",deviceId.toString()));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 public Map<String,Object> decideMapping(OperationWorkflow.Actor a,UUID id,DecisionReq r){
  return decide(a,"m36:map_decide","m36_mappings","mapping_id","MAPPING",id,r,
   "UPDATE medicuria_operations.m36_mappings o SET decision='RETIRED' FROM medicuria_operations.m36_mappings n "+
   "WHERE n.cell_id=? AND n.facility_id=? AND n.mapping_id=? AND o.cell_id=n.cell_id AND o.facility_id=n.facility_id "+
   "AND o.device_id=n.device_id AND o.source_code=n.source_code AND o.decision='APPROVED'");
 }
 // ---------- patient-device association ----------
 public List<Map<String,Object>> associations(OperationWorkflow.Actor a,UUID deviceId,int limit){
  int n=limit(limit);
  return scoped(a,"m36:read",()->rows("SELECT * FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? "+
   "AND (?::uuid IS NULL OR device_id=?) ORDER BY starts_at DESC,association_id LIMIT ?",a.cell(),a.facility(),deviceId,deviceId,n));
 }
 /**
  * Ties an ACTIVE device to one patient from a moment on. Needs m36:associate. It waits for a second person ({@link #associationAction}) and is
  * refused when it overlaps another: a reading must never belong to two patients.
  */
 public Map<String,Object> associate(OperationWorkflow.Actor a,AssociationReq r){
  if(r==null||r.deviceId()==null||r.patientRef()==null||r.startsAt()==null)throw new WorkflowViolation("invalid_association");
  String loc=code(r.locationRef(),"invalid_association");
  if(r.startsAt().isAfter(Instant.now().plusSeconds(300)))throw new WorkflowViolation("invalid_association");
  return scoped(a,"m36:associate",()->{
   UUID prior=begin(a,r.commandId(),hash("assoc",r.deviceId().toString(),r.patientRef().toString(),loc,r.startsAt().toString()));
   String q="SELECT * FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? AND association_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var dev=one("SELECT state FROM medicuria_operations.m36_devices WHERE cell_id=? AND facility_id=? AND device_id=?",
    a.cell(),a.facility(),r.deviceId());
   if(!"ACTIVE".equals(dev.get("state")))throw new WorkflowViolation("device_not_active");
   Integer open=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? AND device_id=? "+
    "AND (state IN('PENDING_VERIFICATION','ACTIVE') OR (state='ENDED' AND ends_at>?))",Integer.class,a.cell(),a.facility(),r.deviceId(),ts(r.startsAt()));
   if(open!=null&&open>0)throw new WorkflowViolation("association_overlap");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m36_associations(association_id,cell_id,facility_id,device_id,patient_ref,location_ref,starts_at,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),r.deviceId(),r.patientRef(),loc,ts(r.startsAt()),a.actor());
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"ASSOCIATION",id,"CREATE",null,"PENDING_VERIFICATION","m36.association.requested",
    Map.of("deviceId",r.deviceId().toString()));
   return one(q,a.cell(),a.facility(),id);
  });
 }
 /** VERIFY or REJECT by another person than the one who made the tie, unless the hospital chose otherwise (m36:verify), or END it (m36:associate). */
 public Map<String,Object> associationAction(OperationWorkflow.Actor a,UUID id,AssociationActionReq r){
  if(r==null||id==null||r.action()==null||!Set.of("VERIFY","REJECT","END").contains(r.action()))
   throw new WorkflowViolation("invalid_association_action");
  String perm=r.action().equals("END")?"m36:associate":"m36:verify";
  return scoped(a,perm,()->{
   UUID prior=begin(a,r.commandId(),hash("assocact",id.toString(),r.action()));
   String q="SELECT * FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? AND association_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var cur=one(q+" FOR UPDATE",a.cell(),a.facility(),id);
   String from=(String)cur.get("state");
   String to;
   boolean alone=!r.action().equals("END")&&a.actor().equals(cur.get("created_by"));
   if(r.action().equals("END")){
    if(!from.equals("ACTIVE"))throw new WorkflowViolation("invalid_state_transition");
    to="ENDED";
    jdbc.update("UPDATE medicuria_operations.m36_associations SET state='ENDED',ends_at=GREATEST(clock_timestamp(),starts_at),ended_by=? "+
     "WHERE cell_id=? AND facility_id=? AND association_id=?",a.actor(),a.cell(),a.facility(),id);
   }else{
    if(!from.equals("PENDING_VERIFICATION"))throw new WorkflowViolation("invalid_state_transition");
    if(alone&&!oneMay(a,"device_patient_link_needs_second_person"))throw new WorkflowViolation("maker_checker_denied");
    to=r.action().equals("VERIFY")?"ACTIVE":"REJECTED";
    jdbc.update("UPDATE medicuria_operations.m36_associations SET state=?,verified_by=?,verified_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND association_id=?",to,a.actor(),a.cell(),a.facility(),id);
   }
   finish(a,r.commandId(),id,1);
   audit(a,r.commandId(),"ASSOCIATION",id,r.action(),from,to,"m36.association."+to.toLowerCase(Locale.ROOT),
    Map.of("deviceId",String.valueOf(cur.get("device_id"))));
   if(alone)auditAlone(a,r.commandId(),"ASSOCIATION",id,from,to);
   return one(q,a.cell(),a.facility(),id);
  });
 }
 // ---------- readings: ingest and quarantine review ----------
 /**
  * Stores one reading. Needs m36:ingest. It is ACCEPTED for a patient only when every check of {@link M36Workflow#classify} passes; otherwise it
  * is kept as QUARANTINED with the reason and names no patient. The value is stored as sent, never converted or corrected.
  */
 public Map<String,Object> ingest(OperationWorkflow.Actor a,IngestReq r){
  if(r==null||r.deviceId()==null||r.value()==null||r.unit()==null||!r.unit().matches(UNIT)||r.deviceTime()==null||
     r.rawDigest()==null||!r.rawDigest().matches("[0-9a-f]{64}"))
   throw new WorkflowViolation("invalid_reading");
  String src=code(r.sourceCode(),"invalid_reading"),ref=code(r.rawRef(),"invalid_reading");
  final BigDecimal value;
  try{value=new BigDecimal(r.value().trim());}catch(RuntimeException e){throw new WorkflowViolation("invalid_reading_value");}
  if(value.abs().compareTo(new BigDecimal("99999999999999"))>0||value.scale()>6)throw new WorkflowViolation("invalid_reading_value");
  return scoped(a,"m36:ingest",()->{
   UUID prior=begin(a,r.commandId(),hash("ingest",r.deviceId().toString(),src,value.toPlainString(),r.unit(),
    r.deviceTime().toString(),ref,r.rawDigest()));
   String q="SELECT * FROM medicuria_operations.m36_readings WHERE cell_id=? AND facility_id=? AND reading_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var dev=one("SELECT * FROM medicuria_operations.m36_devices WHERE cell_id=? AND facility_id=? AND device_id=? FOR UPDATE",
    a.cell(),a.facility(),r.deviceId());
   if("RETIRED".equals(dev.get("state")))throw new WorkflowViolation("device_retired");
   // The same raw payload is never stored twice for a device (gateway redelivery): return the original outcome.
   // The digest is caller-supplied, so a match is only a redelivery when the content matches too; a differing reading is refused, never dropped.
   var dup=rows("SELECT reading_id,(source_code=? AND value_num=? AND unit=? AND raw_ref=? AND device_time=?) AS same_content "+
    "FROM medicuria_operations.m36_readings WHERE cell_id=? AND facility_id=? AND device_id=? AND raw_digest=?",
    src,value,r.unit(),ref,ts(r.deviceTime()),a.cell(),a.facility(),r.deviceId(),r.rawDigest());
   if(!dup.isEmpty()){
    if(!Boolean.TRUE.equals(dup.getFirst().get("same_content")))throw new WorkflowViolation("raw_digest_conflict");
    UUID existing=(UUID)dup.getFirst().get("reading_id");
    finish(a,r.commandId(),existing,1);
    return one(q,a.cell(),a.facility(),existing);
   }
   var model=one("SELECT decision FROM medicuria_operations.m36_device_models WHERE cell_id=? AND facility_id=? AND model_id=?",
    a.cell(),a.facility(),dev.get("model_id"));
   boolean usable="ACTIVE".equals(dev.get("state"))&&"APPROVED".equals(model.get("decision"));
   var map=rows("SELECT observation_code,unit FROM medicuria_operations.m36_mappings WHERE cell_id=? AND facility_id=? AND device_id=? "+
    "AND source_code=? AND decision='APPROVED'",a.cell(),a.facility(),r.deviceId(),src);
   var pol=approvedPolicy(a);
   long skew=Duration.between(r.deviceTime(),Instant.now()).getSeconds();
   var assoc=rows("SELECT association_id,patient_ref FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? AND device_id=? "+
    "AND state IN('ACTIVE','ENDED') AND verified_by IS NOT NULL AND starts_at<=? AND (ends_at IS NULL OR ends_at>=?)",
    a.cell(),a.facility(),r.deviceId(),ts(r.deviceTime()),ts(r.deviceTime()));
   var cls=M36Workflow.classify(usable,!map.isEmpty(),!map.isEmpty()&&r.unit().equals(map.getFirst().get("unit")),
    pol==null?null:((Number)pol.get("max_clock_skew_seconds")).intValue(),skew,assoc.size());
   UUID id=UUID.randomUUID();
   boolean ok="ACCEPTED".equals(cls.status());
   UUID assocId=ok?(UUID)assoc.getFirst().get("association_id"):null;
   String obs=map.isEmpty()?null:(String)map.getFirst().get("observation_code");
   jdbc.update("INSERT INTO medicuria_operations.m36_readings(reading_id,cell_id,facility_id,device_id,association_id,source_code,observation_code,"+
    "value_num,unit,raw_ref,raw_digest,device_time,clock_skew_seconds,status,quarantine_reason,ingested_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.deviceId(),assocId,src,obs,value,r.unit(),ref,r.rawDigest(),ts(r.deviceTime()),
    (int)Math.max(Integer.MIN_VALUE,Math.min(Integer.MAX_VALUE,skew)),cls.status(),cls.reason(),a.actor());
   jdbc.update("UPDATE medicuria_operations.m36_devices SET last_seen_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND device_id=?",
    a.cell(),a.facility(),r.deviceId());
   finish(a,r.commandId(),id,1);
   Map<String,Object> payload=new LinkedHashMap<>();
   payload.put("deviceId",r.deviceId().toString());payload.put("status",cls.status());
   if(ok){
    payload.put("associationId",assocId.toString());payload.put("patientRef",assoc.getFirst().get("patient_ref").toString());
    payload.put("observationCode",obs);payload.put("unit",r.unit());payload.put("value",value.toPlainString());
    payload.put("deviceTime",r.deviceTime().toString());
   }else payload.put("reason",cls.reason());
   audit(a,r.commandId(),"READING",id,"INGEST",null,cls.status(),ok?"m36.reading.accepted":"m36.reading.quarantined",payload);
   return one(q,a.cell(),a.facility(),id);
  });
 }
 /** Readings, newest first, by status and device. Needs m36:read. */
 public List<Map<String,Object>> readings(OperationWorkflow.Actor a,String status,UUID deviceId,int limit){
  int n=limit(limit);
  if(status!=null&&!Set.of("ACCEPTED","QUARANTINED","RELEASED","REJECTED").contains(status))throw new WorkflowViolation("invalid_filter");
  return scoped(a,"m36:read",()->rows("SELECT * FROM medicuria_operations.m36_readings WHERE cell_id=? AND facility_id=? "+
   "AND (?::text IS NULL OR status=?) AND (?::uuid IS NULL OR device_id=?) ORDER BY received_at DESC,reading_id LIMIT ?",
   a.cell(),a.facility(),status,status,deviceId,deviceId,n));
 }
 /**
  * Releases or rejects a quarantined reading. Needs m36:review; not the one who sent it, unless the hospital chose otherwise. Releasing needs a verified tie between device and
  * patient that covers the time of the reading; some reasons can never be released.
  */
 public Map<String,Object> review(OperationWorkflow.Actor a,UUID id,ReviewReq r){
  if(r==null||id==null||r.decision()==null||!Set.of("RELEASE","REJECT").contains(r.decision()))throw new WorkflowViolation("invalid_review");
  String note=code(r.noteCode(),"invalid_review");
  return scoped(a,"m36:review",()->{
   UUID prior=begin(a,r.commandId(),hash("review",id.toString(),r.decision(),String.valueOf(r.associationId()),note));
   String q="SELECT * FROM medicuria_operations.m36_readings WHERE cell_id=? AND facility_id=? AND reading_id=?";
   if(prior!=null)return one(q,a.cell(),a.facility(),prior);
   var cur=one(q+" FOR UPDATE",a.cell(),a.facility(),id);
   if(!"QUARANTINED".equals(cur.get("status")))throw new WorkflowViolation("invalid_state_transition");
   boolean alone=a.actor().equals(cur.get("ingested_by"));
   if(alone&&!oneMay(a,"device_reading_needs_second_person"))throw new WorkflowViolation("reviewer_must_be_independent");
   String reason=(String)cur.get("quarantine_reason");
   boolean release=r.decision().equals("RELEASE");
   Object assocId=cur.get("association_id");
   String patient=null;
   if(release){
    if(!M36Workflow.releasable(reason))throw new WorkflowViolation("reading_reason_not_releasable");
    assocId=r.associationId();
    if(assocId==null)throw new WorkflowViolation("verified_association_required");
    Timestamp dt=ts((Instant)cur.get("device_time"));
    var as=rows("SELECT patient_ref FROM medicuria_operations.m36_associations WHERE cell_id=? AND facility_id=? AND association_id=? "+
     "AND device_id=? AND state IN('ACTIVE','ENDED') AND verified_by IS NOT NULL AND starts_at<=? AND (ends_at IS NULL OR ends_at>=?)",
     a.cell(),a.facility(),assocId,cur.get("device_id"),dt,dt);
    if(as.isEmpty())throw new WorkflowViolation("verified_association_required");
    patient=as.getFirst().get("patient_ref").toString();
    if(cur.get("observation_code")==null)throw new WorkflowViolation("approved_mapping_required");
   }
   String to=release?"RELEASED":"REJECTED";
   jdbc.update("UPDATE medicuria_operations.m36_readings SET status=?,association_id=?,reviewed_by=?,reviewed_at=clock_timestamp(),"+
    "review_note_code=? WHERE cell_id=? AND facility_id=? AND reading_id=?",to,assocId,a.actor(),note,a.cell(),a.facility(),id);
   finish(a,r.commandId(),id,1);
   Map<String,Object> payload=new LinkedHashMap<>();
   payload.put("deviceId",String.valueOf(cur.get("device_id")));payload.put("status",to);payload.put("reason",reason);
   if(release){
    payload.put("associationId",String.valueOf(assocId));payload.put("patientRef",patient);
    payload.put("observationCode",String.valueOf(cur.get("observation_code")));payload.put("unit",String.valueOf(cur.get("unit")));
    payload.put("value",String.valueOf(cur.get("value_num")));payload.put("deviceTime",String.valueOf(cur.get("device_time")));
   }
   audit(a,r.commandId(),"READING",id,r.decision(),"QUARANTINED",to,release?"m36.reading.released":"m36.reading.rejected",payload);
   if(alone)auditAlone(a,r.commandId(),"READING",id,"QUARANTINED",to);
   return one(q,a.cell(),a.facility(),id);
  });
 }
 // ---------- audit ----------
 public List<Map<String,Object>> audit(OperationWorkflow.Actor a,UUID entityId,int limit){
  int n=limit(limit);
  return scoped(a,"m36:audit",()->rows("SELECT event_id,entity_type,entity_id,action,from_state,to_state,actor_id,occurred_at "+
   "FROM medicuria_operations.m36_audit_events WHERE cell_id=? AND facility_id=? AND entity_id=? ORDER BY occurred_at DESC,event_id LIMIT ?",
   a.cell(),a.facility(),entityId,n));
 }
}
