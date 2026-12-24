package org.medicuria.operations.mortuary;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Consumes the EXISTING clinical-core contract GET /api/v1/clinical/death-confirmations (DeathConfirmationHttpHandler: the deaths
 * register of the last 90 days, newest first, patients outside the credential's coverage left out). Keeps only the confirmation ids;
 * causes, patients and witnesses in the response are discarded unread and never logged or stored. Server-to-server with a server-side
 * service token; https only (plain http for loopback tests), no redirects, bounded body and time. Anything but a clean 200 is UNAVAILABLE.
 */
public final class ClinicalHttpDeathConfirmationGate implements DeathConfirmationGate {
 static final int MAX_BODY=1_048_576;
 private static final String PATH="/api/v1/clinical/death-confirmations";
 private final HttpClient http;
 private final URI base;
 private final Supplier<String> serviceToken;
 private final Duration timeout;
 private final JsonMapper json;

 /** Refuses at start an address that is not https (plain http only to this computer), that carries credentials or a query, or a time limit above 10 seconds. */
 public ClinicalHttpDeathConfirmationGate(URI base,Supplier<String> serviceToken,Duration timeout,JsonMapper json){
  Objects.requireNonNull(base);Objects.requireNonNull(serviceToken);Objects.requireNonNull(timeout);Objects.requireNonNull(json);
  String scheme=base.getScheme()==null?"":base.getScheme().toLowerCase(Locale.ROOT);
  String host=base.getHost();
  boolean loopback=host!=null&&(host.equals("localhost")||host.equals("127.0.0.1")||host.equals("[::1]"));
  if(host==null||base.getUserInfo()!=null||base.getQuery()!=null||base.getFragment()!=null)throw new IllegalArgumentException("invalid_base_uri");
  if(!(scheme.equals("https")||(scheme.equals("http")&&loopback)))throw new IllegalArgumentException("https_required");
  if(timeout.isZero()||timeout.isNegative()||timeout.compareTo(Duration.ofSeconds(10))>0)throw new IllegalArgumentException("invalid_timeout");
  this.base=base;this.serviceToken=serviceToken;this.timeout=timeout;this.json=json;
  this.http=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout).build();
 }

 @Override public Verdict check(UUID confirmationId){
  if(confirmationId==null)return Verdict.UNAVAILABLE;
  try{
   String token=serviceToken.get();
   if(token==null||token.isBlank())return Verdict.UNAVAILABLE;
   String root=base.toString().endsWith("/")?base.toString().substring(0,base.toString().length()-1):base.toString();
   HttpRequest request=HttpRequest.newBuilder(URI.create(root+PATH)).timeout(timeout).GET()
     .header("Authorization","Bearer "+token).header("Accept","application/json").build();
   HttpResponse<InputStream> response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=response.body()){
    if(response.statusCode()!=200)return Verdict.UNAVAILABLE;
    String type=response.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT);
    if(!type.startsWith("application/json"))return Verdict.UNAVAILABLE;
    byte[] body=in.readNBytes(MAX_BODY+1);
    if(body.length>MAX_BODY)return Verdict.UNAVAILABLE;
    JsonNode doc=json.readTree(new String(body,StandardCharsets.UTF_8));
    JsonNode items=doc==null?null:doc.get("items");
    if(items==null||!items.isArray())return Verdict.UNAVAILABLE;
    String want=confirmationId.toString();
    for(JsonNode item:items){
     JsonNode id=item==null?null:item.get("confirmationId");
     if(id!=null&&id.isString()&&want.equals(id.asString()))return Verdict.CONFIRMED;
    }
    return Verdict.ABSENT;
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Verdict.UNAVAILABLE;}
  catch(IOException|RuntimeException e){return Verdict.UNAVAILABLE;}
 }
}
