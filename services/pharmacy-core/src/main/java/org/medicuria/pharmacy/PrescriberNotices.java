package org.medicuria.pharmacy;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import tools.jackson.databind.json.JsonMapper;

/**
 * Tells the medication service that the pharmacy refused a prescription, so its prescriber gets a message with the reason (HND-02). Part of the feed
 * relay: after each pass it takes the refused prescriptions nobody was told about, asks POST /api/v1/medication/orders/{id}/pharmacy-refusals once for
 * each, and notes the attempt that was told (told_attempt, V1573). "Send again" makes a new attempt, so a second refusal is told again and a repeat of
 * the same one never is. In the same way it tells of each "Not supplied" the pharmacist recorded, once per record (not_supplied_notices, V575).
 * While the medication service is away nothing is noted and it is tried again; the pharmacy's own list is not affected.
 */
final class PrescriberNotices {
 /** Settings of the connection. Without them prescribers are not told; the refusal still stands on the pharmacy's and the administrator's list. */
 static final String PREFIX="MEDICURIA_M13_REFUSALS_";
 private static final int BATCH=20,DAYS=7;
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
 private final String base;private final FeedRelay.Tokens tokens;private final Duration pause;private final Clock clock;
 private final Map<FeedRelay.Scope,Instant> notBefore=new HashMap<>();
 /** {@code pause}: how long to leave the medication service alone after it gave no usable answer. */
 PrescriberNotices(String baseUrl,FeedRelay.Tokens tokens,Duration pause,Clock clock){
  this.base=baseUrl.replaceAll("/+$","")+"/api/v1/medication/orders/";this.tokens=Objects.requireNonNull(tokens);this.pause=pause;this.clock=clock;
 }
 private static void log(String level,String code){System.err.println("{\"level\":\""+level+"\",\"event\":\"m13_prescriber_notices\",\"code\":\""+code+"\"}");}

 /** Null, with a line in the log, when the connection is absent or incomplete: the relay itself must go on carrying prescriptions. */
 static PrescriberNotices configured(Function<String,String> env){
  String url=env.apply(PREFIX+"BASE_URL");
  if(url==null||url.isBlank()){log("WARN","PRESCRIBERS_NOT_TOLD_NOT_CONFIGURED");return null;}
  try{
   if(!url.startsWith("https://"))throw new IllegalStateException("https");
   String secret=Files.readString(Path.of(env.apply(PREFIX+"CLIENT_SECRET_FILE")),StandardCharsets.UTF_8).strip();
   return new PrescriberNotices(url,new FeedRelay.ClientCredentials(env.apply(PREFIX+"TOKEN_ENDPOINT"),env.apply(PREFIX+"CLIENT_ID"),secret,env.apply(PREFIX+"AUDIENCE"),Clock.systemUTC()),FeedRelay.Policy.standard().maxBackoff(),Clock.systemUTC());
  }catch(IOException|RuntimeException e){log("ERROR","PRESCRIBERS_NOT_TOLD_CONNECTION_INVALID");return null;}
 }

