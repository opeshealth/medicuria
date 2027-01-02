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
 * M04 transfer request details HTTP adapter (V801, {@link TransferDetails}; contract contracts/openapi/medicuria-m04-transfer-details-v1.json).
 * Scope comes only from the verified bearer; the stay must hold a bed.
 *   GET  /api/v1/clinical/adt/encounters/{encounterId}/transfer-details   current details and revisions
 *   POST /api/v1/clinical/adt/encounters/{encounterId}/transfer-details   {commandId,reason,careDuringMove,escortNeeded,destinationWardId?}
 * Mounted through {@link WardListSettingsHttpHandler} so both composition roots serve it.
 */
public final class TransferDetailsHttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern PATH=Pattern.compile("^/api/v1/clinical/adt/encounters/("+U+")/transfer-details$");
 public static boolean handles(String raw){return raw!=null&&PATH.matcher(raw).matches();}
 private static final Set<String> KEYS=Set.of("commandId","reason","careDuringMove","escortNeeded","destinationWardId");

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public TransferDetailsHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 private interface Work<T>{T run(Connection c)throws java.sql.SQLException;}
 private <T> T tx(TrustedAccessContext a,Work<T> work)throws java.sql.SQLException{
  try(Connection c=connections.forActor(a).open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(java.sql.SQLException|RuntimeException e){c.rollback();throw e;}
  }
 }
 private UUID patientOf(TrustedAccessContext a,UUID encounter){
  try{var p=new BedOccupancyJdbc(connections.forActor(a)).placementOf(a,encounter);return UUID.fromString(String.valueOf(p.get("patientId")));}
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
   if(!read){
    var ct=h.get("Content-Type");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
   }
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   UUID encounter=UUID.fromString(m.group(1));
   try{
    if(read){
     StayDetails.checkRead(a);UUID patient=patientOf(a,encounter);
     send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->TransferDetails.read(c,a,encounter,patient))),rid);return;
    }
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096){send(x,413,ClinicalResponse.problem(413,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!KEYS.containsAll(body.keySet())||!body.keySet().containsAll(Set.of("commandId","reason","careDuringMove","escortNeeded")))throw new IllegalArgumentException("fields");
    if(!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)||!(body.get("reason") instanceof String reason)||!(body.get("careDuringMove") instanceof String care)
     ||!(body.get("escortNeeded") instanceof Boolean escort))throw new IllegalArgumentException("fields");
    UUID ward=null;
    if(body.get("destinationWardId")!=null){if(!(body.get("destinationWardId") instanceof String w)||!w.matches(U))throw new IllegalArgumentException("ward");ward=UUID.fromString(w);}
    var entry=new TransferDetails.Entry(UUID.fromString(cmd),reason,care,escort,ward);
    TransferDetails.checkRecord(a,entry);
    UUID patient=patientOf(a,encounter);
    var o=tx(a,c->TransferDetails.record(c,a,encounter,patient,entry,now));
    send(x,o.replayed()?200:201,"{\"revision\":"+o.revision()+",\"replayed\":"+o.replayed()+"}",rid);
   }catch(StayDetails.Refused r){int st=StayDetailsHttpHandler.statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
