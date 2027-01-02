package org.medicuria.wardlist;

import org.medicuria.http.ClinicalExchange;
import java.io.IOException;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward fluid balance HTTP adapter (V700, {@link FluidBalance}). Scope comes only from the verified bearer; the stay must hold a bed.
 *   GET  /api/v1/clinical/adt/encounters/{encounterId}/fluid-balance   entries newest first, totals in/out/balance (nursing_task:read + bed:read)
 *   POST /api/v1/clinical/adt/encounters/{encounterId}/fluid-balance   {commandId,direction:IN|OUT|ERROR,description,volumeMl?,measuredAt,correctsEntryId?}
 *        (nursing_task:perform + bed:read). ERROR marks an earlier entry entered in error; nothing is ever edited.
 * Mounted through {@link WardListSettingsHttpHandler} so both composition roots serve it.
 */
public final class FluidBalanceHttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern PATH=Pattern.compile("^/api/v1/clinical/adt/encounters/("+U+")/fluid-balance$");
 private static final String TOTALS="/api/v1/clinical/adt/fluid-balance/totals";
 public static boolean handles(String raw){return raw!=null&&(PATH.matcher(raw).matches()||TOTALS.equals(raw));}
 private static final Set<String> KEYS=Set.of("commandId","direction","description","volumeMl","measuredAt","correctsEntryId","startedAt","endedAt");

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public FluidBalanceHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found","encounter_not_in_bed"->404;
   case "command_id_reused","invalid_state"->409;
   case "invalid_entry"->422;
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
 private UUID patientOf(TrustedAccessContext a,UUID encounter){
  try{return UUID.fromString(String.valueOf(new BedOccupancyJdbc(connections.forActor(a)).placementOf(a,encounter).get("patientId")));}
  catch(BedOccupancyJdbc.Refused r){throw new FluidBalance.Refused("permission_denied".equals(r.code())?"permission_denied":"not_found".equals(r.code())?"encounter_not_in_bed":"unavailable");}
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** One request: route, headers, bearer, then read or save. The patient comes from the bed, never from the request. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();String method=x.getRequestMethod();
   if(TOTALS.equals(path)){totals(x,rid);return;}
   Matcher m=path==null?null:PATH.matcher(path);
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||m==null||!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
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
   UUID encounter=UUID.fromString(m.group(1));
   try{
    if(read){
     FluidBalance.checkRead(a);UUID patient=patientOf(a,encounter);
     send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->FluidBalance.list(c,a,encounter,patient))),rid);return;
    }
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!KEYS.containsAll(body.keySet())||!body.keySet().containsAll(Set.of("commandId","direction","description","measuredAt")))throw new IllegalArgumentException("fields");
    if(!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)||!(body.get("direction") instanceof String dir)||!(body.get("description") instanceof String desc)||!(body.get("measuredAt") instanceof String at))throw new IllegalArgumentException("fields");
    Integer ml=null;
    if(body.get("volumeMl")!=null){if(!(body.get("volumeMl") instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue()))throw new IllegalArgumentException("ml");ml=(int)Math.max(-1,Math.min(1_000_000,n.longValue()));}
    UUID corrects=null;
    if(body.get("correctsEntryId")!=null){if(!(body.get("correctsEntryId") instanceof String ce)||!ce.matches(U))throw new IllegalArgumentException("corrects");corrects=UUID.fromString(ce);}
    Instant measured;try{measured=Instant.parse(at);}catch(RuntimeException e){throw new IllegalArgumentException("at");}
    var entry=new FluidBalance.Entry(UUID.fromString(cmd),dir,desc,ml,measured,corrects,time(body,"startedAt"),time(body,"endedAt"));
    FluidBalance.checkRecord(a,entry,now);
    UUID patient=patientOf(a,encounter);
    var o=tx(a,c->FluidBalance.record(c,a,encounter,patient,entry,now));
    send(x,o.replayed()?200:201,"{\"entryId\":\""+o.entryId()+"\",\"replayed\":"+o.replayed()+"}",rid);
   }catch(FluidBalance.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
 private static Instant time(Map<String,Object> body,String key){
  if(body.get(key)==null)return null;
  if(!(body.get(key) instanceof String s))throw new IllegalArgumentException(key);
  try{return Instant.parse(s);}catch(RuntimeException e){throw new IllegalArgumentException(key);}
 }
 /** GET {@value #TOTALS}?from=&to= (ISO instants, at most 48 h): facility fluid totals, read only, no state change so no audit row. */
 private void totals(ClinicalExchange x,UUID rid)throws IOException{
  try{
   if(!"GET".equals(x.getRequestMethod())){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant from=null,to=null;String q=x.getRequestURI().getRawQuery();
   if(q==null||q.length()>200){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   for(String part:q.split("&")){String[] kv=part.split("=",2);if(kv.length!=2){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    String v=java.net.URLDecoder.decode(kv[1],java.nio.charset.StandardCharsets.UTF_8);
    try{if("from".equals(kv[0])&&from==null)from=Instant.parse(v);else if("to".equals(kv[0])&&to==null)to=Instant.parse(v);else{send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}}
    catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}}
   Optional<TrustedAccessContext> identity=bearer.admit(h,clock.instant());
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();final Instant f=from,t=to;
   try{FluidBalance.checkRead(a);send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->FluidBalance.totals(c,a,f,t))),rid);}
   catch(FluidBalance.Refused r){int st="invalid_period".equals(r.code())?400:statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
