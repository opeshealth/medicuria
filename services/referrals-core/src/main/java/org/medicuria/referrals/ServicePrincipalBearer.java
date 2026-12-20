package org.medicuria.referrals;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Client-credentials bearer of the referral service principal, used by the M16 reminder relay toward M37 (same exchange as the M20 ledger bearer).
 * The token is requested for one facility; any failure yields no token and the relay retries later. A staff token is never forwarded.
 */
public final class ServicePrincipalBearer{
 private static final Pattern TOKEN=Pattern.compile("\"access_token\"\\s*:\\s*\"([A-Za-z0-9._~+/=-]{1,16000})\"");
 private static final Pattern EXPIRES=Pattern.compile("\"expires_in\"\\s*:\\s*([0-9]{1,9})");
 private record Cached(String token,Instant until){}
 private final URI endpoint;
 private final String clientId,clientSecret,audience;
 private final HttpClient http;
 private final Supplier<Instant> clock;
 private final Map<UUID,Cached> cache=new ConcurrentHashMap<>();

 public ServicePrincipalBearer(URI endpoint,String clientId,String clientSecret,String audience,HttpClient http,Supplier<Instant> clock){
  this.endpoint=endpoint;this.clientId=clientId;this.clientSecret=clientSecret;this.audience=audience;this.http=http;this.clock=clock;
 }
 private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
 /** A token for the service principal in that facility, or null. */
 public String forFacility(UUID facility){
  if(facility==null)return null;
  Instant now=clock.get();
  Cached c=cache.get(facility);
  if(c!=null&&c.until().isAfter(now))return c.token();
  try{
   String form="grant_type=client_credentials&client_id="+enc(clientId)+"&client_secret="+enc(clientSecret)+"&audience="+enc(audience)+"&medicuria_facility="+enc(facility.toString());
   var r=http.send(HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(4)).header("Content-Type","application/x-www-form-urlencoded")
    .POST(HttpRequest.BodyPublishers.ofString(form)).build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)return null;
   var t=TOKEN.matcher(r.body());
   var e=EXPIRES.matcher(r.body());
   if(!t.find()||!e.find())return null;
   long lifetime=Long.parseLong(e.group(1));
   if(lifetime<60)return null;
   cache.put(facility,new Cached(t.group(1),now.plusSeconds(Math.min(lifetime-30,600))));
   return t.group(1);
  }catch(InterruptedException x){Thread.currentThread().interrupt();return null;}
  catch(IOException|RuntimeException x){return null;}
 }
}
