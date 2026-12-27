package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.LogicalBackupService.CreateRequest;
import org.medicuria.reliability.domain.Domain.*;

/**
 * A backup started by hand, taken by the server in the background: the request is written down and answered at once, and a worker takes the
 * waiting ones one after another. The run says how far it is: WAITING, RUNNING, DONE (with its backup) or FAILED (with the reason).
 * One run at a time for each database, held by a unique index. While a run works, its worker holds a lock on a database session of its own; the
 * lock ends with the process, so a RUNNING run whose lock is free was cut off by a restart and is closed. The backup itself is the same one as
 * always ({@link LogicalBackupService#create}), recorded by the person who asked for it.
 */
@Service
public class BackupRuns {
 /** background true: answer at once with the run. Left out: the backup is taken before the answer, as older callers expect. */
 public record RunRequest(String target,String keyRef,Boolean background){}
 private record Scope(UUID cell,UUID facility){}
 static final UUID WORKER=UUID.nameUUIDFromBytes("medicuria:m40:backup-runs".getBytes(StandardCharsets.UTF_8));
 private static final String RUN="SELECT id,target,status,requested_by,backup_id,failure,version,requested_at,started_at,finished_at FROM medicuria_reliability.backup_runs";
 private static final Logger log=LoggerFactory.getLogger(BackupRuns.class);
 private final Db db;private final LogicalBackupService logical;private final BackupConfig cfg;private final AutoBackup auto;
 /** Hospitals that asked for a run since this service started; row-level security hides the others, so those with automatic backups are always looked at too. */
 private final Set<Scope> asked=ConcurrentHashMap.newKeySet();
 public BackupRuns(Db db,LogicalBackupService logical,BackupConfig cfg,AutoBackup auto){this.db=db;this.logical=logical;this.cfg=cfg;this.auto=auto;}

 /** Starts a backup of one database. The same command id gives the same run again; another one is refused while a run of that database is not finished. */
 public Reply start(Actor a,UUID cmd,RunRequest r){
  a.require(Perm.BACKUP_CREATE);
  if(!Boolean.TRUE.equals(r.background()))return logical.create(a,cmd,new CreateRequest(r.target(),r.keyRef()));
  if(r.target()==null)throw new Violation("invalid_backup");
  cfg.target(r.target());cfg.encryptionKey(a.facility(),r.keyRef());       // refused now rather than as a failed run later
  asked.add(new Scope(a.cell(),a.facility()));
  return db.command(a,cmd,"BACKUP_RUN",r,()->{
   UUID id=UUID.randomUUID();
   int made=db.jdbc.update("INSERT INTO medicuria_reliability.backup_runs(id,cell_id,facility_id,target,key_ref,status,requested_by,version) VALUES (?,?,?,?,?,'WAITING',?,1) "+
    "ON CONFLICT (cell_id,facility_id,target) WHERE status IN ('WAITING','RUNNING') DO NOTHING",id,a.cell(),a.facility(),r.target(),r.keyRef(),a.id());
   if(made==0)throw new Violation("backup_already_running");
   db.audit(a,cmd,"BACKUP_RUN",id,"REQUEST",null,"WAITING",1,m("target",r.target()));
   return new Reply(201,view(id));
  });
 }
 /** One run with its state. */
 public Map<String,Object> get(Actor a,UUID id){
  a.require(Perm.BACKUP_READ);
  return db.scoped(a,()->view(id));
 }
 private Map<String,Object> view(UUID id){return worded(db.one(RUN+" WHERE id=?",id));}
 /** The newest run of every database. Call inside a scoped transaction. */
 static List<Map<String,Object>> newest(Db db){
  return db.rows(RUN.replace("SELECT ","SELECT DISTINCT ON (target) ")+" ORDER BY target,requested_at DESC,id").stream().map(BackupRuns::worded).toList();
 }
 private static Map<String,Object> worded(Map<String,Object> run){
  Map<String,Object> out=new LinkedHashMap<>(run);
  String[] why=run.get("failure")==null?new String[]{null,null}:words((String)run.get("failure"));
  out.put("reasonEn",why[0]);out.put("reasonFr",why[1]);
  return out;
 }
 /** Why a run failed, in the words of the reader. */
 static String[] words(String failure){
  return switch(failure){
   case "interrupted"->new String[]{"The server restarted before the backup was finished. Start it again.","Le serveur a redémarré avant la fin de la sauvegarde. Relancez-la."};
   case "backup_key_unavailable"->new String[]{"The encryption key is missing.","La clé de chiffrement est absente."};
   case "backup_credentials_unavailable","backup_reader_not_restricted"->new String[]{"The account that reads the data for backups is missing or not allowed.","Le compte qui lit les données pour les sauvegardes est absent ou non autorisé."};
   case "backup_storage_unavailable"->new String[]{"The place where backups are kept is not available.","L’emplacement des sauvegardes n’est pas disponible."};
   case "backup_target_unknown"->new String[]{"This part is no longer set to be backed up.","Cette partie n’est plus prévue à la sauvegarde."};
   default->new String[]{"The backup could not be written. Check the free space and that the database answers, then start it again.","La sauvegarde n’a pas pu être écrite. Vérifiez l’espace libre et que la base de données répond, puis relancez-la."};
  };
 }

