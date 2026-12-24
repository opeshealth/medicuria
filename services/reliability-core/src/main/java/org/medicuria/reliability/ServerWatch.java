package org.medicuria.reliability;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.medicuria.reliability.domain.Domain.Actor;
import org.medicuria.reliability.domain.Domain.Perm;

/**
 * Tells the administrator before the server stops, without anybody looking at the Health screen: a service that no longer answers, a disk that
 * fills up, database connections that run out, a certificate near its end, and a backup that is late. One notice per subject and day, through
 * the same channel as a failed backup (BackupAlerts). It only reads; it restarts and deletes nothing. A figure that cannot be read gives no
 * notice. The limits are facility settings.
 */
@Component
public class ServerWatch {
 /** key names the subject and stays the same all day; title is the sentence the administrator reads, in both languages (M37 takes 200 characters). */
 record Finding(String key,String title){}
 static final UUID WATCHER=UUID.nameUUIDFromBytes("medicuria:m40:server-watch".getBytes(StandardCharsets.UTF_8));
 private static final Logger log=LoggerFactory.getLogger(ServerWatch.class);
 private final Db db;private final BackupConfig cfg;private final ServerHealth health;private final BackupDestinations destinations;private final BackupAlerts.Sink alerts;
 private final Map<String,LocalDate> told=new ConcurrentHashMap<>();
 private final Set<String> seenUp=ConcurrentHashMap.newKeySet();
 private Set<String> downBefore=Set.of();
 @Autowired public ServerWatch(Db db,BackupConfig cfg,ServerHealth health,BackupDestinations destinations,BackupAlerts.Sink alerts){
  this.db=db;this.cfg=cfg;this.health=health;this.destinations=destinations;this.alerts=alerts;
 }

 @Scheduled(initialDelayString="${medicuria.reliability.watch.initial-delay-ms:180000}",fixedDelayString="${medicuria.reliability.watch.check-ms:300000}")
 public void tick(){
  try{run();}catch(RuntimeException e){log.warn("server watch failed: {}",e.getMessage());}
 }

 /** One pass. Returns the number of notices sent. */
 int run(){
  var scopes=cfg.autoScopes();
  if(scopes.isEmpty())return 0;
  List<Finding> shared=services(health.probes.stream().map(health::probe).toList().stream().map(java.util.concurrent.CompletableFuture::join).toList());
  Map<String,Object> host=health.host();
  Instant certificate=health.certificateEnd().join(),now=db.clock.instant();
  int sent=0;
  for(var s:scopes){
   Actor watcher=new Actor(WATCHER,s.cell(),s.facility(),Set.of(Perm.BACKUP_READ,Perm.HEALTH_READ));
   Map<String,Object> settings=db.scoped(watcher,()->FacilitySettings.current(db));
   if(FacilitySettings.number(settings,"server_watch_enabled")!=1)continue;
   List<Finding> found=new ArrayList<>(shared);
   found.addAll(disks(host,FacilitySettings.number(settings,"disk_warn_free_pct")));
   found.addAll(certificate(certificate,now,FacilitySettings.number(settings,"certificate_warn_days")));
   found.addAll(connections(watcher,FacilitySettings.number(settings,"saturation_warn_pct")));
   if(FacilitySettings.number(settings,"backup_auto_enabled")==1)found.addAll(lateBackups(watcher,now,FacilitySettings.number(settings,"backup_full_interval_hours")));
   found.addAll(nightly(newestNightlySet(),now,FacilitySettings.number(settings,"nightly_backup_max_age_hours")));
   Map<String,String> server=serverStatus();
   if(FacilitySettings.number(settings,"nightly_backup_max_age_hours")!=0)found.addAll(outsideCopy(server.get("outside-copy")));
   found.addAll(publicCertificate(server.get("public-certificate-ends"),now,FacilitySettings.number(settings,"certificate_warn_days")));
   sent+=tell(s.facility(),found,LocalDate.ofInstant(now,ZoneOffset.UTC));
  }
  return sent;
 }

