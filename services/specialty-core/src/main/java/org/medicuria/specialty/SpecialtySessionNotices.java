package org.medicuria.specialty;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * Tells a person that sessions of the specialty clinics do not reach billing: SpecialtySessionRelay tries again by itself, but nobody looked at the rows that
 * are late or refused. One M37 message for each fault, to the jobs of the setting m37.urgentAlertJobs (the hospital director and the administrator unless
 * the hospital chose others). It carries no patient and no number.
 */
public final class SpecialtySessionNotices{
 static final String PATH="/api/v1/operations/M37/items";
 enum Kind{
  /** Billing has not taken a session for longer than handOffs.lateAfterMinutes. The fault ends when nothing is late any more. */
  LATE("Specialty clinic sessions reach billing late / Des séances de spécialité arrivent en retard à la facturation"),
  /** Billing refused a session for good. Each newly refused one is a new fault: only a person can put it on the bill. */
  REFUSED("Billing refused specialty clinic sessions: add them to the bill by hand / La facturation a refusé des séances de spécialité : ajoutez-les à la main");
  final String title;
  Kind(String title){this.title=title;}
 }
 /** fault names the fault: the oldest late session, or all refused ones together. Null when there is none. */
 record Finding(Kind kind,String fault){}
 @FunctionalInterface interface Reader{List<Finding> read(SpecialtySessionRelay.Scope scope,Instant lateBefore);}
 /** True when M37 has the message, now or from before. */
 @FunctionalInterface public interface Inbox{boolean send(UUID facility,UUID command,String title,String reference)throws IOException;}

