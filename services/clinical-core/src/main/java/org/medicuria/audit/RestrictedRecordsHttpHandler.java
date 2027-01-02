package org.medicuria.audit;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.http.StrictJson;
import org.medicuria.persistence.RestrictedRecords;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * Restricted records ({@link RestrictedRecords}, V1332). Contract: contracts/openapi/medicuria-clinical-restricted-records-v1.json.
 *   GET  /api/v1/clinical/restricted-records                         the marked records and the settings        record:restrict
 *   GET  /api/v1/clinical/restricted-records/settings                                                           record:restrict or clinical:workflow_rules
 *   POST /api/v1/clinical/restricted-records/settings                {commandId, askReason?, reasonHours?, expectedVersion?, reasonCode}   clinical:workflow_rules
 *   GET  /api/v1/clinical/restricted-records/{patientId}/openings    who opened it, with the reason             record:restrict
 *   POST /api/v1/clinical/restricted-records/{patientId}/mark        {commandId, restricted, reasonCode, note?}  record:restrict
 *   POST /api/v1/clinical/restricted-records/{patientId}/reasons     {commandId, reasonCode, note?}              any signed-in member of staff
 */
@Controller
@RequestMapping({"/api/v1/clinical/restricted-records","/api/v1/clinical/restricted-records/settings","/api/v1/clinical/restricted-records/{patientId}/{part}"})
public final class RestrictedRecordsHttpHandler {
 public static final String PATH="/api/v1/clinical/restricted-records";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ONE=Pattern.compile("^"+PATH+"/("+U+")/(openings|mark|reasons)$");
 @FunctionalInterface public interface Connections { Connection open(TrustedAccessContext actor) throws SQLException; }
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return rawPath!=null&&(PATH.equals(rawPath)||(PATH+"/settings").equals(rawPath)||ONE.matcher(rawPath).matches());}

 private final BearerAdmission bearer;private final Connections connections;private final Clock clock;
 public RestrictedRecordsHttpHandler(BearerAdmission bearer,Connections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 /** Spring MVC entry; path, method, header and sign-in checks stay in {@link #handle}. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; {@link #handle} refuses it. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "invalid_request"->422;
   case "command_id_reused","stale_revision","already_restricted","not_restricted"->409;
   default->503;
  };
 }
 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T tx(TrustedAccessContext a,Work<T> work)throws SQLException{
  try(Connection c=connections.open(a)){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }
 }
 private static void refuse(ClinicalExchange x,int status,String code,UUID id)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),id);}
 private static void send(ClinicalExchange x,int status,Map<String,Object> body,UUID id)throws IOException{ClinicalResponse.send(x,status,ContentJson.canonical(body),id);}
 private static String text(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(v instanceof String s)return s;throw new IllegalArgumentException(k);}
 private static Boolean flag(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(v instanceof Boolean f)return f;throw new IllegalArgumentException(k);}
 private static Long whole(Map<String,Object> b,String k,long min,long max){Object v=b.get(k);if(v==null)return null;if(v instanceof Long n&&n>=min&&n<=max)return n;throw new IllegalArgumentException(k);}
 private static UUID command(Map<String,Object> b){String s=text(b,"commandId");if(s==null||!s.matches(U))throw new IllegalArgumentException("commandId");return UUID.fromString(s);}
 private static void only(Map<String,Object> b,String...allowed){if(!Set.of(allowed).containsAll(b.keySet()))throw new IllegalArgumentException("field");}

 /**
  * Checks path, method, headers, sign-in and body in that order; who may mark, list or change is decided in {@link RestrictedRecords}. A read never
  * takes a body, a change always needs a command id.
  */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath(),method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||!owns(path)){refuse(x,404,"not_found",rid);return;}
   Matcher m=ONE.matcher(path);boolean one=m.matches(),settings=path.equals(PATH+"/settings");
   String part=one?m.group(2):settings?"settings":"list";
   boolean read="GET".equals(method);
   if(!read&&!"POST".equals(method)||read&&Set.of("mark","reasons").contains(part)||!read&&Set.of("list","openings").contains(part)){refuse(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){refuse(x,406,"not_acceptable",rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,3}")||Integer.parseInt(len.get(0))>4096){refuse(x,400,"invalid_request",rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){refuse(x,400,"invalid_request",rid);return;}
   Optional<TrustedAccessContext> identity=bearer.admit(h,clock.instant());
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();UUID patient=one?UUID.fromString(m.group(1)):null;
   try{
    if(read){
     send(x,200,tx(a,c->switch(part){case "settings"->RestrictedRecords.settingsView(c,a);case "openings"->RestrictedRecords.openings(c,a,patient);default->RestrictedRecords.list(c,a);}),rid);return;
    }
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length!=Integer.parseInt(h.getFirst("Content-Length")))throw new IllegalArgumentException("length");
    Map<String,Object> b=StrictJson.parse(raw);UUID command=command(b);
    if(settings){
     only(b,"commandId","askReason","reasonHours","expectedVersion","reasonCode");
     Boolean ask=flag(b,"askReason");Long hours=whole(b,"reasonHours",1,168),seen=whole(b,"expectedVersion",0,Integer.MAX_VALUE);String why=text(b,"reasonCode");
     send(x,200,RestrictedRecords.view(tx(a,c->RestrictedRecords.change(c,a,command,seen,ask,hours==null?null:hours.intValue(),why))),rid);return;
    }
    String why=text(b,"reasonCode"),note=text(b,"note");
    var out=new LinkedHashMap<String,Object>();out.put("patientId",patient.toString());
    if(part.equals("mark")){
     only(b,"commandId","restricted","reasonCode","note");Boolean on=flag(b,"restricted");if(on==null)throw new IllegalArgumentException("restricted");
     var o=tx(a,c->RestrictedRecords.mark(c,a,command,patient,on,why,note));
     out.put("restricted",o.restricted());out.put("version",o.version());out.put("replayed",o.replayed());send(x,o.replayed()?200:201,out,rid);return;
    }
    only(b,"commandId","reasonCode","note");
    out.put("recorded",tx(a,c->RestrictedRecords.reason(c,a,command,patient,why,note)));send(x,200,out,rid);
   }catch(RestrictedRecords.Refused r){int st=statusFor(r.code());refuse(x,st,r.code(),rid);}
    catch(IllegalArgumentException|IndexOutOfBoundsException e){refuse(x,400,"invalid_request",rid);}
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"unavailable",rid);}
 }
}
