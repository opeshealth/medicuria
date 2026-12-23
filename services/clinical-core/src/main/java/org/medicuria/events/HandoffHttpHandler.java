package org.medicuria.events;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.http.StrictJson;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * The administrator's list of links between services and undelivered hand-offs ({@link HandoffStatus}). Scope comes only from the verified bearer; both
 * routes need clinical:hand_offs. Contract: contracts/openapi/medicuria-clinical-hand-offs-v1.json.
 *   GET  /api/v1/clinical/hand-offs                         links, and the events nobody received
 *   POST /api/v1/clinical/hand-offs/{eventId}/send-again    {commandId}
 */
public final class HandoffHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/clinical/hand-offs";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern AGAIN=Pattern.compile("^"+PATH+"/("+U+")/send-again$");
 @FunctionalInterface public interface Connections { Connection open(TrustedAccessContext actor) throws SQLException; }
 /** True when this handler owns the path; the routers dispatch on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&(PATH.equals(rawPath)||AGAIN.matcher(rawPath).matches());}

 private final BearerAdmission bearer;private final Connections connections;private final Clock clock;private final Duration late;
 public HandoffHttpHandler(BearerAdmission bearer,Connections connections,Clock clock,Duration late){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.late=Objects.requireNonNull(late);
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "command_id_reused","already_sent_again"->409;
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
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath(),method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||path==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher m=AGAIN.matcher(path);boolean read=PATH.equals(path);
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
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,2}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   try{
    if(read){send(x,200,ContentJson.canonical(tx(a,c->HandoffStatus.view(c,a,now,late,ClinicalOutboxRunner.started()))),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(1000);
    if(raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(!body.keySet().equals(Set.of("commandId"))||!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    UUID command=UUID.fromString(cmd),event=UUID.fromString(m.group(1));
    var o=tx(a,c->HandoffStatus.sendAgain(c,a,command,event));
    send(x,o.replayed()?200:201,"{\"eventId\":\""+o.eventId()+"\",\"status\":\"WAITING\",\"replayed\":"+o.replayed()+"}",rid);
   }catch(HandoffStatus.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
  }catch(SQLException|RuntimeException e){send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