 private static final System.Logger LOG=System.getLogger(SpecialtySessionNotices.class.getName());
 static final int DEFAULT_LATE_MINUTES=15;
 private final Reader reader;private final Inbox inbox;private final List<SpecialtySessionRelay.Scope> scopes;private final Duration late;private final Clock clock;
 /** What was told, and which late fault is still open: a queue that empties slowly stays one fault although its oldest session changes. */
 private final Set<UUID> told=ConcurrentHashMap.newKeySet(),lateOpen=ConcurrentHashMap.newKeySet();
 SpecialtySessionNotices(Reader reader,Inbox inbox,List<SpecialtySessionRelay.Scope> scopes,Duration late,Clock clock){this.reader=reader;this.inbox=inbox;this.scopes=List.copyOf(scopes);this.late=late;this.clock=clock;}
 /** The setting the other services read too (MEDICURIA_HAND_OFF_LATE_MINUTES). A value outside 1..1440 is the default. */
 static Duration late(String raw){
  try{int n=Integer.parseInt(raw.trim());if(n>=1&&n<=1440)return Duration.ofMinutes(n);}catch(RuntimeException e){/* the default below */}
  return Duration.ofMinutes(DEFAULT_LATE_MINUTES);
 }
 /** One look. Returns how many messages were sent. */
 int runOnce(){
  int sent=0;
  for(var s:scopes){
   List<Finding> found;
   try{found=reader.read(s,clock.instant().minus(late));}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m17 session hand-off not checked: "+e.getClass().getSimpleName());continue;}
   if(found.stream().noneMatch(f->f.kind()==Kind.LATE))lateOpen.remove(s.facility());
   for(Finding f:found){
    if(f.kind()==Kind.LATE&&lateOpen.contains(s.facility()))continue;
    // Named after the fault, so a restart asks M37 for the same message and nothing is sent twice.
    UUID command=UUID.nameUUIDFromBytes(("m17-session-fault|"+s.facility()+"|"+f.kind()+"|"+f.fault()).getBytes(StandardCharsets.UTF_8));
    if(told.contains(command))continue;
    try{
     if(!inbox.send(s.facility(),command,f.kind().title,"specialty-sessions:"+f.kind().name().toLowerCase(Locale.ROOT))){LOG.log(System.Logger.Level.WARNING,"m17 session fault not told, tried again");continue;}
     told.add(command);if(f.kind()==Kind.LATE)lateOpen.add(s.facility());sent++;
    }catch(IOException|RuntimeException e){LOG.log(System.Logger.Level.WARNING,"m17 session fault not told, tried again: "+e.getClass().getSimpleName());}
   }
  }
  return sent;
 }
 /** Reads the hand-off rows of the relay. A cancellation that billing refused keeps its last error with both tellings used up. */
 static Reader database(SpecialtyStore store,JdbcTemplate jdbc,UUID serviceActor){
  return (s,before)->store.scoped(new Actor(serviceActor,s.cell(),s.facility(),Set.of()),()->{
   List<Finding> out=new ArrayList<>();
   var oldest=jdbc.queryForList("SELECT x.id::text FROM (SELECT assessment_id AS id,created_at AS at FROM medicuria_specialty.session_handoffs WHERE cell_id=? AND facility_id=? AND state='PENDING' UNION ALL "+
    "SELECT id,CASE WHEN billed='PENDING' THEN planned_at ELSE ended_at END FROM medicuria_specialty.planned_sessions WHERE cell_id=? AND facility_id=? AND (billed='PENDING' OR billed='DELIVERED' AND state='CANCELLED' AND cancel_told<2)) x "+
    "WHERE x.at<? ORDER BY x.at,x.id LIMIT 1",String.class,s.cell(),s.facility(),s.cell(),s.facility(),Timestamp.from(before));
   if(!oldest.isEmpty())out.add(new Finding(Kind.LATE,oldest.getFirst()));
   String refused=jdbc.queryForObject("SELECT md5(string_agg(x.id::text,',' ORDER BY x.id)) FROM (SELECT assessment_id AS id FROM medicuria_specialty.session_handoffs WHERE cell_id=? AND facility_id=? AND state='DEAD_LETTERED' UNION "+
    "SELECT id FROM medicuria_specialty.planned_sessions WHERE cell_id=? AND facility_id=? AND (billed='DEAD_LETTERED' OR state='CANCELLED' AND cancel_told=2 AND last_error IS NOT NULL)) x",String.class,s.cell(),s.facility(),s.cell(),s.facility());
   if(refused!=null)out.add(new Finding(Kind.REFUSED,refused));
   return out;
  });
 }
 /** Creates the message in M37 with a service identity that may do only that (m37:create). */
 static final class Https implements Inbox{
  private final URI items;private final Function<UUID,String> token;private final HttpClient http;private final JsonMapper json;private final Duration timeout;
  Https(URI origin,Function<UUID,String> token,HttpClient http,JsonMapper json,Duration timeout){this.items=origin.resolve(PATH);this.token=token;this.http=http;this.json=json;this.timeout=timeout;}
  /**
   * Tells the hospital management that a finished session could not be handed to billing. Sent as a message with a fixed id, so a repeat makes no second
   * message.
   */
  @Override public boolean send(UUID facility,UUID command,String title,String reference)throws IOException{
   String bearer=token.apply(facility);
   if(bearer==null||bearer.isBlank())throw new IOException("M37_TOKEN_UNAVAILABLE");
   // The text of HAND_OFF_UNDELIVERED is the one the clinical service uses for its own links.
   String body=json.writeValueAsString(Map.of("recordType","MESSAGE","commandId",command.toString(),"fields",Map.of("title",title,"recipientRef","role:HOSPITAL_MANAGEMENT",
    "templateRef","HAND_OFF_UNDELIVERED","channel","internal","severity","HIGH","escalationRef",reference)));
   try{
    int status=http.send(HttpRequest.newBuilder(items).timeout(timeout).header("Authorization","Bearer "+bearer).header("Content-Type","application/json").header("Accept","application/json")
     .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.discarding()).statusCode();
    // 409: M37 has the message and somebody read it since.
    return status==200||status==201||status==409;
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("M37_UNAVAILABLE");}
  }
 }
}
