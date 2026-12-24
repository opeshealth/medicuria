package org.medicuria.operations;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Who is on shift now for a set of M02 resources. The source is the M02 roster read model (roster_shifts), which the M24 published roster
 * feeds through the staff-resource map. Empty means the roster could not be read: the caller must hold the message, never treat it as
 * "nobody on duty is fine". Called OUTSIDE any database transaction.
 */
public interface OnDutyRoster {
 Optional<Set<UUID>> onDuty(UUID cell,UUID facility,List<UUID> resourceIds,Instant at);

 /** Everybody with a shift for these resources between two moments (at most 31 days). Empty when the roster could not be read or does not offer it. */
 default Optional<Set<UUID>> rostered(UUID cell,UUID facility,List<UUID> resourceIds,Instant from,Instant to){return Optional.empty();}

 /** The shifts HR has published for the next 24 hours, by person. Empty when the rota is not connected or could not be read. */
 default Optional<ShiftAuthorityFeed> published(UUID facility,Instant now){return Optional.empty();}

 /** The M02 roster for the hospital's own routes, and HR's published rota (M24) for the roles that are answered by a job. */
 record WithPublished(OnDutyRoster routes,M24Http hr) implements OnDutyRoster{
  @Override public Optional<Set<UUID>> onDuty(UUID cell,UUID facility,List<UUID> resourceIds,Instant at){return routes.onDuty(cell,facility,resourceIds,at);}
  @Override public Optional<Set<UUID>> rostered(UUID cell,UUID facility,List<UUID> resourceIds,Instant from,Instant to){return routes.rostered(cell,facility,resourceIds,from,to);}
  @Override public Optional<ShiftAuthorityFeed> published(UUID facility,Instant now){return hr.read(facility,now);}
 }

