package org.medicuria.incidents;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.nursing.NursingDb;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.nursing.NursingHttpHandler;
import org.medicuria.nursing.NursingJson;
import org.medicuria.nursing.NursingModuleGate;

/**
 * Patient-safety incident reports HTTP adapter (V514), riding the M10 gate like the ward round: disabled by default, every
 * request refused 503 module_not_authorized until MEDICURIA_M10_ENABLED=true AND a well-formed authorization ref are configured.
 * Scope comes only from the verified bearer; bodies are closed JSON. Contract: contracts/openapi/medicuria-incidents-v1.json.
 */
@Controller
@RequestMapping({"/api/v1/clinical/incidents","/api/v1/clinical/incidents/**"})
public final class IncidentHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return rawPath!=null&&rawPath.startsWith(B);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 private static final String B="/api/v1/clinical/incidents";
 private static final int MAX_BYTES=32768;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final java.util.regex.Pattern FOLLOW_UP=java.util.regex.Pattern.compile(java.util.regex.Pattern.quote(B)+"/("+U+")/(assign|close)");
 /** V1180: information added to one report, and the caller's own unfinished report. */
 private static final java.util.regex.Pattern ADDITIONS=java.util.regex.Pattern.compile(java.util.regex.Pattern.quote(B)+"/("+U+")/additions");
 private final BearerAdmission bearer;
 private final NursingHttpHandler.ScopedConnections connections;
 private final NursingModuleGate gate;
 private final Clock clock;
 public IncidentHttpHandler(BearerAdmission bearer,NursingHttpHandler.ScopedConnections connections,NursingModuleGate gate,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);
  this.gate=Objects.requireNonNull(gate);this.clock=Objects.requireNonNull(clock);
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static UUID optUuid(Map<String,Object> b,String k){return b.get(k)==null?null:uuid(b.get(k));}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static long num(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n)||n<0)throw new IllegalArgumentException(k);return n;}
 private static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 private static boolean optBool(Map<String,Object> b,String k){return b.get(k)==null?false:bool(b,k);}
 private static List<String> strList(Map<String,Object> b,String k){
  if(b.get(k)==null)return List.of();
  if(!(b.get(k) instanceof List<?> l))throw new IllegalArgumentException(k);
  List<String> out=new ArrayList<>();for(Object o:l){if(!(o instanceof String s))throw new IllegalArgumentException(k);out.add(s);}return out;
 }
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","maker_checker_violation","not_designated_receiver","not_sender","forbidden"->403;
   case "not_found"->404;
   case "version_conflict","conflict","command_id_reused","already_decided","already_accepted"->409;
   case "self_close_refused"->403;
   case "doctor_incident_reporting_off"->403; // the hospital switched off m10.doctor.mayReportIncidents
   case "invalid_request","invalid_content","invalid_incident","invalid_occurred_at","invalid_settings","invalid_filter","invalid_limit","invalid_note","invalid_reason","invalid_handover","constraint_violation","invalid_category","invalid_severity","always_on_notification_type","invalid_notification_type"->422;
   default->503;
  };
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String ok(Object o){return NursingJson.render(o);}

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   Optional<String> authRef=gate.authorizationRef();
   if(authRef.isEmpty()){send(x,503,ClinicalResponse.problem(503,NursingModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String path=uri.getRawPath();
   boolean isSettings=path.equals(B+"/settings");
   boolean isReports=path.equals(B);
   // V1120: POST {B}/{incidentId}/assign and POST {B}/{incidentId}/close
   java.util.regex.Matcher fu=FOLLOW_UP.matcher(path);
   boolean isFollowUp=fu.matches();
   if(isFollowUp&&!x.getRequestMethod().equals("POST")){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   java.util.regex.Matcher ad=ADDITIONS.matcher(path);
   boolean isAdditions=ad.matches(),isDrafts=path.equals(B+"/drafts");
   if(!isSettings&&!isReports&&!isFollowUp&&!isAdditions&&!isDrafts){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   boolean read=method.equals("GET");
   if(!read&&!method.equals("POST")){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   String scope=null;int limit=50;
   String q=uri.getRawQuery();
   if(q!=null){
    if(!isReports||!read){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
    Set<String> seen=new HashSet<>();
    for(String kv:q.split("&",-1)){
     String[] p=kv.split("=",2);
     if(p.length!=2||!seen.add(p[0])){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
     try{
      if(p[0].equals("scope")&&(p[1].equals("mine")||p[1].equals("unit")||p[1].equals("assigned")))scope=p[1];
      else if(p[0].equals("limit")&&p[1].matches("[1-9][0-9]{0,2}"))limit=Integer.parseInt(p[1]);
      else{send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
     }catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    }
    if(limit>100){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")||Integer.parseInt(len.get(0))>MAX_BYTES){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<org.medicuria.security.TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   var a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(MAX_BYTES+1);
    if(raw.length>MAX_BYTES||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=NursingJson.parseObject(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new IncidentJdbc(connections,authRef.get());
   try{
    if(isAdditions||isDrafts){
     var extras=new IncidentDraftsAndAdditions(connections,authRef.get());
     if(read){send(x,200,ok(isDrafts?extras.draft(a):extras.additions(a,UUID.fromString(ad.group(1)))),rid);return;}
     allow(body,isDrafts?Set.of("commandId","expectedVersion","content"):Set.of("commandId","text"),Set.of());
     var res=isDrafts?extras.saveDraft(a,uuid(body.get("commandId")),num(body,"expectedVersion"),body.get("content"))
      :extras.add(a,uuid(body.get("commandId")),UUID.fromString(ad.group(1)),text(body,"text"));
     Map<String,Object> m=new LinkedHashMap<>(res.body());m.put("replay",res.replayed());
     send(x,res.replayed()?200:201,ok(m),rid);return;
    }
    if(isSettings&&read){send(x,200,ok(svc.settings(a)),rid);return;}
    if(isSettings){
     allow(body,Set.of("commandId","expectedVersion","reviewDueHours","immediateAlertSeverities","reasonCode"),Set.of("doctorMayReportIncidents"));
     // doctorMayReportIncidents (0 or 1, m10.doctor.mayReportIncidents) is optional: left out, the value in force is kept
     Integer doctorMay=body.containsKey("doctorMayReportIncidents")?(int)num(body,"doctorMayReportIncidents"):null;
     var res=svc.changeSettings(a,uuid(body.get("commandId")),num(body,"expectedVersion"),(int)num(body,"reviewDueHours"),strList(body,"immediateAlertSeverities"),doctorMay,text(body,"reasonCode"),now);
     Map<String,Object> m=new LinkedHashMap<>(res.body());m.put("replay",res.replayed());
     send(x,res.replayed()?200:201,ok(m),rid);return;
    }
    if(read){send(x,200,ok(svc.list(a,scope,limit)),rid);return;}
    if(isFollowUp){
     boolean assign=fu.group(2).equals("assign");
     allow(body,assign?Set.of("commandId","expectedVersion","assigneeId"):Set.of("commandId","expectedVersion","note"),assign?Set.of("note"):Set.of());
     var res=svc.followUp(a,uuid(body.get("commandId")),UUID.fromString(fu.group(1)),assign?"ASSIGN":"CLOSE",num(body,"expectedVersion"),assign?uuid(body.get("assigneeId")):null,optText(body,"note"));
     Map<String,Object> m=new LinkedHashMap<>(res.body());m.put("replay",res.replayed());
     send(x,res.replayed()?200:201,ok(m),rid);return;
    }
    allow(body,Set.of("commandId","category","severity","description"),Set.of("immediateAction","place","unitId","encounterId","patientId","patientRef","occurredAt","witness","hideReporter","whyItHappened","affectedPerson","sequenceOfEvents","injuryAfter","vitalsAfter","examinedBy","whoWasTold","contributingFactors","prevention"));
    Instant occurred=null;
    if(body.get("occurredAt")!=null){try{occurred=Instant.parse(text(body,"occurredAt"));}catch(RuntimeException e){throw new IllegalArgumentException("occurredAt");}}
    var res=svc.report(a,uuid(body.get("commandId")),new IncidentJdbc.ReportInput(text(body,"category"),text(body,"severity"),text(body,"description"),optText(body,"immediateAction"),optText(body,"place"),optUuid(body,"unitId"),optUuid(body,"encounterId"),optUuid(body,"patientId"),optText(body,"patientRef"),occurred,optText(body,"witness"),optBool(body,"hideReporter"),optText(body,"whyItHappened"),new IncidentJdbc.Details(optText(body,"affectedPerson"),optText(body,"sequenceOfEvents"),optText(body,"injuryAfter"),optText(body,"vitalsAfter"),optText(body,"examinedBy"),optText(body,"whoWasTold"),optText(body,"contributingFactors"),optText(body,"prevention"))),now);
    Map<String,Object> m=new LinkedHashMap<>(res.body());m.put("replay",res.replayed());
    send(x,res.replayed()?200:201,ok(m),rid);
   }catch(Refused rf){
    int st=statusFor(rf.code());send(x,st,ClinicalResponse.problem(st,rf.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
