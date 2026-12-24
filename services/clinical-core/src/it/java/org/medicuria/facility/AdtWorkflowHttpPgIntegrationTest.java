package org.medicuria.facility;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.facility.AdtWorkflowPgIntegrationTest.*;

/** M04 ADT workflow over loopback HTTP -> bearer admission -> guarded bed handler / ADT handler -> restricted PostgreSQL role. Synthetic identities only. */
final class AdtWorkflowHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID mgr=UUID.randomUUID(),nurse=UUID.randomUUID(),charge=UUID.randomUUID(),chargeDeath=UUID.randomUUID(),viewer=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final FakeGateway gateway=new FakeGateway();
 private static String tok(String n){return "MEDICURIA_ADT_TEST_TOKEN_"+n+"_0123456789";}
 private TrustedAccessContext ctx(UUID actor,UUID f){return new TrustedAccessContext(tenant,f,actor,Set.of(),Set.of());}
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"H1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"H2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("MGR"),mgr,tok("NURSE"),nurse,tok("CHARGE"),charge,tok("CHARGEDEATH"),chargeDeath,tok("VIEWER"),viewer,tok("ELSE"),elsewhere);
  Map<UUID,Set<String>> caps=Map.of(mgr,MANAGER,nurse,NURSE,charge,CHARGE,chargeDeath,CHARGE_DEATH,viewer,Set.of("bed:read"),elsewhere,MANAGER);
  Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(caps.get(id.actor()),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  var bearer=new BearerAdmission(session);
  BedOccupancyHttpHandler.ScopedConnections sc=a->AdtWorkflowPgIntegrationTest.scoped(a);
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/api/v1/clinical/adt",new AdtWorkflowHttpHandler(bearer,sc,Clock.systemUTC(),gateway,GatedPlacementGuard.PatientGate.NONE));
  server.createContext("/api/v1/clinical",new BedOccupancyHttpHandler(bearer,sc,Clock.systemUTC(),new GatedPlacementGuard(gateway,Clock.systemUTC())));
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private UUID patient()throws Exception{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}
  return p;
 }

 @Test void privilegeConsentGuardedAssignmentOutcomeAndProjectionsOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   // V1222: a named ward right is asked for only where the hospital switched the rule on.
   try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'admission.ward_grant_required',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac);}
   // V1216: consent before the bed is asked for only where the hospital switched the rule on.
   try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'admission.consent_required',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac);}
   String ward=field(call("POST","/api/v1/clinical/wards",tok("MGR"),"{\"code\":\"ADT1\",\"name\":\"ADT Ward\"}").body(),"wardId");
   String b1=field(call("POST","/api/v1/clinical/wards/"+ward+"/beds",tok("MGR"),"{\"code\":\"B1\"}").body(),"bedId");
   UUID p=patient(),enc=UUID.randomUUID();gateway.set(enc,p,Stage.ACTIVE,true,UUID.fromString(b1),false,false);
   String assign="{\"commandId\":\""+UUID.randomUUID()+"\",\"encounterId\":\""+enc+"\",\"patientId\":\""+p+"\"}";
   assertEquals(403,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok("NURSE"),assign).statusCode(),"no ward privilege");
   assertEquals(403,call("POST","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok("NURSE"),"{\"staffId\":\""+UUID.randomUUID()+"\",\"privilege\":\"ADMIT\"}").statusCode(),"a nurse cannot grant");
   assertEquals(403,call("POST","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok("MGR"),"{\"staffId\":\""+mgr+"\",\"privilege\":\"ADMIT\"}").statusCode(),"no self grant");
   assertEquals(400,call("POST","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok("MGR"),"{\"staffId\":\""+nurse+"\",\"privilege\":\"ADMIT\",\"tenantId\":\"x\"}").statusCode(),"scope-bearing field");
   var g=call("POST","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok("MGR"),"{\"staffId\":\""+nurse+"\",\"privilege\":\"ADMIT\"}");assertEquals(201,g.statusCode(),g.body());
   assertEquals(409,call("POST","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok("MGR"),"{\"staffId\":\""+nurse+"\",\"privilege\":\"ADMIT\"}").statusCode());
   var list=call("GET","/api/v1/clinical/adt/wards/"+ward+"/staff-grants",tok("MGR"),null);assertEquals(200,list.statusCode());assertTrue(list.body().contains(nurse.toString()));
   assertEquals(409,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok("NURSE"),assign).statusCode(),"consent still missing");
   String consent="{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p+"\",\"decision\":\"GRANTED\",\"basis\":\"PATIENT\",\"evidenceRef\":\"CONSENT-FORM #H-1\"}";
   assertEquals(201,call("POST","/api/v1/clinical/adt/encounters/"+enc+"/consent",tok("NURSE"),consent).statusCode());
   assertEquals(200,call("POST","/api/v1/clinical/adt/encounters/"+enc+"/consent",tok("NURSE"),consent).statusCode(),"replay");
   assertTrue(call("GET","/api/v1/clinical/adt/encounters/"+enc+"/consent",tok("VIEWER"),null).body().contains("\"decision\":\"GRANTED\""));
   var placed=call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok("NURSE"),assign);assertEquals(201,placed.statusCode(),placed.body());
   // outcome: distinct state, maker-checker, death capability, then the bed is free
   String propose="{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p+"\",\"outcome\":\"DECEASED\",\"reason\":\"pronounced by the responsible clinician (synthetic)\"}";
   var o=call("POST","/api/v1/clinical/adt/encounters/"+enc+"/outcome",tok("NURSE"),propose);assertEquals(201,o.statusCode(),o.body());String outcome=field(o.body(),"outcomeId");
   assertEquals(200,call("POST","/api/v1/clinical/adt/encounters/"+enc+"/outcome",tok("NURSE"),propose).statusCode(),"replay");
   assertEquals(403,call("POST","/api/v1/clinical/adt/outcomes/"+outcome+"/confirm",tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\"}").statusCode(),"the proposer lacks the confirm capability");
   assertEquals(403,call("POST","/api/v1/clinical/adt/outcomes/"+outcome+"/confirm",tok("CHARGE"),"{\"commandId\":\""+UUID.randomUUID()+"\"}").statusCode(),"death needs its own capability");
   String confirm="{\"commandId\":\""+UUID.randomUUID()+"\"}";
   var c=call("POST","/api/v1/clinical/adt/outcomes/"+outcome+"/confirm",tok("CHARGEDEATH"),confirm);assertEquals(200,c.statusCode(),c.body());
   assertEquals(200,call("POST","/api/v1/clinical/adt/outcomes/"+outcome+"/confirm",tok("CHARGEDEATH"),confirm).statusCode(),"replay");
   assertEquals(409,call("POST","/api/v1/clinical/adt/outcomes/"+outcome+"/confirm",tok("CHARGEDEATH"),"{\"commandId\":\""+UUID.randomUUID()+"\"}").statusCode(),"final");
   assertEquals(409,call("POST","/api/v1/clinical/adt/outcomes/"+outcome+"/withdraw",tok("NURSE"),"{}").statusCode());
   var got=call("GET","/api/v1/clinical/adt/encounters/"+enc+"/outcome",tok("VIEWER"),null);assertTrue(got.body().contains("\"status\":\"CONFIRMED\"")&&got.body().contains("\"outcome\":\"DECEASED\""),got.body());
   assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",enc));
   var census=call("GET","/api/v1/clinical/adt/census",tok("VIEWER"),null);assertEquals(200,census.statusCode(),census.body());assertTrue(census.body().contains("\"occupied\":0")&&census.body().contains("\"bedsInService\":1"),census.body());
   var th=call("GET","/api/v1/clinical/adt/throughput/7",tok("VIEWER"),null);assertEquals(200,th.statusCode(),th.body());assertTrue(th.body().contains("\"admissions\":1")&&th.body().contains("\"deceased\":1"),th.body());
   assertEquals(200,call("GET","/api/v1/clinical/adt/length-of-stay/7",tok("VIEWER"),null).statusCode());
   assertEquals(422,call("GET","/api/v1/clinical/adt/throughput/0",tok("VIEWER"),null).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/adt/throughput/100",tok("VIEWER"),null).statusCode());
   assertTrue(call("GET","/api/v1/clinical/adt/census",tok("ELSE"),null).body().contains("\"wards\":[]"),"another facility sees nothing");
   assertEquals(404,call("GET","/api/v1/clinical/adt/encounters/"+enc+"/outcome",tok("ELSE"),null).statusCode());
  }finally{server.stop(0);}
 }

 @Test void theAdtBoundaryFailsClosed()throws Exception{
  ready();start();try{
   assertEquals(401,call("GET","/api/v1/clinical/adt/census",null,null).statusCode());
   assertEquals(401,call("GET","/api/v1/clinical/adt/census",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/adt/census")).header("Authorization","Bearer "+tok("VIEWER")).header("X-Facility-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/adt/census?facility=x",tok("VIEWER"),null).statusCode(),"query strings are refused");
   assertEquals(405,call("POST","/api/v1/clinical/adt/census",tok("VIEWER"),"{}").statusCode());
   assertEquals(405,call("GET","/api/v1/clinical/adt/outcomes/"+UUID.randomUUID()+"/confirm",tok("VIEWER"),null).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/adt/encounters/not-a-uuid/outcome",tok("VIEWER"),null).statusCode());
   assertEquals(403,call("GET","/api/v1/clinical/adt/wards/"+UUID.randomUUID()+"/staff-grants",tok("VIEWER"),null).statusCode(),"grants are for managers");
   var noType=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/adt/outcomes/"+UUID.randomUUID()+"/withdraw")).header("Authorization","Bearer "+tok("NURSE")).header("Content-Type","text/plain").POST(HttpRequest.BodyPublishers.ofString("{}")).build();
   assertEquals(415,client.send(noType,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(400,call("POST","/api/v1/clinical/adt/outcomes/"+UUID.randomUUID()+"/withdraw",tok("NURSE"),"{\"x\":1}").statusCode(),"unknown field");
   assertEquals(404,call("POST","/api/v1/clinical/adt/outcomes/"+UUID.randomUUID()+"/withdraw",tok("NURSE"),"{}").statusCode(),"unknown outcome");
   gateway.broken=true;UUID p=patient(),enc=UUID.randomUUID();
   assertEquals(503,call("POST","/api/v1/clinical/adt/encounters/"+enc+"/outcome",tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p+"\",\"outcome\":\"DECEASED\",\"reason\":\"synthetic reason\"}").statusCode(),"an unavailable case seam fails closed");
  }finally{server.stop(0);}
 }
}
