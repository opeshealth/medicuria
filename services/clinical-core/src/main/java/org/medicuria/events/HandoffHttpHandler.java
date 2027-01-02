package org.medicuria.events;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.http.StrictJson;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * The administrator's list of links between services and undelivered hand-offs ({@link HandoffStatus}). Scope comes only from the verified bearer; both
 * routes need clinical:hand_offs. Contract: contracts/openapi/medicuria-clinical-hand-offs-v1.json.
 *   GET  /api/v1/clinical/hand-offs                         links, and the events nobody received
 *   POST /api/v1/clinical/hand-offs/{eventId}/send-again    {commandId}
 *   POST /api/v1/clinical/hand-offs/{eventId}/told-another-way    {commandId,reason}
 */
@Controller
@RequestMapping({"/api/v1/clinical/hand-offs","/api/v1/clinical/hand-offs/{eventId}/send-again","/api/v1/clinical/hand-offs/{eventId}/told-another-way"})
public final class HandoffHttpHandler {
 public static final String PATH="/api/v1/clinical/hand-offs";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ACTION=Pattern.compile("^"+PATH+"/("+U+")/(send-again|told-another-way)$");
 @FunctionalInterface public interface Connections { Connection open(TrustedAccessContext actor) throws SQLException; }
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return rawPath!=null&&(PATH.equals(rawPath)||ACTION.matcher(rawPath).matches());}

 private final BearerAdmission bearer;private final Connections connections;private final Clock clock;private final Duration late;
 public HandoffHttpHandler(BearerAdmission bearer,Connections connections,Clock clock,Duration late){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.late=Objects.requireNonNull(late);
 }
 /** Spring MVC entry; path, method, header and sign-in checks stay in {@link #handle}. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; {@link #handle} refuses it. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "command_id_reused","already_sent_again","already_told_another_way"->409;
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
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** GET lists the links and what was not delivered, POST sends one given-up event again or notes that it was told another way. The right is checked in {@link HandoffStatus}, inside the transaction. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath(),method=x.getRequestMethod();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||path==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher m=ACTION.matcher(path);boolean read=PATH.equals(path);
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
    if(read){send(x,200,ContentJson.canonical(tx(a,c->HandoffStatus.view(c,a,now,late,ClinicalOutboxRunner.started()))),rid);return;}
    byte[] raw=x.getRequestBody().readNBytes(4000);
    if(raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Map<String,Object> body;
    try{body=StrictJson.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    boolean told="told-another-way".equals(m.group(2));
    if(!body.keySet().equals(told?Set.of("commandId","reason"):Set.of("commandId"))||!(body.get("commandId") instanceof String cmd)||!cmd.matches(U)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    UUID command=UUID.fromString(cmd),event=UUID.fromString(m.group(1));
    if(told){
     String reason=body.get("reason") instanceof String t?t.strip():"";
     // Line breaks and other control characters have no place in one sentence.
     if(reason.length()<3||reason.length()>300||reason.chars().anyMatch(Character::isISOControl)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
     var o=tx(a,c->HandoffStatus.tellAnotherWay(c,a,command,event,reason));
     send(x,o.replayed()?200:201,"{\"eventId\":\""+o.eventId()+"\",\"status\":\"TOLD_ANOTHER_WAY\",\"replayed\":"+o.replayed()+"}",rid);return;
    }
    var o=tx(a,c->HandoffStatus.sendAgain(c,a,command,event));
    send(x,o.replayed()?200:201,"{\"eventId\":\""+o.eventId()+"\",\"status\":\"WAITING\",\"replayed\":"+o.replayed()+"}",rid);
   }catch(HandoffStatus.Refused r){int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);}
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
