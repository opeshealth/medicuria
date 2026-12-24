package org.medicuria.analyticsfeed;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.DriverManager;
import java.time.Duration;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** M28 supplies the source ids and credentials, so the configuration holds neither. run | run-once | status | source-authority KEY. Missing settings stop the process with a coded error; status exits 2 when a source is failing. */
public final class FeedMain {
 private FeedMain(){}
 private static String need(JsonNode n,String f){
  JsonNode v=n==null?null:n.get(f);
  if(v==null||v.isNull()||v.asString().isBlank())throw new IllegalStateException("feed_config_missing_"+f);
  return v.asString();
 }
 private static String secret(JsonNode n,String f){
  try{return Files.readString(Path.of(need(n,f)),StandardCharsets.UTF_8).strip();}
  catch(java.io.IOException e){throw new IllegalStateException("feed_secret_unreadable_"+f);}
 }
 /** Opens a small pool of connections to one database, on the server this installation declares for it. */
 private static Feed.Connections db(String url,String user,String pw){
  CellPlacements placements=CellPlacements.from(System::getenv);
  // Without a login timeout a connection attempt made while the database leader changes can wait for ever.
  DriverManager.setLoginTimeout(10);
  // Pooled (install setting MEDICURIA_ANALYTICS_FEED_DB_POOL_SIZE, default 2): every poll used to open a new connection. The relay sets its scope with
  // set_config(...,true), which ends with the transaction, and the pool rolls back and resets auto-commit on return.
  com.zaxxer.hikari.HikariConfig h=new com.zaxxer.hikari.HikariConfig();
  h.setPoolName("analytics-feed");h.setJdbcUrl(url);h.setDataSourceProperties(placements.connect(user,pw));
  int size=2;try{String raw=System.getenv("MEDICURIA_ANALYTICS_FEED_DB_POOL_SIZE");if(raw!=null&&!raw.isBlank())size=Math.max(1,Math.min(10,Integer.parseInt(raw.trim())));}catch(NumberFormatException ignored){/* default */}
  h.setMaximumPoolSize(size);h.setMinimumIdle(0);h.setConnectionTimeout(10_000);h.setIdleTimeout(300_000);h.setMaxLifetime(600_000);h.setKeepaliveTime(120_000);h.setInitializationFailTimeout(-1);
  com.zaxxer.hikari.HikariDataSource pool=new com.zaxxer.hikari.HikariDataSource(h);
  return pool::getConnection;
 }
 public static void main(String[] args)throws Exception{
  try{System.exit(execute(args));}
  catch(IllegalStateException e){System.err.println("{\"level\":\"ERROR\",\"event\":\"analytics_feed\",\"code\":\""+e.getMessage()+"\"}");System.exit(78);}
 }
 /**
  * Runs one mode: print the rights a source needs, one pass, endless running, or a health status (exit code 2 when not healthy). An incomplete
  * configuration stops the start-up.
  */
 static int execute(String[] args)throws Exception{
  String mode=args.length==0?"":args[0];
  String registry=System.getenv("MEDICURIA_ANALYTICS_FEED_SOURCES");
  if(registry==null)throw new IllegalStateException("feed_sources_not_configured");
  List<Feed.Source> sources=Feed.loadSources(Path.of(registry));
  if(mode.equals("source-authority")){
   Feed.Source s=sources.stream().filter(x->x.key().equals(args.length>1?args[1]:"")).findFirst().orElseThrow(()->new IllegalStateException("feed_unknown_source"));
   System.out.print(Feed.authoritySql(s,"medicuria_analytics_feed_reader"));return 0;
  }
  String path=System.getenv("MEDICURIA_ANALYTICS_FEED_CONFIG");
  if(path==null)throw new IllegalStateException("feed_config_not_configured");
  JsonNode cfg=JsonMapper.builder().build().readTree(Files.readString(Path.of(path),StandardCharsets.UTF_8));
  List<Feed.Scope> scopes=new ArrayList<>();
  if(cfg.has("scopes"))for(JsonNode s:cfg.get("scopes"))scopes.add(new Feed.Scope(UUID.fromString(need(s,"cell")),UUID.fromString(need(s,"facility"))));
  Map<String,Feed.Connections> dbs=new HashMap<>();
  if(cfg.has("sources"))for(JsonNode s:cfg.get("sources")){dbs.put(need(s,"key"),db(need(s,"jdbcUrl"),need(s,"username"),secret(s,"passwordFile")));}
  JsonNode state=cfg.get("feedDatabase"),token=cfg.get("token");
  if(token==null)throw new IllegalStateException("feed_config_missing_token");
  FeedTokens tokens=new FeedTokens(need(token,"endpoint"),need(token,"clientId"),secret(token,"clientSecretFile"),need(token,"audience"),java.time.Clock.systemUTC());
  Feed.Connections own=db(need(state,"jdbcUrl"),need(state,"username"),secret(state,"passwordFile"));
  CellPlacements placements=CellPlacements.from(System::getenv);
  if(placements.declared())try(java.sql.Connection c=own.open()){placements.verify(c);}
  Feed feed=new Feed(own,dbs,sources,scopes,need(cfg,"analyticsBaseUrl"),
   tokens);
  JsonMapper json=JsonMapper.builder().build();
  switch(mode){
   case "run-once"->{System.out.println(json.writeValueAsString(feed.runOnce()));return 0;}
   case "run"->{
    WorkerHealth health=WorkerHealth.start(System.getenv(WorkerHealth.PORT));
    while(!Thread.currentThread().isInterrupted()){
     System.out.println(json.writeValueAsString(feed.runOnce()));
     Duration wait=feed.interval();health.moved(wait);Thread.sleep(wait);
    }
    return 0;
   }
   case "status"->{var s=feed.status();System.out.println(json.writeValueAsString(s));return Feed.healthy(s)?0:2;}
   default->throw new IllegalStateException("feed_unknown_mode");
  }
 }
}
