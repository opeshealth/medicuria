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
 * Each scan starts in the overlap window behind the watermark because a row's time is assigned before commit. Bounded passes resume by
 * (time, id) up to the last visible source key captured when the scan began. A later scan revisits the overlap. Only acknowledged pages advance, and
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
 /** lagSeconds is the time between the newest event of the source and the last one M28 acknowledged; null until both are known. */
 public record CursorStatus(UUID cell,UUID facility,String source,Instant watermark,Instant lastSuccessAt,String lastError,long quarantinedTotal,Instant sourceHeadAt,Long lagSeconds){}
 /** What M28 says about one source right now: its id and, when it is approved, a credential; otherwise the reason nothing is sent. */
 private record Target(UUID id,String credential,String error){}
 private record Held(UUID source,String secret,Instant renewAt){}

 /** Reads the list of event sources: which table and columns of which service. */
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
 private final String baseUrl;private final Tokens tokens;private final Tuning fixed;
 /** The facility settings an administrator keeps in M28, read before every pass. The last known ones apply while M28 does not answer. */
 private record Tuning(Duration interval,Duration overlap,int batch,int maxPages){}
 private final Map<Scope,Tuning> tuning=new java.util.concurrent.ConcurrentHashMap<>();
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();

 /** Pages one pass may send while holding the cursor lock. A subsequent pass resumes the same scan. */
 public static final int DEFAULT_MAX_PAGES=100;
 public Feed(Connections feedDb,Map<String,Connections> sourceDbs,List<Source> sources,List<Scope> scopes,String baseUrl,Tokens tokens){this(feedDb,sourceDbs,sources,scopes,baseUrl,tokens,null,200,DEFAULT_MAX_PAGES);}
 /** The shortest interval of the facilities this worker serves. */
 public Duration interval(){return scopes.stream().map(this::tuning).map(Tuning::interval).min(Duration::compareTo).orElse(DEFAULTS.interval());}
 private static final Tuning DEFAULTS=new Tuning(Duration.ofSeconds(30),Duration.ofMinutes(5),200,DEFAULT_MAX_PAGES);
 private Tuning tuning(Scope s){return fixed!=null?fixed:tuning.getOrDefault(s,DEFAULTS);}
 private static int within(JsonNode n,String f,int low,int high,int other){int v=n.path(f).asInt(other);return v<low||v>high?other:v;}
 /** A given overlap replaces the facility settings (tests). M28 is the registry: the id, the approval and the credential of each source are read before every pass. A source without an approval is not sent. */
 public Feed(Connections feedDb,Map<String,Connections> sourceDbs,List<Source> sources,List<Scope> scopes,String baseUrl,Tokens tokens,Duration overlap,int batch,int maxPages){
  if(baseUrl==null||!baseUrl.matches("https?://.+")||scopes.isEmpty())throw new IllegalStateException("feed_not_configured");
  if(batch<1||batch>500)throw new IllegalArgumentException("feed_batch");
  if(maxPages<1)throw new IllegalArgumentException("feed_max_pages");
  this.feedDb=feedDb;this.sourceDbs=Map.copyOf(sourceDbs);this.sources=List.copyOf(sources);this.scopes=List.copyOf(scopes);
  this.baseUrl=baseUrl.replaceAll("/+$","");this.tokens=tokens;this.fixed=overlap==null?null:new Tuning(DEFAULTS.interval(),overlap,batch,maxPages);
 }
 private record Event(UUID id,String type,Instant at){}
 private static void scope(Connection c,List<String> settings,Scope s)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT set_config(?,?,true),set_config(?,?,true)")){
   p.setString(1,settings.get(0));p.setString(2,s.cell().toString());p.setString(3,settings.get(1));p.setString(4,s.facility().toString());p.executeQuery();
  }
 }
 private volatile boolean stateKept=true;
 /** Whether the last pass could read and write the feed's own records. A source or a receiver that is away does not count: that is a finished pass. */
 boolean stateKept(){return stateKept;}
 /** One pass over every hospital and source. A source that fails is counted and does not stop the others. */
 public Summary runOnce(){
  stateKept=true;
  int sent=0,quarantined=0,failed=0;
  for(Scope scope:scopes){Map<String,Target> registry=registry(scope);for(Source s:sources){
   try{int[] r=runSource(scope,s,registry);sent+=r[0];quarantined+=r[1];failed+=r[2];}
   catch(SQLException|RuntimeException e){failed++;if(e instanceof SQLException)stateKept=false;System.err.println("{\"level\":\"ERROR\",\"event\":\"analytics_feed\",\"code\":\"FEED_STATE_UNAVAILABLE\",\"source\":\""+s.key()+"\"}");}
  }}
  return new Summary(sent,quarantined,failed);
 }
 private final Map<String,Held> credentials=new java.util.concurrent.ConcurrentHashMap<>();
 /** Asks M28 before any cursor is locked. Every problem becomes the visible error of the sources, and no cursor moves. */
 private Map<String,Target> registry(Scope scope){
  Map<String,Target> out=new HashMap<>();
  String[] error=new String[1];
  JsonNode list=request(scope,"feed-sources",null,null,null,error);
  Map<String,JsonNode> known=new HashMap<>();
  if(list!=null){JsonNode t=list.path("settings");tuning.put(scope,new Tuning(Duration.ofSeconds(within(t,"runIntervalSeconds",10,3600,30)),Duration.ofMinutes(within(t,"overlapMinutes",1,1440,5)),
   within(t,"batchSize",1,500,200),within(t,"maxPages",1,1000,DEFAULT_MAX_PAGES)));}
  if(list!=null)for(JsonNode n:list.path("sources"))known.put(n.path("sourceKey").asString(""),n);
  for(Source s:sources){
   String held=scope+"|"+s.key();
   if(!sourceDbs.containsKey(s.key())){out.put(s.key(),new Target(null,null,"SOURCE_NOT_CONFIGURED"));continue;}
   if(list==null){out.put(s.key(),new Target(null,null,error[0]));continue;}
   JsonNode n=known.get(s.key());
   if(n==null){credentials.remove(held);out.put(s.key(),new Target(null,null,"SOURCE_NOT_REGISTERED"));continue;}
   UUID id=UUID.fromString(n.get("id").asString());
   String status=n.path("status").asString("");
   if(!status.equals("VERIFIED")){credentials.remove(held);out.put(s.key(),new Target(id,null,status.equals("SUSPENDED")?"SOURCE_SUSPENDED":"SOURCE_NOT_VERIFIED"));continue;}
   Held h=credentials.get(held);
   if(h==null||!h.source().equals(id)||!Instant.now().isBefore(h.renewAt())){
    String[] refused=new String[1];
    JsonNode c=request(scope,"sources/"+id+"/credentials",UUID.randomUUID().toString(),null,"",refused);
    if(c==null||!c.hasNonNull("credential")){credentials.remove(held);out.put(s.key(),new Target(id,null,refused[0]==null?"CREDENTIAL_MISSING":refused[0]));continue;}
    // A quarter of the hour is left for renewal, so a pass that starts with this credential also ends with it.
    h=new Held(id,c.get("credential").asString(),Instant.now().plus(Duration.ofMinutes(45)));
    credentials.put(held,h);
   }
   out.put(s.key(),new Target(id,h.secret(),null));
  }
  return out;
 }
 /** GET when body is null. Returns null and a coded error when M28 does not answer with 200 or 201. */
 private JsonNode request(Scope scope,String path,String key,String credential,String body,String[] error){
  try{
   var b=HttpRequest.newBuilder(URI.create(baseUrl+"/api/v1/analytics/"+path)).timeout(Duration.ofSeconds(15)).header("Authorization","Bearer "+tokens.token(scope));
   if(key!=null)b.header("Idempotency-Key",key);
   if(credential!=null)b.header("X-Feed-Credential",credential);
   if(body==null)b.GET();else b.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body));
   HttpResponse<String> r=http.send(b.build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()==200||r.statusCode()==201)return JSON.readTree(r.body());
   String code=null;
   try{JsonNode n=JSON.readTree(r.body());if(n.hasNonNull("error"))code=n.get("error").asString();}catch(RuntimeException ignored){}
   String mapped=(code==null?"HTTP_"+r.statusCode():code).toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_");
   error[0]=mapped.length()>64?mapped.substring(0,64):mapped;
   return null;
  }catch(InterruptedException e){Thread.currentThread().interrupt();error[0]="M28_UNREACHABLE";return null;}
  catch(Exception e){error[0]="M28_UNREACHABLE";return null;}
 }
 private static final List<String> FEED_SCOPE=List.of("medicuria.cell","medicuria.facility");
 private record Position(Instant at,UUID id){
  static Position read(ResultSet row,String timeColumn,String idColumn)throws SQLException{
   Timestamp at=row.getTimestamp(timeColumn);
   return at==null?null:new Position(at.toInstant(),row.getObject(idColumn,UUID.class));
  }
 }
 private record Cursor(Instant watermark,Position after,Position end){}
 /** Holds one cursor lock through a bounded pass. Only acknowledged pages advance its position. */
 private int[] runSource(Scope scope,Source s,Map<String,Target> registry)throws SQLException{
  try(Connection c=feedDb.open()){
   c.setAutoCommit(false);scope(c,FEED_SCOPE,scope);
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_analytics_feed.cursors(cell_id,facility_id,source_key) VALUES(?,?,?) ON CONFLICT DO NOTHING")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setString(3,s.key());p.executeUpdate();
   }
   c.commit();scope(c,FEED_SCOPE,scope);
   Cursor cursor;
   try(PreparedStatement p=c.prepareStatement("SELECT watermark,scan_after_at,scan_after_id,scan_end_at,scan_end_id FROM medicuria_analytics_feed.cursors WHERE cell_id=? AND facility_id=? AND source_key=? FOR UPDATE SKIP LOCKED")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setString(3,s.key());
    try(ResultSet r=p.executeQuery()){
     if(!r.next()){c.rollback();return new int[3];}
     Timestamp watermark=r.getTimestamp("watermark");
     cursor=new Cursor(watermark==null?null:watermark.toInstant(),Position.read(r,"scan_after_at","scan_after_id"),Position.read(r,"scan_end_at","scan_end_id"));
    }
   }
   Connections source=sourceDbs.get(s.key());
   Target target=registry.get(s.key());
   Tuning use=tuning(scope);int batch=use.batch();
   Instant head=null;
   int sent=0;long quarantined=0;
   String error=null;
   if(source==null)error=target.error();
   else try{
    Position newest=upperBound(source,s,scope);
    if(newest!=null)head=newest.at();
    error=target.error();
    Position end=error!=null?null:cursor.end()==null?newest:cursor.end();
    if(error==null)cursor=new Cursor(cursor.watermark(),cursor.after(),end);
    for(int page=0;end!=null&&page<use.maxPages();page++){
     List<Event> events=read(source,s,scope,cursor,use);
     if(events.isEmpty()){cursor=new Cursor(cursor.watermark(),null,null);break;}
     String[] sendError=new String[1];long[] pageQuarantined=new long[1];
     if(!send(scope,s,target,events,sendError,pageQuarantined)){error=sendError[0];break;}
     sent+=events.size();quarantined+=pageQuarantined[0];
     Event last=events.getLast();
     Position after=new Position(last.at(),last.id());
     Instant watermark=cursor.watermark();
     if(watermark==null||last.at().isAfter(watermark))watermark=last.at();
     if(events.size()<batch||after.equals(end)){
      cursor=new Cursor(watermark,null,null);
      break;
     }
     cursor=new Cursor(watermark,after,end);
    }
   }catch(SQLException e){error="SOURCE_READ_FAILED";}
   record(c,scope,s,cursor,error,quarantined,head);
   c.commit();
   return new int[]{sent,(int)quarantined,error==null?0:1};
  }
 }
 /** Saves how far a source was read, its last error and how many events were put aside. */
 private void record(Connection c,Scope scope,Source s,Cursor cursor,String error,long quarantined,Instant head)throws SQLException{
  String sql="UPDATE medicuria_analytics_feed.cursors SET source_head_at=COALESCE(?,source_head_at),watermark=?,scan_after_at=?,scan_after_id=?,scan_end_at=?,scan_end_id=?,last_error=?,"+
   "quarantined_total=quarantined_total+?,last_success_at=CASE WHEN ? THEN clock_timestamp() ELSE last_success_at END WHERE cell_id=? AND facility_id=? AND source_key=?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setTimestamp(1,head==null?null:Timestamp.from(head));
   p.setTimestamp(2,cursor.watermark()==null?null:Timestamp.from(cursor.watermark()));
   setPosition(p,3,cursor.after());setPosition(p,5,cursor.end());
   p.setString(7,error);p.setLong(8,quarantined);p.setBoolean(9,error==null);
   p.setObject(10,scope.cell());p.setObject(11,scope.facility());p.setString(12,s.key());p.executeUpdate();
  }
 }
 private static void setPosition(PreparedStatement p,int index,Position position)throws SQLException{
  p.setTimestamp(index,position==null?null:Timestamp.from(position.at()));
  p.setObject(index+1,position==null?null:position.id(),Types.OTHER);
 }
 private static String fromScope(Source s){
  return " FROM "+s.table()+" t WHERE t."+s.scopeColumns().get(0)+"=? AND t."+s.scopeColumns().get(1)+"=?";
 }
 /** The newest event of a source now. A scan ends there, so events that arrive meanwhile wait for the next one. */
 private Position upperBound(Connections db,Source s,Scope scope)throws SQLException{
  try(Connection c=db.open()){
   c.setAutoCommit(false);scope(c,s.scopeSettings(),scope);
   String sql="SELECT t."+s.occurredAt()+",t."+s.eventId()+fromScope(s)+" ORDER BY t."+s.occurredAt()+" DESC,t."+s.eventId()+" DESC LIMIT 1";
   try(PreparedStatement p=c.prepareStatement(sql)){
    p.setQueryTimeout(30);p.setObject(1,scope.cell());p.setObject(2,scope.facility());
    try(ResultSet r=p.executeQuery()){
     return r.next()?new Position(r.getTimestamp(1).toInstant(),r.getObject(2,UUID.class)):null;
    }
   }
  }
 }
 /** Reads the next events after the saved position, oldest first. A new scan starts a little before the last mark, so an event saved late is not missed. */
 private List<Event> read(Connections db,Source s,Scope scope,Cursor cursor,Tuning use)throws SQLException{
  try(Connection c=db.open()){
   c.setAutoCommit(false);scope(c,s.scopeSettings(),scope);
   String order="t."+s.occurredAt()+",t."+s.eventId();
   String sql="SELECT t."+s.eventId()+",t."+s.eventType()+"::text,t."+s.occurredAt()+fromScope(s)+" AND ("+order+")<=(?,?)";
   if(cursor.after()!=null)sql+=" AND ("+order+")>(?,?)";
   else if(cursor.watermark()!=null)sql+=" AND t."+s.occurredAt()+">=?";
   List<Event> out=new ArrayList<>();
   try(PreparedStatement p=c.prepareStatement(sql+" ORDER BY "+order+" LIMIT ?")){
    p.setQueryTimeout(30);p.setObject(1,scope.cell());p.setObject(2,scope.facility());setPosition(p,3,cursor.end());
    int limitIndex=5;
    if(cursor.after()!=null){setPosition(p,5,cursor.after());limitIndex=7;}
    else if(cursor.watermark()!=null){p.setTimestamp(5,Timestamp.from(cursor.watermark().minus(use.overlap())));limitIndex=6;}
    p.setInt(limitIndex,use.batch());
    try(ResultSet r=p.executeQuery()){while(r.next())out.add(new Event(r.getObject(1,UUID.class),r.getString(2),r.getTimestamp(3).toInstant()));}
   }
   return out;
  }
 }
 /**
  * Sends a group of events. The key is made from the events themselves, so a repeat is not counted twice. A refused credential is dropped and a new one
  * is asked for in the next pass.
  */
 private boolean send(Scope scope,Source s,Target target,List<Event> events,String[] error,long[] quarantined){
  List<Map<String,Object>> items=new ArrayList<>();StringBuilder digest=new StringBuilder(target.id().toString());
  for(Event e:events){
   digest.append('|').append(e.id());
   items.add(Map.of("sourceEventId",e.id().toString(),"entityKey",e.id().toString(),"sourceVersion",1,"occurredAt",e.at().toString(),"payload",Map.of("event_type",e.type())));
  }
  JsonNode n=request(scope,"sources/"+target.id()+"/events",UUID.nameUUIDFromBytes(digest.toString().getBytes(StandardCharsets.UTF_8)).toString(),target.credential(),JSON.writeValueAsString(Map.of("events",items)),error);
  if(n!=null){quarantined[0]=n.path("quarantined").asLong(0);return true;}
  if("FEED_CREDENTIAL_DENIED".equals(error[0]))credentials.remove(scope+"|"+s.key());   // the next pass asks for a new one
  return false;
 }
 /** For each source, how far it was read, its last error and how many seconds it is behind. */
 public List<CursorStatus> status()throws SQLException{
  List<CursorStatus> out=new ArrayList<>();
  for(Scope scope:scopes)try(Connection c=feedDb.open()){
   c.setAutoCommit(false);scope(c,FEED_SCOPE,scope);
   try(PreparedStatement p=c.prepareStatement("SELECT source_key,watermark,last_success_at,last_error,quarantined_total,source_head_at FROM medicuria_analytics_feed.cursors ORDER BY source_key");ResultSet r=p.executeQuery()){
    while(r.next()){Timestamp w=r.getTimestamp(2),l=r.getTimestamp(3),h=r.getTimestamp(6);Long lag=w==null||h==null?null:Math.max(0,Duration.between(w.toInstant(),h.toInstant()).toSeconds());
     out.add(new CursorStatus(scope.cell(),scope.facility(),r.getString(1),w==null?null:w.toInstant(),l==null?null:l.toInstant(),r.getString(4),r.getLong(5),h==null?null:h.toInstant(),lag));}
   }
   c.rollback();
  }
  return out;
 }
 public static boolean healthy(List<CursorStatus> status){return status.stream().allMatch(s->s.lastError()==null);}
}
