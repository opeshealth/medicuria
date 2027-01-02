package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.medicuria.reliability.domain.Domain.Actor;
import org.medicuria.reliability.domain.Domain.Perm;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.Environment;
import org.springframework.dao.NonTransientDataAccessResourceException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;

/**
 * The IT administrator's live view of the server: processor load, memory, disk, uptime (read from the kernel the service runs on), every
 * configured service health address probed now, the database, and errors in the last 24 hours. The probe list is deployment configuration
 * ({@code medicuria.reliability.server-health.probes}: name, url); a service answers "up" when its address replies below HTTP 500 within the
 * timeout (401 counts: the service is running and refusing an anonymous caller). Nothing here changes anything; a figure that cannot be read
 * is returned as null, never guessed. The view also answers while the database is down: the right comes from the signed token, not from a table.
 */
@Service
public class ServerHealth {
 public record Probe(String name,String url){}
 /** Only what max_connections limits: the server's own background processes and the copy to the second server take none of it. (backend_type is hidden from this login.) */
 static final String CONNECTIONS_IN_USE="SELECT count(*) FROM pg_stat_activity WHERE datid IS NOT NULL AND usesysid IS NOT NULL";
 static final Duration TIMEOUT=Duration.ofSeconds(3);
 final Db db;final BackupConfig cfg;final List<Probe> probes;final HttpClient http;final Instant started=Instant.now();
 /** The stack's own https address (the one notices are sent through); its certificate is the one whose end date is shown. Null when none is configured. */
 URI tls;
 /** When each service last answered well. Kept in memory only: after a restart of this service it is unknown until the next good answer. */
 private final Map<String,Instant> lastUp=new ConcurrentHashMap<>();
 /** Whether the server starts a service again that ended by itself; null when the installation did not say. */
 Boolean automaticRestart;
 /** Where the server writes down the failures of the services; null in a test. */
 BackupDestinations destinations;

 @org.springframework.beans.factory.annotation.Autowired
 public ServerHealth(Db db,BackupConfig cfg,Environment env,BackupDestinations destinations){
  this(db,cfg,Binder.get(env).bind("medicuria.reliability.server-health.probes",Bindable.listOf(Probe.class)).orElse(List.of()));
  this.destinations=destinations;
  String origin=env.getProperty("medicuria.reliability.notify.origin","");
  if(origin.startsWith("https://"))tls=URI.create(origin);
  automaticRestart=restarts(env.getProperty("medicuria.reliability.server-health.restart-policy"));
 }
 /** Checks the addresses to watch at start-up; a wrong one stops it. Redirects are never followed. */
 public ServerHealth(Db db,BackupConfig cfg,List<Probe> probes){
  for(Probe p:probes){
   if(p.name()==null||!p.name().matches("[a-z][a-z0-9-]{1,59}")||p.url()==null)throw new IllegalStateException("server_health_probe_invalid");
   URI u=URI.create(p.url());
   if(!Set.of("http","https").contains(u.getScheme())||u.getHost()==null)throw new IllegalStateException("server_health_probe_invalid");
  }
  this.db=db;this.cfg=cfg;this.probes=List.copyOf(probes);
  this.http=HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build();
 }

 /**
  * The state of the server for administrators: machine, services, database, certificate and the errors of the last day. The services are asked at the
  * same time, so one that hangs does not hold the others.
  */
 public Map<String,Object> view(Actor a){
  a.require(Perm.SERVER_HEALTH_READ);
  List<CompletableFuture<Map<String,Object>>> checks=probes.stream().map(this::probe).toList();
  CompletableFuture<Instant> certificate=certificateEnd();
  Map<String,Object> host=host();
  Map<String,Object> data=database(a);
  List<Map<String,Object>> services=checks.stream().map(CompletableFuture::join).toList();
  Map<String,Object> out=m("serverTime",db.clock.instant().toString(),"host",host,"services",services,
   "servicesUp",services.stream().filter(s->Boolean.TRUE.equals(s.get("up"))).count(),"servicesTotal",services.size());
  Instant ends=certificate.join();
  out.put("certificate",m("expiresAt",ends==null?null:ends.toString(),"daysLeft",ends==null?null:Duration.between(db.clock.instant(),ends).toDays()));
  out.putAll(data);
  ServerErrors.Seen failures=destinations==null?null:destinations.serverErrors();
  if(failures!=null)out.put("failures",ServerErrors.view(failures,db.clock.instant()));
  if(automaticRestart!=null)out.put("automaticRestart",automaticRestart);
  return out;
 }

