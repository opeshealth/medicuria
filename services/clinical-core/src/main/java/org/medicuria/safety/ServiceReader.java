package org.medicuria.safety;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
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
 /** The peer (or the issuer of its token) is up and answered, but with a status the caller does not take. Not an outage (those are 502, 503, 504 or no answer at all). Same code as any refused read. */
 final class Answered extends SafetyRefused{
  private final int status;
  public Answered(int status){super("unavailable");this.status=status;}
  public int status(){return status;}
 }
 /** The peer's answer to a create command: 201, or 409 when it refuses because of its current state. */
 record Reply(int status,Object body){}
 /** Sends one idempotent create command. Anything but a JSON 201 or 409 refuses. A reader without a write path refuses. */
 default Reply post(TrustedAccessContext actor,String path,Map<String,Object> body){throw new SafetyRefused("unavailable");}
 /** Sends one command under an Idempotency-Key header. A JSON 200, 201 or 409 is the answer; anything else refuses. A reader without a write path refuses. */
 default Reply command(TrustedAccessContext actor,String path,UUID idempotencyKey,Map<String,Object> body){throw new SafetyRefused("unavailable");}
 /**
  * Sends one command to a peer that takes its idempotency key as the Idempotency-Key header (the programmes API). The answer is returned for 200, 201, 202,
  * 400, 409 and 422, so the caller can tell a refusal from an outage; anything else refuses as unavailable.
  */
 default Reply command(TrustedAccessContext actor,String path,Map<String,Object> body,UUID idempotencyKey){throw new SafetyRefused("unavailable");}

 /**
  * HTTPS client with a short-lived, least-privilege service token per facility, read from a mounted directory on every call (the M24 published roster pattern),
  * or asked from the issuer and renewed by this service. Settings are PREFIX + ORIGIN, ISSUER, AUDIENCE and SERVICE_ACTOR_ID, with either TOKEN_DIR or TOKEN_ENDPOINT, CLIENT_ID and CLIENT_SECRET_FILE. The token must carry exactly the stated permissions.
  */
 final class Https implements ServiceReader {
  private static final Duration TIMEOUT=Duration.ofSeconds(2);
  private static final int MAX_BODY=4_000_000;
  private final URI origin;private final String issuer,audience;private final UUID serviceActor,cell,tenant;private final Path tokens;private final IssuedServiceToken issued;private final Set<String> permissions;private final Clock clock;private final HttpClient http;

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
   if(env.containsKey(prefix+"TOKEN_ENDPOINT")){
    if(env.containsKey(prefix+"TOKEN_DIR"))throw new IllegalArgumentException("one token source");
    tokens=null;issued=new IssuedServiceToken(issuer,required(env,prefix+"TOKEN_ENDPOINT"),required(env,prefix+"CLIENT_ID"),Path.of(required(env,prefix+"CLIENT_SECRET_FILE")),audience,clock,http);
   }else{
    issued=null;tokens=Path.of(required(env,prefix+"TOKEN_DIR"));
    if(!tokens.isAbsolute())throw new IllegalArgumentException("token directory");
   }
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
  private String stored(UUID facility)throws IOException{
   byte[] raw;
   try(var in=Files.newInputStream(tokens.resolve(facility+".jwt"))){raw=in.readNBytes(8195);}
   if(raw.length>8194)throw unavailable();
   return new String(raw,StandardCharsets.US_ASCII).strip();
  }
  /** A token that names this service, this cell, this facility and exactly the expected rights. A token with more rights than needed is refused too. */
  private String token(UUID facility,long now)throws IOException{
   String token=issued==null?stored(facility):issued.forFacility(facility);
   var claims=ContentJson.object(ContentJson.parse(OidcCompactEnvelope.parse(token).orElseThrow(Https::unavailable).payload()));
   Object aud=claims.get("aud");
   if(!issuer.equals(claims.get("iss"))||!(audience.equals(aud)||List.of(audience).equals(aud))||!serviceActor.toString().equals(claims.get("sub"))
      ||!cell.toString().equals(claims.get("medicuria_cell"))||!facility.toString().equals(claims.get("medicuria_facility"))
      ||!(claims.get("medicuria_permissions") instanceof List<?> p)||p.size()!=permissions.size()||!permissions.equals(new HashSet<>(p)))throw unavailable();
   long grant=seconds(claims.get("medicuria_grant_expires"));
   if(issued!=null&&seconds(claims.get("exp"))>now+IssuedServiceToken.MAX_SECONDS+30)throw unavailable();
   if(seconds(claims.get("exp"))<=now||grant<=now||grant>now+900||(claims.containsKey("nbf")&&seconds(claims.get("nbf"))>now))throw unavailable();
   return token;
  }
  @Override public Optional<Object> get(TrustedAccessContext actor,String path){
   var reply=send(actor,path,null,Set.of(200,404));
   return reply.status()==404?Optional.empty():Optional.of(reply.body());
  }
  @Override public Reply post(TrustedAccessContext actor,String path,Map<String,Object> body){return send(actor,path,ContentJson.canonical(body),Set.of(201,409));}
  @Override public Reply command(TrustedAccessContext actor,String path,UUID idempotencyKey,Map<String,Object> body){
   return send(actor,path,ContentJson.canonical(body),Set.of(200,201,409),java.util.Objects.requireNonNull(idempotencyKey));
  }
  @Override public Reply command(TrustedAccessContext actor,String path,Map<String,Object> body,UUID idempotencyKey){
   return send(actor,path,ContentJson.canonical(body),Set.of(200,201,202,400,409,422),java.util.Objects.requireNonNull(idempotencyKey));
  }
  private Reply send(TrustedAccessContext actor,String path,String body,Set<Integer> answers){return send(actor,path,body,answers,null);}
  /** Sends one call. Only the listed answers are returned; anything else is a refusal. */
  private Reply send(TrustedAccessContext actor,String path,String body,Set<Integer> answers,UUID idempotencyKey){
   // Clinical admission already bound the tenant to this cell.
   if(actor==null||!tenant.equals(actor.tenantId())||!path.startsWith("/api/v1/"))throw unavailable();
   try{
    var request=HttpRequest.newBuilder(origin.resolve(path)).timeout(TIMEOUT).header("Authorization","Bearer "+token(actor.facilityId(),clock.instant().getEpochSecond()))
     .header("Accept","application/json").header("Cache-Control","no-store");
    if(body!=null)request.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body));
    if(idempotencyKey!=null)request.header("Idempotency-Key",idempotencyKey.toString());
    var response=http.send(request.build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
    if(issued!=null&&response.statusCode()==401)issued.discard(actor.facilityId());
    if(!answers.contains(response.statusCode()))throw Set.of(502,503,504).contains(response.statusCode())?unavailable():new Answered(response.statusCode());
    if(response.statusCode()==404)return new Reply(404,null);
    if(!"application/json".equalsIgnoreCase(response.headers().firstValue("Content-Type").orElse("").split(";",2)[0].strip()))throw unavailable();
    return new Reply(response.statusCode(),ContentJson.parse(response.body()));
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw unavailable();}
   catch(IOException|RuntimeException e){System.getLogger("service.reader").log(System.Logger.Level.WARNING,"service read refused: "+e.getClass().getSimpleName()+(e instanceof Answered x?" "+x.status():"")+" "+String.valueOf(e.getMessage())+(e.getCause()==null?"":" cause "+e.getCause().getClass().getSimpleName())+(e.getStackTrace().length>1?" at "+e.getStackTrace()[1]:""));if(e instanceof Answered x)throw x;if(e instanceof IssuedServiceToken.Refused r)throw new Answered(r.status());throw unavailable();}
  }
 }
}
