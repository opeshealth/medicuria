package org.medicuria.portal;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Relay of the portal outbox (m18.consent_choice.* only) to the services that act on a patient's portal choices: clinical-core (care team
 * reading the chart) and operations-core (SMS). Same pattern as the clinical outbox dispatcher: rows are claimed by a fenced lease through
 * the dedicated medicuria_portal_dispatcher database role (V340), delivered over HTTP to each target, then acknowledged. A patient's choice is
 * never given up: whatever a target answers, the event waits (at most five minutes) and is tried again until every target has taken it, and a
 * target that is away does not hold back the others. The first run starts at the oldest choice, so earlier choices arrive too. Delivery is
 * at-least-once; both receivers are idempotent on the portal event id and use the time of the choice, so a late event never overrides a newer one.
 *
 * OFF (with a warning at start) unless MEDICURIA_PORTAL_EVENT_RELAY_TARGETS is set. When it is set, these are required, or start-up fails:
 * MEDICURIA_PORTAL_DISPATCHER_JDBC_URL, MEDICURIA_PORTAL_DISPATCHER_USER, MEDICURIA_PORTAL_DISPATCHER_PASSWORD_FILE, and one way to sign in:
 * MEDICURIA_PORTAL_RELAY_TOKEN_FILE (one token for every target), or a service client per target, in the order of the targets:
 * MEDICURIA_PORTAL_EVENT_RELAY_TOKEN_ENDPOINT, _CLIENT_IDS, _AUDIENCES and _CLIENT_SECRET_FILES (comma-separated).
 * Targets are comma-separated https URLs, or http to a single-label host on the private service network.
 */
