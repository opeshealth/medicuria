package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** What is asked of the sign-in service, and that only its complete answer counts. */
class AccountLinkWorkerTest {
 final JsonMapper json=JsonMapper.builder().build();
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),person=UUID.randomUUID(),approver=UUID.randomUUID();
 String item(String staffId){return "{\"facility_id\":\""+facility+"\",\"user_ref\":\""+person+"\",\"staff_id\":"+staffId+",\"approved_by\":\""+approver+"\"}";}
 String body(String...items){return "{\"cell_id\":\""+cell+"\",\"items\":["+String.join(",",items)+"]}";}

 @Test void asksWithTheSecretAndReadsTheAccounts()throws Exception{
  HttpServer http=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  var seen=new AtomicReference<String>();var status=new java.util.concurrent.atomic.AtomicInteger(200);
  http.createContext("/",x->{
   seen.set(x.getRequestMethod()+" "+x.getRequestURI().getPath()+" "+x.getRequestHeaders().getFirst("Authorization"));
   byte[] b=body(item("\"STF-000001-1\"")).getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(status.get(),b.length);x.getResponseBody().write(b);x.close();
  });
  http.start();
  try{
   var signIn=AccountLinkWorker.over("http://127.0.0.1:"+http.getAddress().getPort()+"/","synthetic-secret",json);
   assertEquals(List.of(new ProfileService.ApprovedAccount(cell,facility,person,"STF-000001-1",approver)),signIn.approved());
   assertEquals("GET /internal/workforce/approved-accounts Bearer synthetic-secret",seen.get());
   status.set(503);
   assertEquals("sign_in_answer_503",assertThrows(IllegalStateException.class,signIn::approved).getMessage());
  }finally{http.stop(0);}
 }
 @Test void halfAnAnswerLinksNobody(){
  assertEquals(List.of(),AccountLinkWorker.read(json,body()));
  for(String bad:List.of("[]","{}","{\"items\":[]}","{\"cell_id\":\"x\",\"items\":[]}",body(item("null")),body(item("\"\"")),body(item("\"STF-000001-1\""),"{}")))
   assertThrows(IllegalStateException.class,()->AccountLinkWorker.read(json,bad),bad);
 }
 @Test void withoutAConnectionNothingIsDone()throws Exception{
  assertEquals(0,new AccountLinkWorker(null,null,60000).runOnce());
 }
}