 /** Sends each finding at most once a day. */
 int tell(UUID facility,List<Finding> found,LocalDate day){
  int sent=0;
  for(Finding f:found){
   String key=facility+"|"+f.key();
   if(day.equals(told.get(key)))continue;
   log.warn("server watch: {}",f.title());
   // Remembered only when it was delivered; otherwise the next pass tries again with the same command id, which M37 takes once.
   if(alerts.send(facility,UUID.nameUUIDFromBytes(("server-watch|"+key+"|"+day).getBytes(StandardCharsets.UTF_8)),f.title(),"server-watch:"+f.key())){told.put(key,day);sent++;}
  }
  return sent;
 }

 /** What stops for the hospital when one of the workers without a page stops: its name alone tells the reader nothing. */
 private static final Map<String,String> WORKERS=Map.of(
  "m07-nutrition-delivery","Diet orders no longer reach the kitchen: call the kitchen / Les régimes n'arrivent plus à la cuisine : appelez la cuisine",
  "m13-feed-relay","Prescriptions no longer reach the pharmacy: call the pharmacy / Les ordonnances n'arrivent plus à la pharmacie : appelez la pharmacie",
  "clinical-peer-tokens","The services will soon refuse each other: their keys are no longer renewed / Les services vont se refuser entre eux : leurs clés ne sont plus renouvelées",
  "m37-roster-token","Messages will soon miss the staff on duty: a key is no longer renewed / Les messages n'atteindront plus le personnel de garde : une clé n'est plus renouvelée",
  "audit-relay","The activity log receives nothing new / Le journal d'activité ne reçoit plus rien",
  "analytics-feed","The reports receive no new figures / Les rapports ne reçoivent plus de chiffres");
 /** A service counts as stopped after two passes without an answer, and only when it answered before: a service this hospital does not run is no fault. */
 List<Finding> services(List<Map<String,Object>> probes){
  Set<String> down=new TreeSet<>();
  for(var p:probes){String name=(String)p.get("name");if(Boolean.TRUE.equals(p.get("up")))seenUp.add(name);else down.add(name);}
  List<Finding> out=new ArrayList<>();
  for(String name:down)if(seenUp.contains(name)&&downBefore.contains(name))out.add(new Finding("service-"+name,WORKERS.getOrDefault(name,"The service "+name+" does not answer / Le service "+name+" ne répond pas")));
  downBefore=Set.copyOf(down);
  return out;
 }

 /** Findings for disks with less free space than the limit. */
 @SuppressWarnings("unchecked")
 static List<Finding> disks(Map<String,Object> host,long warnFreePct){
  List<Finding> out=new ArrayList<>();
  for(var d:(List<Map<String,Object>>)host.getOrDefault("disks",List.of())){
   if(!(d.get("totalBytes") instanceof Long total)||!(d.get("freeBytes") instanceof Long free)||total<=0)continue;
   if(free*100.0/total<warnFreePct)out.add(new Finding("disk-"+d.get("name"),"backups".equals(d.get("name"))
    ?"Less than "+warnFreePct+" % is free on the backup disk / Moins de "+warnFreePct+" % libres sur le disque des sauvegardes"
    :"Less than "+warnFreePct+" % is free on the server disk / Moins de "+warnFreePct+" % libres sur le disque du serveur"));
  }
  return out;
 }

 static List<Finding> certificate(Instant ends,Instant now,long warnDays){
  if(ends==null||ends.isAfter(now.plus(Duration.ofDays(warnDays))))return List.of();
  return List.of(new Finding("certificate","The server certificate ends on "+LocalDate.ofInstant(ends,ZoneOffset.UTC)+"; sign-in stops then / Le certificat du serveur prend fin à cette date ; la connexion s'arrêtera"));
 }

 /** A finding when too many of the database connections are in use. */
 private List<Finding> connections(Actor a,long warnPct){
  var r=db.scoped(a,()->db.rows("SELECT (SELECT count(*) FROM pg_stat_activity) AS used,current_setting('max_connections')::int AS most").getFirst());
  long used=((Number)r.get("used")).longValue(),most=((Number)r.get("most")).longValue();
  return used*100<most*warnPct?List.of():List.of(new Finding("connections","More than "+warnPct+" % of the database connections are in use / Plus de "+warnPct+" % des connexions à la base sont utilisées"));
 }

