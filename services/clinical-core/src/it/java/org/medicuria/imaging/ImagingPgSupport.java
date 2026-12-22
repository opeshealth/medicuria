package org.medicuria.imaging;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;

/** Fixtures for the M12 PostgreSQL tests: a disposable database, the restricted NON-OWNER runtime role, synthetic scope and obviously synthetic configuration. Not a test class. */
final class ImagingPgSupport {
 static final String REF="SYNTH-AUTH-REF-0001";
 static final ImagingModuleGate OPEN=ImagingModuleGate.fromEnvironment(k->Map.of(ImagingModuleGate.ENABLE_ENV,"true",ImagingModuleGate.REFERENCE_ENV,REF).get(k));
 static final Set<String> REQUESTER=Set.of("imaging:request","imaging:read","imaging:cancel","imaging:schedule");
 static final Set<String> REVIEWER=Set.of("imaging:screening-review","imaging:read");
 static final Set<String> RADIOGRAPHER=Set.of("imaging:acquire","imaging:schedule","imaging:read","imaging:pacs-launch");
 static final Set<String> RADIOLOGIST=Set.of("imaging:report","imaging:verify","imaging:read");
 static final Set<String> CONFIG_MAKER=Set.of("imaging:config-draft","imaging:read");
 static final Set<String> CONFIG_CHECKER=Set.of("imaging:config-approve","imaging:read");
 static final Set<String> EVERYTHING=Set.of("imaging:request","imaging:read","imaging:cancel","imaging:schedule","imaging:screening-review","imaging:acquire","imaging:pacs-launch","imaging:report","imaging:verify","imaging:config-draft","imaging:config-approve");

