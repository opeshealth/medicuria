package org.medicuria.facility;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 attachment-reference and professional-authority HTTP adapter (opt-in; production OIDC/DB wiring is the integration lead's). Scope comes only from the
 * verified bearer. Fail closed: this adapter never stores or scans bytes and never reveals a storage pointer.
 *   POST /api/v1/clinical/encounters/{id}/attachments        register   {commandId,patientId,noteRef,storageRef,contentSha256,mediaType,sizeBytes,consentRef}
 *   GET  /api/v1/clinical/notes/{id}/attachments             metadata of the note's references
 *   POST /api/v1/clinical/attachments/{id}/scan-result       {status,engine,reportSha256}   (external scanner identity only)
 *   POST /api/v1/clinical/attachments/{id}/consent-withdrawal {}
 *   GET  /api/v1/clinical/attachments/{id}/release           {releasable}
 *   POST /api/v1/clinical/authority-grants                   {commandId,practitionerId,credentialId,privilegeCode,evidenceRef,validFrom[,validUntil]}
 *   POST /api/v1/clinical/authority-grants/{id}/revocation   {reasonCode}
 */
public final class AttachmentAuthorityHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:(encounters)/("+U+")/attachments|(notes)/("+U+")/attachments|attachments/("+U+")/(scan-result|consent-withdrawal|release)|(authority-grants)|authority-grants/("+U+")/(revocation))$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final DiagnosisHttpHandler.ScopedConnections connections;private final Clock clock;
 public AttachmentAuthorityHttpHandler(BearerAdmission bearer,DiagnosisHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 private static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return json(o.toString());
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static long number(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n))throw new IllegalArgumentException(k);return n;}
 private static Instant time(Object v){if(!(v instanceof String s))throw new IllegalArgumentException("time");try{return Instant.parse(s);}catch(DateTimeParseException e){throw new IllegalArgumentException("time");}}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","self_scan_refused","self_grant_refused"->403;case "not_found"->404;
   case "command_id_reused","conflict","patient_merged","scan_already_recorded","already_withdrawn","already_revoked","credential_not_usable"->409;
   case "credential_required","invalid_attachment","invalid_scan_result","invalid_grant","invalid_reason","constraint_violation"->422;
   default->503;
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   String kind;UUID id=null;
   if(m.group(1)!=null){kind="register";id=UUID.fromString(m.group(2));}
   else if(m.group(3)!=null){kind="list";id=UUID.fromString(m.group(4));}
   else if(m.group(5)!=null){kind=m.group(6);id=UUID.fromString(m.group(5));}
   else if(m.group(7)!=null){kind="grant";}
   else{kind="revoke";id=UUID.fromString(m.group(8));}
   boolean read=kind.equals("list")||kind.equals("release");
   if(!method.equals(read?"GET":"POST")){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,3}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var conns=connections.forActor(a);
   try{
    switch(kind){
     case "register"->{
      allow(body,Set.of("commandId","patientId","noteRef","storageRef","contentSha256","mediaType","sizeBytes","consentRef"),Set.of());
      var reg=new AttachmentReferenceJdbc.Registration(uuid(body.get("noteRef")),text(body,"storageRef"),text(body,"contentSha256"),text(body,"mediaType"),number(body,"sizeBytes"),uuid(body.get("consentRef")));
      var r=new AttachmentReferenceJdbc(conns).register(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),reg,now);
      send(x,r.replayed()?200:201,"{\"attachmentId\":"+json(r.attachmentId().toString())+",\"scanStatus\":\"PENDING\",\"replay\":"+r.replayed()+"}",rid);}
     case "list"->send(x,200,"{\"attachments\":"+render(new AttachmentReferenceJdbc(conns).listForNote(a,id))+"}",rid);
     case "scan-result"->{
      allow(body,Set.of("status","engine","reportSha256"),Set.of());
      new AttachmentReferenceJdbc(conns).recordScanResult(a,id,new AttachmentReferenceJdbc.ScanResult(text(body,"status"),text(body,"engine"),text(body,"reportSha256")),now);
      send(x,200,"{\"status\":\"RECORDED\"}",rid);}
     case "consent-withdrawal"->{
      allow(body,Set.of(),Set.of());
      new AttachmentReferenceJdbc(conns).withdrawConsent(a,id,now);
      send(x,200,"{\"status\":\"CONSENT_WITHDRAWN\"}",rid);}
     case "release"->send(x,200,"{\"releasable\":"+new AttachmentReferenceJdbc(conns).isReleasable(a,id)+"}",rid);
     case "grant"->{
      allow(body,Set.of("commandId","practitionerId","credentialId","privilegeCode","evidenceRef","validFrom"),Set.of("validUntil"));
      var g=new ProfessionalAuthorityJdbc.Grant(uuid(body.get("practitionerId")),text(body,"privilegeCode"),text(body,"evidenceRef"),time(body.get("validFrom")),body.get("validUntil")==null?null:time(body.get("validUntil")),uuid(body.get("credentialId")));
      var r=new ProfessionalAuthorityJdbc(conns).grant(a,uuid(body.get("commandId")),g,now);
      send(x,r.replayed()?200:201,"{\"grantId\":"+json(r.grantId().toString())+",\"replay\":"+r.replayed()+"}",rid);}
     default->{
      allow(body,Set.of("reasonCode"),Set.of());
      new ProfessionalAuthorityJdbc(conns).revoke(a,id,text(body,"reasonCode"),now);
      send(x,200,"{\"status\":\"REVOKED\"}",rid);}
    }
   }catch(AttachmentReferenceJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(ProfessionalAuthorityJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
