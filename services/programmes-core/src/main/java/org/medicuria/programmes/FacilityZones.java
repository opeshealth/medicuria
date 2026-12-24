package org.medicuria.programmes;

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

/**
 * The facility time zone. M02 owns it (M02-S05); this class asks M02 with a short-lived service token for the one facility and keeps the answer for a minute,
 * so a change needs no restart. A zone already read stays in use while M02 is down. Without the M02 connection, or while M02 has no zone, the zone of the
 * deployment applies. No zone is ever guessed. Call {@link #read} outside any database transaction.
 * Programmes copy of operations-core's FacilityZones (modules never share classes across services). It also accepts PREFIX + SCHEDULING_CLIENT_SECRET_FILE
 * instead of _CLIENT_SECRET, because programmes-core reads its client secrets from mounted files (as MEDICURIA_PROGRAMMES_NOTIFY_CLIENT_SECRET_FILE).
 */
public final class FacilityZones {
 /** Settings are PREFIX + SCHEDULING_BASE_URL, _TOKEN_ENDPOINT, _CLIENT_ID, _CLIENT_SECRET and _AUDIENCE: all of them or none. */
 private static final List<String> KEYS=List.of("BASE_URL","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET","AUDIENCE");
 private static final Duration KEEP=Duration.ofSeconds(60),RETRY=Duration.ofSeconds(10);
 private static final int MAX_BODY=16384;
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private record Scope(UUID cell,UUID facility){}
 private record Held(ZoneId zone,boolean known,Instant next){}
 private record Token(String value,Instant renewAt){}
 private final Map<String,String> connection;private final ZoneId deployment;private final Clock clock;
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
 private final Map<Scope,Held> held=new ConcurrentHashMap<>();
 private final Map<Scope,Token> tokens=new ConcurrentHashMap<>();

 private FacilityZones(Map<String,String> connection,ZoneId deployment,Clock clock){this.connection=connection;this.deployment=deployment;this.clock=clock;}
 /** The programmes-core reader: M02 through MEDICURIA_PROGRAMMES_SCHEDULING_* when connected, else {@code installDefault} (medicuria.programmes.facility-zone). */
 public static FacilityZones programmes(String installDefault){return from(System.getenv(),"MEDICURIA_PROGRAMMES_",installDefault,Clock.systemUTC());}
 /** The zone of the deployment only, or no zone at all when it is blank. */
 public static FacilityZones fixed(String zone){return new FacilityZones(Map.of(),zone==null||zone.isBlank()?null:ZoneId.of(zone),Clock.systemUTC());}
 /** Reads the connection settings. None at all means the fixed zone of the deployment; an incomplete or non-https set stops the start. */
 public static FacilityZones from(Map<String,String> env,String prefix,String zone,Clock clock){
  Map<String,String> c=new HashMap<>();
  for(String k:KEYS){String v=env.get(prefix+"SCHEDULING_"+k);if(v!=null&&!v.isBlank())c.put(k,v.strip());}
  // The secret may come from a mounted file instead of the environment; it is read once at start.
  String file=env.get(prefix+"SCHEDULING_CLIENT_SECRET_FILE");
  if(file!=null&&!file.isBlank()&&!c.containsKey("CLIENT_SECRET")){
   try{c.put("CLIENT_SECRET",java.nio.file.Files.readString(java.nio.file.Path.of(file.strip()),StandardCharsets.UTF_8).strip());}
   catch(IOException e){throw new IllegalStateException("facility_zone_secret_unreadable");}
  }
  if(c.isEmpty())return fixed(zone);
  if(c.size()!=KEYS.size()||!https(c.get("BASE_URL"))||!https(c.get("TOKEN_ENDPOINT")))throw new IllegalStateException("facility_zone_connection_invalid");
  return new FacilityZones(Map.copyOf(c),zone==null||zone.isBlank()?null:ZoneId.of(zone),clock);
 }
 private static boolean https(String url){
  URI u=URI.create(url);
  return u.getHost()!=null&&u.getRawUserInfo()==null&&("https".equals(u.getScheme())||"http".equals(u.getScheme())&&"127.0.0.1".equals(u.getHost()));
 }
 /** The hospital's day of a moment, for a read or a "not in the future" check that must still work while no zone can be told: UTC then, as before. */
 public ZoneId readOrUtc(UUID cell,UUID facility){return read(cell,facility).orElse(ZoneId.of("UTC"));}
 /** Empty when no zone can be told. */
 public Optional<ZoneId> read(UUID cell,UUID facility){
  if(connection.isEmpty())return Optional.ofNullable(deployment);
  Scope s=new Scope(cell,facility);Held h=held.get(s);Instant now=clock.instant();
  if(h==null||!now.isBefore(h.next())){
   try{h=new Held(ask(s,now),true,now.plus(KEEP));}
   catch(InterruptedException e){Thread.currentThread().interrupt();h=kept(h,now);}
   catch(IOException|RuntimeException e){h=kept(h,now);}
   held.put(s,h);
  }
  return h.known()?Optional.ofNullable(h.zone()!=null?h.zone():deployment):Optional.empty();
 }
 private static Held kept(Held h,Instant now){return new Held(h==null?null:h.zone(),h!=null&&h.known(),now.plus(RETRY));}
 /** Asks for the zone of one facility. Null means the scheduling service has none; any other answer than expected is an error, never a guess. */
 private ZoneId ask(Scope s,Instant now)throws IOException,InterruptedException{
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/scheduling/facility/settings")).timeout(Duration.ofSeconds(3))
   .header("Authorization","Bearer "+token(s,now)).header("Accept","application/json").header("Cache-Control","no-store").GET().build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
  if(r.statusCode()==401)tokens.remove(s);
  if(r.statusCode()!=200)throw new IOException("scheduling_status");
  JsonNode body=JSON.readTree(r.body());JsonNode configured=body.get("configured");
  if(configured==null||!configured.isBoolean())throw new IOException("scheduling_answer");
  return configured.asBoolean()?ZoneId.of(body.get("timeZone").asString()):null;
 }
 private static String q(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
 /** A service token for this facility, renewed a minute before it ends. */
 private String token(Scope s,Instant now)throws IOException,InterruptedException{
  Token t=tokens.get(s);
  if(t!=null&&now.isBefore(t.renewAt()))return t.value();
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("TOKEN_ENDPOINT"))).timeout(Duration.ofSeconds(3)).header("Content-Type","application/x-www-form-urlencoded")
   .header("Authorization","Basic "+Base64.getEncoder().encodeToString((q(connection.get("CLIENT_ID"))+":"+q(connection.get("CLIENT_SECRET"))).getBytes(StandardCharsets.UTF_8)))
   .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience="+q(connection.get("AUDIENCE"))+"&medicuria_cell="+s.cell()+"&medicuria_facility="+s.facility())).build(),
   HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
  if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
  JsonNode n=JSON.readTree(r.body());
  if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
  long life=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
  Token fresh=new Token(n.get("access_token").asString(),now.plusSeconds(Math.max(0,life-60)));
  tokens.put(s,fresh);
  return fresh.value();
 }
}
