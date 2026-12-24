package org.medicuria.longitudinal;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/** M04-S01 index on the restricted runtime role with FORCE RLS: same-transaction writes, no clinical text, care-scope filtering, facility isolation. Synthetic data. */
final class EncounterWorklistPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection")&&(a==null||a.length==0))return runtime();
   throw new UnsupportedOperationException(m.getName());
  });
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "test-worklist-key";} public SecretKey activeKey(){return KEY;}
  public SecretKey resolve(String id){if(!activeId().equals(id))throw new SecurityException();return KEY;}};
 private static final Set<String> CAPS=Set.of("encounter.provision","encounter.write","encounter.read","encounter.worklist");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),p1=UUID.randomUUID(),p2=UUID.randomUUID(),outOfScope=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final Map<String,TrustedAccessContext> people=new ConcurrentHashMap<>();

 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static String tok(String n){return "MEDICURIA_WORKLIST_TEST_TOKEN_"+n+"_0123456789";}
 private TrustedAccessContext ctx(UUID f,Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(tenant,f,nurse,caps,patients);}
 private TrustedClinicalAccessEvidence proof(TrustedAccessContext a,UUID patient){Instant n=Instant.now();return new TrustedClinicalAccessEvidence(tenant,a.facilityId(),a.actorId(),patient,n.minusSeconds(5),n.plusSeconds(60),true,true,true,true,true,true,true,a.capabilities());}
 private void provision(TrustedAccessContext a,UUID patient,UUID encounter){
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(a,proof(a,patient),new ClinicalCaseCore.Scope(tenant,a.facilityId(),patient,encounter),Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS));
 }

 @BeforeEach void up()throws Exception{
  ready();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"WL1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"WL2-"+fac2);
   for(UUID p:List.of(p1,p2,outOfScope))exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
  }
  people.put(tok("FULL"),ctx(fac,CAPS,Set.of(p1,p2)));
  people.put(tok("NOCAP"),ctx(fac,Set.of("encounter.read"),Set.of(p1,p2)));
  people.put(tok("NOSCOPE"),ctx(fac,CAPS,Set.of()));
  people.put(tok("ELSEWHERE"),ctx(fac2,CAPS,Set.of(p1,p2)));
  Instant now=Instant.now();
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",x->{
   String raw=x.getRequestHeaders().getFirst("Authorization");
   var who=raw==null?null:people.get(raw.substring("Bearer ".length()));
   var bearer=new BearerAdmission(new TrustedSessionAdmission(t->Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",nurse,tenant,who==null?fac:who.facilityId(),now.minusSeconds(60),now.plusSeconds(900),true,false)),
     id->who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.Privileges(who.capabilities(),who.permittedPatientIds(),true,true)),"synthetic-issuer","medicuria-tests"));
   new EncounterWorklistHttpHandler(bearer,a->()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},Clock.systemUTC()).handle(x);
  });
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 @AfterEach void down(){if(server!=null)server.stop(0);}
 private HttpResponse<String> get(String query,String token)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/encounters/worklist"+query));
  if(token!=null)b.header("Authorization","Bearer "+token);
  return client.send(b.GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}

 /** REG-01: chart=true adds the visits of the record merged into the patient; without it a closed record's visit is never offered for new work. */
 @Test void theChartReadIncludesTheVisitsOfAMergedRecord()throws Exception{
  var a=ctx(fac,CAPS,Set.of(p1,p2));UUID own=UUID.randomUUID(),old=UUID.randomUUID();
  provision(a,p1,own);provision(a,p2,old);
  assertFalse(get("?patient="+p1+"&chart=true",tok("FULL")).body().contains(old.toString()));
  try(Connection c=admin()){
   exec(c,"SET session_replication_role = replica");
   exec(c,"UPDATE patient_master_index SET identity_status='MERGED', merged_into_patient_id=?, revision=revision+1 WHERE patient_id=? AND tenant_id=?",p1,p2,tenant);
  }
  String chart=get("?patient="+p1+"&chart=true",tok("FULL")).body(),plain=get("?patient="+p1,tok("FULL")).body();
  assertTrue(chart.contains(own.toString())&&chart.contains(old.toString()),chart);
  assertTrue(chart.contains("\"chartPatientId\":\""+p1+"\"")&&chart.contains("\"patientId\":\""+p2+"\""),chart);
  assertTrue(plain.contains(own.toString()));assertFalse(plain.contains(old.toString()));
  assertEquals(400,get("?chart=true",tok("FULL")).statusCode());
 }
 @Test void provisioningWritesOneRowAndCommandsAdvanceItInTheSameTransaction()throws Exception{
  var a=ctx(fac,CAPS,Set.of(p1,p2));UUID e=UUID.randomUUID();
  provision(a,p1,e);
  assertEquals(1,count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=? AND stage='PLANNED' AND revision=0",e));
  var gw=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS));
  var scope=new ClinicalCaseCore.Scope(tenant,fac,p1,e);
  Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  gw.command(a,proof(a,p1),scope,new ClinicalCaseCore.Command(UUID.randomUUID(),0,t),"encounter.checkin",Map.of(),t);
  gw.command(a,proof(a,p1),scope,new ClinicalCaseCore.Command(UUID.randomUUID(),1,t.plusMillis(1)),"encounter.activate",Map.of(),t.plusMillis(1));
  assertEquals(1,count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=? AND stage='ACTIVE' AND revision=2 AND started_at IS NOT NULL",e));
  var body=get("",tok("FULL")).body();
  assertTrue(body.contains(e.toString())&&body.contains("\"stage\":\"ACTIVE\""),body);
 }
 @Test void theIndexHasNoColumnThatCouldHoldClinicalText()throws Exception{
  Set<String> columns=new TreeSet<>();
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT column_name,data_type FROM information_schema.columns WHERE table_name='encounter_worklist_index'");ResultSet r=s.executeQuery()){
   while(r.next()){columns.add(r.getString(1));if(r.getString(2).contains("char")||r.getString(2).equals("text"))assertEquals("stage",r.getString(1),"the only text column is the CHECK-bound stage");}
  }
  // V480 adds two closed booleans for pending ADT steps; V492 the responsible clinician and care team (identifiers); V1176 the proposed bed and V1182
  // the ward of an accepted transfer (identifiers); still no column that could hold clinical text.
  assertEquals(Set.of("tenant_id","facility_id","patient_id","encounter_id","stage","revision","started_at","updated_at","admission_awaiting_approval","transfer_awaiting_acceptance",
    "responsible_clinician","care_team","proposed_bed_id","transfer_accepted_ward_id"),columns);
  try(Connection c=admin()){
   assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at) VALUES(?,?,?,?,'free text',0,now())",tenant,fac,p1,UUID.randomUUID())).getSQLState());
  }
 }
 @Test void listingIsLimitedToCareScopeCapabilityAndFacility()throws Exception{
  var a=ctx(fac,CAPS,Set.of(p1,p2,outOfScope));UUID e1=UUID.randomUUID(),e2=UUID.randomUUID(),hidden=UUID.randomUUID();
  provision(a,p1,e1);provision(a,p2,e2);provision(a,outOfScope,hidden);
  var body=get("",tok("FULL")).body();
  assertTrue(body.contains(e1.toString())&&body.contains(e2.toString()),body);
  assertFalse(body.contains(hidden.toString()),"outside the caller's care scope");
  assertEquals(401,get("",null).statusCode());
  assertEquals(403,get("",tok("NOCAP")).statusCode());
  assertEquals("{\"items\":[],\"nextAfter\":null}",get("",tok("NOSCOPE")).body(),"no care scope, no rows");
  assertFalse(get("",tok("ELSEWHERE")).body().contains(e1.toString()),"another facility sees nothing");
  assertTrue(get("?stage=DISCHARGED",tok("FULL")).body().contains("\"items\":[]"));
 }
 @Test void rlsAloneBlocksCrossFacilityAndOutOfScopeWrites()throws Exception{
  var a=ctx(fac,CAPS,Set.of(p1));UUID e=UUID.randomUUID();provision(a,p1,e);
  try(Connection c=runtime()){
   c.setAutoCommit(false);
   ScopedDbTransaction.bind(c,ctx(fac2,CAPS,Set.of()));
   try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id='"+e+"'")){r.next();assertEquals(0,r.getLong(1),"RLS hides other facilities");}
   c.rollback();
   ScopedDbTransaction.bind(c,ctx(fac,CAPS,Set.of()));
   var failure=assertThrows(SQLException.class,()->exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at) VALUES(?,?,?,?,'PLANNED',0,now())",tenant,fac,p1,UUID.randomUUID()),"a write needs the full case scope");
   assertEquals("42501",failure.getSQLState());
   c.rollback();
  }
 }
 /** V492 "My patients": assigned=me keeps the visits whose responsible clinician or care team is the verified caller, still inside the care scope. */
 @Test void assignedToMeFollowsTheResponsibleClinicianAndCareTeam()throws Exception{
  var a=ctx(fac,new HashSet<>(Set.of("encounter.provision","encounter.write","encounter.read","encounter.worklist","encounter.assign")),Set.of(p1,p2));
  UUID mineE=UUID.randomUUID(),teamE=UUID.randomUUID(),otherE=UUID.randomUUID(),unassigned=UUID.randomUUID(),colleague=UUID.randomUUID();
  var gw=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS));
  Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  for(UUID e:List.of(mineE,teamE,otherE,unassigned)){
   UUID patient=e.equals(otherE)?p2:p1;provision(a,patient,e);
   var scope=new ClinicalCaseCore.Scope(tenant,fac,patient,e);
   gw.command(a,proof(a,patient),scope,new ClinicalCaseCore.Command(UUID.randomUUID(),0,t),"encounter.checkin",Map.of(),t);
   gw.command(a,proof(a,patient),scope,new ClinicalCaseCore.Command(UUID.randomUUID(),1,t.plusMillis(1)),"encounter.activate",Map.of(),t.plusMillis(1));
   if(e.equals(unassigned))continue;
   gw.command(a,proof(a,patient),scope,new ClinicalCaseCore.Command(UUID.randomUUID(),2,t.plusMillis(2)),"encounter.assign_clinician",Map.of("clinicianId",(e.equals(mineE)?nurse:colleague).toString()),t.plusMillis(2));
   if(e.equals(teamE))gw.command(a,proof(a,patient),scope,new ClinicalCaseCore.Command(UUID.randomUUID(),3,t.plusMillis(3)),"encounter.join_team",Map.of("clinicianId",nurse.toString()),t.plusMillis(3));
  }
  assertEquals(1,count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=? AND responsible_clinician=? AND ?::uuid=ANY(care_team)",mineE,nurse,nurse));
  assertEquals(1,count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=? AND responsible_clinician=? AND ?::uuid=ANY(care_team)",teamE,colleague,nurse));
  var body=get("?assigned=me",tok("FULL")).body();
  assertTrue(body.contains(mineE.toString())&&body.contains(teamE.toString()),body);
  assertFalse(body.contains(otherE.toString()),"assigned to a colleague only");
  assertFalse(body.contains(unassigned.toString()),"not assigned to anyone");
  assertFalse(body.contains(colleague.toString()),"another clinician's identifier is never returned");
  assertTrue(body.contains("\"responsibleIsMe\":true")&&body.contains("\"onMyCareTeam\":true"),body);
  var all=get("",tok("FULL")).body();
  assertTrue(all.contains(otherE.toString())&&all.contains(unassigned.toString()),"without assigned=me the care-scope list is unchanged");
  assertEquals("{\"items\":[],\"nextAfter\":null}",get("?assigned=me",tok("NOSCOPE")).body(),"assignment never widens the care scope");
  for(String bad:List.of("?assigned=you","?assigned=me&assigned=me","?assigned="+nurse))assertEquals(400,get(bad,tok("FULL")).statusCode(),bad);
 }
 @Test void pagingAndBadQueries()throws Exception{
  var a=ctx(fac,CAPS,Set.of(p1,p2));
  for(int i=0;i<3;i++)provision(a,p1,UUID.randomUUID());
  var first=get("?limit=2",tok("FULL")).body();
  var m=java.util.regex.Pattern.compile("\"nextAfter\":\"([0-9a-f-]{36})\"").matcher(first);
  assertTrue(m.find(),first);
  var second=get("?limit=2&after="+m.group(1),tok("FULL"));
  assertEquals(200,second.statusCode());assertTrue(second.body().contains("\"nextAfter\":null"),second.body());
  for(String bad:List.of("?limit=0","?limit=999","?stage=OTHER","?limit=1&limit=2","?after=not-a-uuid","?x=1"))assertEquals(400,get(bad,tok("FULL")).statusCode(),bad);
 }
}