 private interface Notice{
  UUID order();
  /** The same event always has the same command id, so a repeat after a lost answer is recognised. */
  UUID command();
  Map<String,Object> body();
  /** Notes that it was told, so it is not sent again. */
  int told(Connection c,FeedRelay.Scope s)throws SQLException;
 }
 private static UUID commandOf(String name){return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));}
 private record Refused(UUID delivery,UUID order,long version,int attempt,String reason) implements Notice{
  @Override public UUID command(){return commandOf("medicuria-m13-refusal|"+delivery+"|"+attempt);}
  @Override public Map<String,Object> body(){return Map.of("commandId",command().toString(),"orderVersion",version,"reasonCode",reason);}
  /** Only while it is still that refusal: one that was sent again meanwhile is judged anew. */
  @Override public int told(Connection c,FeedRelay.Scope s)throws SQLException{
   try(PreparedStatement p=c.prepareStatement("UPDATE medicuria_pharmacy.feed_deliveries SET told_attempt=? WHERE cell_id=? AND facility_id=? AND source_event_id=? AND status='BLOCKED' AND attempts=?")){
    p.setInt(1,attempt);p.setObject(2,s.cell());p.setObject(3,s.facility());p.setObject(4,delivery);p.setInt(5,attempt);return p.executeUpdate();
   }
  }
 }
 private record NotSupplied(UUID record,UUID order,long version,String reason) implements Notice{
  @Override public UUID command(){return commandOf("medicuria-m13-not-supplied|"+record);}
  @Override public Map<String,Object> body(){return Map.of("commandId",command().toString(),"orderVersion",version,"reasonCode",reason,"outcome","NOT_SUPPLIED");}
  @Override public int told(Connection c,FeedRelay.Scope s)throws SQLException{
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_pharmacy.not_supplied_notices(cell_id,facility_id,record_id) VALUES(?,?,?) ON CONFLICT DO NOTHING")){
    p.setObject(1,s.cell());p.setObject(2,s.facility());p.setObject(3,record);return p.executeUpdate();
   }
  }
 }
 /** One round for one facility. A fault here never stops the relay. */
 void tell(FeedRelay relay,FeedRelay.Scope s){
  if(clock.instant().isBefore(notBefore.getOrDefault(s,Instant.EPOCH)))return;
  try{
   List<Notice> waiting=new ArrayList<>(relay.local(s,c->untold(c,s)));
   waiting.addAll(relay.local(s,c->untoldNotSupplied(c,s)));
   for(Notice r:waiting){
    int status=send(s,r);
    // An answer that will not change is noted too, or the same refused call would be repeated for ever.
    if(status!=200&&status!=201&&status!=400&&status!=404&&status!=409&&status!=422){log("ERROR","PRESCRIBER_NOT_TOLD_YET_"+status);notBefore.put(s,clock.instant().plus(pause));return;}
    if(status>=400)log("ERROR","PRESCRIBER_NOT_TOLD_"+status);
    relay.local(s,c->r.told(c,s));
   }
  }catch(SQLException e){log("ERROR","PRESCRIBER_NOTICES_STATE_UNAVAILABLE");notBefore.put(s,clock.instant().plus(pause));}
 }
 private static List<Refused> untold(Connection c,FeedRelay.Scope s)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT source_event_id,order_ref,order_version,attempts,last_error FROM medicuria_pharmacy.feed_deliveries WHERE cell_id=? AND facility_id=? AND kind='ORDER' AND status='BLOCKED' "+
    "AND order_ref IS NOT NULL AND last_error IS NOT NULL AND told_attempt IS DISTINCT FROM attempts AND occurred_at>now()-make_interval(days=>?) ORDER BY occurred_at,source_event_id LIMIT ?")){
   p.setQueryTimeout(30);p.setObject(1,s.cell());p.setObject(2,s.facility());p.setInt(3,DAYS);p.setInt(4,BATCH);
   List<Refused> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new Refused(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getLong(3),r.getInt(4),r.getString(5)));}
   return out;
  }
 }
 /**
  * What the pharmacist recorded as not supplied and nobody was told. Not a cancellation by the review: the doctor already gets that as a question.
  * Not a record followed by a new reservation: the medicine is being prepared after all.
  */
 private static List<NotSupplied> untoldNotSupplied(Connection c,FeedRelay.Scope s)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT n.record_id,n.order_ref,n.order_version,n.reason_code FROM medicuria_pharmacy.not_supplied_records n WHERE n.cell_id=? AND n.facility_id=? AND n.reason_code<>? "+
    "AND n.recorded_at>now()-make_interval(days=>?) AND NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.not_supplied_notices t WHERE t.cell_id=n.cell_id AND t.facility_id=n.facility_id AND t.record_id=n.record_id) "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.dispenses x WHERE x.cell_id=n.cell_id AND x.facility_id=n.facility_id AND x.order_ref=n.order_ref AND x.reserved_at>n.recorded_at) ORDER BY n.recorded_at,n.record_id LIMIT ?")){
   p.setQueryTimeout(30);p.setObject(1,s.cell());p.setObject(2,s.facility());p.setString(3,DispenseService.CANCELLED);p.setInt(4,DAYS);p.setInt(5,BATCH);
   List<NotSupplied> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new NotSupplied(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getLong(3),r.getString(4)));}
   return out;
  }
 }
 /** The status of the answer, or -1 when there was none. */
 private int send(FeedRelay.Scope s,Notice r){
  try{
   HttpRequest q=HttpRequest.newBuilder(URI.create(base+r.order()+"/pharmacy-refusals")).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+tokens.token(s)).header("Content-Type","application/json").header("Accept","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(r.body()))).build();
   return http.send(q,HttpResponse.BodyHandlers.discarding()).statusCode();
  }catch(InterruptedException e){Thread.currentThread().interrupt();return -1;}
  catch(Exception e){return -1;}
 }
}
