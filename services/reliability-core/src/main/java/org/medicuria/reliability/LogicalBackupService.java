package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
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
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.*;

/**
 * Logical backup and restore of one PostgreSQL schema. The archive is a zip with a manifest (table, row count, SHA-256 of the
 * COPY text) and one COPY text entry per table; the catalogue digest is the SHA-256 of the whole file. A restore recomputes
 * both before touching the target, builds the target from the migrations (so the restricted role grants, policies and FORCE
 * row level security come from source control, never from the archive) and proves the restored data equals the manifest.
 * Retention and the full-backup interval are facility settings. Every create, verification, restore and refusal is audited.
 */
@Service
public class LogicalBackupService {
 static final String FORMAT="medicuria-logical-backup/1";
 final Db db;final BackupService backups;
 public LogicalBackupService(Db db,BackupService backups){this.db=db;this.backups=backups;}

 public record TableEntry(String table,long rows,String sha256){}
 public record Manifest(String format,String schema,List<TableEntry> tables){}

 static String hex(byte[] b){return HexFormat.of().formatHex(b);}
 static MessageDigest sha(){try{return MessageDigest.getInstance("SHA-256");}catch(Exception e){throw new IllegalStateException(e);}}
 static String fileDigest(Path f)throws IOException{
  MessageDigest d=sha();
  try(InputStream in=Files.newInputStream(f)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))>0)d.update(buf,0,n);}
  return hex(d.digest());
 }
 static void checkSchema(String schema){if(schema==null||!schema.matches("[a-z_][a-z0-9_]{0,62}"))throw new Violation("invalid_backup");}
 static List<String> tables(Connection c,String schema)throws SQLException{
  List<String> out=new ArrayList<>();
  try(var ps=c.prepareStatement("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND c.relkind='r' ORDER BY c.relname")){
   ps.setString(1,schema);try(var rs=ps.executeQuery()){while(rs.next())out.add(rs.getString(1));}
  }
  return out;
 }
 /** Deterministic COPY text of a table (rows ordered by their text form) so that the same data always has the same checksum. */
 static byte[] copyOut(Connection c,String schema,String table)throws SQLException,IOException{
  CopyManager cm=c.unwrap(PGConnection.class).getCopyAPI();
  ByteArrayOutputStream out=new ByteArrayOutputStream();
  String q="\""+schema+"\".\""+table.replace("\"","\"\"")+"\"";
  cm.copyOut("COPY (SELECT * FROM "+q+" t ORDER BY t::text) TO STDOUT",out);
  return out.toByteArray();
 }
 static long lines(byte[] b){long n=0;for(byte x:b)if(x=='\n')n++;return n;}

 /** Writes the archive from a connection that can read every row of the schema (the backup operator's, not the runtime role). */
 static Manifest dump(Connection source,String schema,Path file)throws SQLException,IOException{
  checkSchema(schema);
  boolean ac=source.getAutoCommit();source.setAutoCommit(false);
  try(Statement s=source.createStatement()){s.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");}
  List<TableEntry> entries=new ArrayList<>();
  try(ZipOutputStream z=new ZipOutputStream(Files.newOutputStream(file,StandardOpenOption.CREATE_NEW))){
   for(String t:tables(source,schema)){
    byte[] data=copyOut(source,schema,t);
    z.putNextEntry(new ZipEntry("tables/"+t+".copy"));z.write(data);z.closeEntry();
    entries.add(new TableEntry(t,lines(data),hex(sha().digest(data))));
   }
   Manifest mf=new Manifest(FORMAT,schema,entries);
   z.putNextEntry(new ZipEntry("manifest.tsv"));z.write(manifestText(mf).getBytes(StandardCharsets.UTF_8));z.closeEntry();
   source.commit();return mf;
  }finally{source.setAutoCommit(ac);}
 }
 static String manifestText(Manifest m){
  StringBuilder b=new StringBuilder(m.format()+"\n"+m.schema()+"\n");
  for(TableEntry e:m.tables())b.append(e.table()).append('\t').append(e.rows()).append('\t').append(e.sha256()).append('\n');
  return b.toString();
 }
 /** Reads and checks an archive: the file digest must equal the catalogue digest and every table entry its manifest checksum and row count. */
 record Opened(Manifest manifest,Map<String,byte[]> data,String digest){}
 static Opened open(Path file,String expectedDigest)throws IOException{
  String digest=fileDigest(file);
  if(expectedDigest==null||!digest.equals(expectedDigest.trim()))throw new Violation("backup_tampered");
  Map<String,byte[]> data=new HashMap<>();String mtext=null;
  try(ZipInputStream z=new ZipInputStream(Files.newInputStream(file))){
   ZipEntry e;
   while((e=z.getNextEntry())!=null){
    byte[] b=z.readAllBytes();
    if(e.getName().equals("manifest.tsv"))mtext=new String(b,StandardCharsets.UTF_8);
    else if(e.getName().startsWith("tables/")&&e.getName().endsWith(".copy"))data.put(e.getName().substring(7,e.getName().length()-5),b);
    else throw new Violation("backup_tampered");
   }
  }catch(ZipException ex){throw new Violation("backup_tampered");}
  if(mtext==null)throw new Violation("backup_tampered");
  String[] l=mtext.split("\n");
  if(l.length<2||!FORMAT.equals(l[0]))throw new Violation("backup_tampered");
  checkSchema(l[1]);
  List<TableEntry> entries=new ArrayList<>();
  for(int i=2;i<l.length;i++){String[] p=l[i].split("\t");if(p.length!=3||!p[0].matches("[a-z_][a-z0-9_]{0,62}")||!p[1].matches("[0-9]{1,18}"))throw new Violation("backup_tampered");entries.add(new TableEntry(p[0],Long.parseLong(p[1]),p[2]));}
  if(entries.size()!=data.size())throw new Violation("backup_tampered");
  for(TableEntry t:entries){
   byte[] b=data.get(t.table());
   if(b==null||!hex(sha().digest(b)).equals(t.sha256())||lines(b)!=t.rows())throw new Violation("backup_tampered");
  }
  return new Opened(new Manifest(l[0],l[1],entries),data,digest);
 }

 /** Takes a full logical backup, catalogues it with the facility retention, and audits the creation. */
 public Reply create(Actor a,UUID cmd,Connection source,String schema,Path dir,String keyRef){
  a.require(Perm.BACKUP_RECORD);
  if(keyRef==null||keyRef.isBlank())throw new Violation("invalid_backup");
  Map<String,Object> cfg=db.scoped(a,()->FacilitySettings.current(db));
  Instant started=db.clock.instant();
  String snapshot="logical-"+schema+"-"+cmd;
  Path file=dir.resolve(snapshot+".zip");
  Manifest mf;
  try{
   if(!Files.exists(file))mf=dump(source,schema,file);
   else mf=open(file,fileDigest(file)).manifest();             // replay of the same command reuses its own archive
   long size=Files.size(file);String digest=fileDigest(file);
   Instant finished=db.clock.instant();
   if(!finished.isAfter(started))finished=started;
   Instant until=finished.plus(Duration.ofDays(FacilitySettings.number(cfg,"backup_retention_days")));
   long rows=mf.tables().stream().mapToLong(TableEntry::rows).sum();
   return backups.record(a,cmd,new BackupService.BackupRequest("FULL",snapshot,"schema/"+schema,started,finished,0,0,List.of(file.getFileName().toString()),size,digest,keyRef,until));
  }catch(IOException|SQLException e){throw new IllegalStateException("backup_failed",e);}
 }

 /**
  * Independent verification from the artifact itself: INTEGRITY carries the recomputed file digest, INVENTORY and COMPLETENESS come from the
  * manifest checks. The key custody and restore-readiness evidence are the verifier's own and are passed in.
  */
 public Reply verifyArtifact(Actor a,UUID cmd,UUID backupId,Path file,BackupService.Check encryptionKey,BackupService.Check restoreReadiness){
  a.require(Perm.BACKUP_VERIFY);
  Map<String,Object> b=backups.get(a,backupId);
  String recorded=String.valueOf(b.get("digest")).trim();
  String observed;boolean intact;
  try{observed=fileDigest(file);open(file,recorded);intact=true;}
  catch(Violation v){intact=false;observed=safeDigest(file);}
  catch(IOException e){intact=false;observed=null;}
  String ev="artifact:"+file.getFileName();
  List<BackupService.Check> checks=List.of(
   new BackupService.Check("INVENTORY",Files.exists(file)?"PASS":"FAIL",ev,null),
   new BackupService.Check("INTEGRITY",intact?"PASS":"FAIL",ev,observed),
   new BackupService.Check("COMPLETENESS",intact?"PASS":"FAIL",ev+"#manifest",null),
   encryptionKey,restoreReadiness);
  return backups.verify(a,cmd,backupId,new BackupService.Verification(checks));
 }
 static String safeDigest(Path f){try{return fileDigest(f);}catch(IOException e){return null;}}

 /**
  * Restores a VERIFIED backup into a fresh database. The archive is checked first; a tampered or unverified backup is refused and the
  * refusal is audited. The target schema is created from {@code migrations}; data is loaded in one transaction with triggers held, then
  * recounted and re-hashed, and the forced row level security of every table is confirmed before commit.
  */
 public Reply restore(Actor a,UUID cmd,UUID backupId,Path file,Connection target,List<Path> migrations){
  a.require(Perm.RECOVERY_OPERATE);
  Map<String,Object> b=backups.get(a,backupId);
  long version=((Number)b.get("version")).longValue();
  Opened o;
  try{
   if(!"VERIFIED".equals(b.get("status")))throw new Violation("backup_not_verified");
   o=open(file,String.valueOf(b.get("digest")));
  }catch(Violation v){refused(a,cmd,backupId,version,v.code());throw v;}
  catch(IOException e){refused(a,cmd,backupId,version,"backup_unreadable");throw new Violation("backup_tampered");}
  String schema=o.manifest().schema();
  try{
   boolean ac=target.getAutoCommit();target.setAutoCommit(false);
   try(Statement s=target.createStatement()){
    for(Path p:migrations){
     String sql=Files.readString(p).replaceAll("(?m)^\\s*(BEGIN|COMMIT);\\s*$","");
     s.execute(sql);
    }
    if(!tables(target,schema).equals(o.manifest().tables().stream().map(TableEntry::table).toList()))throw new Violation("restore_schema_mismatch");
    s.execute("SET LOCAL session_replication_role = replica");
    CopyManager cm=target.unwrap(PGConnection.class).getCopyAPI();
    for(TableEntry t:o.manifest().tables())
     cm.copyIn("COPY \""+schema+"\".\""+t.table()+"\" FROM STDIN",new ByteArrayInputStream(o.data().get(t.table())));
    s.execute("SET LOCAL session_replication_role = origin");
    for(TableEntry t:o.manifest().tables()){
     byte[] again=copyOut(target,schema,t.table());
     if(lines(again)!=t.rows()||!hex(sha().digest(again)).equals(t.sha256()))throw new Violation("restore_checksum_mismatch");
    }
    try(var rs=s.executeQuery("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='"+schema+"' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)")){
     rs.next();if(rs.getLong(1)!=0)throw new Violation("restore_rls_missing");
    }
    target.commit();
   }catch(Exception e){target.rollback();throw e;}finally{target.setAutoCommit(ac);}
  }catch(Violation v){refused(a,cmd,backupId,version,v.code());throw v;}
  catch(IOException|SQLException e){refused(a,cmd,backupId,version,"restore_failed");throw new IllegalStateException("restore_failed",e);}
  long rows=o.manifest().tables().stream().mapToLong(TableEntry::rows).sum();
  Map<String,Object> res=m("backupId",backupId.toString(),"schema",schema,"tables",o.manifest().tables().size(),"rows",rows,"digest",o.digest());
  db.scoped(a,()->{db.audit(a,cmd,"BACKUP",backupId,"RESTORE","VERIFIED","RESTORED",version,m("tables",o.manifest().tables().size(),"rows",rows));return 0;});
  return new Reply(200,res);
 }
 void refused(Actor a,UUID cmd,UUID backupId,long version,String reason){
  db.scoped(a,()->{db.audit(a,cmd,"BACKUP",backupId,"RESTORE_REFUSED",null,"REFUSED",version,m("reason",reason));return 0;});
 }

 /** When the next full backup is due, from the facility interval and the last full backup recorded for the facility. */
 public Map<String,Object> schedule(Actor a){
  a.require(Perm.BACKUP_READ);
  return db.scoped(a,()->{
   Map<String,Object> cfg=FacilitySettings.current(db);
   long hours=FacilitySettings.number(cfg,"backup_full_interval_hours");
   var last=db.rows("SELECT max(finished_at) AS last FROM medicuria_reliability.backups WHERE kind='FULL' AND status<>'VERIFICATION_FAILED'");
   Object l=last.isEmpty()?null:last.getFirst().get("last");
   Instant now=db.clock.instant();
   Instant due=l==null?now:Instant.parse((String)l).plus(Duration.ofHours(hours));
   return m("intervalHours",hours,"retentionDays",FacilitySettings.number(cfg,"backup_retention_days"),"lastFullAt",l,"nextDueAt",due.toString(),"due",!due.isAfter(now));
  });
 }
}
