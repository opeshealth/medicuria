package org.medicuria.reliability;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.*;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.medicuria.reliability.domain.Domain.Violation;

/**
 * Where backups come from and go to, and where their secrets live. Every service database or schema to back up is one entry of
 * {@code medicuria.reliability.backup.targets}; nothing about a target is fixed in code. Passwords and encryption keys are files in the
 * mounted secret directory, read at use (a rotated secret works without a restart) and never logged, stored or returned.
 * Encryption keys are named {@code <facility id>.<key reference>} so a facility can only ever name its own key.
 */
@Component
public class BackupConfig {
 /**
  * One database schema to back up. The reader needs SELECT on every table and BYPASSRLS (read-only, never superuser); the restore role owns the empty target database.
  * restoreOwnerRole (optional): a no-login role the restore works as, for a schema whose files accept only a no-login owner (identity).
  */
 public record Target(String name,String schema,String jdbcUrl,String readerUser,String readerSecretRef,String migrationsDir,String restoreJdbcUrl,String restoreUser,String restoreSecretRef,String restoreOwnerRole){}
 static final String REF="[a-z0-9][a-z0-9._-]{1,80}";
 final Path archiveDir,secretsDir;final List<Target> targets;
 /** The hospital's time zone (medicuria.reliability.facility-zone), for the time the nightly backup starts. */
 java.time.ZoneId zone=java.time.ZoneOffset.UTC;
 @org.springframework.beans.factory.annotation.Autowired public BackupConfig(Environment env){
  this(Binder.get(env).bind("medicuria.reliability.backup.archive-dir",String.class).orElse(""),
   Binder.get(env).bind("medicuria.reliability.backup.secrets-dir",String.class).orElse(""),
   Binder.get(env).bind("medicuria.reliability.backup.targets",Bindable.listOf(Target.class)).orElse(List.of()));
  Binder.get(env).bind("medicuria.reliability.facility-zone",String.class).ifBound(z->this.zone=java.time.ZoneId.of(z));
 }
 /** Checks the databases to back up at start-up. Names are limited to plain characters because they become part of file names and SQL. */
 public BackupConfig(String archiveDir,String secretsDir,List<Target> targets){
  this.archiveDir=archiveDir==null||archiveDir.isBlank()?null:Path.of(archiveDir).toAbsolutePath().normalize();
  this.secretsDir=secretsDir==null||secretsDir.isBlank()?null:Path.of(secretsDir).toAbsolutePath().normalize();
  Set<String> names=new HashSet<>();
  for(Target t:targets)if(t.name()==null||!t.name().matches("[a-z][a-z0-9_-]{1,59}")||!names.add(t.name())||t.schema()==null||!t.schema().matches("[a-z_][a-z0-9_]{0,62}")
    ||t.restoreOwnerRole()!=null&&!t.restoreOwnerRole().matches("[a-z_][a-z0-9_]{0,62}"))
   throw new IllegalStateException("backup_target_invalid");
  this.targets=List.copyOf(targets);
 }
 /** One facility whose backups run without a person. */
 public record AutoScope(UUID cell,UUID facility,String keyRef){}
 /**
  * The facilities to back up automatically: one "cell facility key-reference" line each in the secret file {@code auto-scopes}, read at use.
  * No file means none. A malformed line stops the whole list rather than silently skipping a hospital.
  */
 List<AutoScope> autoScopes(){
  if(secretsDir==null)return List.of();
  Path f=secretsDir.resolve("auto-scopes");
  try{
   if(!Files.isRegularFile(f))return List.of();
   if(Files.size(f)>65536)throw new IllegalStateException("backup_auto_scope_invalid");
   List<AutoScope> out=new ArrayList<>();
   for(String line:Files.readAllLines(f,StandardCharsets.UTF_8)){
    if(line.isBlank()||line.startsWith("#"))continue;
    String[] p=line.strip().split("\\s+");
    if(p.length!=3||!p[2].matches(REF))throw new IllegalStateException("backup_auto_scope_invalid");
    try{out.add(new AutoScope(UUID.fromString(p[0]),UUID.fromString(p[1]),p[2]));}catch(IllegalArgumentException e){throw new IllegalStateException("backup_auto_scope_invalid");}
   }
   return out;
  }catch(IOException e){throw new IllegalStateException("backup_auto_scope_invalid");}
 }
 /** The key reference this facility's automatic backups use, so that nobody has to know it to take one by hand; null when none is set up. Never the key. */
 String facilityKeyRef(UUID cell,UUID facility){
  try{return autoScopes().stream().filter(s->s.cell().equals(cell)&&s.facility().equals(facility)).map(AutoScope::keyRef).findFirst().orElse(null);}
  catch(IllegalStateException e){return null;}
 }
 public List<String> names(){return targets.stream().map(Target::name).toList();}
 Target target(String name){return targets.stream().filter(t->t.name().equals(name)).findFirst().orElseThrow(()->new Violation("backup_target_unknown"));}
 Path archive(String file){
  if(archiveDir==null)throw new Violation("backup_storage_unavailable");
  if(file==null||!file.matches("[A-Za-z0-9._-]{1,160}"))throw new Violation("backup_tampered");
  return archiveDir.resolve(file);
 }
 private byte[] secret(String name){
  if(secretsDir==null)throw new Violation("backup_key_unavailable");
  Path f=secretsDir.resolve(name).normalize();
  if(!f.getParent().equals(secretsDir))throw new Violation("backup_key_unavailable");
  try{if(!Files.isRegularFile(f)||Files.size(f)>4096)throw new Violation("backup_key_unavailable");return Files.readAllBytes(f);}
  catch(IOException e){throw new Violation("backup_key_unavailable");}
 }
 /** AES-256 key of the facility, base64 in the secret file. Missing, unreadable or wrong length fails closed. */
 byte[] encryptionKey(UUID facility,String keyRef){
  if(keyRef==null||!keyRef.matches(REF))throw new Violation("backup_key_unavailable");
  try{
   byte[] k=Base64.getDecoder().decode(new String(secret(facility+"."+keyRef),StandardCharsets.US_ASCII).strip());
   if(k.length!=32)throw new Violation("backup_key_unavailable");
   return k;
  }catch(IllegalArgumentException e){throw new Violation("backup_key_unavailable");}
 }
 private String password(String ref){
  if(ref==null||!ref.matches(REF))throw new Violation("backup_credentials_unavailable");
  try{String p=new String(secret(ref),StandardCharsets.UTF_8).strip();if(p.isEmpty())throw new Violation("backup_credentials_unavailable");return p;}
  catch(Violation v){throw new Violation("backup_credentials_unavailable");}
 }
 /** A secret the service presents to another component of the deployment (never a database login). */
 String apiSecret(String ref){return password(ref);}
 /**
  * The login is bounded, so a database that stops while it is being opened is tried again instead of waited for without end. A backup or a restore may
  * read for long, so an answer has no limit here (no socketTimeout); keep-alive ends a connection whose other side is gone. A value in the address wins.
  */
 static Properties login(String user,String password){
  Properties p=new Properties();
  if(user!=null)p.setProperty("user",user);
  p.setProperty("password",password);
  p.setProperty("loginTimeout","10");p.setProperty("connectTimeout","10");p.setProperty("tcpKeepAlive","true");p.setProperty("logServerErrorDetail","false");
  return p;
 }
 Connection reader(Target t)throws SQLException{return DriverManager.getConnection(t.jdbcUrl(),login(t.readerUser(),password(t.readerSecretRef())));}
 Connection restorer(Target t)throws SQLException{
  if(t.restoreJdbcUrl()==null||t.restoreJdbcUrl().isBlank())throw new Violation("restore_target_unavailable");
  return DriverManager.getConnection(t.restoreJdbcUrl(),login(t.restoreUser(),password(t.restoreSecretRef())));
 }
 /** Files that carry no version number name their order in this file of the same folder, one file name per line. */
 static final String ORDER_FILE="restore-order.txt";
 /** The database scripts used to rebuild an empty copy before a restore, in the order of the order file, or by number when there is none. */
 List<Path> migrations(Target t){
  if(t.migrationsDir()==null||t.migrationsDir().isBlank())throw new Violation("restore_target_unavailable");
  Path order=Path.of(t.migrationsDir(),ORDER_FILE);
  if(Files.isRegularFile(order))try{
   List<Path> out=new ArrayList<>();
   for(String line:Files.readAllLines(order,StandardCharsets.UTF_8)){
    if(line.isBlank()||line.startsWith("#"))continue;
    Path f=Path.of(t.migrationsDir(),line.strip());
    if(!line.strip().matches("[A-Za-z0-9_]+\\.sql")||!Files.isRegularFile(f)||out.contains(f))throw new Violation("restore_target_unavailable");
    out.add(f);
   }
   if(out.isEmpty())throw new Violation("restore_target_unavailable");
   return out;
  }catch(IOException e){throw new Violation("restore_target_unavailable");}
  try(var s=Files.list(Path.of(t.migrationsDir()))){
   List<Path> out=s.filter(p->p.getFileName().toString().matches("V\\d+__[A-Za-z0-9_]+\\.sql")).sorted(Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().substring(1,p.getFileName().toString().indexOf("__"))))).toList();
   if(out.isEmpty())throw new Violation("restore_target_unavailable");
   return out;
  }catch(IOException e){throw new Violation("restore_target_unavailable");}
 }
}
