package org.medicuria.testdeployment;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.lang.reflect.Proxy;
import java.net.*;
import java.net.http.*;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.medicuria.security.TrustedAccessContext;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.testdeployment.SyntheticFixtures.*;

/**
 * The synthetic composition root over a REAL HTTP server, signed synthetic tokens, the restricted NOBYPASSRLS role and PostgreSQL 18.6.
 * Encounter aggregate, bed authority and ADT workflow run on their real code paths (no FakeGateway). Synthetic identities only.
 */
final class SyntheticTestDeploymentPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource runtime(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}

 @TempDir Path dir;
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID clin=UUID.randomUUID(),appr=UUID.randomUUID(),mgr=UUID.randomUUID(),nurse=UUID.randomUUID(),charge=UUID.randomUUID(),viewer=UUID.randomUUID(),revoked=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private final UUID p1=UUID.randomUUID(),p2=UUID.randomUUID(),pMerged=UUID.randomUUID(),pUnknown=UUID.randomUUID(),pForeign=UUID.randomUUID();
 private org.medicuria.boot.ClinicalCoreApplication.Listening server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final java.security.PrivateKey priv=KEY.pair().getPrivate();

 private static Connection scopedConn(org.medicuria.security.TrustedAccessContext a)throws SQLException{
  Connection c=runtime().getConnection();c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,a);return c;
 }
 private void fixtures()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"S1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"S2-"+fac2);
   for(UUID p:List.of(p1,p2,pMerged))exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,pForeign,fac2);
  }
  // a real maker-checker merge through the M01 identity authority (pMerged -> p1)
  var maker=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("patient:merge-request"),Set.of());
  var checker=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("patient:merge-decide"),Set.of());
  UUID req=UUID.randomUUID();Instant at=Instant.now();
  new org.medicuria.registration.PatientIdentityJdbc(()->scopedConn(maker)).requestMerge(maker,UUID.randomUUID(),req,pMerged,p1,"synthetic-evidence-ref-0001",at);
  new org.medicuria.registration.PatientIdentityJdbc(()->scopedConn(checker)).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",at);
 }
 private String roster(){
  String patients=p1+","+p2+","+pMerged+","+pUnknown+","+pForeign;
  return HEADER
   +rosterLine(1,clin,tenant,fac,"patient:read,encounter.provision,encounter.write,encounter.read,encounter.audit.read,encounter.assign",patients,true,true,false)
   +rosterLine(2,appr,tenant,fac,"patient:read,encounter.write,encounter.admission.approve,encounter.discharge.authorize",patients,true,true,false)
   +rosterLine(3,mgr,tenant,fac,"bed:manage,bed:assign,bed:read",""   ,true,true,false)
   +rosterLine(4,nurse,tenant,fac,"patient:read,bed:assign,bed:read,adt:consent:record,adt:outcome:propose","",true,true,false)
   +rosterLine(5,charge,tenant,fac,"bed:read,adt:outcome:confirm","",true,true,false)
   +rosterLine(6,viewer,tenant,fac,"bed:read","",true,true,false)
   +rosterLine(7,revoked,tenant,fac,"bed:manage,bed:read","",true,true,true)
   +rosterLine(8,elsewhere,tenant,fac2,"bed:manage,bed:assign,bed:read","",true,true,false);
 }
 private void start()throws Exception{
  fixtures();
  Map<String,String> e=SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,roster()));
  int port;try(ServerSocket s=new ServerSocket(0)){port=s.getLocalPort();}
  e.put("MEDICURIA_TEST_PORT",String.valueOf(Math.max(port,1024)));
  e.put("MEDICURIA_TEST_DB_URL","jdbc:postgresql://127.0.0.1:5432/synthetic_test_db");
  var cfg=SyntheticDeploymentConfig.fromEnvironment(e);
  server=SyntheticTestCompositionRoot.start(cfg,runtime(),Clock.systemUTC(),k->"MEDICURIA_CLINICAL_CONSENT_CHECK".equals(k)?"0":System.getenv(k));
  base=URI.create("http://127.0.0.1:"+server.port());
 }
 private String tok(UUID actor,UUID f){return SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,actor,tenant,f,Instant.now().minusSeconds(5),300);}
 private String tok(UUID actor){return tok(actor,fac);}
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private String enc(UUID p,UUID e,String suffix){return "/api/v1/clinical/patients/"+p+"/encounters/"+e+"/"+suffix;}
 private String prov(UUID p,UUID e){return "/api/v1/clinical/synthetic/patients/"+p+"/encounters/"+e+"/provision";}
 private long cmd(UUID actor,UUID p,UUID e,long rev,String op,String inputs)throws Exception{
  var r=call("POST",enc(p,e,"commands"),tok(actor),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+rev+",\"operation\":\""+op+"\",\"inputs\":{"+inputs+"}}");
  if(r.statusCode()!=200)System.err.println("DEBUG "+op+" rev="+rev+" -> "+r.body()+" db="+java.util.Arrays.toString(rows("SELECT revision, length(encrypted_snapshot) FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id='"+e+"'")));
  assertEquals(200,r.statusCode(),op+": "+r.body());return Long.parseLong(field(r.body(),"revision"));
 }
 /** provisioned, active, admission requested by clin and approved by appr; returns revision */
 private long approvedAdmission(UUID p,UUID e)throws Exception{
  assertEquals(201,call("POST",prov(p,e),tok(clin),null).statusCode());
  long r=cmd(clin,p,e,0,"encounter.checkin","");r=cmd(clin,p,e,r,"encounter.activate","");
  r=cmd(clin,p,e,r,"encounter.assign_clinician","\"clinicianId\":\""+clin+"\"");
  r=cmd(clin,p,e,r,"encounter.request_admission","\"reason\":\"synthetic observation admission\"");
  return cmd(appr,p,e,r,"encounter.approve_admission","");
 }
 private String ward(String code)throws Exception{return field(call("POST","/api/v1/clinical/wards",tok(mgr),"{\"code\":\""+code+"\",\"name\":\"Synthetic ward\"}").body(),"wardId");}
 private String bed(String ward,String code)throws Exception{return field(call("POST","/api/v1/clinical/wards/"+ward+"/beds",tok(mgr),"{\"code\":\""+code+"\"}").body(),"bedId");}
 private void grant(String ward,UUID staff,String priv)throws Exception{assertEquals(201,call("POST","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok(mgr),"{\"staffId\":\""+staff+"\",\"privilege\":\""+priv+"\"}").statusCode());}
 private String assignBody(UUID e,UUID p){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"encounterId\":\""+e+"\",\"patientId\":\""+p+"\"}";}
 private void consent(UUID e,UUID p)throws Exception{
  assertEquals(201,call("POST","/api/v1/clinical/adt/encounters/"+e+"/consent",tok(nurse),"{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p+"\",\"decision\":\"GRANTED\",\"basis\":\"PATIENT\",\"evidenceRef\":\"SYNTHETIC CONSENT FORM 1\"}").statusCode());
 }
 private static Object[] rows(String sql){try(Connection c=admin();Statement st=c.createStatement();ResultSet r=st.executeQuery(sql)){r.next();return new Object[]{r.getObject(1),r.getObject(2)};}catch(Exception x){return new Object[]{x.toString()};}}
 private void stop(){if(server!=null)server.close();}

 @Test void bannerModeEndpointAndEveryResponseCarryTheSyntheticMarker()throws Exception{
  ready();var old=System.err;var cap=new ByteArrayOutputStream();System.setErr(new PrintStream(cap));
  try{start();}finally{System.setErr(old);}
  try{
   String err=cap.toString();assertTrue(err.contains("SYNTHETIC-DATA TEST DEPLOYMENT")&&err.contains("NOT FOR REAL PATIENTS"),"banner printed at start-up");
   var r=call("GET","/api/v1/clinical/synthetic/mode",null,null);
   assertEquals(200,r.statusCode());assertTrue(r.body().contains("synthetic-test-only")&&r.body().contains("\"realPatientData\":false"));
   assertEquals("true",r.headers().firstValue("X-Medicuria-Synthetic-Data-Only").orElse(null));
   var denied=call("GET","/api/v1/clinical/wards/occupancy",null,null);
   assertEquals(401,denied.statusCode());assertEquals("true",denied.headers().firstValue("X-Medicuria-Synthetic-Data-Only").orElse(null),"even refusals are marked");
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/synthetic/mode")).header("X-Medicuria-Mode","production").GET().build();
   assertEquals("synthetic-test-only",field(client.send(forged,HttpResponse.BodyHandlers.ofString()).body(),"mode"),"a request cannot select a mode");
  }finally{stop();}
 }

 @Test void authenticationBoundaryRefusesEverythingNotSignedByThePinnedSyntheticIssuer()throws Exception{
  ready();start();try{
   String path="/api/v1/clinical/wards/occupancy";
   assertEquals(200,call("GET",path,tok(viewer),null).statusCode());
   assertEquals(401,call("GET",path,null,null).statusCode());
   assertEquals(401,call("GET",path,"aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbb.cccccccccccccccc",null).statusCode());
   assertEquals(401,call("GET",path,SyntheticTestKit.mint(OTHER_KEY.pair().getPrivate(),KEY.kid(),ISSUER,AUDIENCE,viewer,tenant,fac,Instant.now().minusSeconds(5),300),null).statusCode(),"another key");
   assertEquals(401,call("GET",path,SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,viewer,tenant,fac,Instant.now().minusSeconds(900),300),null).statusCode(),"expired");
   assertEquals(401,call("GET",path,SyntheticTestKit.mint(priv,KEY.kid(),"https://accounts.google.com",AUDIENCE,viewer,tenant,fac,Instant.now().minusSeconds(5),300),null).statusCode(),"real issuer name");
   assertEquals(401,call("GET",path,tok(revoked),null).statusCode(),"revoked on the roster");
   assertEquals(401,call("GET",path,tok(UUID.randomUUID()),null).statusCode(),"unlisted actor");
   assertEquals(401,call("GET",path,tok(viewer,fac2),null).statusCode(),"token claims a facility the roster does not grant");
   var h=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok(viewer)).header("X-Facility-Id",fac2.toString()).GET().build();
   assertEquals(400,client.send(h,HttpResponse.BodyHandlers.ofString()).statusCode(),"scope headers refused");
  }finally{stop();}
 }

 @Test void admissionToDischargeRunsOnTheRealAggregateBedAuthorityAndAdtWorkflow()throws Exception{
  ready();start();try{
   // this hospital names the people of each ward and asks for consent to admission; both are off by default (V1222, V1216)
   try(Connection c=admin()){for(String rule:List.of("admission.ward_grant_required","admission.consent_required"))
    exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,?,1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac,rule);}
   UUID e=UUID.randomUUID();long rev=approvedAdmission(p1,e);
   String w=ward("SYN1"),b1=bed(w,"B1"),b2=bed(w,"B2");
   // provisioning twice, wrong patients and missing capability
   assertEquals(409,call("POST",prov(p1,e),tok(clin),null).statusCode(),"already provisioned");
   assertEquals(404,call("POST",prov(UUID.randomUUID(),UUID.randomUUID()),tok(clin),null).statusCode(),"patient not on the roster: no evidence");
   assertEquals(404,call("POST",prov(p2,UUID.randomUUID()),tok(appr),null).statusCode(),"no provision capability");
   rev=cmd(clin,p1,e,rev,"encounter.propose_bed","\"bedId\":\""+b1+"\"");
   // admission gates, in order: ward privilege, consent, then the aggregate facts
   assertEquals(403,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok(nurse),assignBody(e,p1)).statusCode(),"no ward ADMIT privilege");
   grant(w,nurse,"ADMIT");grant(w,nurse,"TRANSFER");
   assertEquals(409,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok(nurse),assignBody(e,p1)).statusCode(),"consent not recorded");
   consent(e,p1);
   assertEquals(409,call("POST","/api/v1/clinical/beds/"+b2+"/assignments",tok(nurse),assignBody(e,p1)).statusCode(),"bed other than the proposed one");
   String ab=assignBody(e,p1);
   var placed=call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok(nurse),ab);assertEquals(201,placed.statusCode(),placed.body());
   assertEquals(200,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok(nurse),ab).statusCode(),"idempotent replay");
   assertEquals(1L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",e));
   // another facility sees neither the encounter nor the ward
   assertTrue(call("GET","/api/v1/clinical/wards/occupancy",tok(elsewhere,fac2),null).body().contains("\"wards\":[]"));
   assertEquals(404,call("GET",enc(p1,e,"summary"),tok(elsewhere,fac2),null).statusCode(),"cross-facility summary");
   // transfer to the second bed
   var tr=call("POST","/api/v1/clinical/encounters/"+e+"/bed-transfer",tok(nurse),"{\"commandId\":\""+UUID.randomUUID()+"\",\"toBedId\":\""+b2+"\",\"reason\":\"BED_CHANGE\"}");
   assertEquals(201,tr.statusCode(),tr.body());
   // discharge: plan (S06) then authorised discharge (S07) in the aggregate, then the ADT outcome (maker-checker) frees the bed
   var early=call("POST","/api/v1/clinical/adt/encounters/"+e+"/outcome",tok(nurse),"{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p1+"\",\"outcome\":\"DISCHARGED\",\"reason\":\"synthetic discharge\"}");
   assertEquals(409,early.statusCode(),"discharge not authorised in the aggregate yet: "+early.body());
   rev=cmd(clin,p1,e,rev,"encounter.submit_discharge_plan","\"plan\":\"synthetic discharge plan\"");
   assertEquals(404,call("POST",enc(p1,e,"commands"),tok(viewer),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+rev+",\"operation\":\"encounter.authorize_discharge\",\"inputs\":{\"authority\":\"x\"}}").statusCode(),"viewer has no evidence");
   rev=cmd(appr,p1,e,rev,"encounter.authorize_discharge","\"authority\":\"synthetic responsible clinician\"");
   var o=call("POST","/api/v1/clinical/adt/encounters/"+e+"/outcome",tok(nurse),"{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p1+"\",\"outcome\":\"DISCHARGED\",\"reason\":\"synthetic discharge\"}");
   assertEquals(201,o.statusCode(),o.body());String oid=field(o.body(),"outcomeId");
   assertEquals(403,call("POST","/api/v1/clinical/adt/outcomes/"+oid+"/confirm",tok(nurse),"{\"commandId\":\""+UUID.randomUUID()+"\"}").statusCode(),"proposer cannot confirm");
   // no billing service here: the ward is told so, never "unpaid", and goes on with a recorded reason (V1231)
   var silent=call("POST","/api/v1/clinical/adt/outcomes/"+oid+"/confirm",tok(charge),"{\"commandId\":\""+UUID.randomUUID()+"\"}");
   assertEquals(409,silent.statusCode());assertTrue(silent.body().contains("billing_not_answering"),silent.body());
   assertEquals(200,call("POST","/api/v1/clinical/adt/outcomes/"+oid+"/confirm",tok(charge),"{\"commandId\":\""+UUID.randomUUID()+"\",\"withoutPayment\":{\"basis\":\"BILLING_SILENT\",\"reason\":\"billing is down\"}}").statusCode());
   assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",e));
   var sum=call("GET",enc(p1,e,"summary"),tok(clin),null);assertEquals(200,sum.statusCode(),sum.body());assertEquals("DISCHARGED",field(sum.body(),"stage"));
   assertEquals(200,call("GET",enc(p1,e,"audit"),tok(clin),null).statusCode());
   assertEquals(200,call("GET","/api/v1/clinical/adt/census",tok(viewer),null).statusCode());
  }finally{stop();}
 }

 @Test void placementRefusesWhenTheAdmissionIsNotApproved()throws Exception{
  ready();start();try{
   UUID e=UUID.randomUUID();
   assertEquals(201,call("POST",prov(p2,e),tok(clin),null).statusCode());
   long r=cmd(clin,p2,e,0,"encounter.checkin","");r=cmd(clin,p2,e,r,"encounter.activate","");cmd(clin,p2,e,r,"encounter.request_admission","\"reason\":\"synthetic\"");
   String w=ward("SYN2"),b=bed(w,"B1");grant(w,nurse,"ADMIT");consent(e,p2);
   assertEquals(409,call("POST","/api/v1/clinical/beds/"+b+"/assignments",tok(nurse),assignBody(e,p2)).statusCode(),"admission_not_approved");
   assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=?",e));
  }finally{stop();}
 }

 @Test void patientExistenceGateRefusesMergedUnknownAndForeignPatientsAtEncounterAndAdmissionIntake()throws Exception{
  ready();start();try{
   // encounter intake (provisioning): the roster even lists these patients, so only the M01 identity gate can refuse
   assertEquals(409,call("POST",prov(pMerged,UUID.randomUUID()),tok(clin),null).statusCode(),"merged patient is never followed silently");
   assertEquals(404,call("POST",prov(pUnknown,UUID.randomUUID()),tok(clin),null).statusCode(),"unknown patient");
   assertEquals(404,call("POST",prov(pForeign,UUID.randomUUID()),tok(clin),null).statusCode(),"patient of another facility is indistinguishable from unknown");
   assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id IN (?,?,?)",pMerged,pUnknown,pForeign));
   // admission intake (bed placement): provision a case row directly for each so that ONLY the identity gate can refuse
   String w=ward("SYN3"),b=bed(w,"B1");grant(w,nurse,"ADMIT");
   var wantCodes=Map.of(pMerged,409,pUnknown,404,pForeign,404);
   for(var en:wantCodes.entrySet()){
    UUID e=UUID.randomUUID();
    var r=call("POST","/api/v1/clinical/beds/"+b+"/assignments",tok(nurse),assignBody(e,en.getKey()));
    assertEquals(en.getValue().intValue(),r.statusCode(),en.getKey()+" "+r.body());
    assertTrue(r.body().contains(en.getValue()==409?"patient_merged":"not_found"),r.body());
   }
   assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE patient_id IN (?,?,?)",pMerged,pUnknown,pForeign));
  }finally{stop();}
 }

 @Test void theCompositionRefusesAnUnrestrictedOrNonSyntheticDatabaseBeforeBindingAPort()throws Exception{
  ready();fixtures();
  Map<String,String> e=SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,roster()));
  int port;try(ServerSocket s=new ServerSocket(0)){port=Math.max(s.getLocalPort(),1024);}
  e.put("MEDICURIA_TEST_PORT",String.valueOf(port));
  var cfg=SyntheticDeploymentConfig.fromEnvironment(e);
  DataSource superuser=(DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->admin());
  assertEquals("database_role_unrestricted",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticTestCompositionRoot.start(cfg,superuser,Clock.systemUTC())).code());
  String plain="plain_"+Long.toHexString(System.nanoTime());
  try(Connection c=admin();Statement s=c.createStatement()){s.execute("CREATE DATABASE "+plain);}
  try{
   DataSource other=(DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->
    DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL").replaceAll("/[^/]+$","/"+plain),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD")));
   assertEquals("database_not_synthetic",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticTestCompositionRoot.start(cfg,other,Clock.systemUTC())).code());
  }finally{try(Connection c=admin();Statement s=c.createStatement()){s.execute("DROP DATABASE IF EXISTS "+plain);}}
  try(ServerSocket s=new ServerSocket(port)){assertTrue(s.isBound(),"no listener was left behind by a refused start");}
 }
}
