package org.medicuria.programmes;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.medicuria.programmes.Domain.Violation;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Outbound-only OHN client. The address comes from the active, two-person connection of the facility; nothing is built in. It follows no redirect, limits the
 * response size, refuses loopback and link-local targets always and private networks unless the connection approved them, and never reports success on doubt.
 * Profile {@code ohn_event} speaks OHN-24 (/api/ohn/v1/events). Profile {@code health_exchange_v1} speaks the specification path, which OHN does not serve yet.
 */
@Component
public class OhnClient {
 static final int MAX_RESPONSE=1024*1024,MAX_BODY=512*1024;
 enum Kind{OK,REJECTED,TRANSIENT,UNKNOWN}
 /** UNKNOWN means the request may have arrived: the same bytes are sent again and the receiver answers duplicate. */
 record Result(Kind kind,int status,String code,Map<String,Object> body,long retryAfter){}
 private record Token(String value,Instant until){}
 private final SecretStore secrets;private final JsonMapper json;private final Clock clock;private final boolean testPeer;
 private final Map<String,Token> tokens=new ConcurrentHashMap<>();
 @Autowired public OhnClient(SecretStore secrets,JsonMapper json,Clock clock){this(secrets,json,clock,false);}
 /** Only the tests of this package can allow the in-test peer on a loopback address. */
 OhnClient(SecretStore secrets,JsonMapper json,Clock clock,boolean testPeer){this.secrets=secrets;this.json=json;this.clock=clock;this.testPeer=testPeer;}

 static String s(Map<String,Object> c,String k){Object v=c.get(k);return v==null?null:v.toString();}

 /** Checks an address that an administrator typed: https, no user, query or fragment, not this computer. */
 URI address(String value,boolean privateApproved){
  URI u;
  try{u=URI.create(value);}catch(IllegalArgumentException|NullPointerException e){throw new Violation("invalid_endpoint");}
  if(u.getHost()==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null||value.length()>500)throw new Violation("invalid_endpoint");
  if(!"https".equals(u.getScheme())&&!(testPeer&&"http".equals(u.getScheme())))throw new Violation("invalid_endpoint");
  String h=u.getHost().toLowerCase(Locale.ROOT);
  if(!testPeer&&(h.equals("localhost")||h.endsWith(".localhost")))throw new Violation("invalid_endpoint");
  if(h.matches("[0-9.]+")||h.startsWith("[")){
   try{refuse(InetAddress.getByName(h),privateApproved);}catch(UnknownHostException e){throw new Violation("invalid_endpoint");}
  }
  return u;
 }
 /** Refuses this computer and link-local addresses always, and private networks unless they were approved. */
 private void refuse(InetAddress a,boolean privateApproved){
  if(testPeer&&a.isLoopbackAddress())return;
  byte[] b=a.getAddress();
  boolean unique=b.length==16&&(b[0]&0xfe)==0xfc,shared=b.length==4&&(b[0]&0xff)==100&&(b[1]&0xc0)==64;
  if(a.isLoopbackAddress()||a.isAnyLocalAddress()||a.isLinkLocalAddress()||a.isMulticastAddress()||((a.isSiteLocalAddress()||unique||shared)&&!privateApproved))throw new Violation("endpoint_not_allowed");
 }

