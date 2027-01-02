package org.medicuria.facility;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 structured-diagnosis HTTP adapter (opt-in; production OIDC/DB wiring is the integration lead's). Scope comes only from the verified bearer.
 *   GET  /api/v1/clinical/encounters/{id}/diagnoses              full lineage (superseded and erroneous rows included)
 *   GET  /api/v1/clinical/diagnoses/patients/{id}                diagnoses in force of one patient over every visit
 *   POST /api/v1/clinical/encounters/{id}/diagnoses              record     {commandId,patientId,codeSystem,code,display,certainty,role[,differentialOf,evidenceNoteRef,onsetOn]}
 *   POST /api/v1/clinical/diagnoses/{id}/correction              supersede  {commandId,codeSystem,code,display,certainty,role[,differentialOf,evidenceNoteRef,onsetOn]}
 *   POST /api/v1/clinical/diagnoses/{id}/error                   {reasonCode}
 * Clinician-entered only: there is no suggestion, inference or coding assistance.
 */
public final class DiagnosisHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:encounters/("+U+")/diagnoses|diagnoses/("+U+")/(correction|error)|diagnoses/patients/("+U+"))$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Clock clock;
 public DiagnosisHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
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
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static UUID optUuid(Map<String,Object> b,String k){return b.get(k)==null?null:uuid(b.get(k));}
 private static java.time.LocalDate optDate(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s)||!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw new IllegalArgumentException(k);
  try{return java.time.LocalDate.parse(s);}catch(java.time.format.DateTimeParseException e){throw new IllegalArgumentException(k);}
 }
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static final Set<String> ENTRY=Set.of("codeSystem","code","display","certainty","role");
 private static final Set<String> ENTRY_OPT=Set.of("differentialOf","evidenceNoteRef","onsetOn","codeVersion");
 private static DiagnosisJdbc.Entry entry(Map<String,Object> b){
  return new DiagnosisJdbc.Entry(text(b,"codeSystem"),text(b,"code"),text(b,"display"),text(b,"certainty"),text(b,"role"),optUuid(b,"differentialOf"),optUuid(b,"evidenceNoteRef"),optDate(b,"onsetOn"),b.get("codeVersion")==null?null:text(b,"codeVersion"));
 }
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;case "not_found"->404;
   case "primary_exists","code_already_recorded","command_id_reused","conflict","diagnosis_closed","patient_merged","invalid_differential"->409;
   case "invalid_diagnosis","invalid_icd10_code","differential_must_be_suspected","invalid_reason","constraint_violation"->422;
   default->503;
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. Rights are checked in {@link DiagnosisJdbc}. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   boolean onEncounter=m.group(1)!=null,ofPatient=m.group(4)!=null;
   String kind=ofPatient?"patient":onEncounter?(method.equals("GET")?"lineage":"record"):m.group(3);
   UUID id=UUID.fromString(ofPatient?m.group(4):onEncounter?m.group(1):m.group(2));
   boolean read=kind.equals("lineage")||ofPatient;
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
   var svc=new DiagnosisJdbc(connections.forActor(a));
   try{
    switch(kind){
     case "patient"->send(x,200,"{\"diagnoses\":"+render(svc.activeOfPatient(a,id))+"}",rid);
     case "lineage"->send(x,200,"{\"diagnoses\":"+render(svc.lineage(a,id))+"}",rid);
     case "record"->{
      allow(body,Set.of("commandId","patientId","codeSystem","code","display","certainty","role"),ENTRY_OPT);
      var r=svc.record(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),entry(body),now);
      send(x,r.replayed()?200:201,"{\"diagnosisId\":"+json(r.diagnosisId().toString())+",\"replay\":"+r.replayed()+"}",rid);}
     case "correction"->{
      Set<String> req=new HashSet<>(ENTRY);req.add("commandId");
      allow(body,req,ENTRY_OPT);
      var r=svc.supersede(a,uuid(body.get("commandId")),id,entry(body),now);
      send(x,r.replayed()?200:201,"{\"diagnosisId\":"+json(r.diagnosisId().toString())+",\"replay\":"+r.replayed()+"}",rid);}
     default->{
      allow(body,Set.of("reasonCode"),Set.of());
      svc.markEnteredInError(a,id,text(body,"reasonCode"),now);
      send(x,200,"{\"status\":\"ENTERED_IN_ERROR\"}",rid);}
    }
   }catch(DiagnosisJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(org.medicuria.persistence.RecordReasonRequired ask){send(x,409,ask.problem(),rid);
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
