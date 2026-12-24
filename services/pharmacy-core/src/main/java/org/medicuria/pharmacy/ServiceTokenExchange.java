package org.medicuria.pharmacy;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.medicuria.pharmacy.Domain.Actor;
import org.medicuria.pharmacy.Domain.Violation;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Per-actor RFC 8693 token exchange for calls to clinical-core, the same shape as the web BFF (apps/web/lib/service-token-exchange.mjs), so M08's audit keeps the acting user.
 * There is no fallback: if the exchange is not possible the call is refused and the M13 token is never forwarded. M08 scope comes only from the exchanged token, which is verified here before
 * use: its signature, issuer and audience, and that its subject, tenant and facility are this actor's. The tenant is the one the issuer asserted for this actor's cell in the verified M13 token.
 */
final class ServiceTokenExchange {
 private static final String GRANT="urn:ietf:params:oauth:grant-type:token-exchange",ACCESS="urn:ietf:params:oauth:token-type:access_token";
 private static final Pattern BEARER=Pattern.compile("^[A-Za-z0-9_.~-]{16,8192}$");
 private static final Pattern LOGIN_AGE=Pattern.compile("^[1-9][0-9]{0,8}$");
 private static final int MAX_ENTRIES=2048,SAFETY_SECONDS=20;
 private record Cached(String token,long expiresAtMillis){}

 private final HttpClient client;private final URI endpoint;private final String audience,clientId,clientSecret,maxLoginAgeSeconds;private final JwtDecoder decoder;private final Clock clock;private final JsonMapper json;
 private final Map<String,Cached> cache=new ConcurrentHashMap<>();
 /** True for a service with the platform claim contract (medicuria_cell, medicuria_facility), such as M30; false for clinical-core (tenant_id, facility_id). */
 private final boolean platform;

 ServiceTokenExchange(HttpClient client,URI endpoint,String audience,String clientId,String clientSecret,String maxLoginAgeSeconds,JwtDecoder decoder,Clock clock,JsonMapper json){
  this(client,endpoint,audience,clientId,clientSecret,maxLoginAgeSeconds,decoder,clock,json,false);
 }
 static ServiceTokenExchange forPlatform(HttpClient client,URI endpoint,String audience,String clientId,String clientSecret,String maxLoginAgeSeconds,JwtDecoder decoder,Clock clock,JsonMapper json){
  return new ServiceTokenExchange(client,endpoint,audience,clientId,clientSecret,maxLoginAgeSeconds,decoder,clock,json,true);
 }
 private ServiceTokenExchange(HttpClient client,URI endpoint,String audience,String clientId,String clientSecret,String maxLoginAgeSeconds,JwtDecoder decoder,Clock clock,JsonMapper json,boolean platform){
  this.platform=platform;
  this.client=client;this.endpoint=endpoint;this.audience=audience;this.clientId=clientId;this.clientSecret=clientSecret;this.maxLoginAgeSeconds=maxLoginAgeSeconds;this.decoder=decoder;this.clock=clock;this.json=json;
 }

