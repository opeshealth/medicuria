package org.medicuria.pharmacy;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.DriverManager;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * java -jar app.jar feed-relay run | run-once | status | source-authority. GATED BUILD, Issue #71. Everything but source-authority refuses while the M13 gate is closed, and run idles while it is closed (opening it needs a restart with the settings),
 * so a dark deployment needs no configuration at all. Settings come from deployment configuration; a missing one stops the process with a coded error. status exits 2 when unhealthy.
 */
final class FeedRelayMain {
 static final String CONFIG_ENV="MEDICURIA_M13_FEED_RELAY_CONFIG";
 private FeedRelayMain(){}
 private static String need(JsonNode n,String f){
  JsonNode v=n==null?null:n.get(f);
  if(v==null||v.isNull()||v.asString().isBlank())throw new IllegalStateException("relay_config_missing_"+f);
  return v.asString();
 }
 private static String secret(JsonNode n,String f){
  try{return Files.readString(Path.of(need(n,f)),StandardCharsets.UTF_8).strip();}
  catch(java.io.IOException e){throw new IllegalStateException("relay_secret_unreadable_"+f);}
 }
 /**
  * Without these limits one connection that was being opened when the database stopped is waited for without end, and the pool never recovers. A value
  * given in the address, or with the login, wins.
  */
 static void limits(com.zaxxer.hikari.HikariConfig h){
  java.util.Map.of("loginTimeout","10","connectTimeout","10","socketTimeout","300","tcpKeepAlive","true").forEach(h.getDataSourceProperties()::putIfAbsent);
 }
 private static FeedRelay.Connections db(JsonNode n,CellPlacements placements){
  String url=need(n,"jdbcUrl"),user=need(n,"username"),password=secret(n,"passwordFile");
  // Pooled (install setting MEDICURIA_M13_FEED_RELAY_DB_POOL_SIZE, default 2): every poll used to open a new connection. The relay sets its scope with
  // set_config(...,true), which ends with the transaction, and the pool rolls back and resets auto-commit on return.
  com.zaxxer.hikari.HikariConfig h=new com.zaxxer.hikari.HikariConfig();
  h.setPoolName("m13-feed-relay");h.setJdbcUrl(url);h.setDataSourceProperties(placements.connect(user,password));limits(h);
  int size=2;try{String raw=System.getenv("MEDICURIA_M13_FEED_RELAY_DB_POOL_SIZE");if(raw!=null&&!raw.isBlank())size=Math.max(1,Math.min(10,Integer.parseInt(raw.trim())));}catch(NumberFormatException ignored){/* default */}
  h.setMaximumPoolSize(size);h.setMinimumIdle(0);h.setConnectionTimeout(10_000);h.setIdleTimeout(300_000);h.setMaxLifetime(600_000);h.setKeepaliveTime(120_000);h.setInitializationFailTimeout(-1);
  com.zaxxer.hikari.HikariDataSource pool=new com.zaxxer.hikari.HikariDataSource(h);
  return pool::getConnection;
 }
 static void launch(String[] args){
  int code;
  try{code=execute(args,System::getenv,PharmacyModuleGate.fromEnvironment());}
  catch(IllegalStateException e){System.err.println("{\"level\":\"ERROR\",\"event\":\"m13_feed_relay\",\"code\":\""+e.getMessage()+"\"}");code=78;}
  catch(Exception e){System.err.println("{\"level\":\"ERROR\",\"event\":\"m13_feed_relay\",\"code\":\"relay_failed\"}");code=1;}
  System.exit(code);
 }
 /** args[0] is the mode. */
 static int execute(String[] args,Function<String,String> env,PharmacyModuleGate gate)throws Exception{
  String mode=args.length==0?"":args[0];
  if(mode.equals("source-authority")){System.out.print(FeedRelay.sourceAuthoritySql());return 0;}
  if(!Set.of("run","run-once","status").contains(mode))throw new IllegalStateException("relay_unknown_mode");
  JsonMapper json=JsonMapper.builder().build();
  // Before the gate: a relay that waits for its module to be opened is well.
  WorkerHealth health=WorkerHealth.start(mode.equals("run")?env.apply(WorkerHealth.PORT):null);
  if(gate.authorizationRef().isEmpty()){
   if(!mode.equals("run"))throw new IllegalStateException("module_not_authorized");
   while(!Thread.currentThread().isInterrupted()&&gate.authorizationRef().isEmpty()){health.moved(Duration.ofSeconds(30));Thread.sleep(Duration.ofSeconds(30));}
   if(Thread.currentThread().isInterrupted())return 0;
  }
  String path=env.apply(CONFIG_ENV);
  if(path==null||path.isBlank())throw new IllegalStateException("relay_config_not_configured");
  JsonNode cfg=json.readTree(Files.readString(Path.of(path),StandardCharsets.UTF_8));
  List<FeedRelay.Scope> scopes=new ArrayList<>();
  if(cfg.has("scopes"))for(JsonNode s:cfg.get("scopes"))scopes.add(new FeedRelay.Scope(UUID.fromString(need(s,"cell")),UUID.fromString(need(s,"tenant")),UUID.fromString(need(s,"facility"))));
  JsonNode pharmacy=cfg.get("pharmacyDatabase"),source=cfg.get("sourceDatabase"),token=cfg.get("token");
  if(pharmacy==null||source==null||token==null)throw new IllegalStateException("relay_config_incomplete");
  String base=need(cfg,"pharmacyBaseUrl");
  if(!base.startsWith("https://"))throw new IllegalStateException("relay_pharmacy_endpoint_https_required");
  FeedRelay.Tokens tokens=new FeedRelay.ClientCredentials(need(token,"endpoint"),need(token,"clientId"),secret(token,"clientSecretFile"),need(token,"audience"),Clock.systemUTC());
  CellPlacements placements=CellPlacements.from(env::apply);
  FeedRelay.Connections own=db(pharmacy,placements);
  if(placements.declared())try(java.sql.Connection c=own.open()){placements.verify(c);}
  FeedRelay relay=new FeedRelay(own,db(source,placements),scopes,new FeedRelay.Client(base,tokens),gate,FeedRelay.Policy.standard(),Clock.systemUTC()).withPrescribers(PrescriberNotices.configured(env));
  switch(mode){
   case "run-once"->{System.out.println(json.writeValueAsString(relay.runOnce()));return 0;}
   case "run"->{
    // 5 seconds while orders move; an idle pass doubles the wait up to idlePollMaxSeconds (default 20) so an idle relay does not
    // reconnect to both databases every 5 seconds. Any captured or delivered order resets the wait to 5 seconds.
    Duration pollBase=Duration.ofSeconds(5);
    Duration idleMax=Duration.ofSeconds(cfg.hasNonNull("idlePollMaxSeconds")?Math.max(5,cfg.get("idlePollMaxSeconds").asLong()):20);
    Duration wait=pollBase;
    while(!Thread.currentThread().isInterrupted()){
     FeedRelay.Summary pass=relay.runOnce();
     System.out.println(json.writeValueAsString(pass));
     wait=FeedRelay.nextPollDelay(pass,wait,pollBase,idleMax);
     health.round(relay.stateKept(),wait);
     Thread.sleep(wait);
    }
    return 0;
   }
   default->{
    var status=relay.status();System.out.println(json.writeValueAsString(status));
    long maxAge=cfg.hasNonNull("maxUndeliveredSeconds")?cfg.get("maxUndeliveredSeconds").asLong():900;
    return FeedRelay.healthy(status,Instant.now(),Duration.ofSeconds(maxAge))?0:2;
   }
  }
 }
}
