package org.medicuria.facility;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/** M05 registry over real HTTP and a real PostgreSQL 18.6 as the restricted runtime role. Synthetic people only. */
final class PractitionerRegistryPgIntegrationTest {
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID clerk=UUID.randomUUID(),verifier=UUID.randomUUID(),granter=UUID.randomUUID(),administrator=UUID.randomUUID(),doctor=UUID.randomUUID(),other=UUID.randomUUID();
 private HttpServer server;private URI base;private final HttpClient client=HttpClient.newHttpClient();private KeyPair key;
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_DB_USER"),System.getenv("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private static BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private TrustedAccessContext who(UUID id,String...caps){return new TrustedAccessContext(tenant,fac,id,Set.of(caps),Set.of());}
 private static String tok(UUID a){return "synthetic-session-"+a;}
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"P-"+f);
  }
  key=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  Map<UUID,Set<String>> caps=Map.of(clerk,Set.of("authority:record","authority:read"),verifier,Set.of("authority:verify","authority:read","authority:record"),granter,Set.of("authority:grant","authority:read"),administrator,Set.of("consultation:manage"),
   doctor,Set.of("authority:verify","authority:record","encounter:read"),other,Set.of("authority:record","authority:read","authority:verify"));
  var actors=new HashMap<String,UUID>();caps.keySet().forEach(a->actors.put(tok(a),a));Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(other)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(caps.get(id.actor()),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new PractitionerRegistryHttpHandler(new BearerAdmission(session),PractitionerRegistryPgIntegrationTest::scoped,Clock.systemUTC(),new SigningAttestation(key.getPrivate(),"k1",cell)));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/clinical/");
 }
 private HttpResponse<String> call(String method,String path,UUID actor,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(actor!=null)b.header("Authorization","Bearer "+tok(actor));
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private void expect(int status,String code,HttpResponse<String> r){assertEquals(status,r.statusCode(),r.body());if(code!=null)assertTrue(r.body().contains("\""+code+"\""),r.body());}
 private static String id(HttpResponse<String> r){var m=java.util.regex.Pattern.compile("\"id\":\"([^\"]+)").matcher(r.body());assertTrue(m.find(),r.body());return m.group(1);}
 private String person(){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"practitionerId\":\""+doctor+"\",\"displayName\":\"Dr Synthetic Été\",\"professionCode\":\"SYNTHETIC_SURGEON\"}";}
 private String credential(String number,Instant until){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"credentialCode\":\"SYNTHETIC_LICENCE\",\"issuingBody\":\"Synthetic board\",\"number\":\""+number+"\",\"evidenceRef\":\"scan/synthetic-01\",\"validFrom\":\""
   +Instant.now().minusSeconds(3600)+"\""+(until==null?"":",\"validUntil\":\""+until+"\"")+"}";}
 private static String verdict(String v){return "{\"outcome\":\""+v+"\",\"evidenceRef\":\"board-register/synthetic-01\"}";}
 private ProfessionalAuthorityJdbc.Result grant(UUID credential,Instant until){
  var g=who(granter,"authority:grant");
  return new ProfessionalAuthorityJdbc(scoped(g)).grant(g,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(doctor,"SYNTHETIC_SIGN","committee/synthetic-01",Instant.now().minusSeconds(60),until,credential),Instant.now());
 }
 private static String refused(Runnable r){return assertThrows(ProfessionalAuthorityJdbc.Refused.class,r::run).code();}

 @Test void aPrivilegeNeedsACredentialVerifiedByASecondPersonAndEndsWithIt()throws Exception{
  ready();start();try{
   String p=person();
   expect(401,null,call("POST","practitioners",null,p));expect(403,"permission_denied",call("POST","practitioners",granter,p));
   expect(403,"self_record_refused",call("POST","practitioners",doctor,p));
   expect(201,null,call("POST","practitioners",clerk,p));expect(200,null,call("POST","practitioners",clerk,p));
   expect(409,"command_id_reused",call("POST","practitioners",clerk,p.replace("SURGEON","NURSE")));
   Instant until=Instant.now().plusSeconds(7200).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);String body=credential("LIC-1",until);
   var r=call("POST","practitioners/"+doctor+"/credentials",clerk,body);expect(201,null,r);String cred=id(r);UUID credential=UUID.fromString(cred);
   assertEquals(cred,id(call("POST","practitioners/"+doctor+"/credentials",clerk,body)),"a repeated command records once");
   expect(409,"conflict",call("POST","practitioners/"+doctor+"/credentials",clerk,credential("LIC-1",until)));
   assertEquals("credential_not_usable",refused(()->grant(credential,until)),"unverified");
   String verify="practitioner-credentials/"+cred+"/verification";
   expect(403,"permission_denied",call("POST",verify,clerk,verdict("VERIFIED")));
   expect(403,"second_person_required",call("POST",verify,doctor,verdict("VERIFIED")));
   expect(400,null,call("POST",verify,verifier,verdict("MAYBE")));expect(404,null,call("POST",verify,other,verdict("VERIFIED")));
   // the person who recorded a credential cannot verify it
   String own=id(call("POST","practitioners/"+doctor+"/credentials",verifier,credential("LIC-2",null)));
   expect(403,"second_person_required",call("POST","practitioner-credentials/"+own+"/verification",verifier,verdict("VERIFIED")));
   expect(200,null,call("POST",verify,verifier,verdict("VERIFIED")));expect(200,null,call("POST",verify,verifier,verdict("VERIFIED")));
   expect(409,"already_decided",call("POST",verify,verifier,verdict("REJECTED")));
   assertEquals("credential_required",refused(()->grant(null,until)));
   assertEquals("credential_not_usable",refused(()->grant(credential,null)),"a privilege cannot outlast its credential");
   assertEquals("credential_not_usable",refused(()->grant(credential,until.plusSeconds(1))));
   assertEquals("credential_not_usable",refused(()->grant(UUID.fromString(own),null)));
   UUID g=grant(credential,until).grantId();var d=who(doctor);
   var gate=ProfessionalAuthorityJdbc.scopedRegistryGate(new org.postgresql.ds.PGSimpleDataSource(){{setUrl(System.getenv("MEDICURIA_CC_TEST_JDBC_URL"));setUser(System.getenv("MEDICURIA_CC_TEST_DB_USER"));setPassword(System.getenv("MEDICURIA_CC_TEST_DB_PASSWORD"));}});
   assertTrue(gate.maySign(d,doctor,"SYNTHETIC_SIGN",Instant.now()));
   try(Connection c=scoped(d).open()){
    assertTrue(gate.maySignInTransaction(c,d,doctor,"SYNTHETIC_SIGN",Instant.now()));
    assertFalse(gate.maySignInTransaction(c,d,doctor,"SYNTHETIC_SIGN",Instant.now().minusSeconds(900)),"a signature time far from the database clock refuses");
    // the revocation waits for the signature that holds the privilege
    var revocation=CompletableFuture.supplyAsync(()->{try{return call("POST","practitioner-credentials/"+cred+"/revocation",verifier,"{\"reasonCode\":\"LICENCE_WITHDRAWN\"}");}catch(Exception e){throw new CompletionException(e);}});
    assertThrows(TimeoutException.class,()->revocation.get(1,TimeUnit.SECONDS));
    c.commit();expect(200,null,revocation.get(20,TimeUnit.SECONDS));
   }
   assertFalse(gate.maySign(d,doctor,"SYNTHETIC_SIGN",Instant.now()));
   assertEquals(1,count("SELECT count(*) FROM professional_authority_grants WHERE grant_id=? AND revoke_reason='CREDENTIAL_REVOKED' AND revoked_by=?",g,verifier));
   assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='authority.revoked'",g));
   assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='authority.credential_revoked'",credential));
   assertEquals("credential_not_usable",refused(()->grant(credential,until)));
   var view=call("GET","practitioners/"+doctor,clerk,null);expect(200,"REVOKED",view);assertTrue(view.body().contains("Dr Synthetic Été"));
   expect(404,null,call("GET","practitioners/"+doctor,other,null));assertTrue(call("GET","practitioners",other,null).body().contains("\"practitioners\":[]"));
   for(String sql:List.of("DELETE FROM practitioner_credentials","UPDATE practitioner_registry SET display_name='Other'","UPDATE practitioner_credentials SET credential_number='X'","UPDATE professional_authority_grants SET credential_id=NULL"))
    try(Connection c=scoped(who(verifier)).open();Statement s=c.createStatement()){assertThrows(SQLException.class,()->s.execute(sql),sql);}
   for(String sql:List.of("DELETE FROM practitioner_credentials WHERE credential_id=?","UPDATE practitioner_credentials SET revoked_at=NULL,revoked_by=NULL,revoke_reason=NULL WHERE credential_id=?"))
    try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,sql,credential),sql);}
   try(Connection c=scoped(who(granter)).open()){assertThrows(SQLException.class,()->exec(c,"INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,'SYNTHETIC_SIGN','direct/synthetic-01',now(),?,now())",
     tenant,fac,UUID.randomUUID(),UUID.randomUUID(),doctor,granter));}
  }finally{server.stop(0);}
 }
 /** 22 Dec 2026: whoever staffs the consultation points makes the register entry (a name and a profession) and nothing else of the register. */
 @Test void theOneWhoStaffsTheRoomsMakesTheEntryAndNoCredential()throws Exception{
  ready();start();try{
   String p=person();
   expect(201,null,call("POST","practitioners",administrator,p));expect(200,null,call("POST","practitioners",administrator,p));
   expect(409,"conflict",call("POST","practitioners",administrator,person()));
   assertEquals(1,count("SELECT count(*) FROM practitioner_registry WHERE tenant_id=? AND practitioner_id=? AND recorded_by=?",tenant,doctor,administrator));
   assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_id=? AND event_type='authority.practitioner_recorded'",tenant,doctor));
   assertEquals(1,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='authority.practitioner.record' AND outcome='OK'",tenant,administrator));
   expect(403,"self_record_refused",call("POST","practitioners",administrator,person().replace(doctor.toString(),administrator.toString())));
   expect(403,"permission_denied",call("POST","practitioners/"+doctor+"/credentials",administrator,credential("LIC-9",null)));
   expect(403,"permission_denied",call("GET","practitioners/"+doctor,administrator,null));
   assertEquals(0,count("SELECT count(*) FROM practitioner_credentials WHERE tenant_id=?",tenant));
   assertEquals(0,count("SELECT count(*) FROM professional_authority_grants WHERE tenant_id=?",tenant));
  }finally{server.stop(0);}
 }
 private static String jobSetting(UUID command,long expected,boolean on){return "{\"commandId\":\""+command+"\",\"expectedVersion\":"+expected+",\"workByJobAllowed\":"+on+",\"reasonCode\":\"HOSPITAL_POLICY\"}";}
 /** V1214: off until a hospital switches it on; then the job right signs, listed as not verified; a withdrawn or rejected entry and another person never do. */
 @Test void workByJobIsOffByDefaultAuditedAndNeverOutranksTheRegister()throws Exception{
  ready();start();try{
   SigningAuthorityGate gate=new SigningAuthorityGate(){
    @Override public boolean maySign(TrustedAccessContext a,UUID p,String c,Instant t){return new ProfessionalAuthorityJdbc(scoped(a)).maySign(a,p,c,t);}};
   var signer=who(doctor,"note.sign");
   assertTrue(gate.maySign(signer,doctor,"SYNTHETIC_SIGN",Instant.now()),"V1219: the job right signs unless the hospital asks for the registration first");
   try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'note.registration_before_signing',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac);}
   assertFalse(gate.maySign(signer,doctor,"SYNTHETIC_SIGN",Instant.now()),"registration first, and no setting row means off");
   var before=call("GET","authority-settings",clerk,null);expect(200,"workByJobAllowed",before);assertTrue(before.body().contains("\"version\":0")&&before.body().contains("\"workByJobAllowed\":false"),before.body());
   expect(403,"permission_denied",call("POST","authority-settings",clerk,jobSetting(UUID.randomUUID(),0,true)));
   var self=who(granter,"authority:grant","lab:verify");
   assertEquals("self_grant_refused",assertThrows(PractitionerRegistryJdbc.Refused.class,()->new PractitionerRegistryJdbc(scoped(self)).changeWorkByJob(self,UUID.randomUUID(),0,true,"HOSPITAL_POLICY")).code());
   UUID command=UUID.randomUUID();
   expect(200,"workByJobAllowed",call("POST","authority-settings",granter,jobSetting(command,0,true)));
   expect(200,"workByJobAllowed",call("POST","authority-settings",granter,jobSetting(command,0,true)));
   expect(409,"conflict",call("POST","authority-settings",granter,jobSetting(UUID.randomUUID(),0,false)));
   assertEquals(1,count("SELECT count(*) FROM professional_authority_settings WHERE facility_id=?",fac),"a retry makes no second version");
   assertEquals(1,count("SELECT count(*) FROM safety_command_audit WHERE command_id=? AND operation='authority.work_by_job.change' AND detail_code='switched_on'",command));
   assertTrue(gate.maySign(signer,doctor,"SYNTHETIC_SIGN",Instant.now()));
   assertFalse(gate.maySign(who(doctor),doctor,"SYNTHETIC_SIGN",Instant.now()),"without the job right nothing opens");
   assertFalse(gate.maySign(signer,clerk,"SYNTHETIC_SIGN",Instant.now()),"only the signed-in person");
   // it creates no registration, credential, privilege or attestation
   assertEquals(0,count("SELECT (SELECT count(*) FROM practitioner_registry WHERE practitioner_id=?)+(SELECT count(*) FROM professional_authority_grants WHERE practitioner_id=?)",doctor,doctor));
   expect(409,"no_current_privilege",call("POST","signing-attestation",doctor,"{}"));
   // the list cannot be forged or edited
   try(Connection c=scoped(who(clerk)).open()){assertThrows(SQLException.class,()->exec(c,"INSERT INTO professional_authority_job_uses(tenant_id,facility_id,practitioner_id,privilege_codes,operation,setting_version) VALUES(?,?,?,ARRAY['SYNTHETIC_SIGN'],'note.signature',1)",tenant,fac,doctor));}
   try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE professional_authority_settings SET work_by_job=false WHERE facility_id=?",fac));}
   // the register has spoken: a withdrawn credential closes the way by job too
   UUID credential;try(Connection c=admin()){credential=CredentialSeed.verified(c,tenant,fac,doctor);}
   grant(credential,null);assertTrue(gate.maySign(signer,doctor,"SYNTHETIC_SIGN",Instant.now()));
   expect(200,null,call("POST","practitioner-credentials/"+credential+"/revocation",verifier,"{\"reasonCode\":\"LICENCE_WITHDRAWN\"}"));
   assertFalse(gate.maySign(signer,doctor,"SYNTHETIC_SIGN",Instant.now()));
   assertTrue(call("GET","authority-settings",other,null).body().contains("\"version\":0"),"another facility is not affected");
  }finally{server.stop(0);}
 }
 /** The hospital director's narrow right: this one setting on and off, never a privilege for a person, and never for one's own gain. */
 @Test void theNarrowRightChangesOnlyTheWorkByJobSetting()throws Exception{
  ready();start();try{
  UUID person=UUID.randomUUID();var director=who(person,"authority:work_by_job");var registry=new PractitionerRegistryJdbc(scoped(director));
  var before=registry.workByJob(director);assertEquals(false,before.get("workByJobAllowed"));assertEquals(true,before.get("mayChange"));assertEquals(true,before.get("mayTurnOn"));
  assertEquals(true,registry.changeWorkByJob(director,UUID.randomUUID(),0,true,"HOSPITAL_POLICY").get("workByJobAllowed"));
  var on=registry.workByJob(director);assertEquals("HOSPITAL_POLICY",on.get("reasonCode"));assertEquals(person.toString(),on.get("changedBy"));
  assertEquals(false,registry.changeWorkByJob(director,UUID.randomUUID(),1,false,"SAFETY_REVIEW").get("workByJobAllowed"));
  assertEquals(2,count("SELECT count(*) FROM safety_command_audit WHERE actor_id=? AND operation='authority.work_by_job.change'",person));
  // nothing wider: no register, no privilege for a person
  assertEquals("permission_denied",assertThrows(PractitionerRegistryJdbc.Refused.class,()->registry.list(director)).code());
  assertThrows(RuntimeException.class,()->new ProfessionalAuthorityJdbc(scoped(director)).grant(director,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(doctor,"SYNTHETIC_SIGN","committee/synthetic-01",Instant.now().minusSeconds(60),null,UUID.randomUUID()),Instant.now()));
  assertEquals(0,count("SELECT count(*) FROM professional_authority_grants WHERE granted_by=?",person));
  // the own-gain refusal is the same as for authority:grant, and a reader without either right changes nothing
  var gains=who(person,"authority:work_by_job","note.sign");
  assertEquals(false,new PractitionerRegistryJdbc(scoped(gains)).workByJob(gains).get("mayTurnOn"));
  assertEquals("self_grant_refused",assertThrows(PractitionerRegistryJdbc.Refused.class,()->new PractitionerRegistryJdbc(scoped(gains)).changeWorkByJob(gains,UUID.randomUUID(),2,true,"HOSPITAL_POLICY")).code());
  var reader=who(clerk,"authority:read");assertEquals(false,new PractitionerRegistryJdbc(scoped(reader)).workByJob(reader).get("mayChange"));
  }finally{server.stop(0);}
 }
 @Test void theAttestationNamesOnlyTheCallersCurrentPrivilegesForOneMinute()throws Exception{
  ready();start();try{
   expect(409,"no_current_privilege",call("POST","signing-attestation",doctor,"{}"));
   UUID credential;try(Connection c=admin()){credential=CredentialSeed.verified(c,tenant,fac,doctor);}
   grant(credential,null);
   expect(409,"no_current_privilege",call("POST","signing-attestation",clerk,"{}"));
   var r=call("POST","signing-attestation",doctor,"{}");expect(200,null,r);
   String jws=r.body().substring(r.body().indexOf(":\"")+2,r.body().lastIndexOf('"'));String[] part=jws.split("\\.");assertEquals(3,part.length);
   var s=Signature.getInstance("Ed25519");s.initVerify(key.getPublic());s.update((part[0]+"."+part[1]).getBytes(StandardCharsets.US_ASCII));assertTrue(s.verify(Base64.getUrlDecoder().decode(part[2])));
   String claims=new String(Base64.getUrlDecoder().decode(part[1]),StandardCharsets.UTF_8);
   for(String x:List.of("\"sub\":\""+doctor+"\"","\"cell\":\""+cell+"\"","\"facility\":\""+fac+"\"","\"codes\":[\"SYNTHETIC_SIGN\"]"))assertTrue(claims.contains(x),claims);
   expect(400,null,call("POST","signing-attestation",doctor,"{\"codes\":[\"X\"]}"));
   var current=new PractitionerRegistryJdbc(scoped(who(doctor))).current(who(doctor));
   assertEquals("clock_fault",assertThrows(PractitionerRegistryJdbc.Refused.class,()->new SigningAttestation(key.getPrivate(),"k1",cell).issue(who(doctor),current,current.databaseTime().plusSeconds(6))).code());
   assertEquals("attestation_not_configured",assertThrows(PractitionerRegistryJdbc.Refused.class,()->SigningAttestation.UNCONFIGURED.issue(who(doctor),current,current.databaseTime())).code());
   Path file=Files.createTempFile("m05",".pem");
   try{
    Files.writeString(file,"-----BEGIN PRIVATE KEY-----\n"+Base64.getMimeEncoder().encodeToString(key.getPrivate().getEncoded())+"\n-----END PRIVATE KEY-----\n");var warnings=new ArrayList<String>();
    assertNotNull(SigningAttestation.configured(Map.of("MEDICURIA_M05_ATTESTATION_KEY_FILE",file.toString(),"MEDICURIA_M05_ATTESTATION_KEY_ID","k1"),cell,warnings).issue(who(doctor),current,current.databaseTime()));assertTrue(warnings.isEmpty());
   }finally{Files.delete(file);}
  }finally{server.stop(0);}
 }
}
