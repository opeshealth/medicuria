package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.boot.ClinicalCoreApplication;
import org.medicuria.boot.ClinicalMvc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Records of the hospital's former system (V1697/R1697) on real PostgreSQL 18.6, as the restricted runtime role with forced row-level security, over
 * loopback HTTP: the right of each kind, the care relation, consent, the read audit, the pages, and that nobody changes a row. Synthetic data only.
 */
final class FormerRecordsPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection")&&(a==null||a.length==0))return runtime();
   throw new UnsupportedOperationException(m.getName());});
 }
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private static final ZoneId ZONE=ZoneId.of("Africa/Douala");
 private final UUID DOCTOR=UUID.randomUUID(),LAB=UUID.randomUUID();
 private final ClinicalCaseCore.Scope scope=new ClinicalCaseCore.Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final Map<String,TrustedAccessContext> people=new ConcurrentHashMap<>();
 private ClinicalCoreApplication.Listening server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private volatile boolean consent=true;

 private static String tok(String n){return "MEDICURIA_FORMER_TEST_TOKEN_"+n+"_0123456789";}
 private TrustedAccessContext ctx(UUID actor,UUID facility,Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(scope.tenant(),facility,actor,caps,patients);}
 private static org.medicuria.facility.BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private void row(String kind,String at,String source,String lines)throws SQLException{
  try(Connection c=admin()){exec(c,"INSERT INTO former_clinical_records(tenant_id,facility_id,record_id,patient_id,kind,occurred_at,title,state,visit_ref,fields,lines,source_table,source_id,loaded_by) "
    +"VALUES (?,?,?,?,?,?::timestamptz,?,'RESULT','V1',?::jsonb,?::jsonb,'synthetic_source',?,'synthetic-import')",scope.tenant(),scope.facility(),UUID.randomUUID(),scope.patient(),kind,at,"Synthetic "+source,"{\"note\":\"synthetic value\"}",lines,source);}
 }
 private HttpResponse<String> get(String who,String path)throws Exception{
  return client.send(HttpRequest.newBuilder(base.resolve(FormerRecordsHttpHandler.PATH+path)).header("Authorization","Bearer "+tok(who)).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private String patient(){return "/patients/"+scope.patient();}
 private long readings(UUID actor,String operation)throws SQLException{return count("SELECT count(*) FROM clinical_read_audit WHERE actor_id=? AND patient_id=? AND operation=?",actor,scope.patient(),operation);}

 @BeforeEach void up()throws Exception{
  ready();
  TestScopeSeed.seed(scope);
  UUID elsewhere=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) SELECT tenant_id,cell_id,?,?,'ACTIVE' FROM hospital_facilities WHERE facility_id=?",elsewhere,"FRM2-"+elsewhere,scope.facility());}
  Set<UUID> care=Set.of(scope.patient());
  people.put(tok("DOCTOR"),ctx(DOCTOR,scope.facility(),Set.of("encounter.read","lab:read"),care));
  people.put(tok("NOCARE"),ctx(DOCTOR,scope.facility(),Set.of("encounter.read","lab:read"),Set.of()));
  people.put(tok("CLERK"),ctx(UUID.randomUUID(),scope.facility(),Set.of("m19:read"),care));
  people.put(tok("LAB"),ctx(LAB,scope.facility(),Set.of("lab:read","lab:facility"),Set.of()));
  people.put(tok("ELSEWHERE"),ctx(LAB,elsewhere,Set.of("encounter.read","lab:read","lab:facility"),care));
  ThreadLocal<TrustedAccessContext> caller=new ThreadLocal<>();
  var bearer=new BearerAdmission(new TrustedSessionAdmission(t->{var who=people.get(t);caller.set(who);Instant at=Instant.now();
     return who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",who.actorId(),scope.tenant(),who.facilityId(),at.minusSeconds(60),at.plusSeconds(900),true,false));},
    v->{var who=caller.get();return who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.Privileges(who.capabilities(),who.permittedPatientIds(),true,true));},"synthetic-issuer","medicuria-tests"));
  LongitudinalHttpHandler.ClinicalEvidenceSource evidence=(who,p,cap,t)->!consent||!who.permittedPatientIds().contains(p)?Optional.empty():Optional.of(new TrustedClinicalAccessEvidence(
    who.tenantId(),who.facilityId(),who.actorId(),p,t.minusSeconds(1),t.plusSeconds(60),true,true,true,true,true,true,true,who.capabilities()));
  var handler=new FormerRecordsHttpHandler(bearer,evidence,a->scoped(a)::open,Clock.systemUTC(),a->ZONE);
  server=ClinicalCoreApplication.serve(ClinicalCoreApplication.class,x->{throw new AssertionError("legacy router reached for "+x.getRequestURI());},
   new ClinicalMvc.Ported(FormerRecordsHttpHandler::owns,List.of(handler),Map.of()),"127.0.0.1",0,4,0);
  base=URI.create("http://127.0.0.1:"+server.port());
 }
 @AfterEach void down(){if(server!=null)server.close();}

 @Test void eachKindNeedsItsOwnRightAndEveryReadingIsRecorded()throws Exception{
  row("VISIT","2026-03-01T09:00:00Z","1",null);row("NOTE","2026-03-01T09:00:00Z","1",null);row("LABORATORY","2026-03-01T10:00:00Z","2","[[\"Synthetic test\",\"5\",\"3-7\",null]]");
  var counts=get("DOCTOR",patient());
  assertEquals(200,counts.statusCode());assertTrue(counts.body().contains("\"VISIT\",\"count\":1"));assertFalse(counts.body().contains("NOTE"),"no right to notes");
  var lab=get("DOCTOR",patient()+"/laboratory");
  assertEquals(200,lab.statusCode());assertTrue(lab.body().contains("3-7"));assertFalse(lab.body().contains("patientId"));
  assertEquals(1L,readings(DOCTOR,"lab_result:read"));
  assertEquals(403,get("DOCTOR",patient()+"/note").statusCode());
  assertEquals(403,get("CLERK",patient()).statusCode());assertEquals(403,get("CLERK",patient()+"/visit").statusCode());
  assertEquals(404,get("NOCARE",patient()+"/visit").statusCode(),"not in the caller's care");
  assertFalse(get("ELSEWHERE",patient()+"/visit").body().contains("synthetic value"),"another hospital");
  assertEquals(401,get("NOBODY",patient()).statusCode());
  consent=false;assertEquals(404,get("DOCTOR",patient()+"/visit").statusCode());assertEquals(403,get("DOCTOR",patient()).statusCode());
  assertEquals(0L,readings(DOCTOR,"note:read"));
 }
 @Test void theRegisterCountsTheDaysOfTheHospitalAndIsForTheLaboratoryOnly()throws Exception{
  // 23:30 UTC on the 1st is 00:30 on the 2nd in Douala.
  row("LABORATORY","2026-03-01T23:30:00Z","1",null);row("LABORATORY","2026-03-01T22:30:00Z","2",null);row("VISIT","2026-03-02T09:00:00Z","3",null);
  var day=get("LAB","/laboratory?from=2026-03-02&to=2026-03-02");
  assertEquals(200,day.statusCode());assertTrue(day.body().contains("Synthetic 1"));assertFalse(day.body().contains("Synthetic 2"));assertFalse(day.body().contains("Synthetic 3"));
  assertTrue(day.body().contains(scope.patient().toString()));assertEquals(1L,readings(LAB,"lab_result:read"));
  assertEquals(403,get("DOCTOR","/laboratory?from=2026-03-02&to=2026-03-02").statusCode());
  assertEquals("{\"records\":[],\"next\":null}",get("ELSEWHERE","/laboratory?from=2026-03-02&to=2026-03-02").body());
  for(String bad:List.of("","?from=2026-03-02","?from=2026-03-03&to=2026-03-02","?from=x&to=2026-03-02","?from=2026-03-02&to=2026-03-02&patient=1"))assertEquals(400,get("LAB","/laboratory"+bad).statusCode(),bad);
 }
 @Test void pagesFollowOneAnotherWithoutAGapOrARepeat()throws Exception{
  for(int i=0;i<FormerRecords.PAGE+3;i++)row("VISIT","2026-03-01T09:00:00Z","p"+i,null);
  String first=get("DOCTOR",patient()+"/visit").body(),next=first.replaceAll("(?s).*\"next\":\"([^\"]+)\".*","$1");
  String second=get("DOCTOR",patient()+"/visit?after="+next).body();
  Set<String> ids=new HashSet<>();int seen=0;
  for(String body:List.of(first,second)){var m=java.util.regex.Pattern.compile("\"recordId\":\"([^\"]+)\"").matcher(body);while(m.find()){ids.add(m.group(1));seen++;}}
  assertEquals(FormerRecords.PAGE+3,seen);assertEquals(seen,ids.size());assertTrue(second.endsWith("\"next\":null}"));
  assertEquals(400,get("DOCTOR",patient()+"/visit?after=1").statusCode());
 }
 @Test void nobodyChangesARowAndTheSameSourceRowIsNotLoadedTwice()throws Exception{
  row("VISIT","2026-03-01T09:00:00Z","1",null);
  assertThrows(SQLException.class,()->row("VISIT","2026-03-01T09:00:00Z","1",null));
  try(Connection c=admin()){
   assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"UPDATE former_clinical_records SET title='other' WHERE tenant_id=?",scope.tenant())).getSQLState());
   assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"DELETE FROM former_clinical_records WHERE tenant_id=?",scope.tenant())).getSQLState());
  }
  var doctor=people.get(tok("DOCTOR"));
  for(String sql:List.of("UPDATE former_clinical_records SET title='other'","DELETE FROM former_clinical_records","INSERT INTO former_clinical_records SELECT * FROM former_clinical_records"))
   try(Connection c=scoped(doctor).open()){assertEquals("42501",assertThrows(SQLException.class,()->exec(c,sql)).getSQLState(),sql);}
 }
}
