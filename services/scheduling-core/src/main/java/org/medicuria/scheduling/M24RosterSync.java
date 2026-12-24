package org.medicuria.scheduling;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * Brings the M24 published roster into roster_shifts for each facility that has a service token mounted ({facility}.jwt in the token directory).
 * Settings: medicuria.scheduling.m24-roster.origin (HTTPS), .token-dir, .service-actor-id and medicuria.scheduling.cell-id. Without them nothing runs and
 * every roster_required resource stays unbookable (fail closed). A pass that cannot read or trust the feed changes nothing; the staff-to-resource
 * mapping is the per-facility setting (POST /api/v1/scheduling/staff-resources). The token carries only m24:shift_authority_read and is checked by M24.
 */
@Component
public class M24RosterSync implements DisposableBean {
 private static final System.Logger LOG=System.getLogger(M24RosterSync.class.getName());
 private static final Duration TIMEOUT=Duration.ofSeconds(4);
 private final SchedulingStore store;private final JsonMapper json;private final HttpClient http;
 private final URI endpoint;private final Path tokens;private final UUID actor,cell;
 private final ScheduledExecutorService loop;

 public M24RosterSync(SchedulingStore store,JsonMapper json,
   @Value("${medicuria.scheduling.m24-roster.origin:}")String origin,@Value("${medicuria.scheduling.m24-roster.token-dir:}")String tokenDir,
   @Value("${medicuria.scheduling.m24-roster.service-actor-id:}")String serviceActor,@Value("${medicuria.scheduling.cell-id:}")String cellId,
   @Value("${medicuria.scheduling.m24-roster.period-seconds:60}")int periodSeconds){
  this.store=Objects.requireNonNull(store);this.json=Objects.requireNonNull(json);
  URI e=null;Path t=null;UUID a=null,c=null;
  if(!origin.isBlank()){
   try{
    URI o=URI.create(origin.strip());
    if(!"https".equals(o.getScheme())||o.getHost()==null||o.getRawUserInfo()!=null||o.getRawQuery()!=null||o.getRawFragment()!=null||!Set.of("","/").contains(o.getRawPath()))throw new IllegalArgumentException("origin");
    t=Path.of(tokenDir.strip());if(!t.isAbsolute())throw new IllegalArgumentException("token directory");
    a=UUID.fromString(serviceActor.strip());c=UUID.fromString(cellId.strip());
    if(periodSeconds<15||periodSeconds>3600)throw new IllegalArgumentException("period");
    e=o.resolve("/api/v1/hr/shift-authority?horizonMinutes=1440");
   }catch(IllegalArgumentException x){LOG.log(System.Logger.Level.ERROR,"M24 roster sync settings are invalid; no roster is ingested and roster-bound resources stay unbookable");e=null;}
  }else LOG.log(System.Logger.Level.WARNING,"M24 roster sync is not configured; roster-bound resources stay unbookable until shifts are ingested");
  endpoint=e;tokens=t;actor=a;cell=c;
  http=HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build();
  if(endpoint==null){loop=null;return;}
  loop=Executors.newSingleThreadScheduledExecutor(r->{Thread th=new Thread(r,"m24-roster-sync");th.setDaemon(true);return th;});
  loop.scheduleWithFixedDelay(this::passAll,5,periodSeconds,TimeUnit.SECONDS);
 }
 @Override public void destroy(){if(loop!=null)loop.shutdownNow();}

 /** One pass for every facility with a mounted token. One facility's failure does not stop the others. */
 void passAll(){
  try(var files=Files.list(tokens)){
   for(Path f:files.filter(p->p.getFileName().toString().matches("[0-9a-f-]{36}\\.jwt")).sorted().toList()){
    UUID facility=UUID.fromString(f.getFileName().toString().substring(0,36));
    try{
     var r=pass(facility);
     LOG.log(System.Logger.Level.INFO,"M24 roster sync for facility "+facility+": "+r);
    }catch(RuntimeException x){LOG.log(System.Logger.Level.WARNING,"M24 roster sync for facility "+facility+" changed nothing: "+(x instanceof Denied d?d.code:"roster_feed_unavailable"));}
   }
  }catch(IOException|RuntimeException x){LOG.log(System.Logger.Level.WARNING,"M24 roster sync could not list its tokens; nothing changed");}
 }
 SchedulingStore.RosterSync pass(UUID facility){
  return store.syncPublishedRoster(new Actor(actor,cell,facility,Set.of("m02:roster_ingest")),fetch(facility));
 }
 /** Reads the published shifts of one facility from HR. Every fault gives the same refusal, and the shifts already known stay. */
 @SuppressWarnings("unchecked")
 private Map<String,Object> fetch(UUID facility){
  try{
   String token;
   try(var in=Files.newInputStream(tokens.resolve(facility+".jwt"))){byte[] b=in.readNBytes(8195);if(b.length>8194)throw new Denied("roster_feed_unavailable");token=new String(b,StandardCharsets.US_ASCII).strip();}
   if(!token.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"))throw new Denied("roster_feed_unavailable");
   var response=http.send(HttpRequest.newBuilder(endpoint).timeout(TIMEOUT).header("Authorization","Bearer "+token).header("Accept","application/json")
    .header("Cache-Control","no-cache, no-store").GET().build(),HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),4_000_000));
   if(response.statusCode()!=200||!"application/json".equalsIgnoreCase(response.headers().firstValue("Content-Type").orElse("").split(";",2)[0].strip()))throw new Denied("roster_feed_unavailable");
   return (Map<String,Object>)json.readValue(response.body(),Map.class);
  }catch(InterruptedException x){Thread.currentThread().interrupt();throw new Denied("roster_feed_unavailable");}
  catch(IOException x){throw new Denied("roster_feed_unavailable");}
  catch(Denied d){throw d;}
  catch(RuntimeException x){throw new Denied("roster_feed_unavailable");}
 }
}
