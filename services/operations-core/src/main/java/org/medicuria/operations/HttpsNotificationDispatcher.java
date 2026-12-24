package org.medicuria.operations;

import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.function.Function;
import tools.jackson.databind.json.JsonMapper;

/**
 * Generic HTTPS JSON provider adapter, enabled only when an endpoint, host allowlist and bearer secret are
 * configured. The wire contract is a neutral JSON POST ({idempotencyKey, channel, to, body}) answering
 * 2xx {"id": "..."}; mapping to a specific vendor is an explicit integration gate and has NOT been done.
 * Controls: https only, exact host allowlist, no redirects, no userinfo, resolved addresses must be public,
 * JDK default TLS certificate + hostname verification, request/response size caps, bounded timeouts, and
 * the bearer secret / recipient / body are never logged or echoed in error codes.
 */
public final class HttpsNotificationDispatcher implements NotificationDispatcher {
 private static final int MAX_RESPONSE=16*1024,MAX_REQUEST=8*1024;
 private final URI endpoint;
 private final String bearer,name;
 private final HttpClient client;
 private final Duration requestTimeout;
 private final JsonMapper json;

 /** Refuses to start with an address that is not https, a host outside the allowed list or on a private network, or a short secret. */
 public HttpsNotificationDispatcher(String name,URI endpoint,Set<String> allowedHosts,String bearer,
  Duration connectTimeout,Duration requestTimeout,Function<String,List<InetAddress>> resolver,JsonMapper json){
  Objects.requireNonNull(endpoint);
  if(!"https".equalsIgnoreCase(endpoint.getScheme())||endpoint.getUserInfo()!=null||endpoint.getHost()==null||
     !allowedHosts.contains(endpoint.getHost().toLowerCase(Locale.ROOT))||bearer==null||bearer.length()<16)
   throw new IllegalStateException("provider_endpoint_rejected");
  for(InetAddress ip:resolver.apply(endpoint.getHost()))
   if(!isPublic(ip))throw new IllegalStateException("provider_endpoint_rejected");
  this.name=name;this.endpoint=endpoint;this.bearer=bearer;this.requestTimeout=requestTimeout;this.json=json;
  this.client=HttpClient.newBuilder().connectTimeout(connectTimeout).followRedirects(HttpClient.Redirect.NEVER)
   .version(HttpClient.Version.HTTP_2).build();
 }
 /** The provider name written on every attempt. */
 public String provider(){return name;}

 /** Public routable only: rejects loopback, any-local, link-local, site-local, multicast, CGNAT and IPv6 ULA. */
 static boolean isPublic(InetAddress ip){
  if(ip.isAnyLocalAddress()||ip.isLoopbackAddress()||ip.isLinkLocalAddress()||ip.isSiteLocalAddress()||ip.isMulticastAddress())
   return false;
  byte[] b=ip.getAddress();
  if(b.length==4&&(b[0]&0xff)==100&&(b[1]&0xc0)==64)return false;           // 100.64.0.0/10
  if(b.length==4&&(b[0]&0xff)==0)return false;
  if(b.length==16&&(b[0]&0xfe)==0xfc)return false;                           // fc00::/7
  return true;
 }

 /**
  * Sends one message and sorts the answer: accepted, try again later, or never. An unclear answer counts as "try again"; the idempotency key
  * lets the provider drop a second copy.
  */
 public DispatchResult dispatch(DispatchRequest r){
  try{
   String payload=json.writeValueAsString(Map.of("idempotencyKey",r.itemId().toString(),"channel",r.channel(),
    "to",r.recipientRef(),"body",r.body()));
   if(payload.getBytes(StandardCharsets.UTF_8).length>MAX_REQUEST)return new DispatchResult.Permanent("request_too_large");
   HttpRequest req=HttpRequest.newBuilder(endpoint).timeout(requestTimeout)
    .header("Authorization","Bearer "+bearer).header("Content-Type","application/json")
    .header("Idempotency-Key",r.itemId().toString()).header("X-Trace-Id",r.traceId())
    .POST(HttpRequest.BodyPublishers.ofString(payload)).build();
   HttpResponse<java.io.InputStream> resp=client.send(req,HttpResponse.BodyHandlers.ofInputStream());
   byte[] body;
   try(var in=resp.body()){body=in.readNBytes(MAX_RESPONSE+1);}
   int code=resp.statusCode();
   if(code>=200&&code<300){
    if(body.length>MAX_RESPONSE)return new DispatchResult.Transient("provider_response_too_large");
    try{
     @SuppressWarnings("unchecked") Map<String,Object> m=json.readValue(body,Map.class);
     Object id=m.get("id");
     if(id instanceof String s&&!s.isBlank()&&s.length()<=160)return new DispatchResult.Accepted(s);
    }catch(RuntimeException ignored){}
    return new DispatchResult.Transient("provider_bad_response");
   }
   if(code==408||code==425||code==429||code>=500)return new DispatchResult.Transient("provider_http_"+code);
   return new DispatchResult.Permanent("provider_http_"+code);
  }catch(HttpTimeoutException e){return new DispatchResult.Transient("provider_timeout");
  }catch(IOException e){return new DispatchResult.Transient("provider_io");
  }catch(InterruptedException e){Thread.currentThread().interrupt();return new DispatchResult.Transient("interrupted");
  }catch(RuntimeException e){return new DispatchResult.Transient("dispatch_error");}
 }
}
