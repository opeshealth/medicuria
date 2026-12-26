package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;

import java.net.http.HttpClient;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.programmes.Domain.*;

/** The owner check fails closed: no configuration, no token, plain HTTP, an unknown kind or an unreachable owner never count as FOUND. */
class OwnerRecordsTest {
 @TempDir Path dir;
 final Actor a=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of());
 OwnerRecords.Https of(Map<String,String> env){return new OwnerRecords.Https(env,HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build());}
 @Test void everyLinkedKindHasAnOwnerRead(){
  for(String k:List.of("TRIAGE","DIAGNOSIS","LAB_ORDER","PRESCRIPTION","ADMINISTRATION","DISPENSE","ADMISSION","DISCHARGE","REFERRAL","ANC_EPISODE"))
   assertEquals(Care.OWNER.get(k),OwnerRecords.READS.get(k)[0],k);
 }
 @Test void unconfiguredPlainOrTokenlessOwnersAreUnavailable()throws Exception{
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(Map.of()).check(a,"LAB_ORDER","ORD-1",null));
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(Map.of("MEDICURIA_PROGRAMMES_OWNER_M11_ORIGIN","http://lab.invalid","MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR",dir.toString())).check(a,"LAB_ORDER","ORD-1",null));
  var env=Map.of("MEDICURIA_PROGRAMMES_OWNER_M11_ORIGIN","https://127.0.0.1:9","MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR",dir.toString());
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(env).check(a,"LAB_ORDER","ORD-1",null),"no token file");
  Files.writeString(dir.resolve(a.facility()+".M11.jwt"),"a.b.c");
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(env).check(a,"LAB_ORDER","ORD-1",null),"owner not reachable");
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(env).check(a,"NO_SUCH","ORD-1",null));
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(env).check(a,"TRIAGE","T-1",null),"a patient-scoped read needs the patient");
  assertEquals("owner_unavailable",assertThrows(Violation.class,()->OwnerRecords.require((x,k,r,p)->OwnerRecords.Answer.UNAVAILABLE,a,"LAB_ORDER","O",null)).code());
  assertEquals("owner_record_not_found",assertThrows(Violation.class,()->OwnerRecords.require((x,k,r,p)->OwnerRecords.Answer.ABSENT,a,"LAB_ORDER","O",null)).code());
 }
 @Test void aClaimNumberTheInsuranceModuleCannotHaveIsUnknownNotAnOutage(){
  var env=Map.of("MEDICURIA_PROGRAMMES_OWNER_M20_ORIGIN","https://127.0.0.1:9","MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR",dir.toString());
  assertEquals(OwnerRecords.Answer.ABSENT,of(env).check(a,"M20_CLAIM","CLAIM-2026-14",null),"try again later would never help");
  assertEquals(OwnerRecords.Answer.UNAVAILABLE,of(env).check(a,"M20_CLAIM",UUID.randomUUID().toString(),null),"a real number still needs the answer of the module");
 }
 @Test void anUnavailableOwnerIsAnOutageNotARefusal(){
  assertEquals(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,Platform.Errors.status("owner_unavailable"),"a caller retries an owner outage");
  assertEquals(org.springframework.http.HttpStatus.UNPROCESSABLE_ENTITY,Platform.Errors.status("owner_record_not_found"));
 }
 @Test void ownerReadsFailClosed()throws Exception{
  assertTrue(of(Map.of()).read(a,"M13","/api/v1/pharmacy/stock").isEmpty(),"not configured");
  var env=Map.of("MEDICURIA_PROGRAMMES_OWNER_M13_ORIGIN","https://127.0.0.1:9","MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR",dir.toString());
  assertTrue(of(env).read(a,"M13","/api/v1/pharmacy/stock").isEmpty(),"no token file");
  Files.writeString(dir.resolve(a.facility()+".M13.jwt"),"a.b.c");
  assertTrue(of(env).read(a,"M13","/api/v1/pharmacy/stock").isEmpty(),"owner not reachable");
  assertTrue(of(env).read(a,"M13","/api/v1/../admin").isEmpty(),"no path escape");
  assertTrue(of(env).read(a,"M13","https://elsewhere.invalid/x").isEmpty(),"only a path of the configured origin");
  assertTrue(of(env).read(a,"pharmacy","/api/v1/pharmacy/stock").isEmpty(),"only a module id");
  assertTrue(of(Map.of("MEDICURIA_PROGRAMMES_OWNER_M13_ORIGIN","http://127.0.0.1:9","MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR",dir.toString())).read(a,"M13","/api/v1/pharmacy/stock").isEmpty(),"plain HTTP");
 }
}
