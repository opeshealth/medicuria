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
 * M04 discharge plan lines HTTP adapter (V822, {@link DischargePlan}). Scope comes only from the verified bearer; the stay must hold a bed.
 *   GET  /api/v1/clinical/adt/encounters/{encounterId}/discharge-plan   latest plan and revision (nursing_task:read + bed:read)
 *   POST /api/v1/clinical/adt/encounters/{encounterId}/discharge-plan   {commandId,expectedRevision,plannedDate?,goingTo,medicines,followUp,awaitedResults}
 * Mounted through {@link WardListSettingsHttpHandler}.
 */
public final class DischargePlanHttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern PATH=Pattern.compile("^/api/v1/clinical/adt/encounters/("+U+")/discharge-plan$");
 public static boolean handles(String raw){return raw!=null&&PATH.matcher(raw).matches();}
 private static final Set<String> KEYS=Set.of("commandId","expectedRevision","plannedDate","goingTo","medicines","followUp","awaitedResults");

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public DischargePlanHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 /** The HTTP status of a refusal code. A code that is not listed is an outage (503). */
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found","encounter_not_in_bed"->404;
   case "command_id_reused","stale_revision"->409;
   case "prescriber_required"->403;
   case "invalid_input"->422;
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
  return placement(a,encounter)[0];
 }
 private UUID[] placement(TrustedAccessContext a,UUID encounter){
  try{var p=new BedOccupancyJdbc(connections.forActor(a)).placementOf(a,encounter);return new UUID[]{UUID.fromString(String.valueOf(p.get("patientId"))),UUID.fromString(String.valueOf(p.get("bedId")))};}
  catch(BedOccupancyJdbc.Refused r){throw new StayDetails.Refused("permission_denied".equals(r.code())?"permission_denied":"not_found".equals(r.code())?"encounter_not_in_bed":"unavailable");}
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** One request: route, headers, bearer, then read or save. The patient comes from the bed, never from the request. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();String method=x.getRequestMethod();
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
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   UUID encounter=UUID.fromString(m.group(1));
   try{
    if(read){
     StayDetails.checkRead(a);UUID patientR=patientOf(a,encounter);
     send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->DischargePlan.read(c,a,encounter,patientR))),rid);return;
    }
    byte[] raw=x.getRequestBody().readNBytes(16385);
    if(raw.length>16384||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!KEYS.containsAll(body.keySet())||!body.keySet().containsAll(Set.of("commandId","expectedRevision","goingTo","medicines","followUp","awaitedResults")))throw new IllegalArgumentException("fields");
    if(!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)||!(body.get("expectedRevision") instanceof Number ev)||ev.doubleValue()!=Math.rint(ev.doubleValue())||ev.doubleValue()<0||ev.doubleValue()>100000
     ||!(body.get("goingTo") instanceof String go)||!(body.get("medicines") instanceof String med)||!(body.get("followUp") instanceof String fu)||!(body.get("awaitedResults") instanceof String aw))throw new IllegalArgumentException("fields");
    java.time.LocalDate date=null;
    if(body.get("plannedDate")!=null){if(!(body.get("plannedDate") instanceof String ds)||!ds.matches("\\d{4}-\\d{2}-\\d{2}"))throw new IllegalArgumentException("date");date=java.time.LocalDate.parse(ds);}
    var plan=new DischargePlan.Plan(UUID.fromString(cmd),ev.intValue(),date,go,med,fu,aw);
    DischargePlan.checkRecord(a,plan);
    UUID patient=patientOf(a,encounter);
    var o=tx(a,c->DischargePlan.record(c,a,encounter,patient,plan,now));
    send(x,o.replayed()?200:201,"{\"revision\":"+o.revision()+",\"replayed\":"+o.replayed()+"}",rid);
   }catch(StayDetails.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
