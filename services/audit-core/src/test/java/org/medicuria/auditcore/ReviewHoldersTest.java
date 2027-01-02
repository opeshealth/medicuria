package org.medicuria.auditcore;

import static org.junit.jupiter.api.Assertions.*;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.medicuria.auditcore.Rules.*;
import tools.jackson.databind.json.JsonMapper;

/** Who holds the picked jobs is asked of staff sign-in: refused when nobody does, and when it cannot be read. */
class ReviewHoldersTest {
 private static final String SECRET="synthetic-audit-secret-for-tests-only";
 private final Actor boss=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m34:activity_all"),Set.of());
 private static final List<String> PICK=List.of("JOB_PRIVACY_AUDIT_OFFICER");

 /** A sign-in service that answers with this status and body and keeps what it was asked. */
 private static String ask(int status,String body,BlockingQueue<String> asked,java.util.function.Function<String,String> work)throws Exception{
  var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/internal/workforce/audit-reviewers",x->{
   asked.add(x.getRequestMethod()+" "+x.getRequestHeaders().getFirst("Authorization")+" "+Objects.toString(x.getRequestURI().getQuery(),"")+new String(x.getRequestBody().readAllBytes()));
   byte[] b=body.getBytes();x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();});
  server.start();
  try{return work.apply("http://127.0.0.1:"+server.getAddress().getPort()+"/");}finally{server.stop(0);}
 }
 private String refusal(int status,String body)throws Exception{
  return ask(status,body,new LinkedBlockingQueue<>(),origin->new ReviewHolders(JsonMapper.builder().build(),origin,SECRET).refusal(boss,PICK));
 }
 @Test void aPickIsSavedOnlyWhenSomebodyHoldsIt()throws Exception{
  assertNull(refusal(200,"{\"held\":true}"));
  assertEquals("picked_jobs_without_holder",refusal(200,"{\"held\":false}"));
  for(String unclear:List.of("{}","{\"held\":\"true\"}","not json"))assertEquals("job_holders_unavailable",refusal(200,unclear));
  for(int status:new int[]{400,401,403,503})assertEquals("job_holders_unavailable",refusal(status,"{\"held\":true}"));
 }
 @Test void byRightNeedsNobodyAndNoConnection(){
  var none=new ReviewHolders(JsonMapper.builder().build(),"","");
  assertNull(none.refusal(boss,List.of("BY_RIGHT")));assertNull(none.refusal(boss,List.of("BY_RIGHT","JOB_MEDICAL_DIRECTOR")));
  assertEquals("job_holders_unavailable",none.refusal(boss,PICK));
  none.keep(boss,1,PICK);
 }
 @Test void theCopyOfThePickIsSentWithTheSecret()throws Exception{
  var asked=new LinkedBlockingQueue<String>();
  String said=ask(200,"{\"noted\":true}",asked,origin->{
   new ReviewHolders(JsonMapper.builder().build(),origin,SECRET).keep(boss,1,PICK);
   try{return asked.poll(10,TimeUnit.SECONDS);}catch(InterruptedException e){throw new IllegalStateException(e);}});
  assertEquals("POST Bearer "+SECRET+" cell_id="+boss.cell()+"&facility_id="+boss.facility()+"&jobs=JOB_PRIVACY_AUDIT_OFFICER",said);
 }
 @Test void aCopyThatIsNotTakenWaitsAndTheNewestWins()throws Exception{
  var away=new java.util.concurrent.atomic.AtomicBoolean(true);var tried=new LinkedBlockingQueue<List<String>>();
  var holders=new ReviewHolders(new ReviewHolders.SignIn(){
   @Override public boolean held(UUID c,UUID f,List<String> jobs){return true;}
   @Override public void note(UUID c,UUID f,List<String> jobs){tried.add(jobs);if(away.get())throw new IllegalStateException("away");}
  });
  holders.keep(boss,2,PICK);assertEquals(PICK,tried.poll(10,TimeUnit.SECONDS));
  holders.keep(boss,1,List.of("JOB_MEDICAL_DIRECTOR"));assertEquals(PICK,tried.poll(10,TimeUnit.SECONDS),"an older pick does not replace it");
  away.set(false);
  holders.keep(boss,3,List.of("BY_RIGHT"));assertEquals(List.of(),tried.poll(10,TimeUnit.SECONDS),"by right takes the copy out");
  holders.destroy();
 }
}
