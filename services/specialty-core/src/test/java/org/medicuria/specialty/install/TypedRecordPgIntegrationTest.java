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
import static org.medicuria.specialty.install.TypedRecordService.*;
import static org.medicuria.specialty.install.TypedSubmissionValidator.*;

/** Opt-in review test, not run by default. Requires an EMPTY synthetic PostgreSQL 18.6
 * database and independently provisioned disposable roles. No hospital data, no role creation,
 * no schema drop, no production grants. The authority below is explicitly a test double. */
class TypedRecordPgIntegrationTest {
 static final String WRITER="medicuria_specialty_typed_writer", COMMISSIONER="medicuria_specialty_typed_commissioner";
 static String env(String key){String v=System.getenv(key);if(v==null||v.isBlank())throw new IllegalStateException("missing test setting: "+key);return v;}
 static DataSource ds(String role,String passwordEnv){return new DriverManagerDataSource(env("MEDICURIA_M17_TEST_JDBC_URL"),role,env(passwordEnv));}
 static void sql(DataSource ds,String q,Object... args)throws Exception{try(var c=ds.getConnection();var s=c.prepareStatement(q)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.execute();}}
 static String scalar(DataSource ds,String q)throws Exception{try(var c=ds.getConnection();var s=c.createStatement();var r=s.executeQuery(q)){assertTrue(r.next());return r.getString(1);}}
 static boolean flag(DataSource ds,String q)throws Exception{try(var c=ds.getConnection();var s=c.createStatement();var r=s.executeQuery(q)){assertTrue(r.next());return r.getBoolean(1);}}
 static void scope(Connection c,PackageInstaller.Scope scope)throws SQLException{try(var s=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){s.setString(1,scope.cell().toString());s.setString(2,scope.facility().toString());s.execute();}}
 static UUID id(){return UUID.randomUUID();}
 static void insertBinding(DataSource commissioner,PackageInstaller.Scope scope,UUID bind,UUID ep,UUID patient,UUID installed,String digest,UUID activation)throws Exception{
  try(var c=commissioner.getConnection()){c.setAutoCommit(false);scope(c,scope);try(var s=c.prepareStatement("INSERT INTO medicuria_specialty.typed_episode_bindings(id,cell_id,facility_id,episode_id,patient_ref,package_code,installation_id,definition_revision,definition_sha256,activation_ref,commissioned_by,commissioning_evidence_sha256) VALUES(?,?,?,?,?,'CARDIOLOGY',?,2,?,?,?,?)")){
   Object[] a={bind,scope.cell(),scope.facility(),ep,patient,installed,digest,activation,id(),"a".repeat(64)};for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}c.commit();}
 }
 static final class SyntheticAuthority implements AuthorityPort {
  boolean denied;final UUID assignment=id();
  public Lease open(PackageInstaller.Actor a,UUID episode,Purpose purpose,Instant now){return new Lease(){
   public Context contextFor(PackageInstaller.Actor actor,Binding b,Request r,int head,Instant n){return new Context(actor.scope(),actor.id(),b.patient(),b.episode(),assignment,b.packageCode(),b.revision(),b.digest(),r.stage(),head,n.plusSeconds(25));}
   public boolean mayReadReceipt(PackageInstaller.Actor actor,Receipt r,Instant n){return !denied;}
   public boolean context(Context c,Request r,TypedDefinition.Compiled s,Instant n){return !denied;}
   public boolean field(Context c,TypedDefinition.Field f,Object value,Instant n){return !denied;}
   public boolean code(Context c,TypedDefinition.Field f,Code v,Instant n){return !denied&&"TEST_CODE".equals(v.code());}
   public ReferenceProof reference(Context c,TypedDefinition.Field f,Reference r,Instant n){boolean facility=r.recordId().equals(TypedClinicalLocalChecks.ASSIGNMENT);return new ReferenceProof(c.scope(),r,facility?null:c.patient(),facility?null:c.episode(),"CONFIRMED",n,n.plusSeconds(20));}
   public CommitProof prepareCommit(PackageInstaller.Actor actor,Binding b,Request r,Context c,Validation v,Instant n){if(denied)return null;return new CommitProof(actor.scope(),actor.id(),assignment,b.id(),b.episode(),b.patient(),b.activationRef(),r.stage(),r.expectedContentRevision(),b.digest(),v.requestDigest(),"b".repeat(64),n,n.plusSeconds(15));}
   public void close(){}
  };}
 }
 static Map<String,Object> request(TypedDefinition.Compiled c,UUID patient,UUID ep,int rev){var r=TypedClinicalLocalChecks.submission(c,"ASSESSMENT");r.put("commandId",id().toString());r.put("episodeRef",ep.toString());r.put("patientRef",patient.toString());r.put("expectedContentRevision",rev);r.put("occurredAt",Instant.now().minusSeconds(2).toString());return r;}
 @Test void migrationsAndTypedRecordRoundTrip()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_TYPED_PG_TEST")),"explicit empty synthetic database opt-in required");
  DataSource admin=ds(env("MEDICURIA_M17_TEST_ADMIN_USER"),"MEDICURIA_M17_TEST_ADMIN_PASSWORD"),writer=ds(WRITER,"MEDICURIA_M17_TEST_TYPED_WRITER_PASSWORD"),commissioner=ds(COMMISSIONER,"MEDICURIA_M17_TEST_TYPED_COMMISSIONER_PASSWORD"),installer=ds("medicuria_specialty_installer","MEDICURIA_M17_TEST_INSTALLER_PASSWORD");
  assertTrue(scalar(admin,"SELECT current_database()").matches("medicuria_m17_typed_[a-z0-9_]+"));assertEquals("180006",scalar(admin,"SHOW server_version_num"));assertTrue(flag(admin,"SELECT rolsuper FROM pg_roles WHERE rolname=current_user"));
  assertTrue(flag(admin,"SELECT to_regnamespace('medicuria_specialty') IS NULL AND to_regnamespace('medicuria_specialty_fence') IS NULL"),"empty synthetic schemas only");
  DataSource migrationOwner=admin;
  if("1".equals(System.getenv("MEDICURIA_M17_RESTRICTED_OWNER_TEST"))){
   migrationOwner=ds("medicuria_m17_test_migrator","MEDICURIA_M17_TEST_MIGRATOR_PASSWORD");
   assertTrue(flag(migrationOwner,"SELECT current_user='medicuria_m17_test_migrator' AND session_user=current_user AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolinherit AND NOT rolreplication FROM pg_roles WHERE rolname=current_user"));
  }
  try(var files=Files.list(Path.of("db","migration"));var c=migrationOwner.getConnection();var statement=c.createStatement()){for(var f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())statement.execute(Files.readString(f));}
  if(migrationOwner!=admin)assertEquals("medicuria_m17_test_migrator",scalar(admin,"SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='medicuria_specialty.audit_typed_record()'::regprocedure"));
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty_fence.m39_unfenced_tables()"));
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty.typed_clinical_records"));
  for(String t:List.of("typed_episode_bindings","typed_clinical_records"))assertTrue(flag(admin,"SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_specialty."+t+"'::regclass"));
  assertFalse(flag(admin,"SELECT has_table_privilege('"+WRITER+"','medicuria_specialty.typed_clinical_records','INSERT')"));
  // Scratch-only grants; production provisioning is deliberately NOT implemented.
  // Reuse the exact installer grant + legacy metadata RLS policy, not a partial GRANT.
  try(var c=admin.getConnection();var st=c.createStatement()){
   st.execute(Files.readString(Path.of("..","..","tools","m17_install","installer-role-grants.REVIEW_ONLY.sql")));
  }
  assertEquals("8",scalar(installer,"SELECT count(*) FROM medicuria_specialty.package_definitions"));
  sql(admin,"GRANT USAGE ON SCHEMA medicuria_specialty TO "+WRITER+","+COMMISSIONER);
  sql(admin,"GRANT SELECT,INSERT ON medicuria_specialty.typed_episode_bindings TO "+COMMISSIONER);
  sql(admin,"GRANT SELECT ON medicuria_specialty.typed_episode_bindings TO "+WRITER);
  sql(admin,"GRANT SELECT(id,cell_id,facility_id,status) ON medicuria_specialty.episodes TO "+WRITER);
  sql(admin,"GRANT SELECT(id,cell_id,facility_id,package_id,definition_utf8) ON medicuria_specialty.compiled_definition_installations TO "+WRITER);
  sql(admin,"GRANT SELECT(id,cell_id,facility_id,actor_id,command_id,binding_id,episode_id,patient_ref,stage,content_revision,definition_sha256,request_sha256,recorded_at,supersedes_id), INSERT(id,cell_id,facility_id,actor_id,command_id,binding_id,episode_id,patient_ref,stage,content_revision,definition_sha256,request_sha256,request_utf8,supersedes_id,assignment_id,activation_ref,authority_evidence_sha256,authority_checked_at,authority_valid_until,grant_expires_at) ON medicuria_specialty.typed_clinical_records TO "+WRITER);
  PackageInstallerLocalChecks.drafts=Path.of("..","..","registers","m17-package-drafts-v1");
  var scope=new PackageInstaller.Scope(id(),id());var a=new PackageInstaller.Actor(scope,id(),Set.of(PackageInstaller.PERMISSION,WRITE,RECEIPT),Instant.now().plusSeconds(600));
  var candidate=PackageInstallerLocalChecks.synthetic("M17-P03","CARDIOLOGY",2,InstallCatalog.LEGACY.get("CARDIOLOGY"));
  var compiled=TypedDefinition.compile(candidate.definition(),PackageInstallerLocalChecks.reviewSource("M17-P03",2));
  var installed=new PackageInstaller(new JdbcInstallationStore(installer),PackageInstallerLocalChecks::evidence,Clock.systemUTC(),PackageInstallerLocalChecks::reviewSource).install(a,candidate).receipt();
  UUID path=id(),ep=id(),patient=id(),bind=id(),activation=id();
  // Seed an already assessed synthetic legacy episode. No first-assessment transition is claimed.
  sql(admin,"INSERT INTO medicuria_specialty.pathways(id,cell_id,facility_id,package_code,pathway_code,pathway_version,label_en,label_fr,protocol_ref,proposed_by) VALUES(?,?,?,'CARDIOLOGY','SYNTH_PATH',1,'Test','Essai','SYNTHETIC',?)",path,scope.cell(),scope.facility(),id());
  sql(admin,"INSERT INTO medicuria_specialty.episodes(id,cell_id,facility_id,patient_ref,package_code,pathway_id,responsible_clinician,episode_start,enrolled_by,status,assessed_at,treatment_started_at) VALUES(?,?,?,?,'CARDIOLOGY',?,?,current_date,?,'TREATMENT_FOLLOWUP',clock_timestamp(),clock_timestamp())",ep,scope.cell(),scope.facility(),patient,path,id(),id());
  assertThrows(SQLException.class,()->insertBinding(commissioner,scope,id(),ep,id(),installed.installId(),compiled.digest(),activation));
  insertBinding(commissioner,scope,bind,ep,patient,installed.installId(),compiled.digest(),activation);
  var gate=new SyntheticAuthority();var service=new TypedRecordService(new JdbcTypedRecordStore(writer),gate,PackageInstallerLocalChecks::reviewSource,Clock.systemUTC());
  var first=TypedClinicalLocalChecks.bytes(request(compiled,patient,ep,0));var saved=service.submit(a,first);assertEquals(1,saved.receipt().revision());assertFalse(saved.replay());assertTrue(service.submit(a,first).replay());assertEquals(saved.receipt(),service.lookup(a,ep,saved.receipt().command()).orElseThrow());
  var correction=request(compiled,patient,ep,1);correction.put("supersedesId",saved.receipt().record().toString());correction.put("correctionReason","Synthetic correction");assertEquals(2,service.submit(a,TypedClinicalLocalChecks.bytes(correction)).receipt().revision());
  assertThrows(PackageInstaller.Refused.class,()->service.submit(a,TypedClinicalLocalChecks.bytes(request(compiled,patient,ep,0))));
  gate.denied=true;assertThrows(PackageInstaller.Refused.class,()->service.lookup(a,ep,saved.receipt().command()));gate.denied=false;
  var other=new PackageInstaller.Actor(new PackageInstaller.Scope(scope.cell(),id()),a.id(),a.grants(),a.grantExpires());assertTrue(service.lookup(other,ep,saved.receipt().command()).isEmpty());
  var next=TypedClinicalLocalChecks.bytes(request(compiled,patient,ep,2));var pool=Executors.newFixedThreadPool(4);try{List<Future<Outcome>> all=new ArrayList<>();for(int i=0;i<8;i++)all.add(pool.submit(()->service.submit(a,next)));int newCount=0;Set<UUID> ids=new HashSet<>();for(var f:all){var x=f.get(30,TimeUnit.SECONDS);ids.add(x.receipt().record());if(!x.replay())newCount++;}assertEquals(1,ids.size());assertEquals(1,newCount);}finally{pool.shutdownNow();}
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.typed_clinical_records"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.typed_record.recorded'"));
  assertEquals("3",scalar(admin,"SELECT count(*) FROM medicuria_specialty.audit_events WHERE action IN ('TYPED_RECORD_RECORDED','TYPED_RECORD_CORRECTED')"));
  assertEquals("0",scalar(writer,"SELECT count(id) FROM medicuria_specialty.typed_clinical_records"));
  assertThrows(SQLException.class,()->scalar(writer,"SELECT request_utf8 FROM medicuria_specialty.typed_clinical_records"));
  assertThrows(SQLException.class,()->sql(admin,"UPDATE medicuria_specialty.typed_clinical_records SET content_revision=4"));
  assertThrows(SQLException.class,()->sql(admin,"DELETE FROM medicuria_specialty.typed_episode_bindings"));
  // No automatic role activation or new legacy episode lifecycle; keep the scratch DB for evidence.
  assertEquals("1",scalar(admin,"SELECT count(*) FROM medicuria_specialty.episodes"));
  assertEquals("0",scalar(admin,"SELECT count(*) FROM medicuria_specialty.assessments"));
 }
}
