package org.medicuria.analyticsfeed;

import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Feeds M28 from module outbox tables. Only an event identifier, type and time leave the source, never the payload.
 * Each pass re-reads an overlap window behind the watermark, because a row's time is assigned before it commits, and walks it by
 * (time, id) keyset so a window larger than one page is read to the end. The watermark moves only over pages M28 accepted, and
 * resends are safe because M28 deduplicates on sourceEventId.
 */
public final class Feed {
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private static final Pattern TABLE=Pattern.compile("[a-z_][a-z0-9_]*(\\.[a-z_][a-z0-9_]*)?"),COLUMN=Pattern.compile("[a-z_][a-z0-9_]*"),SETTING=Pattern.compile("[a-z_]+\\.[a-z_]+"),KEY=Pattern.compile("[a-z][a-z0-9_.-]{1,47}");
 @FunctionalInterface public interface Connections{Connection open()throws SQLException;}
 @FunctionalInterface public interface Tokens{String token(Scope scope)throws Exception;}
 public record Scope(UUID cell,UUID facility){}
 public record Source(String key,String table,String eventId,String eventType,String occurredAt,List<String> scopeColumns,List<String> scopeSettings){
  public Source{
   if(key==null||!KEY.matcher(key).matches()||!TABLE.matcher(table).matches())throw new IllegalArgumentException("invalid_feed_source");
   for(String c:List.of(eventId,eventType,occurredAt,scopeColumns.get(0),scopeColumns.get(1)))if(!COLUMN.matcher(c).matches())throw new IllegalArgumentException("invalid_feed_column");
   for(String s:scopeSettings)if(!SETTING.matcher(s).matches())throw new IllegalArgumentException("invalid_feed_setting");
  }
 }
 public record Summary(int sent,int quarantined,int failed){}
 public record CursorStatus(UUID cell,UUID facility,String source,Instant watermark,Instant lastSuccessAt,String lastError,long quarantinedTotal){}

 public static List<Source> loadSources(Path path){
  try{
   JsonNode root=JSON.readTree(Files.readString(path,StandardCharsets.UTF_8));
   List<Source> out=new ArrayList<>();
   for(JsonNode n:root.get("sources")){
    JsonNode d=root.get("defaults");
    out.add(new Source(n.get("key").asString(),n.get("table").asString(),n.get("eventId").asString(),n.get("eventType").asString(),n.get("occurredAt").asString(),
     strings(n.has("scopeColumns")?n.get("scopeColumns"):d.get("scopeColumns")),strings(n.has("scopeSettings")?n.get("scopeSettings"):d.get("scopeSettings"))));
   }
   return List.copyOf(out);
  }catch(java.io.IOException e){throw new IllegalStateException("feed_sources_unreadable");}
 }
 private static List<String> strings(JsonNode n){List<String> o=new ArrayList<>();n.forEach(x->o.add(x.asString()));return o;}
 /** Applied once per source by its database owner: read-only and still limited to the facility the feed sets. */
 public static String authoritySql(Source s,String role){
  if(!COLUMN.matcher(role).matches())throw new IllegalArgumentException("invalid_role");
  String schema=s.table().contains(".")?"GRANT USAGE ON SCHEMA "+s.table().substring(0,s.table().indexOf('.'))+" TO "+role+";\n":"";
  return "BEGIN;\n"+schema+"GRANT SELECT ON "+s.table()+" TO "+role+";\nDROP POLICY IF EXISTS m28_feed_read ON "+s.table()+";\nCREATE POLICY m28_feed_read ON "+s.table()+" FOR SELECT TO "+role+" USING ("+
   s.scopeColumns().get(0)+"=NULLIF(current_setting('"+s.scopeSettings().get(0)+"',true),'')::uuid AND "+s.scopeColumns().get(1)+"=NULLIF(current_setting('"+s.scopeSettings().get(1)+"',true),'')::uuid);\nCOMMIT;\n";
 }

 private final Connections feedDb;private final Map<String,Connections> sourceDbs;private final List<Source> sources;private final List<Scope> scopes;
 private final Map<String,UUID> analyticsSourceIds;private final String baseUrl;private final Tokens tokens;private final Duration overlap;private final int batch;private final int maxPages;
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();

