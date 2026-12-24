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
 * Consumes the EXISTING M01 contract GET /api/v1/clinical/patients/{id} (PatientRegistryHttpHandler) and keeps only
 * identityStatus and the echoed patientId; demographics in the response are discarded unread and never logged or stored.
 * Server-to-server: the credential comes from a server-side supplier, scope (tenant/facility) is whatever M01 derives from that
 * verified credential, nothing from the browser or the M27 request is forwarded. https only (plain http for loopback tests),
 * no redirects, bounded body, bounded time. Any outcome other than a clean 200 with a matching echo is not a pass.
 */
public final class M01HttpPatientIdentityGate implements PatientIdentityGate {
 static final int MAX_BODY=262_144;
 private static final String PATH="/api/v1/clinical/patients/";
 private final HttpClient http;
 private final URI base;
 private final Supplier<String> serviceToken;
 private final Duration timeout;
 private final JsonMapper json;

 /** Refuses at start an address that is not https (plain http only to this computer), that carries credentials or a query, or a time limit above 10 seconds. */
 public M01HttpPatientIdentityGate(URI base,Supplier<String> serviceToken,Duration timeout,JsonMapper json){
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

 @Override public Verdict check(UUID decedentRef){
  if(decedentRef==null)return Verdict.UNAVAILABLE;
  try{
   String token=serviceToken.get();
   if(token==null||token.isBlank())return Verdict.UNAVAILABLE;
   String root=base.toString().endsWith("/")?base.toString().substring(0,base.toString().length()-1):base.toString();
   HttpRequest request=HttpRequest.newBuilder(URI.create(root+PATH+decedentRef)).timeout(timeout).GET()
     .header("Authorization","Bearer "+token).header("Accept","application/json").build();
   HttpResponse<InputStream> response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=response.body()){
    int status=response.statusCode();
    if(status==404)return Verdict.ABSENT;
    if(status!=200)return Verdict.UNAVAILABLE;
    String type=response.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT);
    if(!type.startsWith("application/json"))return Verdict.UNAVAILABLE;
    byte[] body=in.readNBytes(MAX_BODY+1);
    if(body.length>MAX_BODY)return Verdict.UNAVAILABLE;
    JsonNode root2=json.readTree(new String(body,StandardCharsets.UTF_8));
    if(root2==null||!root2.isObject())return Verdict.UNAVAILABLE;
    JsonNode echo=root2.get("patientId"),state=root2.get("identityStatus");
    if(echo==null||!echo.isString()||!decedentRef.toString().equals(echo.asString()))return Verdict.UNAVAILABLE;
    if(state==null||!state.isString())return Verdict.UNAVAILABLE;
    return switch(state.asString()){
     case "VERIFIED"->Verdict.VERIFIED;
     case "PROVISIONAL"->Verdict.PROVISIONAL;
     case "MERGED"->Verdict.MERGED;
     default->Verdict.UNAVAILABLE;
    };
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Verdict.UNAVAILABLE;}
  catch(IOException|RuntimeException e){return Verdict.UNAVAILABLE;}
 }
}
