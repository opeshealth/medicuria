package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * External UHC adapters: CSU registry (UHC-F-P02), enrolment authority decision (UHC-F-P03), payer eligibility (UHC-F-P04) and package and tariff lookup
 * (UHC-F-P05). Each one is an HTTPS connector that one person drafts and a second person activates, and each is also behind its facility setting; nothing is
 * shipped, so all four start off. The payer, registry or authority stays the source of truth: an answer is kept once per command as a dated reference and is
 * never turned into membership, a liability or a price that M19 or M20 did not record. A timeout, a refusal or an unreadable answer is UNKNOWN, never
 * "not covered". No outside call is made inside a database transaction. The wire contract is in docs/program/health-programmes/OHN_CONTRACT.md.
 */
@Service
public class UhcAdapters {
 static final String S="medicuria_programmes.";
 static final Map<String,String> SWITCH=Map.of("ELIGIBILITY","uhc_eligibility_adapter","REGISTRY","uhc_registry_adapter","AUTHORITY","uhc_authority_adapter","TARIFF","uhc_tariff_adapter");
 private final Db db;private final OhnClient http;private final SecretStore secrets;private final String realAuthorization;
 private record Token(String value,Instant until){}
 private final Map<String,Token> tokens=new ConcurrentHashMap<>();
 public UhcAdapters(Db db,OhnClient http,SecretStore secrets,@Value("${medicuria.programmes.real-data-authorization}")String realAuthorization){
  this.db=db;this.http=http;this.secrets=secrets;this.realAuthorization=realAuthorization;
 }
 private static long version(Map<String,Object> r){return ((Number)r.get("version")).longValue();}
 private static void at(Map<String,Object> row,Long expected){if(expected==null||version(row)!=expected)throw new Violation("stale_version");}
 private static String optional(String v,String field){return v==null||v.isBlank()?null:code(v,field);}
 private static List<String> codes(List<String> v,String field,int max){
  if(v==null||v.isEmpty()||v.size()>max||new HashSet<>(v).size()!=v.size())throw new Violation("invalid_field",List.of(field));
  v.forEach(x->code(x,field));return v;
 }

