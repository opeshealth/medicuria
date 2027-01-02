package org.medicuria.wardlist;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward list settings HTTP adapter (V660, {@link WardListSettings}). Scope comes only from the verified bearer.
 *   GET  /api/v1/clinical/adt/ward-list-settings   values in force (leftListDays, shiftPlanDays), defaults, bounds, version, last change (bed:read)
 *   POST /api/v1/clinical/adt/ward-list-settings   {commandId,leftListDays?,shiftPlanDays?,reasonCode,version?} (one of the two, or both)  a new version, applied at once (clinical:workflow_rules)
 */
@Controller
@RequestMapping({"/api/v1/clinical/adt/ward-list-settings","/api/v1/clinical/adt/ward-task-rules","/api/v1/clinical/adt/ward-task-rules/{ruleId}/{action}","/api/v1/clinical/adt/fluid-balance/totals","/api/v1/clinical/adt/encounters/{encounterId}/fluid-balance","/api/v1/clinical/adt/encounters/{encounterId}/stay-details","/api/v1/clinical/adt/encounters/{encounterId}/discharge-plan","/api/v1/clinical/adt/encounters/{encounterId}/transfer-details","/api/v1/clinical/adt/ward-observation-settings","/api/v1/clinical/adt/ward-observation-settings/{version}/decision","/api/v1/clinical/adt/ward-register-counts"})
public final class WardListSettingsHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String PATH="/api/v1/clinical/adt/ward-list-settings";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 /** True when this handler owns the path; the routers dispatch on it. */
 public static boolean handles(String rawPath){return PATH.equals(rawPath)||WardTaskRulesHttpHandler.handles(rawPath)||FluidBalanceHttpHandler.handles(rawPath)||StayDetailsHttpHandler.handles(rawPath)||WardObservationSettingsHttpHandler.handles(rawPath)||TransferDetailsHttpHandler.handles(rawPath)||DischargePlanHttpHandler.handles(rawPath)||WardRegisterCountsHttpHandler.handles(rawPath);}

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public WardListSettingsHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
  this.taskRules=new WardTaskRulesHttpHandler(bearer,connections,clock);
  this.fluids=new FluidBalanceHttpHandler(bearer,connections,clock);
  this.stay=new StayDetailsHttpHandler(bearer,connections,clock);
  this.observationSettings=new WardObservationSettingsHttpHandler(bearer,connections,clock);
  this.dischargePlan=new DischargePlanHttpHandler(bearer,connections,clock);
  this.registerCounts=new WardRegisterCountsHttpHandler(bearer,connections,clock);
  this.transferDetails=new TransferDetailsHttpHandler(bearer,connections,clock);
 }
 /** A doctor chosen on the ward becomes the doctor of the visit ({@link StayDetails}). */
 public WardListSettingsHttpHandler visitDoctor(org.medicuria.facility.api.VisitDoctor changes){stay.visitDoctor(changes);return this;}
 /** V700 ward fluid balance shares this mount. */
 private final FluidBalanceHttpHandler fluids;
 private final StayDetailsHttpHandler stay;
 private final WardObservationSettingsHttpHandler observationSettings;
 private final DischargePlanHttpHandler dischargePlan;
 private final WardRegisterCountsHttpHandler registerCounts;
 /** V801 transfer request details share this mount. */
 private final TransferDetailsHttpHandler transferDetails;
 /** V661 ward task rules share this mount (same routes in both composition roots). */
 private final WardTaskRulesHttpHandler taskRules;
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "stale_revision","command_id_reused"->409;
   case "invalid_settings"->422;
   default->503;
  };
 }
 private interface Work<T>{T run(Connection c)throws java.sql.SQLException;}
 private <T> T tx(TrustedAccessContext a,Work<T> work)throws java.sql.SQLException{
  try(Connection c=connections.forActor(a).open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(java.sql.SQLException|RuntimeException e){c.rollback();throw e;}
  }
 }
 /** A whole number of days of the body, or null when it is not given. A number far outside the bounds is only cut short: the bounds are checked later. */
 private static Integer days(Map<String,Object> body,String field){
  if(!body.containsKey(field))return null;
  if(!(body.get(field) instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue()))throw new IllegalArgumentException(field);
  return (int)Math.max(-1,Math.min(1000,n.longValue()));
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** Entry point of all ward list routes. Each smaller handler is asked first; what is left is the ward list setting itself. */
 public void handle(ClinicalExchange x)throws IOException{
  if(WardTaskRulesHttpHandler.handles(x.getRequestURI().getRawPath())){taskRules.handle(x);return;}
  if(FluidBalanceHttpHandler.handles(x.getRequestURI().getRawPath())){fluids.handle(x);return;}
  if(StayDetailsHttpHandler.handles(x.getRequestURI().getRawPath())){stay.handle(x);return;}
  if(WardObservationSettingsHttpHandler.handles(x.getRequestURI().getRawPath())){observationSettings.handle(x);return;}
  if(DischargePlanHttpHandler.handles(x.getRequestURI().getRawPath())){dischargePlan.handle(x);return;}
  if(WardRegisterCountsHttpHandler.handles(x.getRequestURI().getRawPath())){registerCounts.handle(x);return;}
  if(TransferDetailsHttpHandler.handles(x.getRequestURI().getRawPath())){transferDetails.handle(x);return;}
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();String method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||path==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   if(!PATH.equals(path)){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean read="GET".equals(method);
   if(!read&&!"POST".equals(method)){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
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
   try{
    if(read){WardListSettings.checkRead(a);send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->WardListSettings.view(c,a))),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!body.keySet().containsAll(Set.of("commandId","reasonCode"))||!Set.of("commandId","leftListDays","shiftPlanDays","reasonCode","version").containsAll(body.keySet()))throw new IllegalArgumentException("fields");
    if(!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)||!(body.get("reasonCode") instanceof String reason))throw new IllegalArgumentException("fields");
    final Integer days=days(body,"leftListDays"),planDays=days(body,"shiftPlanDays");
    if(days==null&&planDays==null)throw new IllegalArgumentException("fields");
    Long seen=null;
    if(body.get("version")!=null){if(!(body.get("version") instanceof Number n)||n.longValue()<0)throw new IllegalArgumentException("version");seen=n.longValue();}
    final Long seenVersion=seen;final UUID command=UUID.fromString(cmd);
    WardListSettings.checkChange(a,command,seenVersion,days,planDays,reason);
    var o=tx(a,c->WardListSettings.change(c,a,command,seenVersion,days,planDays,reason,now));
    send(x,o.replayed()?200:201,"{\"leftListDays\":"+o.leftListDays()+",\"shiftPlanDays\":"+o.shiftPlanDays()+",\"version\":"+o.version()+",\"replayed\":"+o.replayed()+"}",rid);
   }catch(WardListSettings.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
