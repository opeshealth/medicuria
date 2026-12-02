package org.medicuria.nursing;

import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.time.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.*;

/** Starts the real M24 Spring Boot resource server beside a private synthetic issuer for a two-service nursing test. */
final class M24RosterTestPeer implements AutoCloseable {
 final Path dir;
 final UUID serviceActor=UUID.randomUUID();
 final KeyPair signingKey;
 private final String password=UUID.randomUUID().toString();
 private HttpsServer oidc;
 private Process hr;
 HttpClient client;
 String issuer,origin;
 private static String executable(String name){
  return Path.of(System.getProperty("java.home"),"bin",System.getProperty("os.name").startsWith("Windows")?name+".exe":name).toString();
 }
 M24RosterTestPeer(Path temp)throws Exception{
  dir=temp;
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");generator.initialize(2048);signingKey=generator.generateKeyPair();
 }
 private static String b64(byte[] bytes){return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);}
 private static String unsigned(java.math.BigInteger value){
  byte[] bytes=value.toByteArray();
  return b64(bytes[0]==0?Arrays.copyOfRange(bytes,1,bytes.length):bytes);
 }
 void start()throws Exception{
  Path store=dir.resolve("loopback.p12");
  var keytool=new ProcessBuilder(executable("keytool"),"-genkeypair","-alias","loopback","-keyalg","RSA","-keysize","2048",
   "-dname","CN=localhost","-ext","san=dns:localhost,ip:127.0.0.1","-validity","2","-keystore",store.toString(),"-storetype","PKCS12",
   "-storepass:env","M10_TEST_STORE_PASSWORD").redirectErrorStream(true);
  keytool.environment().put("M10_TEST_STORE_PASSWORD",password);
  var key=keytool.start();
  if(!key.waitFor(30,TimeUnit.SECONDS)||key.exitValue()!=0)throw new IOException("synthetic test TLS key unavailable");
  KeyStore ks=KeyStore.getInstance("PKCS12");
  try(var in=Files.newInputStream(store)){ks.load(in,password.toCharArray());}
  var km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());km.init(ks,password.toCharArray());
  KeyStore anchors=KeyStore.getInstance("PKCS12");anchors.load(null,password.toCharArray());anchors.setCertificateEntry("issuer-tls",ks.getCertificate("loopback"));
  Path trustStore=dir.resolve("trusted-loopback.p12");
  try(var out=Files.newOutputStream(trustStore)){anchors.store(out,password.toCharArray());}
  var trust=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());trust.init(anchors);
  var tls=SSLContext.getInstance("TLS");tls.init(km.getKeyManagers(),trust.getTrustManagers(),null);
  client=HttpClient.newBuilder().sslContext(tls).connectTimeout(Duration.ofSeconds(2)).build();
  oidc=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);
  issuer="https://127.0.0.1:"+oidc.getAddress().getPort();
  oidc.setHttpsConfigurator(new HttpsConfigurator(tls));
  var rsa=(RSAPublicKey)signingKey.getPublic();
  String jwks=NursingJson.render(Map.of("keys",List.of(Map.of("kty","RSA","kid","m10-fixture","use","sig","alg","RS256",
   "n",unsigned(rsa.getModulus()),"e",unsigned(rsa.getPublicExponent())))));
  String metadata=NursingJson.render(Map.of("issuer",issuer,"jwks_uri",issuer+"/jwks","authorization_endpoint",issuer+"/authorize",
   "token_endpoint",issuer+"/token","response_types_supported",List.of("code"),"subject_types_supported",List.of("public"),"id_token_signing_alg_values_supported",List.of("RS256")));
  oidc.createContext("/",x->{try(x){
   String path=x.getRequestURI().getPath();
   String body=switch(path){case "/jwks"->jwks;case "/.well-known/openid-configuration"->metadata;default->null;};
   if(body==null){x.sendResponseHeaders(404,-1);return;}
   byte[] raw=body.getBytes(StandardCharsets.UTF_8);x.getResponseHeaders().set("Content-Type","application/json");x.sendResponseHeaders(200,raw.length);x.getResponseBody().write(raw);
  }});
  oidc.start();
  int port;
  try(var listener=new ServerSocket(0,1,InetAddress.getByName("127.0.0.1"))){port=listener.getLocalPort();}
  origin="https://127.0.0.1:"+port;
  Path jar=Path.of("../hr-payroll-core/target/hr-payroll-core-0.1.0-SNAPSHOT.jar");
  if(!Files.isRegularFile(jar))throw new IOException("package services/hr-payroll-core for the M10 two-service test");
  var app=new ProcessBuilder(executable("java"),"-Djavax.net.ssl.trustStore="+trustStore,"-Djavax.net.ssl.trustStoreType=PKCS12",
   "-Djavax.net.ssl.trustStorePassword="+password,"-jar",jar.toString()).redirectErrorStream(true).redirectOutput(dir.resolve("hr.log").toFile());
  var e=app.environment();
  e.putAll(Map.of("MEDICURIA_HR_PORT",""+port,"SERVER_ADDRESS","127.0.0.1","SERVER_SSL_ENABLED","true","SERVER_SSL_KEY_STORE",store.toUri().toString(),
   "SERVER_SSL_KEY_STORE_PASSWORD",password,"MEDICURIA_HR_OIDC_ISSUER",issuer,"MEDICURIA_HR_OIDC_AUDIENCE","m24-test",
   "MEDICURIA_HR_FACILITY_ZONE","UTC","MEDICURIA_HR_MIN_REST_HOURS","11"));
  e.put("SERVER_SSL_KEY_STORE_TYPE","PKCS12");
  e.put("SERVER_SSL_KEY_ALIAS","loopback");
  e.put("MEDICURIA_HR_JDBC_URL",System.getenv("MEDICURIA_CC_TEST_JDBC_URL"));
  e.put("MEDICURIA_HR_DB_USERNAME","medicuria_hr_runtime");e.put("MEDICURIA_HR_DB_PASSWORD",System.getenv("MEDICURIA_HR_TEST_DB_PASSWORD"));
  hr=app.start();
  var check=HttpRequest.newBuilder(URI.create(origin+"/api/v1/hr/shift-authority")).timeout(Duration.ofSeconds(2)).GET().build();
  for(int i=0;i<120&&hr.isAlive();i++){
   try{if(client.send(check,HttpResponse.BodyHandlers.discarding()).statusCode()==401)return;}catch(IOException ignored){}
   Thread.sleep(500);
  }
  throw new IOException("M24 did not start: "+Files.readString(dir.resolve("hr.log")).replace(password,"[redacted]").lines().filter(line->line.contains("Caused by:")).limit(18).toList());
 }
 Map<String,String> settings(){
  return Map.of("MEDICURIA_M10_ROSTER_ORIGIN",origin,"MEDICURIA_M10_ROSTER_ISSUER",issuer,"MEDICURIA_M10_ROSTER_AUDIENCE","m24-test",
   "MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID",serviceActor.toString(),"MEDICURIA_M10_ROSTER_TOKEN_DIR",dir.toString());
 }
 void token(UUID file,UUID cell,UUID facility,Map<String,Object> override,PrivateKey signer)throws Exception{
  long now=Instant.now().getEpochSecond();
  var claims=new HashMap<String,Object>(Map.of("iss",issuer,"sub",serviceActor.toString(),"aud",List.of("m24-test"),
   "exp",now+300,"medicuria_grant_expires",now+300,"medicuria_cell",cell.toString(),"medicuria_facility",facility.toString(),
   "medicuria_permissions",List.of("m24:shift_authority_read")));
  claims.putAll(override);
  String header=NursingJson.render(Map.of("alg","RS256","kid","m10-fixture","typ","JWT"));
  String payload=b64(header.getBytes(StandardCharsets.UTF_8))+"."+b64(NursingJson.render(claims).getBytes(StandardCharsets.UTF_8));
  Signature signature=Signature.getInstance("SHA256withRSA");signature.initSign(signer);signature.update(payload.getBytes(StandardCharsets.US_ASCII));
  Files.writeString(dir.resolve(file+".jwt"),payload+"."+b64(signature.sign()),StandardCharsets.US_ASCII);
 }
 void issue(UUID cell,UUID facility)throws Exception{token(facility,cell,facility,Map.of(),signingKey.getPrivate());}
 @Override public void close()throws InterruptedException{
  if(hr!=null){hr.destroy();if(!hr.waitFor(5,TimeUnit.SECONDS)){hr.destroyForcibly();hr.waitFor(5,TimeUnit.SECONDS);}}
  if(client!=null)client.close();
  if(oidc!=null)oidc.stop(0);
 }
}
