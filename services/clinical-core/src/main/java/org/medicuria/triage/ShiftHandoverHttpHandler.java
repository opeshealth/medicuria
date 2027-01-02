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
 * The emergency shift handover (V640; contract contracts/openapi/medicuria-m03-emergency-shift-handover-v1.yaml). Scope and actor come only
 * from the verified bearer; a listed patient the reader has no evidence for is left out (counted in patientsNotShown).
 *   GET  /api/v1/triage/emergency/handovers                    waiting, and written today (triage:read)
 *   GET  /api/v1/triage/emergency/handovers/{id}               {"handover":...} (triage:read)
 *   POST /api/v1/triage/emergency/handovers                    {commandId,message,patients} (triage:assess)
 *   POST /api/v1/triage/emergency/handovers/{id}/accept        {commandId} (triage:assess); never by the writer
 * Writes answer 201 (200 for a replay of the same command).
 */
@Controller
@RequestMapping({"/api/v1/triage/emergency/handovers","/api/v1/triage/emergency/handovers/{id}","/api/v1/triage/emergency/handovers/{id}/accept"})
public final class ShiftHandoverHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String READ="triage:read",WRITE="triage:assess";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/emergency/handovers(?:/("+U+")(/accept)?)?$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final int MAX_BODY=32768;

 private final BearerAdmission bearer;private final Function<TrustedAccessContext,ShiftHandovers> store;
 private final TriageCommandHttpHandler.ClinicalEvidenceSource evidence;private final ConsultationEligibility.OpenCases openCases;
 private final Function<TrustedAccessContext,ZoneId> zone;private final Clock clock;
 public ShiftHandoverHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,ShiftHandovers> store,TriageCommandHttpHandler.ClinicalEvidenceSource evidence,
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
   case "permission_denied","forbidden","own_handover"->403;case "not_found"->404;
   case "command_id_reused","already_accepted","conflict","serialization_conflict","lock_timeout"->409;
   case "constraint_violation"->422;
   default->503;
  };
 }
 private static void send(ClinicalExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){Object v=b.get(k);if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void exactly(Map<String,Object> b,Set<String> keys){if(!b.keySet().equals(keys))throw new IllegalArgumentException("fields");}

 /** One request: route, headers, bearer, then list, read, write or accept. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String idText=m.group(1);boolean accept=m.group(2)!=null;String method=x.getRequestMethod();
   boolean write="POST".equals(method);
   if(!write&&!"GET".equals(method)||accept&&!write||idText!=null&&!accept&&write){refuse(x,405,"method_not_allowed",rid);return;}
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
    // The shared reader stops at 400 characters a text: that is six patients, so a normal department could never hand over.
    try{b=org.medicuria.http.StrictJson.parse(raw,16,ShiftHandoverRecord.TEXT_MAX);}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
   }
   var db=store.apply(a);
   java.util.function.Predicate<UUID> visible=p->covered(a,p,now);
   try{
    if(!write){
     need(a,READ);
     if(idText==null){
      var rows=new ArrayList<Map<String,Object>>();
      for(var s:db.list(Resuscitations.midnight(now,zone.apply(a))))rows.add(ShiftHandoverRecord.view(s,visible));
      send(x,200,Map.of("handovers",rows),rid);return;
     }
     var s=db.read(UUID.fromString(idText)).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
     send(x,200,Map.of("handover",ShiftHandoverRecord.view(s,visible)),rid);return;
    }
    need(a,WRITE);
    ShiftHandovers.Result r;
    if(!accept){
     exactly(b,Set.of("commandId","message","patients"));
     var patients=ShiftHandoverRecord.patients(text(b,"patients"));
     for(var p:patients){
      if(!covered(a,p.patientId(),now))throw new ConsultationJdbc.Refused("not_found");
      var open=openCases.of(a.tenantId(),a.facilityId(),p.patientId());
      // A patient the doctor has taken over is no open triage work any more, but is still in the department and is handed over with the others.
      if((open==null||!open.contains(p.caseId()))&&!db.known(p.caseId(),p.patientId()))throw new ConsultationJdbc.Refused("not_found");
     }
     r=db.write(a,uuid(b.get("commandId")),text(b,"message"),patients,zone.apply(a),now);
    }else{
     exactly(b,Set.of("commandId"));
     r=db.accept(a,uuid(b.get("commandId")),UUID.fromString(idText),now);
    }
    send(x,r.replayed()?200:201,Map.of("handover",ShiftHandoverRecord.view(r.stored(),visible)),rid);
   }catch(ConsultationJdbc.Refused e){refuse(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
}
