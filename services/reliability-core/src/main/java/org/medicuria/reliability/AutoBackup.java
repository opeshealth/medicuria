package org.medicuria.reliability;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.medicuria.reliability.BackupConfig.AutoScope;
import org.medicuria.reliability.LogicalBackupService.ArtifactVerification;
import org.medicuria.reliability.LogicalBackupService.CreateRequest;
import org.medicuria.reliability.domain.Domain.Actor;
import org.medicuria.reliability.domain.Domain.Perm;
import org.medicuria.reliability.domain.Domain.Violation;

/**
 * Backups that do not wait for a person. For every facility named in the deployment's {@code auto-scopes} secret file, each configured target
 * gets a full encrypted backup whenever the facility's interval has passed (from a day on: at its backup time), and the archive is then checked from the file itself (present,
 * digest, key, every table checksum, restore target ready). The hospital turns either step on or off, and sets the interval, the time and the retention, in
 * its facility settings. Two fixed system identities do the work so the catalogue keeps its rule that a backup is never verified by whoever
 * took it, and every run is audited under them. Nothing here restores over live data.
 */
@Component
public class AutoBackup {
 static final UUID RECORDER=id("medicuria:m40:automatic-backup"),VERIFIER=id("medicuria:m40:automatic-verification");
 private static final Logger log=LoggerFactory.getLogger(AutoBackup.class);
 private final Db db;private final LogicalBackupService backups;private final BackupConfig cfg;private final BackupAlerts.Sink alerts;
 private final Map<String,Instant> failed=new ConcurrentHashMap<>();
 @org.springframework.beans.factory.annotation.Autowired
 public AutoBackup(Db db,LogicalBackupService backups,BackupConfig cfg,BackupAlerts.Sink alerts){this.db=db;this.backups=backups;this.cfg=cfg;this.alerts=alerts;}
 private BackupDestinations destinations;
 static final UUID COPIER=id("medicuria:m40:automatic-copy");
 /** Copies to the facility's chosen backup destinations after each pass; absent in tests that do not wire it. */
 @org.springframework.beans.factory.annotation.Autowired(required=false) void destinations(BackupDestinations d){this.destinations=d;}
 public AutoBackup(Db db,LogicalBackupService backups,BackupConfig cfg){this(db,backups,cfg,(f,c,t,r)->false);}
 private static UUID id(String s){return UUID.nameUUIDFromBytes(s.getBytes(StandardCharsets.UTF_8));}

