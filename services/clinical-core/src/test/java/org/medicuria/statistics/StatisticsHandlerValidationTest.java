package org.medicuria.statistics;

import com.sun.net.httpserver.HttpServer;
import java.lang.reflect.Proxy;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.*;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;

/**
 * The statistics route over real HTTP with a stand-in connection (no database): admission, the statistics:read permission, period and zone validation,
 * refused scope-bearing input, the READ ONLY transaction that is always rolled back, and error answers that never carry SQL text.
 */
public class StatisticsHandlerValidationTest {
 static final UUID T=UUID.fromString("11111111-1111-4111-8111-111111111111"),F=UUID.fromString("22222222-2222-4222-8222-222222222222"),A=UUID.fromString("33333333-3333-4333-8333-333333333333");
 static final Instant NOW=Instant.parse("2026-12-08T11:02:00Z");
 static final String READER="syntheticStatisticsReader_1",NURSE="syntheticWardNurseNoStats_1";
 static int n;static void yes(boolean b){n++;if(!b)throw new AssertionError("statistics handler check "+n);}
 static void is(HttpResponse<String> r,int status,String code){
  n++;
  if(r.statusCode()!=status||(code!=null&&!r.body().contains("\"code\":\""+code+"\"")))throw new AssertionError("statistics handler check "+n+": expected "+status+" "+code+", got "+r.statusCode()+" "+r.body());
 }

