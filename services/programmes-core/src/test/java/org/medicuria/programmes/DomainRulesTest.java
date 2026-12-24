package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The programme report rules: stable form, minimum content, due time, retry delay and refused addresses. Needs no
 * database.
 */
class DomainRulesTest {
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 @Test void canonicalFormIsStableAndRefusesDecimals(){
  assertEquals("{\"a\":[1,\"x\\\"\",null,true],\"b\":{\"c\":\"\\u000a\"}}",Domain.canonical(Map.of("b",Map.of("c","\n"),"a",Arrays.asList(1,"x\"",null,true))));
  assertEquals("invalid_payload",code(()->Domain.canonical(Map.of("a",1.5))));
 }
 @Test void everyDatasetHasAnOhnEventNameAndOnlyInboundDatasetsHaveAnOwner(){
  assertEquals(17,Domain.DATASETS.size());
  for(Dataset d:Domain.DATASETS.values()){
   assertTrue(d.code().matches("[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+"),d.code());
   assertEquals(d.outbound(),d.inboxPermission()==null);
   assertTrue(Collections.disjoint(d.required(),d.optional()));
  }
 }
 @Test void payloadKeysAreExactlyTheMinimumContract(){
  Dataset d=Domain.dataset("coverage.reservation.changed.v1");
  Map<String,Object> p=new HashMap<>();for(String f:d.required())p.put(f,"x");
  d.check(p);p.put("chart_note","x");assertEquals("invalid_payload",code(()->d.check(p)));p.remove("chart_note");p.remove("state");assertEquals("invalid_payload",code(()->d.check(p)));
 }
 @Test void aNoteWithLineBreaksIsKeptOnOneLineAndOtherControlCharactersAreRefused(){
  assertEquals("Seen today Next visit in May",Domain.text("Seen today\nNext visit in May","note",1,1000));
  assertEquals("Seen today Next visit in May",Domain.text("Seen today\r\n\r\nNext visit in May\n","note",1,1000));
  assertEquals("Moved to another town",Domain.reason("Moved to\ranother town"));
  for(String refused:List.of("a\u0000b","a\tb","a\u001bb"))assertEquals("invalid_field",code(()->Domain.text(refused,"note",1,1000)));
  assertEquals("invalid_field",code(()->Domain.text("\n \n","note",1,1000)));
 }
 @Test void aHealthIdIsNeverTypedAsALink(){
  UUID patient=UUID.randomUUID();
  for(String[] typed:List.of(new String[]{"OHN","X-1"},new String[]{"ohn","X-1"},new String[]{"OHN-02","X-1"},new String[]{"NID","HID-1"},new String[]{"NID","hid-1"}))
   assertEquals("health_id_from_ohn",code(()->HealthIds.notTyped(new Governance.LinkRequest(patient,typed[0],typed[1],"ISSUER_CONFIRMED",null,List.of("EV-1"),"Synthetic"))),String.join(" ",typed));
  assertEquals("NO_ERROR",code(()->HealthIds.notTyped(new Governance.LinkRequest(patient,"NID-SYN","EXT-0001","ISSUER_CONFIRMED",null,List.of("EV-1"),"Synthetic"))));
 }
 /** 2026-12-14 is a Monday; a week ends, exclusive, on Monday 2026-12-21. */
 @Test void aWeeklyReportIsDueAtTheEndOfTheHospitalsReportDay(){
  LocalDate end=LocalDate.of(2026,12,21);ZoneId zone=ZoneId.of("Africa/Douala");
  assertEquals(Instant.parse("2026-12-21T23:00:00Z"),Surveillance.weeklyDueAt(end,1,zone));
  assertEquals(Instant.parse("2026-12-23T23:00:00Z"),Surveillance.weeklyDueAt(end,3,zone));
  assertEquals(Instant.parse("2026-12-27T23:00:00Z"),Surveillance.weeklyDueAt(end,7,zone));
 }
 @Test void backoffGrowsToTheCeiling(){
  assertEquals(30,Domain.backoffSeconds(1,30,3600,0));assertEquals(120,Domain.backoffSeconds(3,30,3600,0));assertEquals(3600,Domain.backoffSeconds(99,30,3600,0));assertEquals(2880,Domain.backoffSeconds(99,30,3600,1));
 }
 @Test void addressesThatCouldReachInternalServicesAreRefused(@TempDir Path dir){
  var c=new OhnClient(new SecretStore(dir.toString()),JsonMapper.builder().build(),Clock.systemUTC());
  for(String u:List.of("http://ohn.example.org/api","https://user:pw@ohn.example.org","https://ohn.example.org/?a=1","https://ohn.example.org/#x","https://localhost/x","ftp://ohn.example.org","not a uri"))assertEquals("invalid_endpoint",code(()->c.address(u,true)),u);
  for(String u:List.of("https://127.0.0.1/x","https://169.254.169.254/latest","https://[::1]/","https://0.0.0.0/"))assertEquals("endpoint_not_allowed",code(()->c.address(u,true)),u);
  for(String u:List.of("https://10.0.0.8/x","https://192.168.1.4/x","https://100.64.0.1/x","https://[fd00::1]/x")){assertEquals("endpoint_not_allowed",code(()->c.address(u,false)),u);assertEquals("NO_ERROR",code(()->c.address(u,true)),u);}
  assertEquals("NO_ERROR",code(()->c.address("https://ohn.example.org/api/ohn/v1",false)));
 }
 @Test void oneFacilityCannotNameTheSecretOfAnother(@TempDir Path dir)throws Exception{
  UUID a=UUID.randomUUID(),b=UUID.randomUUID();Files.writeString(dir.resolve(a+".client"),"synthetic");
  var s=new SecretStore(dir.toString());
  assertTrue(s.isSet(a,"client"));assertFalse(s.isSet(b,"client"));assertEquals("secret_not_set",code(()->s.text(b,"client")));assertEquals("secret_not_set",code(()->s.text(b,"../"+a+".client")));
 }
}
