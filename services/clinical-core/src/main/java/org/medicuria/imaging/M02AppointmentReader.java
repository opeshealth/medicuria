package org.medicuria.imaging;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import org.medicuria.security.OidcCompactEnvelope;
import org.medicuria.security.TrustedAccessContext;

/**
 * Live, read-only M02 appointment reader. It calls the native M02 single-appointment route with a facility-bound service credential (RFC 6750 bearer over HTTPS) that is
 * re-read for every lookup, so rotation and withdrawal take effect at once. M02 verifies the signature; this class also refuses a credential issued for another cell, facility,
 * reader or permission before contacting M02. Any missing or malformed setting leaves the refusing reader in place.
 */
public final class M02AppointmentReader implements ImagingPorts.SchedulingReadContract {
 private static final String PREFIX="MEDICURIA_M12_SCHEDULING_";
 private static final List<String> KEYS=List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR");
 private static final Set<String> PERMISSIONS=Set.of("m02:read","m02:read_patient");
 private static final Duration TIMEOUT=Duration.ofSeconds(4);
 private static final int MAX_BODY=16384;
 private final UUID cell,tenant,serviceActor;
 private final String issuer,audience;
 private final URI origin;
 private final Path tokenDirectory;
 private final HttpClient http;
 private final Clock clock;

 M02AppointmentReader(Function<String,String> env,UUID cell,UUID tenant,Clock clock,HttpClient http){
  this.cell=Objects.requireNonNull(cell);this.tenant=Objects.requireNonNull(tenant);this.clock=Objects.requireNonNull(clock);this.http=Objects.requireNonNull(http);
  if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalArgumentException("redirects");
  origin=https(required(env,"ORIGIN"));
  if(!Set.of("","/").contains(origin.getRawPath()))throw new IllegalArgumentException("origin");
  issuer=https(required(env,"ISSUER")).toString();
  audience=required(env,"AUDIENCE");
  serviceActor=UUID.fromString(required(env,"SERVICE_ACTOR_ID"));
  tokenDirectory=Path.of(required(env,"TOKEN_DIR"));
  if(!tokenDirectory.isAbsolute())throw new IllegalArgumentException("token directory");
 }

 /** Without settings, or with wrong ones, the service still starts: linking an appointment is then refused. */
 public static ImagingPorts.SchedulingReadContract configured(Function<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(KEYS.stream().allMatch(k->env.apply(PREFIX+k)==null))return new ImagingPorts.RefusingSchedulingReadContract();
  try{return new M02AppointmentReader(env,cell,tenant,clock,HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());}
  catch(IllegalArgumentException e){
   System.getLogger(M02AppointmentReader.class.getName()).log(System.Logger.Level.WARNING,"M12 scheduling configuration invalid; imaging appointments cannot be linked");
   return new ImagingPorts.RefusingSchedulingReadContract();
  }
 }
 private static String required(Function<String,String> env,String key){
  String value=env.apply(PREFIX+key);
  if(value==null||value.isBlank())throw new IllegalArgumentException("missing configuration");
  return value;
 }
 static URI https(String value){
  URI uri=URI.create(value);
  if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getRawUserInfo()!=null||uri.getRawFragment()!=null||uri.getRawQuery()!=null)throw new IllegalArgumentException("HTTPS address required");
  return uri;
 }
 private static ImagingRefusal unavailable(){return new ImagingRefusal("scheduling_unavailable");}
 private record Credential(String bearer,long until){
  @Override public String toString(){return "M02 appointment credential";}
 }
 /**
  * Reads the token of this hospital and checks its claims here: right issuer, receiver, person, hospital and exactly the rights this read needs, and not
  * expired.
  */
 private Credential credential(UUID facility,long now)throws IOException{
  byte[] bytes;
  try(var input=Files.newInputStream(tokenDirectory.resolve(facility+".jwt"))){bytes=input.readNBytes(8195);}
  if(bytes.length>8194)throw unavailable();
  String token=new String(bytes,StandardCharsets.US_ASCII).strip();
  var claims=ImagingJson.parseObject(OidcCompactEnvelope.parse(token).orElseThrow(M02AppointmentReader::unavailable).payload());
  Object aud=claims.get("aud");
  if(!issuer.equals(claims.get("iss"))||!(audience.equals(aud)||List.of(audience).equals(aud))||!serviceActor.toString().equals(claims.get("sub"))
     ||!cell.toString().equals(claims.get("medicuria_cell"))||!facility.toString().equals(claims.get("medicuria_facility"))
     ||!(claims.get("medicuria_permissions") instanceof List<?> permissions)||permissions.size()!=PERMISSIONS.size()||!PERMISSIONS.equals(new HashSet<Object>(permissions)))throw unavailable();
  if(!(claims.get("exp") instanceof Long exp)||exp<=now||!(claims.get("medicuria_grant_expires") instanceof Long grant)||grant<=now||grant>now+900)throw unavailable();
  if(claims.containsKey("nbf")&&(!(claims.get("nbf") instanceof Long start)||start>now))throw unavailable();
  return new Credential(token,Math.min(exp,grant));
 }

 /** Empty only when scheduling itself says there is no such appointment here. An outage or an odd answer is a refusal, so it is never taken for "no appointment". */
 @Override public Optional<AppointmentView> appointment(TrustedAccessContext actor,UUID appointmentId){
  // Clinical admission already bound the staff member, the facility and the tenant of this cell. Another tenant or facility never reaches M02.
  if(actor==null||appointmentId==null||!tenant.equals(actor.tenantId()))throw unavailable();
  try{
   var credential=credential(actor.facilityId(),clock.instant().getEpochSecond());
   var request=HttpRequest.newBuilder(origin.resolve("/api/v1/scheduling/appointments/"+appointmentId)).timeout(TIMEOUT).header("Authorization","Bearer "+credential.bearer())
    .header("Accept","application/json").header("Cache-Control","no-cache, no-store").GET().build();
   var response=http.send(request,HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
   if(clock.instant().getEpochSecond()>=credential.until()||!Set.of(200,404).contains(response.statusCode())
      ||!"application/json".equalsIgnoreCase(response.headers().firstValue("Content-Type").orElse("").split(";",2)[0].strip()))throw unavailable();
   var body=ImagingJson.parseObject(response.body());
   if(response.statusCode()==404){
    // Only M02's own answer means "no such appointment in this facility"; a 404 from anything in between is an outage.
    if("not_found".equals(body.get("error")))return Optional.empty();
    throw unavailable();
   }
   if(!appointmentId.toString().equals(body.get("appointmentId"))||!(body.get("patientRef") instanceof String patient)||!(body.get("status") instanceof String status))throw unavailable();
   // A slot of a clinic, provider or ordinary room is not an imaging examination: it has no usable imaging resource.
   String resource="IMAGING".equals(body.get("resourceType"))&&body.get("resourceCode") instanceof String code?code:null;
   return Optional.of(new AppointmentView(appointmentId,UUID.fromString(patient),resource,Instant.parse((String)body.get("startsAt")),Instant.parse((String)body.get("endsAt")),
    Set.of("CONFIRMED","ARRIVED").contains(status),"FULFILLED".equals(status)));
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw unavailable();}
  catch(IOException|RuntimeException e){throw unavailable();}
 }
}
