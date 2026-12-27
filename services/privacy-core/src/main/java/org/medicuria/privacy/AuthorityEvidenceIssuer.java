package org.medicuria.privacy;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Two-person issuer of independent authority evidence, through a dedicated database login that the runtime cannot use.
 * One person records a claim (the evidence row without its id and approver), a different person issues it, unless the hospital chose otherwise (V013). Issuing writes the evidence row,
 * signs it with the key from the secret store, and writes the audit and outbox rows, all in one transaction. The database refuses an issuer-login
 * insert that does not match a pending request of another person. Revocation is the only later change.
 * The accepted issuers and the longest validity are facility settings that need a proposer and a different approver. Until both are approved,
 * nothing is issued. Issuance attests that two authorized people reviewed an external reference; it does not inspect the external artifact.
 * Same engine in referrals-core (M16), privacy-core (M32) and operations-core (M27); each service has its own copy because each image builds alone.
 */
public final class AuthorityEvidenceIssuer {
 public record Who(UUID id,UUID cell,UUID facility,Set<String> permissions){
  public Who{Objects.requireNonNull(id);Objects.requireNonNull(cell);Objects.requireNonNull(facility);permissions=Set.copyOf(permissions);}
 }
 /** A validated claim. {@code columns} are evidence-table columns with JSON values; every key of the module is present. */
 public record Claim(String kind,UUID subject,String issuer,Instant validFrom,Instant validUntil,Map<String,Object> columns){}
 /** Validates a claim inside the issuer transaction, against current database state. Throws {@link #refuse(String)}. */
 public interface Claims{Claim build(JdbcTemplate jdbc,Who who,Map<String,Object> claim);}
 public interface Audit{void write(JdbcTemplate jdbc,Who who,UUID aggregate,String action,UUID command,String digest,Map<String,Object> claim);}
 public interface Database{JdbcTemplate jdbc();<T> T scoped(Who who,Supplier<T> work);}
 public record Spec(String module,String schema,String evidenceTable,String approverColumn,String requestsTable,String settingsTable,
                    Claims claims,Audit audit){}
 public record Decision(String decision,String reason,UUID commandId){}
 public record Proposal(Object value,String reason,UUID commandId){}

 public static final String CODE="[A-Za-z0-9_.:/-]{1,120}";
 /** Security ceilings on what a facility may choose; not hospital choices. */
 static final int VALIDITY_CEILING=3650,ISSUER_CEILING=50;
 private static final String COLUMNS="request_id,kind,subject_ref,claim::text AS claim,claim_sha256,requested_by,requested_at,state,decided_by,"+
  "decided_at,decision_reason,proof_id,signature_key_id,signature,revoked_by,revoked_at,revocation_reason";

 private final Spec spec;private final Database db;private final EvidenceSigner signer;private final JsonMapper json;
 public AuthorityEvidenceIssuer(Spec spec,Database db,EvidenceSigner signer,JsonMapper json){
  this.spec=Objects.requireNonNull(spec);this.db=Objects.requireNonNull(db);this.signer=signer;this.json=Objects.requireNonNull(json);
 }
 public static RuntimeException refuse(String code){return new Rules.Problem(code);}

