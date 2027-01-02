package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.medicuria.reliability.BackupConfig.AutoScope;
import org.medicuria.reliability.domain.Domain.Actor;
import org.medicuria.reliability.domain.Domain.Perm;

/**
 * The database failover set, seen and tuned from the platform. Status comes from the control interface of the database nodes (Patroni): which
 * node leads, whether the standby is a live copy, and how far behind it is. The hospital's three failover settings (takeover time, allowed lag,
 * confirm-on-both) are written to the set whenever they differ from what it runs with, so an administrator changes them in the facility
 * settings and nowhere else. The node addresses are deployment configuration; with none configured the status says so and nothing is written.
 * This class never starts, stops or promotes a database: the set does that by itself.
 */
@Component
public class FailoverService {
 private static final Logger log=LoggerFactory.getLogger(FailoverService.class);
 static final String USER="medicuria",SECRET_REF="failover-api-password";
 private final Db db;private final BackupConfig cfg;private final List<String> apis;
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
 @Autowired public FailoverService(Db db,BackupConfig cfg,@Value("${medicuria.reliability.failover.api-urls:}")String urls){
  this(db,cfg,Arrays.stream(urls.split(",")).map(String::strip).filter(s->!s.isEmpty()).toList());
 }
 public FailoverService(Db db,BackupConfig cfg,List<String> apis){
  for(String u:apis)if(!u.matches("https?://[A-Za-z0-9.-]{1,120}(:[0-9]{1,5})?"))throw new IllegalStateException("failover_api_invalid");
  this.db=db;this.cfg=cfg;this.apis=List.copyOf(apis);
 }
 /** Asks the cluster nodes one after the other and returns the first usable answer. Null when none answers. */
 private Object get(String path){
  for(String api:apis)try{
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(URI.create(api+path)).timeout(Duration.ofSeconds(3)).GET().build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()==200&&r.body().length()<=65536)return db.decode(r.body());
  }catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  catch(Exception e){/* this node does not answer; the next one may */}
  return null;
 }
 private static long num(Object o,long fallback){return o instanceof Number n?n.longValue():fallback;}
 private static String text(Object o){String s=o==null?"":String.valueOf(o);return s.length()>60?s.substring(0,60):s;}

 public Map<String,Object> status(Actor a){a.require(Perm.HEALTH_READ);return read();}
 /**
  * The state of the database cluster: the leader, the standbys, how far they lag and whether one is ready to take over. Read only; a takeover is never
  * started here.
  */
 Map<String,Object> read(){
  if(apis.isEmpty())return m("configured",false,"reachable",false,"members",List.of());
  List<Map<String,Object>> members=new ArrayList<>();String leader=null;boolean standbyReady=false;
  if(get("/cluster") instanceof Map<?,?> c&&c.get("members") instanceof List<?> l)for(Object o:l)if(o instanceof Map<?,?> x&&members.size()<16){
   String role=text(x.get("role")),state=text(x.get("state"));
   boolean leads=role.equals("leader")||role.equals("primary")||role.equals("master");
   if(leads)leader=text(x.get("name"));
   else if(state.equals("streaming")||state.equals("running"))standbyReady=true;
   members.add(m("name",text(x.get("name")),"role",leads?"LEADER":role.equals("sync_standby")?"SYNC_STANDBY":"STANDBY","state",state.toUpperCase(Locale.ROOT),
    "lagBytes",leads?null:x.get("lag") instanceof Number n?(Object)n.longValue():null));
  }
  Map<String,Object> out=m("configured",true,"reachable",!members.isEmpty(),"leader",leader,"standbyReady",standbyReady,"members",members);
  if(get("/config") instanceof Map<?,?> g){
   out.put("takeoverSeconds",num(g.get("ttl"),0));out.put("maxLagBytes",num(g.get("maximum_lag_on_failover"),0));out.put("synchronous",Boolean.TRUE.equals(g.get("synchronous_mode")));
  }
  return out;
 }

 @Scheduled(initialDelayString="${medicuria.reliability.failover.apply-initial-delay-ms:45000}",fixedDelayString="${medicuria.reliability.failover.apply-ms:30000}")
 public void tick(){
  try{apply();}catch(RuntimeException e){log.warn("failover settings could not be applied: {}",FailureWords.of(e));}
 }
 /** Writes the facility's failover settings to the set when they differ. Returns true when something was written. */
 public boolean apply(){
  if(apis.isEmpty())return false;
  List<AutoScope> scopes=cfg.autoScopes();
  if(scopes.isEmpty())return false;
  // The set serves the whole deployment, so the settings of the first facility named for automatic operation govern it.
  Actor reader=new Actor(AutoBackup.RECORDER,scopes.getFirst().cell(),scopes.getFirst().facility(),Set.of());
  Map<String,Object> s=db.scoped(reader,()->FacilitySettings.current(db));
  long ttl=FacilitySettings.number(s,"failover_takeover_seconds"),lag=FacilitySettings.number(s,"failover_max_lag_kb")*1024;
  boolean sync=FacilitySettings.number(s,"failover_synchronous")==1;
  if(!(get("/config") instanceof Map<?,?> now))return false;
  if(num(now.get("ttl"),-1)==ttl&&num(now.get("maximum_lag_on_failover"),-1)==lag&&Boolean.TRUE.equals(now.get("synchronous_mode"))==sync)return false;
  // The set requires loop_wait + 2 * retry_timeout <= ttl; a third each keeps that true for every allowed value.
  long step=ttl/3;
  String body=db.encode(m("ttl",ttl,"loop_wait",step,"retry_timeout",step,"maximum_lag_on_failover",lag,"synchronous_mode",sync));
  String auth="Basic "+Base64.getEncoder().encodeToString((USER+":"+cfg.apiSecret(SECRET_REF)).getBytes(StandardCharsets.UTF_8));
  for(String api:apis)try{
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(URI.create(api+"/config")).timeout(Duration.ofSeconds(5)).header("Authorization",auth).header("Content-Type","application/json")
    .method("PATCH",HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()==200){log.info("failover settings applied: takeover {} s, lag {} bytes, synchronous {}",ttl,lag,sync);return true;}
   throw new IllegalStateException("failover_config_refused_"+r.statusCode());
  }catch(InterruptedException e){Thread.currentThread().interrupt();return false;}
  catch(java.io.IOException e){/* this node does not answer; the next one may */}
  throw new IllegalStateException("failover_api_unreachable");
 }
}
