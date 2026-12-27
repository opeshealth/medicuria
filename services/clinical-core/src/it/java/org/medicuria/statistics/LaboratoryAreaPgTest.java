package org.medicuria.statistics;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.laboratory.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Hospital statistician area "laboratory" on a REAL PostgreSQL as the restricted runtime role. The laboratory is driven through its own services
 * (LabOrderService, LabResultService), exactly as LabPgIntegrationTest does; the figures are then read by a caller who holds statistics:read ONLY
 * (no lab:* capability, no permitted patient), which proves the aggregates are readable facility-wide under row-level security. Synthetic codes only.
 */
final class LaboratoryAreaPgTest {
 private static final Set<String> LAB=Set.of("lab:order","lab:specimen","lab:result_enter","lab:result_submit","lab:verify","lab:amend","lab:release","lab:critical_ack",
  "lab:critical_sweep","lab:config_propose","lab:config_review","lab:read",LabKernel.FACILITY);
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static String scalar(String sql,Object...a)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}
 }

 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID();
 private final UUID clinician=UUID.randomUUID(),tech=UUID.randomUUID(),verifier=UUID.randomUUID(),verifier2=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private final Map<String,String> gateEnv=Map.of(LabModuleGate.ENABLED_ENV,"true",LabModuleGate.AUTHORIZATION_REF_ENV,"SYNTHETIC-M11-AUTHORIZATION-0001");
 private final LabModuleGate gate=new LabModuleGate(gateEnv::get);

 private void ready()throws SQLException{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")),"MEDICURIA_CC_PG_TEST");
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"ST1-"+fac); // this suite walks the laboratory's own Accept step (order-flow settings, V498, off)
   exec(c,"INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,1,gen_random_uuid(),false,false,'TEST_MANUAL_PATH',gen_random_uuid(),now())",tenant,fac);
   for(UUID v:List.of(verifier,verifier2))
    exec(c,"INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,'LAB_RESULT_VERIFIER','SYNTHETIC-EVIDENCE-0001',now() - interval '1 day',?,now())",
     tenant,fac,UUID.randomUUID(),UUID.randomUUID(),v,UUID.randomUUID());
  }
 }
 private TrustedAccessContext ctx(UUID actor){return new TrustedAccessContext(tenant,fac,actor,LAB,Set.of());}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private LabKernel kernel(TrustedAccessContext a){return new LabKernel(scoped(a),gate);}
 private LabOrderService orders(UUID actor){return new LabOrderService(kernel(ctx(actor)));}
 private LabResultService results(UUID actor){return new LabResultService(kernel(ctx(actor)));}
 private void configure(String kind,LabConfigService.Proposal p){
  var proposer=ctx(maker);
  UUID id=new LabConfigService(kernel(proposer)).propose(proposer,UUID.randomUUID(),kind,p,Instant.now()).id();
  var reviewer=ctx(checker);
  new LabConfigService(kernel(reviewer)).review(reviewer,UUID.randomUUID(),id,true,null,Instant.now());
 }
 private void test(String code){
  configure("TEST",new LabConfigService.Proposal(code,null,null,null,"Synthetic test "+code,"urn:synthetic:terminology","SYN-"+code,"SYN-SPECIMEN",null,null,null,null,"SYNTHETIC-SOURCE-0001",List.of("SYN-A1")));
 }
 private UUID patient()throws SQLException{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}
  return p;
 }
 private UUID order(UUID patient,String...tests){return orderFor(patient,UUID.randomUUID(),tests);}
 private UUID orderFor(UUID patient,UUID encounter,String...tests){
  return orders(clinician).createOrder(ctx(clinician),UUID.randomUUID(),new LabOrderService.NewOrder(patient,encounter,"ROUTINE",List.of(tests),null,null),Instant.now()).id();
 }
 /** The encounter occupies a bed of ward MED since two hours ago (still in it). */
 private void inBed(UUID encounter,UUID patient)throws SQLException{
  UUID ward=UUID.randomUUID(),bed=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,'MED','Synthetic ward','ACTIVE',1,now()-interval '1 day')",tenant,fac,ward);
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'M1','IN_SERVICE',1,now()-interval '1 day')",tenant,fac,bed,ward);
   exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,now()-interval '2 hours',?)",
    tenant,fac,UUID.randomUUID(),UUID.randomUUID(),bed,encounter,patient,clinician);
  }
 }
 /** The encounter was seen at consultation point OPD1 an hour ago (completed, never in a bed). */
 private void seenAtClinic(UUID encounter,UUID patient)throws SQLException{
  UUID point=UUID.randomUUID();String token=(UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","").substring(0,43);
  try(Connection c=admin()){
   exec(c,"INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,'OPD1','Synthetic point','Point synthétique',?,?,now()-interval '1 day',?,now()-interval '1 day')",
    tenant,fac,point,UUID.randomUUID(),token,clinician,clinician);
   exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,encounter_id,queued_at,started_at,ended_at,created_by,updated_by,updated_at)"
    +" VALUES(?,?,?,?,?,'REGISTRATION','COMPLETED',?,now()-interval '1 hour',now()-interval '50 minutes',now()-interval '30 minutes',?,?,now())",tenant,fac,UUID.randomUUID(),patient,point,encounter,clinician,clinician);
  }
 }

 @Test void testsOrderedAreCountedByTheWardOrConsultationPointOfTheEncounter()throws Exception{
  ready();
  test("SYN-T1");
  UUID inpatient=patient(),outpatient=patient(),unlinked=patient(),ward=UUID.randomUUID(),clinic=UUID.randomUUID();
  inBed(ward,inpatient);seenAtClinic(clinic,outpatient);
  orderFor(inpatient,ward,"SYN-T1");orderFor(outpatient,clinic,"SYN-T1");orderFor(unlinked,UUID.randomUUID(),"SYN-T1");
  String json=statistics();
  figure(json,"laboratory.tests_by_requesting_unit","","3");
  figure(json,"laboratory.tests_by_requesting_unit","\"ward\":\"MED\"","1");
  figure(json,"laboratory.tests_by_requesting_unit","\"clinic\":\"OPD1\"","1");
  figure(json,"laboratory.tests_by_requesting_unit","\"service\":\"unknown\"","1");
  assertFalse(json.contains("\"key\":\"laboratory.tests_by_requesting_service\""),"the requesting unit is counted now");
  for(UUID secret:List.of(inpatient,outpatient,unlinked,ward,clinic))assertFalse(json.contains(secret.toString()),"identifier in the statistics answer");
 }
 /** Accepts the order and collects its specimen. Returns {specimen id, accession number}. */
 private String[] collected(UUID order)throws SQLException{
  var svc=orders(tech);var ta=ctx(tech);
  svc.accept(ta,UUID.randomUUID(),order,Instant.now());
  String[] sp={scalar("SELECT specimen_id::text FROM lab_specimens WHERE order_id=? ORDER BY created_at LIMIT 1",order),scalar("SELECT accession_no FROM lab_specimens WHERE order_id=? ORDER BY created_at LIMIT 1",order)};
  svc.collect(ta,UUID.randomUUID(),UUID.fromString(sp[0]),new LabOrderService.Collection(List.of("NAME","BIRTH_DATE"),sp[1],"SYN-CONTAINER",Instant.now()),Instant.now());
  return sp;
 }
 private UUID enter(UUID specimen,String testCode,String value){
  return results(tech).enter(ctx(tech),UUID.randomUUID(),specimen,new LabResultService.Entry(testCode,"SYN-A1","QUANTITY",value,"SYN-U",null,Instant.now().minusSeconds(1)),Instant.now()).id();
 }
 private void verify(UUID actor,UUID result){results(actor).verify(ctx(actor),UUID.randomUUID(),result,"VERIFIED",null,Instant.now());}

 /** The figures as the statistician sees them: statistics:read only, no laboratory capability, no permitted patient. Whitespace-free contract JSON. */
 private String statistics()throws SQLException{
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  var reader=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("statistics:read"),Set.of());
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,reader);
   String json=new LaboratoryArea().compute(c,new StatPeriod(today.minusDays(1),today.plusDays(1),ZoneOffset.UTC,Instant.now())).toJson();
   c.rollback();
   return json;
  }
 }
 private static void figure(String json,String indicator,String breakdown,String value){
  String row="{\"indicator\":\""+indicator+"\",\"breakdown\":{"+breakdown+"},\"value\":"+(value==null?"null":"\""+value+"\"")+",";
  assertTrue(json.contains(row),()->"expected "+row+" in "+json);
 }

 @Test void aCorrectedResultIsAnAmendmentAndNeverAnExtraTest()throws Exception{
  ready();
  for(String t:List.of("SYN-T1","SYN-T2","SYN-T3"))test(t);
  UUID patient=patient();
  UUID order=order(patient,"SYN-T1","SYN-T2","SYN-T3");
  String[] sp=collected(order);UUID specimen=UUID.fromString(sp[0]);
  UUID bench=UUID.randomUUID(); // receipt is a second technician (the collector cannot receive their own specimen)
  orders(bench).receive(ctx(bench),UUID.randomUUID(),specimen,sp[1],true,Instant.now());
  // two of the three tests are resulted and verified; the third stays pending
  UUID first=enter(specimen,"SYN-T1","5.0");verify(verifier,first);
  UUID second=enter(specimen,"SYN-T2","7.0");verify(verifier,second);
  // one verified result is then corrected, and the correction is verified
  UUID amendment=results(tech).amend(ctx(tech),UUID.randomUUID(),first,new LabResultService.Entry("SYN-T1","SYN-A1","QUANTITY","6.0","SYN-U",null,Instant.now().minusSeconds(1)),"SYN_CORRECTION",Instant.now()).id();
  verify(verifier2,amendment);
  assertEquals("AMENDED",scalar("SELECT status FROM lab_results WHERE result_id=?",first),"the original result row is kept, closed as AMENDED");
  assertEquals("VERIFIED",scalar("SELECT status FROM lab_results WHERE result_id=?",amendment));
  assertEquals("3",scalar("SELECT count(*)::text FROM lab_results WHERE order_id=?",order),"two originals and one amendment");

  String json=statistics();
  figure(json,"laboratory.orders_requested","","1");
  figure(json,"laboratory.orders_requested","\"priority\":\"ROUTINE\"","1");
  figure(json,"laboratory.orders_cancelled","","0");
  figure(json,"laboratory.tests_ordered","","3");
  figure(json,"laboratory.tests_completed","","2");
  figure(json,"laboratory.tests_pending","","1");
  figure(json,"laboratory.tests_cancelled_with_order","","0");
  figure(json,"laboratory.result_amendments","","1");
  figure(json,"laboratory.results_verified","","2");
  figure(json,"laboratory.tests_verified","","2");
  // by test: the corrected test is still one test, completed once, with one amendment
  figure(json,"laboratory.tests_ordered","\"code\":\"SYN-T1\"","1");
  figure(json,"laboratory.tests_completed","\"code\":\"SYN-T1\"","1");
  figure(json,"laboratory.result_amendments","\"code\":\"SYN-T1\"","1");
  figure(json,"laboratory.results_verified","\"code\":\"SYN-T1\"","1");
  figure(json,"laboratory.tests_completed","\"code\":\"SYN-T2\"","1");
  figure(json,"laboratory.result_amendments","\"code\":\"SYN-T2\"","0");
  figure(json,"laboratory.tests_pending","\"code\":\"SYN-T3\"","1");
  figure(json,"laboratory.tests_completed","\"code\":\"SYN-T3\"","0");
  figure(json,"laboratory.specimens_collected","","1");
  figure(json,"laboratory.specimens_collected","\"category\":\"SYN-SPECIMEN\"","1");
  figure(json,"laboratory.specimens_received","","1");
  figure(json,"laboratory.specimens_rejected","","0");
  figure(json,"laboratory.results_outside_reference","","0");
  figure(json,"laboratory.results_critical","","0");
  figure(json,"laboratory.reports_released","","0");
  // turnaround: one observation per test first verified, none without a collection time
  figure(json,"laboratory.turnaround_eligible","","2");
  figure(json,"laboratory.turnaround_missing_collection_time","","0");
  // the mean is total hours over the two observations; the hours themselves depend on how fast this test ran
  String mean=json.substring(json.indexOf("{\"indicator\":\"laboratory.turnaround_hours_mean\",\"breakdown\":{},"));
  assertTrue(mean.substring(0,mean.indexOf('}',mean.indexOf("\"value\""))+1).endsWith(",\"denominator\":\"2\",\"status\":\"OBSERVED\"}"),json);
  String median=json.substring(json.indexOf("{\"indicator\":\"laboratory.turnaround_hours_median\",\"breakdown\":{},"));
  assertTrue(median.substring(0,median.indexOf('}',median.indexOf("\"value\""))+1).endsWith(",\"numerator\":null,\"denominator\":null,\"status\":\"OBSERVED\"}"),json);
  assertTrue(json.contains("{\"key\":\"laboratory.tests_cancelled_individually\"")&&json.contains("\"reason\":\"NO_SOURCE_FIELD\"")&&json.contains("\"reason\":\"NEEDS_HOSPITAL_DEFINITION\""),json);
  assertTrue(json.contains("\"key\":\"laboratory.orders_open_over_7_days\"")&&json.contains("\"key\":\"laboratory.verified_without_collection_time\""),json);
  // aggregates only: no identifier of the patient, the order, the specimen or a result, and no accession number
  for(String secret:List.of(patient.toString(),order.toString(),sp[0],sp[1],first.toString(),amendment.toString()))assertFalse(json.contains(secret),"identifier in the statistics answer");
 }

 @Test void cancelledOrdersRejectedSpecimensAndEmptyTurnaroundAreCountedAsWhatTheyAre()throws Exception{
  ready();
  test("SYN-T1");
  configure("REJECTION_REASON",new LabConfigService.Proposal(null,null,null,"SYN_HEMOLYZED","Synthetic reason",null,null,null,null,null,null,null,"SYNTHETIC-SOURCE-0003",null));
  UUID cancelled=order(patient(),"SYN-T1");
  orders(clinician).cancel(ctx(clinician),UUID.randomUUID(),cancelled,"SYN_CANCEL",Instant.now());
  UUID open=order(patient(),"SYN-T1");
  String[] sp=collected(open);
  orders(tech).reject(ctx(tech),UUID.randomUUID(),UUID.fromString(sp[0]),"SYN_HEMOLYZED",null,Instant.now());

  String json=statistics();
  figure(json,"laboratory.orders_requested","","2");
  figure(json,"laboratory.orders_cancelled","","1");
  figure(json,"laboratory.tests_ordered","","2");
  figure(json,"laboratory.tests_completed","","0");
  figure(json,"laboratory.tests_pending","","1");
  figure(json,"laboratory.tests_cancelled_with_order","","1");
  figure(json,"laboratory.specimens_collected","","1");
  figure(json,"laboratory.specimens_received","","0");
  figure(json,"laboratory.specimens_rejected","","1");
  figure(json,"laboratory.specimens_rejected","\"category\":\"SYN_HEMOLYZED\"","1");
  figure(json,"laboratory.specimens_recollected","","1");
  figure(json,"laboratory.results_verified","","0");
  figure(json,"laboratory.result_amendments","","0");
  figure(json,"laboratory.turnaround_eligible","","0");
  // nothing verified: the mean and the median are undefined, never zero
  assertTrue(json.contains("{\"indicator\":\"laboratory.turnaround_hours_mean\",\"breakdown\":{},\"value\":null,\"numerator\":\"0.00\",\"denominator\":\"0\",\"status\":\"UNDEFINED\"}"),json);
  assertTrue(json.contains("{\"indicator\":\"laboratory.turnaround_hours_median\",\"breakdown\":{},\"value\":null,\"numerator\":null,\"denominator\":null,\"status\":\"UNDEFINED\"}"),json);
 }

 /** The count of one entry that needs attention. */
 private static long attention(String json,String key){
  var m=java.util.regex.Pattern.compile("\"key\":\""+java.util.regex.Pattern.quote(key)+"\"[^}]*\"count\":\\s*\"?(\\d+)").matcher(json);
  assertTrue(m.find(),"missing quality entry "+key);return Long.parseLong(m.group(1));
 }
 /** Setting statistics.orderOverdueDays: 7 days until the hospital chooses; the list of records follows the same days as the figure. */
 @Test void theHospitalSaysAfterHowManyDaysAnOrderIsOverdue()throws Exception{
  ready();String key="laboratory.orders_open_over_7_days";
  test("SYN-T1");
  orders(clinician).createOrder(ctx(clinician),UUID.randomUUID(),new LabOrderService.NewOrder(patient(),UUID.randomUUID(),"ROUTINE",List.of("SYN-T1"),null,null),Instant.now().minus(Duration.ofDays(3)));
  assertEquals(0L,attention(statistics(),key));
  UUID other=UUID.randomUUID();
  String choice="INSERT INTO consultation_arrival_settings(tenant_id,facility_id,version,command_id,reason_code,changed_by,changed_at,options) VALUES(?,?,1,?,'HOSPITAL_POLICY',?,now(),?::jsonb)";
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,other,"ST3-"+other);
   exec(c,choice,tenant,other,UUID.randomUUID(),clinician,"{\"orderOverdueDays\":2}");
  }
  assertEquals(0L,attention(statistics(),key),"the choice of another facility changes nothing here");
  try(Connection c=admin()){exec(c,choice,tenant,fac,UUID.randomUUID(),clinician,"{\"orderOverdueDays\":2}");}
  assertEquals(1L,attention(statistics(),key));
  var detail=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("statistics:detail"),Set.of());LocalDate today=LocalDate.now(ZoneOffset.UTC);
  assertTrue(StatRecordsPgTest.sameAsAggregate(scoped(detail),new LaboratoryArea(),new StatPeriod(today.minusDays(1),today.plusDays(1),ZoneOffset.UTC,Instant.now())).contains(key));
 }

 @Test void anotherFacilitySeesNoneOfTheseFigures()throws Exception{
  ready();
  test("SYN-T1");
  order(patient(),"SYN-T1");
  UUID other=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,other,"ST2-"+other);exec(c,"INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,1,gen_random_uuid(),false,false,'TEST_MANUAL_PATH',gen_random_uuid(),now())",tenant,other);}
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,new TrustedAccessContext(tenant,other,UUID.randomUUID(),Set.of("statistics:read"),Set.of()));
   String json=new LaboratoryArea().compute(c,new StatPeriod(today.minusDays(1),today.plusDays(1),ZoneOffset.UTC,Instant.now())).toJson();
   c.rollback();
   figure(json,"laboratory.orders_requested","","0");
   figure(json,"laboratory.tests_ordered","","0");
  }
 }
}
