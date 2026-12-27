package org.medicuria.statistics;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.imaging.ImagingJdbc;
import org.medicuria.imaging.ImagingModuleGate;
import org.medicuria.imaging.ImagingPorts;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Hospital statistician area "imaging" on a REAL PostgreSQL as the restricted runtime role. Imaging is driven through its own service (ImagingJdbc), as
 * ImagingPgIntegrationTest does; the figures are then read by a caller who holds statistics:read ONLY. Synthetic codes only.
 */
final class ImagingAreaPgTest {
 private static final String REF="SYNTH-AUTH-REF-0001";
 private static final ImagingModuleGate OPEN=ImagingModuleGate.fromEnvironment(k->Map.of(ImagingModuleGate.ENABLE_ENV,"true",ImagingModuleGate.REFERENCE_ENV,REF).get(k));
 private static final Set<String> REQUESTER=Set.of("imaging:request","imaging:read","imaging:cancel","imaging:schedule");
 private static final Set<String> RADIOGRAPHER=Set.of("imaging:acquire","imaging:schedule","imaging:read","imaging:pacs-launch");
 private static final Set<String> RADIOLOGIST=Set.of("imaging:report","imaging:verify","imaging:read");
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static String scalar(String sql,Object...a)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}
 }

 /** In-memory stand-in for the M02 read contract, as in the imaging module's own PostgreSQL tests. */
 private static final class FakeScheduling implements ImagingPorts.SchedulingReadContract {
  final Map<UUID,AppointmentView> appointments=new HashMap<>();
  @Override public Optional<AppointmentView> appointment(TrustedAccessContext actor,UUID id){return Optional.ofNullable(appointments.get(id));}
  UUID add(UUID patient){
   UUID id=UUID.randomUUID();Instant s=Instant.parse("2030-01-01T09:00:00Z");
   appointments.put(id,new AppointmentView(id,patient,"SYNTH-ROOM-1",s,s.plusSeconds(1800),true,false));return id;
  }
 }

 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID();
 private final UUID requester=UUID.randomUUID(),radiographer=UUID.randomUUID(),radiologist=UUID.randomUUID(),radiologist2=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private final FakeScheduling scheduling=new FakeScheduling();
 private final Instant now=Instant.now();

 private TrustedAccessContext who(UUID actor,Set<String> caps){return new TrustedAccessContext(tenant,fac,actor,caps,Set.of());}
 private TrustedAccessContext rq(){return who(requester,REQUESTER);}
 private TrustedAccessContext rg(){return who(radiographer,RADIOGRAPHER);}
 private TrustedAccessContext rl(){return who(radiologist,RADIOLOGIST);}
 private TrustedAccessContext rl2(){return who(radiologist2,RADIOLOGIST);}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private ImagingJdbc svc(TrustedAccessContext a){return new ImagingJdbc(scoped(a),OPEN,scheduling,new ImagingPorts.RefusingPacsViewerPort());}
 private void activate(String kind,String key,Map<String,Object> content){
  var m=who(maker,Set.of("imaging:config-draft","imaging:read"));var k=who(checker,Set.of("imaging:config-approve","imaging:read"));
  UUID id=svc(m).draftConfig(m,UUID.randomUUID(),kind,key,content,now).id();
  svc(k).approveConfig(k,id,now);
 }
 private void ready()throws SQLException{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")),"MEDICURIA_CC_PG_TEST");
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"SI1-"+fac);
  }
  for(String modality:List.of("CT","US")){
   activate("SCREENING_PROTOCOL",modality,new LinkedHashMap<>(Map.of("questions",List.of("q1"))));
   activate("REPORT_TEMPLATE",modality,new LinkedHashMap<>(Map.of("synthetic","fixture-only-"+modality)));
  }
  Map<String,Object> room=new LinkedHashMap<>();for(String modality:List.of("CT","US"))room.put(modality,Map.of("LOCAL",List.of("SYN-1")));
  activate("SCHEDULING_RESOURCE","SYNTH-ROOM-1",room);
 }
 private UUID patient()throws SQLException{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}
  return p;
 }
 private UUID request(UUID patient,String modality){return requestFor(patient,UUID.randomUUID(),modality);}
 private UUID requestFor(UUID patient,UUID encounter,String modality){
  return svc(rq()).createRequest(rq(),UUID.randomUUID(),new ImagingJdbc.RequestInput(patient,encounter,"LOCAL","SYN-1","Synthetic procedure",modality,"ROUTINE","Synthetic indication",false,"CLEARED",
   new LinkedHashMap<>(Map.of("q1","a1"))),now).id();
 }
 /** The encounter occupies a bed of ward MED since two hours before the request (still in it). */
 private void inBed(UUID encounter,UUID patient)throws SQLException{
  UUID ward=UUID.randomUUID(),bed=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,'MED','Synthetic ward','ACTIVE',1,?)",tenant,fac,ward,Timestamp.from(now.minusSeconds(86400)));
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'M1','IN_SERVICE',1,?)",tenant,fac,bed,ward,Timestamp.from(now.minusSeconds(86400)));
   exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,?,?)",
    tenant,fac,UUID.randomUUID(),UUID.randomUUID(),bed,encounter,patient,Timestamp.from(now.minusSeconds(7200)),requester);
  }
 }
 /** The encounter was seen at consultation point OPD1 an hour before the request (completed, never in a bed). */
 private void seenAtClinic(UUID encounter,UUID patient)throws SQLException{
  UUID point=UUID.randomUUID();String token=(UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","").substring(0,43);
  Timestamp day=Timestamp.from(now.minusSeconds(86400)),queued=Timestamp.from(now.minusSeconds(3600)),ended=Timestamp.from(now.minusSeconds(1800));
  try(Connection c=admin()){
   exec(c,"INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,'OPD1','Synthetic point','Point synthétique',?,?,?,?,?)",
    tenant,fac,point,UUID.randomUUID(),token,requester,day,requester,day);
   exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,encounter_id,queued_at,started_at,ended_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'REGISTRATION','COMPLETED',?,?,?,?,?,?,?)",
    tenant,fac,UUID.randomUUID(),patient,point,encounter,queued,queued,ended,requester,requester,ended);
  }
 }

 @Test void examinationsRequestedAreCountedByTheWardOrConsultationPointOfTheEncounter()throws Exception{
  ready();
  UUID inpatient=patient(),outpatient=patient(),unlinked=patient(),ward=UUID.randomUUID(),clinic=UUID.randomUUID();
  inBed(ward,inpatient);seenAtClinic(clinic,outpatient);
  requestFor(inpatient,ward,"CT");requestFor(outpatient,clinic,"US");requestFor(unlinked,UUID.randomUUID(),"CT");
  String json=statistics(fac);
  figure(json,"imaging.examinations_by_requesting_unit","","3");
  figure(json,"imaging.examinations_by_requesting_unit","\"ward\":\"MED\"","1");
  figure(json,"imaging.examinations_by_requesting_unit","\"clinic\":\"OPD1\"","1");
  figure(json,"imaging.examinations_by_requesting_unit","\"service\":\"unknown\"","1");
  for(UUID secret:List.of(inpatient,outpatient,unlinked,ward,clinic))assertFalse(json.contains(secret.toString()),"identifier in the statistics answer");
 }
 private void bookAndAcquire(UUID request,UUID patient,String modality,String outcome){
  svc(rg()).book(rg(),UUID.randomUUID(),request,scheduling.add(patient),1,now);
  svc(rg()).acquire(rg(),UUID.randomUUID(),request,new ImagingJdbc.AcquisitionInput("1.2.826.0.1.3680043.10."+Math.abs(UUID.randomUUID().getMostSignificantBits()),outcome,modality,2,10,now.minusSeconds(3600),true),2,now);
 }
 /** Drafts, submits (author) and verifies (a different radiologist) one report version. amends null = the original report. */
 private UUID report(UUID request,UUID amends){
  UUID v=svc(rl()).draftReport(rl(),UUID.randomUUID(),request,new ImagingJdbc.ReportInput("Synthetic findings","Synthetic impression","Synthetic comparison",false,null),amends,amends==null?null:"SYN_ADDENDUM",now).id();
  svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,now);
  svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),v,2,now);
  return v;
 }
 private String statistics(UUID facility)throws SQLException{
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  var reader=new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of("statistics:read"),Set.of());
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,reader);
   String json=new ImagingArea().compute(c,new StatPeriod(today.minusDays(1),today.plusDays(1),ZoneOffset.UTC,Instant.now())).toJson();
   c.rollback();
   return json;
  }
 }
 private static void figure(String json,String indicator,String breakdown,String value){
  String row="{\"indicator\":\""+indicator+"\",\"breakdown\":{"+breakdown+"},\"value\":"+(value==null?"null":"\""+value+"\"")+",";
  assertTrue(json.contains(row),()->"expected "+row+" in "+json);
 }

 @Test void anAmendedReportIsAnAmendmentAndNeverAnExtraExamination()throws Exception{
  ready();
  UUID p=patient();
  // 1: requested, scheduled, performed, reported, then the verified report is amended
  UUID done=request(p,"CT");bookAndAcquire(done,p,"CT","COMPLETED");
  UUID original=report(done,null);
  UUID amendment=report(done,original);
  assertEquals("VERIFIED",scalar("SELECT status FROM imaging_report_versions WHERE version_id=?",original),"the verified original report is kept");
  assertEquals("AMENDMENT",scalar("SELECT kind FROM imaging_report_versions WHERE version_id=?",amendment));
  // 2: performed in part, not reported   3: requested only   4: cancelled
  UUID partial=request(p,"US");bookAndAcquire(partial,p,"US","PARTIAL");
  UUID waiting=request(p,"CT");
  UUID cancelled=request(p,"CT");
  svc(rq()).cancel(rq(),UUID.randomUUID(),cancelled,"SYN_CHANGED_MIND",1,now);

  String json=statistics(fac);
  figure(json,"imaging.examinations_requested","","4");
  figure(json,"imaging.examinations_requested","\"modality\":\"CT\"","3");
  figure(json,"imaging.examinations_requested","\"modality\":\"US\"","1");
  figure(json,"imaging.examinations_requested","\"codeSystem\":\"LOCAL\",\"code\":\"SYN-1\"","4");
  figure(json,"imaging.examinations_scheduled","","2");
  figure(json,"imaging.examinations_performed","","2");
  figure(json,"imaging.examinations_performed","\"outcome\":\"COMPLETED\"","1");
  figure(json,"imaging.examinations_performed","\"outcome\":\"PARTIAL\"","1");
  figure(json,"imaging.examinations_performed","\"modality\":\"US\"","1");
  figure(json,"imaging.examinations_cancelled","","1");
  figure(json,"imaging.examinations_pending","","1");
  figure(json,"imaging.examinations_pending","\"modality\":\"CT\"","1");
  figure(json,"imaging.examinations_pending","\"modality\":\"US\"","0");
  // the amendment is counted on its own: still one examination reported
  figure(json,"imaging.examinations_reported","","1");
  figure(json,"imaging.examinations_reported","\"modality\":\"CT\"","1");
  figure(json,"imaging.report_amendments","","1");
  figure(json,"imaging.report_amendments","\"modality\":\"CT\"","1");
  // performed one hour before the report was verified
  figure(json,"imaging.turnaround_eligible","","1");
  figure(json,"imaging.turnaround_missing_performed_time","","0");
  assertTrue(json.contains("{\"indicator\":\"imaging.turnaround_hours_mean\",\"breakdown\":{},\"value\":\"1.00\",\"numerator\":\"1.00\",\"denominator\":\"1\",\"status\":\"OBSERVED\"}"),json);
  assertTrue(json.contains("{\"indicator\":\"imaging.turnaround_hours_median\",\"breakdown\":{},\"value\":\"1.00\",\"numerator\":null,\"denominator\":null,\"status\":\"OBSERVED\"}"),json);
  // The requesting unit is counted now (examinations_by_requesting_unit): imaging has nothing left that it cannot capture.
  assertTrue(json.contains("\"notCaptured\":[]"),json);
  figure(json,"imaging.examinations_by_requesting_unit","","4");
  figure(json,"imaging.examinations_by_requesting_unit","\"service\":\"unknown\"","4");
  assertTrue(json.contains("\"key\":\"imaging.acquired_over_7_days_without_verified_report\""),json);
  // aggregates only: no identifier of the patient, a request or a report version, no accession number and no report text
  String accession=scalar("SELECT accession_number FROM imaging_requests WHERE request_id=?",done);
  for(String secret:List.of(p.toString(),done.toString(),partial.toString(),waiting.toString(),cancelled.toString(),original.toString(),amendment.toString(),accession,"Synthetic findings","Synthetic indication"))
   assertFalse(json.contains(secret),"identifier or text in the statistics answer");
 }

 /** The count of one entry that needs attention. */
 private static long attention(String json,String key){
  var m=java.util.regex.Pattern.compile("\"key\":\""+java.util.regex.Pattern.quote(key)+"\"[^}]*\"count\":\\s*\"?(\\d+)").matcher(json);
  assertTrue(m.find(),"missing quality entry "+key);return Long.parseLong(m.group(1));
 }
 /** Setting statistics.orderOverdueDays: 7 days until the hospital chooses; the list of records follows the same days as the figure. */
 @Test void theHospitalSaysAfterHowManyDaysAnOrderIsOverdue()throws Exception{
  ready();String key="imaging.acquired_over_7_days_without_verified_report";
  UUID p=patient(),done=request(p,"CT");
  svc(rg()).book(rg(),UUID.randomUUID(),done,scheduling.add(p),1,now);
  svc(rg()).acquire(rg(),UUID.randomUUID(),done,new ImagingJdbc.AcquisitionInput("1.2.826.0.1.3680043.10."+Math.abs(UUID.randomUUID().getMostSignificantBits()),"COMPLETED","CT",2,10,now.minus(Duration.ofDays(3)),true),2,now);
  assertEquals(0L,attention(statistics(fac),key));
  UUID other=UUID.randomUUID();
  String choice="INSERT INTO consultation_arrival_settings(tenant_id,facility_id,version,command_id,reason_code,changed_by,changed_at,options) VALUES(?,?,1,?,'HOSPITAL_POLICY',?,now(),?::jsonb)";
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,other,"SI3-"+other);
   exec(c,choice,tenant,other,UUID.randomUUID(),requester,"{\"orderOverdueDays\":2}");
  }
  assertEquals(0L,attention(statistics(fac),key),"the choice of another facility changes nothing here");
  try(Connection c=admin()){exec(c,choice,tenant,fac,UUID.randomUUID(),requester,"{\"orderOverdueDays\":2}");}
  assertEquals(1L,attention(statistics(fac),key));
  var detail=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("statistics:detail"),Set.of());LocalDate today=LocalDate.now(ZoneOffset.UTC);
  assertTrue(StatRecordsPgTest.sameAsAggregate(scoped(detail),new ImagingArea(),new StatPeriod(today.minusDays(1),today.plusDays(1),ZoneOffset.UTC,Instant.now())).contains(key));
 }

 @Test void anotherFacilitySeesNoneOfTheseFigures()throws Exception{
  ready();
  request(patient(),"CT");
  UUID other=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,other,"SI2-"+other);}
  figure(statistics(fac),"imaging.examinations_requested","","1");
  String json=statistics(other);
  figure(json,"imaging.examinations_requested","","0");
  figure(json,"imaging.examinations_pending","","0");
  assertTrue(json.contains("{\"indicator\":\"imaging.turnaround_hours_mean\",\"breakdown\":{},\"value\":null,\"numerator\":\"0.00\",\"denominator\":\"0\",\"status\":\"UNDEFINED\"}"),json);
 }
}