 /** The service's own automatic backups: one interval and six hours without a good one is late. */
 private List<Finding> lateBackups(Actor a,Instant now,long intervalHours){
  Map<String,Instant> good=new HashMap<>();
  for(var r:db.scoped(a,()->db.rows("SELECT database_ref,max(finished_at) AS last_good FROM medicuria_reliability.backups WHERE kind='FULL' AND status<>'VERIFICATION_FAILED' GROUP BY database_ref")))
   good.put((String)r.get("databaseRef"),Instant.parse((String)r.get("lastGood")));
  Instant limit=now.minus(Duration.ofHours(intervalHours+6));
  long late=0;
  // A target without any backup yet is not counted: a new one gets its first within the hour, and a failing one has its own notice.
  for(String t:cfg.names()){Instant last=good.get("target/"+t);if(last!=null&&last.isBefore(limit))late++;}
  return late==0?List.of():List.of(new Finding("backup-late","Automatic backups are late: none for more than "+(intervalHours+6)+" hours / Sauvegardes automatiques en retard : aucune depuis plus de "+(intervalHours+6)+" heures"));
 }

 /** Newest checksum file of backup-nightly.sh in the backup folder; EPOCH when there is none, null when the folder cannot be read. */
 Instant newestNightlySet(){
  Instant newest=null;
  for(var d:destinations.destinations){
   if(!"LOCAL_DISK".equals(d.kind()))continue;
   Path dir=BackupDestinations.root(d);
   if(!Files.isDirectory(dir)||!Files.isReadable(dir))continue;
   if(newest==null)newest=Instant.EPOCH;
   try(var files=Files.newDirectoryStream(dir,"medicuria-*.sha256")){
    for(Path f:files){Instant at=Files.getLastModifiedTime(f).toInstant();if(at.isAfter(newest))newest=at;}
   }catch(IOException|DirectoryIteratorException e){return null;}
  }
  return newest;
 }
 /** A finding when there is no new nightly backup within the allowed hours. Zero hours switches this off. */
 static List<Finding> nightly(Instant newest,Instant now,long maxAgeHours){
  if(maxAgeHours==0||newest==null||newest.isAfter(now.minus(Duration.ofHours(maxAgeHours))))return List.of();
  return List.of(new Finding("nightly-set",newest.equals(Instant.EPOCH)
   ?"No nightly backup was found on the server / Aucune sauvegarde de nuit trouvée sur le serveur"
   :"No new nightly backup for more than "+maxAgeHours+" hours / Aucune nouvelle sauvegarde de nuit depuis plus de "+maxAgeHours+" heures"));
 }

 /** What backup-nightly.sh wrote down about things only the server itself can see. Empty when it never ran or the folder cannot be read. */
 Map<String,String> serverStatus(){
  Map<String,String> out=new HashMap<>();
  for(var d:destinations.destinations){
   if(!"LOCAL_DISK".equals(d.kind()))continue;
   Path file=BackupDestinations.root(d).resolve("medicuria-server.status");
   if(!Files.isReadable(file))continue;
   try{for(String line:Files.readAllLines(file,StandardCharsets.UTF_8)){int at=line.indexOf('=');if(at>0)out.put(line.substring(0,at),line.substring(at+1).strip());}}
   catch(IOException e){log.warn("server status not read: {}",e.getMessage());}
  }
  return out;
 }
 /** The nightly set is good but did not leave the server: the set's own age cannot show that. NOT_WANTED is the hospital's written choice. */
 static List<Finding> outsideCopy(String state){
  if("FAILED".equals(state))return List.of(new Finding("outside-copy","The backup copy outside the server failed; see the backup log / La copie de sauvegarde hors du serveur a échoué ; voir le journal des sauvegardes"));
  if("NONE".equals(state))return List.of(new Finding("outside-copy","No backup leaves this server; name a second place / Aucune sauvegarde ne quitte ce serveur ; indiquez un second emplacement"));
  return List.of();
 }
 /** The certificate of the address staff open; a proxy in front of the stack may hold one of its own. */
 static List<Finding> publicCertificate(String ends,Instant now,long warnDays){
  Instant end;
  try{end=ends==null?null:Instant.parse(ends);}catch(java.time.format.DateTimeParseException e){return List.of();}
  if(end==null||end.isAfter(now.plus(Duration.ofDays(warnDays))))return List.of();
  return List.of(new Finding("public-certificate","The certificate of the web address ends on "+LocalDate.ofInstant(end,ZoneOffset.UTC)+"; renew it / Le certificat de l'adresse web prend fin à cette date ; renouvelez-le"));
 }
}