 /** A transaction on the dedicated issuer login, with the role checked and the cell and facility set. No source: every call is refused. */
 public static Database database(DataSource source,String role){
  if(source==null)return new Database(){
   public JdbcTemplate jdbc(){throw refuse("evidence_issuer_not_configured");}
   public <T> T scoped(Who who,Supplier<T> work){throw refuse("evidence_issuer_not_configured");}
  };
  JdbcTemplate jdbc=new JdbcTemplate(source);
  TransactionTemplate tx=new TransactionTemplate(new DataSourceTransactionManager(source));
  return new Database(){
   public JdbcTemplate jdbc(){return jdbc;}
   public <T> T scoped(Who who,Supplier<T> work){
    return Objects.requireNonNull(tx.execute(s->{
     Boolean safe=jdbc.queryForObject("SELECT current_user=? AND rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls "+
      "AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user",Boolean.class,role);
     if(!Boolean.TRUE.equals(safe))throw refuse("db_role_denied");
     jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,who.cell().toString());
     jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,who.facility().toString());
     return work.get();
    }));
   }
  };
 }

 static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private String table(String name){return spec.schema()+"."+name;}
 /** The hospital lets one person do both steps of this rule. The issuer login reads it (R004); the triggers read the same one. */
 private boolean oneMay(Who who,String rule){return PersonRules.oneMay(db.jdbc(),who.cell(),who.facility(),rule);}
 private String permission(String verb){return spec.module().toLowerCase(Locale.ROOT)+":evidence_"+verb;}
 private void require(Who who,String verb){if(!who.permissions().contains(permission(verb)))throw refuse("permission_denied");}
 private String canonical(Map<String,Object> columns){return json.writeValueAsString(new TreeMap<>(columns));}
 @SuppressWarnings("unchecked")
 private Map<String,Object> decode(String text){return json.readValue(text,Map.class);}
 private static String reason(String text,boolean required){
  String r=text==null?null:text.strip();
  if(r!=null&&r.isEmpty())r=null;
  if(required&&r==null)throw refuse("evidence_reason_required");
  if(r!=null&&(r.length()>500||r.chars().anyMatch(c->c<32)))throw refuse("invalid_evidence_request");
  return r;
 }

 // Settings ---------------------------------------------------------------------------------------------------------------------------
 private Object approved(String key){
  var rows=db.jdbc().queryForList("SELECT value::text FROM "+table(spec.settingsTable())+" WHERE setting_key=? AND state='APPROVED' "+
   "ORDER BY version DESC LIMIT 1",String.class,key);
  return rows.isEmpty()?null:json.readValue(rows.getFirst(),Object.class);
 }
 /** The allowed values: "issuers" is a list of different codes, "max_validity_days" a whole number. Both have an upper limit that no setting can pass. */
 static Object checkSetting(String key,Object value){
  switch(key){
   case "issuers"->{
    if(!(value instanceof List<?> list)||list.isEmpty()||list.size()>ISSUER_CEILING||new HashSet<>(list).size()!=list.size())
     throw refuse("invalid_setting_value");
    for(Object o:list)if(!(o instanceof String s)||!s.matches(CODE))throw refuse("invalid_setting_value");
    return List.copyOf(list);
   }
   case "max_validity_days"->{
    if(!(value instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue())||n.longValue()<1||n.longValue()>VALIDITY_CEILING)
     throw refuse("invalid_setting_value");
    return n.longValue();
   }
   default->throw refuse("not_found");
  }
 }
 /** Validates a claim, then the facility's approved issuer list and validity ceiling. Refuses while either setting is unapproved. */
 private Claim checked(Who who,Map<String,Object> raw){
  Claim c;
  try{c=spec.claims().build(db.jdbc(),who,raw);}
  catch(ClassCastException|IllegalArgumentException|NullPointerException|java.time.format.DateTimeParseException e){throw refuse("invalid_evidence_request");}
  if(c.issuer()==null||!c.issuer().matches(CODE)||c.validFrom()==null||c.validUntil()==null
     ||!c.validUntil().isAfter(c.validFrom())||!c.validUntil().isAfter(Instant.now()))throw refuse("invalid_evidence_request");
  Object issuers=approved("issuers"),longest=approved("max_validity_days");
  if(issuers==null||longest==null)throw refuse("evidence_settings_not_approved");
  if(!((List<?>)issuers).contains(c.issuer()))throw refuse("evidence_issuer_not_accepted");
  if(Duration.between(c.validFrom(),c.validUntil()).compareTo(Duration.ofDays(((Number)longest).longValue()))>0)
   throw refuse("evidence_validity_too_long");
  return c;
 }

 /** The rules for issuing proofs: the value in force and the open proposal of each. For people who may configure, request or issue. */
 public Map<String,Object> settings(Who who){
  if(!who.permissions().contains(permission("configure"))&&!who.permissions().contains(permission("request"))
     &&!who.permissions().contains(permission("issue")))throw refuse("permission_denied");
  return db.scoped(who,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(String key:List.of("issuers","max_validity_days")){
    Map<String,Object> m=new LinkedHashMap<>();m.put("key",key);
    var active=db.jdbc().queryForList("SELECT version,value::text AS value,proposed_by,decided_by,decided_at FROM "+table(spec.settingsTable())+
     " WHERE setting_key=? AND state='APPROVED' ORDER BY version DESC LIMIT 1",key);
    var open=db.jdbc().queryForList("SELECT version,value::text AS value,reason,proposed_by,proposed_at FROM "+table(spec.settingsTable())+
     " WHERE setting_key=? AND state='PROPOSED'",key);
    m.put("approved",active.isEmpty()?null:withValue(active.getFirst()));
    m.put("proposal",open.isEmpty()?null:withValue(open.getFirst()));
    out.add(m);
   }
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("module",spec.module());m.put("settings",out);m.put("canPropose",who.permissions().contains(permission("configure")));
   return m;
  });
 }
 private Map<String,Object> withValue(Map<String,Object> row){
  Map<String,Object> m=new LinkedHashMap<>(row);m.put("value",json.readValue((String)row.get("value"),Object.class));return m;
 }
 /**
  * Proposes a new rule, with a reason. Needs the "configure" right. The lock lets one proposal through at a time, so there is never a second open one
  * for the same rule.
  */
 public Map<String,Object> propose(Who who,String key,Proposal p){
  require(who,"configure");
  if(p==null||p.commandId()==null)throw refuse("idempotency_key_required");
  Object value=checkSetting(key,p.value());
  String why=reason(p.reason(),true);
  if(why.length()<5||why.length()>300)throw refuse("invalid_setting_value");
  String encoded=json.writeValueAsString(value);
  return db.scoped(who,()->{
   db.jdbc().queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,32))::text",spec.module()+"|evidence-settings|"+who.cell()+"|"+who.facility());
   var prior=db.jdbc().queryForList("SELECT setting_key,value::text AS value,reason FROM "+table(spec.settingsTable())+
    " WHERE proposed_by=? AND propose_command=?",who.id(),p.commandId());
   if(!prior.isEmpty()){
    var r=prior.getFirst();
    if(!key.equals(r.get("setting_key"))||!why.equals(r.get("reason"))||!json.readTree((String)r.get("value")).equals(json.readTree(encoded)))
     throw refuse("idempotency_collision");
    return settings(who);
   }
   Long open=db.jdbc().queryForObject("SELECT count(*) FROM "+table(spec.settingsTable())+" WHERE setting_key=? AND state='PROPOSED'",Long.class,key);
   if(open!=null&&open>0)throw refuse("setting_proposal_open");
   Long next=db.jdbc().queryForObject("SELECT coalesce(max(version),0)+1 FROM "+table(spec.settingsTable())+" WHERE setting_key=?",Long.class,key);
   db.jdbc().update("INSERT INTO "+table(spec.settingsTable())+"(cell_id,facility_id,setting_key,version,value,reason,proposed_by,propose_command) "+
    "VALUES(?,?,?,?,?::jsonb,?,?,?)",who.cell(),who.facility(),key,next,encoded,why,who.id(),p.commandId());
   spec.audit().write(db.jdbc(),who,settingAggregate(who,key),"EVIDENCE_SETTING_PROPOSED",p.commandId(),sha(key+"|"+next+"|"+encoded),Map.of());
   return settings(who);
  });
 }
 private UUID settingAggregate(Who who,String key){
  return UUID.nameUUIDFromBytes((spec.module()+"|"+who.cell()+"|"+who.facility()+"|"+key).getBytes(StandardCharsets.UTF_8));
 }
 /**
  * Approves or rejects a proposed rule. Needs the "configure" right and, unless the hospital chose otherwise, not the person who proposed it. The same decision sent again gets the same
  * answer.
  */
 public Map<String,Object> decideSetting(Who who,String key,long version,Decision d){
  require(who,"configure");
  if(d==null||d.commandId()==null)throw refuse("idempotency_key_required");
  boolean approve="APPROVE".equals(d.decision());
  if(!approve&&!"REJECT".equals(d.decision()))throw refuse("invalid_setting_value");
  checkSettingKey(key);
  return db.scoped(who,()->{
   var rows=db.jdbc().queryForList("SELECT state,proposed_by,decided_by,decide_command FROM "+table(spec.settingsTable())+
    " WHERE setting_key=? AND version=? FOR UPDATE",key,version);
   if(rows.size()!=1)throw refuse("not_found");
   var r=rows.getFirst();
   boolean alone=who.id().equals(r.get("proposed_by"));
   if(alone&&!oneMay(who,PersonRules.EVIDENCE_RULES))throw refuse("independent_checker_required");
   if(!"PROPOSED".equals(r.get("state"))){
    if(d.commandId().equals(r.get("decide_command"))&&who.id().equals(r.get("decided_by"))&&(approve?"APPROVED":"REJECTED").equals(r.get("state")))
     return settings(who);
    throw refuse("setting_already_decided");
   }
   db.jdbc().update("UPDATE "+table(spec.settingsTable())+" SET state=?,decided_by=?,decide_command=?,decided_at=clock_timestamp() "+
    "WHERE setting_key=? AND version=?",approve?"APPROVED":"REJECTED",who.id(),d.commandId(),key,version);
   spec.audit().write(db.jdbc(),who,settingAggregate(who,key),approve?"EVIDENCE_SETTING_APPROVED":"EVIDENCE_SETTING_REJECTED",d.commandId(),
    sha(key+"|"+version+"|"+approve),Map.of());
   if(alone)spec.audit().write(db.jdbc(),who,settingAggregate(who,key),"EVIDENCE_RULE_DECIDED_WITHOUT_SECOND_PERSON",d.commandId(),sha(key+"|"+version+"|alone"),Map.of());
   return settings(who);
  });
 }
 private static void checkSettingKey(String key){if(!"issuers".equals(key)&&!"max_validity_days".equals(key))throw refuse("not_found");}

 // Requests ---------------------------------------------------------------------------------------------------------------------------
 private Map<String,Object> row(UUID id){
  Map<String,Object> m=new LinkedHashMap<>(db.jdbc().queryForMap("SELECT "+COLUMNS+" FROM "+table(spec.requestsTable())+" WHERE request_id=?",id));
  m.put("claim",decode((String)m.get("claim")));
  return m;
 }
 /** The last 50 requests, all or of one state. For people who may request or issue. */
 public List<Map<String,Object>> list(Who who,String state){
  if(!who.permissions().contains(permission("request"))&&!who.permissions().contains(permission("issue")))throw refuse("permission_denied");
  if(state!=null&&!Set.of("PENDING","ISSUED","REJECTED","REVOKED").contains(state))throw refuse("invalid_evidence_request");
  return db.scoped(who,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:db.jdbc().queryForList("SELECT "+COLUMNS+" FROM "+table(spec.requestsTable())+" WHERE (?::text IS NULL OR state=?) "+
     "ORDER BY requested_at DESC,request_id LIMIT 50",state,state)){
    Map<String,Object> m=new LinkedHashMap<>(r);m.put("claim",decode((String)r.get("claim")));out.add(m);
   }
   return out;
  });
 }
 /** Asks for a proof. Needs the "request" right. The claim is checked and stored in a fixed form with its fingerprint; nothing is issued yet. */
 public Map<String,Object> request(Who who,Map<String,Object> claim,UUID command){
  require(who,"request");
  if(command==null)throw refuse("idempotency_key_required");
  if(claim==null)throw refuse("invalid_evidence_request");
  return db.scoped(who,()->{
   Claim c=checked(who,claim);
   String text=canonical(c.columns()),digest=sha(text);
   UUID id=UUID.randomUUID();
   int inserted=db.jdbc().update("INSERT INTO "+table(spec.requestsTable())+"(request_id,cell_id,facility_id,kind,subject_ref,claim,claim_sha256,"+
    "requested_by,request_command) VALUES(?,?,?,?,?,?::jsonb,?,?,?) ON CONFLICT (cell_id,facility_id,requested_by,request_command) DO NOTHING",
    id,who.cell(),who.facility(),c.kind(),c.subject(),text,digest,who.id(),command);
   if(inserted==0){
    var prior=db.jdbc().queryForList("SELECT request_id,claim_sha256 FROM "+table(spec.requestsTable())+" WHERE requested_by=? AND request_command=?",
     who.id(),command);
    if(prior.size()!=1||!digest.equals(prior.getFirst().get("claim_sha256")))throw refuse("idempotency_collision");
    return row((UUID)prior.getFirst().get("request_id"));
   }
   spec.audit().write(db.jdbc(),who,id,"EVIDENCE_REQUESTED",command,digest,c.columns());
   return row(id);
  });
 }
 private Map<String,Object> locked(UUID id){
  var rows=db.jdbc().queryForList("SELECT request_id,claim::text AS claim,claim_sha256,requested_by,state,decided_by,decision_command,proof_id,"+
   "revoked_by,revoke_command FROM "+table(spec.requestsTable())+" WHERE request_id=? FOR UPDATE",id);
  if(rows.size()!=1)throw refuse("not_found");
  return rows.getFirst();
 }
 /**
  * Issues or refuses a requested proof. Needs the "issue" right and, unless the hospital chose otherwise, not the person who asked. The claim is checked again and must still have the same
  * fingerprint, then the proof is written, signed and audited in one transaction. Without a signing key nothing can be issued.
  */
 public Map<String,Object> decide(Who who,UUID requestId,Decision d){
  require(who,"issue");
  if(d==null||d.commandId()==null)throw refuse("idempotency_key_required");
  boolean issue="ISSUE".equals(d.decision());
  if(!issue&&!"REJECT".equals(d.decision()))throw refuse("invalid_evidence_request");
  String why=reason(d.reason(),!issue);
  if(issue&&signer==null)throw refuse("evidence_signing_not_configured");
  return db.scoped(who,()->{
   var r=locked(requestId);
   boolean alone=who.id().equals(r.get("requested_by"));
   if(alone&&!oneMay(who,PersonRules.EVIDENCE))throw refuse("independent_checker_required");
   if(!"PENDING".equals(r.get("state"))){
    if(d.commandId().equals(r.get("decision_command"))&&who.id().equals(r.get("decided_by"))
       &&(issue?Set.of("ISSUED","REVOKED"):Set.of("REJECTED")).contains(r.get("state")))return row(requestId);
    throw refuse("evidence_request_already_decided");
   }
   if(!issue){
    db.jdbc().update("UPDATE "+table(spec.requestsTable())+" SET state='REJECTED',decided_by=?,decision_command=?,decided_at=clock_timestamp(),"+
     "decision_reason=? WHERE request_id=?",who.id(),d.commandId(),why,requestId);
    spec.audit().write(db.jdbc(),who,requestId,"EVIDENCE_REJECTED",d.commandId(),sha(requestId+"|REJECTED|"+why),decode((String)r.get("claim")));
    if(alone)spec.audit().write(db.jdbc(),who,requestId,"EVIDENCE_DECIDED_WITHOUT_SECOND_PERSON",d.commandId(),sha(requestId+"|alone"),Map.of());
    return row(requestId);
   }
   Claim c=checked(who,decode((String)r.get("claim")));
   String digest=(String)r.get("claim_sha256");
   if(!sha(canonical(c.columns())).equals(digest))throw refuse("evidence_claim_changed");
   UUID proof=UUID.randomUUID();
   Map<String,Object> full=new TreeMap<>(c.columns());
   full.put("proof_id",proof.toString());full.put("cell_id",who.cell().toString());full.put("facility_id",who.facility().toString());
   full.put(spec.approverColumn(),who.id().toString());
   for(String column:full.keySet())if(!column.matches("[a-z][a-z0-9_]{1,40}"))throw new IllegalStateException("evidence_column_invalid");
   String columns=String.join(",",full.keySet());
   db.jdbc().queryForObject("SELECT set_config('medicuria.evidence_request',?,true)",String.class,requestId.toString());
   db.jdbc().update("INSERT INTO "+table(spec.evidenceTable())+"("+columns+") SELECT "+columns+" FROM jsonb_populate_record(NULL::"+
    table(spec.evidenceTable())+",?::jsonb)",json.writeValueAsString(full));
   EvidenceSigner.Signed signed=signer.sign(EvidenceSigner.text(spec.module(),requestId,proof,who.cell(),who.facility(),who.id(),digest));
   db.jdbc().update("UPDATE "+table(spec.requestsTable())+" SET state='ISSUED',decided_by=?,decision_command=?,decided_at=clock_timestamp(),"+
    "decision_reason=?,proof_id=?,signature_key_id=?,signature=? WHERE request_id=?",
    who.id(),d.commandId(),why,proof,signed.keyId(),signed.signature(),requestId);
   spec.audit().write(db.jdbc(),who,requestId,"EVIDENCE_ISSUED",d.commandId(),sha(signed.signature()),c.columns());
   if(alone)spec.audit().write(db.jdbc(),who,requestId,"EVIDENCE_DECIDED_WITHOUT_SECOND_PERSON",d.commandId(),sha(requestId+"|alone"),Map.of());
   return row(requestId);
  });
 }
 /** Withdraws issued evidence. Any holder of the issue permission may revoke, including the requester: revocation only removes authority. */
 public Map<String,Object> revoke(Who who,UUID requestId,Decision d){
  require(who,"issue");
  if(d==null||d.commandId()==null)throw refuse("idempotency_key_required");
  String why=reason(d.reason(),true);
  return db.scoped(who,()->{
   var r=locked(requestId);
   if("REVOKED".equals(r.get("state"))&&d.commandId().equals(r.get("revoke_command"))&&who.id().equals(r.get("revoked_by")))return row(requestId);
   if(!"ISSUED".equals(r.get("state")))throw refuse("evidence_not_issued");
   db.jdbc().update("UPDATE "+table(spec.evidenceTable())+" SET revoked_at=clock_timestamp() WHERE proof_id=? AND revoked_at IS NULL",r.get("proof_id"));
   db.jdbc().update("UPDATE "+table(spec.requestsTable())+" SET state='REVOKED',revoked_by=?,revoke_command=?,revoked_at=clock_timestamp(),"+
    "revocation_reason=? WHERE request_id=?",who.id(),d.commandId(),why,requestId);
   spec.audit().write(db.jdbc(),who,requestId,"EVIDENCE_REVOKED",d.commandId(),sha(requestId+"|REVOKED|"+why),decode((String)r.get("claim")));
   return row(requestId);
  });
 }

 // Claim helpers for the module specs --------------------------------------------------------------------------------------------------
 static String text(Map<String,Object> m,String key,String pattern){
  Object v=m.get(key);
  if(!(v instanceof String s)||!s.matches(pattern))throw refuse("invalid_evidence_request");
  return s;
 }
 static String optionalText(Map<String,Object> m,String key,String pattern){return m.get(key)==null?null:text(m,key,pattern);}
 static UUID uuid(Map<String,Object> m,String key){
  Object v=m.get(key);
  if(!(v instanceof String s))throw refuse("invalid_evidence_request");
  UUID u=UUID.fromString(s);
  if(!u.toString().equals(s))throw refuse("invalid_evidence_request");
  return u;
 }
 static UUID optionalUuid(Map<String,Object> m,String key){return m.get(key)==null?null:uuid(m,key);}
 static Instant instant(Map<String,Object> m,String key){
  Object v=m.get(key);
  if(!(v instanceof String s))throw refuse("invalid_evidence_request");
  return Instant.parse(s);
 }
 /** Refuses a key the module does not know. A missing optional key reads as null. */
 static void onlyKeys(Map<String,Object> m,Set<String> keys){
  if(!keys.containsAll(m.keySet()))throw refuse("invalid_evidence_request");
 }
}
