package org.synqoria.registration;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import org.synqoria.http.BearerAdmission;
import org.synqoria.http.ClinicalResponse;
import org.synqoria.security.TrustedAccessContext;

/**
 * M01 authenticated HTTP adapter for patient registration and identity lifecycle. Opt-in, like the longitudinal adapter: no production OIDC or
 * database wiring is shipped here. Tenant, facility and actor come ONLY from the verified bearer; the caller supplies the patient in the URL and
 * a closed set of body fields. Routes (all under /api/v1/clinical/patients):
 *   POST ""                              register (provisional)         GET ""?limit&after  keyset page
 *   GET  "/{id}"                         read with lineage              POST "/{id}/demographics"  update or correction
 *   POST "/{id}/identity-verification"   maker-checker verification     POST "/merge-requests"  propose a merge (never merges)
 *   POST "/merge-requests/{id}/decision" a DIFFERENT person decides
 */
public final class PatientRegistryHttpHandler implements HttpHandler {
 /** Facility/shift/grant posture the registration policy needs; supplied by the verified workforce source, never by the request. */
 public interface Posture { boolean facilityActive(TrustedAccessContext a); boolean shiftValid(TrustedAccessContext a,Instant now); boolean grantsCurrent(TrustedAccessContext a,Instant now); }
 /** Opens a transaction already bound to the actor's scope (ScopedDbTransaction.bind). */
 public interface ScopedConnections { RegistrationJdbc.Connections forActor(TrustedAccessContext a); }

