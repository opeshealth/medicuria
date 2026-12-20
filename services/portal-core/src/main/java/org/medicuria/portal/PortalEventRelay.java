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
 * the dedicated medicuria_portal_dispatcher database role (V340), delivered over HTTP to each target, then acknowledged; failures back off and
 * are dead-lettered after a bounded number of attempts, never faked as delivered. Delivery is at-least-once; both receivers are idempotent
 * on the portal event id. The caller is a service principal: its bearer token is read from a file the deployment provides.
 *
 * OFF unless MEDICURIA_PORTAL_EVENT_RELAY_TARGETS is set. When it is set, every other setting below is required, or start-up fails:
 * MEDICURIA_PORTAL_DISPATCHER_JDBC_URL, MEDICURIA_PORTAL_DISPATCHER_USER, MEDICURIA_PORTAL_DISPATCHER_PASSWORD_FILE,
 * MEDICURIA_PORTAL_RELAY_TOKEN_FILE. Targets are comma-separated https URLs, or http to a single-label host on the private service network.
 */
@Component
public class PortalEventRelay implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(PortalEventRelay.class);
 record Config(List<URI> targets,String jdbcUrl,String user,Path passwordFile,Path tokenFile){}
 private final Optional<Config> config;private final JsonMapper json;private final CellPlacements placements;
 private ScheduledExecutorService timer;private volatile boolean running;
 @Autowired public PortalEventRelay(JsonMapper json,CellPlacements placements){this(json,System.getenv(),placements);}
 PortalEventRelay(JsonMapper json,Map<String,String> env){this(json,env,CellPlacements.from(k->null));}
 PortalEventRelay(JsonMapper json,Map<String,String> env,CellPlacements placements){this.json=json;this.config=config(env);this.placements=placements;}

 /** Empty when the relay is off; throws when it is half configured (a deployment error must not pass silently). */
 static Optional<Config> config(Map<String,String> env){
  String targets=env.getOrDefault("MEDICURIA_PORTAL_EVENT_RELAY_TARGETS","").trim();
  if(targets.isEmpty())return Optional.empty();
  List<URI> uris=new ArrayList<>();
  for(String t:targets.split(","))if(!t.isBlank())uris.add(target(t.trim()));
  String url=need(env,"MEDICURIA_PORTAL_DISPATCHER_JDBC_URL"),user=need(env,"MEDICURIA_PORTAL_DISPATCHER_USER");
  if(!url.startsWith("jdbc:postgresql:"))throw new IllegalStateException("portal_relay_misconfigured");
  return Optional.of(new Config(List.copyOf(uris),url,user,Path.of(need(env,"MEDICURIA_PORTAL_DISPATCHER_PASSWORD_FILE")),
   Path.of(need(env,"MEDICURIA_PORTAL_RELAY_TOKEN_FILE"))));
 }
 private static String need(Map<String,String> env,String k){
  String v=env.getOrDefault(k,"").trim();if(v.isEmpty())throw new IllegalStateException("portal_relay_misconfigured");return v;
 }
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
 PortalOutboxDispatcher.Sink sink(HttpClient client,Config c){
  return e->{
   String token=Files.readString(c.tokenFile(),StandardCharsets.US_ASCII).strip();
   if(token.isEmpty()||token.length()>8192)throw new IOException("relay_token_unusable");
   String body=body(e);
   for(URI t:c.targets()){
    HttpResponse<Void> r=client.send(HttpRequest.newBuilder(t).timeout(Duration.ofSeconds(10))
     .header("Authorization","Bearer "+token).header("Content-Type","application/json")
     .POST(HttpRequest.BodyPublishers.ofString(body,StandardCharsets.UTF_8)).build(),HttpResponse.BodyHandlers.discarding());
    if(r.statusCode()/100!=2)throw new IOException("relay_target_status_"+r.statusCode());
   }
  };
 }

 @Override public synchronized void start(){
  if(config.isEmpty()||running)return;
  Config c=config.get();
  PortalOutboxDispatcher d=new PortalOutboxDispatcher(()->{
   Connection x=pool(c).getConnection();x.setAutoCommit(false);return x;
  },12,Duration.ofSeconds(5),Duration.ofMinutes(30));
  HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
  PortalOutboxDispatcher.Sink sink=sink(client,c);UUID worker=UUID.randomUUID();
  timer=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"portal-event-relay");t.setDaemon(true);return t;});
  timer.scheduleWithFixedDelay(()->{
   try{var res=d.runOnce(worker,Instant.now(),50,60,sink);
    if(res.failed()>0||res.deadLettered()>0)LOG.warn("portal.relay delivered={} failed={} deadLettered={}",res.delivered(),res.failed(),res.deadLettered());}
   catch(RuntimeException e){LOG.warn("portal.relay unavailable: {}",e.getMessage());}
  },5,5,TimeUnit.SECONDS);
  running=true;
 }
 private com.zaxxer.hikari.HikariDataSource pool;
 /** A small pool for the relay's own role, created on first use so an unreadable secret is retried on the next tick; same credentials and M39 options as placements.connect. */
 private synchronized javax.sql.DataSource pool(Config c)throws SQLException{
  if(pool!=null)return pool;
  com.zaxxer.hikari.HikariConfig h=new com.zaxxer.hikari.HikariConfig();
  h.setJdbcUrl(c.jdbcUrl());h.setDataSourceProperties(placements.connect(c.user(),readSecret(c.passwordFile())));
  h.setUsername(c.user());h.setMaximumPoolSize(2);h.setMinimumIdle(0);h.setInitializationFailTimeout(-1);h.setPoolName("portal-event-relay");
  pool=new com.zaxxer.hikari.HikariDataSource(h);return pool;
 }
 private static String readSecret(Path p)throws SQLException{
  try{return Files.readString(p,StandardCharsets.UTF_8).strip();}catch(IOException e){throw new SQLException("dispatcher_password_unreadable");}
 }
 @Override public synchronized void stop(){if(timer!=null)timer.shutdownNow();if(pool!=null){pool.close();pool=null;}running=false;}
 @Override public boolean isRunning(){return running;}
}
