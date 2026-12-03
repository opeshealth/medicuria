package org.medicuria.safety;

import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.KeyStore;
import java.time.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.medication.M30Content;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** The service-token HTTPS reader against a private loopback TLS server. Everything is synthetic. */
final class ServiceReaderTest {
 private static final UUID CELL=UUID.randomUUID(),TENANT=UUID.randomUUID(),FACILITY=UUID.randomUUID(),ACTOR=UUID.randomUUID();
 private static final Clock CLOCK=Clock.systemUTC();
 @TempDir Path dir;
 private static String b64(String s){return Base64.getUrlEncoder().withoutPadding().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
 private void token(String permissions,UUID facility,long life)throws IOException{Files.writeString(dir.resolve(FACILITY+".jwt"),jwt("https://issuer.synthetic.test",permissions,facility,life,life));}
 private static String jwt(String issuer,String permissions,UUID facility,long life,long grant){
  long t=CLOCK.instant().getEpochSecond();
  return b64("{\"alg\":\"RS256\"}")+"."+b64("{\"iss\":\""+issuer+"\",\"aud\":\"synth-aud\",\"sub\":\""+ACTOR+"\",\"medicuria_cell\":\""+CELL+"\",\"medicuria_facility\":\""+facility+"\",\"medicuria_permissions\":["+permissions+"],\"exp\":"+(t+life)+",\"medicuria_grant_expires\":"+(t+grant)+"}")+"."+b64("s".repeat(256));
 }
 private Map<String,String> env(String origin){
  var e=new HashMap<String,String>();e.put("P_ORIGIN",origin);e.put("P_ISSUER","https://issuer.synthetic.test");e.put("P_AUDIENCE","synth-aud");e.put("P_SERVICE_ACTOR_ID",ACTOR.toString());e.put("P_TOKEN_DIR",dir.toAbsolutePath().toString());return e;
 }
 @Test void readsOnlyWithTheExactFacilityTokenAndNeverTurnsAFailureIntoAnAnswer()throws Exception{
  String password=UUID.randomUUID().toString();Path store=dir.resolve("loopback.p12");
  String tool=Path.of(System.getProperty("java.home"),"bin",System.getProperty("os.name").startsWith("Windows")?"keytool.exe":"keytool").toString();
  var key=new ProcessBuilder(tool,"-genkeypair","-alias","loopback","-keyalg","RSA","-keysize","2048","-dname","CN=localhost","-ext","san=ip:127.0.0.1","-validity","2","-keystore",store.toString(),"-storetype","PKCS12","-storepass:env","TEST_STORE_PASSWORD").redirectErrorStream(true);
  key.environment().put("TEST_STORE_PASSWORD",password);var process=key.start();
  assertTrue(process.waitFor(60,TimeUnit.SECONDS)&&process.exitValue()==0);
  KeyStore ks=KeyStore.getInstance("PKCS12");try(var in=Files.newInputStream(store)){ks.load(in,password.toCharArray());}
  var km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());km.init(ks,password.toCharArray());
  KeyStore anchors=KeyStore.getInstance("PKCS12");anchors.load(null,null);anchors.setCertificateEntry("loopback",ks.getCertificate("loopback"));
  var tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(anchors);
  var tls=SSLContext.getInstance("TLS");tls.init(km.getKeyManagers(),tm.getTrustManagers(),null);
  var server=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);server.setHttpsConfigurator(new HttpsConfigurator(tls));
  List<String> seen=Collections.synchronizedList(new ArrayList<>()),bodies=Collections.synchronizedList(new ArrayList<>());
  server.createContext("/",x->{
   seen.add(x.getRequestHeaders().getFirst("Authorization"));if(x.getRequestMethod().equals("POST"))bodies.add(x.getRequestHeaders().getFirst("Content-Type")+" "+new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));String path=x.getRequestURI().getPath();
   byte[] body=(path.equals("/token")?"{\"access_token\":\""+Files.readString(dir.resolve(FACILITY+".jwt"))+"\"}":path.endsWith("broken")?"{\"a\":":"{\"a\":1.50}").getBytes(StandardCharsets.UTF_8);
   x.getResponseHeaders().set("Content-Type",path.endsWith("html")?"text/html":"application/json");
   x.sendResponseHeaders(path.endsWith("missing")?404:path.endsWith("denied")?403:path.endsWith("error")?503:path.endsWith("created")?201:path.endsWith("conflict")?409:200,body.length);x.getResponseBody().write(body);x.close();
  });
  var issued=new String[]{null,"900"};List<String> asked=Collections.synchronizedList(new ArrayList<>());
  server.createContext("/token",x->{
   asked.add(x.getRequestHeaders().getFirst("Authorization")+" "+new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
   byte[] body=("{\"access_token\":\""+issued[0]+"\",\"expires_in\":"+issued[1]+"}").getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(issued[0]==null?401:200,body.length);x.getResponseBody().write(body);x.close();
  });
  server.start();
  try{
   renewal("https://127.0.0.1:"+server.getAddress().getPort(),HttpClient.newBuilder().sslContext(tls).build(),issued,asked,seen);
   seen.clear();bodies.clear();
   var reader=new ServiceReader.Https(env("https://127.0.0.1:"+server.getAddress().getPort()),"P_",Set.of("m36:read"),CELL,TENANT,CLOCK,HttpClient.newBuilder().sslContext(tls).build());
   var actor=new TrustedAccessContext(TENANT,FACILITY,UUID.randomUUID(),Set.of(),Set.of());
   token("\"m36:read\"",FACILITY,300);
   assertEquals(Map.of("a",new java.math.BigDecimal("1.50")),reader.get(actor,"/api/v1/x").orElseThrow());
   assertTrue(seen.getFirst().startsWith("Bearer "));
   assertTrue(reader.get(actor,"/api/v1/missing").isEmpty());
   for(String p:List.of("denied","error","html","broken"))assertThrows(SafetyRefused.class,()->reader.get(actor,"/api/v1/"+p),p);
   assertEquals(new ServiceReader.Reply(201,Map.of("a",new java.math.BigDecimal("1.50"))),reader.post(actor,"/api/v1/created",Map.of("b","v")));
   assertEquals("application/json {\"b\":\"v\"}",bodies.getFirst());
   assertEquals(409,reader.post(actor,"/api/v1/conflict",Map.of()).status());
   for(String p:List.of("x","missing","denied","error"))assertThrows(SafetyRefused.class,()->reader.post(actor,"/api/v1/"+p,Map.of()),p);
   ServiceReader readOnly=(a,p)->Optional.empty();assertThrows(SafetyRefused.class,()->readOnly.post(actor,"/api/v1/created",Map.of()));
   int sent=seen.size();
   assertThrows(SafetyRefused.class,()->reader.get(new TrustedAccessContext(UUID.randomUUID(),FACILITY,UUID.randomUUID(),Set.of(),Set.of()),"/api/v1/x"));
   assertThrows(SafetyRefused.class,()->reader.get(new TrustedAccessContext(TENANT,UUID.randomUUID(),UUID.randomUUID(),Set.of(),Set.of()),"/api/v1/x"));
   token("\"m36:read\",\"m36:verify\"",FACILITY,300);assertThrows(SafetyRefused.class,()->reader.get(actor,"/api/v1/x"));
   token("\"m36:read\"",UUID.randomUUID(),300);assertThrows(SafetyRefused.class,()->reader.get(actor,"/api/v1/x"));
   token("\"m36:read\"",FACILITY,-1);assertThrows(SafetyRefused.class,()->reader.get(actor,"/api/v1/x"));assertThrows(SafetyRefused.class,()->reader.post(actor,"/api/v1/created",Map.of()));
   token("\"m36:read\"",FACILITY,3600);assertThrows(SafetyRefused.class,()->reader.get(actor,"/api/v1/x"));
   assertEquals(sent,seen.size(),"no request leaves without a valid token for this facility");
   // client credentials: the issuer supplies the token and it passes the same checks
   Path secret=dir.resolve("client_secret");Files.writeString(secret,"synthetic secret\n");
   String origin="https://127.0.0.1:"+server.getAddress().getPort();
   var e=env(origin);e.remove("P_TOKEN_DIR");e.put("P_TOKEN_ENDPOINT",origin+"/token");e.put("P_CLIENT_ID","synthetic-client");e.put("P_CLIENT_SECRET_FILE",secret.toAbsolutePath().toString());
   var issued=new ServiceReader.Https(e,"P_",Set.of("m36:read"),CELL,TENANT,CLOCK,HttpClient.newBuilder().sslContext(tls).build());
   token("\"m36:read\"",FACILITY,300);bodies.clear();
   assertTrue(issued.get(actor,"/api/v1/x").isPresent());
   assertEquals("application/x-www-form-urlencoded grant_type=client_credentials&client_id=synthetic-client&client_secret=synthetic+secret&audience=synth-aud&medicuria_facility="+FACILITY,bodies.getFirst());
   token("\"m36:read\",\"m36:verify\"",FACILITY,300);sent=seen.size();
   assertThrows(SafetyRefused.class,()->issued.get(actor,"/api/v1/x"));
   assertEquals(sent+1,seen.size(),"only the token request left");
  }finally{server.stop(0);}
 }
 /** The service asks its issuer for each token, keeps it in memory, renews it before it ends, and follows a rotated client secret without a restart. */
 private void renewal(String origin,HttpClient http,String[] issued,List<String> asked,List<String> seen)throws Exception{
  Path secret=dir.resolve("client.secret");Files.writeString(secret," first ");
  var settings=env(origin);settings.put("P_ISSUER",origin);settings.remove("P_TOKEN_DIR");
  settings.put("P_TOKEN_ENDPOINT",origin+"/token");settings.put("P_CLIENT_ID","synth-client");settings.put("P_CLIENT_SECRET_FILE",secret.toAbsolutePath().toString());
  var shift=new long[]{0};
  Clock moving=new Clock(){@Override public ZoneId getZone(){return ZoneOffset.UTC;}@Override public Clock withZone(ZoneId z){return this;}@Override public Instant instant(){return Instant.now().plusSeconds(shift[0]);}};
  var reader=new ServiceReader.Https(settings,"P_",Set.of("m36:read"),CELL,TENANT,moving,http);
  var actor=new TrustedAccessContext(TENANT,FACILITY,UUID.randomUUID(),Set.of(),Set.of());
  assertThrows(SafetyRefused.class,()->reader.get(actor,"/api/v1/x"),"a refused client is an outage");assertTrue(seen.isEmpty());
  issued[0]=jwt(origin,"\"m36:read\"",FACILITY,900,800);
  assertTrue(reader.get(actor,"/api/v1/x").isPresent());assertTrue(reader.get(actor,"/api/v1/x").isPresent());
  assertEquals(2,asked.size(),"the valid token is used again");
  assertEquals("Basic "+Base64.getEncoder().encodeToString("synth-client:first".getBytes(StandardCharsets.UTF_8))+" grant_type=client_credentials&audience=synth-aud&medicuria_facility="+FACILITY,asked.getLast());
  Files.writeString(secret,"second");shift[0]=841;issued[0]=jwt(origin,"\"m36:read\"",FACILITY,1700,1600);
  assertTrue(reader.get(actor,"/api/v1/x").isPresent());assertEquals(3,asked.size(),"renewed before it ended");assertTrue(asked.getLast().startsWith("Basic "+Base64.getEncoder().encodeToString("synth-client:second".getBytes(StandardCharsets.UTF_8))));
  int sent=seen.size();shift[0]=0;
  for(String[] bad:new String[][]{{jwt(origin,"\"m36:read\"",FACILITY,3600,800),"900"},{jwt(origin,"\"m36:read\"",FACILITY,900,800),"3600"},{jwt(origin,"\"m36:read\",\"m36:verify\"",FACILITY,900,800),"900"}}){
   issued[0]=bad[0];issued[1]=bad[1];var fresh=new ServiceReader.Https(settings,"P_",Set.of("m36:read"),CELL,TENANT,moving,http);
   assertThrows(SafetyRefused.class,()->fresh.get(actor,"/api/v1/x"));
  }
  assertEquals(sent,seen.size(),"a token that lives longer than 15 minutes or grants more is never sent");
  for(String elsewhere:List.of("https://other.synthetic.test/token","http://127.0.0.1/token")){var x=new HashMap<>(settings);x.put("P_TOKEN_ENDPOINT",elsewhere);assertThrows(IllegalArgumentException.class,()->new ServiceReader.Https(x,"P_",Set.of("m36:read"),CELL,TENANT,moving,http));}
  var both=new HashMap<>(settings);both.put("P_TOKEN_DIR",dir.toAbsolutePath().toString());assertThrows(IllegalArgumentException.class,()->new ServiceReader.Https(both,"P_",Set.of("m36:read"),CELL,TENANT,moving,http));
 }
 @Test void absentOrPartialContentSettingsKeepTheRefusingAdapters(){
  assertTrue(M30Content.configured(Map.of(),CELL,TENANT,CLOCK).isEmpty());
  Map<String,String> all=new HashMap<>();env("https://content.synthetic.test").forEach((k,v)->all.put(M30Content.PREFIX+k.substring(2),v));all.put(M30Content.PREFIX+"PACKAGE_KEY","SYNTH-MED-RULES");
  assertTrue(M30Content.configured(all,CELL,TENANT,CLOCK).isPresent());
  for(String k:all.keySet()){var part=new HashMap<>(all);part.remove(k);assertTrue(M30Content.configured(part,CELL,TENANT,CLOCK).isEmpty(),k);}
  var plain=new HashMap<>(all);plain.put(M30Content.PREFIX+"ORIGIN","http://content.synthetic.test");assertTrue(M30Content.configured(plain,CELL,TENANT,CLOCK).isEmpty());
 }
}