 /** Reads GET /api/v1/hr/shift-authority (permission m24:shift_authority_read) with the facility's own short-lived service token. One answer serves a minute. */
 final class M24Http{
  private record Kept(Instant at,ShiftAuthorityFeed feed){}
  private final URI endpoint;private final Path tokenDir;private final Duration timeout;private final JsonMapper json;private final HttpClient http;
  private final java.util.concurrent.ConcurrentHashMap<UUID,Kept> kept=new java.util.concurrent.ConcurrentHashMap<>();
  public M24Http(URI base,Path tokenDir,Duration timeout,JsonMapper json){
   String host=base.getHost();
   boolean loopback=host!=null&&(host.equals("localhost")||host.equals("127.0.0.1")||host.equals("[::1]"));
   if(host==null||base.getUserInfo()!=null||base.getQuery()!=null||base.getFragment()!=null)throw new IllegalArgumentException("invalid_base_uri");
   if(!("https".equalsIgnoreCase(base.getScheme())||("http".equalsIgnoreCase(base.getScheme())&&loopback)))throw new IllegalArgumentException("https_required");
   this.endpoint=base.resolve("/api/v1/hr/shift-authority?horizonMinutes=1440");this.tokenDir=Objects.requireNonNull(tokenDir);this.timeout=timeout;this.json=json;
   this.http=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout).build();
  }
  Optional<ShiftAuthorityFeed> read(UUID facility,Instant now){
   Kept k=kept.get(facility);
   if(k!=null&&!now.isBefore(k.at())&&now.isBefore(k.at().plusSeconds(60)))return Optional.of(k.feed());
   try{
    String token=Files.readString(tokenDir.resolve(facility+".jwt"),StandardCharsets.UTF_8).strip();
    if(token.isEmpty()||token.length()>16384)return Optional.empty();
    HttpResponse<InputStream> r=http.send(HttpRequest.newBuilder(endpoint).timeout(timeout).GET().header("Authorization","Bearer "+token)
     .header("Accept","application/json").build(),HttpResponse.BodyHandlers.ofInputStream());
    try(InputStream in=r.body()){
     if(r.statusCode()!=200)return Optional.empty();
     byte[] body=in.readNBytes(ShiftAuthorityFeed.MAX_BODY+1);
     if(body.length>ShiftAuthorityFeed.MAX_BODY)return Optional.empty();
     var feed=ShiftAuthorityFeed.parse(json,new String(body,StandardCharsets.UTF_8),now,ShiftAuthorityFeed.MAX_AGE);
     kept.put(facility,new Kept(now,feed));
     return Optional.of(feed);
    }
   }catch(InterruptedException e){Thread.currentThread().interrupt();return Optional.empty();}
   catch(Exception e){return Optional.empty();}
  }
 }

 /** No roster connection configured: every role message is held and escalated. */
 OnDutyRoster UNAVAILABLE=(c,f,r,at)->Optional.empty();

 /**
  * Reads GET /api/v1/scheduling/roster/shifts (permission m02:read) once per resource, with the facility's own short-lived service token
  * from {@code tokenDir}/{facilityId}.jwt. https only (plain http for loopback tests), no redirects, bounded body and time. Any answer other
  * than a clean 200 whose resourceId echoes the request makes the whole lookup unavailable.
  */
 final class M02Http implements OnDutyRoster {
  static final int MAX_BODY=262_144;
  private final URI base;private final Path tokenDir;private final Duration timeout;private final JsonMapper json;private final HttpClient http;
  public M02Http(URI base,Path tokenDir,Duration timeout,JsonMapper json){
   String scheme=base.getScheme()==null?"":base.getScheme().toLowerCase(Locale.ROOT),host=base.getHost();
   boolean loopback=host!=null&&(host.equals("localhost")||host.equals("127.0.0.1")||host.equals("[::1]"));
   if(host==null||base.getUserInfo()!=null||base.getQuery()!=null||base.getFragment()!=null)throw new IllegalArgumentException("invalid_base_uri");
   if(!(scheme.equals("https")||(scheme.equals("http")&&loopback)))throw new IllegalArgumentException("https_required");
   if(timeout.isZero()||timeout.isNegative()||timeout.compareTo(Duration.ofSeconds(10))>0)throw new IllegalArgumentException("invalid_timeout");
   this.base=base;this.tokenDir=Objects.requireNonNull(tokenDir);this.timeout=timeout;this.json=Objects.requireNonNull(json);
   this.http=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout).build();
  }
  @Override public Optional<Set<UUID>> onDuty(UUID cell,UUID facility,List<UUID> resourceIds,Instant at){return read(facility,resourceIds,at,at.plusSeconds(1),true);}
  @Override public Optional<Set<UUID>> rostered(UUID cell,UUID facility,List<UUID> resourceIds,Instant from,Instant to){return read(facility,resourceIds,from,to,false);}
  /** coveringFrom: only the shifts that cover the first moment; otherwise every shift of the window. */
  private Optional<Set<UUID>> read(UUID facility,List<UUID> resourceIds,Instant at,Instant to,boolean coveringFrom){
   try{
    String token=Files.readString(tokenDir.resolve(facility+".jwt"),StandardCharsets.UTF_8).strip();
    if(token.isEmpty()||token.length()>16384)return Optional.empty();
    String root=base.toString().endsWith("/")?base.toString().substring(0,base.toString().length()-1):base.toString();
    Set<UUID> staff=new HashSet<>();
    for(UUID resource:resourceIds){
     URI uri=URI.create(root+"/api/v1/scheduling/roster/shifts?resourceId="+resource+"&from="+at+"&to="+to+"&limit=100");
     HttpResponse<InputStream> r=http.send(HttpRequest.newBuilder(uri).timeout(timeout).GET().header("Authorization","Bearer "+token)
      .header("Accept","application/json").build(),HttpResponse.BodyHandlers.ofInputStream());
     try(InputStream in=r.body()){
      if(r.statusCode()!=200||!r.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT).startsWith("application/json"))return Optional.empty();
      byte[] body=in.readNBytes(MAX_BODY+1);
      if(body.length>MAX_BODY)return Optional.empty();
      JsonNode n=json.readTree(new String(body,StandardCharsets.UTF_8));
      if(n==null||!n.isObject()||!resource.toString().equals(n.path("resourceId").asString(""))||!n.path("shifts").isArray())return Optional.empty();
      for(JsonNode s:n.path("shifts")){
       Instant from=Instant.parse(s.path("startsAt").asString()),until=Instant.parse(s.path("endsAt").asString());
       if(until.isAfter(at)&&(coveringFrom?!from.isAfter(at):from.isBefore(to)))staff.add(UUID.fromString(s.path("staffRef").asString()));
      }
     }
    }
    return Optional.of(Set.copyOf(staff));
   }catch(InterruptedException e){Thread.currentThread().interrupt();return Optional.empty();}
   catch(Exception e){return Optional.empty();}
  }
 }
}