 static String env(String k){return System.getenv(k);}
 static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}

 /** In-memory stand-in for the M02 read contract. Test-only; the production default is RefusingSchedulingReadContract. */
 static final class FakeScheduling implements SchedulingReadContract {
  final Map<UUID,AppointmentView> appointments=new HashMap<>();
  /** Approves the synthetic room for the synthetic examinations the first time an appointment is added, so tests of an empty configuration still start empty. */
  Runnable approveRoom=()->{};
  @Override public Optional<AppointmentView> appointment(TrustedAccessContext actor,UUID id){return Optional.ofNullable(appointments.get(id));}
  UUID add(UUID patient,boolean active){
   approveRoom.run();approveRoom=()->{};
   UUID id=UUID.randomUUID();Instant s=Instant.parse("2030-01-01T09:00:00Z");
   appointments.put(id,new AppointmentView(id,patient,"SYNTH-ROOM-1",s,s.plusSeconds(1800),active,false));return id;
  }
 }

 final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 final UUID requester=UUID.randomUUID(),reviewer=UUID.randomUUID(),radiographer=UUID.randomUUID(),radiologist=UUID.randomUUID(),radiologist2=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 final FakeScheduling scheduling=new FakeScheduling();
 final Instant now=Instant.now();
 {
  scheduling.approveRoom=()->{try{activate("SCHEDULING_RESOURCE","SYNTH-ROOM-1",room());}catch(SQLException e){throw new IllegalStateException(e);}};
 }
 private static Map<String,Object> room(){Map<String,Object> out=new LinkedHashMap<>();for(String modality:List.of("CT","MR","US","DX","XR","MG","NM"))out.put(modality,Map.of("LOCAL",List.of("SYN-1")));return out;}

 void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}

 void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"M12A-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"M12B-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"M12C-"+fac3);
   // These suites exercise booking before acquisition: order-flow settings (V498) off. ImagingWalkInPgIntegrationTest covers the default.
   exec(c,"INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,1,gen_random_uuid(),false,false,'TEST_MANUAL_PATH',gen_random_uuid(),now())",tenant,fac);exec(c,"INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,1,gen_random_uuid(),false,false,'TEST_MANUAL_PATH',gen_random_uuid(),now())",tenant,fac2);exec(c,"INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,1,gen_random_uuid(),false,false,'TEST_MANUAL_PATH',gen_random_uuid(),now())",tenant2,fac3);
  }
 }
 UUID patient()throws SQLException{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 TrustedAccessContext who(UUID t,UUID f,UUID actor,Set<String> caps){return new TrustedAccessContext(t,f,actor,caps,Set.of());}
 TrustedAccessContext who(UUID actor,Set<String> caps){return who(tenant,fac,actor,caps);}
 BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 ImagingJdbc svc(TrustedAccessContext a){return new ImagingJdbc(scoped(a),OPEN,scheduling,new RefusingPacsViewerPort());}
 ImagingJdbc svc(TrustedAccessContext a,ImagingModuleGate gate){return new ImagingJdbc(scoped(a),gate,scheduling,new RefusingPacsViewerPort());}

 /** Synthetic governed configuration, drafted by one person and approved by another. Content is a fixture marker, never clinical content. */
 // A screening protocol fixture has one synthetic question (q1) that every request answers: the service refuses a request with an unanswered question (W3-02).
 UUID activate(String kind,String key)throws SQLException{return activate(kind,key,"SCREENING_PROTOCOL".equals(kind)?new LinkedHashMap<>(Map.of("questions",List.of("q1"))):new LinkedHashMap<>(Map.of("synthetic","fixture-only-"+key)));}
 UUID activate(String kind,String key,Map<String,Object> content)throws SQLException{
  var m=who(maker,CONFIG_MAKER);var k=who(checker,CONFIG_CHECKER);
  UUID id=svc(m).draftConfig(m,UUID.randomUUID(),kind,key,content,now).id();
  svc(k).approveConfig(k,id,now);
  return id;
 }
 /** The second review of a risky screening is off by default (V1232); the suites that exercise it switch it on as a hospital does. */
 void secondReviewOn(){
  var k=who(checker,CONFIG_CHECKER);
  svc(k).changeImagingSettings(k,UUID.randomUUID(),30,null,false,"SYN_SECOND_REVIEW",new ImagingJdbc.WorkflowRules(true,false,false,true,true),now);
 }
 void seedConfiguration(String modality)throws SQLException{activate("SCREENING_PROTOCOL",modality);activate("REPORT_TEMPLATE",modality);}

 static ImagingJdbc.RequestInput request(UUID patient,String modality,String screening){
  return new ImagingJdbc.RequestInput(patient,UUID.randomUUID(),"LOCAL","SYN-1","Synthetic procedure",modality,"ROUTINE","Synthetic indication",false,screening,new LinkedHashMap<>(Map.of("q1","a1")));
 }
 static ImagingJdbc.AcquisitionInput acquisition(String modality,String uid,Instant at){return new ImagingJdbc.AcquisitionInput(uid,"COMPLETED",modality,2,10,at.minusSeconds(60),true);}
 static ImagingJdbc.ReportInput report(boolean critical){return new ImagingJdbc.ReportInput("Synthetic findings","Synthetic impression","Synthetic comparison",critical,null);}
 static void refused(String code,Runnable r){var e=org.junit.jupiter.api.Assertions.assertThrows(ImagingRefusal.class,r::run);org.junit.jupiter.api.Assertions.assertEquals(code,e.code());}

 /** Drives one request to ACQUIRED. Returns {requestId, patient}. */
 UUID acquiredRequest(String modality,UUID patient)throws SQLException{
  var rq=who(requester,REQUESTER);var rg=who(radiographer,RADIOGRAPHER);
  UUID req=svc(rq).createRequest(rq,UUID.randomUUID(),request(patient,modality,"CLEARED"),now).id();
  UUID appt=scheduling.add(patient,true);
  svc(rg).book(rg,UUID.randomUUID(),req,appt,1,now);
  svc(rg).acquire(rg,UUID.randomUUID(),req,acquisition(modality,"1.2.826.0.1.3680043.10."+Math.abs(UUID.randomUUID().getMostSignificantBits()),now),2,now);
  return req;
 }
}
