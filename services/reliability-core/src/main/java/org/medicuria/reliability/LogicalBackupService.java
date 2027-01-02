package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.zip.*;
import org.postgresql.PGConnection;
import org.postgresql.copy.CopyManager;
import org.springframework.stereotype.Service;
import org.medicuria.reliability.BackupConfig.Target;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.*;

/**
 * Logical backup and two-person restore of every configured service schema.
 * <p>Archive: a zip (one COPY entry per table, parents first, then a manifest of tables with row count and SHA-256 of their COPY text, plus
 * sequence positions), encrypted in authenticated segments with AES-256-GCM under the facility key named by the key reference
 * ({@link ArchiveCipher}). It is streamed both ways, so memory use does not grow with the database. The catalogue digest is the SHA-256 of
 * the encrypted file.
 * A missing key, credential or target refuses the operation before any data is read.
 * <p>Restore: a VERIFIED backup, requested by one person and approved by another, is checked (file digest, authenticated decryption,
 * every table checksum) before the target is touched. The target schema is built from that target's migrations, so grants, policies and
 * FORCE row level security come from source control, never from the archive. The restore role is a plain owner of the empty target
 * database: it is refused if it is a superuser or has BYPASSRLS. As table owner it lifts FORCE and its own triggers only inside the one
 * load transaction, streams parent tables before children, re-hashes the result, puts FORCE back and confirms it before commit.
 * <p>Retention and the full-backup interval are facility settings. Every create, verification, request, approval, restore and refusal is audited.
 */
@Service
public class LogicalBackupService {
 static final String FORMAT="medicuria-logical-backup/3";
 static final byte[] MAGIC=ArchiveCipher.MAGIC;
 /** The manifest is the only entry read whole; it holds one short line per table and sequence. */
 static final int MANIFEST_MAX=4<<20;
 final Db db;final BackupService backups;final BackupConfig cfg;
 private final SecureRandom random=new SecureRandom();
 /** One backup at a time for each database, whoever starts it: the automatic worker, a run started by hand or a direct request. */
 private final Map<String,java.util.concurrent.locks.ReentrantLock> busy=new java.util.concurrent.ConcurrentHashMap<>();
 public LogicalBackupService(Db db,BackupService backups,BackupConfig cfg){this.db=db;this.backups=backups;this.cfg=cfg;}

 public record CreateRequest(String target,String keyRef){}
 public record ArtifactVerification(String restoreReadinessEvidence){}
 public record RestoreRequest(String reason){}
 public record RestoreDecision(Long expectedVersion){}
 record TableEntry(String table,long rows,String sha256){}
 record SeqEntry(String name,long lastValue,boolean called){}
 /** Tables in archive order, which is a parents-before-children order of the source schema whenever it has one. */
 record Manifest(String format,String schema,List<TableEntry> tables,List<SeqEntry> sequences){}
 record Checked(Manifest manifest,String digest){}

