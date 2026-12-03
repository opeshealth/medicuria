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
 volatile List<Map<String,Object>> feedback=List.of();volatile List<Map<String,Object>> secondPage=List.of();
 /** OHN platform tokens: the ES256 key that must sign the client assertion, and the OHN facility id the exchange names. */
 volatile java.security.PublicKey assertionKey;volatile String organization;final Set<String> jtis=ConcurrentHashMap.newKeySet();final List<String> cursors=Collections.synchronizedList(new ArrayList<>());volatile String specStatus="applied";
 /** OHN-02 and OHN-03 stand-ins: known Health IDs, issued ones by idempotency key, and the identity requests received. */
 final Map<String,String> healthIds=new ConcurrentHashMap<>(),issued=new ConcurrentHashMap<>();final List<String> identityBodies=Collections.synchronizedList(new ArrayList<>());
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
  if(path.equals("/idp-token")){
   String a=java.net.URLDecoder.decode(body.replaceAll(".*client_assertion=([^&]+).*","$1"),StandardCharsets.UTF_8);
   if(!body.contains("client_assertion_type=urn%3Aietf%3Aparams%3Aoauth%3Aclient-assertion-type%3Ajwt-bearer")||!validAssertion(a)){answer(x,401,Map.of("error","invalid_client"));return;}
   answer(x,200,Map.of("access_token","idp."+UUID.randomUUID(),"expires_in",300));return;
  }
  if(path.equals("/external-tokens")){
   if(auth==null||!auth.startsWith("Bearer idp.")){answer(x,401,Map.of("error","identity_denied","code","identity_denied"));return;}
   Map<String,Object> q=json.readValue(body,Map.class);String purpose=(String)q.get("purpose");
   String role="health_exchange".equals(purpose)?"health_exchange_sender":"none";
   answer(x,200,Map.of("access_token",role+"."+purpose,"token_type","Bearer","expires_in",300,"audience",q.get("audience"),"role",role,"purpose",purpose,"organization_id",organization));return;
  }
  if(path.equals("/token")){
   String basic=auth==null?"":new String(Base64.getDecoder().decode(auth.substring(6)),StandardCharsets.UTF_8);
   if(!basic.equals("medicuria-test:synthetic-secret")){answer(x,401,Map.of("error","invalid_client"));return;}
   String role=body.replaceAll(".*[&]role=([a-z_]+).*","$1"),purpose=body.replaceAll(".*[&]purpose=([a-z_]+).*","$1");
   answer(x,200,Map.of("access_token",role+"."+purpose,"expires_in",300));return;
  }
  if(redirect){x.getResponseHeaders().add("Location","http://127.0.0.1:1/");x.sendResponseHeaders(307,-1);x.close();return;}
  if(failWith>0){answer(x,failWith,Map.of("code","dependency_unavailable"));return;}
  String token=auth==null?"":auth.substring(7);
  if(path.equals("/health-ids/resolve")){
   identityBodies.add(body);String h=(String)json.readValue(body,Map.class).get("health_id");String p=healthIds.get(h);
   if(p==null)answer(x,404,Map.of("error","not_found"));else answer(x,200,Map.of("patient_id",p,"status","active"));return;
  }
  if(path.equals("/mpi/match")){identityBodies.add(body);answer(x,201,Map.of("patient",Map.of("id",UUID.randomUUID().toString()),"candidates",List.of(Map.of("id",UUID.randomUUID().toString(),"score",80))));return;}
  if(path.equals("/patients")){
   identityBodies.add(body);Map<String,Object> q=json.readValue(body,Map.class);
   if(q.get("proofing_case_id")==null){answer(x,422,Map.of("error","domain_validation_failed"));return;}
   String h=issued.computeIfAbsent((String)q.get("idempotency_key"),k->"HID-"+UUID.randomUUID());healthIds.put(h,(String)q.get("patient_identity_ref"));
   answer(x,201,Map.of("id",UUID.randomUUID().toString(),"health_id",h,"status","active"));return;
  }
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
  }else if(path.equals("/feedback")){
   String q=x.getRequestURI().getRawQuery();cursors.add(q==null?"":q);
   if(q==null&&!secondPage.isEmpty())answer(x,200,Map.of("messages",feedback,"next_cursor","page-2"));
   else if("cursor=page-2".equals(q))answer(x,200,Map.of("messages",secondPage));
   else answer(x,200,Map.of("messages",feedback));
  }
  else if(path.endsWith("/ack")){acks.add(body);answer(x,200,Map.of());}
  else answer(x,404,Map.of("code","not_found"));
 }
 @SuppressWarnings("unchecked")
 private boolean validAssertion(String jwt){
  try{
   String[] p=jwt.split("[.]");if(p.length!=3)return false;
   var d=Base64.getUrlDecoder();
   var s=java.security.Signature.getInstance("SHA256withECDSAinP1363Format");s.initVerify(assertionKey);s.update((p[0]+"."+p[1]).getBytes(StandardCharsets.UTF_8));
   if(!s.verify(d.decode(p[2])))return false;
   Map<String,Object> h=json.readValue(d.decode(p[0]),Map.class),b=json.readValue(d.decode(p[1]),Map.class);
   long exp=((Number)b.get("exp")).longValue();
   return "ES256".equals(h.get("alg"))&&"medicuria-test".equals(b.get("iss"))&&"medicuria-test".equals(b.get("sub"))&&(base()+"/idp-token").equals(b.get("aud"))
    &&jtis.add((String)b.get("jti"))&&exp-((Number)b.get("iat")).longValue()<=60;
  }catch(Exception e){return false;}
 }
 private static Map<String,Object> receipt(Map<String,Object> e,String status){
  Map<String,Object> r=new HashMap<>();r.put("event_id",e.get("event_id"));r.put("digest",e.get("payload_digest"));r.put("receipt_id",UUID.randomUUID().toString());r.put("status",status);
  if("applied".equals(status)||"duplicate".equals(status))r.put("applied_version",e.get("aggregate_version"));
  r.put("receiver_watermark","peer-1");return r;
 }
}
