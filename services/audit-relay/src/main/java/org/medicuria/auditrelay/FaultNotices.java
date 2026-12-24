package org.medicuria.auditrelay;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Tells a person that records of the activity log are not arriving. The state of every source already stands on the log's own page; this is for the day
 * nobody opens it. One M37 message for each fault of a hospital, to the jobs of the setting m37.urgentAlertJobs (the hospital director and the
 * administrator unless the hospital chose others). It names no source, no person and no patient.
 */
public final class FaultNotices {
 static final String PREFIX="MEDICURIA_AUDIT_RELAY_NOTICES_",TITLE="Records are not reaching the activity log / Des enregistrements n’arrivent pas au journal d’activité";
 static final int DEFAULT_LATE_MINUTES=15;
 /** True when M37 has the message, now or from before. */
 @FunctionalInterface public interface Inbox{boolean send(Evidence.Scope scope,UUID command)throws Exception;}
 private final Inbox inbox;private final Duration late;private final Instant started;
 /** Hospitals whose fault is open and told: silent until every source is well again. */
 private final Set<UUID> open=new HashSet<>();
 FaultNotices(Inbox inbox,Duration late,Instant started){this.inbox=inbox;this.late=late;this.started=started;}
 /** The setting the other services read too (MEDICURIA_HAND_OFF_LATE_MINUTES). A value outside 1..1440 is the default. */
 static Duration late(String raw){
  try{int n=Integer.parseInt(raw.trim());if(n>=1&&n<=1440)return Duration.ofMinutes(n);}catch(RuntimeException e){/* the default below */}
  return Duration.ofMinutes(DEFAULT_LATE_MINUTES);
 }
 /** Null, with a line in the log, when the connection is not set or its secret is not there: the relay itself must run without it. */
 public static FaultNotices configured(Map<String,String> env,Clock clock){
  String base=env.getOrDefault(PREFIX+"BASE_URL",""),secret=env.getOrDefault(PREFIX+"CLIENT_SECRET_FILE","");
  try{
   if(base.isBlank()||secret.isBlank())throw new IllegalStateException("not set");
   Http.Tokens tokens=new Http.ClientCredentials(env.get(PREFIX+"TOKEN_ENDPOINT"),env.get(PREFIX+"CLIENT_ID"),Files.readString(Path.of(secret),StandardCharsets.UTF_8).strip(),env.get(PREFIX+"AUDIENCE"),clock);
   return new FaultNotices(new M37(base,tokens),late(env.get("MEDICURIA_HAND_OFF_LATE_MINUTES")),clock.instant());
  }catch(IOException|RuntimeException e){
   System.err.println("{\"level\":\"WARN\",\"event\":\"audit_relay\",\"code\":\"FAULT_NOTICES_NOT_CONFIGURED\"}");return null;
  }
 }
 /** One look at the state of every source. Returns how many messages were sent; a message that could not be sent is tried at the next look. */
 int look(List<Evidence.Scope> scopes,List<Relay.StreamStatus> streams,Instant now){
  int sent=0;
  for(Evidence.Scope scope:scopes){
   Instant since=null;
   for(Relay.StreamStatus s:streams)if(s.cell().equals(scope.cell())&&s.facility().equals(scope.facility())){
    Instant at=faultSince(s,now);
    if(at!=null&&(since==null||at.isBefore(since)))since=at;
   }
   if(since==null){open.remove(scope.facility());continue;}
   if(open.contains(scope.facility()))continue;
   // Named after the beginning of the fault, so a restart asks M37 for the same message and nothing is sent twice.
   UUID command=UUID.nameUUIDFromBytes(("audit-relay-fault|"+scope.facility()+"|"+since.toEpochMilli()).getBytes(StandardCharsets.UTF_8));
   try{if(inbox.send(scope,command)){open.add(scope.facility());sent++;continue;}}
   catch(InterruptedException e){Thread.currentThread().interrupt();return sent;}
   catch(Exception e){/* said below */}
   System.err.println("{\"level\":\"WARN\",\"event\":\"audit_relay\",\"code\":\"FAULT_NOTICE_NOT_SENT\",\"facility\":\""+scope.facility()+"\"}");
  }
  return sent;
 }
 /** When the fault of one source began, or null when it is well or only just late. */
 private Instant faultSince(Relay.StreamStatus s,Instant now){
  Instant lateBefore=now.minus(late),waiting=s.oldestUndelivered(),read=s.lastSuccessfulPollAt();
  // Never read since it was set up: only after this process had its time to do so.
  if(s.pollRequired()&&read==null)return started.isBefore(lateBefore)?Instant.EPOCH:null;
  if(s.blocked()>0)return waiting!=null?waiting:read!=null?read.truncatedTo(java.time.temporal.ChronoUnit.DAYS):Instant.EPOCH;
  if(waiting!=null&&waiting.isBefore(lateBefore))return waiting;
  return s.pollRequired()&&read.isBefore(lateBefore)?read:null;
 }
 /** Creates the message in M37 with a service identity that may do only that (m37:create). */
 static final class M37 implements Inbox{
  private static final JsonMapper JSON=JsonMapper.builder().build();
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final URI items;private final Http.Tokens tokens;
  M37(String origin,Http.Tokens tokens){
   if(!origin.startsWith("https://"))throw new IllegalStateException("https_required");
   this.items=URI.create(origin).resolve("/api/v1/operations/M37/items");this.tokens=tokens;
  }
  static Map<String,Object> message(UUID command){
   // The text of HAND_OFF_UNDELIVERED is the one the clinical service uses for its own links.
   return Map.of("recordType","MESSAGE","commandId",command.toString(),"fields",Map.of("title",TITLE,"recipientRef","role:HOSPITAL_MANAGEMENT","templateRef","HAND_OFF_UNDELIVERED",
    "channel","internal","severity","HIGH","escalationRef","activity-log:late"));
  }
  /** Tells a person about a fault that lasts, as a message with a fixed id, so a repeat makes no second message. */
  @Override public boolean send(Evidence.Scope scope,UUID command)throws Exception{
   int status=http.send(HttpRequest.newBuilder(items).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+tokens.token(scope)).header("Content-Type","application/json").header("Accept","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(message(command)))).build(),HttpResponse.BodyHandlers.discarding()).statusCode();
   // 409: M37 has the message and somebody read it since.
   return status==200||status==201||status==409;
  }
 }
}
