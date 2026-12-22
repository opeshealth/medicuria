package org.medicuria.longitudinal;

import org.medicuria.boot.ClinicalCoreApplication;
import org.medicuria.boot.ClinicalMvc;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Doctor order search (GET /api/v1/clinical/orders/search) on the restricted runtime role with FORCE RLS: composes M08, M11 and M12 through their api reads,
 * keeps to the caller's care scope and facility, filters by text, kind and date, refuses without a read capability and names a kind whose gate is off.
 * Rows are seeded by the admin role with triggers off (synthetic data); the reads under test run as the runtime role.
 */
final class OrderSearchPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> CAPS=Set.of("encounter.read","medication:read","lab:read","imaging:read");
 private static final String REF="TEST-ORDER-SEARCH-REF";
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID doctor=UUID.randomUUID(),p1=UUID.randomUUID(),hidden=UUID.randomUUID();
 private final UUID rx=UUID.randomUUID(),lab=UUID.randomUUID(),img=UUID.randomUUID(),hiddenRx=UUID.randomUUID();
 private ClinicalCoreApplication.Listening server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final Map<String,TrustedAccessContext> people=new ConcurrentHashMap<>();
 private volatile boolean imagingOn=true;

 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static String tok(String n){return "MEDICURIA_ORDER_SEARCH_TEST_TOKEN_"+n+"_0123456789";}
 private TrustedAccessContext ctx(UUID f,Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(tenant,f,doctor,caps,patients);}

 private void medication(Connection c,UUID order,UUID patient,String display,Instant at)throws SQLException{
  exec(c,"INSERT INTO medication_orders(tenant_id,facility_id,order_id,patient_id,encounter_id,prescriber_id,current_version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,1,'AUTHORIZED',?,?)",
   tenant,fac,order,patient,UUID.randomUUID(),doctor,Timestamp.from(at),Timestamp.from(at));
  exec(c,"INSERT INTO medication_order_versions(tenant_id,facility_id,order_id,version,status,command_id,formulary_entry_id,formulary_version,medication_display,high_alert,priority,dose_value,dose_unit_system,dose_unit_code,"
   +"route_system,route_code,frequency_system,frequency_code,as_needed,indication_text,recorded_by,recorded_at,authorization_ref) VALUES(?,?,?,1,'AUTHORIZED',?,?,1,?,false,'routine',500,'UCUM','mg','SNOMED','26643006','LOCAL','BID',false,'Fever',?,?,?)",
   tenant,fac,order,UUID.randomUUID(),UUID.randomUUID(),display,doctor,Timestamp.from(at),REF);
 }

 @BeforeEach void up()throws Exception{
  ready();
  Instant t=Instant.parse("2026-12-10T08:00:00Z");
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"OS1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"OS2-"+fac2);
   for(UUID p:List.of(p1,hidden))exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
   exec(c,"SET session_replication_role=replica");
   medication(c,rx,p1,"Paracetamol 500 mg tablet",t);
   medication(c,hiddenRx,hidden,"Amoxicillin 500 mg capsule",t);
   UUID cfg=UUID.randomUUID();
   // A TEST row carries its terminology and specimen, and an ACTIVE row was reviewed by someone other than its proposer (V090 checks).
   exec(c,"INSERT INTO lab_config_versions(tenant_id,facility_id,config_id,command_id,config_kind,test_code,display,terminology_system,terminology_code,specimen_type_code,version,source_ref,status,proposed_by,proposed_at,reviewed_by,reviewed_at) VALUES(?,?,?,?,'TEST','FBC','Full blood count','http://loinc.org','58410-2','BLOOD',1,'synthetic test',?,?,now(),?,now())",
    tenant,fac,cfg,UUID.randomUUID(),"ACTIVE",doctor,UUID.randomUUID());
   exec(c,"INSERT INTO lab_orders(tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,ordering_clinician_id,priority,status,requested_at) VALUES(?,?,?,?,?,?,?,'ROUTINE','REQUESTED',?)",
    tenant,fac,lab,UUID.randomUUID(),p1,UUID.randomUUID(),doctor,Timestamp.from(t.plusSeconds(60)));
   exec(c,"INSERT INTO lab_order_items(tenant_id,facility_id,item_id,order_id,test_code,test_config_id) VALUES(?,?,?,?,'FBC',?)",tenant,fac,UUID.randomUUID(),lab,cfg);
   exec(c,"INSERT INTO imaging_requests(tenant_id,facility_id,request_id,command_id,patient_id,encounter_id,requester_id,accession_number,procedure_system,procedure_code,procedure_display,modality_code,priority,indication,"
    +"contrast_required,screening_config_id,screening_answers,screening_state,lifecycle_state,version,created_at,updated_at,authorization_ref) VALUES(?,?,?,?,?,?,?,'000000000001','LOCAL','CXR','Chest X-ray','DX','ROUTINE','Cough',false,?,'{}'::jsonb,'CLEARED','REQUESTED',1,?,?,?)",
    tenant,fac,img,UUID.randomUUID(),p1,UUID.randomUUID(),doctor,UUID.randomUUID(),Timestamp.from(t.plusSeconds(120)),Timestamp.from(t.plusSeconds(120)),REF);
  }
  people.put(tok("FULL"),ctx(fac,CAPS,Set.of(p1)));
  people.put(tok("NOCAP"),ctx(fac,Set.of("encounter.read"),Set.of(p1)));
  people.put(tok("LABONLY"),ctx(fac,Set.of("lab:order"),Set.of(p1)));
  people.put(tok("NOSCOPE"),ctx(fac,CAPS,Set.of()));
  people.put(tok("ELSEWHERE"),ctx(fac2,CAPS,Set.of(p1)));
  Instant now=Instant.now();
  // Served as production serves it: Spring Boot, the legacy servlet handing the path to Spring MVC, and the ported controller.
  ThreadLocal<TrustedAccessContext> caller=new ThreadLocal<>();
  var bearer=new BearerAdmission(new TrustedSessionAdmission(tk->{var who=people.get(tk);caller.set(who);
     return Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",doctor,tenant,who==null?fac:who.facilityId(),now.minusSeconds(60),now.plusSeconds(900),true,false));},
   id->{var who=caller.get();return who==null?Optional.empty():Optional.of(new TrustedSessionAdmission.Privileges(who.capabilities(),who.permittedPatientIds(),true,true));},"synthetic-issuer","medicuria-tests"));
  var search=new OrderSearchHttpHandler(bearer,a->()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},
   new OrderSearchHttpHandler.Gates(()->true,()->true,()->imagingOn),Clock.systemUTC());
  server=ClinicalCoreApplication.serve(ClinicalCoreApplication.class,x->{throw new AssertionError("legacy router reached for "+x.getRequestURI());},
   new ClinicalMvc.Ported(OrderSearchHttpHandler::owns,List.of(search),Map.of()),"127.0.0.1",0,4,0);
  base=URI.create("http://127.0.0.1:"+server.port());
 }
 @AfterEach void down(){if(server!=null)server.close();}
 private HttpResponse<String> get(String query,String token)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(OrderSearchHttpHandler.PATH+query));
  if(token!=null)b.header("Authorization","Bearer "+token);
  return client.send(b.GET().build(),HttpResponse.BodyHandlers.ofString());
 }

 @Test void composesAllThreeKindsForTheCallersPatientsNewestFirst()throws Exception{
  var r=get("",tok("FULL"));
  assertEquals(200,r.statusCode(),r.body());
  String b=r.body();
  assertTrue(b.contains(rx.toString())&&b.contains(lab.toString())&&b.contains(img.toString()),b);
  assertTrue(b.indexOf(img.toString())<b.indexOf(lab.toString())&&b.indexOf(lab.toString())<b.indexOf(rx.toString()),"newest first: "+b);
  assertTrue(b.contains("\"display\":\"Full blood count\"")&&b.contains("\"code\":\"FBC\"")&&b.contains("\"display\":\"Chest X-ray\"")&&b.contains("\"orderedBy\":\""+doctor+"\""),b);
  assertFalse(b.contains(hiddenRx.toString()),"a patient outside the care scope is never read");
  assertTrue(b.contains("\"unavailable\":[]"),b);
 }
 @Test void filtersByTextKindPatientAndDate()throws Exception{
  String b=get("?q=blood",tok("FULL")).body();
  assertTrue(b.contains(lab.toString())&&!b.contains(rx.toString())&&!b.contains(img.toString()),b);
  assertTrue(get("?q=%25",tok("FULL")).body().contains("\"items\":[]"),"wildcards are matched literally");
  b=get("?kind=imaging",tok("FULL")).body();
  assertTrue(b.contains(img.toString())&&!b.contains(lab.toString()),b);
  assertTrue(get("?patient="+hidden,tok("FULL")).body().contains("\"items\":[]"),"a patient outside scope gives nothing");
  b=get("?from=2026-12-10T08:00:30Z",tok("FULL")).body();
  assertTrue(!b.contains(rx.toString())&&b.contains(lab.toString()),b);
  assertEquals(400,get("?kind=blood",tok("FULL")).statusCode());
  assertEquals(400,get("?q=a&q=b",tok("FULL")).statusCode());
 }
 @Test void refusesWithoutCapabilityAndKeepsToTheFacility()throws Exception{
  assertEquals(401,get("",null).statusCode());
  assertEquals(403,get("",tok("NOCAP")).statusCode());
  String b=get("",tok("LABONLY")).body();
  assertTrue(b.contains(lab.toString())&&!b.contains(rx.toString())&&b.contains("{\"kind\":\"medication\",\"reason\":\"forbidden\"}"),b);
  assertTrue(get("",tok("NOSCOPE")).body().contains("\"items\":[]"));
  assertTrue(get("",tok("ELSEWHERE")).body().contains("\"items\":[]"),"another facility sees nothing");
 }
 @Test void aKindWhoseGateIsOffIsNamedNotShownAsEmpty()throws Exception{
  imagingOn=false;
  String b=get("",tok("FULL")).body();
  assertFalse(b.contains(img.toString()),b);
  assertTrue(b.contains("{\"kind\":\"imaging\",\"reason\":\"module_not_authorized\"}"),b);
 }
 /** Before a discharge: what is open is named, a kind that was not read is named too, and nothing is said about a patient outside the care scope (HAZ-20). */
 @Test void openOrdersBeforeDischarge()throws Exception{
  UUID visit;
  try(Connection c=admin();PreparedStatement p=c.prepareStatement("SELECT encounter_id FROM medication_orders WHERE order_id=?")){p.setObject(1,rx);try(ResultSet r=p.executeQuery()){assertTrue(r.next());visit=r.getObject(1,UUID.class);}}
  String path="/api/v1/clinical/orders/open/"+p1+"/"+visit;
  var r=open(path,tok("FULL"));String b=r.body();
  assertEquals(200,r.statusCode(),b);
  assertTrue(b.contains(rx.toString())&&b.contains("\"state\":\"MEDICINE_ACTIVE\""),b);
  assertTrue(b.contains(lab.toString())&&b.contains(img.toString())&&b.contains("\"state\":\"RESULT_AWAITED\""),b);
  assertTrue(b.indexOf(rx.toString())<b.indexOf(img.toString()),"this visit comes first: "+b);
  assertTrue(b.contains("\"unavailable\":[]")&&b.contains("\"truncated\":false"),b);
  assertFalse(open("/api/v1/clinical/orders/open/"+p1+"/"+UUID.randomUUID(),tok("FULL")).body().contains(rx.toString()),"medicines of this visit only");
  b=open(path,tok("LABONLY")).body();
  assertTrue(b.contains(lab.toString())&&!b.contains(img.toString())&&b.contains("\"reason\":\"forbidden\""),b);
  assertEquals(403,open(path,tok("NOCAP")).statusCode());
  assertEquals(404,open("/api/v1/clinical/orders/open/"+hidden+"/"+visit,tok("FULL")).statusCode());
  assertEquals(401,open(path,null).statusCode());
  assertTrue(open(path,tok("ELSEWHERE")).body().contains("\"items\":[]"),"another facility sees nothing");
  try(Connection c=admin()){exec(c,"SET session_replication_role=replica");exec(c,"UPDATE lab_orders SET status='CANCELLED',cancelled_by=ordering_clinician_id,cancelled_at=now(),cancel_reason_code='TEST_REASON' WHERE order_id=?",lab);}
  assertFalse(open(path,tok("FULL")).body().contains(lab.toString()),"a cancelled order is not open");
 }
 private HttpResponse<String> open(String path,String token)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));
  if(token!=null)b.header("Authorization","Bearer "+token);
  return client.send(b.GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 @Test void rlsAloneHidesAnotherFacilitysRows()throws Exception{
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,ctx(fac2,CAPS,Set.of(p1)));
   assertTrue(org.medicuria.medication.api.MedicationOrderReads.ordersFor(c,tenant,fac,Set.of(p1),Instant.EPOCH,null,10).isEmpty(),"FORCE RLS hides a facility the session is not bound to");
   c.rollback();
  }
 }
}