 // ================================================================== configuration: one person drafts, a second activates, one may stop
 public record AdapterRequest(String kind,String sourceRef,String mode,String gateEvidenceRef,String baseUrl,String authMode,String tokenUrl,String clientRef,String secretRef,
  String tokenScope,String certificateRef,Boolean privateNetworkApproved,Integer timeoutMs,Integer referenceMinutes,String reason){}
 public record Decision(Long expectedVersion,Boolean approve,String reason){}
 private Map<String,Object> view(Actor a,Map<String,Object> r){
  Map<String,Object> out=new LinkedHashMap<>(r);
  out.put("secretsSet",m("secretRef",secrets.isSet(a.facility(),(String)r.get("secretRef")),"certificateRef",secrets.isSet(a.facility(),(String)r.get("certificateRef"))));
  return out;
 }
 /** The connections to payers and registries, with the switch of each kind. */
 public Map<String,Object> adapters(Actor a){
  a.require(Perm.CONNECTION_READ);
  return db.scoped(a,()->{
   var set=FacilitySettings.current(db);
   List<Map<String,Object>> kinds=new ArrayList<>();
   for(String k:List.of("REGISTRY","AUTHORITY","ELIGIBILITY","TARIFF"))
    kinds.add(m("kind",k,"setting",SWITCH.get(k),"on",set.get(SWITCH.get(k))==1,"active",db.jdbc.queryForObject("SELECT count(*) FROM "+S+"uhc_adapters WHERE kind=? AND status='ACTIVE'",Long.class,k)));
   return m("kinds",kinds,"realDataAuthorized",!realAuthorization.isBlank(),
    "items",db.rows("SELECT * FROM "+S+"uhc_adapters ORDER BY kind,source_ref,revision DESC LIMIT 200").stream().map(r->view(a,r)).toList());
  });
 }
 /** Drafts a connection. The address is checked, secrets are given by name only, and real data needs a gate reference. */
 public Reply draftAdapter(Actor a,UUID cmd,AdapterRequest q){
  a.require(Perm.CONNECTION_COMMAND);
  oneOf(q.kind(),"kind","ELIGIBILITY","REGISTRY","AUTHORITY","TARIFF");code(q.sourceRef(),"sourceRef");oneOf(q.mode(),"mode","SYNTHETIC","REAL");
  String gate=optional(q.gateEvidenceRef(),"gateEvidenceRef");
  if("REAL".equals(q.mode())&&gate==null)throw new Violation("gate_evidence_required");
  boolean priv=Boolean.TRUE.equals(q.privateNetworkApproved());
  try{http.address(q.baseUrl(),priv);}catch(Violation v){throw new Violation(v.code(),List.of("baseUrl"));}
  oneOf(q.authMode(),"authMode","OAUTH_CLIENT_CREDENTIALS","MTLS");
  boolean oauth="OAUTH_CLIENT_CREDENTIALS".equals(q.authMode());
  if(oauth){
   try{http.address(q.tokenUrl(),priv);}catch(Violation v){throw new Violation(v.code(),List.of("tokenUrl"));}
   code(q.clientRef(),"clientRef");
   if(q.secretRef()==null||!SECRET_REF.matcher(q.secretRef()).matches())throw new Violation("invalid_field",List.of("secretRef"));
   if(q.tokenScope()!=null&&!q.tokenScope().matches("[A-Za-z0-9_.:/ -]{1,200}"))throw new Violation("invalid_field",List.of("tokenScope"));
  }else if(q.tokenUrl()!=null||q.clientRef()!=null||q.secretRef()!=null||q.tokenScope()!=null)throw new Violation("invalid_field",List.of("tokenUrl"));
  if(q.certificateRef()!=null&&!SECRET_REF.matcher(q.certificateRef()).matches()||!oauth&&q.certificateRef()==null)throw new Violation("invalid_field",List.of("certificateRef"));
  if(q.timeoutMs()==null||q.timeoutMs()<1000||q.timeoutMs()>60000)throw new Violation("invalid_field",List.of("timeoutMs"));
  if(q.referenceMinutes()==null||q.referenceMinutes()<0||q.referenceMinutes()>1440)throw new Violation("invalid_field",List.of("referenceMinutes"));
  String why=reason(q.reason());
  return db.command(a,cmd,"UHC_ADAPTER",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,61))::text",a.facility()+"|"+q.kind()+"|"+q.sourceRef());
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"uhc_adapters WHERE kind=? AND source_ref=?",Integer.class,q.kind(),q.sourceRef());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"uhc_adapters(id,cell_id,facility_id,kind,source_ref,revision,status,mode,gate_evidence_ref,base_url,auth_mode,token_url,client_ref,secret_ref,token_scope,certificate_ref,"+
    "private_network_approved,timeout_ms,reference_minutes,created_by,reason) VALUES(?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),q.kind(),q.sourceRef(),rev,q.mode(),gate,q.baseUrl(),q.authMode(),q.tokenUrl(),q.clientRef(),q.secretRef(),q.tokenScope(),q.certificateRef(),priv,q.timeoutMs(),q.referenceMinutes(),a.id(),why);
   db.audit(a,cmd,"UHC_ADAPTER",id,"DRAFTED",null,"DRAFT",1,m("kind",q.kind(),"source",q.sourceRef(),"revision",rev,"mode",q.mode()));
   return new Reply(201,view(a,db.one("SELECT * FROM "+S+"uhc_adapters WHERE id=?",id)));
  });
 }
 /** A second person activates the draft. Its secrets must be in place and a REAL adapter needs the deployment authorisation; the earlier revision retires. */
 public Reply decideAdapter(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONNECTION_APPROVE);boolean yes=need(d.approve(),"approve");String why=reason(d.reason());
  return db.command(a,cmd,"UHC_ADAPTER_DECISION|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"uhc_adapters WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   if(yes){
    if("REAL".equals(r.get("mode"))&&realAuthorization.isBlank())throw new Violation("real_data_not_authorized");
    for(String k:List.of("secretRef","certificateRef"))if(r.get(k)!=null&&!secrets.isSet(a.facility(),(String)r.get(k)))throw new Violation("secret_not_set",List.of(k));
    for(var old:db.rows("SELECT id,version FROM "+S+"uhc_adapters WHERE kind=? AND source_ref=? AND status='ACTIVE' FOR UPDATE",r.get("kind"),r.get("sourceRef"))){
     db.jdbc.update("UPDATE "+S+"uhc_adapters SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
     db.audit(a,cmd,"UHC_ADAPTER",(UUID)old.get("id"),"RETIRED","ACTIVE","RETIRED",version(old)+1,m("by",id.toString()));
    }
   }
   db.jdbc.update("UPDATE "+S+"uhc_adapters SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"ACTIVE":"REJECTED",a.id(),id);
   db.audit(a,cmd,"UHC_ADAPTER",id,yes?"ACTIVATED":"REJECTED","DRAFT",yes?"ACTIVE":"REJECTED",version(r)+1,m("reason",why));
   tokens.clear();
   return new Reply(200,view(a,db.one("SELECT * FROM "+S+"uhc_adapters WHERE id=?",id)));
  });
 }
 /** One person may stop an adapter at any time. Answers then read UNCONFIGURED, and work goes on under the hospital's downtime rules. */
 public Reply stopAdapter(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONNECTION_COMMAND);String why=reason(d.reason());
  return db.command(a,cmd,"UHC_ADAPTER_STOP|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"uhc_adapters WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   if(!"ACTIVE".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"uhc_adapters SET status='RETIRED',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"UHC_ADAPTER",id,"RETIRED","ACTIVE","RETIRED",version(r)+1,m("reason",why));
   tokens.clear();
   return new Reply(200,view(a,db.one("SELECT * FROM "+S+"uhc_adapters WHERE id=?",id)));
  });
 }

 // ================================================================== one guarded outside call
 /** What came back: the outcome, a short code, the payer's own reference, the minimum fields kept as reference, and the latest moment it may be shown as current. */
 record Answer(String outcome,String code,String externalRef,Map<String,Object> result,Integer status,Instant until){
  static Answer unknown(String code,Integer status){return new Answer("UNKNOWN",code,null,Map.of(),status,null);}
 }
 interface Parser{Answer parse(Map<String,Object> body,Instant now)throws Violation;}
 /** The active connection of this kind and source; empty when the hospital has it switched off. */
 private Map<String,Object> ready(Actor a,String kind,String source){
  return db.scoped(a,()->{
   if(FacilitySettings.current(db).get(SWITCH.get(kind))!=1)return Map.<String,Object>of();
   var l=db.rows("SELECT * FROM "+S+"uhc_adapters WHERE kind=? AND source_ref=? AND status='ACTIVE'",kind,source);
   return l.isEmpty()?Map.<String,Object>of():l.getFirst();
  });
 }
 /** A token for this connection, renewed 30 seconds before it ends and kept for an hour at most. */
 private String token(UUID facility,Map<String,Object> c,long timeout){
  String key=facility+"|"+c.get("id")+"|"+c.get("version");
  Token t=tokens.get(key);
  if(t!=null&&t.until().isAfter(db.clock.instant()))return t.value();
  String basic=Base64.getEncoder().encodeToString((enc((String)c.get("clientRef"))+":"+enc(secrets.text(facility,(String)c.get("secretRef")))).getBytes(StandardCharsets.UTF_8));
  String form="grant_type=client_credentials"+(c.get("tokenScope")==null?"":"&scope="+enc((String)c.get("tokenScope")));
  var r=http.call(facility,c,"POST",(String)c.get("tokenUrl"),"application/x-www-form-urlencoded",form,null,basic,timeout,Map.of());
  if(r.kind()!=OhnClient.Kind.OK||!(r.body().get("access_token") instanceof String v)||v.isBlank()||v.length()>4096)
   throw new Violation(r.kind()==OhnClient.Kind.REJECTED||r.status()==401?"token_refused":"token_unavailable");
  long life=r.body().get("expires_in") instanceof Number n?n.longValue():60;
  tokens.values().removeIf(x->!x.until().isAfter(db.clock.instant()));
  tokens.put(key,new Token(v,db.clock.instant().plusSeconds(Math.max(0,Math.min(life,3600)-30))));
  return v;
 }
 private static String enc(String v){return java.net.URLEncoder.encode(v,StandardCharsets.UTF_8);}
 /**
  * Asks the active adapter once and records the answer in the same transaction as its audit event. A repeated command returns the recorded answer without
  * calling again. The command id travels as Idempotency-Key, so the far side can recognise a repeat after a lost answer.
  */
 private Reply ask(Actor a,UUID cmd,String kind,String source,UUID subject,Object request,String method,String path,Map<String,Object> wire,Parser parser){
  var done=db.replay(a,cmd,"UHC_"+kind,request);
  if(done.isPresent())return done.get();
  var c=ready(a,kind,source);
  Answer ans;
  if(c.isEmpty())ans=new Answer("UNCONFIGURED","adapter_off",null,Map.of(),null,null);
  else{
   long timeout=((Number)c.get("timeoutMs")).longValue();
   try{
    String bearer="OAUTH_CLIENT_CREDENTIALS".equals(c.get("authMode"))?token(a.facility(),c,timeout):null;
    var r=http.call(a.facility(),c,method,((String)c.get("baseUrl")).replaceAll("/+$","")+path,"application/json",wire==null?null:canonical(wire),bearer,null,timeout,Map.of("Idempotency-Key",cmd.toString()));
    if(r.status()==401)tokens.clear();
    if(r.kind()==OhnClient.Kind.OK){
     try{ans=parser.parse(r.body(),db.clock.instant());}catch(Violation|ClassCastException|DateTimeParseException|ArithmeticException bad){ans=Answer.unknown("malformed_response",r.status());}
    }else if(r.kind()==OhnClient.Kind.REJECTED)ans=Answer.unknown("refused:"+r.code(),r.status());
    else if("unreadable_response".equals(r.code()))ans=Answer.unknown("malformed_response",r.status());
    else ans=Answer.unknown(r.code().equals("no_response")?"timeout_or_no_response":"unavailable:"+r.code(),r.status()==0?null:r.status());
   }catch(Violation v){ans=Answer.unknown(v.code(),null);}
  }
  final Answer got=ans;final Map<String,Object> adapter=c;
  String digest=Domain.sha256(canonical(m("kind",kind,"source",source,"request",wire==null?Map.of():wire)));
  return db.command(a,cmd,"UHC_"+kind,request,()->{
   Instant now=db.clock.instant();
   Instant until=null;
   if(!adapter.isEmpty()&&!"UNKNOWN".equals(got.outcome())){
    until=now.plus(Duration.ofMinutes(((Number)adapter.get("referenceMinutes")).longValue()));
    if(got.until()!=null&&got.until().isBefore(until))until=got.until();
   }
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"uhc_adapter_calls(id,cell_id,facility_id,adapter_id,kind,source_ref,subject_ref,request_digest,outcome,result_code,external_ref,result,http_status,expires_at,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?)",id,a.cell(),a.facility(),adapter.get("id"),kind,source,subject,digest,got.outcome(),got.code().length()>80?got.code().substring(0,80):got.code(),
    got.externalRef(),db.encode(got.result()),got.status(),until==null?null:java.sql.Timestamp.from(until),a.id(),cmd);
   db.audit(a,cmd,"UHC_"+kind,id,"ASKED",null,got.outcome(),1,m("source",source,"code",got.code()));
   return new Reply(200,callView(db.one("SELECT * FROM "+S+"uhc_adapter_calls WHERE id=?",id),now));
  });
 }
 /** An earlier answer, marked as not binding. "current" says whether it is still valid. */
 private static Map<String,Object> callView(Map<String,Object> r,Instant now){
  Map<String,Object> out=new LinkedHashMap<>(r);
  out.remove("requestDigest");
  Object until=r.get("expiresAt");
  out.put("binding",false);
  out.put("current",until!=null&&Instant.parse((String)until).isAfter(now));
  return out;
 }
 /** The last 100 calls to outside systems, with the time they are judged at. */
 public Map<String,Object> calls(Actor a,String kind,UUID subject){
  a.require(Perm.COVERAGE_READ);
  if(kind!=null)oneOf(kind,"kind","ELIGIBILITY","REGISTRY","AUTHORITY","TARIFF");
  return db.scoped(a,()->{
   Instant now=db.clock.instant();
   return m("items",db.rows("SELECT * FROM "+S+"uhc_adapter_calls WHERE (?::text IS NULL OR kind=?) AND (?::uuid IS NULL OR subject_ref=?) ORDER BY recorded_at DESC LIMIT 100",kind,kind,subject,subject)
    .stream().map(r->callView(r,now)).toList(),"asOf",now.toString());
  });
 }

 // ---- answer parsing. Every field is checked; anything else makes the whole answer UNKNOWN.
 private static String str(Map<String,Object> b,String k){if(b.get(k) instanceof String s&&!s.isBlank()&&s.length()<=120)return s;throw new Violation("malformed_response",List.of(k));}
 private static String strOpt(Map<String,Object> b,String k){return b.get(k)==null?null:str(b,k);}
 private static List<String> codeList(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return List.of();
  if(!(v instanceof List<?> l)||l.size()>50)throw new Violation("malformed_response",List.of(k));
  List<String> out=new ArrayList<>();for(Object x:l){if(!(x instanceof String s))throw new Violation("malformed_response",List.of(k));out.add(code(s,k));}
  return out;
 }
 private static Instant moment(String v){return v.length()==10?LocalDate.parse(v).plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant():OffsetDateTime.parse(v).toInstant();}
 @SuppressWarnings("unchecked")
 private static List<Map<String,Object>> maps(Map<String,Object> b,String k,int max){
  if(!(b.get(k) instanceof List<?> l)||l.size()>max)throw new Violation("malformed_response",List.of(k));
  for(Object x:l)if(!(x instanceof Map<?,?>))throw new Violation("malformed_response",List.of(k));
  return (List<Map<String,Object>>)l;
 }

 // ================================================================== UHC-F-P04: payer eligibility on the service date
 public record EligibilityCheck(String payerRef,UUID patientRef,String encounterRef,String schemeRef,String memberRef,String providerRef,List<String> serviceCodes,LocalDate serviceDate,String policyVersion){}
 /** Only covered, partial or not_covered from the payer is an answer. The local patient id never leaves; the member reference names the patient at the payer. */
 public Reply checkEligibility(Actor a,UUID cmd,EligibilityCheck q){
  a.require(Perm.COVERAGE_COMMAND);
  code(q.payerRef(),"payerRef");need(q.patientRef(),"patientRef");code(q.encounterRef(),"encounterRef");code(q.schemeRef(),"schemeRef");code(q.memberRef(),"memberRef");code(q.providerRef(),"providerRef");
  codes(q.serviceCodes(),"serviceCodes",50);need(q.serviceDate(),"serviceDate");String policy=optional(q.policyVersion(),"policyVersion");
  Map<String,Object> wire=new TreeMap<>(m("inquiry_ref",cmd.toString(),"scheme_ref",q.schemeRef(),"member_ref",q.memberRef(),"provider_ref",q.providerRef(),"encounter_ref",q.encounterRef(),
   "service_codes",q.serviceCodes(),"service_date",q.serviceDate().toString()));
  if(policy!=null)wire.put("policy_version",policy);
  return ask(a,cmd,"ELIGIBILITY",q.payerRef(),q.patientRef(),q,"POST","/eligibility-inquiries",wire,(b,now)->{
   if(!cmd.toString().equals(b.get("inquiry_ref")))throw new Violation("malformed_response",List.of("inquiry_ref"));
   String decision=oneOf(str(b,"decision"),"decision","covered","partial","not_covered");
   Instant expiry=moment(str(b,"expiry"));
   if(!expiry.isAfter(now))throw new Violation("malformed_response",List.of("expiry"));
   var restrictions=codeList(b,"service_line_restrictions");var reasons=codeList(b,"reason_codes");
   if("partial".equals(decision)&&restrictions.isEmpty())throw new Violation("malformed_response",List.of("service_line_restrictions"));
   String member=str(b,"member_ref");if(!member.equals(q.memberRef()))throw new Violation("malformed_response",List.of("member_ref"));
   return new Answer(decision.toUpperCase(Locale.ROOT),"answered",strOpt(b,"decision_ref"),m("decision",decision,"packageVersion",code(str(b,"package_version"),"package_version"),
    "expiry",str(b,"expiry"),"serviceLineRestrictions",restrictions,"reasonCodes",reasons,"serviceDate",q.serviceDate().toString(),"schemeRef",q.schemeRef()),200,expiry);
  });
 }

 // ================================================================== UHC-F-P02: CSU national registry
 public record RegistrySearch(String registryRef,UUID patientRef,String schemeRef,String issuer,String identifier,LocalDate serviceDate){}
 /** One exact match is FOUND; several, or a probable one, is UNCERTAIN and goes to review. Nothing here enrols anyone or creates a membership number. */
 public Reply searchRegistry(Actor a,UUID cmd,RegistrySearch q){
  a.require(Perm.COVERAGE_COMMAND);
  code(q.registryRef(),"registryRef");need(q.patientRef(),"patientRef");code(q.schemeRef(),"schemeRef");code(q.issuer(),"issuer");need(q.serviceDate(),"serviceDate");
  String ident=text(q.identifier(),"identifier",3,80);
  if(!ident.matches("[A-Za-z0-9 ._/-]+"))throw new Violation("invalid_field",List.of("identifier"));
  Map<String,Object> wire=new TreeMap<>(m("query_ref",cmd.toString(),"scheme_ref",q.schemeRef(),"issuer",q.issuer(),"identifier",ident,"service_date",q.serviceDate().toString()));
  return ask(a,cmd,"REGISTRY",q.registryRef(),q.patientRef(),q,"POST","/beneficiary-searches",wire,(b,now)->{
   var found=maps(b,"matches",20);
   List<Map<String,Object>> kept=new ArrayList<>();
   for(var x:found){
    String st=oneOf(str(x,"status"),"status","active","inactive","suspended");String as=oneOf(str(x,"assurance"),"assurance","exact","probable");
    LocalDate from=LocalDate.parse(str(x,"valid_from"));LocalDate to=x.get("valid_to")==null?null:LocalDate.parse(str(x,"valid_to"));
    if(to!=null&&to.isBefore(from))throw new Violation("malformed_response",List.of("valid_to"));
    boolean onDate="active".equals(st)&&!q.serviceDate().isBefore(from)&&(to==null||!q.serviceDate().isAfter(to));
    kept.add(m("memberRef",code(str(x,"member_ref"),"member_ref"),"schemeRef",code(str(x,"scheme_ref"),"scheme_ref"),"status",st,"assurance",as,"validFrom",from.toString(),
     "validTo",to==null?null:to.toString(),"activeOnServiceDate",onDate));
   }
   String outcome=kept.isEmpty()?"NOT_FOUND":kept.size()==1&&"exact".equals(kept.getFirst().get("assurance"))?"FOUND":"UNCERTAIN";
   return new Answer(outcome,"answered",kept.size()==1?(String)kept.getFirst().get("memberRef"):null,m("matches",kept,"serviceDate",q.serviceDate().toString(),"reviewRequired",!"FOUND".equals(outcome)),200,null);
  });
 }

 // ================================================================== UHC-F-P03: decision of the enrolment authority on a request made here
 public record AuthorityCheck(String authorityRef,UUID applicationId){}
 /**
  * Reads the authority's decision on an enrolment, subsidy or contribution request. The answer is shown beside the request; the decision is still recorded by
  * its reviewer on the request with the authority's reference, and an approval against a declined answer is refused there.
  */
 public Reply checkAuthority(Actor a,UUID cmd,AuthorityCheck q){
  a.require(Perm.COVERAGE_COMMAND);
  code(q.authorityRef(),"authorityRef");need(q.applicationId(),"applicationId");
  var app=db.scoped(a,()->db.one("SELECT id,kind,status FROM "+S+"applications WHERE id=?",q.applicationId()));
  if("GRIEVANCE".equals(app.get("kind"))||!Set.of("SUBMITTED","UNDER_REVIEW").contains(app.get("status")))throw new Violation("invalid_transition");
  String ref=q.applicationId().toString();
  return ask(a,cmd,"AUTHORITY",q.authorityRef(),q.applicationId(),q,"GET","/applications/"+ref,null,(b,now)->{
   if(!ref.equals(b.get("application_ref")))throw new Violation("malformed_response",List.of("application_ref"));
   String st=oneOf(str(b,"status"),"status","pending","approved","declined");
   String decisionRef=strOpt(b,"decision_ref");
   if(!"pending".equals(st)&&decisionRef==null)throw new Violation("malformed_response",List.of("decision_ref"));
   if(decisionRef!=null)code(decisionRef,"decision_ref");
   String membership=strOpt(b,"membership_ref");if(membership!=null)code(membership,"membership_ref");
   if(membership!=null&&!"approved".equals(st))throw new Violation("malformed_response",List.of("membership_ref"));
   return new Answer(st.equals("approved")?"APPROVED":st.equals("declined")?"DECLINED":"PENDING","answered",decisionRef,
    m("status",st,"decisionRef",decisionRef,"membershipRef",membership,"reasonCodes",codeList(b,"reason_codes"),"applicationKind",app.get("kind")),200,null);
  });
 }
 /** The latest current authority answer on a request, or null. Used by Coverage to refuse an approval the authority declined. */
 static String authorityAnswer(Db db,UUID application){
  var l=db.jdbc.queryForList("SELECT outcome FROM "+S+"uhc_adapter_calls WHERE kind='AUTHORITY' AND subject_ref=? AND outcome IN('APPROVED','DECLINED','PENDING') ORDER BY recorded_at DESC LIMIT 1",String.class,application);
  return l.isEmpty()?null:l.getFirst();
 }

 // ================================================================== UHC-F-P05: package and tariff lookup
 public record TariffLookup(String payerRef,List<String> serviceCodes,LocalDate serviceDate,String packageCode){}
 /**
  * The payer's tariff when its adapter is on; otherwise the packages and tariffs this hospital entered and a second person approved. With neither, no price.
  * The amount is a reference for the estimate; the charge is made in M19.
  */
 public Reply lookupTariff(Actor a,UUID cmd,TariffLookup q){
  a.require(Perm.COVERAGE_COMMAND);
  code(q.payerRef(),"payerRef");codes(q.serviceCodes(),"serviceCodes",50);need(q.serviceDate(),"serviceDate");String pkg=optional(q.packageCode(),"packageCode");
  if(ready(a,"TARIFF",q.payerRef()).isEmpty()){
   var local=approvedTariffs(a,q.payerRef(),q.serviceCodes(),q.serviceDate(),pkg);
   if(!local.isEmpty())return db.command(a,cmd,"UHC_TARIFF",q,()->{
    var priced=local.stream().map(r->r.get("serviceCode")).distinct().toList();
    var missing=q.serviceCodes().stream().filter(x->!priced.contains(x)).toList();
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"uhc_adapter_calls(id,cell_id,facility_id,adapter_id,kind,source_ref,subject_ref,request_digest,outcome,result_code,result,expires_at,actor_id,command_id) "+
     "VALUES(?,?,?,NULL,'TARIFF',?,NULL,?,'PRICED','facility_approved',?::jsonb,NULL,?,?)",id,a.cell(),a.facility(),q.payerRef(),Domain.sha256(canonical(m("request",q.serviceCodes(),"date",q.serviceDate().toString()))),
     db.encode(m("source","FACILITY_APPROVED","lines",local,"missing",missing,"serviceDate",q.serviceDate().toString())),a.id(),cmd);
    db.audit(a,cmd,"UHC_TARIFF",id,"ASKED",null,"PRICED",1,m("source",q.payerRef(),"code","facility_approved"));
    return new Reply(200,callView(db.one("SELECT * FROM "+S+"uhc_adapter_calls WHERE id=?",id),db.clock.instant()));
   });
  }
  Map<String,Object> wire=new TreeMap<>(m("lookup_ref",cmd.toString(),"service_codes",q.serviceCodes(),"service_date",q.serviceDate().toString()));
  if(pkg!=null)wire.put("package_code",pkg);
  return ask(a,cmd,"TARIFF",q.payerRef(),null,q,"POST","/tariff-lookups",wire,(b,now)->{
   String cur=str(b,"currency");if(!cur.matches("[A-Z]{3}"))throw new Violation("malformed_response",List.of("currency"));
   String version=code(str(b,"tariff_version"),"tariff_version");
   List<Map<String,Object>> lines=new ArrayList<>();Set<String> seen=new HashSet<>();
   for(var x:maps(b,"lines",200)){
    String svc=code(str(x,"service_code"),"service_code");
    if(!q.serviceCodes().contains(svc)||!seen.add(svc))throw new Violation("malformed_response",List.of("service_code"));
    if(!(x.get("amount_minor") instanceof Number n)||n.longValue()<0||n.longValue()>999_999_999_999L||n.doubleValue()!=n.longValue())throw new Violation("malformed_response",List.of("amount_minor"));
    if(!(x.get("covered") instanceof Boolean cov))throw new Violation("malformed_response",List.of("covered"));
    lines.add(m("serviceCode",svc,"packageCode",code(str(x,"package_code"),"package_code"),"amountMinor",n.longValue(),"currency",cur,"covered",cov));
   }
   var missing=q.serviceCodes().stream().filter(x->!seen.contains(x)).toList();
   return new Answer(lines.isEmpty()?"NOT_FOUND":"PRICED","answered",version,m("source","PAYER","tariffVersion",version,"lines",lines,"missing",missing,"serviceDate",q.serviceDate().toString()),200,null);
  });
 }
 /** The approved prices of these services on a given day. */
 private List<Map<String,Object>> approvedTariffs(Actor a,String payer,List<String> services,LocalDate day,String pkg){
  return db.scoped(a,()->db.rows("SELECT id,package_code,service_code,label_en,label_fr,currency,amount_minor,covered,effective_from,effective_to,publication_ref,version FROM "+S+"uhc_tariffs "+
   "WHERE status='ACTIVE' AND source_ref=? AND service_code=ANY(?::text[]) AND (?::text IS NULL OR package_code=?) AND effective_from<=? AND (effective_to IS NULL OR effective_to>?) ORDER BY service_code,package_code",
   payer,services.toArray(String[]::new),pkg,pkg,day,day));
 }

 // ---- admin-approved packages and tariffs (shipped empty)
 public record TariffRequest(String sourceRef,String packageCode,String serviceCode,String labelEn,String labelFr,String currency,Long amountMinor,Boolean covered,
  LocalDate effectiveFrom,LocalDate effectiveTo,String publicationRef,String reason){}
 /** The tariffs, every revision included. */
 public Map<String,Object> tariffs(Actor a,String source){
  a.require(Perm.FINANCE_READ);
  if(source!=null)code(source,"sourceRef");
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"uhc_tariffs WHERE (?::text IS NULL OR source_ref=?) ORDER BY source_ref,package_code,service_code,revision DESC LIMIT 500",source,source)));
 }
 /** Drafts a published price, in the smallest unit of its currency. It is not used before another person approves it. */
 public Reply draftTariff(Actor a,UUID cmd,TariffRequest q){
  a.require(Perm.FINANCE_COMMAND);
  code(q.sourceRef(),"sourceRef");code(q.packageCode(),"packageCode");code(q.serviceCode(),"serviceCode");
  String en=text(q.labelEn(),"labelEn",2,160),fr=text(q.labelFr(),"labelFr",2,160);
  if(q.currency()==null||!q.currency().matches("[A-Z]{3}"))throw new Violation("invalid_field",List.of("currency"));
  if(q.amountMinor()==null||q.amountMinor()<0||q.amountMinor()>999_999_999_999L)throw new Violation("invalid_field",List.of("amountMinor"));
  need(q.covered(),"covered");need(q.effectiveFrom(),"effectiveFrom");
  if(q.effectiveTo()!=null&&!q.effectiveTo().isAfter(q.effectiveFrom()))throw new Violation("invalid_field",List.of("effectiveTo"));
  code(q.publicationRef(),"publicationRef");String why=reason(q.reason());
  return db.command(a,cmd,"UHC_TARIFF_DRAFT",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,62))::text",a.facility()+"|"+q.sourceRef()+"|"+q.packageCode()+"|"+q.serviceCode());
   if(!db.rows("SELECT id FROM "+S+"uhc_tariffs WHERE source_ref=? AND package_code=? AND service_code=? AND status='DRAFT'",q.sourceRef(),q.packageCode(),q.serviceCode()).isEmpty())throw new Violation("draft_exists");
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"uhc_tariffs WHERE source_ref=? AND package_code=? AND service_code=?",Integer.class,q.sourceRef(),q.packageCode(),q.serviceCode());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"uhc_tariffs(id,cell_id,facility_id,source_ref,package_code,service_code,revision,label_en,label_fr,currency,amount_minor,covered,effective_from,effective_to,publication_ref,status,created_by,reason) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?)",id,a.cell(),a.facility(),q.sourceRef(),q.packageCode(),q.serviceCode(),rev,en,fr,q.currency(),q.amountMinor(),q.covered(),q.effectiveFrom(),q.effectiveTo(),q.publicationRef(),a.id(),why);
   db.audit(a,cmd,"UHC_TARIFF",id,"DRAFTED",null,"DRAFT",1,m("source",q.sourceRef(),"revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"uhc_tariffs WHERE id=?",id));
  });
 }
 /** Another person approves or refuses. Approval retires the price in force in the same transaction. */
 public Reply decideTariff(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.FINANCE_APPROVE);boolean yes=need(d.approve(),"approve");String why=reason(d.reason());
  return db.command(a,cmd,"UHC_TARIFF_DECISION|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"uhc_tariffs WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   if(yes)for(var old:db.rows("SELECT id,version FROM "+S+"uhc_tariffs WHERE source_ref=? AND package_code=? AND service_code=? AND status='ACTIVE' FOR UPDATE",r.get("sourceRef"),r.get("packageCode"),r.get("serviceCode"))){
    db.jdbc.update("UPDATE "+S+"uhc_tariffs SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,"UHC_TARIFF",(UUID)old.get("id"),"RETIRED","ACTIVE","RETIRED",version(old)+1,m("by",id.toString()));
   }
   db.jdbc.update("UPDATE "+S+"uhc_tariffs SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"ACTIVE":"REJECTED",a.id(),id);
   db.audit(a,cmd,"UHC_TARIFF",id,yes?"ACTIVATED":"REJECTED","DRAFT",yes?"ACTIVE":"REJECTED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"uhc_tariffs WHERE id=?",id));
  });
 }
 /** Takes a price out of use, with a reason. */
 public Reply retireTariff(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.FINANCE_COMMAND);String why=reason(d.reason());
  return db.command(a,cmd,"UHC_TARIFF_RETIRE|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"uhc_tariffs WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   if(!"ACTIVE".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"uhc_tariffs SET status='RETIRED',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"UHC_TARIFF",id,"RETIRED","ACTIVE","RETIRED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"uhc_tariffs WHERE id=?",id));
  });
 }

 // ================================================================== UHC-F-P08: consumption stays closed
 /** The specification names the form fields of UHC-F-P08 but defines no consumption, release or reversal dataset in its event contracts, so nothing is sent. */
 public Map<String,Object> consumption(Actor a){
  a.require(Perm.COVERAGE_READ);
  return m("state","unconfigured","code","dataset_not_defined","sends",false);
 }
}
