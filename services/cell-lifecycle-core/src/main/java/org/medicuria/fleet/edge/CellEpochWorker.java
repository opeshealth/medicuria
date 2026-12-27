package org.medicuria.fleet.edge;

import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.Duration;
import java.util.*;
import javax.net.ssl.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The M39 epoch worker of one hospital cell (MEDICURIA_FLEET_PROCESS_MODE=cell-epoch-worker). It runs inside the cell, reaches the management plane with the same
 * mutual TLS and workload token as the edge, fetches the placement orders of its cell, applies each in the named database with the restricted login
 * medicuria_cell_epoch_worker, and returns the receipt of the committed change. Anything that fails stays unconfirmed, so the migration does not move on, and is
 * tried again in the next round. A repeated delivery returns the first receipt.
 */
public final class CellEpochWorker {
 static final String LOGIN="medicuria_cell_epoch_worker";
 private static final int MAX_JSON_BYTES=262144;
 /** The management plane, reached by path under /api/v1/fleet. */
 interface ControlPlane {
  Map<?,?> get(String path)throws Exception;
  void post(String path,UUID key,Map<String,Object> body)throws Exception;
 }
 record Database(String jdbcUrl,String password){}
 private final UUID cell;private final ControlPlane plane;private final Map<String,Database> databases;private final JsonMapper json=JsonMapper.builder().build();
 CellEpochWorker(UUID cell,ControlPlane plane,Map<String,Database> databases){this.cell=cell;this.plane=plane;this.databases=Map.copyOf(databases);}