 private static String form(Map<String,String> fields){
  return fields.entrySet().stream().map(e->URLEncoder.encode(e.getKey(),StandardCharsets.UTF_8)+"="+URLEncoder.encode(e.getValue(),StandardCharsets.UTF_8)).collect(Collectors.joining("&"));
 }
 /** Tokens are kept under a hash, so the sign-in token itself is never held as a key. */
 private String cacheKey(String subject){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest((subject+"\0"+audience).getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private static Violation unavailable(){return new Violation("service_token_unavailable");}

 /** The exchanged token for this actor, from memory while it is still valid. */
 String tokenFor(Actor actor){
  String subject=actor.subjectToken();
  if(subject==null||!BEARER.matcher(subject).matches())throw new Violation("identity_denied");
  if(!platform&&actor.tenant()==null)throw new Violation("tenant_not_mapped");
  String key=cacheKey(subject);
  long now=clock.millis();
  Cached hit=cache.get(key);
  if(hit!=null&&hit.expiresAtMillis()>now)return hit.token();
  cache.remove(key);
  Map<String,String> fields=new LinkedHashMap<>();
  fields.put("grant_type",GRANT);fields.put("subject_token",subject);fields.put("subject_token_type",ACCESS);fields.put("requested_token_type",ACCESS);
  fields.put("audience",audience);fields.put("client_id",clientId);fields.put("client_secret",clientSecret);
  HttpResponse<String> response;
  try{
   response=client.send(HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(6)).header("Content-Type","application/x-www-form-urlencoded").header("Accept","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(form(fields))).build(),HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw unavailable();}
  catch(java.io.IOException e){throw unavailable();}
  JsonNode body;
  try{body=json.readTree(response.body());}catch(JacksonException e){throw unavailable();}
  int status=response.statusCode();
  if(status==400||status==401||status==403){
   String error=body.path("error").asString("");
   if("invalid_target".equals(error))throw new Violation("service_access_denied");
   if("invalid_grant".equals(error)||"invalid_token".equals(error))throw new Violation("identity_denied");
   throw unavailable();
  }
  long lifetime=body.path("expires_in").asLong(-1);
  String token=body.path("access_token").asString("");
  if(status!=200||!ACCESS.equals(body.path("issued_token_type").asString(""))||!"bearer".equalsIgnoreCase(body.path("token_type").asString(""))||!BEARER.matcher(token).matches()||lifetime<30)throw unavailable();
  long until=cacheUntil(verify(actor,token),lifetime,now);
  if(until>now)remember(key,new Cached(token,until));
  return token;
 }

 /**
  * The last instant the token may be served from memory, the same rule as apps/web/lib/service-token-exchange.mjs (PR #409). clinical-core refuses a token once its login is older than
  * MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS, so without that limit or a readable auth_time the token is used once and not cached.
  */
 private long cacheUntil(Jwt jwt,long lifetime,long now){
  long until=now+Math.min(lifetime-SAFETY_SECONDS,840)*1000L;
  if(jwt.getExpiresAt()!=null)until=Math.min(until,(jwt.getExpiresAt().getEpochSecond()-SAFETY_SECONDS)*1000L);
  String limit=maxLoginAgeSeconds==null?"":maxLoginAgeSeconds.trim();
  Long authTime=epochSeconds(jwt.getClaim("auth_time"));
  if(!LOGIN_AGE.matcher(limit).matches()||authTime==null)return now;
  return Math.min(until,(authTime+Long.parseLong(limit)-SAFETY_SECONDS)*1000L);
 }
 private static Long epochSeconds(Object claim){
  if(claim instanceof java.time.Instant i)return i.getEpochSecond();
  if(claim instanceof Long||claim instanceof Integer)return ((Number)claim).longValue();
  return null;
 }

 /** The new token must be for the same person and the same hospital as the one it was exchanged for. */
 private Jwt verify(Actor actor,String token){
  Jwt jwt;
  try{jwt=decoder.decode(token);}catch(JwtException e){throw unavailable();}
  if(platform){
   if(!actor.id().toString().equals(jwt.getSubject())||!actor.cell().toString().equals(jwt.getClaimAsString("medicuria_cell"))||!actor.facility().toString().equals(jwt.getClaimAsString("medicuria_facility")))
    throw new Violation("tenant_mapping_mismatch");
   return jwt;
  }
  if(!actor.id().toString().equals(jwt.getSubject())||!actor.tenant().toString().equals(jwt.getClaimAsString("tenant_id"))||!actor.facility().toString().equals(jwt.getClaimAsString("facility_id")))
   throw new Violation("tenant_mapping_mismatch");
  return jwt;
 }
 /** Keeps a token until it ends. A full store is emptied; the next call then exchanges again. */
 private void remember(String key,Cached entry){
  long now=clock.millis();
  cache.values().removeIf(c->c.expiresAtMillis()<=now);
  if(cache.size()>=MAX_ENTRIES)cache.clear();
  cache.put(key,entry);
 }
}
