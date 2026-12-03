package org.medicuria.operations.billing;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.UnaryOperator;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import tools.jackson.databind.json.JsonMapper;

/**
 * Signed webhook sink for consumers of kind HTTPS. The HMAC-SHA256 secret is read from the environment variable NAMED by the
 * approved consumer configuration (the secret itself is never stored); when it is missing nothing is sent (fail closed).
 * Redirects are never followed. 2xx = delivered; 408/425/429/5xx and network errors = retry; other 4xx = permanent (dead letter).
 * Headers: Idempotency-Key and X-M19-Event-Id (event id), X-M19-Event-Type, X-M19-Delivery-Id, X-M19-Fence, X-M19-Attempt, X-M19-Signature (sha256=hex of the body).
 */
public final class HttpsEventSink implements EventSink {
 private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
 private final JsonMapper json=JsonMapper.builder().build();
 private final UnaryOperator<String> env;
 private final Duration timeout;
 public HttpsEventSink(){this(System::getenv,Duration.ofSeconds(10));}
 public HttpsEventSink(UnaryOperator<String> env,Duration timeout){this.env=env;this.timeout=timeout;}

 @Override public Result deliver(Envelope e){
  String secret=e.secretEnv()==null?null:env.apply(e.secretEnv());
  if(secret==null||secret.isBlank())return Result.retry("signing_secret_not_configured");
  if(e.endpointUrl()==null)return Result.permanent("endpoint_not_configured");
  try{
   Map<String,Object> body=new LinkedHashMap<>();
   body.put("eventId",e.eventId().toString());body.put("eventType",e.eventType());body.put("entityType",e.entityType());body.put("entityId",e.entityId().toString());
   body.put("createdAt",e.createdAt().toString());body.put("payload",e.payload());
   byte[] bytes=json.writeValueAsString(body).getBytes(StandardCharsets.UTF_8);
   Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
   HttpRequest req=HttpRequest.newBuilder(URI.create(e.endpointUrl())).timeout(timeout).header("Content-Type","application/json")
    .header("Idempotency-Key",e.eventId().toString()).header("X-M19-Event-Id",e.eventId().toString()).header("X-M19-Event-Type",e.eventType())
    .header("X-M19-Delivery-Id",e.deliveryId().toString()).header("X-M19-Fence",Long.toString(e.fence())).header("X-M19-Attempt",Integer.toString(e.attempt()))
    .header("X-M19-Signature","sha256="+HexFormat.of().formatHex(mac.doFinal(bytes))).POST(HttpRequest.BodyPublishers.ofByteArray(bytes)).build();
   int status=client.send(req,HttpResponse.BodyHandlers.discarding()).statusCode();
   if(status>=200&&status<300)return Result.ok();
   if(status==408||status==425||status==429||status>=500)return Result.retry("http_"+status);
   return Result.permanent("http_"+status);
  }catch(InterruptedException ie){Thread.currentThread().interrupt();return Result.retry("interrupted");}
  catch(java.io.IOException|IllegalArgumentException|java.security.GeneralSecurityException ex){return Result.retry(ex.getClass().getSimpleName());}
 }
}
