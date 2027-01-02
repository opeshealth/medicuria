package org.medicuria.longitudinal;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * GET and POST /api/v1/clinical/orders/stay-work/{patientId}/{encounterId}: what is still open when a stay ends, and the decision for each line
 * ({@link StayOpenWork}). POST {commandId, lines:[{kind,id,decision}]}. Contract: contracts/openapi/medicuria-m05-doctor-desk-v1.json. Shares the mount of
 * {@link OrderSearchHttpHandler}. Scope and actor come only from the verified bearer.
 */
final class StayOpenWorkHttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern PATH=Pattern.compile("^/api/v1/clinical/orders/stay-work/("+U+")/("+U+")$");
 private static final int MAX_BODY=65536;
 private final BearerAdmission bearer;private final StayOpenWork work;private final Clock clock;
 StayOpenWorkHttpHandler(BearerAdmission bearer,StayOpenWork work,Clock clock){this.bearer=bearer;this.work=work;this.clock=clock;}
 static boolean handles(String rawPath){return PATH.matcher(rawPath).matches();}

 private static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;
   case "not_found"->404;
   case "command_id_reused","no_longer_open","conflict","serialization_conflict","lock_timeout"->409;
   case "invalid_decision","constraint_violation"->422;
   default->503;
  };
 }
 private static void problem(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}

 void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();var m=PATH.matcher(uri.getRawPath());
   if(!m.matches()||uri.getRawFragment()!=null){problem(x,404,"not_found",rid);return;}
   boolean write="POST".equals(x.getRequestMethod());
   if(!write&&!"GET".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:OrderSearchHttpHandler.FORBIDDEN)if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   if(uri.getRawQuery()!=null){problem(x,400,"invalid_request",rid);return;}
   if(write&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){problem(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   UUID patient=UUID.fromString(m.group(1)),encounter=UUID.fromString(m.group(2));
   try{
    if(!write){ClinicalResponse.send(x,200,ContentJson.canonical(work.list(a,patient,encounter)),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(MAX_BODY+1);
    if(raw.length>MAX_BODY){problem(x,413,"too_large",rid);return;}
    Map<String,Object> b=ContentJson.object(ContentJson.parse(raw));
    if(!b.keySet().equals(Set.of("commandId","lines")))throw new IllegalArgumentException("fields");
    List<StayOpenWork.Choice> choices=new ArrayList<>();
    for(var l:ContentJson.objects(b.get("lines"))){
     if(!l.keySet().equals(Set.of("kind","id","decision"))||!(l.get("kind") instanceof String kind)||!Set.of("CANCEL","KEEP").contains(l.get("decision")))throw new IllegalArgumentException("line");
     choices.add(new StayOpenWork.Choice(kind,uuid(l.get("id")),"CANCEL".equals(l.get("decision"))));
    }
    ClinicalResponse.send(x,200,ContentJson.canonical(work.decide(a,uuid(b.get("commandId")),patient,encounter,choices,now)),rid);
   }catch(DoctorDeskRefused e){problem(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){problem(x,400,"invalid_request",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
}
