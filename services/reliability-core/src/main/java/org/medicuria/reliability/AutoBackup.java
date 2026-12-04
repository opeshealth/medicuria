package org.medicuria.reliability;

import java.nio.charset.StandardCharsets;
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

/**
 * Backups that do not wait for a person. For every facility named in the deployment's {@code auto-scopes} secret file, each configured target
 * gets a full encrypted backup whenever the facility's interval has passed, and the archive is then checked from the file itself (present,
 * digest, key, every table checksum, restore target ready). The hospital turns either step on or off, and sets the interval and retention, in
 * its facility settings. Two fixed system identities do the work so the catalogue keeps its rule that a backup is never verified by whoever
 * took it, and every run is audited under them. Nothing here restores over live data.
 */
@Component
public class AutoBackup {
 static final UUID RECORDER=id("medicuria:m40:automatic-backup"),VERIFIER=id("medicuria:m40:automatic-verification");
 static final Duration RETRY=Duration.ofMinutes(15);
 private static final Logger log=LoggerFactory.getLogger(AutoBackup.class);
 private final Db db;private final LogicalBackupService backups;private final BackupConfig cfg;
 private final Map<String,Instant> failed=new ConcurrentHashMap<>();
 public AutoBackup(Db db,LogicalBackupService backups,BackupConfig cfg){this.db=db;this.backups=backups;this.cfg=cfg;}
 private static UUID id(String s){return UUID.nameUUIDFromBytes(s.getBytes(StandardCharsets.UTF_8));}

 @Scheduled(initialDelayString="${medicuria.reliability.backup.auto-initial-delay-ms:60000}",fixedDelayString="${medicuria.reliability.backup.auto-check-ms:60000}")
 public void tick(){
  try{run();}catch(RuntimeException e){log.warn("automatic backup check failed: {}",e.getMessage());}
 }
 /** One pass over every facility and target. Returns the number of backups taken. A failing target is retried after {@link #RETRY}, and never stops the others. */
 public int run(){
  int taken=0;
  for(AutoScope s:cfg.autoScopes()){
   Actor recorder=new Actor(RECORDER,s.cell(),s.facility(),Set.of(Perm.BACKUP_CREATE,Perm.BACKUP_READ));
   Actor verifier=new Actor(VERIFIER,s.cell(),s.facility(),Set.of(Perm.BACKUP_VERIFY,Perm.BACKUP_READ));
   Map<String,Object> settings=db.scoped(recorder,()->FacilitySettings.current(db));
   if(FacilitySettings.number(settings,"backup_auto_enabled")!=1)continue;
   Duration interval=Duration.ofHours(FacilitySettings.number(settings,"backup_full_interval_hours"));
   boolean verify=FacilitySettings.number(settings,"backup_auto_verify")==1;
   for(String target:cfg.names()){
    String key=s.facility()+"|"+target,ref="target/"+target;
    Instant now=db.clock.instant(),failure=failed.get(key);
    if(failure!=null&&now.isBefore(failure.plus(RETRY)))continue;
    try{
     Map<String,Object> last=db.scoped(recorder,()->db.rows("SELECT max(finished_at) FILTER (WHERE status<>'VERIFICATION_FAILED') AS last_good,max(finished_at) AS last_taken "+
      "FROM medicuria_reliability.backups WHERE kind='FULL' AND database_ref=?",ref).getFirst());
     Object good=last.get("lastGood"),any=last.get("lastTaken");
     boolean due=good==null||!Instant.parse((String)good).plus(interval).isAfter(now);
     // A backup that failed its checks is not repeated every minute: the next attempt waits like any other failure.
     boolean settled=any==null||!Instant.parse((String)any).plus(RETRY).isAfter(now)||any.equals(good);
     if(due&&settled){
      // The command is named after the last backup, so two instances of this service checking at once take one backup, not two.
      backups.create(recorder,id("auto-backup|"+key+"|"+any),new CreateRequest(target,s.keyRef()));
      taken++;
     }
     if(verify)for(Map<String,Object> b:db.scoped(recorder,()->db.rows("SELECT id FROM medicuria_reliability.backups WHERE status='RECORDED' AND recorded_by=? AND database_ref=?",RECORDER,ref)))
      backups.verifyArtifact(verifier,id("auto-verify|"+b.get("id")),UUID.fromString(String.valueOf(b.get("id"))),new ArtifactVerification("automatic verification of the archive"));
     failed.remove(key);
    }catch(RuntimeException e){
     failed.put(key,now);
     log.warn("automatic backup of {} failed, next attempt in {} minutes: {}",target,RETRY.toMinutes(),e.getMessage());
    }
   }
  }
  return taken;
 }
}