 /** One round. The result names each database that could not be confirmed, with a coded reason and no database text. */
 Map<String,String> runOnce()throws Exception{
  Map<String,String> failed=new TreeMap<>();
  for(Object item:(List<?>)plane.get("cells/"+cell+"/fence-orders").get("items")){
   Map<?,?> o=(Map<?,?>)item;String name=(String)o.get("databaseName");
   if(failed.containsKey(name))continue;                                             // a later order must not overtake one that failed
   try{
    if(!cell.toString().equals(o.get("targetCell")))throw new IllegalStateException("order_for_another_cell");
    Database db=databases.get(name);
    if(db==null)throw new IllegalStateException("database_not_configured");
    Map<?,?> r=deliver(db,o);
    plane.post("fence-orders/"+o.get("id")+"/confirmation",UUID.nameUUIDFromBytes(("m39-fence-confirmation|"+o.get("id")).getBytes(StandardCharsets.UTF_8)),Map.of(
     "orderNo",r.get("order_no"),"routeKey",r.get("route_key"),"cellId",r.get("cell_id"),"placementEpoch",r.get("placement_epoch"),"directoryVersion",r.get("directory_version"),
     "appliedState",r.get("applied_state"),"coveredTables",r.get("covered_tables"),"appliedBy",r.get("applied_by"),"appliedAt",r.get("applied_at")));
   }catch(SQLException e){failed.put(name,"database_refused_"+e.getSQLState());}
   catch(IllegalStateException e){failed.put(name,e.getMessage());}
   catch(InterruptedException e){throw e;}
   catch(Exception e){failed.put(name,"delivery_failed");}
  }
  return failed;
 }
 /** Carries one order to one database and returns its receipt. The database does the work itself; time limits keep the worker from blocking it for long. */
 private Map<?,?> deliver(Database db,Map<?,?> o)throws SQLException{
  Properties p=new Properties();p.setProperty("user",LOGIN);p.setProperty("password",db.password());
  p.setProperty("loginTimeout","10");p.setProperty("connectTimeout","5");p.setProperty("socketTimeout","90");p.setProperty("tcpKeepAlive","true");
  p.setProperty("options","-c lock_timeout=10s -c statement_timeout=60s");            // new writes queue behind the fence, so it gives up and tries again
  try(Connection c=DriverManager.getConnection(db.jdbcUrl(),p)){
   String schema;
   try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT quote_ident(n.nspname) FROM pg_catalog.pg_proc f JOIN pg_catalog.pg_namespace n ON n.oid=f.pronamespace WHERE f.proname='m39_deliver_cell_order'")){
    if(!r.next())throw new IllegalStateException("database_without_fence");
    schema=r.getString(1);
    if(r.next())throw new IllegalStateException("database_with_two_fences");
   }
   try(PreparedStatement s=c.prepareStatement("SELECT "+schema+".m39_deliver_cell_order(?::uuid,?,?,?::uuid,?,?,?)::text")){
    s.setString(1,(String)o.get("id"));s.setLong(2,number(o,"orderNo"));s.setString(3,(String)o.get("routeKey"));s.setString(4,(String)o.get("targetCell"));
    s.setLong(5,number(o,"placementEpoch"));s.setLong(6,number(o,"directoryVersion"));s.setString(7,(String)o.get("desiredState"));
    try(ResultSet r=s.executeQuery()){r.next();return json.readValue(r.getString(1),Map.class);}
   }
  }
 }
 private static long number(Map<?,?> o,String k){
  if(o.get(k) instanceof Integer i)return i;
  if(o.get(k) instanceof Long l)return l;
  throw new IllegalStateException("order_invalid");
 }

 /** Mutual TLS, one pinned host, no redirects, a fresh workload token for every request. */
 static ControlPlane https(URI origin,String host,SSLContext ssl,Path tokenFile){
  if(host==null||!"https".equals(origin.getScheme())||!host.equals(origin.getHost())||origin.getRawUserInfo()!=null||origin.getRawQuery()!=null||origin.getRawFragment()!=null
    ||!Set.of("","/").contains(origin.getRawPath()))throw new IllegalStateException("epoch_worker_control_plane_invalid");
  SSLParameters names=new SSLParameters();names.setEndpointIdentificationAlgorithm("HTTPS");
  HttpClient client=HttpClient.newBuilder().sslContext(ssl).sslParameters(names).connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  JsonMapper json=JsonMapper.builder().build();
  return new ControlPlane(){
   private HttpRequest.Builder request(String path){
    String token=new String(EdgeGatewayApp.protectedFile(tokenFile.toString(),8192),StandardCharsets.UTF_8).strip();
    return HttpRequest.newBuilder(origin.resolve("/api/v1/fleet/"+path)).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+token).header("Accept","application/json");
   }
   private byte[] send(HttpRequest r)throws Exception{
    var response=client.send(r,HttpResponse.BodyHandlers.ofInputStream());
    try(var body=response.body()){
     if(response.statusCode()!=200)throw new IllegalStateException("control_plane_status_"+response.statusCode());
     byte[] b=body.readNBytes(MAX_JSON_BYTES+1);
     if(b.length>MAX_JSON_BYTES)throw new IllegalStateException("control_plane_response_too_large");
     return b;
    }
   }
   @Override public Map<?,?> get(String path)throws Exception{return json.readValue(send(request(path).GET().build()),Map.class);}
   @Override public void post(String path,UUID key,Map<String,Object> body)throws Exception{
    send(request(path).header("Content-Type","application/json").header("Idempotency-Key",key.toString()).POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(body))).build());
   }
  };
 }
 private static String need(Map<?,?> m,String k){
  if(!(m.get(k) instanceof String s)||s.isBlank())throw new IllegalStateException("epoch_worker_config_missing_"+k);
  return s;
 }
 /** Builds the worker from its configuration file. A missing value, or the same database listed twice, stops it. */
 static CellEpochWorker configured(Map<?,?> cfg){
  Map<String,Database> databases=new HashMap<>();
  if(!(cfg.get("databases") instanceof List<?> list)||list.isEmpty())throw new IllegalStateException("epoch_worker_config_missing_databases");
  for(Object item:list){
   Map<?,?> d=(Map<?,?>)item;
   if(databases.put(need(d,"name"),new Database(need(d,"jdbcUrl"),new String(EdgeGatewayApp.passphrase(need(d,"passwordFile")))))!=null)throw new IllegalStateException("epoch_worker_database_twice");
  }
  SSLContext ssl=new EdgeGatewayApp().edgeTlsContext(need(cfg,"clientP12"),need(cfg,"clientPassFile"),need(cfg,"trustP12"),need(cfg,"trustPassFile"));
  return new CellEpochWorker(UUID.fromString(need(cfg,"cellId")),https(URI.create(need(cfg,"controlPlaneUrl")),need(cfg,"controlPlaneHost"),ssl,Path.of(need(cfg,"workloadTokenFile"))),databases);
 }
 /** Runs for ever, one pass every five seconds. A wrong configuration ends the program; a failed pass is logged and tried again. */
 public static void launch(){
  CellEpochWorker worker;
  try{
   String path=System.getenv("MEDICURIA_M39_EPOCH_WORKER_CONFIG");
   if(path==null||path.isBlank())throw new IllegalStateException("epoch_worker_config_not_configured");
   worker=configured(JsonMapper.builder().build().readValue(Files.readString(Path.of(path)),Map.class));
  }catch(Exception e){
   log("ERROR",e instanceof IllegalStateException?e.getMessage():"epoch_worker_config_invalid",Map.of());
   System.exit(78);return;
  }
  while(!Thread.currentThread().isInterrupted()){
   try{
    Map<String,String> failed=worker.runOnce();
    if(!failed.isEmpty())log("WARN","cell_databases_unconfirmed",failed);
   }catch(InterruptedException e){return;}
   catch(Exception e){log("WARN",e instanceof IllegalStateException?e.getMessage():"control_plane_unreachable",Map.of());}
   try{Thread.sleep(Duration.ofSeconds(5));}catch(InterruptedException e){return;}
  }
 }
 private static void log(String level,String code,Map<String,String> databases){
  System.out.println(JsonMapper.builder().build().writeValueAsString(new TreeMap<>(Map.of("level",level,"event","cell_epoch_worker","code",String.valueOf(code),"databases",databases))));
 }
}
