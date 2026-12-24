package org.medicuria.longitudinal;

import com.sun.net.httpserver.HttpServer;
import java.lang.reflect.Proxy;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M05 staff worklist "notes awaiting my signature" on REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role with FORCE RLS (V218/R218).
 * Drives the existing NoteActions through LongitudinalJdbcPersistence, then reads over loopback HTTP through bearer admission. Synthetic data only.
 */
final class NoteSignatureWorklistPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection")&&(a==null||a.length==0))return runtime();
   throw new UnsupportedOperationException(m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "kms-test";}public SecretKey activeKey(){return KEY;}public SecretKey resolve(String id){return KEY;}};
 private static final Set<String> ALL=Set.of("encounter.write","note.write","note.sign","note.cosign","note.error.flag");

 private final UUID AUTHOR=UUID.randomUUID(),REVIEWER=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final Actor author=new Actor(AUTHOR,ALL),reviewer=new Actor(REVIEWER,ALL);
 private final ClinicalCaseCore core=new ClinicalCaseCore(new LongitudinalJdbcPersistence(source(),KEYS));
 private int tick=0;
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final Map<String,TrustedAccessContext> people=new ConcurrentHashMap<>();

 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private long revision()throws SQLException{return count("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",scope.encounter());}
 private Command cmd()throws SQLException{return new Command(UUID.randomUUID(),revision(),Instant.parse("2026-10-31T09:00:00Z").plusSeconds(++tick));}
 private void enc(Actor who,String op)throws SQLException{EncounterActions.run(core,scope,who,cmd(),op,Map.of());}
 private void note(Actor who,String op,Map<String,String> arg)throws SQLException{NoteActions.run(core,scope,who,cmd(),op,arg);}
 private static Map<String,String> n(UUID id,String...kv){Map<String,String> m=new LinkedHashMap<>();m.put("noteId",id.toString());for(int i=0;i<kv.length;i+=2)m.put(kv[i],kv[i+1]);return m;}
 private void readyNote(UUID id)throws SQLException{
  note(author,"note.create_draft",n(id));note(author,"note.write_draft",n(id,"body","Synthetic clinician authored observation."));
  note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString()));note(reviewer,"note.ready_to_sign",n(id));
 }
 private static String tok(String n){return "MEDICURIA_SIGNATURE_TEST_TOKEN_"+n+"_0123456789";}
 private TrustedAccessContext ctx(UUID actor,UUID facility,Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(scope.tenant(),facility,actor,caps,patients);}

 @BeforeEach void up()throws Exception{
  ready();
  Instant now=Instant.now();
  var id=ctx(AUTHOR,scope.facility(),Set.of("encounter.provision"),Set.of(scope.patient()));
  var proof=new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),AUTHOR,scope.patient(),now.minusSeconds(10),now.plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
  TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(id,proof,scope,now);
  enc(author,"encounter.checkin");enc(author,"encounter.activate");
  UUID elsewhere=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) SELECT tenant_id,cell_id,?,?,'ACTIVE' FROM hospital_facilities WHERE facility_id=?",elsewhere,"SIG2-"+elsewhere,scope.facility());}
  people.put(tok("AUTHOR"),ctx(AUTHOR,scope.facility(),Set.of("note.read"),Set.of(scope.patient())));
  people.put(tok("REVIEWER"),ctx(REVIEWER,scope.facility(),Set.of("note.read"),Set.of(scope.patient())));
  people.put(tok("NOCAP"),ctx(AUTHOR,scope.facility(),Set.of("encounter.read"),Set.of(scope.patient())));
  people.put(tok("NOSCOPE"),ctx(AUTHOR,scope.facility(),Set.of("note.read"),Set.of()));
  people.put(tok("ELSEWHERE"),ctx(AUTHOR,elsewhere,Set.of("note.read"),Set.of(scope.patient())));
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",x->{
   String raw=x.getRequestHeaders().getFirst("Authorization");
   var who=raw==null?null:people.get(raw.substring("Bearer ".length()));
   Instant at=Instant.now();
   var bearer=new BearerAdmission(new TrustedSessionAdmission(t->who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",who.actorId(),scope.tenant(),who.facilityId(),at.minusSeconds(60),at.plusSeconds(900),true,false)),
     v->who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.Privileges(who.capabilities(),who.permittedPatientIds(),true,true)),"synthetic-issuer","medicuria-tests"));
   new NoteSignatureWorklistHttpHandler(bearer,a->()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},Clock.systemUTC()).handle(x);
  });
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 @AfterEach void down(){if(server!=null)server.stop(0);}
 private HttpResponse<String> get(String query,String token)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(NoteSignatureWorklistHttpHandler.PATH+query));
  if(token!=null)b.header("Authorization","Bearer "+token);
  return client.send(b.GET().build(),HttpResponse.BodyHandlers.ofString());
 }

 @Test void theRuntimeRoleIsRestrictedAndTheTableForcesRls()throws Exception{
  assertEquals(0L,count("SELECT count(*) FROM pg_roles WHERE rolname=? AND (rolsuper OR rolbypassrls)",env("MEDICURIA_CC_TEST_DB_USER")));
  assertEquals(1L,count("SELECT count(*) FROM pg_class WHERE relname='note_signature_worklist_index' AND relrowsecurity AND relforcerowsecurity"));
  assertTrue(scalar("SHOW server_version").startsWith("18.6"),"PostgreSQL 18.6");
 }
 private static String scalar(String sql)throws SQLException{try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getString(1);}}

 @Test void aReadyNoteWaitsForItsAuthorThenACosignWaitsForTheReviewer()throws Exception{
  UUID id=UUID.randomUUID();
  note(author,"note.create_draft",n(id));
  assertTrue(get("",tok("AUTHOR")).body().contains("\"total\":0"),"a draft waits for nobody");
  note(author,"note.write_draft",n(id,"body","Synthetic clinician authored observation."));
  note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString()));note(reviewer,"note.ready_to_sign",n(id));
  var mine=get("",tok("AUTHOR"));assertEquals(200,mine.statusCode());
  assertTrue(mine.body().contains("\"noteId\":\""+id+"\"")&&mine.body().contains("\"kind\":\"SIGN\"")&&mine.body().contains("\"total\":1"),mine.body());
  assertTrue(get("",tok("REVIEWER")).body().contains("\"total\":0"),"the reviewer does not sign for the author");
  note(author,"note.sign",n(id));
  assertTrue(get("",tok("AUTHOR")).body().contains("\"total\":0"),"signed: nothing left for the author");
  note(author,"note.request_cosign",n(id,"reviewerId",REVIEWER.toString()));
  var cosign=get("",tok("REVIEWER")).body();
  assertTrue(cosign.contains("\"kind\":\"COSIGN\"")&&cosign.contains("\"total\":1"),cosign);
  note(reviewer,"note.cosign",n(id));
  assertTrue(get("",tok("REVIEWER")).body().contains("\"total\":0"),"co-signed: done");
  assertEquals(1L,count("SELECT count(*) FROM note_signature_worklist_index WHERE note_id=? AND awaiting_actor IS NULL AND kind IS NULL",id));
 }
 @Test void permissionCareScopeAndFacilityAreEnforced()throws Exception{
  readyNote(UUID.randomUUID());
  assertEquals(401,get("",null).statusCode());
  assertEquals(403,get("",tok("NOCAP")).statusCode());
  assertEquals("{\"items\":[],\"page\":0,\"size\":25,\"total\":0}",get("",tok("NOSCOPE")).body(),"no care scope, no rows");
  assertTrue(get("",tok("ELSEWHERE")).body().contains("\"total\":0"),"another facility sees nothing");
  for(String h:List.of("X-Tenant-Id","X-Actor-Id","Origin","Cookie")){
   var b=HttpRequest.newBuilder(base.resolve(NoteSignatureWorklistHttpHandler.PATH)).header("Authorization","Bearer "+tok("AUTHOR")).header(h,UUID.randomUUID().toString());
   assertEquals(400,client.send(b.GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode(),h);
  }
  var post=HttpRequest.newBuilder(base.resolve(NoteSignatureWorklistHttpHandler.PATH)).header("Authorization","Bearer "+tok("AUTHOR")).POST(HttpRequest.BodyPublishers.noBody());
  assertEquals(405,client.send(post.build(),HttpResponse.BodyHandlers.ofString()).statusCode());
 }
 @Test void pagingReportsTheTotalAndBadQueriesAreRefused()throws Exception{
  for(int i=0;i<3;i++)readyNote(UUID.randomUUID());
  var first=get("?page=0&size=2",tok("AUTHOR")).body();
  assertTrue(first.contains("\"total\":3")&&first.contains("\"size\":2"),first);
  assertEquals(2,first.split("\"noteId\"").length-1);
  var second=get("?page=1&size=2",tok("AUTHOR")).body();
  assertEquals(1,second.split("\"noteId\"").length-1,second);
  for(String q:List.of("?size=0","?size=101","?page=-1","?page=1&page=2","?author="+AUTHOR,"?size=2&page=1"))assertEquals(400,get(q,tok("AUTHOR")).statusCode(),q);
 }
 @Test void rlsAloneBlocksOtherFacilitiesAndWritesOutsideACaseScope()throws Exception{
  UUID id=UUID.randomUUID();readyNote(id);
  try(Connection c=runtime()){
   c.setAutoCommit(false);
   ScopedDbTransaction.bind(c,ctx(AUTHOR,UUID.randomUUID(),Set.of("note.read"),Set.of()));
   try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM note_signature_worklist_index WHERE note_id='"+id+"'")){r.next();assertEquals(0,r.getLong(1),"RLS hides other facilities");}
   c.rollback();
   ScopedDbTransaction.bind(c,ctx(AUTHOR,scope.facility(),Set.of("note.read"),Set.of()));
   try(PreparedStatement u=c.prepareStatement("UPDATE note_signature_worklist_index SET awaiting_actor=?,kind='SIGN' WHERE note_id=?")){u.setObject(1,UUID.randomUUID());u.setObject(2,id);
    assertEquals(0,u.executeUpdate(),"outside the case scope no row is updatable");}
   c.rollback();
  }
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,ctx(AUTHOR,scope.facility(),Set.of("note.read"),Set.of()));
   assertEquals("42501",assertThrows(SQLException.class,()->exec(c,"INSERT INTO note_signature_worklist_index(tenant_id,facility_id,patient_id,encounter_id,note_id,revision,updated_at) VALUES(?,?,?,?,?,0,now())",scope.tenant(),scope.facility(),scope.patient(),scope.encounter(),UUID.randomUUID())).getSQLState(),"a write needs the full case scope");
   c.rollback();
   assertThrows(SQLException.class,()->exec(c,"DELETE FROM note_signature_worklist_index WHERE note_id=?",id),"no DELETE grant");
   c.rollback();
  }
  assertEquals(1L,count("SELECT count(*) FROM note_signature_worklist_index WHERE note_id=? AND kind='SIGN' AND awaiting_actor=?",id,AUTHOR));
 }
 @Test void theIndexHoldsNoClinicalText()throws Exception{
  Set<String> columns=new TreeSet<>();
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT column_name,data_type FROM information_schema.columns WHERE table_name='note_signature_worklist_index'");ResultSet r=s.executeQuery()){
   while(r.next()){columns.add(r.getString(1));if(r.getString(2).contains("char")||r.getString(2).equals("text"))assertTrue(Set.of("kind","status").contains(r.getString(1)),r.getString(1));}
  }
  // V513 added the note status code, signer, signature time and second-review stamp: identifiers, codes and times, no note text.
  // The author, the first time written and the document number came later: again an identifier, a time and a number.
  assertEquals(Set.of("tenant_id","facility_id","patient_id","encounter_id","note_id","awaiting_actor","kind","revision","updated_at",
   "status","signer_id","signed_at","second_review_required","author_id","first_written_at","document_number"),columns);
  try(Connection c=admin()){
   assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"INSERT INTO note_signature_worklist_index(tenant_id,facility_id,patient_id,encounter_id,note_id,awaiting_actor,kind,revision,updated_at) VALUES(?,?,?,?,?,?,'free text',0,now())",scope.tenant(),scope.facility(),scope.patient(),scope.encounter(),UUID.randomUUID(),AUTHOR)).getSQLState());
  }
 }
}
