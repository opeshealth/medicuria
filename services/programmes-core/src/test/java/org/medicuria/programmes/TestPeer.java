package org.medicuria.programmes;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import tools.jackson.databind.json.JsonMapper;

/**
 * In-test peer on loopback. It follows the OHN-24 rules that were read from the OHN source: strict body, role and purpose together, 201 for a new event, 200 for a
 * duplicate and 422 for an invalid body. With {@code spec} it answers the specification paths that OHN does not serve yet. It exists only in the test tree.
 */
final class TestPeer implements AutoCloseable {
 static final Set<String> FIELDS=Set.of("event_type","schema_version","occurred_at","aggregate_id","aggregate_version","correlation_id","causation_id","data_classification","payload","source_system_id","source_event_id");
 static final Pattern TYPE=Pattern.compile("^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$"),UUID_RE=Pattern.compile("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$");
 final HttpServer server;final JsonMapper json=JsonMapper.builder().build();final boolean spec;
 final Map<String,String> stored=new ConcurrentHashMap<>();final List<String> bodies=Collections.synchronizedList(new ArrayList<>()),acks=Collections.synchronizedList(new ArrayList<>());
 volatile int failWith=0;volatile boolean dropAnswer=false,redirect=false;volatile String publisherRole="event_publisher";
 volatile List<Map<String,Object>> feedback=List.of();volatile String specStatus="applied";
 TestPeer(boolean spec)throws IOException{
  this.spec=spec;server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/",this::handle);server.setExecutor(java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor());server.start();
 }
 String base(){return "http://127.0.0.1:"+server.getAddress().getPort();}
 @Override public void close(){server.stop(0);}
 private void answer(HttpExchange x,int status,Object body)throws IOException{
  byte[] b=json.writeValueAsBytes(body);x.getResponseHeaders().add("Content-Type","application/json");x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();
 }
 @SuppressWarnings("unchecked")
 private void handle(HttpExchange x)throws IOException{
  String path=x.getRequestURI().getPath(),body=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8),auth=x.getRequestHeaders().getFirst("Authorization");
  if(path.equals("/token")){
   String basic=auth==null?"":new String(Base64.getDecoder().decode(auth.substring(6)),StandardCharsets.UTF_8);
   if(!basic.equals("medicuria-test:synthetic-secret")){answer(x,401,Map.of("error","invalid_client"));return;}
   String role=body.replaceAll(".*[&]role=([a-z_]+).*","$1"),purpose=body.replaceAll(".*[&]purpose=([a-z_]+).*","$1");
   answer(x,200,Map.of("access_token",role+"."+purpose,"expires_in",300));return;
  }
  if(redirect){x.getResponseHeaders().add("Location","http://127.0.0.1:1/");x.sendResponseHeaders(307,-1);x.close();return;}
  if(failWith>0){answer(x,failWith,Map.of("code","dependency_unavailable"));return;}
  String token=auth==null?"":auth.substring(7);
  if(spec){specification(x,path,body);return;}
  if(path.equals("/events")){
   if(!token.equals(publisherRole+".event_publication")){answer(x,403,Map.of("code","denied_by_policy"));return;}
   bodies.add(body);
   Map<String,Object> b=json.readValue(body,Map.class);
   if(!b.keySet().equals(FIELDS)||!TYPE.matcher((String)b.get("event_type")).matches()||!(b.get("aggregate_version") instanceof Integer v&&v>=1)||!UUID_RE.matcher((String)b.get("aggregate_id")).matches()
    ||!UUID_RE.matcher((String)b.get("causation_id")).matches()||!(b.get("payload") instanceof Map)){answer(x,422,Map.of("code","domain_validation_failed"));return;}
   String old=stored.putIfAbsent((String)b.get("source_event_id"),body);
   if(dropAnswer){x.close();return;}
   answer(x,old==null?201:200,Map.of("event_id",UUID.randomUUID().toString(),"duplicate",old!=null));return;
  }
  if(!token.equals("event_subscriber.event_consumption")){answer(x,403,Map.of("code","denied_by_policy"));return;}
  if(path.endsWith("/pull")){answer(x,200,Map.of("deliveries",feedback));return;}
  if(path.endsWith("/acknowledge")){acks.add(path);answer(x,200,Map.of());return;}
  answer(x,404,Map.of("code","not_found"));
 }
 @SuppressWarnings("unchecked")
 private void specification(HttpExchange x,String path,String body)throws IOException{
  if(path.equals("/events")){
   Map<String,Object> e=json.readValue(body,Map.class);bodies.add(body);
   String old=stored.putIfAbsent((String)e.get("event_id"),body);
   answer(x,202,receipt(e,old==null?"received":"duplicate"));
  }else if(path.startsWith("/receipts/")){
   String s=stored.get(path.substring(10));
   if(s==null)answer(x,404,Map.of("code","not_found"));else answer(x,200,receipt(json.readValue(s,Map.class),specStatus));
  }else if(path.equals("/reconciliation")){
   List<Map<String,Object>> items=new ArrayList<>();
   for(String s:stored.values()){Map<String,Object> e=json.readValue(s,Map.class);items.add(Map.of("event_id",e.get("event_id"),"digest",e.get("payload_digest"),"applied_version",e.get("aggregate_version")));}
   answer(x,200,Map.of("watermark","peer-1","items",items));
  }else if(path.equals("/feedback"))answer(x,200,Map.of("messages",feedback));
  else if(path.endsWith("/ack")){acks.add(body);answer(x,200,Map.of());}
  else answer(x,404,Map.of("code","not_found"));
 }
 private static Map<String,Object> receipt(Map<String,Object> e,String status){
  Map<String,Object> r=new HashMap<>();r.put("event_id",e.get("event_id"));r.put("digest",e.get("payload_digest"));r.put("receipt_id",UUID.randomUUID().toString());r.put("status",status);
  if("applied".equals(status))r.put("applied_version",e.get("aggregate_version"));
  r.put("receiver_watermark","peer-1");return r;
 }
}
