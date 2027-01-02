package org.medicuria.observation;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M06 policy review and quarantine adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role. Synthetic identities and placeholder values only; no clinical threshold is implied. */
final class ObservationGovernanceHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> MAKER=Set.of("observation:policy_propose","observation:policy_read","observation.write","observation:quarantine_read");
 private static final Set<String> CHECKER=Set.of("observation:policy_review","observation:policy_read","observation:quarantine_resolve","observation:quarantine_read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID maker=UUID.randomUUID(),checker=UUID.randomUUID(),viewer=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_OBS_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private ObservationGovernanceJdbc gov(TrustedAccessContext a){
  return new ObservationGovernanceJdbc(scoped(a),clear->{byte[] out=new byte[clear.length+16];for(int i=0;i<clear.length;i++)out[i]=(byte)(clear[i]^0x5A);return out;});
 }
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"OG1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"OG2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("MAKER"),maker,tok("CHECKER"),checker,tok("VIEW"),viewer,tok("ELSE"),elsewhere);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->{UUID a=id.actor();Set<String> caps=a.equals(maker)?MAKER:a.equals(checker)?CHECKER:a.equals(elsewhere)?Set.copyOf(concat(MAKER,CHECKER)):Set.of("observation:policy_read","observation.read");
    return Optional.of(new TrustedSessionAdmission.Privileges(caps,Set.of(),true,true));},"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new ObservationGovernanceHttpHandler(new BearerAdmission(session),this::gov,Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private static List<String> concat(Set<String> a,Set<String> b){List<String> l=new ArrayList<>(a);l.addAll(b);return l;}
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private static String proposal(UUID cmd,String code,String kind,String lower,String upper){
  return "{\"commandId\":\""+cmd+"\",\"kind\":\""+kind+"\",\"code\":\""+code+"\",\"unit\":\"unit-x\",\"lower\":"+(lower==null?"null":"\""+lower+"\"")+",\"upper\":"+(upper==null?"null":"\""+upper+"\"")+",\"sourceRef\":\"Synthetic governance record #1\"}";
 }
 private TrustedAccessContext ctx(UUID actor,Set<String> caps){return new TrustedAccessContext(tenant,fac,actor,caps,Set.of());}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}

 @Test void criticalLimitsInForceAreGivenToWhoeverReadsObservations()throws Exception{
  ready();start();try{
   String url="/api/v1/clinical/observation-critical-limits",code="limit-"+UUID.randomUUID().toString().substring(0,8);
   var r=call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),proposal(UUID.randomUUID(),code,"CRITICAL","0.5","300"));assertEquals(201,r.statusCode(),r.body());
   assertFalse(call("GET",url,tok("VIEW"),null).body().contains(code),"a proposal is not a limit in force");
   assertEquals(200,call("POST","/api/v1/clinical/observation-policies/"+field(r.body(),"policyId")+"/activate",tok("CHECKER"),"{}").statusCode());
   var in=call("GET",url,tok("VIEW"),null);assertEquals(200,in.statusCode(),in.body());
   assertTrue(in.body().contains("{\"code\":\""+code+"\",\"unit\":\"unit-x\",\"lower\":\"0.5\",\"upper\":\"300\",\"ageFromMonths\":null,\"ageToMonths\":null}"),in.body());
   assertEquals(403,call("GET",url,tok("MAKER"),null).statusCode(),"needs observation.read");
  }finally{server.stop(0);}
 }
 /** Published limits: offered with a source, one line less once it was sent, never approved by the person who sent it, never with other numbers. */
 @Test void aPublishedLimitIsInForceOnlyOnceAnotherPersonApprovedIt()throws Exception{
  ready();start();try{
   String offer="/api/v1/clinical/observation-critical-limits/standard",policies="/api/v1/clinical/observation-policies";
   var line=StandardVitalLimits.LIST.stream().filter(l->l.code().equals("BODY_TEMPERATURE")).findFirst().orElseThrow();
   String body="{\"commandId\":\"%s\",\"kind\":\"CRITICAL\",\"code\":\"BODY_TEMPERATURE\",\"unit\":\""+line.unit()+"\",\"lower\":\"%s\",\"upper\":\""+line.upper()+"\",\"sourceRef\":\""+line.sourceRef()+"\"}";
   var open=call("GET",offer,tok("ELSE"),null);assertEquals(200,open.statusCode(),open.body());assertTrue(open.body().contains("BODY_TEMPERATURE"),open.body());
   assertEquals(422,call("POST",policies,tok("ELSE"),body.formatted(UUID.randomUUID(),"34")).statusCode(),"another number may not carry the name of the sheet");
   var sent=call("POST",policies,tok("ELSE"),body.formatted(UUID.randomUUID(),line.lower()));assertEquals(201,sent.statusCode(),sent.body());
   assertFalse(call("GET",offer,tok("ELSE"),null).body().contains("BODY_TEMPERATURE"),"sent: not offered again");
   var own=call("POST",policies+"/"+field(sent.body(),"policyId")+"/activate",tok("ELSE"),"{}");assertEquals(409,own.statusCode(),"the sender has both rights and still does not approve: "+own.body());
   // The database refuses the same, whatever the service does.
   assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,"UPDATE observation_policy_versions SET status='ACTIVE',reviewed_by=proposed_by,reviewed_at=now() WHERE policy_id=?",UUID.fromString(field(sent.body(),"policyId")));}});
   var other=call("POST",policies,tok("MAKER"),body.formatted(UUID.randomUUID(),line.lower()));assertEquals(201,other.statusCode(),other.body());
   assertEquals(200,call("POST",policies+"/"+field(other.body(),"policyId")+"/activate",tok("CHECKER"),"{}").statusCode());
   assertTrue(call("GET","/api/v1/clinical/observation-critical-limits",tok("VIEW"),null).body().contains("BODY_TEMPERATURE"));
  }finally{server.stop(0);}
 }
 @Test void proposeReviewHistoryAndRetireOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   String code="code-"+UUID.randomUUID().toString().substring(0,8);UUID cmd=UUID.randomUUID();
   var r=call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),proposal(cmd,code,"PLAUSIBILITY","0.5","300"));assertEquals(201,r.statusCode(),r.body());String pid=field(r.body(),"policyId");
   assertEquals(200,call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),proposal(cmd,code,"PLAUSIBILITY","0.5","300")).statusCode(),"replay");
   assertEquals(409,call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),proposal(cmd,code,"CRITICAL","0.5","300")).statusCode(),"command id reused with a different body");
   assertEquals(409,call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),proposal(UUID.randomUUID(),code,"PLAUSIBILITY","1","299")).statusCode(),"one pending proposal per key");
   assertEquals(403,call("POST","/api/v1/clinical/observation-policies/"+pid+"/activate",tok("MAKER"),"{}").statusCode(),"proposer lacks the review capability");
   assertEquals(403,call("POST","/api/v1/clinical/observation-policies/"+pid+"/activate",tok("VIEW"),"{}").statusCode());
   var act=call("POST","/api/v1/clinical/observation-policies/"+pid+"/activate",tok("CHECKER"),"{\"note\":\"reviewed against the cited record\"}");assertEquals(200,act.statusCode(),act.body());
   assertEquals(409,call("POST","/api/v1/clinical/observation-policies/"+pid+"/activate",tok("CHECKER"),"{}").statusCode(),"already active");
   var hist=call("GET","/api/v1/clinical/observation-policies?code="+code,tok("VIEW"),null);assertEquals(200,hist.statusCode());
   assertTrue(hist.body().contains("\"status\":\"ACTIVE\"")&&hist.body().contains("\"lower\":\"0.5\"")&&hist.body().contains("Synthetic governance record #1"),hist.body());
   assertEquals(200,call("POST","/api/v1/clinical/observation-policies/"+pid+"/retire",tok("CHECKER"),"{}").statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/observation-policies/"+pid+"/retire",tok("CHECKER"),"{}").statusCode());
   assertTrue(call("GET","/api/v1/clinical/observation-policies?code="+code,tok("VIEW"),null).body().contains("RETIRED"));
   assertEquals(1L,count("SELECT count(*) FROM observation_policy_versions WHERE observation_code=?",code),"history is kept, nothing deleted");
  }finally{server.stop(0);}
 }

 @Test void makerCheckerRejectAndSelfReviewAreEnforced()throws Exception{
  ready();start();try{
   String code="code-"+UUID.randomUUID().toString().substring(0,8);
   assertEquals(400,call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"STALENESS\",\"code\":\""+code+"\",\"unit\":\"u\",\"sourceRef\":\"Synthetic record\",\"maxAgeSeconds\":\"60\"}").statusCode(),"numbers must be integers, not strings");
   var ok=call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"STALENESS\",\"code\":\""+code+"\",\"unit\":\"u\",\"sourceRef\":\"Synthetic record\",\"maxAgeSeconds\":60,\"maxFutureSkewSeconds\":5}");
   assertEquals(201,ok.statusCode(),ok.body());String pid=field(ok.body(),"policyId");
   assertEquals(422,call("POST","/api/v1/clinical/observation-policies/"+pid+"/reject",tok("CHECKER"),"{\"note\":\"\"}").statusCode(),"a rejection needs a reason");
   assertEquals(200,call("POST","/api/v1/clinical/observation-policies/"+pid+"/reject",tok("CHECKER"),"{\"note\":\"source does not support the value\"}").statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/observation-policies/"+pid+"/activate",tok("CHECKER"),"{}").statusCode(),"a rejected proposal cannot be activated");
   // the hospital asks for two people (V1220): whoever holds both rights cannot approve their own proposal
   try(Connection c=admin()){exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'observation.policy_second_person',1,gen_random_uuid(),true,'HOSPITAL_CHOICE',gen_random_uuid(),clock_timestamp())",tenant,fac2);}
   var own=call("POST","/api/v1/clinical/observation-policies",tok("ELSE"),proposal(UUID.randomUUID(),code+"b","REFERENCE_RANGE","1","2"));assertEquals(201,own.statusCode(),own.body());
   assertEquals(409,call("POST","/api/v1/clinical/observation-policies/"+field(own.body(),"policyId")+"/activate",tok("ELSE"),"{}").statusCode(),"self review refused");
   assertEquals(0L,count("SELECT count(*) FROM observation_policy_versions WHERE observation_code=? AND status='ACTIVE'",code+"b"));
  }finally{server.stop(0);}
 }

 @Test void quarantineQueueIsFacilityScopedPagedAndNeedsASecondPerson()throws Exception{
  ready();start();try{
   var capturer=ctx(maker,MAKER);var sink=gov(capturer);UUID p=patient(),enc=UUID.randomUUID();
   List<UUID> ids=new ArrayList<>();
   for(int i=0;i<3;i++){UUID cmd=UUID.randomUUID();sink.quarantine(capturer,new ObservationPorts.QuarantineRequest(cmd,p,enc,"observation.capture_numeric","code-q","unit-x","IMPLAUSIBLE_VALUE",null,Map.of("value","secret-"+i),Instant.now().plusMillis(i)));}
   var page=call("GET","/api/v1/clinical/observation-quarantine?limit=2",tok("CHECKER"),null);assertEquals(200,page.statusCode(),page.body());
   assertFalse(page.body().contains("secret-")||page.body().contains("sealed"),"the payload is never returned");
   String next=field(page.body(),"nextCursor");assertNotNull(next);assertNotEquals("null",next);
   var rest=call("GET","/api/v1/clinical/observation-quarantine?limit=2&afterId="+next,tok("CHECKER"),null);assertEquals(200,rest.statusCode());assertTrue(rest.body().contains("\"nextCursor\":null"),rest.body());
   var m=java.util.regex.Pattern.compile("\"quarantineId\":\"([0-9a-f-]{36})\"").matcher(page.body());m.find();String q1=m.group(1);
   assertTrue(call("GET","/api/v1/clinical/observation-quarantine",tok("ELSE"),null).body().contains("\"items\":[]"),"another facility sees nothing");
   assertEquals(404,call("POST","/api/v1/clinical/observation-quarantine/"+q1+"/resolve",tok("ELSE"),"{\"release\":false,\"resolutionCode\":\"NOT_MINE\"}").statusCode(),"cross-facility IDOR");
   assertEquals(403,call("POST","/api/v1/clinical/observation-quarantine/"+q1+"/resolve",tok("MAKER"),"{\"release\":true,\"resolutionCode\":\"REVIEWED_OK\"}").statusCode(),"no resolve capability");
   assertEquals(400,call("POST","/api/v1/clinical/observation-quarantine/"+q1+"/resolve",tok("CHECKER"),"{\"release\":\"yes\",\"resolutionCode\":\"REVIEWED_OK\"}").statusCode());
   assertEquals(422,call("POST","/api/v1/clinical/observation-quarantine/"+q1+"/resolve",tok("CHECKER"),"{\"release\":true,\"resolutionCode\":\"bad code\"}").statusCode());
   assertEquals(200,call("POST","/api/v1/clinical/observation-quarantine/"+q1+"/resolve",tok("CHECKER"),"{\"release\":false,\"resolutionCode\":\"DUPLICATE_ENTRY\"}").statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/observation-quarantine/"+q1+"/resolve",tok("CHECKER"),"{\"release\":true,\"resolutionCode\":\"REVIEWED_OK\"}").statusCode(),"a decision is final");
   assertEquals(3L,count("SELECT count(*) FROM observation_quarantine WHERE patient_id=?",p),"nothing deleted");
   // same actor cannot resolve what they quarantined, even holding the capability (maker-checker)
   var self=Set.of("observation:quarantine_resolve","observation.write","observation:quarantine_read");
   UUID cmd=UUID.randomUUID();var selfCtx=ctx(UUID.randomUUID(),self);
   gov(selfCtx).quarantine(selfCtx,new ObservationPorts.QuarantineRequest(cmd,p,enc,"observation.capture_numeric","code-q2","unit-x","IMPLAUSIBLE_VALUE",null,Map.of("value","1"),Instant.now()));
   String sq=null;try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT quarantine_id FROM observation_quarantine WHERE command_id=?")){s.setObject(1,cmd);try(ResultSet r=s.executeQuery()){r.next();sq=r.getString(1);}}
   assertEquals(409,statusOfSelfResolve(selfCtx,sq));
  }finally{server.stop(0);}
 }
 private int statusOfSelfResolve(TrustedAccessContext a,String id){
  try{gov(a).resolve(a,UUID.fromString(id),true,"REVIEWED_OK",Instant.now());return 200;}
  catch(ObservationGovernanceJdbc.Refused r){return r.code().equals("maker_checker")?409:500;}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start();try{
   String col="/api/v1/clinical/observation-policies";
   assertEquals(401,call("GET",col+"?code=a",null,null).statusCode());
   assertEquals(401,call("GET",col+"?code=a",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve(col+"?code=a")).header("Authorization","Bearer "+tok("CHECKER")).header("X-Tenant-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(400,call("GET",col,tok("CHECKER"),null).statusCode(),"code is required");
   assertEquals(400,call("GET",col+"?code=a&tenantId=x",tok("CHECKER"),null).statusCode(),"unknown query field");
   assertEquals(400,call("GET","/api/v1/clinical/observation-quarantine?limit=abc",tok("CHECKER"),null).statusCode());
   assertEquals(422,call("GET","/api/v1/clinical/observation-quarantine?limit=101",tok("CHECKER"),null).statusCode());
   assertEquals(405,call("DELETE",col,tok("MAKER"),null).statusCode());
   assertEquals(405,call("POST","/api/v1/clinical/observation-quarantine",tok("MAKER"),"{}").statusCode());
   assertEquals(404,call("POST",col+"/not-a-uuid/activate",tok("CHECKER"),"{}").statusCode());
   assertEquals(403,call("POST",col,tok("VIEW"),proposal(UUID.randomUUID(),"c","PLAUSIBILITY","1","2")).statusCode(),"read-only actor cannot propose");
   assertEquals(400,call("POST",col,tok("MAKER"),proposal(UUID.randomUUID(),"c","PLAUSIBILITY","1","2").replace("}",",\"tenantId\":\"1\"}")).statusCode());
   assertEquals(400,call("POST",col,tok("MAKER"),proposal(UUID.randomUUID(),"c","PLAUSIBILITY","1e3","2")).statusCode(),"no exponent notation");
   assertEquals(400,call("POST",col,tok("MAKER"),proposal(UUID.randomUUID(),"c","MADE_UP","1","2")).statusCode());
   assertEquals(422,call("POST",col,tok("MAKER"),proposal(UUID.randomUUID(),"c","PLAUSIBILITY","5","2")).statusCode(),"inverted bounds");
   assertEquals(422,call("POST",col,tok("MAKER"),proposal(UUID.randomUUID(),"c","PLAUSIBILITY",null,null)).statusCode(),"a policy with no bound is refused, nothing is defaulted");
   assertEquals(0L,count("SELECT count(*) FROM observation_policy_versions WHERE tenant_id=? AND facility_id=?",tenant,fac),"no refused request created a row");
  }finally{server.stop(0);}
 }

 @Test void concurrentActivationsHaveExactlyOneWinner()throws Exception{
  ready();start();try{
   String code="code-"+UUID.randomUUID().toString().substring(0,8);
   var r=call("POST","/api/v1/clinical/observation-policies",tok("MAKER"),proposal(UUID.randomUUID(),code,"CRITICAL","1","2"));String pid=field(r.body(),"policyId");
   var pool=Executors.newFixedThreadPool(6);List<Future<Integer>> fs=new ArrayList<>();
   for(int i=0;i<6;i++)fs.add(pool.submit(()->call("POST","/api/v1/clinical/observation-policies/"+pid+"/activate",tok("CHECKER"),"{}").statusCode()));
   int ok=0;for(var f:fs){int s=f.get(20,TimeUnit.SECONDS);if(s==200)ok++;else assertEquals(409,s);}
   pool.shutdownNow();assertEquals(1,ok);
   assertEquals(1L,count("SELECT count(*) FROM observation_policy_versions WHERE observation_code=? AND status='ACTIVE'",code));
  }finally{server.stop(0);}
 }
}
