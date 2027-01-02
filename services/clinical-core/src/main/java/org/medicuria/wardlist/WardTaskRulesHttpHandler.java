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
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward task rules HTTP adapter (V661, {@link WardTaskRules}). Scope comes only from the verified bearer.
 *   GET  /api/v1/clinical/adt/ward-task-rules                      every rule of the facility (bed:read)
 *   POST /api/v1/clinical/adt/ward-task-rules                      {commandId,categoryCode,minutesBeforeOverdue,critical,escalateAfterMinutes?,secondNurseVerifies,policyReference}
 *   POST /api/v1/clinical/adt/ward-task-rules/{ruleId}/decision    {commandId,version,decision:APPROVE|DECLINE}   by someone other than the proposer
 *   POST /api/v1/clinical/adt/ward-task-rules/{ruleId}/retire      {commandId,version,reason}
 * Writes need clinical:workflow_rules.
 */
public final class WardTaskRulesHttpHandler {
 public static final String PATH="/api/v1/clinical/adt/ward-task-rules";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ACTION=Pattern.compile("^/api/v1/clinical/adt/ward-task-rules/("+U+")/(decision|retire)$");
 public static boolean handles(String raw){return raw!=null&&(PATH.equals(raw)||ACTION.matcher(raw).matches());}

 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public WardTaskRulesHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","self_approval_denied"->403;
   case "not_found"->404;
   case "stale_revision","command_id_reused","invalid_state"->409;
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
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String str(Object o){return o instanceof String s?s:null;}
 private static UUID uuid(Object o){if(!(o instanceof String s)||!s.matches(U))throw new IllegalArgumentException("id");return UUID.fromString(s);}
 private static int integer(Object o){if(!(o instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue()))throw new IllegalArgumentException("int");return (int)Math.max(-1,Math.min(1_000_000,n.longValue()));}
 private static boolean bool(Object o){if(!(o instanceof Boolean b))throw new IllegalArgumentException("bool");return b;}

 /** One request: route, headers, bearer, then list, propose, decide or retire. The rule checks the permission. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();String method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||!handles(path)){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher m=ACTION.matcher(path);boolean action=m.matches();
   boolean read=!action&&"GET".equals(method);
   if(!read&&!"POST".equals(method)){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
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
    if(read){WardTaskRules.need(a,WardTaskRules.READ);send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(Map.of("rules",tx(a,c->WardTaskRules.list(c,a)))),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> b;
    try{b=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    WardTaskRules.Outcome o;
    if(!action){
     if(!Set.of("commandId","categoryCode","minutesBeforeOverdue","critical","escalateAfterMinutes","secondNurseVerifies","policyReference").containsAll(b.keySet())
       ||!b.keySet().containsAll(Set.of("commandId","categoryCode","minutesBeforeOverdue","critical","secondNurseVerifies","policyReference")))throw new IllegalArgumentException("fields");
     UUID cmd=uuid(b.get("commandId"));
     var p=new WardTaskRules.Proposal(str(b.get("categoryCode")),integer(b.get("minutesBeforeOverdue")),bool(b.get("critical")),b.get("escalateAfterMinutes")==null?null:integer(b.get("escalateAfterMinutes")),bool(b.get("secondNurseVerifies")),str(b.get("policyReference")));
     WardTaskRules.checkProposal(a,cmd,p);
     o=tx(a,c->WardTaskRules.propose(c,a,cmd,p,now));
    }else{
     UUID rule=UUID.fromString(m.group(1));UUID cmd=uuid(b.get("commandId"));long version=integer(b.get("version"));
     if("decision".equals(m.group(2))){
      if(!Set.of("commandId","version","decision").equals(b.keySet()))throw new IllegalArgumentException("fields");
      String d=str(b.get("decision"));WardTaskRules.checkDecision(a,cmd,rule,version,d);
      o=tx(a,c->WardTaskRules.decide(c,a,cmd,rule,version,d,now));
     }else{
      if(!Set.of("commandId","version","reason").equals(b.keySet()))throw new IllegalArgumentException("fields");
      String reason=str(b.get("reason"));WardTaskRules.checkRetire(a,cmd,rule,version,reason);
      o=tx(a,c->WardTaskRules.retire(c,a,cmd,rule,version,reason,now));
     }
    }
    send(x,o.replayed()?200:201,"{\"ruleId\":\""+o.ruleId()+"\",\"state\":\""+o.state()+"\",\"version\":"+o.version()+",\"replayed\":"+o.replayed()+"}",rid);
   }catch(WardListSettings.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