 /** What the handler did with the connection it was given. */
 static final List<String> executed=Collections.synchronizedList(new ArrayList<>());
 static volatile int opened,rolledBack,closed,committed;
 static volatile TrustedAccessContext boundTo;
 static volatile StatPeriod seen;
 static Connection connection(){
  opened++;
  Statement st=(Statement)Proxy.newProxyInstance(Statement.class.getClassLoader(),new Class<?>[]{Statement.class},(p,m,a)->switch(m.getName()){
   case "execute"->{executed.add((String)a[0]);yield false;}
   case "close"->null;
   default->throw new SQLException("not used by the handler: "+m.getName());
  });
  return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(p,m,a)->switch(m.getName()){
   case "getAutoCommit"->false;
   case "createStatement"->st;
   case "rollback"->{rolledBack++;yield null;}
   case "commit"->{committed++;yield null;}
   case "close"->{closed++;yield null;}
   default->throw new SQLException("not used by the handler: "+m.getName());
  });
 }
 static final class Fixed implements StatArea {
  final String key;final boolean fails;
  Fixed(String key,boolean fails){this.key=key;this.fails=fails;}
  @Override public String key(){return key;}
  @Override public StatResult compute(Connection c,StatPeriod p)throws SQLException{
   seen=p;
   if(fails)throw new SQLException("ERROR: column \"secret_column\" does not exist in SELECT patient_name FROM inpatient_stays","42703");
   return new StatResult(key,p).indicator(key+".admissions","Admissions","Admissions","COUNT","EVENTS").count(key+".admissions",StatDims.of(),12);
  }
 }

 static HttpServer server;static final HttpClient client=HttpClient.newHttpClient();
 static HttpResponse<String> call(String method,String pathAndQuery,String token,String... headers)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.getAddress().getPort()+pathAndQuery));
  if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i<headers.length;i+=2)b.header(headers[i],headers[i+1]);
  b.method(method,method.equals("GET")||method.equals("DELETE")?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString("{}"));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 static HttpResponse<String> get(String pathAndQuery)throws Exception{return call("GET",pathAndQuery,READER);}

 public static void main(String[] args)throws Exception{
  var session=new TrustedSessionAdmission(
   bearer->READER.equals(bearer)||NURSE.equals(bearer)?Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","synthetic-audience",A,T,F,NOW.minusSeconds(60),NOW.plusSeconds(300),true,false)):Optional.empty(),
   identity->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("bed:read"),Set.of(),true,true)),"synthetic-issuer","synthetic-audience",(id,at)->true);
  // The same identity with and without the permission: only the token decides which grant applies in this stand-in.
  var reader=new TrustedSessionAdmission(
   bearer->READER.equals(bearer)?Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","synthetic-audience",A,T,F,NOW.minusSeconds(60),NOW.plusSeconds(300),true,false)):Optional.empty(),
   identity->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("bed:read",StatisticsHttpHandler.READ),Set.of(),true,true)),"synthetic-issuer","synthetic-audience",(id,at)->true);
  List<StatArea> areas=List.of(new Fixed("inpatient",false),new Fixed("mortality",true));
  var clock=Clock.fixed(NOW,ZoneOffset.UTC);
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext(StatisticsHttpHandler.PATH,new StatisticsHttpHandler(new BearerAdmission(reader),a->{boundTo=a;return StatisticsHandlerValidationTest::connection;},clock,areas));
  var noPermission=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  noPermission.createContext(StatisticsHttpHandler.PATH,new StatisticsHttpHandler(new BearerAdmission(session),a->StatisticsHandlerValidationTest::connection,clock,areas));
  server.start();noPermission.start();
  try{
   String base=StatisticsHttpHandler.PATH,ok="?from=2026-12-01&to=2026-12-08&zone=Africa/Douala";

   // The answer of the contract, on a read-only transaction that is rolled back and closed.
   var r=get(base+"/inpatient"+ok);
   is(r,200,null);
   yes(r.body().startsWith("{\"area\":\"inpatient\",\"from\":\"2026-12-01\",\"to\":\"2026-12-08\",\"zone\":\"Africa/Douala\",\"cutoff\":\"2026-12-08T11:02:00Z\","));
   yes(r.body().contains("\"value\":\"12\""));
   yes(r.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
   yes(r.headers().firstValue("Content-Type").orElse("").startsWith("application/json"));
   yes(opened==1&&rolledBack==1&&closed==1&&committed==0);
   yes(executed.size()==2&&executed.get(0).equals("SET TRANSACTION READ ONLY")&&executed.get(1).startsWith("SET LOCAL statement_timeout"));
   yes(boundTo!=null&&boundTo.tenantId().equals(T)&&boundTo.facilityId().equals(F)&&boundTo.actorId().equals(A));
   yes(seen.start().equals(Instant.parse("2026-11-30T23:00:00Z"))&&seen.endExclusive().equals(Instant.parse("2026-12-08T23:00:00Z"))&&seen.cutoff().equals(NOW));

   // Zone: missing is UTC; an encoded slash is accepted; anything that is not an IANA zone id is refused.
   r=get(base+"/inpatient?from=2026-12-01&to=2026-12-08");is(r,200,null);yes(r.body().contains("\"zone\":\"UTC\""));
   r=get(base+"/inpatient?from=2026-12-01&to=2026-12-08&zone=Africa%2FDouala");is(r,200,null);yes(r.body().contains("\"zone\":\"Africa/Douala\""));
   r=get(base+"/inpatient?zone=Europe/Paris&to=2026-12-08&from=2026-12-01");is(r,200,null);yes(r.body().contains("\"zone\":\"Europe/Paris\""));
   int before=opened;
   for(String z:List.of("Mars/Olympus","africa/douala","%2B01:00","GMT%2B1","Africa/Douala;DROP","","..%2F..%2Fetc","Z"))is(get(base+"/inpatient?from=2026-12-01&to=2026-12-08&zone="+z),400,"invalid_zone");
   yes(opened==before);

   // Period: both dates, real calendar dates, to on or after from, at most 366 days.
   for(String q:List.of("","?","?from=2026-12-01","?to=2026-12-08","?from=&to=2026-12-08","?from=2026-12-01&to=","?from=2026-12-08&to=2026-12-01","?from=2026-02-30&to=2026-03-01","?from=2026-13-01&to=2026-12-08",
     "?from=01-12-2026&to=08-12-2026","?from=2026-12-1&to=2026-12-8","?from=20261201&to=20261208","?from=2026-12-01T00:00:00Z&to=2026-12-08","?from=today&to=today","?from=2026-12-01%27--&to=2026-12-08",
     "?from=2025-01-01&to=2026-01-02","?from=2026-01-01&to=2027-01-02","?from=2026-12-01&zone=UTC"))
    is(get(base+"/inpatient"+q),400,"invalid_period");
   yes(opened==before);
   is(get(base+"/inpatient?from=2026-12-08&to=2026-12-08"),200,null);
   is(get(base+"/inpatient?from=2028-01-01&to=2028-12-31"),200,null);                    // 366 days, a leap year
   is(get(base+"/inpatient?from=2026-01-01&to=2027-01-01"),200,null);                    // 366 days
   is(get(base+"/inpatient?from=2028-01-01&to=2029-01-01"),400,"invalid_period");       // 367 days
   int afterValid=opened;

   // Scope-bearing or unknown fields, repeated fields and malformed queries are refused, never ignored.
   for(String q:List.of(ok+"&facility="+F,ok+"&facilityId="+F,ok+"&tenant="+T,ok+"&patientId="+A,ok+"&from=2026-11-01",ok+"&zone=UTC",ok+"&",ok+"&x",ok+"&=1","?from=2026-12-01&to=2026-12-08&detail=true"))
    is(get(base+"/inpatient"+q),400,"invalid_request");
   for(String hname:List.of("X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User","X-HTTP-Method-Override","Cookie"))
    is(call("GET",base+"/inpatient"+ok,READER,hname,"11111111-1111-4111-8111-111111111111"),400,"invalid_request");
   is(call("GET",base+"/inpatient"+ok,READER,"Accept","text/html"),406,"not_acceptable");
   is(call("GET",base+"/inpatient"+ok,READER,"Accept","application/json"),200,null);
   is(call("GET",base+"/inpatient"+ok,READER,"Content-Type","application/json"),400,"invalid_request");
   yes(opened==afterValid+1);

   // Areas.
   is(get(base+"/pharmacy"+ok),404,"unknown_area");
   is(get(base+"/INPATIENT"+ok),404,"unknown_area");
   is(get(base+"/in%70atient"+ok),404,"unknown_area");
   is(get(base+"/inpatient/"+ok),404,"not_found");
   is(get(base+"/inpatient/wards"+ok),404,"not_found");
   is(get(base+"x"),404,"not_found");
   r=get(base);is(r,200,null);yes(r.body().equals("{\"areas\":[\"inpatient\",\"mortality\"]}"));
   yes(r.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
   is(get(base+"?from=2026-12-01"),400,"invalid_request");

   // Only GET.
   for(String method:List.of("POST","PUT","DELETE","PATCH")){is(call(method,base+"/inpatient"+ok,READER),405,"method_not_allowed");is(call(method,base,READER),405,"method_not_allowed");}

   // Admission and permission come before anything is said about areas or periods.
   int beforeDenied=opened;
   is(call("GET",base+"/inpatient"+ok,null),401,"authentication_required");
   is(call("GET",base+"/inpatient"+ok,"notARealBearerToken_1"),401,"authentication_required");
   is(call("GET",base+"/pharmacy",null),401,"authentication_required");
   is(call("GET",base,null),401,"authentication_required");
   String denied="http://127.0.0.1:"+noPermission.getAddress().getPort();
   for(String path:List.of(base,base+"/inpatient"+ok,base+"/pharmacy"+ok,base+"/inpatient?from=bad")){
    var d=client.send(HttpRequest.newBuilder(URI.create(denied+path)).header("Authorization","Bearer "+NURSE).GET().build(),HttpResponse.BodyHandlers.ofString());
    is(d,403,"permission_denied");
   }
   yes(opened==beforeDenied);

   // A failing area: a stable code, no SQL text, and the transaction is still rolled back and the connection closed.
   int rb=rolledBack,cl=closed;
   r=get(base+"/mortality"+ok);
   is(r,503,"unavailable");
   yes(r.body().equals("{\"status\":503,\"code\":\"unavailable\"}"));
   yes(!r.body().contains("secret_column")&&!r.body().contains("SELECT")&&!r.body().contains("42703")&&!r.headers().map().toString().contains("secret_column"));
   yes(rolledBack==rb+1&&closed==cl+1&&committed==0);
   yes(opened==rolledBack&&opened==closed);

   // Route ownership for the production router.
   yes(StatisticsHttpHandler.handles(base)&&StatisticsHttpHandler.handles(base+"/inpatient")&&StatisticsHttpHandler.handles(base+"/"));
   yes(!StatisticsHttpHandler.handles(base+"x")&&!StatisticsHttpHandler.handles("/api/v1/clinical/adt/census")&&!StatisticsHttpHandler.handles(null));
   // Two areas with one key, or a key outside the contract's shape, are a wiring error.
   boolean refused;
   try{new StatisticsHttpHandler(new BearerAdmission(reader),a->StatisticsHandlerValidationTest::connection,clock,List.of(new Fixed("inpatient",false),new Fixed("inpatient",false)));refused=false;}catch(IllegalArgumentException e){refused=true;}yes(refused);
   try{new StatisticsHttpHandler(new BearerAdmission(reader),a->StatisticsHandlerValidationTest::connection,clock,List.of(new Fixed("In Patient",false)));refused=false;}catch(IllegalArgumentException e){refused=true;}yes(refused);
  }finally{server.stop(0);noPermission.stop(0);client.close();}
  System.out.println("PASS: "+n+" statistics handler assertions");
 }
}
