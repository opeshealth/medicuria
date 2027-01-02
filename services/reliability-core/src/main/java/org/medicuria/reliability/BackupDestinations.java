package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.io.IOException;
import java.nio.file.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.Actor;
import org.medicuria.reliability.domain.Domain.Perm;
import org.medicuria.reliability.domain.Domain.Violation;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/**
 * Where encrypted backup archives are copied besides the archive volume: a second local disk, a network share or an offsite folder.
 * The destinations are deployment configuration ({@code medicuria.reliability.backup.destinations}: key, kind, label, path); a facility only
 * chooses which are on. A destination is usable only when its folder exists and is writable: otherwise it shows as not connected and a copy
 * to it is refused (fail closed). A copy is written to a temporary file, moved into place, and its digest re-read and compared with the
 * catalogued digest before it counts. Archives stay encrypted; no key is ever copied. Every choice and every copy is audited.
 */
@Service
public class BackupDestinations {
 public record Destination(String key,String kind,String label,String path){}
 /** reason: 5 to 300 characters, compulsory to switch a place off, kept in the audit record. */
 public record Choice(Boolean enabled,String reason){}
 public record CopyRequest(String destination){}
 static final Set<String> KINDS=Set.of("LOCAL_DISK","NETWORK_SHARE","OFFSITE");
 final Db db;final BackupConfig cfg;final List<Destination> destinations;
 final Map<UUID,Instant> lastAuto=new ConcurrentHashMap<>();

 @org.springframework.beans.factory.annotation.Autowired
 public BackupDestinations(Db db,BackupConfig cfg,Environment env){
  this(db,cfg,Binder.get(env).bind("medicuria.reliability.backup.destinations",Bindable.listOf(Destination.class)).orElse(List.of()));
  String dir=env.getProperty("medicuria.reliability.backup.server-status-dir","");
  if(!dir.isBlank())statusDir=Path.of(dir);
 }
 /** The folder in which the server says how its own nightly backup ended. It holds nothing else, so the backup folder itself may stay closed. Null when not configured. */
 Path statusDir;
 public BackupDestinations(Db db,BackupConfig cfg,List<Destination> list){
  this.db=db;this.cfg=cfg;
  Set<String> keys=new HashSet<>();
  for(Destination d:list)if(d.key()==null||!d.key().matches("[a-z][a-z0-9_-]{1,39}")||!keys.add(d.key())||!KINDS.contains(d.kind())||d.path()==null||d.path().isBlank()||d.label()==null||d.label().isBlank())
   throw new IllegalStateException("backup_destination_invalid");
  this.destinations=List.copyOf(list);
 }

 Destination find(String key){return destinations.stream().filter(d->d.key().equals(key)).findFirst().orElseThrow(()->new Violation("backup_destination_unknown"));}
 static Path root(Destination d){return Path.of(d.path()).toAbsolutePath().normalize();}
 /** Connected means the folder exists and this service can write to it. */
 static boolean connected(Destination d){Path p=root(d);return Files.isDirectory(p)&&Files.isWritable(p);}

 /** Every configured destination with its live state, the facility's choice and the last copy; also the archive volume itself. */
 public Map<String,Object> list(Actor a){
  a.require(Perm.BACKUP_READ);
  return db.scoped(a,()->{
   Map<String,Map<String,Object>> choice=new HashMap<>();
   for(Map<String,Object> r:db.rows("SELECT destination_key,enabled,changed_by,changed_at,version FROM medicuria_reliability.backup_destination_choices"))choice.put((String)r.get("destinationKey"),r);
   Map<String,Map<String,Object>> last=new HashMap<>();
   for(Map<String,Object> r:db.rows("SELECT DISTINCT ON (destination_key) destination_key,outcome,detail,copied_at FROM medicuria_reliability.backup_copies ORDER BY destination_key,copied_at DESC"))last.put((String)r.get("destinationKey"),r);
   Map<String,Long> counts=new HashMap<>();
   for(Map<String,Object> r:db.rows("SELECT destination_key,count(DISTINCT backup_id) AS n FROM medicuria_reliability.backup_copies WHERE outcome IN ('COPIED','PRESENT') GROUP BY destination_key"))counts.put((String)r.get("destinationKey"),((Number)r.get("n")).longValue());
   FileStore archiveStore=store(cfg.archiveDir);
   List<Map<String,Object>> out=new ArrayList<>();
   for(Destination d:destinations){
    boolean on=connected(d);FileStore fs=on?store(root(d)):null;
    Map<String,Object> c=choice.get(d.key());
    Map<String,Object> row=m("key",d.key(),"kind",d.kind(),"label",d.label(),"path",d.path(),"connected",on,
     "enabled",c!=null&&Boolean.TRUE.equals(c.get("enabled")),"version",c==null?0:c.get("version"),"changedAt",c==null?null:c.get("changedAt"),
     "sameDiskAsArchive",fs!=null&&archiveStore!=null&&fs.equals(archiveStore),"backupsHeld",counts.getOrDefault(d.key(),0L),
     "lastCopy",last.get(d.key()));
    space(row,fs);
    out.add(row);
   }
   Map<String,Object> archive=m("path",cfg.archiveDir==null?null:cfg.archiveDir.toString(),"connected",cfg.archiveDir!=null&&Files.isDirectory(cfg.archiveDir));
   space(archive,archiveStore);
   Object lastBackup=db.rows("SELECT max(finished_at) AS last FROM medicuria_reliability.backups").getFirst().get("last");
   long held=((Number)db.rows("SELECT count(*) AS n FROM medicuria_reliability.backups WHERE status<>'VERIFICATION_FAILED' AND retention_until>now()").getFirst().get("n")).longValue();
   archive.put("lastBackupAt",lastBackup);archive.put("backupsHeld",held);
   return m("archive",archive,"destinations",out,"nightly",nightly());
  });
 }