@Component
public class PortalEventRelay implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(PortalEventRelay.class);
 record Client(String id,String audience,Path secretFile){}
 /** tokenFile, or tokenEndpoint with one client per target. */
 record Config(List<URI> targets,String jdbcUrl,String user,Path passwordFile,Path tokenFile,URI tokenEndpoint,List<Client> clients){}
 private record TokenKey(int target,UUID cell,UUID facility){}
 private record Token(String value,Instant renewAt){}
 private final Map<TokenKey,Token> tokens=new ConcurrentHashMap<>();
 private final Optional<Config> config;private final JsonMapper json;private final CellPlacements placements;private final String worker;
 private ScheduledExecutorService timer;private volatile boolean running;
 @Autowired public PortalEventRelay(JsonMapper json,CellPlacements placements){this(json,System.getenv(),placements);}
 PortalEventRelay(JsonMapper json,Map<String,String> env){this(json,env,CellPlacements.from(k->null));}
 PortalEventRelay(JsonMapper json,Map<String,String> env,CellPlacements placements){this(json,config(env),placements,"portal-event-relay");}
 /** For a worker that sends other events of the same outbox; "worker" names its thread, pool and log lines. */
 protected PortalEventRelay(JsonMapper json,Optional<Config> config,CellPlacements placements,String worker){this.json=json;this.config=config;this.placements=placements;this.worker=worker;}

 /** What this worker takes from the outbox. Consent choices have no age limit. */
 protected PortalOutboxDispatcher dispatcher(PortalOutboxDispatcher.Connections connections){
  return new PortalOutboxDispatcher(connections,12,Duration.ofSeconds(5),Duration.ofMinutes(5));
 }
 /** What stops working when the settings are missing, for the warning at start. */
 protected String offWarning(){return "MEDICURIA_PORTAL_EVENT_RELAY_* is not configured: a patient's portal choices reach neither the chart nor the SMS sender";}
 /** Whether the receiver has the event, from its status and answer. */
 protected boolean taken(int status,String answer){return status/100==2;}

 static Optional<Config> config(Map<String,String> env){return config(env,"MEDICURIA_PORTAL_EVENT_RELAY_");}
 /** Empty when the worker is off; throws when it is half configured (a deployment error must not pass silently). */
 static Optional<Config> config(Map<String,String> env,String prefix){
  String targets=env.getOrDefault(prefix+"TARGETS","").trim();
  if(targets.isEmpty())return Optional.empty();
  List<URI> uris=new ArrayList<>();
  for(String t:targets.split(","))if(!t.isBlank())uris.add(target(t.trim()));
  String url=need(env,"MEDICURIA_PORTAL_DISPATCHER_JDBC_URL"),user=need(env,"MEDICURIA_PORTAL_DISPATCHER_USER");
  if(!url.startsWith("jdbc:postgresql:"))throw new IllegalStateException("portal_relay_misconfigured");
  Path password=Path.of(need(env,"MEDICURIA_PORTAL_DISPATCHER_PASSWORD_FILE"));
  if(env.getOrDefault(prefix+"TOKEN_ENDPOINT","").isBlank())
   return Optional.of(new Config(List.copyOf(uris),url,user,password,Path.of(need(env,"MEDICURIA_PORTAL_RELAY_TOKEN_FILE")),null,List.of()));
  URI endpoint=target(need(env,prefix+"TOKEN_ENDPOINT"));
  List<String> ids=list(env,prefix+"CLIENT_IDS",uris.size()),audiences=list(env,prefix+"AUDIENCES",uris.size()),secrets=list(env,prefix+"CLIENT_SECRET_FILES",uris.size());
  List<Client> clients=new ArrayList<>();
  for(int i=0;i<uris.size();i++)clients.add(new Client(ids.get(i),audiences.get(i),Path.of(secrets.get(i))));
  return Optional.of(new Config(List.copyOf(uris),url,user,password,null,endpoint,List.copyOf(clients)));
 }
 /** Exactly one value per target, none empty. */
 private static List<String> list(Map<String,String> env,String key,int size){
  List<String> out=Arrays.stream(need(env,key).split(",",-1)).map(String::strip).toList();
  if(out.size()!=size||out.stream().anyMatch(String::isEmpty))throw new IllegalStateException("portal_relay_misconfigured");
  return out;
 }
 private static String need(Map<String,String> env,String k){
  String v=env.getOrDefault(k,"").trim();if(v.isEmpty())throw new IllegalStateException("portal_relay_misconfigured");return v;
 }
 /** Accepts an https address, or plain http for a service name inside the deployment only (a name without a dot). Anything else stops the start-up. */
 static URI target(String value){
  URI u;try{u=URI.create(value);}catch(IllegalArgumentException e){throw new IllegalStateException("portal_relay_misconfigured");}
  boolean https="https".equals(u.getScheme()),internal="http".equals(u.getScheme())&&u.getHost()!=null&&!u.getHost().contains(".");
  if(u.getHost()==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null||!(https||internal))
   throw new IllegalStateException("portal_relay_misconfigured");
  return u;
 }
 boolean enabled(){return config.isPresent();}

 /** The body each receiver gets: the portal event as stored, with its payload as a JSON object. */
 String body(PortalOutboxDispatcher.Event e){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("eventId",e.outboxId().toString());m.put("cellId",e.cellId().toString());m.put("facilityId",e.facilityId().toString());
  m.put("eventType",e.eventType());m.put("payload",json.readTree(e.payload()));m.put("createdAt",e.createdAt());
  return json.writeValueAsString(m);
 }
 /** Every target is tried, then the event waits when one of them did not take it. The receivers recognise the repeat for the others. */
 PortalOutboxDispatcher.Sink sink(HttpClient client,Config c){
  return e->{
   String body=body(e);List<String> waiting=new ArrayList<>();
   for(int i=0;i<c.targets().size();i++){
    String problem=deliver(client,c,i,e,body);
    if(problem!=null)waiting.add(problem);
   }
   if(!waiting.isEmpty())throw new PortalOutboxDispatcher.Waiting(String.join(",",waiting));
  };
 }
 /** Null when the target took the event; otherwise what stopped it, without any secret or patient data. */
 private String deliver(HttpClient client,Config c,int i,PortalOutboxDispatcher.Event e,String body)throws InterruptedException{
  String host=c.targets().get(i).getHost();
  try{
   HttpResponse<String> r=client.send(HttpRequest.newBuilder(c.targets().get(i)).timeout(Duration.ofSeconds(10))
    .header("Authorization","Bearer "+token(client,c,i,e)).header("Content-Type","application/json").header("Accept","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(body,StandardCharsets.UTF_8)).build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8),65536));
   if(taken(r.statusCode(),r.body()))return null;
   if(r.statusCode()==401||r.statusCode()==403)tokens.remove(new TokenKey(i,e.cellId(),e.facilityId()));
   LOG.warn("{} {} answered {} for event {}",worker,host,r.statusCode(),e.outboxId());
   return host+"_"+r.statusCode();
  }catch(IOException|RuntimeException x){
   LOG.warn("{} {} not reached for event {}: {}",worker,host,e.outboxId(),x.getClass().getSimpleName());
   return host+"_unavailable";
  }
 }
 /**
  * The token for one receiver and one hospital: from a file when one is configured, otherwise from the token service, kept until one minute before it
  * ends.
  */
 private String token(HttpClient client,Config c,int i,PortalOutboxDispatcher.Event e)throws IOException,InterruptedException{
  if(c.tokenFile()!=null)return secret(c.tokenFile());
  TokenKey key=new TokenKey(i,e.cellId(),e.facilityId());Token held=tokens.get(key);Instant now=Instant.now();
  if(held!=null&&now.isBefore(held.renewAt()))return held.value();
  Client who=c.clients().get(i);
  String basic=Base64.getEncoder().encodeToString((form(who.id())+":"+form(secret(who.secretFile()))).getBytes(StandardCharsets.UTF_8));
  HttpResponse<String> r=client.send(HttpRequest.newBuilder(c.tokenEndpoint()).timeout(Duration.ofSeconds(5))
   .header("Authorization","Basic "+basic).header("Content-Type","application/x-www-form-urlencoded").header("Accept","application/json")
   .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience="+form(who.audience())+"&medicuria_cell="+e.cellId()+"&medicuria_facility="+e.facilityId())).build(),
   HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
  if(r.statusCode()!=200)throw new IOException("relay_token_status_"+r.statusCode());
  var n=json.readTree(r.body());
  if(n==null||!n.hasNonNull("access_token")||!n.hasNonNull("expires_in"))throw new IOException("relay_token_unusable");
  Token t=new Token(n.get("access_token").asString(),now.plusSeconds(Math.max(0,n.get("expires_in").asLong()-60)));
  tokens.put(key,t);return t.value();
 }
 private static String form(String v){return java.net.URLEncoder.encode(v,StandardCharsets.UTF_8);}
 private static String secret(Path file)throws IOException{
  String v=Files.readString(file,StandardCharsets.US_ASCII).strip();
  if(v.isEmpty()||v.length()>8192)throw new IOException("relay_secret_unusable");
  return v;
 }

 /** Starts the worker, which runs every five seconds. Without its settings it does not run, and a warning says what is then not delivered. */
 @Override public synchronized void start(){
  if(running)return;
  if(config.isEmpty()){LOG.warn(offWarning());return;}
  Config c=config.get();
  PortalOutboxDispatcher d=dispatcher(()->{
   Connection x=pool(c).getConnection();x.setAutoCommit(false);return x;
  });
  HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
  PortalOutboxDispatcher.Sink sink=sink(client,c);UUID holder=UUID.randomUUID();
  timer=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,worker);t.setDaemon(true);return t;});
  timer.scheduleWithFixedDelay(()->{
   try{var res=d.runOnce(holder,Instant.now(),10,300,sink);
    if(res.failed()>0||res.deadLettered()>0)LOG.warn("{} delivered={} failed={} deadLettered={}",worker,res.delivered(),res.failed(),res.deadLettered());}
   catch(RuntimeException e){LOG.warn("{} unavailable: {} caused by {}",worker,e.getClass().getName(),e.getCause()==null?"nothing else":e.getCause().getClass().getName());}
  },5,5,TimeUnit.SECONDS);
  running=true;
 }
 /**
  * Without these limits one connection that was being opened when the database stopped is waited for without end, and the pool never recovers. A value
  * given in the address, or with the login, wins.
  */
 static void limits(com.zaxxer.hikari.HikariConfig h){
  java.util.Map.of("loginTimeout","10","connectTimeout","10","socketTimeout","300","tcpKeepAlive","true").forEach(h.getDataSourceProperties()::putIfAbsent);
 }
 private com.zaxxer.hikari.HikariDataSource pool;
 /** A small pool for the relay's own role, created on first use so an unreadable secret is retried on the next tick; same credentials and M39 options as placements.connect. */
 private synchronized javax.sql.DataSource pool(Config c)throws SQLException{
  if(pool!=null)return pool;
  com.zaxxer.hikari.HikariConfig h=new com.zaxxer.hikari.HikariConfig();
  h.setJdbcUrl(c.jdbcUrl());h.setDataSourceProperties(placements.connect(c.user(),readSecret(c.passwordFile())));limits(h);
  h.setUsername(c.user());h.setMaximumPoolSize(2);h.setMinimumIdle(0);h.setInitializationFailTimeout(-1);h.setPoolName(worker);
  pool=new com.zaxxer.hikari.HikariDataSource(h);return pool;
 }
 private static String readSecret(Path p)throws SQLException{
  try{return Files.readString(p,StandardCharsets.UTF_8).strip();}catch(IOException e){throw new SQLException("dispatcher_password_unreadable");}
 }
 @Override public synchronized void stop(){if(timer!=null)timer.shutdownNow();if(pool!=null){pool.close();pool=null;}running=false;}
 @Override public boolean isRunning(){return running;}
}
