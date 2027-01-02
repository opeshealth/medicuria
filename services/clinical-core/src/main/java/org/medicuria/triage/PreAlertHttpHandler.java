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
 * Ambulance pre-alerts (V843; contract contracts/openapi/medicuria-m03-emergency-pre-alerts-v1.yaml). Scope and actor come only from the
 * verified bearer.
 *   GET  /api/v1/triage/emergency/pre-alerts                 open, and recorded today (triage:read)
 *   POST /api/v1/triage/emergency/pre-alerts                 {commandId,what,from,etaMinutes} (triage:intake)
 *   POST /api/v1/triage/emergency/pre-alerts/{id}/close      {commandId,outcome ARRIVED|CANCELLED} (triage:intake)
 * Writes answer 201 (200 for a replay of the same command).
 */
@Controller
@RequestMapping({"/api/v1/triage/emergency/pre-alerts","/api/v1/triage/emergency/pre-alerts/{id}/close"})
public final class PreAlertHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String READ="triage:read",WRITE="triage:intake";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/emergency/pre-alerts(?:/("+U+")/close)?$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final int MAX_BODY=8192;

 private final BearerAdmission bearer;private final Function<TrustedAccessContext,PreAlerts> store;
 private final Function<TrustedAccessContext,ZoneId> zone;private final Clock clock;
 public PreAlertHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,PreAlerts> store,Function<TrustedAccessContext,ZoneId> zone,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.zone=Objects.requireNonNull(zone);this.clock=Objects.requireNonNull(clock);
 }
 private static void need(TrustedAccessContext a,String cap){if(!a.capabilities().contains(cap))throw new ConsultationJdbc.Refused("permission_denied");}
 static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "command_id_reused","already_closed","over_setting","conflict","serialization_conflict","lock_timeout"->409;
   case "constraint_violation"->422;
   default->503;
  };
 }
 private static void send(ClinicalExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){Object v=b.get(k);if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void exactly(Map<String,Object> b,Set<String> keys){if(!b.keySet().equals(keys))throw new IllegalArgumentException("fields");}

 /** One request: route, headers, bearer, then list, record or close. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String idText=m.group(1);String method=x.getRequestMethod();boolean write="POST".equals(method);
   if(!write&&!"GET".equals(method)||idText!=null&&!write){refuse(x,405,"method_not_allowed",rid);return;}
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
     need(a,READ);
     var rows=new ArrayList<Map<String,Object>>();
     for(var p:db.list(Resuscitations.midnight(now,zone.apply(a))))rows.add(PreAlerts.view(p));
     send(x,200,Map.of("preAlerts",rows),rid);return;
    }
    need(a,WRITE);
    PreAlerts.Result r;
    if(idText==null){
     exactly(b,Set.of("commandId","what","from","etaMinutes"));
     r=db.record(a,uuid(b.get("commandId")),text(b,"what"),text(b,"from"),PreAlerts.minutes(b.get("etaMinutes")),now);
    }else{
     exactly(b,Set.of("commandId","outcome"));
     r=db.close(a,uuid(b.get("commandId")),UUID.fromString(idText),text(b,"outcome"),now);
    }
    send(x,r.replayed()?200:201,Map.of("preAlert",PreAlerts.view(r.alert())),rid);
   }catch(ConsultationJdbc.Refused e){refuse(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
}
