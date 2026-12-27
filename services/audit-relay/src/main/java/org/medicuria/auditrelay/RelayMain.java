package org.medicuria.auditrelay;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.DriverManager;
import java.time.*;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * run | run-once | status | source-authority KEY. Every setting comes from deployment configuration; a missing one stops
 * the process with a coded error. status exits 2 when a stream is blocked or stale, so a probe can alert on it.
 */
public final class RelayMain {
 private RelayMain(){}
 private static String need(JsonNode n,String f){
  JsonNode v=n.get(f);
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
 /** Opens a small pool of connections to one database, on the server this installation declares for it. */
 private static Relay.Connections db(String url,String user,String password){
  CellPlacements placements=CellPlacements.from(System::getenv);
  // Without a login timeout a connection attempt made while the database leader changes can wait for ever.
  DriverManager.setLoginTimeout(10);
  // Pooled (install setting MEDICURIA_AUDIT_RELAY_DB_POOL_SIZE, default 2): every poll used to open a new connection. The relay sets its scope with
  // set_config(...,true), which ends with the transaction, and the pool rolls back and resets auto-commit on return.
  com.zaxxer.hikari.HikariConfig h=new com.zaxxer.hikari.HikariConfig();
  h.setPoolName("audit-relay");h.setJdbcUrl(url);h.setDataSourceProperties(placements.connect(user,password));limits(h);
  int size=2;try{String raw=System.getenv("MEDICURIA_AUDIT_RELAY_DB_POOL_SIZE");if(raw!=null&&!raw.isBlank())size=Math.max(1,Math.min(10,Integer.parseInt(raw.trim())));}catch(NumberFormatException ignored){/* default */}
  // A connection is given back between two passes: these workers read every database of the hospital, and kept one open to each all day.
  h.setMaximumPoolSize(size);h.setMinimumIdle(0);h.setConnectionTimeout(10_000);h.setIdleTimeout(10_000);h.setMaxLifetime(600_000);h.setKeepaliveTime(120_000);h.setInitializationFailTimeout(-1);
  com.zaxxer.hikari.HikariDataSource pool=new com.zaxxer.hikari.HikariDataSource(h);
  return pool::getConnection;
 }
 /**
  * The read-only grants of one source. A source that is a view of another service's table ships its own SQL (source-views/KEY.sql); source-extra/KEY.sql
  * adds what the relay reads beside the audit rows (the departments of the staff).
  */
 static String authority(Path config,Registry.Source s)throws java.io.IOException{
  Path view=config.resolve("source-views").resolve(s.key()+".sql"),extra=config.resolve("source-extra").resolve(s.key()+".sql");
  String sql=Files.exists(view)?Files.readString(view,StandardCharsets.UTF_8):Registry.authoritySql(s,"medicuria_audit_relay_reader");
  return Files.exists(extra)?sql+Files.readString(extra,StandardCharsets.UTF_8):sql;
 }
 /** Install setting m34.audit.deliveriesPerSecond. */
 static int deliveriesPerSecond(String raw){
  if(raw==null||raw.isBlank())return 25;
  try{int n=Integer.parseInt(raw.trim());if(n>=1&&n<=200)return n;}catch(NumberFormatException ignored){/* refused below */}
  throw new IllegalStateException("relay_deliveries_per_second_out_of_range");
 }
 public static void main(String[] args)throws Exception{
  try{System.exit(execute(args));}
  catch(IllegalStateException e){System.err.println("{\"level\":\"ERROR\",\"event\":\"audit_relay\",\"code\":\""+e.getMessage()+"\"}");System.exit(78);}
 }
 /**
  * Runs one mode of the relay: print the rights a source needs, one pass, endless running, or a health status (exit code 2 when not healthy). An
  * incomplete configuration stops the start-up.
  */
 static int execute(String[] args)throws Exception{
  String mode=args.length==0?"":args[0];
  String registry=System.getenv("MEDICURIA_AUDIT_RELAY_SOURCES");
  if(registry==null)throw new IllegalStateException("relay_sources_not_configured");
  Registry.Sources all=Registry.load(Path.of(registry));
  if(mode.equals("source-authority")){
   Registry.Source s=all.sources().stream().filter(x->x.key().equals(args.length>1?args[1]:"")).findFirst().orElseThrow(()->new IllegalStateException("relay_unknown_source"));
   System.out.print(authority(Path.of(registry).toAbsolutePath().getParent(),s));
   return 0;
  }
  String path=System.getenv("MEDICURIA_AUDIT_RELAY_CONFIG");
  if(path==null)throw new IllegalStateException("relay_config_not_configured");
  JsonNode cfg=JsonMapper.builder().build().readTree(Files.readString(Path.of(path),StandardCharsets.UTF_8));
  List<Evidence.Scope> scopes=new ArrayList<>();
  if(cfg.has("scopes"))for(JsonNode s:cfg.get("scopes"))scopes.add(new Evidence.Scope(UUID.fromString(need(s,"cell")),UUID.fromString(need(s,"facility")),UUID.fromString(s.has("tenant")?need(s,"tenant"):need(s,"cell"))));
  Map<String,Relay.Connections> sourceDbs=new HashMap<>(),pools=new HashMap<>();
  if(cfg.has("sources"))for(JsonNode s:cfg.get("sources")){
   // Sources in one database share its connections: the relay reads them one after the other.
   String url=need(s,"jdbcUrl"),user=need(s,"username"),password=secret(s,"passwordFile");
   if(sourceDbs.putIfAbsent(need(s,"key"),pools.computeIfAbsent(url+"|"+user,k->db(url,user,password)))!=null)
    throw new IllegalStateException("relay_duplicate_source");
  }
  var enabled=all.sources().stream().filter(s->sourceDbs.containsKey(s.key())).toList();
  if(enabled.size()!=sourceDbs.size())throw new IllegalStateException("relay_unknown_source");
  JsonNode relayDb=cfg.get("relayDatabase"),token=cfg.get("token"),signing=cfg.get("signing");
  if(relayDb==null||token==null||signing==null)throw new IllegalStateException("relay_config_incomplete");
  Http.Tokens tokens=new Http.ClientCredentials(need(token,"endpoint"),need(token,"clientId"),secret(token,"clientSecretFile"),need(token,"audience"),Clock.systemUTC());
  Relay.Connections own=db(need(relayDb,"jdbcUrl"),need(relayDb,"username"),secret(relayDb,"passwordFile"));
  CellPlacements placements=CellPlacements.from(System::getenv);
  if(placements.declared())try(java.sql.Connection c=own.open()){placements.verify(c);}
  Relay relay=new Relay(own,sourceDbs,enabled,scopes,
   new Http.AuditClient(need(cfg,"auditBaseUrl"),tokens),Evidence.Signer.fromPkcs8File(need(signing,"keyId"),Path.of(need(signing,"privateKeyFile"))),Relay.Policy.standard(deliveriesPerSecond(System.getenv("MEDICURIA_AUDIT_RELAY_DELIVERIES_PER_SECOND"))),Clock.systemUTC());
  JsonMapper json=JsonMapper.builder().build();
  switch(mode){
   case "run-once"->{System.out.println(json.writeValueAsString(relay.runOnce()));return 0;}
   case "run"->{
    // Polls every 5 seconds while evidence moves; when a pass finds nothing it waits longer, up to idlePollMaxSeconds (default 60),
    // so 39 idle sources do not reconnect to PostgreSQL every 5 seconds. Any captured or delivered row resets the wait to 5 seconds.
    Duration base=Duration.ofSeconds(5);
    Duration idleMax=Duration.ofSeconds(cfg.hasNonNull("idlePollMaxSeconds")?Math.max(5,cfg.get("idlePollMaxSeconds").asLong()):60);
    Duration wait=base;
    // The state of the sources goes to the activity log at most once a minute, the departments every five minutes.
    Duration sourcesEvery=Duration.ofMinutes(1),departmentsEvery=Duration.ofMinutes(5);
    Instant sourcesDue=Instant.EPOCH,departmentsDue=Instant.EPOCH;
    // A fault that lasts is told to a person (finding HND-10); null when the connection to the messages is not set.
    FaultNotices notices=FaultNotices.configured(System.getenv(),Clock.systemUTC());
    WorkerHealth health=WorkerHealth.start(System.getenv(WorkerHealth.PORT));
    while(!Thread.currentThread().isInterrupted()){
     Instant now=Instant.now();
     if(!now.isBefore(departmentsDue)){relay.reportDepartments();departmentsDue=now.plus(departmentsEvery);}
     if(!now.isBefore(sourcesDue)){
      relay.reportSources();sourcesDue=now.plus(sourcesEvery);
      if(notices!=null)try{notices.look(scopes,relay.status(),now);}catch(java.sql.SQLException e){System.err.println("{\"level\":\"ERROR\",\"event\":\"audit_relay\",\"code\":\"RELAY_STATE_UNAVAILABLE\"}");}
     }
     Relay.Summary pass=relay.runOnce();
     System.out.println(json.writeValueAsString(pass));
     wait=Relay.nextPollDelay(pass,wait,base,idleMax);
     health.round(relay.stateKept(),wait);
     Thread.sleep(wait);
    }
    return 0;
   }
   case "status"->{
    var status=relay.status();System.out.println(json.writeValueAsString(status));
    long maxAge=cfg.hasNonNull("maxUndeliveredSeconds")?cfg.get("maxUndeliveredSeconds").asLong():900;
    long maxPollAge=cfg.hasNonNull("maxSourcePollSeconds")?cfg.get("maxSourcePollSeconds").asLong():900;
    return Relay.healthy(status,Instant.now(),Duration.ofSeconds(maxAge),Duration.ofSeconds(maxPollAge))?0:2;
   }
   default->throw new IllegalStateException("relay_unknown_mode");
  }
 }
}