 /** A client that follows no redirects and shows the client certificate when one is set. */
 private HttpClient http(UUID facility,Map<String,Object> c,long timeout){
  var b=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofMillis(timeout));
  String cert=s(c,"certificateRef");
  if(cert!=null)try{
   char[] pass=secrets.text(facility,cert+"-pass").toCharArray();
   KeyStore ks=KeyStore.getInstance("PKCS12");ks.load(new ByteArrayInputStream(secrets.bytes(facility,cert)),pass);
   KeyManagerFactory k=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());k.init(ks,pass);
   SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(k.getKeyManagers(),null,null);b.sslContext(ssl);
  }catch(java.security.GeneralSecurityException|IOException e){throw new Violation("certificate_invalid");}
  return b.build();
 }

 private Result call(UUID facility,Map<String,Object> c,String method,String url,String contentType,String body,String bearer,String basic,long timeout){
  return call(facility,c,method,url,contentType,body,bearer,basic,timeout,Map.of());
 }
 /**
  * The same guarded request for another configured HTTPS service (UHC adapters). {@code headers} adds plain request headers such as Idempotency-Key;
  * the address checks, the response limit and the mTLS certificate of {@code certificateRef} apply unchanged.
  */
 Result call(UUID facility,Map<String,Object> c,String method,String url,String contentType,String body,String bearer,String basic,long timeout,Map<String,String> headers){
  // The configured address is checked without the query that a feed cursor adds; the cursor itself is percent-encoded by the caller.
  int q=url==null?-1:url.indexOf('?');
  URI u=address(q<0?url:url.substring(0,q),Boolean.TRUE.equals(c.get("privateNetworkApproved")));
  if(q>=0)try{u=new URI(url);}catch(java.net.URISyntaxException e){throw new Violation("invalid_endpoint");}
  if(body!=null&&body.getBytes(StandardCharsets.UTF_8).length>MAX_BODY)return new Result(Kind.REJECTED,0,"payload_too_large",Map.of(),0);
  try{
   for(InetAddress a:InetAddress.getAllByName(u.getHost()))refuse(a,Boolean.TRUE.equals(c.get("privateNetworkApproved")));
  }catch(UnknownHostException e){return new Result(Kind.TRANSIENT,0,"dns_unavailable",Map.of(),0);}
  var r=HttpRequest.newBuilder(u).timeout(Duration.ofMillis(timeout)).header("Accept","application/json");
  if(body!=null)r.header("Content-Type",contentType);
  if(bearer!=null)r.header("Authorization","Bearer "+bearer);
  if(basic!=null)r.header("Authorization","Basic "+basic);
  headers.forEach((k,v)->{if(!k.matches("[A-Za-z][A-Za-z0-9-]{1,40}")||v==null||!v.matches("[!-~]{1,200}"))throw new Violation("invalid_header");r.header(k,v);});
  r.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body));
  try(HttpClient client=http(facility,c,timeout)){
   HttpResponse<InputStream> x=client.send(r.build(),HttpResponse.BodyHandlers.ofInputStream());
   byte[] b;
   try(InputStream in=x.body()){b=in.readNBytes(MAX_RESPONSE+1);}
   int st=x.statusCode();
   Map<String,Object> parsed=Map.of();boolean readable=b.length<=MAX_RESPONSE;
   if(readable&&b.length>0)try{parsed=json.readValue(b,json.getTypeFactory().constructMapType(LinkedHashMap.class,String.class,Object.class));}catch(JacksonException e){readable=false;}
   if(st>=200&&st<300)return readable?new Result(Kind.OK,st,"ok",parsed,0):new Result(Kind.UNKNOWN,st,"unreadable_response",Map.of(),0);
   Object code=parsed.get("code") instanceof String t?t:parsed.get("error");
   String reason=code instanceof String t&&t.matches("[a-z][a-z0-9_]{1,60}")?t:"http_"+st;
   boolean again=st==408||st==425||st==429||st==401||st>=500;
   long wait=x.headers().firstValue("Retry-After").filter(v->v.matches("\\d{1,5}")).map(Long::parseLong).orElse(0L);
   return new Result(again?Kind.TRANSIENT:Kind.REJECTED,st,reason,parsed,wait);
  }catch(HttpConnectTimeoutException|ConnectException e){return new Result(Kind.TRANSIENT,0,"connect_failed",Map.of(),0);
  }catch(IOException e){return new Result(Kind.UNKNOWN,0,"no_response",Map.of(),0);
  }catch(InterruptedException e){Thread.currentThread().interrupt();return new Result(Kind.UNKNOWN,0,"interrupted",Map.of(),0);}
 }

 /** Client-credentials token for one role and purpose. OHN checks both together, so publishing and feedback use separate tokens. */
 private String token(UUID facility,Map<String,Object> c,String role,String purpose,long timeout){
  String key=facility+"|"+c.get("id")+"|"+c.get("version")+"|"+role+"|"+purpose;
  Token t=tokens.get(key);
  if(t!=null&&t.until().isAfter(clock.instant()))return t.value();
  String client=s(c,"clientRef");
  if(c.get("exchangeTokenUrl")!=null)return exchanged(facility,c,key,client,role,purpose,timeout);
  String basic=Base64.getEncoder().encodeToString((enc(client)+":"+enc(secrets.text(facility,s(c,"secretRef")))).getBytes(StandardCharsets.UTF_8));
  String form="grant_type=client_credentials&role="+enc(role)+"&purpose="+enc(purpose)+"&jurisdiction="+enc(s(c,"jurisdictionRef"))+"&organization="+enc(s(c,"organizationRef"));
  Result r=call(facility,c,"POST",s(c,"tokenUrl"),"application/x-www-form-urlencoded",form,null,basic,timeout);
  if(r.kind()!=Kind.OK||!(r.body().get("access_token") instanceof String v)||v.isBlank())throw new Violation(r.kind()==Kind.REJECTED||r.status()==401?"token_refused":"token_unavailable");
  long life=r.body().get("expires_in") instanceof Number n?n.longValue():60;
  tokens.values().removeIf(x->!x.until().isAfter(clock.instant()));
  tokens.put(key,new Token(v,clock.instant().plusSeconds(Math.max(0,Math.min(life,3600)-30))));
  return v;
 }
 /**
  * OHN platform style: a private_key_jwt client assertion (RFC 7523) at the identity provider, then the exchange at the OHN external-token
  * endpoint for one audience and purpose. The answer must name the configured role and the OHN facility id of this hospital.
  */
 private String exchanged(UUID facility,Map<String,Object> c,String key,String client,String role,String purpose,long timeout){
  String assertion=secrets.assertion(facility,s(c,"secretRef"),client,s(c,"tokenUrl"),clock.instant());
  String form="grant_type=client_credentials&client_assertion_type="+enc("urn:ietf:params:oauth:client-assertion-type:jwt-bearer")+"&client_assertion="+enc(assertion);
  Result idp=call(facility,c,"POST",s(c,"tokenUrl"),"application/x-www-form-urlencoded",form,null,null,timeout);
  if(idp.kind()!=Kind.OK||!(idp.body().get("access_token") instanceof String first)||first.isBlank())throw new Violation(idp.kind()==Kind.REJECTED||idp.status()==401?"token_refused":"token_unavailable");
  Result r=call(facility,c,"POST",s(c,"exchangeTokenUrl"),"application/json",Domain.canonical(Map.of("audience",s(c,"tokenAudience"),"purpose",purpose)),first,null,timeout);
  if(r.kind()!=Kind.OK||!(r.body().get("access_token") instanceof String v)||v.isBlank())throw new Violation(r.kind()==Kind.REJECTED||r.status()==401?"token_refused":"token_unavailable");
  if(!role.equals(r.body().get("role"))||!purpose.equals(r.body().get("purpose"))||!s(c,"ohnFacilityRef").equals(r.body().get("organization_id")))throw new Violation("token_scope_mismatch");
  long life=r.body().get("expires_in") instanceof Number n?n.longValue():60;
  tokens.values().removeIf(x->!x.until().isAfter(clock.instant()));
  tokens.put(key,new Token(v,clock.instant().plusSeconds(Math.max(0,Math.min(life,3600)-30))));
  return v;
 }
 private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}

 /** One call with a token for this purpose. No token means try later, not refused. A 401 forgets the tokens. */
 private Result api(UUID facility,Map<String,Object> c,boolean feedback,String method,String path,String body,long timeout){
  String token;
  try{token=token(facility,c,s(c,feedback?"feedbackRole":"role"),s(c,feedback?"feedbackPurpose":"purpose"),timeout);}
  catch(Violation v){return new Result(Kind.TRANSIENT,0,v.code(),Map.of(),0);}
  Result r=call(facility,c,method,s(c,"baseUrl").replaceAll("/+$","")+path,"application/json",body,token,null,timeout);
  if(r.status()==401)tokens.clear();
  return r;
 }
 private static boolean ohnEvent(Map<String,Object> c){return "ohn_event".equals(c.get("profile"));}

 /** The exact bytes of one event for the profile. Frozen by the caller before the first transmission. */
 static String wire(Map<String,Object> c,Map<String,Object> envelope,String classification){
  if(!ohnEvent(c))return Domain.canonical(envelope);
  Map<String,Object> b=new TreeMap<>();
  b.put("event_type",envelope.get("event_type"));b.put("schema_version",envelope.get("schema_version"));b.put("occurred_at",envelope.get("observed_at"));
  b.put("aggregate_id",UUID.nameUUIDFromBytes((envelope.get("source_system")+"|"+envelope.get("aggregate_type")+"|"+envelope.get("aggregate_ref")).getBytes(StandardCharsets.UTF_8)).toString());
  b.put("aggregate_version",envelope.get("aggregate_version"));b.put("correlation_id",envelope.get("correlation_id"));
  b.put("causation_id",envelope.getOrDefault("causation_id",envelope.get("event_id")));b.put("data_classification",classification);
  b.put("payload",envelope);b.put("source_system_id",s(c,"sourceSystemRef"));b.put("source_event_id",envelope.get("event_id"));
  return Domain.canonical(b);
 }
 /** OHN-02 Health ID and OHN-03 patient index calls on the exchange connection. Nothing is cached: the answer is the issuer's. */
 Result identity(UUID facility,Map<String,Object> c,String method,String path,String body,long timeout){return api(facility,c,false,method,path,body,timeout);}
 Result publish(UUID facility,Map<String,Object> c,String wire,long timeout){return api(facility,c,false,"POST","/events",wire,timeout);}

 /**
  * Proves address, trust, client, role and purpose without storing anything. OHN-24 answers an empty event with 422 only after it accepted role and purpose.
  * The specification path answers 404 for an unknown receipt.
  */
 String handshake(UUID facility,Map<String,Object> c,long timeout){
  if("disabled".equals(c.get("profile")))return "profile_disabled";
  secrets.sign(facility,s(c,"signingKeyRef"),"handshake");
  Result r=ohnEvent(c)?api(facility,c,false,"POST","/events","{}",timeout):api(facility,c,false,"GET","/receipts/"+UUID.randomUUID(),null,timeout);
  return r.status()==(ohnEvent(c)?422:404)?"ok":r.kind()==Kind.OK?"unexpected_answer":r.code();
 }

 boolean feedbackConfigured(Map<String,Object> c){return !ohnEvent(c)||c.get("feedbackSubscriptionRef")!=null;}
 /** One page of feedback. The specification path pages with next_cursor, which is sent back unchanged for the next page. */
 Result pull(UUID facility,Map<String,Object> c,String cursor,long timeout){
  if(ohnEvent(c))return api(facility,c,true,"POST","/subscriptions/"+s(c,"feedbackSubscriptionRef")+"/pull","{\"limit\":50}",timeout);
  return api(facility,c,false,"GET","/feedback"+(cursor==null?"":"?cursor="+enc(cursor)),null,timeout);
 }
 /** The next page, or null. A cursor that is not a short opaque token is refused so it cannot change the address. */
 static String nextCursor(Map<String,Object> c,Map<String,Object> body){
  if(ohnEvent(c)||!(body.get("next_cursor") instanceof String n)||n.isEmpty())return null;
  if(n.length()>500||!n.matches("[A-Za-z0-9._~=-]+"))throw new Violation("unreadable_feedback");
  return n;
 }
 /** One received item: the delivery reference to acknowledge and the specification envelope. Any other shape is refused and nothing is acknowledged. */
 record Delivery(String ref,Map<String,Object> envelope){}
 /** Reads the list of incoming messages; one unreadable entry refuses the list. */
 @SuppressWarnings("unchecked")
 List<Delivery> deliveries(Map<String,Object> c,Map<String,Object> body){
  Object list=body.get(ohnEvent(c)?"deliveries":"messages");
  if(!(list instanceof List<?> l)||l.size()>100)throw new Violation("unreadable_feedback");
  List<Delivery> out=new ArrayList<>();
  for(Object o:l){
   Object ref=o instanceof Map<?,?> x?x.get(ohnEvent(c)?"delivery_id":"message_id"):null;
   Object e=o instanceof Map<?,?> x?(ohnEvent(c)?(x.get("event") instanceof Map<?,?> ev?ev.get("payload"):null):x.get("envelope")):null;
   if(!(ref instanceof String r)||!r.matches("[A-Za-z0-9-]{1,200}")||!(e instanceof Map<?,?>))throw new Violation("unreadable_feedback");
   out.add(new Delivery(r,(Map<String,Object>)e));
  }
  return out;
 }
 Result acknowledge(UUID facility,Map<String,Object> c,String ref,Map<String,Object> receipt,long timeout){
  return ohnEvent(c)?api(facility,c,true,"POST","/deliveries/"+ref+"/acknowledge","{}",timeout):api(facility,c,false,"POST","/feedback/"+ref+"/ack",Domain.canonical(receipt),timeout);
 }
 boolean canReconcile(Map<String,Object> c){return !ohnEvent(c);}
 Result receipt(UUID facility,Map<String,Object> c,UUID event,long timeout){return api(facility,c,false,"GET","/receipts/"+event,null,timeout);}
 Result reconcile(UUID facility,Map<String,Object> c,Map<String,Object> request,long timeout){return api(facility,c,false,"POST","/reconciliation",Domain.canonical(request),timeout);}
}
