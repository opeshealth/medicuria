package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.time.LocalDate;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Two-person configuration of the exchange: connection, dataset switches, sharing policies, mappings, report routes and identity links. One person writes a
 * revision, another one decides it, and the earlier revision stays readable. Nothing is pre-filled or approved by the product.
 */
@Service
public class Governance {
 static final String S="medicuria_programmes.";
 private final Db db;private final SecretStore secrets;private final OhnClient ohn;private final String realAuthorization;
 public Governance(Db db,SecretStore secrets,OhnClient ohn,@Value("${medicuria.programmes.real-data-authorization}")String realAuthorization){this.db=db;this.secrets=secrets;this.ohn=ohn;this.realAuthorization=realAuthorization;}

 public record Decision(Long expectedVersion,Boolean approve,String reason){}
 private static long version(Map<String,Object> r){return ((Number)r.get("version")).longValue();}
 private static void at(Map<String,Object> row,Long expected){if(expected==null||version(row)!=expected)throw new Violation("stale_version");}
 private void other(Map<String,Object> row,String field,Actor a){FacilitySettings.otherPerson(a,row,field);SecondJobs.require(db,a);}
 private static String[] array(Collection<String> v){return v.toArray(String[]::new);}
 private static List<String> codes(List<String> v,String field,int max){
  if(v==null||v.isEmpty()||v.size()>max||new HashSet<>(v).size()!=v.size())throw new Violation("invalid_field",List.of(field));
  return v;
 }
 /** The next revision number. The lock keeps two drafts from getting the same one. */
 private int revision(String table,String where,Object... args){
  db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,40))::text",table+"|"+db.jdbc.queryForObject("SELECT current_setting('medicuria.facility')",String.class));
  return db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+table+" WHERE "+where,Integer.class,args);
 }
 /** Decides a DRAFT revision. An approval retires the revision that was in force, in the same transaction. */
 private Map<String,Object> decide(Actor a,UUID cmd,String table,String aggregate,UUID id,Decision d,java.util.function.Consumer<Map<String,Object>> checks,String same,String...sameKeys){
  Map<String,Object> row=db.one("SELECT * FROM "+S+table+" WHERE id=? FOR UPDATE",id);
  at(row,d.expectedVersion());
  if(!"DRAFT".equals(row.get("status")))throw new Violation("invalid_transition");
  other(row,"createdBy",a);
  boolean yes=need(d.approve(),"approve");
  String why=reason(d.reason());
  if(yes){
   checks.accept(row);
   Object[] args=Arrays.stream(sameKeys).map(row::get).toArray();
   for(var old:db.rows("SELECT id,version FROM "+S+table+" WHERE status='ACTIVE' AND "+same+" FOR UPDATE",args)){
    db.jdbc.update("UPDATE "+S+table+" SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,aggregate,(UUID)old.get("id"),"RETIRED","ACTIVE","RETIRED",version(old)+1,m("by",id.toString()));
   }
  }
  db.jdbc.update("UPDATE "+S+table+" SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"ACTIVE":"REJECTED",a.id(),id);
  db.audit(a,cmd,aggregate,id,yes?"ACTIVATED":"REJECTED","DRAFT",yes?"ACTIVE":"REJECTED",version(row)+1,m("reason",why));
  return db.one("SELECT * FROM "+S+table+" WHERE id=?",id);
 }
 /** Takes an active record out of use, with a reason. */
 private Reply retire(Actor a,UUID cmd,String table,String aggregate,UUID id,Decision d){
  return db.command(a,cmd,table+"_RETIRE|"+id,d,()->{
   Map<String,Object> row=db.one("SELECT * FROM "+S+table+" WHERE id=? FOR UPDATE",id);
   at(row,d.expectedVersion());
   if(!"ACTIVE".equals(row.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+table+" SET status='RETIRED',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,aggregate,id,"RETIRED","ACTIVE","RETIRED",version(row)+1,m("reason",reason(d.reason())));
   return new Reply(200,db.one("SELECT * FROM "+S+table+" WHERE id=?",id));
  });
 }

 // ---- X-F-P01 connection
 public record ConnectionRequest(String mode,String profile,String issuer,String baseUrl,String tokenUrl,String exchangeTokenUrl,String tokenAudience,Boolean privateNetworkApproved,String clientRef,UUID jurisdictionRef,UUID organizationRef,
  UUID ohnFacilityRef,UUID sourceSystemRef,String role,String purpose,String feedbackRole,String feedbackPurpose,UUID feedbackSubscriptionRef,String secretRef,String signingKeyRef,String peerKeyRef,
  String certificateRef,String authorityRef,Integer authorityEpoch,String gateEvidenceRef,List<String> datasetScope,String reason){}
 public record Step(Long expectedVersion){}

 /** A connection as the page shows it: whether each secret is set, never the secret. */
 private Map<String,Object> connectionView(Actor a,Map<String,Object> c){
  Map<String,Object> out=new LinkedHashMap<>(c);
  Map<String,Object> set=new LinkedHashMap<>();
  for(String k:List.of("secretRef","signingKeyRef","peerKeyRef","certificateRef"))set.put(k,secrets.isSet(a.facility(),(String)c.get(k)));
  out.put("secretsSet",set);
  out.put("certificate",certificate(a,(String)c.get("certificateRef")));
  return out;
 }
 /** The client certificate of a connection as staff need to see it: none, valid, about to expire (the facility's warning days), expired or unreadable. Call inside a scoped transaction. */
 Map<String,Object> certificate(Actor a,String ref){
  if(ref==null||!secrets.isSet(a.facility(),ref))return m("state","NONE","expiresAt",null,"daysLeft",null);
  java.time.Instant end;
  try{end=secrets.certificateExpiry(a.facility(),ref);}catch(Violation v){return m("state","UNREADABLE","expiresAt",null,"daysLeft",null);}
  long days=java.time.Duration.between(db.clock.instant(),end).toDays();
  boolean expired=!end.isAfter(db.clock.instant());
  return m("state",expired?"EXPIRED":days<=FacilitySettings.current(db).get("certificate_warning_days")?"EXPIRING":"VALID","expiresAt",end.toString(),"daysLeft",expired?0:days);
 }
 static Map<String,Object> active(Db db){var l=db.rows("SELECT * FROM "+S+"connections WHERE status='ACTIVE'");return l.isEmpty()?null:l.getFirst();}
 /** The connections to OHN and the state of each dataset. */
 public Map<String,Object> connections(Actor a){
  a.require(Perm.CONNECTION_READ);
  return db.scoped(a,()->{
   var all=db.rows("SELECT * FROM "+S+"connections ORDER BY revision DESC LIMIT 50").stream().map(c->connectionView(a,c)).toList();
   var active=all.stream().filter(c->"ACTIVE".equals(c.get("status"))).findFirst();
   Map<String,Map<String,Object>> sw=new HashMap<>();
   for(var r:db.rows("SELECT * FROM "+S+"dataset_switches"))sw.put((String)r.get("dataset"),r);
   var policies=new HashSet<>(db.jdbc.queryForList("SELECT dataset FROM "+S+"sharing_policies WHERE status='ACTIVE'",String.class));
   List<Map<String,Object>> datasets=new ArrayList<>();
   for(Dataset d:DATASETS.values()){
    var r=sw.get(d.code());
    datasets.add(m("dataset",d.code(),"direction",d.outbound()?"OUTBOUND":"INBOUND","state",r==null?"OFF":r.get("state"),"version",r==null?0:r.get("version"),
     "requestedBy",r==null?null:r.get("requestedBy"),"inScope",active.isPresent()&&((List<?>)active.get().get("datasetScope")).contains(d.code()),"policyActive",policies.contains(d.code())));
   }
   return m("state",active.isPresent()?"CONFIGURED":"NOT_CONFIGURED","realDataAuthorized",!realAuthorization.isBlank(),"revisions",all,"datasets",datasets);
  });
 }
 /** Drafts a connection to OHN. The addresses are checked, and secrets are given by name only. */
 public Reply createConnection(Actor a,UUID cmd,ConnectionRequest q){
  a.require(Perm.CONNECTION_COMMAND);
  oneOf(q.mode(),"mode","SYNTHETIC","REAL");oneOf(q.profile(),"profile","disabled","ohn_event","health_exchange_v1");
  boolean priv=Boolean.TRUE.equals(q.privateNetworkApproved());
  for(String[] u:new String[][]{{"baseUrl",q.baseUrl()},{"tokenUrl",q.tokenUrl()},{"exchangeTokenUrl",q.exchangeTokenUrl()}})
   if(u[1]!=null||!"exchangeTokenUrl".equals(u[0]))
   try{ohn.address(u[1],priv);}catch(Violation v){throw new Violation(v.code(),List.of(u[0]));}
  code(q.issuer(),"issuer");code(q.clientRef(),"clientRef");if((q.exchangeTokenUrl()==null)!=(q.tokenAudience()==null))throw new Violation("invalid_field",List.of("tokenAudience"));if(q.tokenAudience()!=null)code(q.tokenAudience(),"tokenAudience");code(q.authorityRef(),"authorityRef");
  need(q.jurisdictionRef(),"jurisdictionRef");need(q.organizationRef(),"organizationRef");need(q.ohnFacilityRef(),"ohnFacilityRef");need(q.sourceSystemRef(),"sourceSystemRef");
  if(!need(q.role(),"role").matches("[a-z][a-z0-9_]{1,63}"))throw new Violation("invalid_field",List.of("role"));
  if(!need(q.purpose(),"purpose").matches("[a-z][a-z0-9_]{1,127}"))throw new Violation("invalid_field",List.of("purpose"));
  if((q.feedbackRole()==null)!=(q.feedbackPurpose()==null)||(q.feedbackRole()==null)!=(q.feedbackSubscriptionRef()==null)
   ||q.feedbackRole()!=null&&!(q.feedbackRole().matches("[a-z][a-z0-9_]{1,63}")&&q.feedbackPurpose().matches("[a-z][a-z0-9_]{1,127}")))throw new Violation("invalid_field",List.of("feedbackRole"));
  for(String[] r:new String[][]{{"secretRef",need(q.secretRef(),"secretRef")},{"signingKeyRef",need(q.signingKeyRef(),"signingKeyRef")},{"peerKeyRef",q.peerKeyRef()},{"certificateRef",q.certificateRef()}})
   if(r[1]!=null&&!SECRET_REF.matcher(r[1]).matches())throw new Violation("invalid_field",List.of(r[0]));
  if(q.authorityEpoch()==null||q.authorityEpoch()<1)throw new Violation("invalid_field",List.of("authorityEpoch"));
  if(q.gateEvidenceRef()!=null)code(q.gateEvidenceRef(),"gateEvidenceRef");
  if("REAL".equals(q.mode())&&q.gateEvidenceRef()==null)throw new Violation("gate_evidence_required");
  codes(q.datasetScope(),"datasetScope",40).forEach(Domain::dataset);
  String why=reason(q.reason());
  return db.command(a,cmd,"CONNECTION_CREATE",q,()->{
   UUID id=UUID.randomUUID();int rev=revision("connections","true");
   Integer epoch=db.jdbc.queryForObject("SELECT coalesce(max(authority_epoch),0) FROM "+S+"connections WHERE status IN('ACTIVE','RETIRED')",Integer.class);
   if(q.authorityEpoch()<epoch)throw new Violation("authority_epoch_conflict");
   db.jdbc.update("INSERT INTO "+S+"connections(id,cell_id,facility_id,revision,status,mode,profile,issuer,base_url,token_url,exchange_token_url,token_audience,private_network_approved,client_ref,jurisdiction_ref,organization_ref,"+
    "ohn_facility_ref,source_system_ref,role,purpose,feedback_role,feedback_purpose,feedback_subscription_ref,secret_ref,signing_key_ref,peer_key_ref,certificate_ref,authority_ref,authority_epoch,"+
    "gate_evidence_ref,dataset_scope,created_by,reason) VALUES(?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),rev,q.mode(),q.profile(),q.issuer(),q.baseUrl(),q.tokenUrl(),q.exchangeTokenUrl(),q.tokenAudience(),priv,q.clientRef(),q.jurisdictionRef(),q.organizationRef(),q.ohnFacilityRef(),q.sourceSystemRef(),q.role(),q.purpose(),
    q.feedbackRole(),q.feedbackPurpose(),q.feedbackSubscriptionRef(),q.secretRef(),q.signingKeyRef(),q.peerKeyRef(),q.certificateRef(),q.authorityRef(),q.authorityEpoch(),q.gateEvidenceRef(),
    array(q.datasetScope()),a.id(),why);
   db.jdbc.update("INSERT INTO "+S+"worker_scopes VALUES(?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility());
   db.audit(a,cmd,"CONNECTION",id,"DRAFTED",null,"DRAFT",1,m("revision",rev,"mode",q.mode(),"profile",q.profile()));
   return new Reply(201,connectionView(a,db.one("SELECT * FROM "+S+"connections WHERE id=?",id)));
  });
 }
 /** Real network call to the configured address, outside any transaction. The result is stored on the draft. */
 public Reply handshake(Actor a,UUID cmd,UUID id,Step q){
  a.require(Perm.CONNECTION_COMMAND);
  var c=db.scoped(a,()->{var r=db.one("SELECT * FROM "+S+"connections WHERE id=?",id);at(r,q.expectedVersion());if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");return r;});
  long timeout=db.scoped(a,()->FacilitySettings.current(db).get("request_timeout_ms"));
  String code;
  try{code=ohn.handshake(a.facility(),c,timeout);}catch(Violation v){code=v.code();}
  String result=code;
  return db.command(a,cmd,"CONNECTION_HANDSHAKE|"+id,q,()->{
   at(db.one("SELECT version FROM "+S+"connections WHERE id=? FOR UPDATE",id),q.expectedVersion());
   String st="ok".equals(result)?"PASSED":"FAILED";
   db.jdbc.update("UPDATE "+S+"connections SET handshake_status=?,handshake_code=?,handshake_at=clock_timestamp(),version=version+1 WHERE id=? AND status='DRAFT'",st,result,id);
   db.audit(a,cmd,"CONNECTION",id,"HANDSHAKE","DRAFT",st,q.expectedVersion()+1,m("code",result));
   return new Reply(200,connectionView(a,db.one("SELECT * FROM "+S+"connections WHERE id=?",id)));
  });
 }
 /**
  * Another person activates or refuses a connection. It needs a passed test; real data also needs the authorisation of the installation and, unless
  * the hospital switched that off, a client certificate.
  */
 public Reply decideConnection(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONNECTION_APPROVE);
  return db.command(a,cmd,"CONNECTION_DECISION|"+id,d,()->new Reply(200,connectionView(a,decide(a,cmd,"connections","CONNECTION",id,d,c->{
   if("disabled".equals(c.get("profile")))throw new Violation("profile_disabled");
   if(!"PASSED".equals(c.get("handshakeStatus")))throw new Violation("handshake_required");
   if("REAL".equals(c.get("mode"))&&realAuthorization.isBlank())throw new Violation("real_data_not_authorized");
   String state=(String)certificate(a,(String)c.get("certificateRef")).get("state");
   // A token alone can be replayed from another machine; with the certificate it cannot. The hospital may switch the rule off in its settings.
   if("REAL".equals(c.get("mode"))&&"NONE".equals(state)&&FacilitySettings.current(db).get("require_client_certificate")==1)throw new Violation("client_certificate_required");
   if("EXPIRED".equals(state)||"UNREADABLE".equals(state))throw new Violation("EXPIRED".equals(state)?"certificate_expired":"certificate_invalid");
  },"true"))));
 }
 /** One person may stop the exchange at any time. Local work continues and messages wait. */
 public Reply stopConnection(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONNECTION_COMMAND);
  Reply r=retire(a,cmd,"connections","CONNECTION",id,d);
  return r;
 }

 public record SwitchRequest(String action,Long expectedVersion,String reason){}
 /** OFF to REQUESTED by one person, REQUESTED to ON by another. Turning off needs one person. */
 public Reply setSwitch(Actor a,UUID cmd,String dataset,SwitchRequest q){
  dataset(dataset);oneOf(q.action(),"action","REQUEST_ON","APPROVE_ON","OFF");
  if("APPROVE_ON".equals(q.action()))a.require(Perm.CONNECTION_APPROVE);else a.require(Perm.CONNECTION_COMMAND);
  String why=reason(q.reason());
  return db.command(a,cmd,"DATASET_SWITCH|"+dataset,q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,41))::text",a.facility()+"|"+dataset);
   var l=db.rows("SELECT * FROM "+S+"dataset_switches WHERE dataset=?",dataset);
   String from=l.isEmpty()?"OFF":(String)l.getFirst().get("state");
   long v=l.isEmpty()?0:version(l.getFirst());
   if(q.expectedVersion()==null||q.expectedVersion()!=v)throw new Violation("stale_version");
   String to=switch(q.action()){case "REQUEST_ON"->"REQUESTED";case "APPROVE_ON"->"ON";default->"OFF";};
   if(from.equals(to)||"REQUESTED".equals(to)&&!"OFF".equals(from)||"ON".equals(to)&&!"REQUESTED".equals(from))throw new Violation("invalid_transition");
   if(!"OFF".equals(to)){
    var c=active(db);
    if(c==null)throw new Violation("not_configured");
    if(!((List<?>)c.get("datasetScope")).contains(dataset))throw new Violation("dataset_out_of_scope");
    if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sharing_policies WHERE dataset=? AND status='ACTIVE'",Integer.class,dataset)==0)throw new Violation("policy_not_configured");
   }
   if("ON".equals(to))other(l.getFirst(),"requestedBy",a);
   if(l.isEmpty())db.jdbc.update("INSERT INTO "+S+"dataset_switches(cell_id,facility_id,dataset,state,requested_by,reason,version) VALUES(?,?,?,?,?,?,1)",a.cell(),a.facility(),dataset,to,a.id(),why);
   else db.jdbc.update("UPDATE "+S+"dataset_switches SET state=?,requested_by=CASE WHEN ?='ON' THEN requested_by ELSE ? END,approved_by=CASE WHEN ?='ON' THEN ?::uuid END,reason=?,updated_at=clock_timestamp(),version=version+1 WHERE dataset=?",
    to,to,a.id(),to,a.id(),why,dataset);
   db.audit(a,cmd,"DATASET_SWITCH",UUID.nameUUIDFromBytes((a.facility()+dataset).getBytes(java.nio.charset.StandardCharsets.UTF_8)),to,from,to,v+1,m("dataset",dataset,"reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"dataset_switches WHERE dataset=?",dataset));
  });
 }

 // ---- X-F-P02 sharing policy
 public record PolicyRequest(String dataset,String purpose,String basis,String legalBasis,String recipient,String dataClassification,List<String> fieldAllowlist,String retentionRef,String approvalRef,
  LocalDate effectiveFrom,LocalDate effectiveTo,String reason){}
 /** The data-sharing policies, and for each dataset which fields may or must be sent. */
 public Map<String,Object> policies(Actor a){
  a.require(Perm.POLICY_READ);
  List<Map<String,Object>> contracts=DATASETS.values().stream().map(d->m("dataset",d.code(),"direction",d.outbound()?"OUTBOUND":"INBOUND","required",new TreeSet<>(d.required()),"optional",new TreeSet<>(d.optional()))).toList();
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"sharing_policies ORDER BY dataset,revision DESC LIMIT 300"),"datasets",contracts));
 }
 /** Drafts which fields of a dataset may be shared, with whom and on what legal basis. All required fields must be in it and no unknown one. */
 public Reply createPolicy(Actor a,UUID cmd,PolicyRequest q){
  a.require(Perm.POLICY_COMMAND);
  Dataset d=dataset(q.dataset());
  code(q.purpose(),"purpose");oneOf(q.basis(),"basis","STATUTORY","CONSENT");code(q.legalBasis(),"legalBasis");code(q.recipient(),"recipient");
  if(!need(q.dataClassification(),"dataClassification").matches("[a-z][a-z0-9_]{1,63}"))throw new Violation("invalid_field",List.of("dataClassification"));
  code(q.retentionRef(),"retentionRef");code(q.approvalRef(),"approvalRef");need(q.effectiveFrom(),"effectiveFrom");
  if(q.effectiveTo()!=null&&!q.effectiveTo().isAfter(q.effectiveFrom()))throw new Violation("invalid_field",List.of("effectiveTo"));
  var allow=codes(q.fieldAllowlist(),"fieldAllowlist",60);
  if(!d.fields().containsAll(allow)||!allow.containsAll(d.required()))throw new Violation("invalid_field",List.of("fieldAllowlist"));
  String why=reason(q.reason());
  return db.command(a,cmd,"POLICY_CREATE",q,()->{
   UUID id=UUID.randomUUID();int rev=revision("sharing_policies","dataset=?",q.dataset());
   db.jdbc.update("INSERT INTO "+S+"sharing_policies(id,cell_id,facility_id,dataset,revision,status,purpose,basis,legal_basis,recipient,data_classification,field_allowlist,retention_ref,approval_ref,effective_from,effective_to,created_by,reason) "+
    "VALUES(?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),q.dataset(),rev,q.purpose(),q.basis(),q.legalBasis(),q.recipient(),q.dataClassification(),array(allow),q.retentionRef(),q.approvalRef(),
    q.effectiveFrom(),q.effectiveTo(),a.id(),why);
   db.audit(a,cmd,"SHARING_POLICY",id,"DRAFTED",null,"DRAFT",1,m("dataset",q.dataset(),"revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"sharing_policies WHERE id=?",id));
  });
 }
 public Reply decidePolicy(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.POLICY_APPROVE);
  return db.command(a,cmd,"POLICY_DECISION|"+id,d,()->new Reply(200,decide(a,cmd,"sharing_policies","SHARING_POLICY",id,d,r->{},"dataset=?","dataset")));
 }
 public Reply stopPolicy(Actor a,UUID cmd,UUID id,Decision d){a.require(Perm.POLICY_COMMAND);return retire(a,cmd,"sharing_policies","SHARING_POLICY",id,d);}

 // ---- X-F-P03 mappings
 public record Line(String source,String target){}
 public record MappingRequest(String dataset,String field,String sourceSystem,String targetSystem,LocalDate effectiveFrom,String approvalRef,List<Line> lines,String reason){}
 public record Fixture(Long expectedVersion,List<Line> known,List<String> unknown){}
 public Map<String,Object> mappings(Actor a){a.require(Perm.MAPPING_READ);return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"mapping_versions ORDER BY dataset,field,revision DESC LIMIT 300"),"datasets",
  DATASETS.values().stream().filter(Dataset::outbound).map(d->m("dataset",d.code(),"fields",d.fields())).toList()));}
 public Map<String,Object> mapping(Actor a,UUID id){
  a.require(Perm.MAPPING_READ);
  return db.scoped(a,()->{var r=db.one("SELECT * FROM "+S+"mapping_versions WHERE id=?",id);r.put("lines",db.rows("SELECT source_code AS source,target_code AS target FROM "+S+"mapping_lines WHERE mapping_id=? ORDER BY 1",id));return r;});
 }
 public record Revise(Long expectedVersion,String reason){}
 /**
  * Policy "Resume" (drawn X-F-P02 a1): a retired policy is not reopened (RETIRED stays final); its terms are copied into the next revision, made
  * ACTIVE by a second person. The database refuses an approver who is the policy's author (policy_second_person) and a second active policy.
  */
 public Reply resumePolicy(Actor a,UUID cmd,UUID id,Revise q){
  a.require(Perm.POLICY_APPROVE);String why=reason(q==null?null:q.reason());
  return db.command(a,cmd,"POLICY_RESUME|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"sharing_policies WHERE id=? FOR SHARE",id);
   at(r,q.expectedVersion());
   if(!"RETIRED".equals(r.get("status")))throw new Violation("invalid_transition");
   // The copy is a new record: the rule of today is written on it, and the database checks it against this person.
   if(a.id().equals(r.get("createdBy"))&&FacilitySettings.current(db).get(FacilitySettings.SHARING_SECOND_PERSON)!=0)throw new Violation("second_person_required");
   SecondJobs.require(db,a);
   if(!db.rows("SELECT id FROM "+S+"sharing_policies WHERE dataset=? AND status='ACTIVE'",r.get("dataset")).isEmpty())throw new Violation("invalid_transition");
   UUID nid=UUID.randomUUID();int rev=revision("sharing_policies","dataset=?",r.get("dataset"));
   db.jdbc.update("INSERT INTO "+S+"sharing_policies(id,cell_id,facility_id,dataset,revision,status,purpose,basis,legal_basis,recipient,data_classification,field_allowlist,retention_ref,approval_ref,effective_from,effective_to,created_by,approved_by,decided_at,reason) "+
    "SELECT ?,cell_id,facility_id,dataset,?,'ACTIVE',purpose,basis,legal_basis,recipient,data_classification,field_allowlist,retention_ref,approval_ref,greatest(effective_from,?::date),effective_to,created_by,?,clock_timestamp(),? FROM "+S+"sharing_policies WHERE id=?",
    nid,rev,java.sql.Date.valueOf(db.today(a)),a.id(),why,id);
   db.audit(a,cmd,"SHARING_POLICY",nid,"RESUMED","RETIRED","ACTIVE",1,m("from",id.toString(),"revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"sharing_policies WHERE id=?",nid));
  });
 }
 /** Mapping "Change" (drawn X-F-P06 a0): the active version's lines become a new DRAFT revision, which then needs its fixture test and a second-person approval. */
 public Reply reviseMapping(Actor a,UUID cmd,UUID id,Revise q){
  a.require(Perm.MAPPING_COMMAND);String why=reason(q==null?null:q.reason());
  return db.command(a,cmd,"MAPPING_REVISE|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"mapping_versions WHERE id=? FOR SHARE",id);
   at(r,q.expectedVersion());
   if(!"ACTIVE".equals(r.get("status")))throw new Violation("invalid_transition");
   UUID nid=UUID.randomUUID();int rev=revision("mapping_versions","dataset=? AND field=?",r.get("dataset"),r.get("field"));
   db.jdbc.update("INSERT INTO "+S+"mapping_versions(id,cell_id,facility_id,dataset,field,revision,source_system,target_system,status,effective_from,approval_ref,line_count,digest,created_by,reason) "+
    "SELECT ?,cell_id,facility_id,dataset,field,?,source_system,target_system,'DRAFT',greatest(effective_from,?::date),approval_ref,line_count,digest,?,? FROM "+S+"mapping_versions WHERE id=?",nid,rev,java.sql.Date.valueOf(db.today(a)),a.id(),why,id);
   db.jdbc.update("INSERT INTO "+S+"mapping_lines SELECT cell_id,facility_id,?,source_code,target_code FROM "+S+"mapping_lines WHERE mapping_id=?",nid,id);
   db.audit(a,cmd,"MAPPING",nid,"DRAFTED",null,"DRAFT",1,m("from",id.toString(),"revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"mapping_versions WHERE id=?",nid));
  });
 }
 /** Drafts a translation of local codes for one field. A local code may appear once only. */
 public Reply createMapping(Actor a,UUID cmd,MappingRequest q){
  a.require(Perm.MAPPING_COMMAND);
  if(!outbound(q.dataset()).fields().contains(need(q.field(),"field")))throw new Violation("invalid_field",List.of("field"));
  code(q.sourceSystem(),"sourceSystem");code(q.targetSystem(),"targetSystem");need(q.effectiveFrom(),"effectiveFrom");
  if(q.approvalRef()!=null)code(q.approvalRef(),"approvalRef");
  if(q.lines()==null||q.lines().isEmpty()||q.lines().size()>5000)throw new Violation("invalid_field",List.of("lines"));
  TreeMap<String,String> lines=new TreeMap<>();
  for(Line l:q.lines())if(l==null||lines.put(code(l.source(),"source"),code(l.target(),"target"))!=null)throw new Violation("ambiguous_code",List.of(l==null?"line":l.source()));
  String why=reason(q.reason());
  return db.command(a,cmd,"MAPPING_CREATE",q,()->{
   UUID id=UUID.randomUUID();int rev=revision("mapping_versions","dataset=? AND field=?",q.dataset(),q.field());
   db.jdbc.update("INSERT INTO "+S+"mapping_versions(id,cell_id,facility_id,dataset,field,revision,source_system,target_system,status,effective_from,approval_ref,line_count,digest,created_by,reason) VALUES(?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?)",
    id,a.cell(),a.facility(),q.dataset(),q.field(),rev,q.sourceSystem(),q.targetSystem(),q.effectiveFrom(),q.approvalRef(),lines.size(),sha256(canonical(lines)),a.id(),why);
   db.jdbc.batchUpdate("INSERT INTO "+S+"mapping_lines VALUES(?,?,?,?,?)",lines.entrySet().stream().map(e->new Object[]{a.cell(),a.facility(),id,e.getKey(),e.getValue()}).toList());
   db.audit(a,cmd,"MAPPING",id,"DRAFTED",null,"DRAFT",1,m("dataset",q.dataset(),"field",q.field(),"lines",lines.size()));
   return new Reply(201,db.one("SELECT * FROM "+S+"mapping_versions WHERE id=?",id));
  });
 }
 /** The tester supplies known pairs and codes that must stay unknown. Both lists are needed, so a map that answers everything cannot pass. */
 public Reply testMapping(Actor a,UUID cmd,UUID id,Fixture q){
  a.require(Perm.MAPPING_COMMAND);
  if(q.known()==null||q.known().isEmpty()||q.known().size()>500||q.unknown()==null||q.unknown().isEmpty()||q.unknown().size()>500)throw new Violation("invalid_field",List.of("fixture"));
  return db.command(a,cmd,"MAPPING_TEST|"+id,q,()->{
   at(db.one("SELECT version FROM "+S+"mapping_versions WHERE id=? AND status='DRAFT' FOR UPDATE",id),q.expectedVersion());
   List<String> bad=new ArrayList<>();
   for(Line l:q.known())if(!Objects.equals(target(id,l.source()),l.target()))bad.add(String.valueOf(l.source()));
   for(String u:q.unknown())if(target(id,u)!=null)bad.add(u);
   String st=bad.isEmpty()?"PASSED":"FAILED";
   db.jdbc.update("UPDATE "+S+"mapping_versions SET fixture_status=?,fixture_at=clock_timestamp(),version=version+1 WHERE id=?",st,id);
   db.audit(a,cmd,"MAPPING",id,"TESTED","DRAFT",st,q.expectedVersion()+1,m("failed",bad.size()));
   var r=db.one("SELECT * FROM "+S+"mapping_versions WHERE id=?",id);r.put("failedCodes",bad);
   return new Reply(200,r);
  });
 }
 private String target(UUID mapping,String source){
  var l=db.jdbc.queryForList("SELECT target_code FROM "+S+"mapping_lines WHERE mapping_id=? AND source_code=?",String.class,mapping,source);
  return l.isEmpty()?null:l.getFirst();
 }
 /** Another person activates or refuses it. Activation needs a passed test and an approval reference. */
 public Reply decideMapping(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.MAPPING_APPROVE);
  return db.command(a,cmd,"MAPPING_DECISION|"+id,d,()->new Reply(200,decide(a,cmd,"mapping_versions","MAPPING",id,d,r->{
   if(!"PASSED".equals(r.get("fixtureStatus")))throw new Violation("fixture_required");
   if(r.get("approvalRef")==null)throw new Violation("approval_reference_required");
  },"dataset=? AND field=?","dataset","field")));
 }
 /** Applies the maps in force to the outgoing payload. A code without a line is never guessed: the caller quarantines the message. */
 Map<String,Object> translate(String dataset,Map<String,Object> payload,LocalDate today){
  Map<String,Object> out=new TreeMap<>(payload);
  for(var v:db.rows("SELECT id,field FROM "+S+"mapping_versions WHERE dataset=? AND status='ACTIVE' AND effective_from<=?",dataset,today)){
   String f=(String)v.get("field");Object o=out.get(f);
   if(o==null)continue;
   List<?> in=o instanceof List<?> l?l:List.of(o);
   List<String> mapped=new ArrayList<>();
   for(Object x:in){String t=x instanceof String s?target((UUID)v.get("id"),s):null;if(t==null)throw new Violation("unknown_code",List.of(f));mapped.add(t);}
   out.put(f,o instanceof List<?>?mapped:mapped.getFirst());
  }
  return out;
 }

 // ---- X-F-P07 report route ownership
 public record RouteRequest(String dataset,String recipient,String orgUnit,LocalDate periodStart,LocalDate periodEnd,String publisher,UUID replaces,String approvalRef,String reason){}
 public List<Map<String,Object>> routes(Actor a){a.require(Perm.RECONCILIATION_READ);return db.scoped(a,()->db.rows("SELECT * FROM "+S+"report_routes ORDER BY created_at DESC LIMIT 200"));}
 /** Proposes who sends a report to its recipient. A report is sent only while its route is active and still has the same epoch number. */
 public Reply proposeRoute(Actor a,UUID cmd,RouteRequest q){
  a.require(Perm.RECONCILIATION_COMMAND);
  if(!dataset(q.dataset()).report())throw new Violation("invalid_field",List.of("dataset"));
  code(q.recipient(),"recipient");code(q.orgUnit(),"orgUnit");code(q.approvalRef(),"approvalRef");oneOf(q.publisher(),"publisher","MEDICURIA_DIRECT","OHN_PROXY","EXISTING_HMIS");
  if(!need(q.periodEnd(),"periodEnd").isAfter(need(q.periodStart(),"periodStart")))throw new Violation("invalid_field",List.of("periodEnd"));
  String why=reason(q.reason());
  return db.command(a,cmd,"ROUTE_PROPOSE",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,42))::text",a.facility()+q.dataset()+q.recipient()+q.orgUnit());
   int epoch=db.jdbc.queryForObject("SELECT coalesce(max(epoch),0)+1 FROM "+S+"report_routes WHERE dataset=? AND recipient=? AND org_unit=?",Integer.class,q.dataset(),q.recipient(),q.orgUnit());
   if(q.replaces()!=null)db.one("SELECT id FROM "+S+"report_routes WHERE id=? AND dataset=? AND recipient=? AND org_unit=? AND status='ACTIVE'",q.replaces(),q.dataset(),q.recipient(),q.orgUnit());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"report_routes(id,cell_id,facility_id,dataset,recipient,org_unit,period_start,period_end,publisher,epoch,replaces,status,approval_ref,created_by,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,?)",
    id,a.cell(),a.facility(),q.dataset(),q.recipient(),q.orgUnit(),q.periodStart(),q.periodEnd(),q.publisher(),epoch,q.replaces(),q.approvalRef(),a.id(),why);
   db.audit(a,cmd,"REPORT_ROUTE",id,"PROPOSED",null,"PROPOSED",1,m("epoch",epoch,"publisher",q.publisher()));
   return new Reply(201,db.one("SELECT * FROM "+S+"report_routes WHERE id=?",id));
  });
 }
 /** Approval fences the route it replaces in the same transaction. A message that carries the old epoch is then refused. */
 public Reply decideRoute(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.RECONCILIATION_APPROVE);
  return db.command(a,cmd,"ROUTE_DECISION|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"report_routes WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   if(!"PROPOSED".equals(r.get("status")))throw new Violation("invalid_transition");
   other(r,"createdBy",a);
   boolean yes=need(d.approve(),"approve");String why=reason(d.reason());
   if(yes){
    if(r.get("replaces")!=null&&db.jdbc.update("UPDATE "+S+"report_routes SET status='FENCED',version=version+1 WHERE id=? AND status='ACTIVE'",r.get("replaces"))==1)
     db.audit(a,cmd,"REPORT_ROUTE",(UUID)r.get("replaces"),"FENCED","ACTIVE","FENCED",0,m("by",id.toString()));
    if(db.jdbc.queryForObject("SELECT count(*) FROM "+S+"report_routes WHERE dataset=? AND recipient=? AND org_unit=? AND status='ACTIVE' AND period_start<?::date AND ?::date<period_end",Integer.class,
     r.get("dataset"),r.get("recipient"),r.get("orgUnit"),r.get("periodEnd"),r.get("periodStart"))>0)throw new Violation("route_overlap");
   }
   db.jdbc.update("UPDATE "+S+"report_routes SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"ACTIVE":"REJECTED",a.id(),id);
   db.audit(a,cmd,"REPORT_ROUTE",id,yes?"ACTIVATED":"REJECTED","PROPOSED",yes?"ACTIVE":"REJECTED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"report_routes WHERE id=?",id));
  });
 }

 // ---- X-F-P08 identity links
 public record LinkRequest(UUID patientRef,String issuer,String externalIdentifier,String assurance,String candidateRef,List<String> evidenceRefs,String reason){}
 public record LinkDecision(Long expectedVersion,String decision,String reason){}
 /** Hides the external number from readers who may not work on identity links. */
 private Map<String,Object> linkView(Actor a,Map<String,Object> r){
  if(!a.has(Perm.IDENTITY_COMMAND)&&!a.has(Perm.IDENTITY_APPROVE)){String x=(String)r.get("externalIdentifier");r.put("externalIdentifier","*".repeat(Math.min(8,x.length()))+(x.length()>8?x.substring(x.length()-2):""));}
  return r;
 }
 public Map<String,Object> links(Actor a,UUID patient){
  a.require(Perm.IDENTITY_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"identity_links WHERE (?::uuid IS NULL OR patient_ref=?) ORDER BY created_at DESC LIMIT 200",patient,patient).stream().map(r->linkView(a,r)).toList()));
 }
 /** Counts only: distinct local patients with an active OHN Health ID link, and those with only a proposed one. No identifiers. */
 public Map<String,Object> linkCounts(Actor a){
  a.require(Perm.IDENTITY_READ);
  return db.scoped(a,()->{
   var r=db.one("SELECT count(DISTINCT patient_ref) FILTER (WHERE status IN ('LINKED','UNLINK_PROPOSED')) AS linked,"+
    "count(DISTINCT patient_ref) FILTER (WHERE status='PROPOSED' AND patient_ref NOT IN (SELECT patient_ref FROM "+S+"identity_links WHERE status IN ('LINKED','UNLINK_PROPOSED'))) AS proposed FROM "+S+"identity_links");
   return m("linked",((Number)r.get("linked")).longValue(),"proposed",((Number)r.get("proposed")).longValue());
  });
 }
 /** A link is proposed for an existing local patient. It changes no patient record, merges nothing and never blocks care for an unlinked patient. */
 public Reply proposeLink(Actor a,UUID cmd,LinkRequest q){
  a.require(Perm.IDENTITY_COMMAND);
  need(q.patientRef(),"patientRef");code(q.issuer(),"issuer");code(q.externalIdentifier(),"externalIdentifier");oneOf(q.assurance(),"assurance","ISSUER_CONFIRMED","DOCUMENT_VERIFIED","DEMOGRAPHIC_ONLY");
  if(q.candidateRef()!=null)code(q.candidateRef(),"candidateRef");
  codes(q.evidenceRefs(),"evidenceRefs",10).forEach(e->code(e,"evidenceRefs"));
  String why=reason(q.reason());
  return db.command(a,cmd,"IDENTITY_PROPOSE",q,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"identity_links(id,cell_id,facility_id,patient_ref,issuer,external_identifier,assurance,candidate_ref,evidence_refs,reason,status,proposed_by) VALUES(?,?,?,?,?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),q.patientRef(),q.issuer(),q.externalIdentifier(),q.assurance(),q.candidateRef(),array(q.evidenceRefs()),why,a.id());
   db.audit(a,cmd,"IDENTITY_LINK",id,"PROPOSED",null,"PROPOSED",1,m("issuer",q.issuer(),"assurance",q.assurance()));
   return new Reply(201,linkView(a,db.one("SELECT * FROM "+S+"identity_links WHERE id=?",id)));
  });
 }
 /**
  * Approves, refuses or proposes to undo a link to an external identity. The proposer never decides. A match on name and birth date alone is too
  * weak to be linked.
  */
 public Reply decideLink(Actor a,UUID cmd,UUID id,LinkDecision d){
  oneOf(d.decision(),"decision","APPROVE","REJECT","PROPOSE_UNLINK");
  boolean propose="PROPOSE_UNLINK".equals(d.decision()),yes="APPROVE".equals(d.decision());
  a.require(propose?Perm.IDENTITY_COMMAND:Perm.IDENTITY_APPROVE);
  String why=reason(d.reason());
  return db.command(a,cmd,"IDENTITY_DECISION|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"identity_links WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   String from=(String)r.get("status"),to;
   if(propose&&"LINKED".equals(from))to="UNLINK_PROPOSED";
   else if(!propose&&"PROPOSED".equals(from))to=yes?"LINKED":"REJECTED";
   else if(!propose&&"UNLINK_PROPOSED".equals(from))to=yes?"UNLINKED":"LINKED";
   else throw new Violation("invalid_transition");
   if(!propose)other(r,"proposedBy",a);
   if("LINKED".equals(to)&&"DEMOGRAPHIC_ONLY".equals(r.get("assurance")))throw new Violation("assurance_too_weak");
   if(propose)db.jdbc.update("UPDATE "+S+"identity_links SET status=?,proposed_by=?,decided_by=NULL,reason=?,version=version+1 WHERE id=?",to,a.id(),why,id);
   else db.jdbc.update("UPDATE "+S+"identity_links SET status=?,decided_by=?,decided_at=clock_timestamp(),reason=?,version=version+1 WHERE id=?",to,a.id(),why,id);
   db.audit(a,cmd,"IDENTITY_LINK",id,to,from,to,version(r)+1,m("issuer",r.get("issuer"),"reason",why));
   return new Reply(200,linkView(a,db.one("SELECT * FROM "+S+"identity_links WHERE id=?",id)));
  });
 }
}
