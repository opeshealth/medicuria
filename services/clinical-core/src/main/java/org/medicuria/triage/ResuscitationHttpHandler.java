package org.medicuria.triage;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * The emergency resuscitation record (V531; contract contracts/openapi/medicuria-m03-emergency-resuscitation-v1.yaml). Scope and actor come only
 * from the verified bearer; every patient needs the caller's own evidence (triage:read), and a patient outside it answers 404.
 *   GET  /api/v1/triage/emergency/resuscitations                               running, and started or ended today (triage:read)
 *   GET  /api/v1/triage/emergency/files/{caseId}/resuscitation                 {"record":...|null} (triage:read)
 *   POST /api/v1/triage/emergency/files/{caseId}/resuscitation                 {commandId,patientId,leaderStaffId} (triage:assess)
 *   POST /api/v1/triage/emergency/files/{caseId}/resuscitation/entries         {commandId,kind,note} (triage:assess)
 *   POST /api/v1/triage/emergency/files/{caseId}/resuscitation/end             {commandId,result} (triage:assess)
 * Writes answer 201 (200 for a replay of the same command) with the record. Entries are only added; a correction is a new entry.
 */
@Controller
@RequestMapping({"/api/v1/triage/emergency/resuscitations","/api/v1/triage/emergency/files/{caseId}/resuscitation","/api/v1/triage/emergency/files/{caseId}/resuscitation/{action}"})
public final class ResuscitationHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String READ="triage:read",WRITE="triage:assess";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/emergency/(?:(resuscitations)|files/("+U+")/resuscitation(?:/(entries|end))?)$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final int MAX_BODY=4096;

 private final BearerAdmission bearer;private final Function<TrustedAccessContext,Resuscitations> store;
 private final TriageCommandHttpHandler.ClinicalEvidenceSource evidence;private final ConsultationEligibility.OpenCases openCases;
 private final Function<TrustedAccessContext,ZoneId> zone;private final Clock clock;
 public ResuscitationHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,Resuscitations> store,TriageCommandHttpHandler.ClinicalEvidenceSource evidence,
   ConsultationEligibility.OpenCases openCases,Function<TrustedAccessContext,ZoneId> zone,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.evidence=Objects.requireNonNull(evidence);
  this.openCases=Objects.requireNonNull(openCases);this.zone=Objects.requireNonNull(zone);this.clock=Objects.requireNonNull(clock);
 }
 private boolean covered(TrustedAccessContext a,UUID patient,Instant now){
  if(patient==null||!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,READ,now);
  return proof!=null&&proof.isPresent();
 }
 private static void need(TrustedAccessContext a,String cap){if(!a.capabilities().contains(cap))throw new ConsultationJdbc.Refused("permission_denied");}
 static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "command_id_reused","already_running","not_running","conflict","serialization_conflict","lock_timeout"->409;
   case "constraint_violation"->422;
   default->503;
  };
 }
 private static void send(ClinicalExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){
  if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");
  return UUID.fromString(s);
 }
 private static String text(Map<String,Object> b,String k){Object v=b.get(k);if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void exactly(Map<String,Object> b,Set<String> keys){if(!b.keySet().equals(keys))throw new IllegalArgumentException("fields");}
 private static Map<String,Object> wrap(Map<String,Object> record){var m=new LinkedHashMap<String,Object>();m.put("record",record);return m;}

 /** One request: route, headers, bearer, then the list, one record, or start, entry and end. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   boolean list=m.group(1)!=null;String tail=m.group(3);String method=x.getRequestMethod();
   boolean write="POST".equals(method);
   if(list&&!"GET".equals(method)||!list&&!write&&!"GET".equals(method)||tail!=null&&!write){refuse(x,405,"method_not_allowed",rid);return;}
   if(uri.getRawQuery()!=null){refuse(x,400,"invalid_request",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   if(write&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> b=Map.of();
   if(write){
    byte[] raw=x.getRequestBody().readNBytes(MAX_BODY+1);
    if(raw.length>MAX_BODY){refuse(x,413,"too_large",rid);return;}
    try{b=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
   }
   var db=store.apply(a);
   try{
    if(list){
     need(a,READ);
     var rows=new ArrayList<Map<String,Object>>();
     // A patient whose consent check gave no answer is counted, never named, so an outage does not look like "nobody".
     var unanswered=new HashSet<UUID>();
     for(var l:db.list(Resuscitations.midnight(now,zone.apply(a)))){
      if(!a.permittedPatientIds().contains(l.patientId()))continue;
      var asked=evidence.ask(a,l.patientId(),READ,now);
      if(asked.granted())rows.add(l.record());else if(asked.unanswered())unanswered.add(l.patientId());
     }
     send(x,200,Map.of("resuscitations",rows,"consentUnanswered",unanswered.size()),rid);return;
    }
    UUID caseId=UUID.fromString(m.group(2));
    if(!write){
     need(a,READ);
     var patient=db.patient(caseId);
     if(patient.isPresent()&&!covered(a,patient.get(),now))throw new ConsultationJdbc.Refused("not_found");
     send(x,200,wrap(patient.isEmpty()?null:db.read(caseId)),rid);return;
    }
    need(a,WRITE);
    Resuscitations.Result r;
    if(tail==null){
     exactly(b,Set.of("commandId","patientId","leaderStaffId"));
     UUID command=uuid(b.get("commandId")),patient=uuid(b.get("patientId")),leader=uuid(b.get("leaderStaffId"));
     if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
     var open=openCases.of(a.tenantId(),a.facilityId(),patient);
     if(open==null||!open.contains(caseId))throw new ConsultationJdbc.Refused("not_found");
     r=db.start(a,command,caseId,patient,leader,now);
    }else{
     var patient=db.patient(caseId);
     if(patient.isEmpty()){
      // no episode on this case: refuse without saying whether the case exists
      throw new ConsultationJdbc.Refused("not_running");
     }
     if(!covered(a,patient.get(),now))throw new ConsultationJdbc.Refused("not_found");
     if(tail.equals("entries")){
      exactly(b,Set.of("commandId","kind","note"));
      r=db.add(a,uuid(b.get("commandId")),caseId,text(b,"kind"),text(b,"note"),now);
     }else{
      exactly(b,Set.of("commandId","result"));
      r=db.end(a,uuid(b.get("commandId")),caseId,text(b,"result"),now);
     }
    }
    send(x,r.replayed()?200:201,wrap(r.record()),rid);
   }catch(ConsultationJdbc.Refused e){refuse(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
}
