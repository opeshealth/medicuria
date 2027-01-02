package org.medicuria.workflowrules;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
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
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hospital workflow rules HTTP adapter (V504, {@link WorkflowRules}). Scope comes only from the verified bearer; both routes need clinical:workflow_rules, or clinical:record_access_rule for the rule note.director_reads.
 *   GET  /api/v1/clinical/workflow-rules           every rule: value in force, default, version, last change
 *   POST /api/v1/clinical/workflow-rules/{key}     {commandId,enabled,reasonCode,version?}  a new version of one rule, applied at once; 202 when a protected rule waits for a second person
 */
public final class WorkflowRulesHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/clinical/workflow-rules";
 private static final Pattern RULE=Pattern.compile("^/api/v1/clinical/workflow-rules/([a-z][a-z0-9_]{1,30}\\.[a-z][a-z0-9_]{2,62})$");
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 /** True when this handler owns the path; the routers dispatch on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&(PATH.equals(rawPath)||RULE.matcher(rawPath).matches());}

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public WorkflowRulesHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","own_access_forbidden"->403;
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
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** One request: route, headers, bearer, then the list of rules or one change. The service checks the permission. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();String method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||path==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher m=RULE.matcher(path);
   boolean read=PATH.equals(path);
   if(!read&&!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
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
   try{
    if(read){send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->WorkflowRules.view(c,a))),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!body.keySet().containsAll(Set.of("commandId","enabled","reasonCode"))||!Set.of("commandId","enabled","reasonCode","version").containsAll(body.keySet()))throw new IllegalArgumentException("fields");
    if(!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)||!(body.get("enabled") instanceof Boolean enabled)||!(body.get("reasonCode") instanceof String reason))throw new IllegalArgumentException("fields");
    Long seen=null;
    if(body.get("version")!=null){if(!(body.get("version") instanceof Number n)||n.longValue()<0)throw new IllegalArgumentException("version");seen=n.longValue();}
    final Long seenVersion=seen;
    var o=tx(a,c->WorkflowRules.change(c,a,UUID.fromString(cmd),m.group(1),seenVersion,enabled,reason,now));
    send(x,o.waiting()?202:o.replayed()?200:201,"{\"key\":\""+m.group(1)+"\",\"version\":"+o.version()+",\"replayed\":"+o.replayed()+",\"waiting\":"+o.waiting()+"}",rid);
   }catch(WorkflowRules.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
