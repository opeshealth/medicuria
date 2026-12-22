package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/** The call to the sign-in service: what is sent, and that only its own clear answer counts. */
class LeavingWorkerTest {
 final LeavingService.Order order=new LeavingService.Order(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),"CLOSE",UUID.randomUUID(),null,"STF-000001-1");
 @Test void sendsTheOrderAndReadsTheAnswer()throws Exception{
  HttpServer http=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  var seen=new AtomicReference<String>();var answer=new AtomicReference<>(Map.entry(200,"{\"status\":\"CLOSED\"}"));
  http.createContext("/",x->{
   seen.set(x.getRequestURI().getPath()+" "+x.getRequestHeaders().getFirst("Authorization")+" "+new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
   byte[] b=answer.get().getValue().getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(answer.get().getKey(),b.length);x.getResponseBody().write(b);x.close();
  });
  http.start();
  try{
   var signIn=LeavingWorker.over("http://127.0.0.1:"+http.getAddress().getPort()+"/","synthetic-secret");
   assertEquals("CLOSED",signIn.send(order));
   assertTrue(seen.get().startsWith("/internal/workforce/leavings/"+order.id()+" Bearer synthetic-secret cell_id="+order.cell()+"&"));
   assertTrue(seen.get().contains("&action=CLOSE&authorised_by="+order.authorisedBy()+"&staff_id=STF-000001-1"));
   assertFalse(seen.get().contains("user_ref"));
   for(var bad:Map.of(Map.entry(403,"{\"error\":\"scope_denied\"}"),"scope_denied",Map.entry(502,"<html>"),"sign_in_answer_502",Map.entry(200,"ok"),"sign_in_answer_200",Map.entry(500,"{\"status\":\"CLOSED\"}"),"sign_in_answer_500").entrySet()){
    answer.set(bad.getKey());assertEquals(bad.getValue(),assertThrows(LeavingWorker.Refused.class,()->signIn.send(order)).getMessage());
   }
  }finally{http.stop(0);}
 }
 @Test void withoutALinkNothingIsClaimedToBeClosed(){
  assertEquals("sign_in_not_configured",assertThrows(LeavingWorker.Refused.class,()->LeavingWorker.over("","").send(order)).getMessage());
 }
}
