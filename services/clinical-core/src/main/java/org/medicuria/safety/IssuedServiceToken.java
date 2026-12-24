package org.medicuria.safety;

import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Short-lived service tokens from the hospital's own issuer (OAuth 2.0 client credentials, RFC 6749 section 4.4, with HTTP Basic client authentication).
 * Held in memory only and renewed before they expire: before the token itself or its permission grant (medicuria_grant_expires) lapses, whichever is first,
 * because the caller rejects a token whose grant has lapsed. The client secret is read again for each renewal, so a rotated secret needs no restart.
 * The caller still checks every claim of the token it gets.
 */
public final class IssuedServiceToken {
 /** Longest life of a service token, and the part of it that is kept in reserve for the renewal. */
 public static final int MAX_SECONDS=900;
 private static final int RESERVE_SECONDS=60,MAX_BODY=32_768;
 /** The issuer is up and does not give this client a token. Not an outage. */
 public static final class Refused extends IOException{
  private final int status;
  Refused(int status){super("the issuer refused the service token");this.status=status;}
  public int status(){return status;}
 }
 private record Held(String token,Instant renewAt){}
 private final URI endpoint;private final String clientId,audience;private final Path secret;private final Clock clock;private final HttpClient http;
 private final Map<UUID,Held> held=new ConcurrentHashMap<>();

 public IssuedServiceToken(String issuer,String endpoint,String clientId,Path secret,String audience,Clock clock){
  this(issuer,endpoint,clientId,secret,audience,clock,HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build());
 }
 IssuedServiceToken(String issuer,String endpoint,String clientId,Path secret,String audience,Clock clock,HttpClient http){
  this.endpoint=URI.create(endpoint);
  // The secret goes to the issuer's own host only.
  if(!"https".equals(this.endpoint.getScheme())||this.endpoint.getHost()==null||this.endpoint.getRawUserInfo()!=null||this.endpoint.getRawQuery()!=null||this.endpoint.getRawFragment()!=null
     ||!this.endpoint.getAuthority().equals(URI.create(issuer).getAuthority()))throw new IllegalArgumentException("token endpoint");
  if(clientId.isBlank()||audience.isBlank()||!secret.isAbsolute())throw new IllegalArgumentException("token client");
  this.clientId=clientId;this.secret=secret;this.audience=audience;this.clock=Objects.requireNonNull(clock);this.http=Objects.requireNonNull(http);
 }
 private static String encode(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}

 /** The token of one facility, renewed when needed. Raises IOException when the issuer gives none; {@link Refused} says the issuer answered no. */
 public String forFacility(UUID facility)throws IOException{
  Held h=held.get(facility);
  if(h!=null&&clock.instant().isBefore(h.renewAt()))return h.token();
  String password=Files.readString(secret,StandardCharsets.UTF_8).strip();
  if(password.isEmpty())throw new IOException("service client secret is empty");
  String basic=Base64.getEncoder().encodeToString((encode(clientId)+":"+encode(password)).getBytes(StandardCharsets.UTF_8));
  String form="grant_type=client_credentials&audience="+encode(audience)+"&medicuria_facility="+encode(facility.toString());
  HttpResponse<byte[]> answer;
  try{
   answer=http.send(HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(4)).header("Authorization","Basic "+basic).header("Accept","application/json")
    .header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form)).build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("token request interrupted");}
  if(Set.of(400,401,403).contains(answer.statusCode()))throw new Refused(answer.statusCode());
  if(answer.statusCode()!=200)throw new IOException("the issuer gave no service token");
  try{
   var body=ContentJson.object(ContentJson.parse(answer.body()));
   String token=(String)body.get("access_token");
   long life=((Number)body.get("expires_in")).longValue();
   if(token==null||token.isBlank()||life<=RESERVE_SECONDS||life>MAX_SECONDS)throw new IOException("the issuer returned an unusable service token");
   Instant now=clock.instant(),renewAt=now.plusSeconds(life-RESERVE_SECONDS);
   Instant byGrant=grantExpiry(token).minusSeconds(RESERVE_SECONDS);
   if(byGrant.isBefore(renewAt))renewAt=byGrant;
   if(!renewAt.isAfter(now))throw new IOException("the issuer returned an unusable service token");
   held.put(facility,new Held(token,renewAt));
   return token;
  }catch(RuntimeException e){throw new IOException("the issuer returned an unusable service token");}
 }
 /** When the token's permission grant lapses. A token without a readable grant expiry is unusable: the caller requires one. */
 private static Instant grantExpiry(String token){
  var parts=org.medicuria.security.OidcCompactEnvelope.parse(token).orElseThrow(()->new IllegalArgumentException("token"));
  Object grant=ContentJson.object(ContentJson.parse(parts.payload())).get("medicuria_grant_expires");
  if(!(grant instanceof java.math.BigDecimal n))throw new IllegalArgumentException("grant expiry");
  return Instant.ofEpochSecond(n.longValueExact());
 }
 /** The peer no longer accepts this token: the next call asks the issuer again. */
 public void discard(UUID facility){held.remove(facility);}
}
