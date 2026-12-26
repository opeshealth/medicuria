package org.medicuria.registration;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M01 HTTP adapter end-to-end: loopback HTTP -> bearer admission -> restricted PostgreSQL role (FORCE RLS). Synthetic identities only. */
final class PatientRegistryHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> FULL=Set.of("patient:register","patient:identity-review","patient:read","patient:update","patient:correct","patient:identity-verify","patient:merge-request","patient:merge-decide");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID alice=UUID.randomUUID(),bob=UUID.randomUUID(),reader=UUID.randomUUID(),driver=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private static String tok(String n){return ("MEDICURIA_HTTP_TEST_TOKEN_"+n+"_0123456789");}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}

 private static final javax.crypto.SecretKey AES=new javax.crypto.spec.SecretKeySpec(new byte[32],"AES");
 private static final org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver KEY_RESOLVER=new org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "syn-attr-1";}public javax.crypto.SecretKey activeKey(){return AES;}public javax.crypto.SecretKey resolve(String id){return AES;}};
 private static final PatientAttributeKeys ATTRIBUTE_KEYS=new PatientAttributeKeys(){
  public org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver envelope(){return KEY_RESOLVER;}public byte[] hmacKey(){return new byte[32];}};
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"H1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"H2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("ALICE"),alice,tok("BOB"),bob,tok("READER"),reader,tok("DRIVER"),driver,tok("ELSE"),elsewhere);
  Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(reader)?Set.of("patient:read"):id.actor().equals(driver)?Set.of("patient:names"):FULL,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  var handler=new PatientRegistryHttpHandler(new BearerAdmission(session),
   a->()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},
   new PatientRegistryHttpHandler.Posture(){
    public boolean facilityActive(TrustedAccessContext a){return true;}
    public boolean shiftValid(TrustedAccessContext a,Instant n){return true;}
    public boolean grantsCurrent(TrustedAccessContext a,Instant n){return true;}},
   Clock.systemUTC(),new byte[32]).patientPhones(a->new PatientAttributeService(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},ATTRIBUTE_KEYS,30));
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);server.createContext("/",handler);server.setExecutor(r->Thread.ofVirtual().start(r));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));
  if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private String registerBody(UUID cmd,String name){return "{\"commandId\":\""+cmd+"\",\"legalName\":\""+name+"\",\"dateOfBirth\":\"1988-03-02\",\"birthInformation\":\"KNOWN\",\"language\":\"fr\",\"duplicateReviewCleared\":true,\"administrativeSex\":\"female\",\"identityDocumentType\":\"NONE\"}";}
 private String update(UUID cmd,int rev,String name){return "{\"commandId\":\""+cmd+"\",\"expectedRevision\":"+rev+",\"reasonCode\":\"SPELLING_FIX\",\"legalName\":\""+name+"\",\"dateOfBirth\":\"1988-03-02\",\"birthInformation\":\"KNOWN\",\"language\":\"fr\",\"administrativeSex\":\"female\"}";}

 @Test void registerReadUpdateVerifyAndMergeOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   var r=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Http Patient"));
   assertEquals(201,r.statusCode(),r.body());String p=field(r.body(),"patientId");assertEquals("PROVISIONAL",field(r.body(),"identityStatus"));
   var read=call("GET","/api/v1/clinical/patients/"+p,tok("ALICE"),null);assertEquals(200,read.statusCode(),read.body());assertTrue(read.body().contains("Http Patient"));
   assertEquals("no-store, private",read.headers().firstValue("Cache-Control").orElse(""));
   var up=call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("ALICE"),update(UUID.randomUUID(),1,"Http Patient Two"));
   assertEquals(200,up.statusCode(),up.body());assertEquals("2",field(up.body(),"revision"));
   assertEquals(409,call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("ALICE"),update(UUID.randomUUID(),1,"Stale")).statusCode(),"stale revision");
   String vbody="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":2,\"evidenceRef\":\"national-id-check-77\"}";
   assertEquals(409,call("POST","/api/v1/clinical/patients/"+p+"/identity-verification",tok("ALICE"),vbody).statusCode(),"registrar cannot verify own registration");
   assertEquals(200,call("POST","/api/v1/clinical/patients/"+p+"/identity-verification",tok("BOB"),vbody).statusCode());
   assertEquals("VERIFIED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",p));
   var second=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Http Patient Dup"));String q=field(second.body(),"patientId");
   var mr=call("POST","/api/v1/clinical/patients/merge-requests",tok("ALICE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"sourcePatientId\":\""+q+"\",\"targetPatientId\":\""+p+"\",\"evidenceRef\":\"duplicate-review-http1\"}");
   assertEquals(201,mr.statusCode(),mr.body());String req=field(mr.body(),"requestId");
   assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",q));
   String dec="{\"commandId\":\""+UUID.randomUUID()+"\",\"approve\":true,\"reasonCode\":\"CONFIRMED_SAME\"}";
   assertEquals(409,call("POST","/api/v1/clinical/patients/merge-requests/"+req+"/decision",tok("ALICE"),dec).statusCode(),"requester cannot decide");
   assertEquals(200,call("POST","/api/v1/clinical/patients/merge-requests/"+req+"/decision",tok("BOB"),dec).statusCode());
   assertEquals("MERGED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",q));
   var page=call("GET","/api/v1/clinical/patients?limit=1",tok("ALICE"),null);assertEquals(200,page.statusCode());assertTrue(page.body().contains("nextCursor"));
  }finally{server.stop(0);}
 }

 /** Owner decision 2026-12-13: male or female only; standard registration needs one while the facility rule registration.sex_required is on (default). */
 @Test void registrationTakesMaleOrFemaleOnlyAndRequiresOneByDefault()throws Exception{
  ready();start();try{
   for(String refused:java.util.List.of("other","unknown","intersex","U","X","M","Female"))
    assertEquals(400,call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Two Sexes").replace("\"female\"","\""+refused+"\"")).statusCode(),refused);
   var none=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"No Sex").replace(",\"administrativeSex\":\"female\"",""));
   assertEquals(422,none.statusCode(),none.body());assertTrue(none.body().contains("administrative_sex_required"),none.body());
   var male=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Male Patient").replace("\"female\"","\"male\""));
   assertEquals(201,male.statusCode(),male.body());String p=field(male.body(),"patientId");
   assertEquals("male",str("SELECT administrative_sex FROM patient_registration_demographics WHERE patient_id=?::uuid",p));
   var cleared=call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("ALICE"),update(UUID.randomUUID(),1,"Male Patient").replace(",\"administrativeSex\":\"female\"",""));
   assertEquals(422,cleared.statusCode(),"a recorded sex is never cleared: "+cleared.body());
  }finally{server.stop(0);}
 }

 /** Owner decision 2026-12-22: the identity document type is compulsory; a real document needs its number and is kept with the registration. */
 @Test void identityDocumentTypeIsCompulsoryAndKeptOnceWithTheRegistration()throws Exception{
  ready();start();try{
   String none=",\"identityDocumentType\":\"NONE\"";
   var missing=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"No Type").replace(none,""));
   assertEquals(422,missing.statusCode(),missing.body());assertTrue(missing.body().contains("identity_document_required"),missing.body());
   var number=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"No Number").replace("\"NONE\"","\"PASSPORT\""));
   assertEquals(422,number.statusCode(),number.body());assertTrue(number.body().contains("identity_document_number_required"),number.body());
   assertEquals(0L,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant),"a refusal writes nothing");
   String passport=registerBody(UUID.randomUUID(),"With Passport").replace("\"NONE\"","\"PASSPORT\",\"identityDocumentNumber\":\"SYN-0001\"");
   var made=call("POST","/api/v1/clinical/patients",tok("ALICE"),passport);assertEquals(201,made.statusCode(),made.body());
   var again=call("POST","/api/v1/clinical/patients",tok("ALICE"),passport);assertEquals(200,again.statusCode(),again.body());
   assertEquals(field(made.body(),"patientId"),field(again.body(),"patientId"),"a retry after a lost reply is the same patient");
   assertEquals(1L,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant));
   assertEquals(1L,count("SELECT count(*) FROM patient_identity_attributes WHERE tenant_id=? AND attribute_kind='IDENTIFIER' AND code='PASSPORT'",tenant),"and one document");
   var taken=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Someone Else").replace("\"NONE\"","\"PASSPORT\",\"identityDocumentNumber\":\"SYN-0001\""));
   assertEquals(409,taken.statusCode(),taken.body());assertTrue(taken.body().contains("identifier_in_use"),taken.body());
   assertEquals(1L,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant),"the refused registration left no patient behind");
   assertEquals(201,call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Without Papers")).statusCode(),"no document presented is a valid choice");
  }finally{server.stop(0);}
 }
 /** Care never waits for papers: a named reason, or a patient without a name, registers without a document while the setting is REQUIRED. */
 @Test void emergencyNewbornImportAndUnknownPatientsAreNeverRefusedForTheDocument()throws Exception{
  ready();start();try{
   for(String why:RegistrationIdentityDocument.LATER){
    var r=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Later "+why).replace("\"identityDocumentType\":\"NONE\"","\"identityDocumentLater\":\""+why+"\""));
    assertEquals(201,r.statusCode(),why+" "+r.body());
   }
   var unnamed=call("POST","/api/v1/clinical/patients",tok("ALICE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"birthInformation\":\"UNKNOWN\",\"language\":\"fr\",\"duplicateReviewCleared\":true,\"administrativeSex\":\"male\"}");
   assertEquals(201,unnamed.statusCode(),unnamed.body());
  }finally{server.stop(0);}
 }
 /** The hospital setting m01.reception.identityDocumentType (V1215) is read for each registration. */
 @Test void theHospitalCanMakeTheIdentityDocumentTypeOptional()throws Exception{
  ready();start();try{
   var a=new TrustedAccessContext(tenant,fac,bob,Set.of(ReceptionSettings.CHANGE),Set.of());var d=ReceptionSettings.DEFAULT;
   ReceptionSettings.change(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},a,UUID.randomUUID(),new ReceptionSettings(0,d.pointBlocks(),d.pointFloors(),d.pointDepartments(),d.defaultRegistrationLanguage(),
    null,null,null,null,null,Map.of("identityDocumentType","OPTIONAL")),"HOSPITAL_POLICY",Instant.now());
   var r=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Optional Type").replace(",\"identityDocumentType\":\"NONE\"",""));
   assertEquals(201,r.statusCode(),r.body());
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start();try{
   String reg=registerBody(UUID.randomUUID(),"Closed Door");
   assertEquals(401,call("POST","/api/v1/clinical/patients",null,reg).statusCode());
   assertEquals(401,call("GET","/api/v1/clinical/patients",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/patients")).header("Authorization","Bearer "+tok("ALICE")).header("X-Tenant-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode(),"caller-supplied scope headers are refused");
   var wrongType=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/patients")).header("Authorization","Bearer "+tok("ALICE")).header("Content-Type","text/plain").POST(HttpRequest.BodyPublishers.ofString(reg)).build();
   assertEquals(415,client.send(wrongType,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(400,call("POST","/api/v1/clinical/patients",tok("ALICE"),reg.replace("}",",\"tenantId\":\""+tenant+"\"}")).statusCode(),"scope-bearing body fields are refused");
   assertEquals(400,call("POST","/api/v1/clinical/patients",tok("ALICE"),"{\"commandId\":\"x\"").statusCode(),"malformed JSON");
   assertEquals(404,call("GET","/api/v1/clinical/patients/not-a-uuid",tok("ALICE"),null).statusCode());
   assertEquals(405,call("DELETE","/api/v1/clinical/patients",tok("ALICE"),null).statusCode());
   assertEquals(403,call("POST","/api/v1/clinical/patients",tok("READER"),reg).statusCode(),"read-only actor cannot register");
   var made=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Visible Only Here"));String p=field(made.body(),"patientId");
   assertEquals(403,call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("READER"),update(UUID.randomUUID(),1,"Nope Nope")).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/patients/"+p,tok("ELSE"),null).statusCode(),"another facility cannot see the patient");
   assertEquals(200,call("GET","/api/v1/clinical/patients/"+p,tok("READER"),null).statusCode());
   assertEquals(1L,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant),"only the one legitimate registration exists");
  }finally{server.stop(0);}
 }

 private String registered(String name)throws Exception{var r=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),name));assertEquals(201,r.statusCode(),r.body());return field(r.body(),"patientId");}
 private static String mergeBody(UUID cmd,String source,String target,String evidence){return "{\"commandId\":\""+cmd+"\",\"sourcePatientId\":\""+source+"\",\"targetPatientId\":\""+target+"\",\"evidenceRef\":\""+evidence+"\"}";}
 private HttpResponse<String> merge(String who,String body)throws Exception{return call("POST","/api/v1/clinical/patients/merge-requests",tok(who),body);}
 private HttpResponse<String> decide(String request,UUID cmd,boolean approve,String reason)throws Exception{
  return call("POST","/api/v1/clinical/patients/merge-requests/"+request+"/decision",tok("BOB"),"{\"commandId\":\""+cmd+"\",\"approve\":"+approve+",\"reasonCode\":\""+reason+"\"}");
 }
 private static void sameReceipt(HttpResponse<String> first,HttpResponse<String> retry){
  assertEquals(200,retry.statusCode(),retry.body());assertEquals("true",field(retry.body(),"replay"));
  assertEquals(field(first.body(),"requestId"),field(retry.body(),"requestId"),"a retry names the stored request");assertEquals("PENDING",field(retry.body(),"status"));
 }

 @Test void aMergeRequestRetryReturnsTheStoredRequest()throws Exception{
  ready();start();try{
   String src=registered("Retry Source"),dst=registered("Retry Target");
   UUID cmd=UUID.randomUUID();String body=mergeBody(cmd,src,dst,"duplicate-review-retry1");
   var first=merge("ALICE",body);assertEquals(201,first.statusCode(),first.body());String id=field(first.body(),"requestId");
   sameReceipt(first,merge("ALICE",body));
   assertEquals(1L,count("SELECT count(*) FROM patient_merge_requests WHERE tenant_id=?",tenant));
   assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE command_id=?",cmd));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE correlation_id=? AND event_type='patient.merge.requested'",cmd));
   // After a rejection the same pair is proposed again, although neither record changed; the old command still names the old request.
   assertEquals(200,decide(id,UUID.randomUUID(),false,"NOT_SAME_PERSON").statusCode());
   var again=merge("ALICE",mergeBody(UUID.randomUUID(),src,dst,"duplicate-review-retry1"));assertEquals(201,again.statusCode(),again.body());assertNotEquals(id,field(again.body(),"requestId"));
   sameReceipt(first,merge("ALICE",body));
   assertEquals(200,decide(field(again.body(),"requestId"),UUID.randomUUID(),true,"CONFIRMED_SAME").statusCode());
   sameReceipt(first,merge("ALICE",body));
   assertEquals("MERGED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",src));
  }finally{server.stop(0);}
 }

 @Test void aMergeRequestKeyReusedForADifferentRequestIsRefused()throws Exception{
  ready();start();try{
   String src=registered("Collision Source"),dst=registered("Collision Target"),other=registered("Collision Other");
   UUID cmd=UUID.randomUUID();String body=mergeBody(cmd,src,dst,"duplicate-review-first");
   assertEquals(201,merge("ALICE",body).statusCode());
   for(var changed:List.of(mergeBody(cmd,other,dst,"duplicate-review-first"),mergeBody(cmd,src,other,"duplicate-review-first"),mergeBody(cmd,src,dst,"duplicate-review-changed"))){
    var r=merge("ALICE",changed);assertEquals(409,r.statusCode(),r.body());assertEquals("command_id_reused",field(r.body(),"code"));
   }
   assertEquals("command_id_reused",field(merge("BOB",body).body(),"code"),"another person cannot claim this command");
   assertEquals(403,merge("READER",body).statusCode(),"a retry still needs the capability");
   assertEquals(404,merge("ELSE",body).statusCode(),"another facility cannot see the stored request");
   assertEquals(1L,count("SELECT count(*) FROM patient_merge_requests WHERE tenant_id=?",tenant));
  }finally{server.stop(0);}
 }

 /** Eight identical requests are all in flight while the source row is locked, so none can have seen another's result first. */
 @Test void concurrentMergeRequestRetriesCreateOneRequest()throws Exception{
  ready();start();try{
   String src=registered("Race Source"),dst=registered("Race Target");UUID cmd=UUID.randomUUID();String body=mergeBody(cmd,src,dst,"duplicate-review-race1");
   var pool=java.util.concurrent.Executors.newFixedThreadPool(8);List<java.util.concurrent.Future<HttpResponse<String>>> fs=new ArrayList<>();
   try(Connection hold=admin()){
    hold.setAutoCommit(false);exec(hold,"UPDATE patient_master_index SET revision=revision+1 WHERE patient_id=?",UUID.fromString(src));
    for(int i=0;i<8;i++)fs.add(pool.submit(()->merge("ALICE",body)));
    long waiting=0;for(int i=0;i<60&&waiting<8;i++){Thread.sleep(50);waiting=count("SELECT count(*) FROM pg_stat_activity WHERE usename=? AND wait_event_type='Lock'",env("MEDICURIA_CC_TEST_DB_USER"));}
    hold.rollback();
    assertEquals(8L,waiting,"all eight are in flight");
   }finally{pool.shutdown();}
   int created=0;Set<String> ids=new HashSet<>();
   for(var f:fs){var r=f.get(60,java.util.concurrent.TimeUnit.SECONDS);assertTrue(Set.of(200,201).contains(r.statusCode()),r.body());if(r.statusCode()==201)created++;ids.add(field(r.body(),"requestId"));}
   assertEquals(1,created);assertEquals(1L,count("SELECT count(*) FROM patient_merge_requests WHERE tenant_id=?",tenant));
   assertEquals(Set.of(str("SELECT request_id::text FROM patient_merge_requests WHERE tenant_id=?",tenant)),ids);
   assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE command_id=?",cmd));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE correlation_id=?",cmd));
  }finally{server.stop(0);}
 }

 /** The names of one list come in one read; another facility's caller gets none of them, and a malformed list is refused. */
 @Test void namesOfOneListComeTogetherAndNeverFromAnotherFacility()throws Exception{
  ready();start();try{
   String p=registered("List First"),q=registered("List Second");
   var mine=call("GET","/api/v1/clinical/patients/names?ids="+p+","+q+","+UUID.randomUUID(),tok("ALICE"),null);
   assertEquals(200,mine.statusCode(),mine.body());
   assertTrue(mine.body().contains("List First")&&mine.body().contains("List Second"),mine.body());
   for(String comma:List.of("%2C","%2c")){
    var encoded=call("GET","/api/v1/clinical/patients/names?ids="+p+comma+q,tok("ALICE"),null);
    assertEquals(200,encoded.statusCode(),encoded.body());
    assertEquals(call("GET","/api/v1/clinical/patients/names?ids="+p+","+q,tok("ALICE"),null).body(),encoded.body(),"an encoded comma is the same list");
    assertFalse(call("GET","/api/v1/clinical/patients/names?ids="+p+comma+q,tok("ELSE"),null).body().contains(p));
    assertEquals(200,call("GET","/api/v1/clinical/patients/names?ids="+String.join(comma,Collections.nCopies(50,p)),tok("ALICE"),null).statusCode());
    assertEquals(400,call("GET","/api/v1/clinical/patients/names?ids="+String.join(comma,Collections.nCopies(51,p)),tok("ALICE"),null).statusCode());
   }
   var other=call("GET","/api/v1/clinical/patients/names?ids="+p,tok("ELSE"),null);
   assertEquals(200,other.statusCode(),other.body());assertFalse(other.body().contains(p),"another facility's patient is left out");
   // The ambulance crew (patient:names) learns the name and the number, and nothing else: no birth date, no sex, no record.
   var crew=call("GET","/api/v1/clinical/patients/names?ids="+p,tok("DRIVER"),null);
   assertEquals(200,crew.statusCode(),crew.body());assertTrue(crew.body().contains("List First"),crew.body());
   for(String hidden:List.of("dateOfBirth","estimatedAgeYears","administrativeSex"))assertTrue(crew.body().contains("\""+hidden+"\":null"),hidden+" "+crew.body());
   assertEquals(403,call("GET","/api/v1/clinical/patients/"+p,tok("DRIVER"),null).statusCode());
   assertEquals(400,call("GET","/api/v1/clinical/patients/names",tok("ALICE"),null).statusCode());
   assertEquals(400,call("GET","/api/v1/clinical/patients/names?ids=x",tok("ALICE"),null).statusCode());
   assertEquals(400,call("GET","/api/v1/clinical/patients/names?ids="+String.join(",",Collections.nCopies(51,p)),tok("ALICE"),null).statusCode());
  }finally{server.stop(0);}
 }

 /** Reception certification: every reception read and write of another facility's patient is refused or empty. */
 @Test void receptionReadsAndWritesOfAnotherFacilitysPatientAreRefusedOrEmpty()throws Exception{
  ready();start();try{
   String p=registered("Douala Only");
   var page=call("GET","/api/v1/clinical/patients?order=recent&limit=50",tok("ELSE"),null);
   assertEquals(200,page.statusCode(),page.body());
   assertFalse(page.body().contains(p),"another facility's patient page does not list the patient");
   assertTrue(call("GET","/api/v1/clinical/patients?order=recent&limit=50",tok("ALICE"),null).body().contains(p),"the home facility does");
   var counts=call("GET","/api/v1/clinical/patients/counts",tok("ELSE"),null);
   assertEquals(200,counts.statusCode(),counts.body());
   assertEquals("0",field(counts.body(),"total"),"another facility's counts do not include the patient");
   assertEquals(404,call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("ELSE"),update(UUID.randomUUID(),1,"Changed Elsewhere")).statusCode(),"another facility cannot edit demographics");
   assertEquals(1L,count("SELECT revision FROM patient_master_index WHERE patient_id=?::uuid",p),"the revision did not move: nothing written");
   assertEquals(0L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=?::uuid AND facility_id=?",p,fac2),"no event from another facility");
  }finally{server.stop(0);}
 }
}
