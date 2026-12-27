package org.medicuria.testdeployment;

import java.lang.reflect.Proxy;
import java.net.*;
import java.net.http.*;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Clock;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.testdeployment.SyntheticFixtures.*;

/** M07-M12 on the synthetic composition root over real HTTP and the restricted PostgreSQL role: dark unless the production gate's flag and reference are both set. */
final class SyntheticGatedModulesPgIntegrationTest {
 private static final String ID="11111111-1111-4111-8111-111111111111";
 private static final Map<String,List<String>> ROUTES=new LinkedHashMap<>();
 static{
  ROUTES.put("M07",List.of("/api/v1/clinical/patients/"+ID+"/allergies","/api/v1/clinical/allergies/"+ID));
  ROUTES.put("M08",List.of("/api/v1/medication/worklists/orders"));
  ROUTES.put("M09",List.of("/api/v1/clinical/patients/"+ID+"/medication-administration-record"));
  ROUTES.put("M10",List.of("/api/v1/clinical/nursing/my-tasks"));
  ROUTES.put("M11",List.of("/api/v1/clinical/lab/orders"));
  ROUTES.put("M12",List.of("/api/v1/imaging/worklists/requests"));
 }
 private static final String REF="LOCAL-SYNTHETIC-TEST-NOT-AUTHORIZED";
 @TempDir Path dir;
 private final HttpClient client=HttpClient.newHttpClient();

 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static DataSource runtime(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_DB_USER"),System.getenv("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private org.medicuria.boot.ClinicalCoreApplication.Listening start(Map<String,String> flags)throws Exception{
  String roster=HEADER+rosterLine(1,UUID.randomUUID(),TENANT,FACILITY,"patient:read","",true,true,false);
  Map<String,String> e=SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,roster));
  int port;try(ServerSocket s=new ServerSocket(0)){port=Math.max(s.getLocalPort(),1024);}
  e.put("MEDICURIA_TEST_PORT",String.valueOf(port));
  return SyntheticTestCompositionRoot.start(SyntheticDeploymentConfig.fromEnvironment(e),runtime(),Clock.systemUTC(),k->"MEDICURIA_CLINICAL_CONSENT_CHECK".equals(k)?"0":flags.get(k));
 }
 private HttpResponse<String> get(org.medicuria.boot.ClinicalCoreApplication.Listening s,String path)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+s.port()+path)).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private static Map<String,String> open(String module){return Map.of("MEDICURIA_"+module+"_ENABLED","true","MEDICURIA_"+module+"_AUTHORIZATION_REF",REF);}
 private static Map<String,String> allOpen(){Map<String,String> m=new HashMap<>();ROUTES.keySet().forEach(k->m.putAll(open(k)));return m;}
 private void assertDark(org.medicuria.boot.ClinicalCoreApplication.Listening s,String path)throws Exception{
  var r=get(s,path);
  assertEquals(503,r.statusCode(),path+" "+r.body());
  assertTrue(r.body().contains("module_not_authorized"),path+" "+r.body());
  assertEquals("true",r.headers().firstValue(SyntheticTestCompositionRoot.HEADER).orElse(null),path);
 }

 @Test void everyGatedRouteIsDarkByDefault()throws Exception{
  ready();org.medicuria.boot.ClinicalCoreApplication.Listening s=start(Map.of());
  try{for(var paths:ROUTES.values())for(String p:paths)assertDark(s,p);}finally{s.close();}
 }
 @Test void withItsFlagAndReferenceEachRoutePassesTheGateAndStillRequiresAuthentication()throws Exception{
  ready();org.medicuria.boot.ClinicalCoreApplication.Listening s=start(allOpen());
  try{for(var paths:ROUTES.values())for(String p:paths){var r=get(s,p);assertEquals(401,r.statusCode(),p+" "+r.body());assertFalse(r.body().contains("module_not_authorized"),p);}}finally{s.close();}
 }
 @Test void aFlagWithoutItsReferenceOrAnotherModulesFlagStaysDark()throws Exception{
  ready();
  for(var en:ROUTES.entrySet()){
   String m=en.getKey();
   Map<String,String> others=new HashMap<>(allOpen());others.remove("MEDICURIA_"+m+"_ENABLED");others.remove("MEDICURIA_"+m+"_AUTHORIZATION_REF");
   for(Map<String,String> flags:List.of(Map.of("MEDICURIA_"+m+"_ENABLED","true"),Map.of("MEDICURIA_"+m+"_AUTHORIZATION_REF",REF),others)){
    org.medicuria.boot.ClinicalCoreApplication.Listening s=start(flags);
    try{for(String p:en.getValue())assertDark(s,p);}finally{s.close();}
   }
  }
 }
 @Test void anAdmittedCallerReachesEachHandlerOnTheRealDatabaseWithoutAServerFault()throws Exception{
  ready();
  UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),actor=UUID.randomUUID(),patient=UUID.fromString(ID);
  try(var c=DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));var st=c.createStatement()){
   st.executeUpdate("INSERT INTO hospital_cells(cell_id,cell_status) VALUES('"+cell+"','ACTIVE')");
   st.executeUpdate("INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES('"+tenant+"','"+cell+"','ACTIVE')");
   st.executeUpdate("INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES('"+tenant+"','"+cell+"','"+fac+"','G-"+fac+"','ACTIVE')");
  }
  String caps="allergy:read,medication:read,nursing_task:read,lab:read,imaging:read";
  String roster=HEADER+rosterLine(1,actor,tenant,fac,caps,patient.toString(),true,true,false);
  Map<String,String> e=SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,roster));
  int port;try(ServerSocket s=new ServerSocket(0)){port=Math.max(s.getLocalPort(),1024);}
  e.put("MEDICURIA_TEST_PORT",String.valueOf(port));
  Map<String,String> flags=allOpen();
  org.medicuria.boot.ClinicalCoreApplication.Listening s=SyntheticTestCompositionRoot.start(SyntheticDeploymentConfig.fromEnvironment(e),runtime(),Clock.systemUTC(),k->"MEDICURIA_CLINICAL_CONSENT_CHECK".equals(k)?"0":flags.get(k));
  try{
   String token=SyntheticTestKit.mint(KEY.pair().getPrivate(),KEY.kid(),ISSUER,AUDIENCE,actor,tenant,fac,java.time.Instant.now().minusSeconds(5),300);
   for(var paths:ROUTES.values())for(String p:paths){
    var r=client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+s.port()+p)).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
    assertTrue(r.statusCode()<500,p+" "+r.statusCode()+" "+r.body());
   }
  }finally{s.close();}
 }
 @Test void existingRoutesAreUnaffectedWhenTheModulesAreDark()throws Exception{
  ready();org.medicuria.boot.ClinicalCoreApplication.Listening s=start(Map.of());
  try{
   assertEquals(200,get(s,"/api/v1/clinical/synthetic/mode").statusCode());
   assertEquals(401,get(s,"/api/v1/clinical/wards/occupancy").statusCode());
  }finally{s.close();}
 }
 /** M05 diagnoses and the M03 triage reads are mounted on the synthetic root (no longer 404) and still refuse an unsigned caller. */
 @Test void diagnosisAndTriageRoutesAreMountedAndRequireAuthentication()throws Exception{
  ready();org.medicuria.boot.ClinicalCoreApplication.Listening s=start(Map.of());
  try{
   String d="/api/v1/clinical/encounters/"+UUID.randomUUID()+"/diagnoses";
   var r=get(s,d);assertEquals(401,r.statusCode(),d+" "+r.body());
   String t="/api/v1/triage/patients/"+UUID.randomUUID()+"/cases/"+UUID.randomUUID();
   var q=get(s,t);assertNotEquals(404,q.statusCode(),t+" "+q.body());assertTrue(q.statusCode()<500,t+" "+q.body());assertNotEquals(200,q.statusCode(),t);
   assertEquals(404,get(s,"/api/v1/triage/unknown").statusCode());
  }finally{s.close();}
 }
}
