package org.medicuria.safety;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.medicuria.security.OidcCompactEnvelope;
import org.medicuria.security.TrustedAccessContext;

/** One facility-scoped call to a peer service. An empty read means the peer answered 404. Every other failure refuses, so a caller can never mistake an outage for an answer. */
@FunctionalInterface public interface ServiceReader {
 Optional<Object> get(TrustedAccessContext actor,String path);
 /** The peer's answer to a create command: 201, or 409 when it refuses because of its current state. */
 record Reply(int status,Object body){}
 /** Sends one idempotent create command. Anything but a JSON 201 or 409 refuses. A reader without a write path refuses. */
 default Reply post(TrustedAccessContext actor,String path,Map<String,Object> body){throw new SafetyRefused("unavailable");}

 /**
  * HTTPS client with a short-lived, least-privilege service token per facility, read from a mounted directory on every call (the M24 published roster pattern).
  * Settings are PREFIX + ORIGIN, ISSUER, AUDIENCE, SERVICE_ACTOR_ID and TOKEN_DIR. The token must carry exactly the stated permissions.
  * With TOKEN_ENDPOINT, CLIENT_ID and CLIENT_SECRET_FILE in place of TOKEN_DIR the token comes from the issuer (client credentials) and passes the same checks.
  */
 final class Https implements ServiceReader {
  private static final Duration TIMEOUT=Duration.ofSeconds(2);
  private static final int MAX_BODY=4_000_000;
  private final URI origin,tokenEndpoint;private final String issuer,audience,clientId;private final Path secret;private final UUID serviceActor,cell,tenant;private final Path tokens;private final Set<String> permissions;private final Clock clock;private final HttpClient http;

  public Https(Map<String,String> env,String prefix,Set<String> permissions,UUID cell,UUID tenant,Clock clock){
   this(env,prefix,permissions,cell,tenant,clock,HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());
  }
  Https(Map<String,String> env,String prefix,Set<String> permissions,UUID cell,UUID tenant,Clock clock,HttpClient http){
   if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalArgumentException("redirects");
   this.http=http;this.permissions=Set.copyOf(permissions);this.cell=Objects.requireNonNull(cell);this.tenant=Objects.requireNonNull(tenant);this.clock=Objects.requireNonNull(clock);
   origin=https(required(env,prefix+"ORIGIN"));
   if(!Set.of("","/").contains(origin.getRawPath()))throw new IllegalArgumentException("origin");
   issuer=https(required(env,prefix+"ISSUER")).toString();audience=required(env,prefix+"AUDIENCE");
   serviceActor=UUID.fromString(required(env,prefix+"SERVICE_ACTOR_ID"));
   boolean issued=env.containsKey(prefix+"TOKEN_ENDPOINT");
   tokenEndpoint=issued?https(required(env,prefix+"TOKEN_ENDPOINT")):null;clientId=issued?required(env,prefix+"CLIENT_ID"):null;
   tokens=issued?null:Path.of(required(env,prefix+"TOKEN_DIR"));secret=issued?Path.of(required(env,prefix+"CLIENT_SECRET_FILE")):null;
   if(!(issued?secret:tokens).isAbsolute())throw new IllegalArgumentException("token source");
  }
  public static String required(Map<String,String> env,String key){
   String v=env.get(key);
   if(v==null||v.isBlank())throw new IllegalArgumentException("missing configuration");
   return v.strip();
  }
  private static URI https(String value){
   URI u=URI.create(value);
   if(!"https".equals(u.getScheme())||u.getHost()==null||u.getRawUserInfo()!=null||u.getRawFragment()!=null||u.getRawQuery()!=null)throw new IllegalArgumentException("HTTPS origin required");
   return u;
  }
  private static SafetyRefused unavailable(){return new SafetyRefused("unavailable");}
  private static long seconds(Object v){if(!(v instanceof BigDecimal n))throw unavailable();return n.longValueExact();}
  private static String form(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  private String issue(UUID facility)throws IOException,InterruptedException{
   String body="grant_type=client_credentials&client_id="+form(clientId)+"&client_secret="+form(Files.readString(secret).strip())+"&audience="+form(audience)+"&medicuria_facility="+facility;
   var answer=http.send(HttpRequest.newBuilder(tokenEndpoint).timeout(TIMEOUT).header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(body)).build(),
    HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),16384));
   if(answer.statusCode()!=200||!(ContentJson.object(ContentJson.parse(answer.body())).get("access_token") instanceof String t))throw unavailable();
   return t;
  }
  private String token(UUID facility,long now)throws IOException,InterruptedException{
   String token;
   if(tokenEndpoint!=null)token=issue(facility);
   else{
    byte[] raw;
    try(var in=Files.newInputStream(tokens.resolve(facility+".jwt"))){raw=in.readNBytes(8195);}
    if(raw.length>8194)throw unavailable();
    token=new String(raw,StandardCharsets.US_ASCII).strip();
   }
   var claims=ContentJson.object(ContentJson.parse(OidcCompactEnvelope.parse(token).orElseThrow(Https::unavailable).payload()));
   Object aud=claims.get("aud");
   if(!issuer.equals(claims.get("iss"))||!(audience.equals(aud)||List.of(audience).equals(aud))||!serviceActor.toString().equals(claims.get("sub"))
      ||!cell.toString().equals(claims.get("medicuria_cell"))||!facility.toString().equals(claims.get("medicuria_facility"))
      ||!(claims.get("medicuria_permissions") instanceof List<?> p)||p.size()!=permissions.size()||!permissions.equals(new HashSet<>(p)))throw unavailable();
   long grant=seconds(claims.get("medicuria_grant_expires"));
   if(seconds(claims.get("exp"))<=now||grant<=now||grant>now+900||(claims.containsKey("nbf")&&seconds(claims.get("nbf"))>now))throw unavailable();
   return token;
  }
  @Override public Optional<Object> get(TrustedAccessContext actor,String path){
   var reply=send(actor,path,null,Set.of(200,404));
   return reply.status()==404?Optional.empty():Optional.of(reply.body());
  }
  @Override public Reply post(TrustedAccessContext actor,String path,Map<String,Object> body){return send(actor,path,ContentJson.canonical(body),Set.of(201,409));}
  private Reply send(TrustedAccessContext actor,String path,String body,Set<Integer> answers){
   // Clinical admission already bound the tenant to this cell.
   if(actor==null||!tenant.equals(actor.tenantId())||!path.startsWith("/api/v1/"))throw unavailable();
   try{
    var request=HttpRequest.newBuilder(origin.resolve(path)).timeout(TIMEOUT).header("Authorization","Bearer "+token(actor.facilityId(),clock.instant().getEpochSecond()))
     .header("Accept","application/json").header("Cache-Control","no-store");
    if(body!=null)request.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body));
    var response=http.send(request.build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
    if(!answers.contains(response.statusCode()))throw unavailable();
    if(response.statusCode()==404)return new Reply(404,null);
    if(!"application/json".equalsIgnoreCase(response.headers().firstValue("Content-Type").orElse("").split(";",2)[0].strip()))throw unavailable();
    return new Reply(response.statusCode(),ContentJson.parse(response.body()));
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw unavailable();}
   catch(IOException|RuntimeException e){throw unavailable();}
  }
 }
}
