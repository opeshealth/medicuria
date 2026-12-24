package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.regex.*;
import java.util.stream.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.Banner;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.medicuria.reliability.BackupConfig.Target;
import org.yaml.snakeyaml.Yaml;

/**
 * The synthetic stack's backup targets, loaded the way reliability-core loads them when deployed: compose.yaml's environment and mounts for
 * reliability-core are read, every container path is mapped to its bind-mounted source, and a Spring context binds {@link BackupConfig}
 * from application.yml plus SPRING_CONFIG_ADDITIONAL_LOCATION. Then every service data schema created by the migrations must be a target,
 * with its own restore database, the restricted logins and secret files that secrets.sh and db-init.sh provide. SYNTHETIC configuration only.
 */
class BackupTargetsContextTest {
 static final Path ROOT=Path.of("../..").toAbsolutePath().normalize(),SYNTHETIC=ROOT.resolve("deploy/synthetic");
 static Map<String,Object> service;
 static Map<String,String> env;
 static ConfigurableApplicationContext ctx;
 static BackupConfig cfg;

 @Configuration(proxyBeanMethods=false) @Import(BackupConfig.class) static class OnlyBackupConfig{}

 @SuppressWarnings("unchecked")
 @BeforeAll static void deployedContext()throws IOException{
  Map<String,Object> compose=new Yaml().load(Files.readString(SYNTHETIC.resolve("compose.yaml")));
  service=(Map<String,Object>)((Map<String,Object>)compose.get("services")).get("reliability-core");
  env=new LinkedHashMap<>();((Map<String,Object>)service.get("environment")).forEach((k,v)->env.put(k,String.valueOf(v)));
  String location=env.get("SPRING_CONFIG_ADDITIONAL_LOCATION");
  assertNotNull(location,"compose.yaml points reliability-core at its targets file");
  // One or more comma-separated file: locations (targets.yml, server-health.yml), each mapped to its bind-mounted source.
  List<String> hostLocations=new ArrayList<>();
  for(String one:location.split(",")){assertTrue(one.startsWith("file:"),one);hostLocations.add("file:"+host(one.substring(5)));}
  Map<String,Object> props=new LinkedHashMap<>();
  props.put("spring.config.additional-location",String.join(",",hostLocations));
  for(String k:List.of("MEDICURIA_RELIABILITY_BACKUP_ARCHIVE_DIR","MEDICURIA_RELIABILITY_BACKUP_SECRETS_DIR"))props.put(k,env.get(k));
  ctx=new SpringApplicationBuilder(OnlyBackupConfig.class).web(WebApplicationType.NONE).bannerMode(Banner.Mode.OFF).logStartupInfo(false).properties(props).run();
  cfg=ctx.getBean(BackupConfig.class);
 }
 @AfterAll static void close(){if(ctx!=null)ctx.close();}

 @SuppressWarnings("unchecked") static List<Map<String,Object>> mounts(){
  return ((List<Object>)service.get("volumes")).stream().filter(Map.class::isInstance).map(m->(Map<String,Object>)m).toList();
 }
 /** The host path of a container path under a bind mount of reliability-core. */
 static Path host(String containerPath){
  for(Map<String,Object> m:mounts()){
   String target=String.valueOf(m.get("target"));
   if("bind".equals(m.get("type"))&&(containerPath.equals(target)||containerPath.startsWith(target+"/")))
    return SYNTHETIC.resolve(String.valueOf(m.get("source"))).resolve(containerPath.substring(target.length()).replaceFirst("^/","")).normalize();
  }
  throw new AssertionError("not bind-mounted into reliability-core: "+containerPath);
 }
 static Map<String,Object> mountAt(String target){return mounts().stream().filter(m->target.equals(m.get("target"))).findFirst().orElseThrow(()->new AssertionError("no mount at "+target));}
 static String db(String jdbcUrl){Matcher m=Pattern.compile("^jdbc:postgresql://postgres:5432/([a-z0-9_]+)$").matcher(jdbcUrl);assertTrue(m.matches(),jdbcUrl);return m.group(1);}

