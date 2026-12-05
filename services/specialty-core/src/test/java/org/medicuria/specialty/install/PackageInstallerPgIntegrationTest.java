package org.medicuria.specialty.install;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.install.PackageInstaller.*;

/** Opt-in scratch-cluster test. Never drops schemas, provisions accounts or uses real clinical data.
 * This suite requires PostgreSQL 18.6, three already provisioned disposable-cluster roles and an empty named database.
 * The cryptographic artifacts and authority adapter are synthetic only. */
class PackageInstallerPgIntegrationTest {
 static final String INSTALLER="medicuria_specialty_installer", RUNTIME="medicuria_specialty_runtime";
 static String env(String k){String v=System.getenv(k);if(v==null||v.isBlank())throw new IllegalStateException("missing test setting "+k);return v;}
 static String scalar(DataSource ds,String sql)throws Exception{try(var c=ds.getConnection();var s=c.createStatement();var r=s.executeQuery(sql)){assertTrue(r.next());return r.getString(1);}}
 static boolean booleanScalar(DataSource ds,String sql)throws Exception{try(var c=ds.getConnection();var st=c.createStatement();var r=st.executeQuery(sql)){assertTrue(r.next());return r.getBoolean(1);}}
 static void apply(DataSource ds,Path file)throws Exception{try(var c=ds.getConnection();var s=c.createStatement()){s.execute(Files.readString(file));}}
 static void execute(DataSource ds,String sql)throws Exception{try(var c=ds.getConnection();var s=c.createStatement()){s.execute(sql);}}
 static Actor actor(Scope s){return new Actor(s,UUID.randomUUID(),Set.of(PERMISSION),Instant.now().plusSeconds(600));}
 static String scopeSql(Scope s){return "SELECT set_config('medicuria.cell','"+s.cell()+"',true),set_config('medicuria.facility','"+s.facility()+"',true)";}
 @Test void freshMigrationScopedInstallReplayImmutabilityAndWriteFence()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_INSTALL_PG_TEST")),"explicit scratch installer opt-in required");
  String url=env("MEDICURIA_M17_TEST_JDBC_URL");
  DataSource admin=new DriverManagerDataSource(url,env("MEDICURIA_M17_TEST_ADMIN_USER"),env("MEDICURIA_M17_TEST_ADMIN_PASSWORD"));
  DataSource installer=new DriverManagerDataSource(url,INSTALLER,env("MEDICURIA_M17_TEST_INSTALLER_PASSWORD"));
  DataSource runtime=new DriverManagerDataSource(url,RUNTIME,env("MEDICURIA_M17_TEST_RUNTIME_PASSWORD"));
  assertTrue(scalar(admin,"SELECT current_database()").matches("medicuria_m17_install_[a-z0-9_]+"),"dedicated scratch database required");
  assertEquals("180006",scalar(admin,"SHOW server_version_num"),"repository-qualified version required");
  assertTrue(booleanScalar(admin,"SELECT rolsuper FROM pg_roles WHERE rolname=current_user"));
  assertTrue(booleanScalar(admin,"SELECT to_regnamespace('medicuria_specialty') IS NULL AND to_regnamespace('medicuria_specialty_fence') IS NULL"),"empty scratch schemas only");
  try(var files=Files.list(Path.of("db","migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())apply(admin,f);}
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty.compiled_definition_installations"));
  assertEquals("8",scalar(admin,"SELECT count(*) FROM medicuria_specialty.package_definitions"));
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty_fence.m39_unfenced_tables()"));
  assertTrue(booleanScalar(admin,"SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_specialty.compiled_definition_installations'::regclass"));
  assertFalse(booleanScalar(admin,"SELECT has_table_privilege('"+INSTALLER+"','medicuria_specialty.compiled_definition_installations','INSERT')"),"no automatic install grant");
  assertFalse(booleanScalar(admin,"SELECT has_table_privilege('"+RUNTIME+"','medicuria_specialty.compiled_definition_installations','INSERT')"));
  PackageInstallerLocalChecks.drafts=Path.of("..","..","registers","m17-package-drafts-v1");
  var a=actor(new Scope(UUID.randomUUID(),UUID.randomUUID()));
  var request=PackageInstallerLocalChecks.initial();
  var service=new PackageInstaller(new JdbcInstallationStore(installer),PackageInstallerLocalChecks::evidence,Clock.systemUTC(),PackageInstallerLocalChecks::reviewSource);
  // Before test-only grants, fail closed, no implicit provisioning.
  assertThrows(Refused.class,()->service.install(a,request));
  apply(admin,Path.of("..","..","tools","m17_install","installer-role-grants.REVIEW_ONLY.sql"));
  for(String table:List.of("episodes","assessments","package_activations","pathways","record_correlations","audit_events","outbox"))
   assertFalse(booleanScalar(admin,"SELECT has_table_privilege('"+INSTALLER+"','medicuria_specialty."+table+"','INSERT')"));
  // Only after commissioning the scratch login; the test authority is NOT a real M30/SEDM adapter.
  assertEquals("installation_authority_not_commissioned",assertThrows(Refused.class,()->new PackageInstaller(new JdbcInstallationStore(installer),UNCOMMISSIONED,Clock.systemUTC()).install(a,request)).code);
  assertThrows(Refused.class,()->new PackageInstaller(new JdbcInstallationStore(runtime),PackageInstallerLocalChecks::evidence,Clock.systemUTC(),PackageInstallerLocalChecks::reviewSource).install(a,request));
  var first=service.install(a,request);var replay=service.install(a,request);
  assertFalse(first.replay());assertTrue(replay.replay());assertEquals(first.receipt(),replay.receipt());
  assertEquals("1",scalar(admin,"SELECT count(*) FROM medicuria_specialty.compiled_definition_installations"));
  assertEquals("1",scalar(admin,"SELECT count(*) FROM medicuria_specialty.audit_events WHERE action='DEFINITION_INSTALLED_INACTIVE'"));
  assertEquals("1",scalar(admin,"SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.definition.installed_inactive'"));
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty.episodes"));
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty.package_activations"));
  assertEquals("0",scalar(installer,"SELECT count(*) FROM medicuria_specialty.compiled_definition_installations"),"scope absent => no records");
  assertThrows(SQLException.class,()->execute(installer,"UPDATE medicuria_specialty.compiled_definition_installations SET disposition='INSTALLED_INACTIVE'"));
  assertThrows(SQLException.class,()->execute(admin,"DELETE FROM medicuria_specialty.compiled_definition_installations"));
  var other=actor(new Scope(a.scope().cell(),UUID.randomUUID()));
  try(var c=installer.getConnection();var st=c.createStatement()){
   c.setAutoCommit(false);st.execute(scopeSql(other.scope()));try(var result=st.executeQuery("SELECT count(*) FROM medicuria_specialty.compiled_definition_installations")){assertTrue(result.next());assertEquals(0,result.getInt(1));}c.rollback();
  }
  // Verify real concurrent duplicate protection (one new commit, remaining historical replay).
  var competing=PackageInstallerLocalChecks.synthetic("M17-P10","ENT_AUDIOLOGY",1,"");
  var pool=Executors.newFixedThreadPool(4);try{
   List<Future<Outcome>> tasks=new ArrayList<>();for(int i=0;i<8;i++)tasks.add(pool.submit(()->service.install(a,competing)));
   Set<UUID> ids=new HashSet<>();int fresh=0;for(var f:tasks){var o=f.get(30,TimeUnit.SECONDS);ids.add(o.receipt().installId());if(!o.replay())fresh++;}assertEquals(1,ids.size());assertEquals(1,fresh);
  }finally{pool.shutdownNow();}
  var legacy=PackageInstallerLocalChecks.synthetic("M17-P03","CARDIOLOGY",2,InstallCatalog.LEGACY.get("CARDIOLOGY"));
  assertEquals(2,service.install(a,legacy).receipt().revision());
  assertEquals("8",scalar(admin,"SELECT count(*) FROM medicuria_specialty.package_definitions"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.compiled_definition_installations"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.definition.installed_inactive'"));
  // Exercise the actual deferred constraint at commit using the real JDBC transaction.
  // Use a five-second grant and delay AFTER successful append, before commit. Never force constraints early.
  var expiringRequest=PackageInstallerLocalChecks.synthetic("M17-P13","NEUROLOGY",1,"");
  var expiringActor=new Actor(a.scope(),UUID.randomUUID(),Set.of(PERMISSION),Instant.now().plusSeconds(5));
  Store delayed=new Store(){
   @Override public <T>T inScope(Actor who,Work<T> work){
    return new JdbcInstallationStore(installer).inScope(who,tx->{
     T result=work.run(tx);
     long remaining=Duration.between(Instant.now(),expiringActor.grantExpires()).toMillis();
     try{Thread.sleep(Math.max(0,remaining)+300);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IllegalStateException(e);}
     return result;
    });
   }
  };
  var expiring=new PackageInstaller(delayed,PackageInstallerLocalChecks::evidence,Clock.systemUTC(),PackageInstallerLocalChecks::reviewSource);
  assertEquals("install_outcome_unknown",assertThrows(Refused.class,()->expiring.install(expiringActor,expiringRequest)).code,"deferred commit refusal must never report success");
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.compiled_definition_installations"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.audit_events WHERE action='DEFINITION_INSTALLED_INACTIVE'"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.definition.installed_inactive'"));
  // Switch this disposable database to fleet mode. An installer without verified placement MUST refuse to write.
  try(var c=admin.getConnection();var s=c.prepareStatement("INSERT INTO medicuria_specialty_fence.m39_cell_route_fence(route_key,cell_id,facility_id,placement_epoch,directory_version,state) VALUES('m17-install-test',?,?,1,1,'ACTIVE')")){
   s.setObject(1,a.scope().cell());s.setObject(2,a.scope().facility());s.executeUpdate();
  }
  assertThrows(Refused.class,()->service.install(a,PackageInstallerLocalChecks.synthetic("M17-P11","NEPHROLOGY_DIALYSIS",1,"")));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.compiled_definition_installations"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.definition.installed_inactive'"));
  // Keep database for inspection; scratch owner is responsible for cleanup.
 }
}