 @Scheduled(initialDelayString="${medicuria.reliability.backup.auto-initial-delay-ms:60000}",fixedDelayString="${medicuria.reliability.backup.auto-check-ms:60000}")
 public void tick(){
  try{run();}catch(RuntimeException e){log.warn("automatic backup check failed: {}",FailureWords.of(e));}
 }
 /** One pass over every facility and target. Returns the number of backups taken. A failing target is retried after the hospital's wait (backup_retry_minutes), and never stops the others. */
 public int run(){
  int taken=0;
  for(AutoScope s:cfg.autoScopes()){
   Actor recorder=new Actor(RECORDER,s.cell(),s.facility(),Set.of(Perm.BACKUP_CREATE,Perm.BACKUP_READ));
   Map<String,Object> settings=db.scoped(recorder,()->FacilitySettings.current(db));
   boolean verify=FacilitySettings.number(settings,"backup_auto_verify")==1;
   Duration retry=Duration.ofMinutes(FacilitySettings.number(settings,"backup_retry_minutes"));
   if(FacilitySettings.number(settings,"backup_auto_enabled")!=1){
    // No automatic backups, but the ones people start by hand are still checked.
    if(verify)for(String target:cfg.names())try{check(s.cell(),s.facility(),target);}catch(RuntimeException e){log.warn("backup of {} not checked: {}",target,FailureWords.of(e));}
    continue;
   }
   for(String target:cfg.names()){
    String key=s.facility()+"|"+target,ref="target/"+target;
    Instant now=db.clock.instant(),failure=failed.get(key);
    if(failure!=null&&now.isBefore(failure.plus(retry)))continue;
    try{
     Map<String,Object> last=db.scoped(recorder,()->db.rows("SELECT max(finished_at) FILTER (WHERE status<>'VERIFICATION_FAILED') AS last_good,max(finished_at) AS last_taken "+
      "FROM medicuria_reliability.backups WHERE kind='FULL' AND database_ref=?",ref).getFirst());
     Object good=last.get("lastGood"),any=last.get("lastTaken");
     boolean due=good==null||!LogicalBackupService.nextDue(Instant.parse((String)good),settings,cfg.zone).isAfter(now);
     // A backup that failed its checks is not repeated every minute: the next attempt waits like any other failure.
     boolean settled=any==null||!Instant.parse((String)any).plus(retry).isAfter(now)||any.equals(good);
     if(due&&settled){
      // The command is named after the last backup, so two instances of this service checking at once take one backup, not two.
      backups.create(recorder,id("auto-backup|"+key+"|"+any),new CreateRequest(target,s.keyRef()));
      taken++;
     }
     if(verify)check(s.cell(),s.facility(),target);
     prune(recorder,ref);
     failed.remove(key);
    }catch(RuntimeException e){
     failed.put(key,now);
     // One notice per target and day, however often the attempt is repeated.
     alerts.send(s.facility(),id("auto-backup-notice|failed|"+key+"|"+java.time.LocalDate.ofInstant(now,java.time.ZoneOffset.UTC)),"Automatic backup of "+target+" failed; it is retried every "+retry.toMinutes()+" minutes","backup-target:"+target);
     log.warn("automatic backup of {} failed, next attempt in {} minutes: {}",target,retry.toMinutes(),FailureWords.of(e));
    }
   }
   if(destinations!=null)destinations.autoCopy(new Actor(COPIER,s.cell(),s.facility(),Set.of(Perm.BACKUP_DESTINATION_MANAGE,Perm.BACKUP_READ)));
  }
  return taken;
 }
 /** Checks the waiting backups of one target when the hospital has automatic checking on. */
 void checkIfWanted(UUID cell,UUID facility,String target){
  Actor reader=new Actor(VERIFIER,cell,facility,Set.of(Perm.BACKUP_READ));
  if(FacilitySettings.number(db.scoped(reader,()->FacilitySettings.current(db)),"backup_auto_verify")==1)check(cell,facility,target);
 }
 /**
  * Checks every backup of a target this service took and nobody checked yet: the automatic ones and those started by hand. The checker is a system
  * identity of its own, so whoever took the backup never checks it. Backups recorded by another tool have no archive here and are left alone.
  */
 private void check(UUID cell,UUID facility,String target){
  Actor verifier=new Actor(VERIFIER,cell,facility,Set.of(Perm.BACKUP_VERIFY,Perm.BACKUP_READ));
  for(Map<String,Object> b:db.scoped(verifier,()->db.rows("SELECT id FROM medicuria_reliability.backups WHERE status='RECORDED' AND kind='FULL' AND database_ref=? "+
    "AND (recorded_by=? OR retention_until>?) AND starts_with(object_refs[1],?) ORDER BY finished_at","target/"+target,RECORDER,java.sql.Timestamp.from(db.clock.instant()),target+"-"+facility+"-"))){
   UUID backup=UUID.fromString(String.valueOf(b.get("id")));
   try{backups.verifyArtifact(verifier,id("auto-verify|"+backup),backup,new ArtifactVerification("automatic verification of the archive"));}
   catch(Violation e){if("invalid_transition".equals(e.code()))continue;throw e;}   // a person checked it in the meantime
   if(!db.scoped(verifier,()->db.rows("SELECT 1 AS failed FROM medicuria_reliability.backups WHERE id=? AND status='VERIFICATION_FAILED'",backup)).isEmpty())
    alerts.send(facility,id("auto-backup-notice|checks|"+backup),"Backup of "+target+" failed its checks and cannot be relied on","backup:"+backup);
  }
 }
 /**
  * Removes the archive files of automatic backups nobody can use any more, so the backup disk cannot fill: backups past the facility's
  * retention, and backups that failed their checks. The newest usable backup is always kept, also past its retention, and so is the newest
  * failed one, for whoever looks into the failure. Catalogue rows stay; backups a person recorded are never touched.
  */
 int prune(Actor recorder,String ref){
  Instant now=db.clock.instant();int removed=0;boolean keptGood=false,keptFailed=false;
  for(Map<String,Object> b:db.scoped(recorder,()->db.rows("SELECT id,object_refs,status,retention_until FROM medicuria_reliability.backups "+
    "WHERE kind='FULL' AND database_ref=? AND recorded_by=? ORDER BY finished_at DESC,created_at DESC",ref,RECORDER))){
   if("VERIFICATION_FAILED".equals(String.valueOf(b.get("status")).trim())){
    if(!keptFailed){keptFailed=true;continue;}
   }else{
    if(!keptGood){keptGood=true;continue;}
    if(!Instant.parse((String)b.get("retentionUntil")).isBefore(now))continue;
   }
   try{
    if(Files.deleteIfExists(cfg.archive(LogicalBackupService.fileOf(b)))){removed++;log.info("removed the archive of backup {} ({})",b.get("id"),b.get("status"));}
   }catch(IOException|RuntimeException e){log.warn("could not remove the archive of backup {}: {}",b.get("id"),FailureWords.of(e));}
  }
  return removed;
 }
}