 // ------------------------------------------------------------------ archive format
 static String hex(byte[] b){return HexFormat.of().formatHex(b);}
 static MessageDigest sha(){try{return MessageDigest.getInstance("SHA-256");}catch(Exception e){throw new IllegalStateException(e);}}
 static String fileDigest(Path f)throws IOException{
  MessageDigest d=sha();
  try(InputStream in=Files.newInputStream(f)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))>0)d.update(buf,0,n);}
  return hex(d.digest());
 }
 static final String NAME="[a-z_][a-z0-9_]{0,62}";
 static String q(String schema,String rel){if(!schema.matches(NAME)||!rel.matches(NAME))throw new Violation("backup_tampered");return "\""+schema+"\".\""+rel+"\"";}
 static List<String> names(Connection c,String schema,String kinds)throws SQLException{
  List<String> out=new ArrayList<>();
  try(var ps=c.prepareStatement("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND c.relkind=ANY(?::\"char\"[]) ORDER BY c.relname")){
   ps.setString(1,schema);ps.setString(2,kinds);try(var rs=ps.executeQuery()){while(rs.next())out.add(rs.getString(1));}
  }
  return out;
 }
 /** Passes bytes on (never closing the target) while counting lines and hashing them: one table's COPY text is never held whole. */
 static final class Tally extends OutputStream{
  final OutputStream to;final MessageDigest d=sha();long lines;
  Tally(OutputStream to){this.to=to;}
  @Override public void write(int b)throws IOException{write(new byte[]{(byte)b},0,1);}
  @Override public void write(byte[] b,int off,int len)throws IOException{
   d.update(b,off,len);for(int i=off;i<off+len;i++)if(b[i]=='\n')lines++;
   if(to!=null)to.write(b,off,len);
  }
  String sha256(){return hex(d.digest());}
 }
 /** Streams one table's COPY text, in a stable row order, into {@code out}; returns its line count and SHA-256. */
 static Tally copyOut(Connection c,String schema,String table,OutputStream out)throws SQLException,IOException{
  CopyManager cm=c.unwrap(PGConnection.class).getCopyAPI();
  Tally t=new Tally(out);
  cm.copyOut("COPY (SELECT * FROM "+q(schema,table)+" t ORDER BY t::text) TO STDOUT",t);
  return t;
 }
 static byte[] aad(UUID facility,String keyRef){return (FORMAT+"|"+facility+"|"+keyRef).getBytes(StandardCharsets.UTF_8);}

 /** Parents first when the source's foreign keys allow it; otherwise name order, which a restore then refuses as a cycle. */
 static List<String> archiveOrder(Connection source,String schema)throws SQLException{
  List<String> tables=names(source,schema,"{r}");
  try{return loadOrder(source,schema,tables);}catch(Violation cycle){return tables;}
 }
 /**
  * Streams one schema, read in one repeatable-read, read-only snapshot, as a zip into {@code sink} (which it closes): one COPY entry per
  * table in archive order, then the manifest. Memory use does not grow with the size of a table.
  */
 static Manifest dump(Connection source,String schema,OutputStream sink)throws SQLException,IOException{
  boolean ac=source.getAutoCommit();source.setAutoCommit(false);
  try{
   try(Statement s=source.createStatement()){s.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");}
   StringBuilder mf=new StringBuilder(FORMAT+"\n"+schema+"\n");
   List<TableEntry> tables=new ArrayList<>();List<SeqEntry> seqs=new ArrayList<>();
   try(ZipOutputStream z=new ZipOutputStream(sink)){
    for(String t:archiveOrder(source,schema)){
     z.putNextEntry(new ZipEntry("tables/"+t+".copy"));
     Tally n=copyOut(source,schema,t,z);
     z.closeEntry();
     TableEntry e=new TableEntry(t,n.lines,n.sha256());tables.add(e);
     mf.append("table\t").append(t).append('\t').append(e.rows()).append('\t').append(e.sha256()).append('\n');
    }
    for(String sq:names(source,schema,"{S}"))try(Statement s=source.createStatement();var rs=s.executeQuery("SELECT last_value,is_called FROM "+q(schema,sq))){
     rs.next();seqs.add(new SeqEntry(sq,rs.getLong(1),rs.getBoolean(2)));
     mf.append("seq\t").append(sq).append('\t').append(rs.getLong(1)).append('\t').append(rs.getBoolean(2)).append('\n');
    }
    z.putNextEntry(new ZipEntry("manifest.tsv"));z.write(mf.toString().getBytes(StandardCharsets.UTF_8));z.closeEntry();
   }
   source.commit();return new Manifest(FORMAT,schema,tables,seqs);
  }finally{source.setAutoCommit(ac);}
 }
 /** Reads the list of tables and counters inside a backup. Any line that is not exactly as expected means the file was changed. */
 static Manifest parseManifest(String mtext){
  String[] l=mtext.split("\n");
  if(l.length<2||!FORMAT.equals(l[0])||!l[1].matches(NAME))throw new Violation("backup_tampered");
  List<TableEntry> tables=new ArrayList<>();List<SeqEntry> seqs=new ArrayList<>();Set<String> seen=new HashSet<>();
  for(int i=2;i<l.length;i++){
   String[] p=l[i].split("\t");
   if(p.length==4&&p[0].equals("table")&&p[1].matches(NAME)&&p[2].matches("[0-9]{1,18}")&&p[3].matches("[0-9a-f]{64}")&&seen.add(p[1]))tables.add(new TableEntry(p[1],Long.parseLong(p[2]),p[3]));
   else if(p.length==4&&p[0].equals("seq")&&p[1].matches(NAME)&&p[2].matches("-?[0-9]{1,18}")&&p[3].matches("true|false"))seqs.add(new SeqEntry(p[1],Long.parseLong(p[2]),Boolean.parseBoolean(p[3])));
   else throw new Violation("backup_tampered");
  }
  return new Manifest(l[0],l[1],tables,seqs);
 }
 static String tableOf(ZipEntry e){
  String n=e.getName();
  if(!n.startsWith("tables/")||!n.endsWith(".copy"))throw new Violation("backup_tampered");
  String t=n.substring(7,n.length()-5);
  if(!t.matches(NAME))throw new Violation("backup_tampered");
  return t;
 }
 /** Bounded read of the manifest entry. */
 static String manifestText(InputStream zip)throws IOException{
  byte[] b=zip.readNBytes(MANIFEST_MAX+1);
  if(b.length>MANIFEST_MAX)throw new Violation("backup_tampered");
  return new String(b,StandardCharsets.UTF_8);
 }
 /**
  * Digest, then one streamed pass of authenticated decryption that checks every table checksum and row count against the manifest, and the
  * table entries against the manifest order. Nothing is kept but the manifest. Any difference is backup_tampered.
  */
 static Checked check(Path file,String expectedDigest,byte[] key,byte[] aad)throws IOException{
  String digest=fileDigest(file);
  if(expectedDigest==null||!digest.equals(expectedDigest.trim()))throw new Violation("backup_tampered");
  List<TableEntry> seen=new ArrayList<>();String mtext=null;
  try(ArchiveCipher.Reader in=new ArchiveCipher.Reader(new BufferedInputStream(Files.newInputStream(file)),key,aad)){
   ZipInputStream z=new ZipInputStream(in);
   ZipEntry e;byte[] buf=new byte[65536];
   while((e=z.getNextEntry())!=null){
    if(mtext!=null)throw new Violation("backup_tampered");                // the manifest is the last entry
    if(e.getName().equals("manifest.tsv")){mtext=manifestText(z);continue;}
    String t=tableOf(e);Tally n=new Tally(null);int r;
    while((r=z.read(buf))>0)n.write(buf,0,r);
    seen.add(new TableEntry(t,n.lines,n.sha256()));
   }
   in.drain();                                                             // authenticates the rest, through the last segment
  }catch(ZipException ex){throw new Violation("backup_tampered");}
  if(mtext==null)throw new Violation("backup_tampered");
  Manifest m=parseManifest(mtext);
  if(!m.tables().equals(seen))throw new Violation("backup_tampered");
  return new Checked(m,digest);
 }
 static String targetOf(Map<String,Object> backup){
  String ref=String.valueOf(backup.get("databaseRef"));
  if(!ref.startsWith("target/"))throw new Violation("backup_target_unknown");
  return ref.substring(7);
 }
 static String fileOf(Map<String,Object> backup){
  List<?> refs=(List<?>)backup.get("objectRefs");
  if(refs==null||refs.size()!=1)throw new Violation("backup_tampered");
  return String.valueOf(refs.getFirst());
 }

 // ------------------------------------------------------------------ create, verify, schedule
 /** Takes a full encrypted backup of one configured target, catalogues it with the facility retention, and audits it. */
 public Reply create(Actor a,UUID cmd,CreateRequest r){
  a.require(Perm.BACKUP_CREATE);
  if(r==null||r.target()==null||cmd==null)throw new Violation("invalid_backup");
  Target t=cfg.target(r.target());
  byte[] key=cfg.encryptionKey(a.facility(),r.keyRef());              // fail closed before any data is read
  Map<String,Object> settings=db.scoped(a,()->FacilitySettings.current(db));
  Instant started=db.clock.instant();
  String snapshot=t.name()+"-"+cmd;
  // The idempotency key is chosen by the client, so the file name also carries the facility: another facility reusing the key must never
  // adopt (or pre-empt) this facility's archive.
  Path file=cfg.archive(t.name()+"-"+a.facility()+"-"+cmd+".mcbk");
  var turn=busy.computeIfAbsent(t.name(),x->new java.util.concurrent.locks.ReentrantLock());
  turn.lock();
  try{
   if(!Files.exists(file)){
    Files.createDirectories(file.getParent());
    Path tmp=Files.createTempFile(file.getParent(),".part-",".mcbk");
    try(Connection c=reader(t)){
     try(Statement s=c.createStatement();var rs=s.executeQuery("SELECT rolsuper FROM pg_roles WHERE rolname=current_user")){rs.next();if(rs.getBoolean(1))throw new Violation("backup_reader_not_restricted");}
     // Streamed: COPY text -> zip -> segmented AES-256-GCM -> file. A failure leaves only the temporary file, which is removed.
     dump(c,t.schema(),new ArchiveCipher.Writer(new BufferedOutputStream(Files.newOutputStream(tmp),65536),key,aad(a.facility(),r.keyRef()),random,ArchiveCipher.SEGMENT));
     Files.move(tmp,file,StandardCopyOption.ATOMIC_MOVE);
    }finally{Files.deleteIfExists(tmp);}
   }
   long size=Files.size(file);String digest=fileDigest(file);
   Instant finished=db.clock.instant();
   Instant until=finished.plus(Duration.ofDays(FacilitySettings.number(settings,"backup_retention_days")));
   return backups.recordIn(a,cmd,new BackupService.BackupRequest("FULL",snapshot,"target/"+t.name(),started,finished,0,0,List.of(file.getFileName().toString()),size,digest,r.keyRef(),until));
  }catch(IOException|SQLException e){throw new IllegalStateException("backup_failed",e);}
  finally{turn.unlock();}
 }

 private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(LogicalBackupService.class);
 /** Tries to reach a database that has no free place, or does not answer, are made so often, so long apart. */
 private static final int TRIES=4;private static final long PAUSE_MS=5_000;
 /**
  * Opens the database to be copied. A backup of every service starts many at once, and for a moment the database server may have no free place (SQL state
  * 53300) or not answer (08...): that passes, so it is tried again. Anything else, such as a refused password, fails at once.
  */
 private Connection reader(Target t)throws SQLException{
  for(int n=1;;n++){
   try{return cfg.reader(t);}
   catch(SQLException e){
    String state=String.valueOf(e.getSQLState());
    if(n>=TRIES||!passes(state))throw e;
    log.warn("the database of {} cannot be reached ({}), try {} of {}",t.name(),state,n+1,TRIES);
    try{Thread.sleep(PAUSE_MS*n);}catch(InterruptedException i){Thread.currentThread().interrupt();throw e;}
   }
  }
 }
 static boolean passes(String state){return "53300".equals(state)||"57P03".equals(state)||state.startsWith("08");}

 /**
  * Verification from the artifact itself by a different person: INVENTORY (file present), INTEGRITY (recomputed digest), ENCRYPTION_KEY
  * (the facility key opens it), COMPLETENESS (every table checksum) and RESTORE_READINESS (a restore target is configured and the verifier
  * names the drill or runbook evidence).
  */
 public Reply verifyArtifact(Actor a,UUID cmd,UUID backupId,ArtifactVerification v){
  a.require(Perm.BACKUP_VERIFY);
  Map<String,Object> b=db.scoped(a,()->backups.view(backupId));
  String recorded=String.valueOf(b.get("digest")).trim(),keyRef=String.valueOf(b.get("keyRef")).trim();
  Target t=cfg.target(targetOf(b));
  Path file=cfg.archive(fileOf(b));
  boolean present=Files.isRegularFile(file),keyOk,intact=false;String observed=null;
  try{if(present)observed=fileDigest(file);}catch(IOException e){present=false;}
  byte[] key=null;
  try{key=cfg.encryptionKey(a.facility(),keyRef);keyOk=true;}catch(Violation e){keyOk=false;}
  if(present&&keyOk)try{check(file,recorded,key,aad(a.facility(),keyRef));intact=true;}catch(Violation|IOException e){intact=false;}
  boolean ready;
  String evidence=v==null||v.restoreReadinessEvidence()==null?"":v.restoreReadinessEvidence().strip();
  try{cfg.migrations(t);ready=t.restoreJdbcUrl()!=null&&!t.restoreJdbcUrl().isBlank()&&evidence.length()>=3&&evidence.length()<=160&&evidence.chars().noneMatch(c->c<32);}catch(Violation e){ready=false;}
  String ev="artifact:"+file.getFileName();
  List<BackupService.Check> checks=List.of(
   new BackupService.Check("INVENTORY",present?"PASS":"FAIL",ev,null),
   new BackupService.Check("INTEGRITY",observed!=null&&observed.equals(recorded)?"PASS":"FAIL",ev,observed),
   new BackupService.Check("ENCRYPTION_KEY",keyOk&&intact?"PASS":"FAIL","key-ref:"+keyRef,null),
   new BackupService.Check("COMPLETENESS",intact?"PASS":"FAIL",ev+"#manifest",null),
   new BackupService.Check("RESTORE_READINESS",ready?"PASS":"FAIL",ready?evidence:"target:"+t.name()+"#not-ready",null));
  return backups.verify(a,cmd,backupId,new BackupService.Verification(checks));
 }

 /**
  * When the next full backup is due after {@code last}. With an interval of a day or more it is the hospital's backup time (backup_night_minute) at or
  * before the end of the interval, so a backup taken by hand in the day does not move the nightly one; a shorter interval simply counts from the last backup.
  */
 static Instant nextDue(Instant last,Map<String,Object> settings,java.time.ZoneId zone){
  long hours=FacilitySettings.number(settings,"backup_full_interval_hours");
  Instant end=last.plus(Duration.ofHours(hours));
  if(hours<24)return end;
  java.time.LocalTime at=java.time.LocalTime.ofSecondOfDay(60*FacilitySettings.number(settings,"backup_night_minute"));
  java.time.LocalDate day=end.atZone(zone).toLocalDate();
  Instant slot=day.atTime(at).atZone(zone).toInstant();
  if(slot.isAfter(end))slot=day.minusDays(1).atTime(at).atZone(zone).toInstant();
  return slot.isAfter(last)?slot:end;
 }
 /** When the next full backup is due, from the facility interval and backup time and the last full backup recorded for the facility; also the configured targets and the newest run started by hand of each. */
 public Map<String,Object> schedule(Actor a){
  a.require(Perm.BACKUP_READ);
  return db.scoped(a,()->{
   Map<String,Object> c=FacilitySettings.current(db);
   long hours=FacilitySettings.number(c,"backup_full_interval_hours");
   Object last=db.rows("SELECT max(finished_at) AS last FROM medicuria_reliability.backups WHERE kind='FULL' AND status<>'VERIFICATION_FAILED'").getFirst().get("last");
   Instant now=db.clock.instant(),due=last==null?now:nextDue(Instant.parse((String)last),c,cfg.zone);
   return m("intervalHours",hours,"retentionDays",FacilitySettings.number(c,"backup_retention_days"),"lastFullAt",last,"nextDueAt",due.toString(),"due",!due.isAfter(now),"targets",cfg.names(),"keyRef",cfg.facilityKeyRef(a.cell(),a.facility()),"runs",BackupRuns.newest(db));
  });
 }

 // ------------------------------------------------------------------ two-person restore
 static final String RR="SELECT id,backup_id,target,reason,status,requested_by,approved_by,executed_by,outcome,version,created_at,updated_at FROM medicuria_reliability.restore_requests";
 static String reason(RestoreRequest r){
  String s=r==null||r.reason()==null?"":r.reason().strip();
  if(s.length()<5||s.length()>300||s.chars().anyMatch(c->c<32))throw new Violation("invalid_restore_request");
  return s;
 }
 /** Asks to restore a verified backup, with a reason. Needs the request right. Nothing is restored until another person approves. */
 public Reply requestRestore(Actor a,UUID cmd,UUID backupId,RestoreRequest r){
  a.require(Perm.RESTORE_REQUEST);
  String why=reason(r);
  return db.command(a,cmd,"RESTORE_REQUEST|"+backupId,r,()->{
   Map<String,Object> b=backups.view(backupId);
   if(!"VERIFIED".equals(b.get("status")))throw new Violation("backup_not_verified");
   String target=cfg.target(targetOf(b)).name();
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_reliability.restore_requests(id,cell_id,facility_id,backup_id,target,reason,status,requested_by,version) VALUES(?,?,?,?,?,?,'REQUESTED',?,1)",id,a.cell(),a.facility(),backupId,target,why,a.id());
   db.audit(a,cmd,"RESTORE",id,"REQUEST",null,"REQUESTED",1,m("backupId",backupId.toString(),"target",target));
   return new Reply(201,db.one(RR+" WHERE id=?",id));
  });
 }
 /** Approves a restore. Needs the approve right; another person than the one who asked, unless the hospital chose otherwise (V612). */
 public Reply approveRestore(Actor a,UUID cmd,UUID id,RestoreDecision d){
  a.require(Perm.RESTORE_APPROVE);
  if(d==null||d.expectedVersion()==null)throw new Violation("invalid_restore_request");
  return db.command(a,cmd,"RESTORE_APPROVE|"+id,d,()->{
   Map<String,Object> r=db.rows(RR+" WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   boolean alone=a.id().toString().equals(String.valueOf(r.get("requestedBy")));
   if(alone&&!FacilitySettings.onePersonAllowed(db,"restore_needs_second_person"))throw new Violation("approver_must_be_independent");
   if(((Number)r.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_reliability.restore_requests SET status='APPROVED',approved_by=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"RESTORE",id,alone?"APPROVE_WITHOUT_SECOND_PERSON":"APPROVE","REQUESTED","APPROVED",d.expectedVersion()+1,m());
   return new Reply(200,db.one(RR+" WHERE id=?",id));
  });
 }
 /**
  * Runs an APPROVED restore once. The request is first claimed (APPROVED -> EXECUTING) in one atomic row update, so a retry or a second caller can
  * never start the same restore again; only the claimant then runs it. The outcome (completed or the refusal code) is recorded and audited either way.
  * A request left EXECUTING by a crash is not run again: a new request and approval are needed.
  */
 public Reply executeRestore(Actor a,UUID cmd,UUID id,RestoreDecision d){
  a.require(Perm.RESTORE_REQUEST);
  if(d==null||d.expectedVersion()==null||cmd==null)throw new Violation("invalid_restore_request");
  long claimed=d.expectedVersion()+1;
  UUID backupId=db.scoped(a,()->{
   Map<String,Object> r=db.rows(RR+" WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(((Number)r.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_reliability.restore_requests SET status='EXECUTING',executed_by=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"RESTORE",id,"EXECUTE_START","APPROVED","EXECUTING",claimed,m());
   return UUID.fromString(String.valueOf(r.get("backupId")));
  });
  String outcome;Map<String,Object> result=null;
  try{result=restore(a,cmd,backupId);outcome="RESTORED";}catch(Violation v){outcome=v.code();}
  final String out=outcome;final Map<String,Object> res=result;
  return db.command(a,cmd,"RESTORE_EXECUTE|"+id,d,()->{
   String to=res!=null?"COMPLETED":"FAILED";
   int n=db.jdbc.update("UPDATE medicuria_reliability.restore_requests SET status=?,outcome=?,version=version+1,updated_at=clock_timestamp() WHERE id=? AND version=? AND status='EXECUTING' AND executed_by=?",to,out,id,claimed,a.id());
   if(n!=1)throw new Violation("stale_version");
   db.audit(a,cmd,"RESTORE",id,res!=null?"EXECUTE":"EXECUTE_FAILED","EXECUTING",to,claimed+1,m("outcome",out));
   Map<String,Object> body=new LinkedHashMap<>(db.one(RR+" WHERE id=?",id));if(res!=null)body.put("result",res);
   return new Reply(res!=null?200:409,body);
  });
 }
 public Map<String,Object> restoreRequests(Actor a,int page,int size){
  a.require(Perm.RECOVERY_READ);ObservabilityService.paging(page,size);
  return db.scoped(a,()->db.pageOf(db.rows(RR+" ORDER BY created_at DESC,id LIMIT ? OFFSET ?",size,(long)page*size),page,size,
   db.jdbc.queryForObject("SELECT count(*) FROM medicuria_reliability.restore_requests",Long.class)));
 }

 /** Opens and checks the archive, then loads it into the target's restore database. A refusal is audited against the backup. */
 Map<String,Object> restore(Actor a,UUID cmd,UUID backupId){
  Map<String,Object> b=db.scoped(a,()->backups.view(backupId));
  long version=((Number)b.get("version")).longValue();
  try{
   if(!"VERIFIED".equals(b.get("status")))throw new Violation("backup_not_verified");
   Target t=cfg.target(targetOf(b));
   String keyRef=String.valueOf(b.get("keyRef")).trim();
   Path file=cfg.archive(fileOf(b));byte[] key=cfg.encryptionKey(a.facility(),keyRef),aad=aad(a.facility(),keyRef);
   Checked o=check(file,String.valueOf(b.get("digest")),key,aad);
   if(!o.manifest().schema().equals(t.schema()))throw new Violation("restore_target_mismatch");
   try(Connection target=cfg.restorer(t);InputStream archive=new ArchiveCipher.Reader(new BufferedInputStream(Files.newInputStream(file)),key,aad)){workAs(target,t.restoreOwnerRole());load(target,o.manifest(),archive,cfg.migrations(t));}
   long rows=o.manifest().tables().stream().mapToLong(TableEntry::rows).sum();
   db.scoped(a,()->{db.audit(a,cmd,"BACKUP",backupId,"RESTORE","VERIFIED","RESTORED",version,m("target",t.name(),"tables",o.manifest().tables().size(),"rows",rows));return 0;});
   return m("backupId",backupId.toString(),"target",t.name(),"schema",o.manifest().schema(),"tables",o.manifest().tables().size(),"rows",rows,"digest",o.digest());
  }catch(Violation v){refused(a,cmd,backupId,version,v.code());throw v;}
  catch(IOException|SQLException e){refused(a,cmd,backupId,version,"restore_failed");throw new Violation("restore_failed");}
 }
 void refused(Actor a,UUID cmd,UUID backupId,long version,String reason){
  db.scoped(a,()->{db.audit(a,cmd,"BACKUP",backupId,"RESTORE_REFUSED",null,"REFUSED",version,m("reason",reason));return 0;});
 }

 /** The restore works as the target's no-login owner role when it names one; load then checks that role as it checks the login. */
 static void workAs(Connection target,String role)throws SQLException{
  if(role==null)return;
  try(Statement s=target.createStatement()){s.execute("SET ROLE \""+role+"\"");}
 }
 /** Which tables each table refers to, so rows are restored after the rows they depend on. */
 static Map<String,Set<String>> parents(Connection c,String schema,Collection<String> tables)throws SQLException{
  Map<String,Set<String>> parents=new HashMap<>();
  for(String t:tables)parents.put(t,new HashSet<>());
  try(var ps=c.prepareStatement("SELECT ch.relname,pa.relname FROM pg_constraint k JOIN pg_class ch ON ch.oid=k.conrelid JOIN pg_class pa ON pa.oid=k.confrelid JOIN pg_namespace n ON n.oid=ch.relnamespace WHERE k.contype='f' AND n.nspname=? AND ch.oid<>pa.oid")){
   ps.setString(1,schema);try(var rs=ps.executeQuery()){while(rs.next())if(parents.containsKey(rs.getString(1))&&parents.containsKey(rs.getString(2)))parents.get(rs.getString(1)).add(rs.getString(2));}
  }
  return parents;
 }
 /** True when every table comes after all of its parents in {@code order}. */
 static boolean parentsFirst(Connection c,String schema,List<String> order)throws SQLException{
  Map<String,Set<String>> parents=parents(c,schema,order);Set<String> done=new HashSet<>();
  for(String t:order){if(!done.containsAll(parents.get(t)))return false;done.add(t);}
  return true;
 }
 /** Parents before children, from the foreign keys of the freshly migrated schema. A cycle is refused rather than guessed. */
 static List<String> loadOrder(Connection c,String schema,List<String> tables)throws SQLException{
  Map<String,Set<String>> parents=parents(c,schema,tables);
  List<String> out=new ArrayList<>();Set<String> done=new HashSet<>();
  while(out.size()<tables.size()){
   boolean moved=false;
   for(String t:tables)if(!done.contains(t)&&done.containsAll(parents.get(t))){out.add(t);done.add(t);moved=true;}
   if(!moved)throw new Violation("restore_order_cycle");
  }
  return out;
 }
 /**
  * Streams a checked archive ({@code archive} is its decrypted zip) into an empty schema as its restricted owner. Superuser or BYPASSRLS
  * restore roles are refused. An existing schema is refused unless it is the empty, database-owned schema every fresh database has ({@code public}).
  * Entries load in archive order, which must put every parent before its children in the freshly migrated schema; each entry must be the
  * manifest's next table, and the loaded rows are hashed again against the manifest before commit.
  */
 static void load(Connection target,Manifest manifest,InputStream archive,List<Path> migrations)throws SQLException,IOException{
  String schema=manifest.schema();
  try(Statement s=target.createStatement()){
   try(var rs=s.executeQuery("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=current_user")){rs.next();if(rs.getBoolean(1))throw new Violation("restore_role_not_restricted");}
  }
  try(var ps=target.prepareStatement("SELECT count(*) FROM pg_namespace s WHERE s.nspname=? AND (s.nspowner<>'pg_database_owner'::regrole OR EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace=s.oid) OR EXISTS(SELECT 1 FROM pg_proc p WHERE p.pronamespace=s.oid) OR EXISTS(SELECT 1 FROM pg_type y WHERE y.typnamespace=s.oid))")){
   ps.setString(1,schema);
   try(var rs=ps.executeQuery()){rs.next();if(rs.getLong(1)!=0)throw new Violation("restore_target_not_empty");}
  }
  boolean ac=target.getAutoCommit();target.setAutoCommit(false);
  try(Statement s=target.createStatement()){
   for(Path p:migrations)s.execute(Files.readString(p).replaceAll("(?m)^\\s*(BEGIN|COMMIT);\\s*$",""));
   List<String> tables=manifest.tables().stream().map(TableEntry::table).toList();
   if(!names(target,schema,"{r}").equals(tables.stream().sorted().toList()))throw new Violation("restore_schema_mismatch");
   loadOrder(target,schema,tables);                                       // a foreign key cycle is refused, never guessed
   if(!parentsFirst(target,schema,tables))throw new Violation("restore_order_mismatch");
   for(String t:tables)s.execute("ALTER TABLE "+q(schema,t)+" NO FORCE ROW LEVEL SECURITY, DISABLE TRIGGER USER");
   CopyManager cm=target.unwrap(PGConnection.class).getCopyAPI();
   try{
    ZipInputStream z=new ZipInputStream(archive);
    for(String t:tables){
     ZipEntry e=z.getNextEntry();
     if(e==null||!tableOf(e).equals(t))throw new Violation("backup_tampered");
     cm.copyIn("COPY "+q(schema,t)+" FROM STDIN",z);                 // reads to the end of this entry only
    }
    ZipEntry e=z.getNextEntry();
    if(e==null||!e.getName().equals("manifest.tsv")||!parseManifest(manifestText(z)).equals(manifest)||z.getNextEntry()!=null)throw new Violation("backup_tampered");
    if(archive instanceof ArchiveCipher.Reader r)r.drain();
   }catch(ZipException ex){throw new Violation("backup_tampered");}
   for(TableEntry t:manifest.tables()){
    Tally again=copyOut(target,schema,t.table(),null);
    if(again.lines!=t.rows()||!again.sha256().equals(t.sha256()))throw new Violation("restore_checksum_mismatch");
   }
   for(SeqEntry sq:manifest.sequences())try(var ps=target.prepareStatement("SELECT setval(?::regclass,?,?)")){ps.setString(1,q(schema,sq.name()));ps.setLong(2,sq.lastValue());ps.setBoolean(3,sq.called());ps.execute();}
   for(String t:tables)s.execute("ALTER TABLE "+q(schema,t)+" ENABLE TRIGGER USER, FORCE ROW LEVEL SECURITY");
   try(var ps=target.prepareStatement("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)")){
    ps.setString(1,schema);try(var rs=ps.executeQuery()){rs.next();if(rs.getLong(1)!=0)throw new Violation("restore_rls_missing");}
   }
   try(var ps=target.prepareStatement("SELECT count(*) FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND NOT g.tgisinternal AND g.tgenabled='D'")){
    ps.setString(1,schema);try(var rs=ps.executeQuery()){rs.next();if(rs.getLong(1)!=0)throw new Violation("restore_triggers_disabled");}
   }
   target.commit();
  }catch(SQLException|IOException|RuntimeException e){target.rollback();throw e;}
  finally{target.setAutoCommit(ac);}
 }
}