 /** The restart rule of the containers (Docker's own words) as yes or no; null for a missing or unknown word, because it is never guessed. */
 static Boolean restarts(String policy){
  if(policy==null)return null;
  return switch(policy.strip().replaceFirst(":[0-9]+$","")){case "always","unless-stopped","on-failure"->true;case "no"->false;default->null;};
 }

 /**
  * The database and the errors of the last day. A database that refuses, or does not answer in time, gives "reachable": false and figures that are
  * null, so the rest of the view still reaches the reader. Any other fault is passed on: it must not look like a database that is down.
  */
 private Map<String,Object> database(Actor a){
  FutureTask<Map<String,Object>> read=new FutureTask<>(()->readDatabase(a));
  Thread.ofVirtual().start(read);
  // Longer than the wait for a connection and shorter than the wait of the web application, which would otherwise give up on the whole view.
  try{return read.get(TIMEOUT.multipliedBy(2).toMillis(),TimeUnit.MILLISECONDS);}
  catch(TimeoutException e){return databaseDown();}
  catch(InterruptedException e){Thread.currentThread().interrupt();return databaseDown();}
  catch(ExecutionException e){
   return switch(e.getCause()){
    case TransactionException x->databaseDown();
    case NonTransientDataAccessResourceException x->databaseDown();
    case RecoverableDataAccessException x->databaseDown();
    case TransientDataAccessException x->databaseDown();
    case RuntimeException x->throw x;
    case null,default->throw new IllegalStateException(e.getCause());
   };
  }
 }
 private static Map<String,Object> databaseDown(){
  return m("database",m("reachable",false),"errors",m("telemetryErrors",null,"telemetryWarnings",null,"openIncidents",null,"failedBackups",null,"failedCopies",null,"recent",List.of()));
 }
 /** Reads the figures of the database, limited to the caller's facility. */
 private Map<String,Object> readDatabase(Actor a){
  return db.scoped(a,()->{
   Map<String,Object> d=m();
   Map<String,Object> pg=db.rows("SELECT current_setting('server_version') AS version,pg_database_size(current_database()) AS size_bytes,"+
     "("+CONNECTIONS_IN_USE+") AS connections,current_setting('max_connections')::int AS max_connections,"+
     "extract(epoch FROM now()-pg_postmaster_start_time())::bigint AS uptime_seconds").getFirst();
   pg.put("reachable",true);d.put("database",pg);
   Map<String,Object> e=db.rows("SELECT "+
    "(SELECT count(*) FROM medicuria_reliability.telemetry_events WHERE level='ERROR' AND occurred_at>now()-interval '24 hours') AS telemetry_errors,"+
    "(SELECT count(*) FROM medicuria_reliability.telemetry_events WHERE level='WARN' AND occurred_at>now()-interval '24 hours') AS telemetry_warnings,"+
    "(SELECT count(*) FROM medicuria_reliability.incidents WHERE status<>'RESOLVED') AS open_incidents,"+
    "(SELECT count(*) FROM medicuria_reliability.backups WHERE status='VERIFICATION_FAILED' AND finished_at>now()-interval '24 hours') AS failed_backups,"+
    "(SELECT count(*) FROM medicuria_reliability.backup_copies WHERE outcome='FAILED' AND copied_at>now()-interval '24 hours') AS failed_copies").getFirst();
   e.put("recent",db.rows("SELECT occurred_at,level,event_type,message FROM medicuria_reliability.telemetry_events WHERE level IN ('ERROR','WARN') "+
    "AND occurred_at>now()-interval '24 hours' ORDER BY occurred_at DESC LIMIT 10"));
   d.put("errors",e);
   return d;
  });
 }