 private static final String BASE="/api/v1/clinical/patients";
 private static final Pattern UUID_RE=Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
 private static final Pattern ROUTE=Pattern.compile("^"+BASE+"(?:/(merge-requests)(?:/("+UUID_RE.pattern()+")/(decision))?|/("+UUID_RE.pattern()+")(?:/(demographics|identity-verification|duplicate-candidates|lineage))?|/(unmerge-requests)(?:/("+UUID_RE.pattern()+")/(decision))?|/(merge-queue))?$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Posture posture;private final Clock clock;
 private final byte[] fingerprintKey;
 public PatientRegistryHttpHandler(BearerAdmission bearer,ScopedConnections connections,Posture posture,Clock clock,byte[] serverFingerprintKey){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.posture=Objects.requireNonNull(posture);this.clock=Objects.requireNonNull(clock);
  if(serverFingerprintKey==null||serverFingerprintKey.length<32)throw new IllegalArgumentException("server fingerprint key required");
  this.fingerprintKey=serverFingerprintKey.clone();
 }

 /** Strict flat JSON object: unique keys, string/integer/boolean/null values, bounded. Anything else is refused. */
 public static Map<String,Object> parse(byte[] raw){
  String s;
  try{s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(raw)).toString();}
  catch(java.nio.charset.CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  int[] i={0};
  ws(s,i);if(i[0]>=s.length()||s.charAt(i[0])!='{')throw new IllegalArgumentException("object");i[0]++;
  Map<String,Object> out=new LinkedHashMap<>();ws(s,i);
  if(s.charAt(i[0])=='}'){i[0]++;}
  else while(true){
   ws(s,i);String k=str(s,i);ws(s,i);if(s.charAt(i[0]++)!=':')throw new IllegalArgumentException("colon");ws(s,i);
   Object v;char c=s.charAt(i[0]);
   if(c=='"')v=str(s,i);
   else if(s.startsWith("true",i[0])){v=Boolean.TRUE;i[0]+=4;}
   else if(s.startsWith("false",i[0])){v=Boolean.FALSE;i[0]+=5;}
   else if(s.startsWith("null",i[0])){v=null;i[0]+=4;}
   else{int st=i[0];while(i[0]<s.length()&&(Character.isDigit(s.charAt(i[0]))||s.charAt(i[0])=='-'))i[0]++;String n=s.substring(st,i[0]);
    if(!n.matches("-?(0|[1-9][0-9]{0,15})"))throw new IllegalArgumentException("number");v=Long.parseLong(n);}
   if(out.containsKey(k)||out.size()>=16)throw new IllegalArgumentException("duplicate or too many keys");
   out.put(k,v);ws(s,i);char d=s.charAt(i[0]++);if(d=='}')break;if(d!=',')throw new IllegalArgumentException("separator");
  }
  ws(s,i);if(i[0]!=s.length())throw new IllegalArgumentException("trailing data");
  return out;
 }
 private static void ws(String s,int[] i){while(i[0]<s.length()&&(s.charAt(i[0])==' '||s.charAt(i[0])=='\n'||s.charAt(i[0])=='\r'||s.charAt(i[0])=='\t'))i[0]++;}
 private static String str(String s,int[] i){
  if(s.charAt(i[0]++)!='"')throw new IllegalArgumentException("string");StringBuilder b=new StringBuilder();
  while(true){
   char c=s.charAt(i[0]++);
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c=='\\'){char e=s.charAt(i[0]++);switch(e){case '"'->b.append('"');case '\\'->b.append('\\');case '/'->b.append('/');case 'n'->b.append('\n');case 't'->b.append('\t');
    default->throw new IllegalArgumentException("escape");}}
   else b.append(c);
   if(b.length()>400)throw new IllegalArgumentException("long");
  }
 }
 private static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return json(o.toString());
 }
 private static UUID uuid(Object v){
  if(!(v instanceof String s)||!UUID_RE.matcher(s).matches())throw new IllegalArgumentException("uuid");return UUID.fromString(s);
 }
 private static String text(Map<String,Object> b,String k,boolean required){
  Object v=b.get(k);if(v==null){if(required)throw new IllegalArgumentException(k);return null;}
  if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;
 }
 private static long number(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n)||n<1)throw new IllegalArgumentException(k);return n;}
 private static void allow(Map<String,Object> b,String... keys){if(!Set.of(keys).containsAll(b.keySet()))throw new IllegalArgumentException("unknown field");}
 private static RegistrationDraft draft(Map<String,Object> b){
  Object age=b.get("estimatedAgeYears");
  if(age!=null&&!(age instanceof Long))throw new IllegalArgumentException("age");
  String dob=text(b,"dateOfBirth",false);
  Boolean cleared=b.get("duplicateReviewCleared") instanceof Boolean x?x:Boolean.FALSE;
  return new RegistrationDraft(text(b,"legalName",false),dob==null?null:LocalDate.parse(dob),age==null?null:Math.toIntExact((Long)age),
   RegistrationDraft.BirthInformation.valueOf(text(b,"birthInformation",true)),text(b,"language",true),cleared);
 }
 private byte[] fingerprint(UUID command,RegistrationDraft d){
  try{
   var mac=javax.crypto.Mac.getInstance("HmacSHA256");mac.init(new javax.crypto.spec.SecretKeySpec(fingerprintKey,"HmacSHA256"));
   return mac.doFinal((command+"|"+d.legalName()+"|"+d.dateOfBirth()+"|"+d.estimatedAgeYears()+"|"+d.birthInformation()+"|"+d.language()).getBytes(StandardCharsets.UTF_8));
  }catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }

 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;case "not_found"->404;
   case "stale_revision","command_id_reused","conflict","already_decided","stale_merge_basis","patient_merged","not_provisional","verified_requires_correction","maker_checker_same_person","not_merged"->409;
   case "invalid_reason","invalid_evidence","implausible_birth_date","invalid_limit","invalid_cursor","invalid_lookup","same_patient","constraint_violation"->422;
   default->503;
  };
 }

 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   URI uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean merge=m.group(1)!=null,decision=m.group(3)!=null;UUID patient=m.group(4)==null?null:UUID.fromString(m.group(4));String sub=m.group(5);
   String method=x.getRequestMethod();
   boolean cand="duplicate-candidates".equals(sub),lineage="lineage".equals(sub),unmerge=m.group(6)!=null,unmergeDecision=m.group(8)!=null,queue=m.group(9)!=null;
   boolean isWrite=merge||unmerge?(method.equals("POST")):queue?false:(patient==null?method.equals("POST")&&uri.getRawQuery()==null:sub!=null&&!cand&&!lineage&&method.equals("POST"));
   boolean isRead=!merge&&!unmerge&&method.equals("GET")&&(queue||sub==null||cand||lineage);
   if(!isWrite&&!isRead){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   Map<String,Object> body=null;
   if(isWrite){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(Integer.parseInt(len.get(0))>8192){send(x,413,ClinicalResponse.problem(413,"too_large"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   if(isWrite){
    byte[] raw=x.getRequestBody().readNBytes(8193);
    if(raw.length>8192||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new PatientIdentityJdbc(connections.forActor(a));
   try{
    if(isRead&&(queue||lineage)){if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");send(x,200,render(queue?svc.mergeQueue(a):svc.lineage(a,patient)),rid);return;}
    if(unmerge&&!unmergeDecision){
     allow(body,"commandId","sourcePatientId","evidenceRef");
     UUID req=svc.requestUnmerge(a,uuid(body.get("commandId")),UUID.randomUUID(),uuid(body.get("sourcePatientId")),text(body,"evidenceRef",true),now);
     send(x,201,"{\"requestId\":"+json(req.toString())+",\"status\":\"PENDING\",\"replay\":false}",rid);return;
    }
    if(unmergeDecision){
     allow(body,"commandId","approve","reasonCode");
     if(!(body.get("approve") instanceof Boolean ap))throw new IllegalArgumentException("approve");
     var done=svc.decideUnmerge(a,uuid(body.get("commandId")),UUID.fromString(m.group(7)),ap,text(body,"reasonCode",true),now);
     send(x,200,"{\"status\":"+json(ap?"APPROVED":"REJECTED")+",\"revision\":"+done.revision()+",\"replay\":"+done.replayed()+"}",rid);return;
    }
    if(isRead&&patient==null){
     int limit=25;String after=null;String q=uri.getRawQuery();
     if(q!=null)for(String kv:q.split("&",-1)){int e=kv.indexOf('=');if(e<1)throw new IllegalArgumentException("query");String k=kv.substring(0,e),v=kv.substring(e+1);
      if(k.equals("limit")&&v.matches("[0-9]{1,3}"))limit=Integer.parseInt(v);else if(k.equals("after")&&v.matches("[A-Za-z0-9_-]{1,120}"))after=v;else throw new IllegalArgumentException("query");}
     send(x,200,render(svc.page(a,limit,after)),rid);return;
    }
    if(isRead&&cand){if(uri.getRawQuery()!=null)throw new IllegalArgumentException("query");Map<String,Object> o=new LinkedHashMap<>();o.put("items",svc.reviewCandidates(a,patient,20));send(x,200,render(o),rid);return;}
    if(isRead){send(x,200,render(svc.read(a,patient)),rid);return;}
    if(patient==null&&!merge){ // register
     allow(body,"commandId","legalName","dateOfBirth","estimatedAgeYears","birthInformation","language","duplicateReviewCleared");
     UUID command=uuid(body.get("commandId"));RegistrationDraft d=draft(body);UUID newPatient=UUID.randomUUID();
     var cmd=new RegistrationCommand(newPatient,command,rid,fingerprint(command,d),d,now);
     var r=new RegistrationJdbc(connections.forActor(a)).create(a,cmd,posture.facilityActive(a),posture.shiftValid(a,now),posture.grantsCurrent(a,now),false,now);
     switch(r.state()){
      case COMMITTED->send(x,201,"{\"patientId\":"+json(r.patientId().toString())+",\"identityStatus\":\"PROVISIONAL\",\"revision\":1}",rid);
      case REJECTED->send(x,403,ClinicalResponse.problem(403,"registration_refused"),rid);
      default->send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);
     }
     return;
    }
    PatientIdentityJdbc.Outcome out;
    if(merge&&!decision){
     allow(body,"commandId","sourcePatientId","targetPatientId","evidenceRef");
     UUID req=UUID.randomUUID();
     out=svc.requestMerge(a,uuid(body.get("commandId")),req,uuid(body.get("sourcePatientId")),uuid(body.get("targetPatientId")),text(body,"evidenceRef",true),now);
     send(x,out.replayed()?200:201,"{\"requestId\":"+json(req.toString())+",\"status\":\"PENDING\",\"replay\":"+out.replayed()+"}",rid);return;
    }
    if(decision){
     allow(body,"commandId","approve","reasonCode");
     if(!(body.get("approve") instanceof Boolean ap))throw new IllegalArgumentException("approve");
     out=svc.decideMerge(a,uuid(body.get("commandId")),UUID.fromString(m.group(2)),ap,text(body,"reasonCode",true),now);
     send(x,200,"{\"status\":"+json(ap?"APPROVED":"REJECTED")+",\"revision\":"+out.revision()+",\"replay\":"+out.replayed()+"}",rid);return;
    }
    if("demographics".equals(sub)){
     allow(body,"commandId","expectedRevision","correction","reasonCode","legalName","dateOfBirth","estimatedAgeYears","birthInformation","language");
     boolean corr=body.get("correction") instanceof Boolean c&&c;
     Map<String,Object> forDraft=new LinkedHashMap<>(body);forDraft.put("duplicateReviewCleared",Boolean.TRUE);
     out=svc.changeDemographics(a,uuid(body.get("commandId")),patient,number(body,"expectedRevision"),draft(forDraft),corr,text(body,"reasonCode",true),now);
    }else{
     allow(body,"commandId","expectedRevision","evidenceRef");
     out=svc.verifyIdentity(a,uuid(body.get("commandId")),patient,number(body,"expectedRevision"),text(body,"evidenceRef",true),now);
    }
    send(x,200,"{\"revision\":"+out.revision()+",\"replay\":"+out.replayed()+"}",rid);
   }catch(PatientIdentityJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException|java.time.DateTimeException|ArithmeticException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
