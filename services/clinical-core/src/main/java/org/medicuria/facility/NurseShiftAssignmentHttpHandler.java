package org.medicuria.facility;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04/M10 nurse shift assignment HTTP adapter (V494/R494, {@link NurseShiftAssignmentJdbc}). Scope comes only from the verified bearer; the
 * nurse of "mine" is always the caller, never a parameter.
 *   GET  /api/v1/clinical/nurse-assignments/mine                 the caller's running assignments and the patients in their beds now
 *   GET  /api/v1/clinical/wards/{id}/nurse-assignments            the ward's running and planned assignments (nursing_assignment:manage)
 *   POST /api/v1/clinical/wards/{id}/nurse-assignments            {commandId,nurseId,bedId?,shiftStart,shiftEnd} (nursing_assignment:manage)
 *   POST /api/v1/clinical/nurse-assignments/{id}/end              {commandId,reason} (nursing_assignment:manage)
 */
public final class NurseShiftAssignmentHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern MINE=Pattern.compile("^/api/v1/clinical/nurse-assignments/mine$");
 private static final Pattern WARD=Pattern.compile("^/api/v1/clinical/wards/("+U+")/nurse-assignments$");
 private static final Pattern END=Pattern.compile("^/api/v1/clinical/nurse-assignments/("+U+")/end$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&(MINE.matcher(rawPath).matches()||WARD.matcher(rawPath).matches()||END.matcher(rawPath).matches());}

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public NurseShiftAssignmentHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }

 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "already_assigned","already_ended","command_id_reused","conflict","ward_closed"->409;
   case "invalid_input","invalid_reason"->422;
   default->503;
  };
 }
 private static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 public static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return json(o.toString());
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   String path=uri.getRawPath();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||path==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String kind;UUID id=null;String method=x.getRequestMethod();
   Matcher m;
   if(MINE.matcher(path).matches())kind="mine";
   else if((m=WARD.matcher(path)).matches()){id=UUID.fromString(m.group(1));kind=method.equals("GET")?"ward":"assign";}
   else if((m=END.matcher(path)).matches()){id=UUID.fromString(m.group(1));kind="end";}
   else{send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean read=kind.equals("mine")||kind.equals("ward");
   if(!method.equals(read?"GET":"POST")){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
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
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new NurseShiftAssignmentJdbc(connections.forActor(a));
   try{
    switch(kind){
     case "mine"->send(x,200,render(svc.mine(a,now)),rid);
     case "ward"->send(x,200,"{\"assignments\":"+render(svc.forWard(a,id,now))+",\"asOf\":"+json(now.toString())+"}",rid);
     case "assign"->{
      Set<String> required=Set.of("commandId","nurseId","shiftStart","shiftEnd");
      if(!body.keySet().containsAll(required))throw new IllegalArgumentException("fields");
      for(String k:body.keySet())if(!required.contains(k)&&!k.equals("bedId"))throw new IllegalArgumentException("fields");
      UUID bed=body.get("bedId")==null?null:uuid(body.get("bedId"));
      var w=new NurseShiftAssignmentJdbc.Assign(uuid(body.get("commandId")),uuid(body.get("nurseId")),bed,
       NurseShiftAssignmentJdbc.instant(body.get("shiftStart")),NurseShiftAssignmentJdbc.instant(body.get("shiftEnd")));
      var res=svc.assign(a,id,w,now);
      send(x,res.replayed()?200:201,"{\"assignmentId\":"+json(res.assignmentId().toString())+",\"replay\":"+res.replayed()+"}",rid);}
     default->{
      if(!Set.of("commandId","reason").equals(body.keySet())||!(body.get("reason") instanceof String why))throw new IllegalArgumentException("fields");
      boolean replay=svc.end(a,uuid(body.get("commandId")),id,why,now);
      send(x,200,"{\"assignmentId\":"+json(id.toString())+",\"ended\":true,\"replay\":"+replay+"}",rid);}
    }
   }catch(BedOccupancyJdbc.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
