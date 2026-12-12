package org.medicuria.charts;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * Bedside clinical charts HTTP adapter (V500/R500, {@link ClinicalChartsJdbc}). Scope comes only from the verified bearer; bodies are closed
 * flat JSON. Every write needs a command id, given as the Idempotency-Key header or the body field commandId (both must agree when both are
 * sent). Every void body is {commandId?,reason}. All routes under /api/v1/clinical/charts:
 *   GET  /encounters/{id}/fluid-balance[?from=&amp;to=]   hour rows, running 24h totals, entries (clinical_chart:read)
 *   POST /encounters/{id}/fluid-entries                 {patientId,direction,routeCode,volumeMl,occurredAt,note?}
 *   GET|POST /patients/{id}/wounds                      {site,woundType,onsetOn?,note?}
 *   POST /wounds/{id}/assessments                       {assessedAt,lengthMm?,widthMm?,depthMm?,exudate?,tissueType?,dressing?,nextDressingDue?,photoRef?,note?}
 *   GET|POST /patients/{id}/growth                      {measuredAt,weightKg?,lengthCm?,lengthPosition?,headCircumferenceCm?,muacCm?,note?}
 *   GET|POST /patients/{id}/immunisations               {vaccineCode,vaccineDisplay?,doseNumber,administeredOn,lotNumber,siteCode,routeCode,givenBy?,adverseEventNoted,adverseEventNote?}
 *   GET|POST /immunisation-schedule                     {vaccineCode,vaccineDisplay,doseNumber,dueAgeDays,overdueAfterDays?} (immunisation_schedule:manage)
 *   GET|POST /encounters/{id}/labours                   {patientId}
 *   GET  /labours/{id}                                  partograph series, display-only alert/action lines, deliveries
 *   POST /labours/{id}/observations                     partograph observation
 *   POST /labours/{id}/deliveries                       delivery record
 *   POST /{fluid-entries|wounds|wound-assessments|growth|immunisations|immunisation-schedule|labours|partograph-observations|deliveries}/{id}/void
 * Writes need clinical_chart:record; a void needs clinical_chart:void unless the caller recorded the entry.
 */