 @Scheduled(initialDelayString="${medicuria.reliability.backup.runs-initial-delay-ms:15000}",fixedDelayString="${medicuria.reliability.backup.runs-check-ms:5000}")
 public void tick(){
  try{work();}catch(RuntimeException e){log.warn("backup runs check failed: {}",e.getMessage());}
 }
 /** One pass: closes the runs a restart cut off, then takes the waiting ones, oldest first. Returns the number of runs brought to an end. */
 int work(){
  Set<Scope> scopes=new LinkedHashSet<>(asked);
  try{for(var s:cfg.autoScopes())scopes.add(new Scope(s.cell(),s.facility()));}
  catch(IllegalStateException e){log.warn("the list of hospitals with automatic backups cannot be read: {}",e.getMessage());}
  int ended=0;
  for(Scope s:scopes){
   Actor worker=new Actor(WORKER,s.cell(),s.facility(),Set.of(Perm.BACKUP_CREATE,Perm.BACKUP_READ));
   for(var run:db.scoped(worker,()->db.rows("SELECT id,target,key_ref,status,requested_by,version FROM medicuria_reliability.backup_runs WHERE status IN ('WAITING','RUNNING') ORDER BY (status='WAITING'),requested_at,id"))){
    try{if(one(s,worker,run))ended++;}
    catch(SQLException|RuntimeException e){log.warn("backup run {} not worked on, tried again: {}",run.get("id"),e.getMessage());}
   }
  }
  return ended;
 }
 /** Works on one run under its lock. False when another worker has it. */
 private boolean one(Scope s,Actor worker,Map<String,Object> run)throws SQLException{
  UUID id=(UUID)run.get("id");String target=(String)run.get("target");long version=((Number)run.get("version")).longValue();
  Connection lock=lock("m40-backup-run|"+s.facility()+"|"+target);
  if(lock==null)return false;
  try{
   if("RUNNING".equals(run.get("status")))return closeCutOff(worker,id,target,version);
   boolean mine=db.scoped(worker,()->{
    if(db.jdbc.update("UPDATE medicuria_reliability.backup_runs SET status='RUNNING',started_at=clock_timestamp(),version=version+1 WHERE id=? AND version=? AND status='WAITING'",id,version)==0)return false;
    db.audit(worker,id,"BACKUP_RUN",id,"START","WAITING","RUNNING",version+1,m("target",target));return true;
   });
   if(!mine)return false;
   UUID backup;
   try{
    Actor person=new Actor((UUID)run.get("requestedBy"),s.cell(),s.facility(),Set.of(Perm.BACKUP_CREATE,Perm.BACKUP_READ));
    // The run's id is the command of the backup: the archive and the catalogue entry can be found again after a restart.
    Reply made=logical.create(person,id,new CreateRequest(target,(String)run.get("keyRef")));
    backup=UUID.fromString(String.valueOf(((Map<?,?>)made.body()).get("id")));
   }catch(RuntimeException e){
    // The cause says what to repair (no free place, wrong password, full disk); the message alone is only "backup_failed".
    log.warn("backup of {} started by hand failed: {}, {}",target,e.getMessage(),e.getCause()==null?"no further cause":e.getCause().toString());
    return end(worker,id,target,version+1,null,e instanceof Violation v?v.code():"backup_failed");
   }
   boolean ended=end(worker,id,target,version+1,backup,null);
   try{auto.checkIfWanted(s.cell(),s.facility(),target);}catch(RuntimeException e){log.warn("backup of {} not checked yet: {}",target,e.getMessage());}
   return ended;
  }finally{unlock(lock);}
 }
 /** Its worker is gone. The backup may have been recorded just before: then the run is done, otherwise it failed. */
 private boolean closeCutOff(Actor worker,UUID id,String target,long version){
  UUID backup=db.scoped(worker,()->db.rows("SELECT id FROM medicuria_reliability.backups WHERE snapshot_id=?",target+"-"+id).stream().map(b->Optional.of((UUID)b.get("id"))).findFirst().orElse(Optional.empty())).orElse(null);
  return end(worker,id,target,version,backup,backup==null?"interrupted":null);
 }
 private boolean end(Actor worker,UUID id,String target,long version,UUID backup,String failure){
  String to=failure==null?"DONE":"FAILED";
  return db.scoped(worker,()->{
   if(db.jdbc.update("UPDATE medicuria_reliability.backup_runs SET status=?,backup_id=?,failure=?,finished_at=clock_timestamp(),version=version+1 WHERE id=? AND version=? AND status='RUNNING'",to,backup,failure,id,version)==0)return false;
   db.audit(worker,id,"BACKUP_RUN",id,failure==null?"FINISH":"FAIL","RUNNING",to,version+1,failure==null?m("target",target,"backupId",backup.toString()):m("target",target,"failure",failure));
   return true;
  });
 }
 /** A lock that lives as long as its own database session, or null when somebody else holds it. */
 private Connection lock(String name)throws SQLException{
  Connection c=Objects.requireNonNull(db.jdbc.getDataSource()).getConnection();
  boolean got=false;
  try(var q=c.prepareStatement("SELECT pg_try_advisory_lock(hashtextextended(?,40))")){
   q.setString(1,name);
   try(var r=q.executeQuery()){r.next();got=r.getBoolean(1);}
  }finally{if(!got)c.close();}
  return got?c:null;
 }
 private static void unlock(Connection c){
  try(c;var s=c.createStatement()){s.execute("SELECT pg_advisory_unlock_all()");}
  catch(SQLException e){log.warn("backup run lock not released by hand, it ends with its session: {}",e.getMessage());}
 }
}
