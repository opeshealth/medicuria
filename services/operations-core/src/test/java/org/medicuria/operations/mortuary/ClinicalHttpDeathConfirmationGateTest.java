package org.medicuria.operations.mortuary;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** The clinical death-confirmation gate against a loopback stand-in of GET /api/v1/clinical/death-confirmations. No real data. */
final class ClinicalHttpDeathConfirmationGateTest {
 private record Served(HttpServer server,AtomicReference<String> auth){}
 private static Served serve(int status,String type,String body)throws Exception{
  HttpServer s=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  AtomicReference<String> auth=new AtomicReference<>();
  s.createContext("/api/v1/clinical/death-confirmations",x->{
   auth.set(x.getRequestHeaders().getFirst("Authorization"));
   byte[] b=body.getBytes(StandardCharsets.UTF_8);
   x.getResponseHeaders().add("Content-Type",type);x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();
  });
  s.start();
  return new Served(s,auth);
 }
 private static DeathConfirmationGate gate(HttpServer s){
  return new ClinicalHttpDeathConfirmationGate(URI.create("http://127.0.0.1:"+s.getAddress().getPort()),()->"svc-token",Duration.ofSeconds(2),JsonMapper.builder().build());
 }

 @Test void knownIdIsConfirmedUnknownIsAbsentAndTheServiceTokenIsSent()throws Exception{
  UUID known=UUID.randomUUID();
  var sv=serve(200,"application/json","{\"items\":[{\"confirmationId\":\""+known+"\",\"causeDirect\":\"x\"}],\"notShown\":0}");
  try{
   assertEquals(DeathConfirmationGate.Verdict.CONFIRMED,gate(sv.server()).check(known));
   assertEquals(DeathConfirmationGate.Verdict.ABSENT,gate(sv.server()).check(UUID.randomUUID()));
   assertEquals("Bearer svc-token",sv.auth().get());
  }finally{sv.server().stop(0);}
 }

 @Test void anythingButACleanAnswerFailsClosed()throws Exception{
  for(var sv:new Served[]{serve(503,"application/json","{}"),serve(200,"text/html","<p>"),serve(200,"application/json","{\"items\":{}}")}){
   try{assertEquals(DeathConfirmationGate.Verdict.UNAVAILABLE,gate(sv.server()).check(UUID.randomUUID()));}finally{sv.server().stop(0);}
  }
  assertEquals(DeathConfirmationGate.Verdict.NOT_CONFIGURED,DeathConfirmationGate.notConfigured().check(UUID.randomUUID()));
  assertThrows(IllegalArgumentException.class,()->new ClinicalHttpDeathConfirmationGate(URI.create("http://clinical.example"),()->"t",Duration.ofSeconds(1),JsonMapper.builder().build()));
 }
}