 /** Pages one pass may send while it holds the cursor lock. At 200 per page, only more than 20,000 events inside one overlap window can stall. */
 public static final int DEFAULT_MAX_PAGES=100;
 public Feed(Connections feedDb,Map<String,Connections> sourceDbs,List<Source> sources,List<Scope> scopes,Map<String,UUID> analyticsSourceIds,String baseUrl,Tokens tokens,Duration overlap,int batch){
  this(feedDb,sourceDbs,sources,scopes,analyticsSourceIds,baseUrl,tokens,overlap,batch,DEFAULT_MAX_PAGES);
 }
 /** analyticsSourceIds holds ids M28 issued when each source was registered and independently verified. A source without one is not sent. */
 public Feed(Connections feedDb,Map<String,Connections> sourceDbs,List<Source> sources,List<Scope> scopes,Map<String,UUID> analyticsSourceIds,String baseUrl,Tokens tokens,Duration overlap,int batch,int maxPages){
  if(baseUrl==null||!baseUrl.matches("https?://.+")||scopes.isEmpty())throw new IllegalStateException("feed_not_configured");
  if(batch<1||batch>500)throw new IllegalArgumentException("feed_batch");
  if(maxPages<1)throw new IllegalArgumentException("feed_max_pages");
  this.feedDb=feedDb;this.sourceDbs=Map.copyOf(sourceDbs);this.sources=List.copyOf(sources);this.scopes=List.copyOf(scopes);this.analyticsSourceIds=Map.copyOf(analyticsSourceIds);
  this.baseUrl=baseUrl.replaceAll("/+$","");this.tokens=tokens;this.overlap=overlap;this.batch=batch;this.maxPages=maxPages;
 }
 private record Event(UUID id,String type,Instant at){}
 private static void scope(Connection c,List<String> settings,Scope s)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT set_config(?,?,true),set_config(?,?,true)")){
   p.setString(1,settings.get(0));p.setString(2,s.cell().toString());p.setString(3,settings.get(1));p.setString(4,s.facility().toString());p.executeQuery();
  }
 }
 public Summary runOnce(){
  int sent=0,quarantined=0,failed=0;
  for(Scope scope:scopes)for(Source s:sources){
   try{int[] r=runSource(scope,s);sent+=r[0];quarantined+=r[1];failed+=r[2];}
   catch(SQLException|RuntimeException e){failed++;System.err.println("{\"level\":\"ERROR\",\"event\":\"analytics_feed\",\"code\":\"FEED_STATE_UNAVAILABLE\",\"source\":\""+s.key()+"\"}");}
  }
  return new Summary(sent,quarantined,failed);
 }
 private static final List<String> FEED_SCOPE=List.of("medicuria.cell","medicuria.facility");
 /** Holds the cursor row lock through the send, so two workers never move one source's watermark at the same time. */
 private int[] runSource(Scope scope,Source s)throws SQLException{
  try(Connection c=feedDb.open()){
   c.setAutoCommit(false);scope(c,FEED_SCOPE,scope);
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_analytics_feed.cursors(cell_id,facility_id,source_key) VALUES(?,?,?) ON CONFLICT DO NOTHING")){p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setString(3,s.key());p.executeUpdate();}
   c.commit();scope(c,FEED_SCOPE,scope);
   Instant watermark;
   try(PreparedStatement p=c.prepareStatement("SELECT watermark FROM medicuria_analytics_feed.cursors WHERE cell_id=? AND facility_id=? AND source_key=? FOR UPDATE SKIP LOCKED")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setString(3,s.key());
    try(ResultSet r=p.executeQuery()){if(!r.next()){c.rollback();return new int[3];}Timestamp t=r.getTimestamp(1);watermark=t==null?null:t.toInstant();}
   }
   UUID target=analyticsSourceIds.get(s.key());
   if(target==null||!sourceDbs.containsKey(s.key())){record(c,scope,s,watermark,"SOURCE_NOT_CONFIGURED",0,false);c.commit();return new int[]{0,0,1};}
   Instant afterAt=watermark==null?Instant.EPOCH:watermark.minus(overlap),high=watermark;UUID afterId=new UUID(0,0);
   int sent=0;long quarantined=0;boolean more=false;
   for(int page=0;page<maxPages;page++){
    List<Event> events;
    try{events=read(sourceDbs.get(s.key()),s,scope,afterAt,afterId);}
    catch(SQLException e){record(c,scope,s,high,"SOURCE_READ_FAILED",quarantined,false);c.commit();return new int[]{sent,(int)quarantined,1};}
    more=events.size()==batch;
    if(events.isEmpty())break;
    String[] error=new String[1];long[] q=new long[1];
    if(!send(scope,target,events,error,q)){record(c,scope,s,high,error[0],quarantined,false);c.commit();return new int[]{sent,(int)quarantined,1};}
    sent+=events.size();quarantined+=q[0];
    Event last=events.getLast();afterAt=last.at();afterId=last.id();
    if(high==null||afterAt.isAfter(high))high=afterAt;
    if(!more)break;
   }
   // Out of pages with more to read and nothing newer than the old watermark: the next pass would resend this same window forever.
   if(more&&watermark!=null&&!high.isAfter(watermark)){record(c,scope,s,high,"FEED_STALLED",quarantined,false);c.commit();return new int[]{sent,(int)quarantined,1};}
   record(c,scope,s,high,null,quarantined,true);
   c.commit();
   return new int[]{sent,(int)quarantined,0};
  }
 }
 private void record(Connection c,Scope scope,Source s,Instant watermark,String error,long quarantined,boolean success)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("UPDATE medicuria_analytics_feed.cursors SET watermark=?,last_error=?,quarantined_total=quarantined_total+?,last_success_at=CASE WHEN ? THEN clock_timestamp() ELSE last_success_at END WHERE cell_id=? AND facility_id=? AND source_key=?")){
   p.setTimestamp(1,watermark==null?null:Timestamp.from(watermark));p.setString(2,error);p.setLong(3,quarantined);p.setBoolean(4,success);p.setObject(5,scope.cell());p.setObject(6,scope.facility());p.setString(7,s.key());p.executeUpdate();
  }
 }
 private List<Event> read(Connections db,Source s,Scope scope,Instant afterAt,UUID afterId)throws SQLException{
  try(Connection c=db.open()){
   c.setAutoCommit(false);scope(c,s.scopeSettings(),scope);
   String sql="SELECT t."+s.eventId()+",t."+s.eventType()+"::text,t."+s.occurredAt()+" FROM "+s.table()+" t WHERE t."+s.scopeColumns().get(0)+"=? AND t."+s.scopeColumns().get(1)+"=? AND (t."+s.occurredAt()+",t."+s.eventId()+")>(?,?::uuid) ORDER BY t."+s.occurredAt()+",t."+s.eventId()+" LIMIT ?";
   List<Event> out=new ArrayList<>();
   try(PreparedStatement p=c.prepareStatement(sql)){
    p.setQueryTimeout(30);p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setTimestamp(3,Timestamp.from(afterAt));p.setObject(4,afterId);p.setInt(5,batch);
    try(ResultSet r=p.executeQuery()){while(r.next())out.add(new Event(r.getObject(1,UUID.class),r.getString(2),r.getTimestamp(3).toInstant()));}
   }
   c.rollback();
   return out;
  }
 }
 private boolean send(Scope scope,UUID target,List<Event> events,String[] error,long[] quarantined){
  List<Map<String,Object>> items=new ArrayList<>();StringBuilder digest=new StringBuilder(target.toString());
  for(Event e:events){
   digest.append('|').append(e.id());
   items.add(Map.of("sourceEventId",e.id().toString(),"entityKey",e.id().toString(),"sourceVersion",1,"occurredAt",e.at().toString(),"payload",Map.of("event_type",e.type())));
  }
  try{
   HttpRequest req=HttpRequest.newBuilder(URI.create(baseUrl+"/api/v1/analytics/sources/"+target+"/events")).timeout(Duration.ofSeconds(15))
    .header("Authorization","Bearer "+tokens.token(scope)).header("Content-Type","application/json")
    .header("Idempotency-Key",UUID.nameUUIDFromBytes(digest.toString().getBytes(StandardCharsets.UTF_8)).toString())
    .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(Map.of("events",items)))).build();
   HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()==200||r.statusCode()==201){JsonNode n=JSON.readTree(r.body());quarantined[0]=n.path("quarantined").asLong(0);return true;}
   String code=null;
   try{JsonNode n=JSON.readTree(r.body());if(n.hasNonNull("error"))code=n.get("error").asString();}catch(RuntimeException ignored){}
   String mapped=(code==null?"HTTP_"+r.statusCode():code).toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_");
   error[0]=mapped.length()>64?mapped.substring(0,64):mapped;
   return false;
  }catch(InterruptedException e){Thread.currentThread().interrupt();error[0]="M28_UNREACHABLE";return false;}
  catch(Exception e){error[0]="M28_UNREACHABLE";return false;}
 }
 public List<CursorStatus> status()throws SQLException{
  List<CursorStatus> out=new ArrayList<>();
  for(Scope scope:scopes)try(Connection c=feedDb.open()){
   c.setAutoCommit(false);scope(c,FEED_SCOPE,scope);
   try(PreparedStatement p=c.prepareStatement("SELECT source_key,watermark,last_success_at,last_error,quarantined_total FROM medicuria_analytics_feed.cursors ORDER BY source_key");ResultSet r=p.executeQuery()){
    while(r.next()){Timestamp w=r.getTimestamp(2),l=r.getTimestamp(3);out.add(new CursorStatus(scope.cell(),scope.facility(),r.getString(1),w==null?null:w.toInstant(),l==null?null:l.toInstant(),r.getString(4),r.getLong(5)));}
   }
   c.rollback();
  }
  return out;
 }
 public static boolean healthy(List<CursorStatus> status){return status.stream().allMatch(s->s.lastError()==null);}
}