 /** The newest set of backup-nightly.sh, the backup the server makes of itself: its name without identifiers and when it was finished. */
 record NightlySet(String name,Instant at){}
 /**
  * The newest complete set of backup-nightly.sh, from its status file or from the checksum files in the backup folder, whichever knows the newer one;
  * at EPOCH when there is none, null when neither can be read.
  */
 NightlySet newestNightlySet(){
  NightlySet seen=nightlySetInFolder();
  Map<String,String> s=serverStatus();
  if(!s.containsKey("last-result"))return seen;
  Instant at=time(s.get("last-good"));String name=s.get("last-good-set");
  NightlySet said=at==null||name==null||!name.matches("medicuria-[0-9]{8}T[0-9]{6}Z")?new NightlySet(null,Instant.EPOCH):new NightlySet(name,at);
  return seen==null||said.at().isAfter(seen.at())?said:seen;
 }
 static Instant time(String s){try{return s==null?null:Instant.parse(s);}catch(java.time.format.DateTimeParseException e){return null;}}
 /** False when this installation names no folder in which a nightly backup of the server could be seen. */
 boolean looksForNightly(){return statusDir!=null||destinations.stream().anyMatch(d->"LOCAL_DISK".equals(d.kind()));}
 private NightlySet nightlySetInFolder(){
  NightlySet newest=null;
  for(var d:destinations){
   if(!"LOCAL_DISK".equals(d.kind()))continue;
   Path dir=root(d);
   if(!Files.isDirectory(dir)||!Files.isReadable(dir))continue;
   if(newest==null)newest=new NightlySet(null,Instant.EPOCH);
   try(var files=Files.newDirectoryStream(dir,"medicuria-*.sha256")){
    for(Path f:files){Instant at=Files.getLastModifiedTime(f).toInstant();if(at.isAfter(newest.at()))newest=new NightlySet(f.getFileName().toString().replaceFirst("\\.sha256$",""),at);}
   }catch(IOException|DirectoryIteratorException e){return null;}
  }
  return newest;
 }
 /** What backup-nightly.sh wrote down about things only the server itself can see. Empty when it never ran or the folder cannot be read. */
 Map<String,String> serverStatus(){
  Map<String,String> out=new HashMap<>();
  for(Path place:statusPlaces()){
   Path file=place.resolve("medicuria-server.status");
   if(!Files.isReadable(file))continue;
   try{for(String line:Files.readAllLines(file,java.nio.charset.StandardCharsets.UTF_8)){int at=line.indexOf('=');if(at>0)out.put(line.substring(0,at),line.substring(at+1).strip());}return out;}
   catch(IOException e){org.slf4j.LoggerFactory.getLogger(BackupDestinations.class).warn("server status not read: {}",FailureWords.of(e));}
  }
  return out;
 }
 /** The folders in which the scripts of the server leave word for the platform. */
 private List<Path> statusPlaces(){
  List<Path> places=new ArrayList<>();
  if(statusDir!=null)places.add(statusDir);
  // Scripts from before January 2027 wrote it into the backup folder itself.
  for(var d:destinations)if("LOCAL_DISK".equals(d.kind())){places.add(root(d).resolve("status"));places.add(root(d));}
  return places;
 }
 /** The failures of the services as error-watch.sh wrote them down; null when it was never installed here. */
 ServerErrors.Seen serverErrors(){return ServerErrors.read(statusPlaces());}
 static final Set<String> OUTSIDE=Set.of("OK","FAILED","NONE","NOT_WANTED");
 static final Set<String> RESULTS=Set.of("OK","FAILED");
 /**
  * The server's own nightly backup as far as it can be seen: FOUND, NONE, or UNKNOWN when neither its status nor its folder can be read. How the last
  * run ended and whether a copy left the server are null when nobody wrote it down.
  */
 Map<String,Object> nightly(){
  NightlySet set=newestNightlySet();Map<String,String> said=serverStatus();String outside=said.get("outside-copy"),result=said.get("last-result");
  Instant tried=time(said.get("last-attempt"));
  boolean found=set!=null&&set.name()!=null;
  return m("state",set==null?"UNKNOWN":found?"FOUND":"NONE","set",found?set.name():null,"at",found?set.at().toString():null,"outsideCopy",outside!=null&&OUTSIDE.contains(outside)?outside:null,
   "lastResult",result!=null&&RESULTS.contains(result)?result:null,"lastAttemptAt",tried==null?null:tried.toString());
 }
 static FileStore store(Path p){try{return p==null||!Files.isDirectory(p)?null:Files.getFileStore(p);}catch(IOException e){return null;}}
 static void space(Map<String,Object> row,FileStore fs){
  try{row.put("totalBytes",fs==null?null:fs.getTotalSpace());row.put("freeBytes",fs==null?null:fs.getUsableSpace());}
  catch(IOException e){row.put("totalBytes",null);row.put("freeBytes",null);}
 }

