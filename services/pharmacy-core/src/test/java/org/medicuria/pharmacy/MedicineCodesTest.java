package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;
import tools.jackson.databind.json.JsonMapper;

/** Which codes name one medicine, and the reading of the medicines list. SYNTHETIC values only. */
class MedicineCodesTest {
 static final String A1="AAAAAAAA-0000-4000-8000-000000000001",A2="AAAAAAAA-0000-4000-8000-000000000002",B1="BBBBBBBB-0000-4000-8000-000000000001";
 static Entry entry(String id,String key,String code,String form,boolean approved){return new Entry(id,key,code,form,"ORAL",approved,true);}

 @Test void oneMedicineIsFoundByItsEntryItsEarlierVersionAndItsProductCode(){
  var list=List.of(entry(A1,"SYN-A","SYN_A","Tablet",false),entry(A2,"SYN-A","SYN_A","tablet",true),entry(B1,"SYN-B","SYN_B","Tablet",true));
  for(String code:List.of(A1,A2,"SYN_A")){
   var m=MedicineCodes.match(list,code);
   assertEquals(code,m.codes().getFirst(),"the asked code comes first");
   assertEquals(Set.of(A1,A2,"SYN_A"),Set.copyOf(m.codes()));
   assertFalse(m.ambiguous());
  }
  assertEquals(A2,MedicineCodes.toSave(list,"SYN_A"),"saved as the entry in force");
 }
 @Test void aProductCodeOfTwoMedicinesIsNeverResolved(){
  var list=List.of(entry(A1,"SYN-A","SYN_X","Tablet",true),entry(B1,"SYN-B","SYN_X","Syrup",true));
  assertEquals(List.of(A1),MedicineCodes.match(list,A1).codes());
  assertEquals("SYN_X",MedicineCodes.match(list,A1).shared());
  assertEquals(List.of(A1,B1),MedicineCodes.match(list,"SYN_X").rivals());
  assertEquals("medicine_code_ambiguous",assertThrows(Violation.class,()->MedicineCodes.toSave(list,"SYN_X")).code());
  assertEquals(A1,MedicineCodes.toSave(list,A1),"the entry itself is exact");
 }
 @Test void aChangedFormOfOneEntryIsNotTheSameMedicine(){
  var list=List.of(entry(A1,"SYN-A","SYN_A","Tablet 5 mg",false),entry(A2,"SYN-A","SYN_A","Tablet 10 mg",true));
  assertTrue(MedicineCodes.match(list,A2).ambiguous());
 }
 @Test void aDraftNamesNothingAndAnUnreadListOnlyLeavesTheCodeItself(){
  var draft=List.of(new Entry(A1,"SYN-A","SYN_A","Tablet","ORAL",false,false),entry(A2,"SYN-A2","SYN_A","Syrup",true));
  assertFalse(MedicineCodes.match(draft,A2).ambiguous());
  var unread=MedicineCodes.match(null,A1);
  assertEquals(List.of(A1),unread.codes());assertFalse(unread.read());
  assertEquals("SYN_A",MedicineCodes.toSave(null,"SYN_A"));
 }

 static final UUID ACTOR=UUID.randomUUID(),CELL=UUID.randomUUID(),FAC=UUID.randomUUID();
 static String item(int n,String status){return "{\"id\":\""+new UUID(0x4000L,0x8000000000000000L|n)+"\",\"entryKey\":\"SYN-"+n+"\",\"productCode\":\"syn_"+n+"\",\"formulation\":\"Tablet\",\"route\":\"ORAL\",\"status\":\""+status+"\"}";}
 @Test void theListIsReadWholeAsTheActingPersonAndKeptForAMinute()throws Exception{
  AtomicInteger lists=new AtomicInteger(),status=new AtomicInteger(200),total=new AtomicInteger(101);
  HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/token",x->{byte[] b=("{\"access_token\":\""+"t".repeat(40)+"\",\"issued_token_type\":\"urn:ietf:params:oauth:token-type:access_token\",\"token_type\":\"Bearer\",\"expires_in\":900}").getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
  server.createContext("/api/v1/content/formulary",x->{
   lists.incrementAndGet();
   boolean first=x.getRequestURI().getQuery().endsWith("page=0");
   List<String> items=new ArrayList<>();
   if(first)for(int i=0;i<100;i++)items.add(item(i,"APPROVED"));else items.add(item(100,"DRAFT"));
   byte[] b=("{\"items\":["+String.join(",",items)+"],\"total\":"+total.get()+"}").getBytes(StandardCharsets.UTF_8);
   x.sendResponseHeaders(status.get(),b.length);x.getResponseBody().write(b);x.close();
  });
  server.start();
  try{
   URI base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
   Instant[] now={Instant.parse("2026-12-22T08:00:00Z")};
   Clock clock=new Clock(){
    @Override public java.time.ZoneId getZone(){return java.time.ZoneOffset.UTC;}
    @Override public Clock withZone(java.time.ZoneId z){return this;}
    @Override public Instant instant(){return now[0];}
   };
   JsonMapper json=JsonMapper.builder().build();HttpClient client=HttpClient.newHttpClient();
   UUID[] facility={FAC};
   var exchange=ServiceTokenExchange.forPlatform(client,base.resolve("/token"),"aud","client","secret-synthetic-1",null,
    token->Jwt.withTokenValue(token).header("alg","RS256").subject(ACTOR.toString()).claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",facility[0].toString()).issuedAt(now[0].minusSeconds(1)).expiresAt(now[0].plusSeconds(900)).build(),clock,json);
   var list=new HttpMedicineList(base,client,exchange,clock,json);
   Actor actor=new Actor(ACTOR,CELL,FAC,Set.of(),null,"s".repeat(40));
   var entries=list.entries(actor);
   assertEquals(101,entries.size());assertEquals("SYN_0",entries.getFirst().code(),"codes in capitals, as the pharmacy stores them");
   assertFalse(entries.getLast().inForceOnce(),"a draft was never in force");
   list.entries(actor);assertEquals(2,lists.get(),"kept");
   now[0]=now[0].plusSeconds(61);
   assertSame(entries,list.entries(actor),"the last whole reading serves at once");
   for(int i=0;i<200&&lists.get()<4;i++)Thread.sleep(25);
   assertEquals(4,lists.get(),"and the list is read again behind it, once");
   for(int i=0;i<200&&list.entries(actor)==entries;i++)Thread.sleep(25);
   assertNotSame(entries,list.entries(actor),"the new reading takes its place");assertEquals(4,lists.get());
   now[0]=now[0].plusSeconds(301);total.set(102);
   assertNull(list.entries(actor),"a part of the list is never used");
   now[0]=now[0].plusSeconds(16);total.set(101);
   assertNotNull(list.entries(actor),"tried again");
   now[0]=now[0].plusSeconds(301);status.set(403);
   assertNull(list.entries(actor));status.set(200);
   assertNotNull(list.entries(actor),"one person's refusal is not kept for the others");
   now[0]=now[0].plusSeconds(301);facility[0]=UUID.randomUUID();
   assertNull(list.entries(actor),"a token of another facility is not used");
  }finally{server.stop(0);}
 }
}