public final class ClinicalChartsHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String B="/api/v1/clinical/charts";
 private record Route(String method,Pattern pattern,String kind){}
 private static Route r(String method,String path,String kind){return new Route(method,Pattern.compile("^"+B+path+"$"),kind);}
 private static final List<Route> ROUTES=List.of(
  r("GET","/encounters/("+U+")/fluid-balance","fluid.chart"),r("POST","/encounters/("+U+")/fluid-entries","fluid.record"),
  r("GET","/patients/("+U+")/wounds","wound.list"),r("POST","/patients/("+U+")/wounds","wound.record"),r("POST","/wounds/("+U+")/assessments","wound.assess"),
  r("GET","/patients/("+U+")/growth","growth.list"),r("POST","/patients/("+U+")/growth","growth.record"),
  r("GET","/patients/("+U+")/immunisations","imm.list"),r("POST","/patients/("+U+")/immunisations","imm.record"),
  r("GET","/immunisation-schedule","schedule.list"),r("POST","/immunisation-schedule","schedule.add"),
  r("GET","/encounters/("+U+")/labours","labour.list"),r("POST","/encounters/("+U+")/labours","labour.open"),r("GET","/labours/("+U+")","labour.get"),
  r("POST","/labours/("+U+")/observations","labour.observe"),r("POST","/labours/("+U+")/deliveries","labour.deliver"),
  r("POST","/(fluid-entries|wounds|wound-assessments|growth|immunisations|immunisation-schedule|labours|partograph-observations|deliveries)/("+U+")/void","void"));
 private static final Map<String,ClinicalChartsJdbc.Kind> VOID_KINDS=Map.of(
  "fluid-entries",ClinicalChartsJdbc.Kind.FLUID,"wounds",ClinicalChartsJdbc.Kind.WOUND,"wound-assessments",ClinicalChartsJdbc.Kind.WOUND_ASSESSMENT,
  "growth",ClinicalChartsJdbc.Kind.GROWTH,"immunisations",ClinicalChartsJdbc.Kind.IMMUNISATION,"immunisation-schedule",ClinicalChartsJdbc.Kind.SCHEDULE_ITEM,
  "labours",ClinicalChartsJdbc.Kind.LABOUR,"partograph-observations",ClinicalChartsJdbc.Kind.PARTOGRAPH,"deliveries",ClinicalChartsJdbc.Kind.DELIVERY);
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){
  if(rawPath==null||!rawPath.startsWith(B+"/"))return false;
  for(Route rt:ROUTES)if(rt.pattern().matcher(rawPath).matches())return true;
  return false;
 }

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public ClinicalChartsHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }

 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "invalid_request"->400;
   case "command_id_reused","conflict","already_voided","record_voided","patient_merged","encounter_not_in_bed","encounter_patient_mismatch",
        "dose_already_recorded","labour_open_exists","baby_already_recorded","schedule_item_exists"->409;
   case "invalid_input","invalid_reason"->422;
   default->503;
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String problem(int st,String code){return ClinicalResponse.problem(st,code);}
 private static String result(ClinicalChartsJdbc.Result r){
  Map<String,Object> m=new LinkedHashMap<>();m.put("id",r.id().toString());m.put("replay",r.replayed());return ChartsJson.render(m);
 }

 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   String path=uri.getRawPath();
   if(uri.getRawFragment()!=null||path==null){send(x,404,problem(404,"not_found"),rid);return;}
   Route route=null;Matcher m=null;boolean pathMatched=false;
   for(Route rt:ROUTES){Matcher mm=rt.pattern().matcher(path);if(mm.matches()){pathMatched=true;if(rt.method().equals(x.getRequestMethod())){route=rt;m=mm;break;}}}
   if(route==null){send(x,pathMatched?405:404,problem(pathMatched?405:404,pathMatched?"method_not_allowed":"not_found"),rid);return;}
   String kind=route.kind();boolean read=route.method().equals("GET");
   // a query string is allowed only on the fluid chart, and only from/to (ISO-8601 instants)
   Instant from=null,to=null;
   String q=uri.getRawQuery();
   if(q!=null){
    if(!kind.equals("fluid.chart")){send(x,400,problem(400,"invalid_request"),rid);return;}
    Set<String> seen=new HashSet<>();
    for(String kv:q.split("&",-1)){
     String[] p=kv.split("=",2);
     if(p.length!=2||!seen.add(p[0])||p[1].length()>40){send(x,400,problem(400,"invalid_request"),rid);return;}
     try{
      Instant v=Instant.parse(java.net.URLDecoder.decode(p[1],java.nio.charset.StandardCharsets.UTF_8));
      if(p[0].equals("from"))from=v;else if(p[0].equals("to"))to=v;else{send(x,400,problem(400,"invalid_request"),rid);return;}
     }catch(DateTimeParseException|IllegalArgumentException e){send(x,400,problem(400,"invalid_request"),rid);return;}
    }
   }
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")||Integer.parseInt(len.get(0))>ChartsJson.MAX_BYTES){send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||h.containsKey("Idempotency-Key")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;UUID command=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(ChartsJson.MAX_BYTES+1);
    if(raw.length>ChartsJson.MAX_BYTES||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,problem(400,"invalid_request"),rid);return;}
    try{body=new LinkedHashMap<>(ChartsJson.parseObject(raw));}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}
    // the command id: Idempotency-Key header and/or body commandId; both, when sent, must name the same id
    var idem=h.get("Idempotency-Key");Object fromBody=body.remove("commandId");
    String key=null;
    if(idem!=null){if(idem.size()!=1){send(x,400,problem(400,"invalid_request"),rid);return;}key=idem.get(0).trim().toLowerCase(Locale.ROOT);}
    if(fromBody!=null){
     if(!(fromBody instanceof String s)||(key!=null&&!key.equals(s.toLowerCase(Locale.ROOT)))){send(x,400,problem(400,"invalid_request"),rid);return;}
     key=s.toLowerCase(Locale.ROOT);
    }
    if(key==null||!key.matches(U)){send(x,400,problem(400,"invalid_request"),rid);return;}
    command=UUID.fromString(key);
   }
   var svc=new ClinicalChartsJdbc(connections.forActor(a));
   UUID id=m.groupCount()>=1&&m.group(1)!=null&&m.group(1).matches(U)?UUID.fromString(m.group(1)):null;
   try{
    switch(kind){
     case "fluid.chart"->send(x,200,ChartsJson.render(svc.fluidBalance(a,id,from,to,now)),rid);
     case "fluid.record"->sendResult(x,svc.recordFluid(a,id,command,body,now),rid);
     case "wound.list"->send(x,200,ChartsJson.render(svc.wounds(a,id)),rid);
     case "wound.record"->sendResult(x,svc.recordWound(a,id,command,body,now),rid);
     case "wound.assess"->sendResult(x,svc.assessWound(a,id,command,body,now),rid);
     case "growth.list"->send(x,200,ChartsJson.render(svc.growth(a,id)),rid);
     case "growth.record"->sendResult(x,svc.recordGrowth(a,id,command,body,now),rid);
     case "imm.list"->send(x,200,ChartsJson.render(svc.immunisations(a,id,now)),rid);
     case "imm.record"->sendResult(x,svc.recordDose(a,id,command,body,now),rid);
     case "schedule.list"->send(x,200,ChartsJson.render(Map.of("items",svc.schedule(a))),rid);
     case "schedule.add"->sendResult(x,svc.addScheduleItem(a,command,body,now),rid);
     case "labour.list"->send(x,200,ChartsJson.render(Map.of("labours",svc.labours(a,id))),rid);
     case "labour.open"->sendResult(x,svc.openLabour(a,id,command,body,now),rid);
     case "labour.get"->send(x,200,ChartsJson.render(svc.labour(a,id)),rid);
     case "labour.observe"->sendResult(x,svc.recordPartograph(a,id,command,body,now),rid);
     case "labour.deliver"->sendResult(x,svc.recordDelivery(a,id,command,body,now),rid);
     case "void"->{
      UUID target=UUID.fromString(m.group(2));
      if(!body.keySet().equals(Set.of("reason"))||!(body.get("reason") instanceof String why))throw new ClinicalChartsJdbc.Refused("invalid_request");
      boolean replay=svc.voidRecord(a,VOID_KINDS.get(m.group(1)),target,command,why,now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("id",target.toString());o.put("voided",true);o.put("replay",replay);
      send(x,200,ChartsJson.render(o),rid);}
     default->throw new IllegalStateException("unrouted");
    }
   }catch(ClinicalChartsJdbc.Refused rf){int st=statusFor(rf.code());send(x,st,problem(st,rf.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,problem(400,"invalid_request"),rid);}
  }catch(RuntimeException e){send(x,503,problem(503,"unavailable"),rid);}
 }
 private static void sendResult(HttpExchange x,ClinicalChartsJdbc.Result r,UUID rid)throws IOException{send(x,r.replayed()?200:201,result(r),rid);}
}
