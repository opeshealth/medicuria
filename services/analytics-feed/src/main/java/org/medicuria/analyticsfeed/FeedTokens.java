package org.medicuria.analyticsfeed;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** OAuth2 client credentials per cell and facility, renewed before expiry. A bearer read once from a file cannot outlive its own expiry. */
public final class FeedTokens implements Feed.Tokens {
 private record Held(String token,Instant renewAt){}
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
 private final URI endpoint;private final String clientId,secret,audience;private final Clock clock;
 private final Map<Feed.Scope,Held> held=new ConcurrentHashMap<>();
 /** Every value is required and the token address must be https (or this machine, for tests). */
 public FeedTokens(String endpoint,String clientId,String secret,String audience,Clock clock){
  if(endpoint==null||!endpoint.startsWith("https://")&&!endpoint.startsWith("http://127.0.0.1")||clientId==null||clientId.isBlank()||secret==null||secret.isBlank()||audience==null||audience.isBlank())
   throw new IllegalStateException("feed_token_endpoint_not_configured");
  this.endpoint=URI.create(endpoint);this.clientId=clientId;this.secret=secret;this.audience=audience;this.clock=clock;
 }
 /** One token for each hospital, kept until one minute before the token or its rights end, whichever comes first. */
 @Override public String token(Feed.Scope scope)throws Exception{
  Held h=held.get(scope);Instant now=clock.instant();
  if(h!=null&&now.isBefore(h.renewAt()))return h.token();
  String form="grant_type=client_credentials&audience="+enc(audience)+"&medicuria_cell="+scope.cell()+"&medicuria_facility="+scope.facility();
  HttpRequest req=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(10))
   .header("Content-Type","application/x-www-form-urlencoded")
   .header("Authorization","Basic "+Base64.getEncoder().encodeToString((enc(clientId)+":"+enc(secret)).getBytes(StandardCharsets.UTF_8)))
   .POST(HttpRequest.BodyPublishers.ofString(form)).build();
  HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
  if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
  JsonNode n=JSON.readTree(r.body());
  if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
  long ttl=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
  String token=n.get("access_token").asString();
  Instant renew=now.plusSeconds(Math.max(0,ttl-60));
  // The service rejects a token whose permission grant has lapsed, which can be earlier than the token itself.
  try{
   String[] part=token.split("\\.");
   long grant=JSON.readTree(Base64.getUrlDecoder().decode(part[1])).path("medicuria_grant_expires").asLong(0);
   if(grant>0){Instant byGrant=Instant.ofEpochSecond(grant).minusSeconds(60);if(byGrant.isBefore(renew))renew=byGrant;}
  }catch(RuntimeException ignored){}
  held.put(scope,new Held(token,renew));
  return token;
 }
 private static String enc(String s){return URLEncoder.encode(s,StandardCharsets.UTF_8);}
}
