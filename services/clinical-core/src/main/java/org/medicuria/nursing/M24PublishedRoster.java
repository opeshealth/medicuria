package org.medicuria.nursing;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.medicuria.security.OidcCompactEnvelope;
import org.medicuria.security.TrustedAccessContext;

/** Live M24 roster reader. The HTTP peer validates the same bearer whose claims constrain this request. */
public final class M24PublishedRoster implements NursingHttpHandler.ScopedShifts {
 private static final String PREFIX="MEDICURIA_M10_ROSTER_";
 private static final String PERMISSION="m24:shift_authority_read";
 private static final Duration TIMEOUT=Duration.ofSeconds(4);
 private final UUID cell,tenant,serviceActor;
 private final String issuer,audience;
 private final URI endpoint;
 private final Path tokenDirectory;
 private final HttpClient http;
 private final Clock clock;

 M24PublishedRoster(Map<String,String> env,UUID cell,UUID tenant,Clock clock,HttpClient http){
  this.cell=Objects.requireNonNull(cell);
  this.tenant=Objects.requireNonNull(tenant);
  this.clock=Objects.requireNonNull(clock);
  this.http=Objects.requireNonNull(http);
  if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalArgumentException("redirects");
  URI origin=https(required(env,"ORIGIN"));
  if(!Set.of("","/").contains(origin.getRawPath()))throw new IllegalArgumentException("origin");
  endpoint=origin.resolve("/api/v1/hr/shift-authority?horizonMinutes=1");
  issuer=https(required(env,"ISSUER")).toString();
  audience=required(env,"AUDIENCE");
  serviceActor=UUID.fromString(required(env,"SERVICE_ACTOR_ID"));
  tokenDirectory=Path.of(required(env,"TOKEN_DIR"));
  if(!tokenDirectory.isAbsolute())throw new IllegalArgumentException("token directory");
 }

 public static NursingHttpHandler.ScopedShifts configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return caller->ShiftAuthority.UNAVAILABLE;
  try{
   var http=HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build();
   return new M24PublishedRoster(env,cell,tenant,clock,http);
  }catch(IllegalArgumentException e){
   System.getLogger(M24PublishedRoster.class.getName()).log(System.Logger.Level.WARNING,"M10 roster configuration invalid; shift-bound commands disabled");
   return caller->ShiftAuthority.UNAVAILABLE;
  }
 }

 private static String required(Map<String,String> env,String key){
  String value=env.get(PREFIX+key);
  if(value==null||value.isBlank())throw new IllegalArgumentException("missing configuration");
  return value;
 }
 private static URI https(String value){
  URI uri=URI.create(value);
  if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getRawUserInfo()!=null||uri.getRawFragment()!=null||uri.getRawQuery()!=null)
   throw new IllegalArgumentException("HTTPS origin required");
  return uri;
 }
 @Override public ShiftAuthority forActor(TrustedAccessContext actor){
  // Clinical admission already bound the tenant to this cell. Tenant and cell identifiers have independent namespaces.
  if(actor==null||!tenant.equals(actor.tenantId()))return ShiftAuthority.UNAVAILABLE;
  return new ShiftAuthority.Feed(()->load(actor.facilityId()),clock,ShiftAuthority.Feed.DEFAULT_MAX_AGE);
 }
 private static NursingDb.Refused refused(){return new NursingDb.Refused("shift_authority_unavailable");}
 private record Credential(String bearer,long until){
  @Override public String toString(){return "M24 roster credential";}
 }
 private Credential credential(UUID facility,Instant now)throws IOException{
  byte[] bytes;
  try(var input=Files.newInputStream(tokenDirectory.resolve(facility+".jwt"))){bytes=input.readNBytes(8195);}
  if(bytes.length>8194)throw refused();
  String token=new String(bytes,StandardCharsets.US_ASCII).strip();
  var parts=OidcCompactEnvelope.parse(token).orElseThrow(M24PublishedRoster::refused);
  var claims=NursingJson.parseObject(parts.payload());
  Object aud=claims.get("aud");
  if(!issuer.equals(claims.get("iss"))||!(audience.equals(aud)||List.of(audience).equals(aud))
     ||!serviceActor.toString().equals(claims.get("sub"))||!cell.toString().equals(claims.get("medicuria_cell"))
     ||!facility.toString().equals(claims.get("medicuria_facility"))
     ||!List.of(PERMISSION).equals(claims.get("medicuria_permissions")))throw refused();
  long t=now.getEpochSecond();
  if(!(claims.get("exp") instanceof Long exp)||exp<=t||!(claims.get("medicuria_grant_expires") instanceof Long grant)
     ||grant<=t||grant>t+900)throw refused();
  if(claims.containsKey("nbf")&&(!(claims.get("nbf") instanceof Long start)||start>t))throw refused();
  return new Credential(token,Math.min(exp,grant));
 }
 private String load(UUID facility){
  try{
   var credential=credential(facility,clock.instant());
   var request=HttpRequest.newBuilder(endpoint).timeout(TIMEOUT).header("Authorization","Bearer "+credential.bearer())
    .header("Accept","application/json").header("Cache-Control","no-cache, no-store").GET().build();
   var response=http.send(request,HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),ShiftAuthority.Feed.MAX_BODY));
   if(response.statusCode()!=200||clock.instant().getEpochSecond()>=credential.until())throw refused();
   String type=response.headers().firstValue("Content-Type").orElse("");
   if(!"application/json".equalsIgnoreCase(type.split(";",2)[0].strip()))throw refused();
   return StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(response.body())).toString();
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw refused();}
  catch(IOException|RuntimeException e){throw refused();}
 }
}
