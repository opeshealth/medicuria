package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

/** The M02 roster adapter against a loopback stand-in with the published GET /api/v1/scheduling/roster/shifts shape. Not a live M02 service. */
final class OnDutyRosterHttpTest {
 @TempDir Path dir;
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),resource=UUID.randomUUID(),nurse=UUID.randomUUID(),later=UUID.randomUUID();
 private final Instant now=Instant.parse("2026-12-04T10:00:00Z");

 private Optional<Set<UUID>> ask(int status,String type,String body,boolean token) throws Exception{return ask(status,type,body,token,null);}
 private Optional<Set<UUID>> ask(int status,String type,String body,boolean token,Instant until) throws Exception{
  HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  AtomicReference<String> auth=new AtomicReference<>(),query=new AtomicReference<>();
  server.createContext("/api/v1/scheduling/roster/shifts",x->{
   auth.set(x.getRequestHeaders().getFirst("Authorization"));query.set(x.getRequestURI().getQuery());
   byte[] b=body.getBytes(StandardCharsets.UTF_8);x.getResponseHeaders().add("Content-Type",type);x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();});
  server.start();
  try{
   if(token)Files.writeString(dir.resolve(facility+".jwt"),"synthetic-token\n");else Files.deleteIfExists(dir.resolve(facility+".jwt"));
   var m02=new OnDutyRoster.M02Http(URI.create("http://127.0.0.1:"+server.getAddress().getPort()),dir,Duration.ofSeconds(2),JsonMapper.builder().build());
   var r=until==null?m02.onDuty(cell,facility,List.of(resource),now):m02.rostered(cell,facility,List.of(resource),now,until);
   if(token&&auth.get()!=null){assertEquals("Bearer synthetic-token",auth.get());assertTrue(query.get().contains("resourceId="+resource));}
   return r;
  }finally{server.stop(0);}
 }
 private String shifts(String echo){
  return "{\"resourceId\":\""+echo+"\",\"shifts\":[{\"staffRef\":\""+nurse+"\",\"startsAt\":\"2026-12-04T08:00:00Z\",\"endsAt\":\"2026-12-04T16:00:00Z\"},"+
   "{\"staffRef\":\""+later+"\",\"startsAt\":\"2026-12-04T10:00:01Z\",\"endsAt\":\"2026-12-04T18:00:00Z\"}]}";
 }
 @Test void onlyPeopleWhoseShiftCoversNowAreOnDuty() throws Exception{
  assertEquals(Optional.of(Set.of(nurse)),ask(200,"application/json",shifts(resource.toString()),true));
 }
 @Test void everybodyWithAShiftInTheWindowIsRostered() throws Exception{
  assertEquals(Optional.of(Set.of(nurse,later)),ask(200,"application/json",shifts(resource.toString()),true,now.plus(Duration.ofDays(7))));
  assertTrue(ask(403,"application/json","{}",true,now.plus(Duration.ofDays(7))).isEmpty());
 }
 @Test void anythingButACleanAnswerIsUnavailable() throws Exception{
  assertTrue(ask(200,"application/json",shifts(UUID.randomUUID().toString()),true).isEmpty(),"another resource echoed");
  assertTrue(ask(403,"application/json","{}",true).isEmpty());
  assertTrue(ask(200,"text/html",shifts(resource.toString()),true).isEmpty());
  assertTrue(ask(200,"application/json","not json",true).isEmpty());
  assertTrue(ask(200,"application/json",shifts(resource.toString()),false).isEmpty(),"no token file");
 }
 @Test void plainHttpIsRefusedOutsideLoopback(){
  assertThrows(IllegalArgumentException.class,()->new OnDutyRoster.M02Http(URI.create("http://scheduling.example"),dir,Duration.ofSeconds(2),JsonMapper.builder().build()));
  assertTrue(OnDutyRoster.UNAVAILABLE.onDuty(cell,facility,List.of(resource),now).isEmpty());
 }
}
