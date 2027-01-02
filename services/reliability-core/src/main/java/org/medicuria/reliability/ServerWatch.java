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
 * Tells the administrator before the server stops, without anybody looking at the Health screen: a service that no longer answers, many failures in
 * the services, a memory that is full, a disk that fills up, database connections that run out, a certificate near its end, a backup that is late, failed or cannot be seen, and a copy that is not made. One notice per subject and day, through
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
  try{run();}catch(RuntimeException e){log.warn("server watch failed: {}",FailureWords.of(e));}
 }

 /** One pass. Returns the number of notices sent. */
 int run(){
  var scopes=cfg.autoScopes();
  if(scopes.isEmpty())return 0;
  List<Finding> shared=services(health.probes.stream().map(health::probe).toList().stream().map(java.util.concurrent.CompletableFuture::join).toList());
  Map<String,Object> host=health.host();
  ServerErrors.Seen errors=destinations.serverErrors();
  Instant certificate=health.certificateEnd().join(),now=db.clock.instant();
  int sent=0;
  Boolean memoryFull=null;
  for(var s:scopes){
   Actor watcher=new Actor(WATCHER,s.cell(),s.facility(),Set.of(Perm.BACKUP_READ,Perm.HEALTH_READ));
   Map<String,Object> settings=db.scoped(watcher,()->FacilitySettings.current(db));
   if(FacilitySettings.number(settings,"server_watch_enabled")!=1)continue;
   List<Finding> found=new ArrayList<>(shared);
   if(memoryFull==null)memoryFull=memoryFull(host,FacilitySettings.number(settings,"memory_warn_pct"));
   found.addAll(disks(host,FacilitySettings.number(settings,"disk_warn_free_pct")));
   if(memoryFull)found.add(new Finding("memory","The memory of the server is almost full; the platform becomes slow or a service stops / La mémoire du serveur est presque pleine ; la plateforme ralentit ou un service s'arrête"));
   found.addAll(failures(errors,now,FacilitySettings.number(settings,"errors_warn_per_hour")));
   found.addAll(certificate(certificate,now,FacilitySettings.number(settings,"certificate_warn_days")));
   found.addAll(connections(watcher,FacilitySettings.number(settings,"saturation_warn_pct")));
   if(FacilitySettings.number(settings,"backup_auto_enabled")==1)found.addAll(lateBackups(watcher,now,FacilitySettings.number(settings,"backup_full_interval_hours"),FacilitySettings.number(settings,"backup_late_after_hours")));
   found.addAll(copies(watcher));
   Map<String,String> server=serverStatus();
   long maxAge=FacilitySettings.number(settings,"nightly_backup_max_age_hours");
   if(maxAge!=0&&destinations.looksForNightly()){
    found.addAll(nightly(newestNightlySet(),now,maxAge));
    found.addAll(lastNight(server.get("last-result")));
    found.addAll(outsideCopy(server.get("outside-copy")));
   }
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

 private boolean memoryHigh;
 /** True at the second look in a row above the limit: one busy minute is no fault. Memory that cannot be read is none either. */
 boolean memoryFull(Map<String,Object> host,long warnPct){
  boolean before=memoryHigh;
  memoryHigh=host.get("memoryTotalBytes") instanceof Long total&&host.get("memoryAvailableBytes") instanceof Long free&&total>0&&(total-free)*100.0/total>=warnPct;
  return before&&memoryHigh;
 }
 /** Many failures of the services within one hour, or the watch on the server that counts them has stopped. Zero switches the first one off. */
 static List<Finding> failures(ServerErrors.Seen seen,Instant now,long limit){
  if(seen==null)return List.of();
  if(!ServerErrors.running(seen,now))return List.of(new Finding("error-watch","Failures of the services are no longer counted: the watch on the server stopped / Les pannes des services ne sont plus comptées : la surveillance du serveur s'est arrêtée"));
  long n=seen.since(now.minus(Duration.ofHours(1)));
  return limit==0||n<limit?List.of():List.of(new Finding("errors",n+" failures in the services within an hour; see Server and services / "+n+" pannes dans les services en une heure ; voir Serveur et services"));
 }

 static List<Finding> certificate(Instant ends,Instant now,long warnDays){
  if(ends==null||ends.isAfter(now.plus(Duration.ofDays(warnDays))))return List.of();
  return List.of(new Finding("certificate","The server certificate ends on "+LocalDate.ofInstant(ends,ZoneOffset.UTC)+"; sign-in stops then / Le certificat du serveur prend fin à cette date ; la connexion s'arrêtera"));
 }

 /** A finding when too many of the database connections are in use. */
 private List<Finding> connections(Actor a,long warnPct){
  var r=db.scoped(a,()->db.rows("SELECT ("+ServerHealth.CONNECTIONS_IN_USE+") AS used,current_setting('max_connections')::int AS most").getFirst());
  long used=((Number)r.get("used")).longValue(),most=((Number)r.get("most")).longValue();
  return used*100<most*warnPct?List.of():List.of(new Finding("connections","More than "+warnPct+" % of the database connections are in use / Plus de "+warnPct+" % des connexions à la base sont utilisées"));
 }

 /** The service's own automatic backups: one interval and the hospital's extra hours (backup_late_after_hours) without a good one is late. */
 private List<Finding> lateBackups(Actor a,Instant now,long intervalHours,long graceHours){
  Map<String,Instant> good=new HashMap<>();
  for(var r:db.scoped(a,()->db.rows("SELECT database_ref,max(finished_at) AS last_good FROM medicuria_reliability.backups WHERE kind='FULL' AND status<>'VERIFICATION_FAILED' GROUP BY database_ref")))
   good.put((String)r.get("databaseRef"),Instant.parse((String)r.get("lastGood")));
  Instant limit=now.minus(Duration.ofHours(intervalHours+graceHours));
  long late=0;
  // A target without any backup yet is not counted: a new one gets its first within the hour, and a failing one has its own notice.
  for(String t:cfg.names()){Instant last=good.get("target/"+t);if(last!=null&&last.isBefore(limit))late++;}
  return late==0?List.of():List.of(new Finding("backup-late","Automatic backups are late: none for more than "+(intervalHours+graceHours)+" hours / Sauvegardes automatiques en retard : aucune depuis plus de "+(intervalHours+graceHours)+" heures"));
 }

 /** The places the hospital switched on for copies of the automatic backups: one that is not there, or that refuses a backup, was told to nobody. */
 List<Finding> copies(Actor a){
  List<Finding> out=new ArrayList<>();
  for(var r:db.scoped(a,()->db.rows("SELECT c.destination_key,EXISTS(SELECT 1 FROM medicuria_reliability.backup_copies f JOIN medicuria_reliability.backups b ON b.id=f.backup_id "+
    "WHERE f.destination_key=c.destination_key AND f.outcome='FAILED' AND b.status<>'VERIFICATION_FAILED' AND b.retention_until>now() AND NOT EXISTS(SELECT 1 FROM medicuria_reliability.backup_copies g WHERE g.backup_id=f.backup_id AND g.destination_key=f.destination_key "+
    "AND g.outcome IN ('COPIED','PRESENT'))) AS failed FROM medicuria_reliability.backup_destination_choices c WHERE c.enabled ORDER BY c.destination_key"))){
   String key=(String)r.get("destinationKey");
   var place=destinations.destinations.stream().filter(d->d.key().equals(key)).findFirst().orElse(null);
   out.addAll(copyPlace(key,place==null?"":place.kind(),place!=null&&BackupDestinations.connected(place),Boolean.TRUE.equals(r.get("failed"))));
  }
  return out;
 }
 static List<Finding> copyPlace(String key,String kind,boolean connected,boolean failed){
  if(connected&&!failed)return List.of();
  String[] where=switch(kind){case "LOCAL_DISK"->new String[]{"on the server disk","sur le disque du serveur"};case "NETWORK_SHARE"->new String[]{"on the hospital network","sur le réseau de l'hôpital"};
   case "OFFSITE"->new String[]{"outside the hospital","hors de l'hôpital"};default->new String[]{"chosen for copies","choisi pour les copies"};};
  return List.of(new Finding("copy-"+key,connected
   ?"A backup was not copied to the place "+where[0]+"; is it full? / Une sauvegarde n'a pas été copiée vers l'emplacement "+where[1]+" ; est-il plein ?"
   :"No backup is copied to the place "+where[0]+": not connected / Aucune copie vers l'emplacement "+where[1]+" : non connecté"));
 }

 /** Time of the newest nightly set; EPOCH when there is none, null when it cannot be seen. */
 Instant newestNightlySet(){var set=destinations.newestNightlySet();return set==null?null:set.at();}
 /** A finding when there is no new nightly backup within the allowed hours, or when it cannot be seen: then a failed one would stay unknown. Zero hours switches this off. */
 static List<Finding> nightly(Instant newest,Instant now,long maxAgeHours){
  if(maxAgeHours==0)return List.of();
  if(newest==null)return List.of(new Finding("nightly-unseen","The platform cannot see the nightly backup of the server; a failure would stay unknown / La plateforme ne voit pas la sauvegarde de nuit du serveur ; un échec resterait inconnu"));
  if(newest.isAfter(now.minus(Duration.ofHours(maxAgeHours))))return List.of();
  return List.of(new Finding("nightly-set",newest.equals(Instant.EPOCH)
   ?"No nightly backup was found on the server / Aucune sauvegarde de nuit trouvée sur le serveur"
   :"No new nightly backup for more than "+maxAgeHours+" hours / Aucune nouvelle sauvegarde de nuit depuis plus de "+maxAgeHours+" heures"));
 }

 /** The last run of the nightly backup failed: told the same morning, not only when the newest good set is too old. */
 static List<Finding> lastNight(String result){
  return "FAILED".equals(result)?List.of(new Finding("nightly-failed","The last nightly backup of the server failed; see the backup log / La dernière sauvegarde de nuit du serveur a échoué ; voir le journal des sauvegardes")):List.of();
 }

 Map<String,String> serverStatus(){return destinations.serverStatus();}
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