 /** database -> service directory, from db-init.sh (the list it migrates). */
 static Map<String,String> databases()throws IOException{
  Map<String,String> out=new TreeMap<>();
  Matcher m=Pattern.compile("(?m)^\\s*([a-z0-9_]+_synthetic_test)\\) echo ([a-z0-9-]+) ;;").matcher(Files.readString(SYNTHETIC.resolve("init/db-init.sh")));
  while(m.find())out.put(m.group(1),m.group(2));
  // Databases created by the stack's other init scripts (for example staff sign-in) count too: a database the guard cannot see is never backed up.
  for(var e:ADDON_INIT.entrySet()){
   // Literal names (CREATE DATABASE x_synthetic_test) and the DB=x_synthetic_test variable the script then creates.
   Matcher a=Pattern.compile("(?m)(?:CREATE DATABASE |^DB=)([a-z0-9_]+_synthetic_test)\\b").matcher(Files.readString(SYNTHETIC.resolve("init").resolve(e.getKey())));
   while(a.find())out.put(a.group(1),e.getValue());
  }
  return out;
 }
 /** Init scripts other than db-init.sh that create a database, and the service whose migrations build it. */
 static final Map<String,String> ADDON_INIT=Map.of("staff-signin-init.sh","staff-signin","identity-init.sh","identity");
 /** Where a service keeps its SQL: db/migration, except the identity database, whose files are named and ordered by restore-order.txt. */
 static String sqlDir(String serviceDir){return "identity".equals(serviceDir)?"db":"db/migration";}
 /** Databases deliberately not M40 targets, each with its reason. Empty: every database of the stack is a target. */
 static final Map<String,String> RECORDED_EXCLUSIONS=Map.of();
 /** Every database any init script creates (restore_* targets and the templated loop variable aside). */
 static Set<String> createdDatabases()throws IOException{
  Set<String> out=new TreeSet<>(databases().keySet());
  try(Stream<Path> files=Files.list(SYNTHETIC.resolve("init"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sh")).toList()){
    Matcher m=Pattern.compile("CREATE DATABASE \"?([a-z0-9_]+)").matcher(Files.readString(f));
    while(m.find())out.add(m.group(1));
   }
  }
  return out;
 }
 /** The data schemas a service's migrations create tables in (unqualified tables live in public). Cell write fence schemas are excluded. */
 static Set<String> schemas(String serviceDir)throws IOException{
  Set<String> out=new TreeSet<>();
  Pattern table=Pattern.compile("(?i)CREATE\\s+(?:UNLOGGED\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(\"?[a-z0-9_]+\"?)(\\.)?");
  try(Stream<Path> files=Files.list(ROOT.resolve("services").resolve(serviceDir).resolve(sqlDir(serviceDir)))){
   for(Path f:files.filter(p->p.getFileName().toString().matches("identity".equals(serviceDir)?"(?!operations_).*\\.sql":"V\\d+__.*\\.sql")).toList()){
    Matcher m=table.matcher(Files.readString(f,StandardCharsets.UTF_8));
    while(m.find())out.add(m.group(2)!=null?m.group(1).replace("\"","").toLowerCase(Locale.ROOT):"public");
   }
  }
  out.removeIf(s->s.endsWith("_fence"));
  return out;
 }

 @Test void theSpringContextBindsEveryTargetFromTheDeployedFile(){
  assertEquals(24,cfg.targets.size());
  assertEquals(cfg.names().size(),new HashSet<>(cfg.names()).size(),"names are unique");
  assertEquals(Path.of(env.get("MEDICURIA_RELIABILITY_BACKUP_ARCHIVE_DIR")).toAbsolutePath().normalize(),cfg.archiveDir);
  assertEquals(Path.of(env.get("MEDICURIA_RELIABILITY_BACKUP_SECRETS_DIR")).toAbsolutePath().normalize(),cfg.secretsDir);
  assertTrue(cfg.names().containsAll(List.of("reliability","clinical","clinical-nutrition-delivery","operations")));
 }

 @Test void everyServiceDataSchemaIsATargetAndNothingElse()throws IOException{
  Set<String> expected=new TreeSet<>();
  for(var e:databases().entrySet())for(String s:schemas(e.getValue()))expected.add(e.getKey()+"/"+s);
  Set<String> configured=cfg.targets.stream().map(t->db(t.jdbcUrl())+"/"+t.schema()).collect(Collectors.toCollection(TreeSet::new));
  assertEquals(expected,configured);
 }

 @Test void everyDatabaseOfTheStackIsATargetOrARecordedExclusion()throws IOException{
  Set<String> targets=cfg.targets.stream().map(t->db(t.jdbcUrl())).collect(Collectors.toCollection(TreeSet::new));
  Set<String> missing=new TreeSet<>(createdDatabases());
  missing.removeAll(targets);missing.removeAll(RECORDED_EXCLUSIONS.keySet());
  assertEquals(Set.of(),missing,"databases the stack creates that are neither a backup target nor a recorded exclusion");
  assertTrue(targets.contains("signin_synthetic_test"),"staff sign-in (credentials, lockout state, sign-in audit) is backed up");
  assertTrue(targets.contains("identity_synthetic_test"),"identity (real accounts, jobs, approvals) is backed up");
 }

 @Test void eachTargetRestoresIntoItsOwnEmptyDatabaseFromItsOwnMigrations()throws IOException{
  Map<String,String> dbs=databases();
  Set<String> restoreDbs=new HashSet<>();
  for(Target t:cfg.targets){
   String source=db(t.jdbcUrl()),restore=db(t.restoreJdbcUrl());
   assertTrue(restore.startsWith("restore_")&&!dbs.containsKey(restore),t.name()+" restores into a dedicated database");
   assertTrue(restoreDbs.add(restore),t.name()+" shares a restore database");
   assertEquals("/services/"+dbs.get(source)+"/"+sqlDir(dbs.get(source)),t.migrationsDir(),t.name()+" rebuilds from the migrations of the service that owns the database");
   Path dir=host(t.migrationsDir());
   assertFalse(new BackupConfig("","",List.of()).migrations(new Target(t.name(),t.schema(),null,null,null,dir.toString(),null,null,null,null)).isEmpty());
  }
  String initScript=Files.readString(SYNTHETIC.resolve("init/db-init.sh"));
  assertTrue(initScript.contains("CREATE DATABASE $rdb OWNER medicuria_backup_restore"),"db-init.sh creates the restore databases from the targets file");
  assertEquals("/backup",composeDbInitMount(),"db-init reads the same targets file");
 }
 /** The identity files are restored in the order the stack applies them, and by the no-login role they ask for, which identity-init.sh makes. */
 @Test void identityIsRebuiltFromTheFilesTheStackApplies()throws IOException{
  Target t=cfg.target("identity");
  String init=Files.readString(SYNTHETIC.resolve("init/identity-init.sh"));
  Matcher loop=Pattern.compile("for f in (workforce_grant_admin_v1[^;]*);").matcher(init);assertTrue(loop.find());
  List<String> applied=new ArrayList<>(List.of("identity_schema_v1.sql","staff_sessions_v1.sql"));
  for(String f:loop.group(1).replace("\\","").strip().split("\\s+"))applied.add(f+".sql");
  List<String> restored=cfg.migrations(new Target(t.name(),t.schema(),null,null,null,host(t.migrationsDir()).toString(),null,null,null,null)).stream().map(p->p.getFileName().toString()).toList();
  assertEquals(applied,restored);
  assertEquals("medicuria_identity_restore_owner",t.restoreOwnerRole());
  assertTrue(init.contains("role medicuria_identity_restore_owner \"NOLOGIN NOSUPERUSER"),"the owner role of the restored copy cannot sign in");
  assertTrue(init.contains(db(t.restoreJdbcUrl())),"identity-init.sh makes the restore database on a stack that already runs");
 }
 @SuppressWarnings("unchecked") static String composeDbInitMount()throws IOException{
  Map<String,Object> compose=new Yaml().load(Files.readString(SYNTHETIC.resolve("compose.yaml")));
  List<Object> v=(List<Object>)((Map<String,Object>)((Map<String,Object>)compose.get("services")).get("db-init")).get("volumes");
  return v.stream().map(String::valueOf).filter(s->s.startsWith("./backup:")).map(s->s.split(":")[1]).findFirst().orElse("missing");
 }

 @Test void logInsAndSecretsAreTheRestrictedOnesThatTheStackGenerates()throws IOException{
  String secrets=Files.readString(SYNTHETIC.resolve("init/secrets.sh")),init=Files.readString(SYNTHETIC.resolve("init/db-init.sh"));
  for(Target t:cfg.targets){
   assertEquals("medicuria_backup_reader",t.readerUser());
   assertEquals("medicuria_backup_restore",t.restoreUser());
   assertTrue(t.readerSecretRef().matches(BackupConfig.REF)&&t.restoreSecretRef().matches(BackupConfig.REF));
   assertTrue(secrets.contains("\"$OUT/reliability-core/backup/"+t.readerSecretRef()+"\""),"secrets.sh writes "+t.readerSecretRef());
   assertTrue(secrets.contains("\"$OUT/reliability-core/backup/"+t.restoreSecretRef()+"\""),"secrets.sh writes "+t.restoreSecretRef());
  }
  assertTrue(secrets.contains("\"$OUT/reliability-core/backup/$FACILITY.synthetic-backup-1\""),"a key named <facility>.<key reference>");
  assertTrue(init.contains("medicuria_backup_reader) $PSQL -d postgres -c \"CREATE ROLE $role LOGIN INHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION BYPASSRLS"));
  assertTrue(init.contains("medicuria_backup_restore) $PSQL -d postgres -c \"CREATE ROLE $role $ATTRS"),"restore login: NOBYPASSRLS, NOSUPERUSER");
  // The secret directory is the reliability-core subpath of the stack's secret volume, read only.
  Map<String,Object> sec=mountAt("/run/medicuria");
  assertEquals("secrets",sec.get("source"));assertEquals(Boolean.TRUE,sec.get("read_only"));
  assertTrue(env.get("MEDICURIA_RELIABILITY_BACKUP_SECRETS_DIR").startsWith("/run/medicuria/"));
  // The archive is a writable named volume of its own, not the secret volume and not the container's read-only root.
  Map<String,Object> archive=mountAt(env.get("MEDICURIA_RELIABILITY_BACKUP_ARCHIVE_DIR"));
  assertEquals("volume",archive.get("type"));assertEquals("backup-archive",archive.get("source"));assertNotEquals(Boolean.TRUE,archive.get("read_only"));
 }
}
