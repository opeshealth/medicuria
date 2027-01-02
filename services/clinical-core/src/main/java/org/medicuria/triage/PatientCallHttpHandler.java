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
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * Calls to patients (V800; contract contracts/openapi/medicuria-m05-patient-calls-v1.json). Scope and actor come only from the verified
 * bearer; the patient must be in the caller's care scope (with clinical evidence), otherwise 404.
 *   GET  /api/v1/triage/patient-calls/patients/{patientId}   {"calls":[...]} newest first (triage:read)
 *   POST /api/v1/triage/patient-calls                       {commandId,patientId,outcome,message?,regarding?,numberDialled?}
 *                                                           (triage:receive or triage:queue); 201, 200 for a replay of the same command
 */
@Controller
@RequestMapping({"/api/v1/triage/patient-calls","/api/v1/triage/patient-calls/patients/{patientId}"})
public final class PatientCallHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String READ="triage:read";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/patient-calls(?:/patients/("+U+"))?$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final int MAX_BODY=8192;

 private final BearerAdmission bearer;private final Function<TrustedAccessContext,PatientCalls> store;
 private final TriageCommandHttpHandler.ClinicalEvidenceSource evidence;private final Clock clock;
 public PatientCallHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,PatientCalls> store,TriageCommandHttpHandler.ClinicalEvidenceSource evidence,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.evidence=Objects.requireNonNull(evidence);this.clock=Objects.requireNonNull(clock);
 }
 private boolean covered(TrustedAccessContext a,UUID patient,Instant now){
  if(patient==null||!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,READ,now);
  return proof!=null&&proof.isPresent();
 }
 static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "command_id_reused","conflict","serialization_conflict","lock_timeout"->409;
   case "constraint_violation"->422;
   default->503;
  };
 }
 static Map<String,Object> view(PatientCalls.Call k){
  var m=new LinkedHashMap<String,Object>();
  m.put("callId",k.callId());m.put("patientId",k.patientId());m.put("outcome",k.outcome());m.put("message",k.message());m.put("regarding",k.regarding());
  m.put("numberDialled",k.numberDialled());m.put("calledBy",k.calledBy());m.put("calledAt",k.calledAt());
  return m;
 }
 private static void send(ClinicalExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String opt(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}

 /** One request: route, headers, bearer, then the call list of a patient or one new call. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String patientText=m.group(1),method=x.getRequestMethod();
   boolean write=patientText==null;
   if(write?!"POST".equals(method):!"GET".equals(method)){refuse(x,405,"method_not_allowed",rid);return;}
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
    if(!write){
     if(!a.capabilities().contains(READ))throw new ConsultationJdbc.Refused("permission_denied");
     UUID patient=UUID.fromString(patientText);
     if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
     send(x,200,Map.of("calls",db.history(patient).stream().map(PatientCallHttpHandler::view).toList()),rid);return;
    }
    if(!a.capabilities().contains("triage:receive")&&!a.capabilities().contains("triage:queue"))throw new ConsultationJdbc.Refused("permission_denied");
    if(!b.keySet().containsAll(Set.of("commandId","patientId","outcome"))||!Set.of("commandId","patientId","outcome","message","regarding","numberDialled").containsAll(b.keySet()))
     throw new IllegalArgumentException("fields");
    UUID patient=uuid(b.get("patientId"));
    if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
    var r=db.record(a,uuid(b.get("commandId")),patient,opt(b,"outcome"),opt(b,"message"),opt(b,"regarding"),opt(b,"numberDialled"),now);
    var out=new LinkedHashMap<String,Object>(view(r.call()));out.put("replay",r.replayed());
    send(x,r.replayed()?200:201,out,rid);
   }catch(ConsultationJdbc.Refused e){refuse(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
}
