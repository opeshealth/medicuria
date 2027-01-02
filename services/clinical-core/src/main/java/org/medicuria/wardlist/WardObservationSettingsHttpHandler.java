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
 * M04 ward settings HTTP adapter (V821, {@link WardObservationSettings}). Scope comes only from the verified bearer.
 *   GET  /api/v1/clinical/adt/ward-observation-settings                       values in force, defaults, bounds, open proposal, secondPerson (bed:read)
 *   POST /api/v1/clinical/adt/ward-observation-settings                       {commandId,values:{...7 numbers, 2 flags},reasonCode}  propose; applied at once while the rule ward.limits_second_person is off
 *   POST /api/v1/clinical/adt/ward-observation-settings/{version}/decision    {commandId,decision:APPROVE|DECLINE,reasonCode}  another person
 * All writes need clinical:workflow_rules. Mounted through {@link WardListSettingsHttpHandler}.
 */
public final class WardObservationSettingsHttpHandler {
 public static final String PATH="/api/v1/clinical/adt/ward-observation-settings";
 private static final Pattern DECISION=Pattern.compile("^"+Pattern.quote(PATH)+"/([1-9][0-9]{0,8})/decision$");
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 public static boolean handles(String raw){return raw!=null&&(PATH.equals(raw)||DECISION.matcher(raw).matches());}
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;
 public WardObservationSettingsHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","self_approval"->403;
   case "not_found"->404;
   case "stale_revision","command_id_reused","proposal_open"->409;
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

 /** One request: route, headers, bearer, then read, propose or decide. Unknown setting names are refused. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();String method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||path==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher dm=DECISION.matcher(path);boolean decision=dm.matches();
   if(!PATH.equals(path)&&!decision){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean read="GET".equals(method)&&!decision;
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
    if(read){WardObservationSettings.checkRead(a);send(x,200,org.medicuria.facility.NurseShiftAssignmentHttpHandler.render(tx(a,c->WardObservationSettings.view(c,a))),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)||!(body.get("reasonCode") instanceof String reason))throw new IllegalArgumentException("fields");
    final UUID command=UUID.fromString(cmd);
    if(decision){
     if(!body.keySet().equals(Set.of("commandId","decision","reasonCode"))||!(body.get("decision") instanceof String d))throw new IllegalArgumentException("fields");
     long pv=Long.parseLong(dm.group(1));
     WardObservationSettings.checkDecide(a,command,d,reason);
     var o=tx(a,c->WardObservationSettings.decide(c,a,command,pv,d,reason,now));
     send(x,o.replayed()?200:201,"{\"version\":"+o.version()+",\"replayed\":"+o.replayed()+"}",rid);return;
    }
    if(!body.keySet().equals(Set.of("commandId","values","reasonCode"))||!(body.get("values") instanceof Map<?,?> vals))throw new IllegalArgumentException("fields");
    Map<String,Integer> numbers=new LinkedHashMap<>();Map<String,Boolean> flags=new LinkedHashMap<>();
    for(var e:vals.entrySet()){
     String k=String.valueOf(e.getKey());
     if(WardObservationSettings.FLAGS.contains(k)){if(!(e.getValue() instanceof Boolean b))throw new IllegalArgumentException("flag");flags.put(k,b);}
     else if(WardObservationSettings.NUMBERS.stream().anyMatch(b->b.name().equals(k))){if(!(e.getValue() instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue()))throw new IllegalArgumentException("n");numbers.put(k,(int)Math.max(-1,Math.min(100000,n.longValue())));}
     else throw new IllegalArgumentException("key");
    }
    var p=new WardObservationSettings.Proposal(command,numbers,flags,reason);
    WardObservationSettings.checkPropose(a,p);
    var o=tx(a,c->WardObservationSettings.propose(c,a,p,now));
    send(x,o.replayed()?200:201,"{\"version\":"+o.version()+",\"replayed\":"+o.replayed()+"}",rid);
   }catch(WardObservationSettings.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
   catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);}
  }catch(java.sql.SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
