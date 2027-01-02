package org.medicuria.wardlist;

import org.medicuria.http.ClinicalExchange;
import java.io.IOException;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward register counts HTTP adapter ({@link WardRegisterCounts}). Scope comes only from the verified bearer.
 *   GET /api/v1/clinical/adt/ward-register-counts[?days=1..90]   counts per ward, bed states, admission stages, confirmed outcomes (bed:read)
 * Mounted through {@link WardListSettingsHttpHandler}.
 */
public final class WardRegisterCountsHttpHandler {
 public static final String PATH="/api/v1/clinical/adt/ward-register-counts";
 public static boolean handles(String raw){return PATH.equals(raw);}
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public WardRegisterCountsHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 /** days from the query: absent = 30 (the m04.wards.leftListDays default window); anything but days=1..90 is refused. */
 static int days(String query){
  if(query==null)return 30;
  if(!query.matches("days=[1-9][0-9]?"))throw new IllegalArgumentException("query");
  return Integer.parseInt(query.substring(5));
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 /** One request: route, refused headers, days (1 to 90), bearer, then the counts. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||!PATH.equals(uri.getRawPath())){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   if(!"GET".equals(x.getRequestMethod())){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User","Content-Type"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   int d;try{d=days(uri.getRawQuery());}catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   try{
    WardRegisterCounts.checkRead(a,d);
    Map<String,Object> out;
    try(Connection c=connections.forActor(a).open()){try{out=WardRegisterCounts.read(c,a,d,now);c.commit();}catch(java.sql.SQLException|RuntimeException e){c.rollback();throw e;}}
    send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(out),rid);
   }catch(StayDetails.Refused r){int st="permission_denied".equals(r.code())?403:422;send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
