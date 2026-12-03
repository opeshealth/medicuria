package org.medicuria.insurance;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;

/** Test double of the M19 ledger HTTP interface. Exists only in tests. */
final class FakeLedger implements AutoCloseable{
 record Seen(String method,String path,String auth,String idem,String body){}
 final HttpServer server;
 final List<Seen> seen=new CopyOnWriteArrayList<>();
 volatile int status=200;
 volatile String body;
 final Map<String,String> postings=new java.util.concurrent.ConcurrentHashMap<>();
 FakeLedger()throws Exception{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/",ex->{
   String reqBody=new String(ex.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);
   String idem=ex.getRequestHeaders().getFirst("Idempotency-Key");
   seen.add(new Seen(ex.getRequestMethod(),ex.getRequestURI().getPath(),ex.getRequestHeaders().getFirst("Authorization"),idem,reqBody));
   String out=body;int st=status;
   if(st==200&&ex.getRequestMethod().equals("POST")&&idem!=null)
    out="{\"postingRef\":\""+postings.computeIfAbsent(idem,k->"POST-"+k)+"\"}";
   byte[] b=(out==null?"{}":out).getBytes(StandardCharsets.UTF_8);
   ex.getResponseHeaders().add("Content-Type","application/json");
   ex.sendResponseHeaders(st,b.length);ex.getResponseBody().write(b);ex.close();
  });
  server.start();
 }
 String url(){return "http://127.0.0.1:"+server.getAddress().getPort();}
 @Override public void close(){server.stop(0);}
 static String charges(UUID e){
  return "{\"currency\":\"XTS\",\"snapshotRef\":\"SNAP-"+e+"\",\"charges\":["
   +"{\"chargeId\":\""+UUID.nameUUIDFromBytes((e+"1").getBytes())+"\",\"codeSystem\":\"LOCAL\",\"code\":\"CONSULT\",\"description\":\"Consultation\",\"quantity\":1,\"unitMinor\":5000,\"totalMinor\":5000},"
   +"{\"chargeId\":\""+UUID.nameUUIDFromBytes((e+"2").getBytes())+"\",\"codeSystem\":\"LOCAL\",\"code\":\"SCAN\",\"description\":\"Imaging\",\"quantity\":2,\"unitMinor\":7500,\"totalMinor\":15000}]}";
 }
}