 /** Turns a destination on or off for this facility. Turning one on is refused while it is not connected. */
 public Reply choose(Actor a,UUID cmd,String key,Choice c){
  a.require(Perm.BACKUP_DESTINATION_MANAGE);
  if(c==null||c.enabled()==null)throw new Violation("invalid_backup_destination_choice");
  // Switching a place off always says why; switching it on may.
  String reason=c.reason()==null?null:c.reason().strip();
  if(reason==null?!c.enabled():(reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32)))throw new Violation("reason_required");
  Destination d=find(key);
  if(c.enabled()&&!connected(d))throw new Violation("backup_destination_unavailable");
  return db.command(a,cmd,"BACKUP_DESTINATION|"+key,c,()->{
   Map<String,Object> prev=db.rows("SELECT enabled,version FROM medicuria_reliability.backup_destination_choices WHERE destination_key=? FOR UPDATE",key).stream().findFirst().orElse(null);
   long v=prev==null?1:((Number)prev.get("version")).longValue()+1;
   String from=prev==null?null:Boolean.TRUE.equals(prev.get("enabled"))?"ON":"OFF",to=c.enabled()?"ON":"OFF";
   db.jdbc.update("INSERT INTO medicuria_reliability.backup_destination_choices(cell_id,facility_id,destination_key,enabled,changed_by,version) VALUES(?,?,?,?,?,?) "+
    "ON CONFLICT (cell_id,facility_id,destination_key) DO UPDATE SET enabled=EXCLUDED.enabled,changed_by=EXCLUDED.changed_by,version=EXCLUDED.version,changed_at=clock_timestamp()",
    a.cell(),a.facility(),key,c.enabled(),a.id(),v);
   db.audit(a,cmd,"BACKUP_DEST",aggregate(key),"CHOOSE",from,to,v,m("destination",key,"kind",d.kind(),"reason",reason));
   return new Reply(200,m("key",key,"enabled",c.enabled(),"version",v));
  });
 }
 static UUID aggregate(String key){return UUID.nameUUIDFromBytes(("medicuria:m40:backup-destination:"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8));}

 /** Copies every current backup of this facility that the destination does not hold yet. Refused while the destination is not connected. */
 public Reply copyNow(Actor a,UUID cmd,CopyRequest r){
  a.require(Perm.BACKUP_DESTINATION_MANAGE);
  if(r==null||r.destination()==null)throw new Violation("invalid_backup_copy");
  Destination d=find(r.destination());
  if(!connected(d))throw new Violation("backup_destination_unavailable");
  return db.command(a,cmd,"BACKUP_COPY|"+d.key(),r,()->new Reply(200,copy(a,cmd,d)));
 }

 /** Called by the automatic backup pass: copies to every destination this facility has turned on, at most once in the hospital's number of hours (backup_copy_every_hours, 1). Never throws. */
 void autoCopy(Actor copier){
  Instant now=db.clock.instant(),prev=lastAuto.get(copier.facility());
  if(prev!=null){
   long hours=1;
   try{hours=db.scoped(copier,()->FacilitySettings.number(FacilitySettings.current(db),"backup_copy_every_hours"));}
   catch(RuntimeException e){org.slf4j.LoggerFactory.getLogger(BackupDestinations.class).warn("the hours between two copies were not read, one hour is used: {}",FailureWords.of(e));}
   if(now.isBefore(prev.plus(Duration.ofHours(hours))))return;
  }
  lastAuto.put(copier.facility(),now);
  for(Destination d:destinations){
   try{
    boolean on=db.scoped(copier,()->db.rows("SELECT 1 FROM medicuria_reliability.backup_destination_choices WHERE destination_key=? AND enabled",d.key()).size()==1);
    if(!on)continue;
    UUID cmd=UUID.nameUUIDFromBytes(("auto-copy|"+copier.facility()+"|"+d.key()+"|"+now).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    if(!connected(d)){db.scoped(copier,()->{db.audit(copier,cmd,"BACKUP_DEST",aggregate(d.key()),"COPY_REFUSED",null,"UNAVAILABLE",1,m("destination",d.key()));return 0;});continue;}
    db.scoped(copier,()->copy(copier,cmd,d));
   }catch(RuntimeException e){org.slf4j.LoggerFactory.getLogger(BackupDestinations.class).warn("automatic copy to {} failed: {}",d.key(),FailureWords.of(e));}
  }
 }

 /** Inside a scoped transaction. */
 Map<String,Object> copy(Actor a,UUID cmd,Destination d){
  List<Map<String,Object>> pending=db.rows("SELECT b.id,b.object_refs,b.digest,b.size_bytes,b.version FROM medicuria_reliability.backups b WHERE b.status<>'VERIFICATION_FAILED' AND b.retention_until>now() "+
   "AND NOT EXISTS (SELECT 1 FROM medicuria_reliability.backup_copies c WHERE c.backup_id=b.id AND c.destination_key=? AND c.outcome IN ('COPIED','PRESENT')) ORDER BY b.finished_at",d.key());
  int copied=0,present=0,failed=0;long bytes=0;
  Path dir=root(d).resolve(a.facility().toString());
  for(Map<String,Object> b:pending){
   UUID id=(UUID)b.get("id");String outcome,detail=null;Long size=null;
   try{
    String name=LogicalBackupService.fileOf(b);
    Path src=cfg.archive(name);
    if(!Files.isRegularFile(src)){outcome="FAILED";detail="archive_missing";}
    else{
     String want=String.valueOf(b.get("digest")).trim();
     Files.createDirectories(dir);
     Path dst=dir.resolve(name);
     if(Files.isRegularFile(dst)&&want.equals(LogicalBackupService.fileDigest(dst))){outcome="PRESENT";}
     else{
      Path tmp=Files.createTempFile(dir,".part-",".mcbk");
      try{Files.copy(src,tmp,StandardCopyOption.REPLACE_EXISTING);Files.move(tmp,dst,StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);}
      catch(AtomicMoveNotSupportedException e){Files.move(tmp,dst,StandardCopyOption.REPLACE_EXISTING);}
      finally{Files.deleteIfExists(tmp);}
      outcome=want.equals(LogicalBackupService.fileDigest(dst))?"COPIED":"FAILED";
      if(outcome.equals("FAILED"))detail="digest_mismatch";
     }
     size=Files.size(dst);
    }
   }catch(IOException|RuntimeException e){outcome="FAILED";detail="write_failed";}
   db.jdbc.update("INSERT INTO medicuria_reliability.backup_copies(id,cell_id,facility_id,backup_id,destination_key,outcome,detail,size_bytes,copied_by) VALUES(?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,d.key(),outcome,detail,size,a.id());
   db.audit(a,cmd,"BACKUP",id,"COPY",null,outcome,((Number)b.get("version")).longValue(),detail==null?m("destination",d.key()):m("destination",d.key(),"detail",detail));
   switch(outcome){case "COPIED"->{copied++;bytes+=size==null?0:size;}case "PRESENT"->present++;default->failed++;}
  }
  return m("destination",d.key(),"copied",copied,"alreadyThere",present,"failed",failed,"bytes",bytes);
 }
}
