package org.medicuria.longitudinal;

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
import org.medicuria.boot.ClinicalCoreApplication;
import org.medicuria.boot.ClinicalMvc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import org.medicuria.workflowrules.WorkflowRules;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * The hospital director reads signed notes only when the hospital opened this (V1453/R1453), on real PostgreSQL 18.6 as the restricted runtime role with
 * forced row-level security, over loopback HTTP. Synthetic data only.
 */
final class DirectorNotesPgIntegrationTest {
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
 private ClinicalCoreApplication.Listening server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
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
  people.put(tok("DIRECTOR"),ctx(DIRECTOR,scope.facility(),Set.of(WorkflowRules.DIRECTOR_READER,WorkflowRules.CHANGE),Set.of()));
  people.put(tok("DOCTOR"),ctx(AUTHOR,scope.facility(),Set.of("note.read"),Set.of(scope.patient())));
  people.put(tok("ELSEWHERE"),ctx(DIRECTOR,elsewhere,Set.of(WorkflowRules.DIRECTOR_READER),Set.of()));
  // The database gives every registered patient a hospital number; the director searches by that one.
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT patient_number FROM patient_hospital_numbers WHERE tenant_id=? AND patient_id=?")){
   s.setObject(1,scope.tenant());s.setObject(2,scope.patient());try(ResultSet r=s.executeQuery()){assertTrue(r.next());NUMBER=r.getString(1);}}
  // The person of the token, for the second question of the sign-in check in the same request.
  ThreadLocal<TrustedAccessContext> caller=new ThreadLocal<>();
  var bearer=new BearerAdmission(new TrustedSessionAdmission(t->{var who=people.get(t);caller.set(who);Instant at=Instant.now();
     return who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",who.actorId(),scope.tenant(),who.facilityId(),at.minusSeconds(60),at.plusSeconds(900),true,false));},
   v->{var who=caller.get();return who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.Privileges(who.capabilities(),who.permittedPatientIds(),true,true));},"synthetic-issuer","medicuria-tests"));
   // The consent answer as in production: only for this patient and this right, and it can be withdrawn.
   LongitudinalHttpHandler.ClinicalEvidenceSource evidence=(who2,p,cap,t)->!consent||!who2.permittedPatientIds().contains(p)?Optional.empty():Optional.of(new TrustedClinicalAccessEvidence(
     who2.tenantId(),who2.facilityId(),who2.actorId(),p,t.minusSeconds(1),t.plusSeconds(60),true,true,true,true,true,true,true,who2.capabilities()));
  var notes=new DirectorNotesHttpHandler(bearer,evidence,new LongitudinalJdbcPersistence(source(),KEYS),a->scoped(a)::open,Clock.systemUTC());
  server=ClinicalCoreApplication.serve(ClinicalCoreApplication.class,x->{throw new AssertionError("legacy router reached for "+x.getRequestURI());},
   new ClinicalMvc.Ported(DirectorNotesHttpHandler::owns,List.of(notes),Map.of()),"127.0.0.1",0,4,0);
  base=URI.create("http://127.0.0.1:"+server.port());
 }
 @AfterEach void down(){if(server!=null)server.close();}
 private String NUMBER;
 private final UUID DIRECTOR=UUID.randomUUID(),ITADMIN=UUID.randomUUID();
 private volatile boolean consent=true;
 private static org.medicuria.facility.BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private HttpResponse<String> get(String token)throws Exception{
  return client.send(HttpRequest.newBuilder(base.resolve(DirectorNotesHttpHandler.PATH)).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private HttpResponse<String> ask(String token,String path,String body)throws Exception{
  return client.send(HttpRequest.newBuilder(base.resolve(DirectorNotesHttpHandler.PATH+path)).header("Authorization","Bearer "+token).header("Content-Type","application/json")
   .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String patient(String number){return "{\"patientNumber\":\""+number+"\"}";}
 private String oneNote(UUID id){return "{\"patientNumber\":\""+NUMBER+"\",\"encounterId\":\""+scope.encounter()+"\",\"noteId\":\""+id+"\"}";}
 private void rule(TrustedAccessContext a,boolean on)throws Exception{
  try(Connection c=scoped(a).open()){WorkflowRules.change(c,a,UUID.randomUUID(),"note.director_reads",null,on,"HOSPITAL_POLICY",Instant.now());c.commit();}
 }
 private long readings()throws SQLException{return count("SELECT count(*) FROM clinical_read_audit WHERE actor_id=? AND patient_id=? AND operation='note:director_read'",DIRECTOR,scope.patient());}

 @Test void closedByDefaultAndTheDirectorCannotOpenIt()throws Exception{
  UUID id=UUID.randomUUID();readyNote(id);note(author,"note.sign",n(id));
  assertEquals("{\"open\":false}",get(tok("DIRECTOR")).body());
  assertEquals(403,ask(tok("DIRECTOR"),"",patient(NUMBER)).statusCode());
  assertEquals(403,ask(tok("DIRECTOR"),"/open",oneNote(id)).statusCode());
  assertEquals(0L,readings());
  // the director holds the right to change the other workflow rules, and never this one; nor does somebody who holds both rights
  assertEquals("own_access_forbidden",assertThrows(WorkflowRules.Refused.class,()->rule(people.get(tok("DIRECTOR")),true)).code());
  assertEquals("own_access_forbidden",assertThrows(WorkflowRules.Refused.class,()->rule(ctx(DIRECTOR,scope.facility(),Set.of(WorkflowRules.DIRECTOR_READER,WorkflowRules.RECORD_ACCESS),Set.of()),true)).code());
  assertEquals("permission_denied",assertThrows(WorkflowRules.Refused.class,()->rule(ctx(ITADMIN,scope.facility(),Set.of(WorkflowRules.CHANGE),Set.of()),true)).code());
  // the director may close the notes again, and that opens nothing
  rule(ctx(ITADMIN,scope.facility(),Set.of(WorkflowRules.RECORD_ACCESS),Set.of()),true);
  rule(ctx(DIRECTOR,scope.facility(),Set.of(WorkflowRules.DIRECTOR_READER,WorkflowRules.RECORD_ACCESS),Set.of()),false);
  assertEquals("{\"open\":false}",get(tok("DIRECTOR")).body());
  // the administrator of record access changes no other rule
  var it=ctx(ITADMIN,scope.facility(),Set.of(WorkflowRules.RECORD_ACCESS),Set.of());
  try(Connection c=scoped(it).open()){assertEquals("permission_denied",assertThrows(WorkflowRules.Refused.class,()->WorkflowRules.change(c,it,UUID.randomUUID(),"lab.payment_before_collection",null,false,"HOSPITAL_POLICY",Instant.now())).code());}
 }
 @Test void theDatabaseItselfRefusesTheReadingWhileClosed()throws Exception{
  var a=people.get(tok("DIRECTOR"));
  try(Connection c=scoped(a).open()){assertThrows(SQLException.class,()->org.medicuria.persistence.RecordReadAudit.write(c,a,scope.patient(),DirectorNotesHttpHandler.READ));}
  rule(ctx(ITADMIN,scope.facility(),Set.of(WorkflowRules.RECORD_ACCESS),Set.of()),true);
  try(Connection c=scoped(a).open()){org.medicuria.persistence.RecordReadAudit.write(c,a,scope.patient(),DirectorNotesHttpHandler.READ);c.commit();}
  assertEquals(1L,readings());
 }
 @Test void openedItReadsSignedNotesOnlyAndEveryOpeningIsRecorded()throws Exception{
  UUID signed=UUID.randomUUID(),draft=UUID.randomUUID(),secret=UUID.randomUUID();
  readyNote(signed);note(author,"note.sign",n(signed));note(author,"note.create_draft",n(draft));
  note(author,"note.create_draft",n(secret));note(author,"note.write_draft",n(secret,"body","Synthetic confidential text."));note(author,"note.mark_confidential",n(secret,"confidential","true"));
  note(author,"note.request_review",n(secret,"reviewerId",REVIEWER.toString()));note(reviewer,"note.ready_to_sign",n(secret));note(author,"note.sign",n(secret));
  var it=ctx(ITADMIN,scope.facility(),Set.of(WorkflowRules.RECORD_ACCESS),Set.of());rule(it,true);
  assertEquals("{\"open\":true}",get(tok("DIRECTOR")).body());
  var list=ask(tok("DIRECTOR"),"",patient(NUMBER));
  assertEquals(200,list.statusCode());
  assertTrue(list.body().contains(signed.toString()));assertFalse(list.body().contains(draft.toString()));assertFalse(list.body().contains(secret.toString()));
  long before=readings();assertTrue(before>0);
  var one=ask(tok("DIRECTOR"),"/open",oneNote(signed));
  assertEquals(200,one.statusCode());assertTrue(one.body().contains("Synthetic clinician authored observation."));
  assertEquals(before+1,readings());
  assertEquals(404,ask(tok("DIRECTOR"),"/open",oneNote(draft)).statusCode());assertEquals(404,ask(tok("DIRECTOR"),"/open",oneNote(secret)).statusCode());
  assertEquals(404,ask(tok("DIRECTOR"),"",patient("SPH-0000002")).statusCode());
  assertEquals(403,ask(tok("DOCTOR"),"",patient(NUMBER)).statusCode(),"another job");
  assertEquals(403,ask(tok("ELSEWHERE"),"",patient(NUMBER)).statusCode(),"another hospital decided nothing");
  consent=false;assertEquals(404,ask(tok("DIRECTOR"),"",patient(NUMBER)).statusCode(),"the patient's refusal is respected");consent=true;
  rule(it,false);assertEquals(403,ask(tok("DIRECTOR"),"/open",oneNote(signed)).statusCode());
 }
}