 /** When the certificate the stack answers with ends; null when it cannot be read (no address, no answer). Any HTTP status will do. */
 CompletableFuture<Instant> certificateEnd(){
  if(tls==null)return CompletableFuture.completedFuture(null);
  return http.sendAsync(HttpRequest.newBuilder(tls).timeout(TIMEOUT).GET().build(),HttpResponse.BodyHandlers.discarding()).thenApply(r->{
   try{
    Instant first=null;
    for(var c:r.sslSession().orElseThrow().getPeerCertificates())
     if(c instanceof java.security.cert.X509Certificate x&&(first==null||x.getNotAfter().toInstant().isBefore(first)))first=x.getNotAfter().toInstant();
    return first;
   }catch(javax.net.ssl.SSLPeerUnverifiedException|RuntimeException e){return null;}
  }).exceptionally(x->null);
 }

 /** Asks one service. Any answer below 500 counts as up, a refusal too, because the service is running. */
 CompletableFuture<Map<String,Object>> probe(Probe p){
  long t0=System.nanoTime();
  HttpRequest r=HttpRequest.newBuilder(URI.create(p.url())).timeout(TIMEOUT).GET().build();
  return http.sendAsync(r,HttpResponse.BodyHandlers.discarding())
   .thenApply(res->{
    if(res.statusCode()<500)lastUp.put(p.name(),db.clock.instant());
    return m("name",p.name(),"up",res.statusCode()<500,"httpStatus",res.statusCode(),"responseMs",(System.nanoTime()-t0)/1_000_000,"lastUpAt",lastUp(p));
   })
   .exceptionally(x->m("name",p.name(),"up",false,"httpStatus",null,"responseMs",null,"lastUpAt",lastUp(p),"error",x.getCause()==null?"unreachable":x.getCause().getClass().getSimpleName()));
 }

 private String lastUp(Probe p){Instant at=lastUp.get(p.name());return at==null?null:at.toString();}

 /** Kernel figures; on a container host these are the host (or Docker virtual machine) the containers share. */
 Map<String,Object> host(){
  Map<String,Object> h=m("processors",Runtime.getRuntime().availableProcessors());
  String load=read("/proc/loadavg");
  if(load!=null){String[] p=load.trim().split("\\s+");h.put("load1",num(p[0]));h.put("load5",num(p[1]));h.put("load15",num(p[2]));}
  String up=read("/proc/uptime");
  h.put("uptimeSeconds",up==null?null:(long)Double.parseDouble(up.trim().split("\\s+")[0]));
  String mem=read("/proc/meminfo");
  if(mem!=null){
   Map<String,Long> kb=new HashMap<>();
   for(String line:mem.split("\n")){String[] p=line.split(":\\s+");if(p.length==2)kb.put(p[0],Long.parseLong(p[1].replace(" kB","").trim()));}
   Long total=kb.get("MemTotal"),avail=kb.get("MemAvailable");
   h.put("memoryTotalBytes",total==null?null:total*1024);h.put("memoryAvailableBytes",avail==null?null:avail*1024);
  }
  h.put("serviceUptimeSeconds",Duration.between(started,Instant.now()).toSeconds());
  List<Map<String,Object>> disks=new ArrayList<>();
  if(cfg.archiveDir!=null&&Files.isDirectory(cfg.archiveDir))try{
   FileStore fs=Files.getFileStore(cfg.archiveDir);
   disks.add(m("name","backups","totalBytes",fs.getTotalSpace(),"freeBytes",fs.getUsableSpace()));
  }catch(IOException e){disks.add(m("name","backups","totalBytes",null,"freeBytes",null));}
  // The container's own root lies on the disk Docker uses, where the database volume lies too.
  try{FileStore fs=Files.getFileStore(Path.of("/"));disks.add(m("name","server","totalBytes",fs.getTotalSpace(),"freeBytes",fs.getUsableSpace()));}
  catch(IOException e){disks.add(m("name","server","totalBytes",null,"freeBytes",null));}
  h.put("disks",disks);
  return h;
 }
 static Double num(String s){try{return Double.parseDouble(s);}catch(NumberFormatException e){return null;}}
 static String read(String f){try{return Files.readString(Path.of(f),StandardCharsets.US_ASCII);}catch(IOException|RuntimeException e){return null;}}
}
