package org.medicuria.imaging;

import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.sql.SQLException;
import java.time.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.*;

/**
 * Loopback HTTPS peers for the M12 integration test: the real packaged M02 scheduling service on the disposable database beside a synthetic issuer, and a synthetic PACS that
 * answers QIDO-RS. Not a test class. The PACS proves this side of the DICOMweb contract only; it is not a conformance or vendor test.
 */
final class ImagingTestPeers implements AutoCloseable {
 final Path dir;
 final KeyPair signing,launch;
 final UUID reader=UUID.randomUUID();
 private final String password=UUID.randomUUID().toString();
 private HttpsServer web;private Process m02;private String base;
 HttpClient client;String origin;
 /** Synthetic PACS state: status, body and what it was asked. */
 /** Synthetic modality worklist server: the entries it holds and the answer it gives. */
 volatile int worklistStatus=200;final Map<String,String> worklist=new java.util.concurrent.ConcurrentHashMap<>();final List<String> worklistCalls=Collections.synchronizedList(new ArrayList<>());
 volatile int pacsStatus=200;volatile String pacsBody="[]";final List<String> pacsRequests=Collections.synchronizedList(new ArrayList<>());final List<String> pacsBearers=Collections.synchronizedList(new ArrayList<>());

 ImagingTestPeers(Path temp)throws Exception{
  dir=temp;
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");generator.initialize(2048);signing=generator.generateKeyPair();launch=generator.generateKeyPair();
 }
 private static String executable(String name){return Path.of(System.getProperty("java.home"),"bin",System.getProperty("os.name").startsWith("Windows")?name+".exe":name).toString();}
 private static String b64(byte[] bytes){return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);}
 private static String unsigned(java.math.BigInteger value){byte[] b=value.toByteArray();return b64(b[0]==0?Arrays.copyOfRange(b,1,b.length):b);}

 private Path store;private Path trustStore;
 void start()throws Exception{
  store=dir.resolve("loopback.p12");trustStore=dir.resolve("trusted.p12");
  var keytool=new ProcessBuilder(executable("keytool"),"-genkeypair","-alias","loopback","-keyalg","RSA","-keysize","2048","-dname","CN=localhost","-ext","san=dns:localhost,ip:127.0.0.1",
   "-validity","2","-keystore",store.toString(),"-storetype","PKCS12","-storepass:env","M12_TEST_STORE_PASSWORD").redirectErrorStream(true).redirectOutput(dir.resolve("keytool.log").toFile());
  keytool.environment().put("M12_TEST_STORE_PASSWORD",password);
  var key=keytool.start();
  if(!key.waitFor(60,TimeUnit.SECONDS)||key.exitValue()!=0)throw new IOException("synthetic test TLS key unavailable");
  KeyStore ks=KeyStore.getInstance("PKCS12");try(var in=Files.newInputStream(store)){ks.load(in,password.toCharArray());}
  var km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());km.init(ks,password.toCharArray());
  KeyStore anchors=KeyStore.getInstance("PKCS12");anchors.load(null,password.toCharArray());anchors.setCertificateEntry("loopback",ks.getCertificate("loopback"));
  try(var out=Files.newOutputStream(trustStore)){anchors.store(out,password.toCharArray());}
  var trust=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());trust.init(anchors);
  var tls=SSLContext.getInstance("TLS");tls.init(km.getKeyManagers(),trust.getTrustManagers(),null);
  client=HttpClient.newBuilder().sslContext(tls).connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
  web=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);base="https://127.0.0.1:"+web.getAddress().getPort();web.setHttpsConfigurator(new HttpsConfigurator(tls));
  var rsa=(RSAPublicKey)signing.getPublic();
  String jwks=ImagingJson.render(Map.of("keys",List.of(Map.of("kty","RSA","kid","m12-fixture","use","sig","alg","RS256","n",unsigned(rsa.getModulus()),"e",unsigned(rsa.getPublicExponent())))));
  String metadata=ImagingJson.render(Map.of("issuer",base,"jwks_uri",base+"/jwks","authorization_endpoint",base+"/authorize","token_endpoint",base+"/token",
   "response_types_supported",List.of("code"),"subject_types_supported",List.of("public"),"id_token_signing_alg_values_supported",List.of("RS256")));
  web.createContext("/",x->{try(x){
   switch(x.getRequestURI().getPath()){
    case "/jwks"->reply(x,200,"application/json",jwks);
    case "/.well-known/openid-configuration"->reply(x,200,"application/json",metadata);
    case "/dicom-web/studies"->{
     pacsRequests.add(x.getRequestURI().toString());pacsBearers.add(x.getRequestHeaders().getFirst("Authorization"));
     if(pacsStatus==302)x.getResponseHeaders().set("Location",base+"/elsewhere");
     reply(x,pacsStatus,"application/dicom+json",pacsBody);
    }
    default->{
     String path=x.getRequestURI().getPath();
     if(!path.startsWith("/worklists/")){x.sendResponseHeaders(404,-1);return;}
     String id=path.substring(11);worklistCalls.add(x.getRequestMethod()+" "+x.getRequestHeaders().getFirst("Authorization"));
     if(worklistStatus==200){if("PUT".equals(x.getRequestMethod()))worklist.put(id,new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));else worklist.remove(id);}
     reply(x,worklistStatus,"application/json","{}");
    }
   }
  }});
  web.start();
 }
 private static void reply(HttpExchange x,int status,String type,String body)throws IOException{
  if(status==204){x.sendResponseHeaders(204,-1);return;}
  byte[] raw=body.getBytes(StandardCharsets.UTF_8);x.getResponseHeaders().set("Content-Type",type);x.sendResponseHeaders(status,raw.length);x.getResponseBody().write(raw);
 }

 /** The packaged scheduling service on the real restricted role. The disposable administrator gives that role a password for this run only. */
 void startM02()throws Exception{
  String dbPassword=UUID.randomUUID().toString();
  try(var c=ImagingPgSupport.admin();var s=c.createStatement()){s.execute("ALTER ROLE medicuria_schedule_runtime PASSWORD '"+dbPassword+"'");}
  int port;try(var listener=new ServerSocket(0,1,InetAddress.getByName("127.0.0.1"))){port=listener.getLocalPort();}
  origin="https://127.0.0.1:"+port;
  Path jar=Path.of("../scheduling-core/target/scheduling-core-0.1.0-SNAPSHOT.jar");
  if(!Files.isRegularFile(jar))throw new IOException("package services/scheduling-core for the M12 two-service test (tools/prepare_clinical_m24_test_peer.sh)");
  var app=new ProcessBuilder(executable("java"),"-Xmx256m","-Djavax.net.ssl.trustStore="+trustStore,"-Djavax.net.ssl.trustStoreType=PKCS12","-Djavax.net.ssl.trustStorePassword="+password,"-jar",jar.toString())
   .redirectErrorStream(true).redirectOutput(dir.resolve("m02.log").toFile());
  var e=app.environment();
  e.putAll(Map.of("MEDICURIA_SCHEDULING_PORT",""+port,"SERVER_ADDRESS","127.0.0.1","SERVER_SSL_ENABLED","true","SERVER_SSL_KEY_STORE",store.toUri().toString(),"SERVER_SSL_KEY_STORE_PASSWORD",password,
   "SERVER_SSL_KEY_STORE_TYPE","PKCS12","SERVER_SSL_KEY_ALIAS","loopback","MEDICURIA_SCHEDULING_OIDC_ISSUER",base,"MEDICURIA_SCHEDULING_OIDC_AUDIENCE","m02-test"));
  e.put("MEDICURIA_SCHEDULING_JDBC_URL",System.getenv("MEDICURIA_CC_TEST_JDBC_URL"));e.put("MEDICURIA_SCHEDULING_DB_USERNAME","medicuria_schedule_runtime");e.put("MEDICURIA_SCHEDULING_DB_PASSWORD",dbPassword);
  m02=app.start();
  for(int i=0;i<240&&m02.isAlive();i++){
   try{if(client.send(HttpRequest.newBuilder(URI.create(origin+"/api/v1/scheduling/appointments")).timeout(Duration.ofSeconds(2)).GET().build(),HttpResponse.BodyHandlers.discarding()).statusCode()==401)return;}catch(IOException ignored){/* not listening yet */}
   Thread.sleep(500);
  }
  throw new IOException("M02 did not start: "+Files.readString(dir.resolve("m02.log")).replace(password,"[redacted]").replace(dbPassword,"[redacted]").lines().filter(l->l.contains("Caused by:")).limit(10).toList());
 }
 Map<String,String> worklistSettings(){return Map.of("MEDICURIA_M12_WORKLIST_URL",base,"MEDICURIA_M12_WORKLIST_CREDENTIAL_DIR",dir.toString(),"MEDICURIA_M12_WORKLIST_ZONE","Africa/Douala","MEDICURIA_M12_PACS_PATIENT_ID_ISSUER","SYNTH-PACS");}
 void stopM02()throws InterruptedException{if(m02!=null){m02.destroy();if(!m02.waitFor(10,TimeUnit.SECONDS)){m02.destroyForcibly();m02.waitFor(10,TimeUnit.SECONDS);}m02=null;}}

 String token(Map<String,Object> override,PrivateKey signer,UUID cell,UUID facility,UUID subject,String... permissions)throws Exception{
  long now=Instant.now().getEpochSecond();
  var claims=new HashMap<String,Object>(Map.of("iss",base,"sub",subject.toString(),"aud",List.of("m02-test"),"exp",now+600,"medicuria_grant_expires",now+600,
   "medicuria_cell",cell.toString(),"medicuria_facility",facility.toString(),"medicuria_permissions",List.of(permissions)));
  claims.putAll(override);
  String input=b64(ImagingJson.render(Map.of("alg","RS256","kid","m12-fixture","typ","JWT")).getBytes(StandardCharsets.UTF_8))+"."+b64(ImagingJson.render(claims).getBytes(StandardCharsets.UTF_8));
  Signature s=Signature.getInstance("SHA256withRSA");s.initSign(signer);s.update(input.getBytes(StandardCharsets.US_ASCII));
  return input+"."+b64(s.sign());
 }
 /** The mounted credential of the M12 appointment reader for one facility. */
 void readerToken(UUID file,UUID cell,UUID facility,Map<String,Object> override,PrivateKey signer)throws Exception{
  Files.writeString(dir.resolve(file+".jwt"),token(override,signer,cell,facility,reader,"m02:read","m02:read_patient"),StandardCharsets.US_ASCII);
 }
 Map<String,String> schedulingSettings(){
  return Map.of("MEDICURIA_M12_SCHEDULING_ORIGIN",origin,"MEDICURIA_M12_SCHEDULING_ISSUER",base,"MEDICURIA_M12_SCHEDULING_AUDIENCE","m02-test",
   "MEDICURIA_M12_SCHEDULING_SERVICE_ACTOR_ID",reader.toString(),"MEDICURIA_M12_SCHEDULING_TOKEN_DIR",dir.toString());
 }

 /** Drives the real M02 API as a scheduler of one facility. */
 final class Scheduler {
  private final UUID cell,facility,actor=UUID.randomUUID();
  Scheduler(UUID cell,UUID facility){this.cell=cell;this.facility=facility;}
  private Map<String,Object> post(String path,Map<String,Object> body,String permission)throws Exception{
   var r=client.send(HttpRequest.newBuilder(URI.create(origin+"/api/v1/scheduling"+path)).header("Authorization","Bearer "+token(Map.of(),signing.getPrivate(),cell,facility,actor,permission))
    .header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).POST(HttpRequest.BodyPublishers.ofString(ImagingJson.render(body))).build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()/100!=2)throw new IllegalStateException(path+" "+r.statusCode()+" "+r.body());
   return ImagingJson.parseObject(r.body().getBytes(StandardCharsets.UTF_8));
  }
  String resource(String code,String type)throws Exception{return (String)post("/resources",Map.of("resourceCode",code,"resourceType",type),"m02:resource_write").get("id");}
  UUID request(UUID patient,String resource,int hours)throws Exception{
   Instant starts=Instant.now().plus(Duration.ofHours(hours));
   Object slot=post("/slots",Map.of("resourceId",resource,"startsAt",starts.toString(),"endsAt",starts.plusSeconds(1800).toString()),"m02:slot_publish").get("id");
   UUID proof=UUID.randomUUID();
   try(var c=ImagingPgSupport.admin();var s=c.prepareStatement("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')")){
    Object[] a={proof,cell,facility,patient,UUID.randomUUID()};for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();
   }catch(SQLException e){throw new IllegalStateException(e);}
   return UUID.fromString((String)post("/appointments",Map.of("patientRef",patient.toString(),"proofId",proof.toString(),"slotId",slot),"m02:book").get("id"));
  }
  UUID confirmed(UUID patient,String resource,int hours)throws Exception{UUID id=request(patient,resource,hours);act(id,"confirm",1);return id;}
  void act(UUID appointment,String action,int version)throws Exception{post("/appointments/"+appointment+"/"+action,Map.of("expectedVersion",version),"m02:"+action);}
 }

 Map<String,String> pacsSettings()throws IOException{
  return Map.of("MEDICURIA_M12_PACS_VIEWER_URL","https://viewer.render.invalid/IHEInvokeImageDisplay","MEDICURIA_M12_PACS_DICOMWEB_URL",base+"/dicom-web","MEDICURIA_M12_PACS_CREDENTIAL_DIR",dir.toString(),
   "MEDICURIA_M12_PACS_LAUNCH_ISSUER","https://clinical.render.invalid","MEDICURIA_M12_PACS_LAUNCH_AUDIENCE","synthetic-pacs");
 }
 void pacsCredentials(UUID facility)throws IOException{
  Files.writeString(dir.resolve(facility+".token"),"synthetic-qido-bearer-0001\n");
  Files.writeString(dir.resolve(facility+".pem"),"-----BEGIN PRIVATE KEY-----\n"+Base64.getMimeEncoder(64,new byte[]{'\n'}).encodeToString(launch.getPrivate().getEncoded())+"\n-----END PRIVATE KEY-----\n");
 }
 /** One QIDO-RS study result, with the person name every PACS returns. */
 static String study(String uid,String accession,String patientId){
  return "{\"0020000D\":{\"vr\":\"UI\",\"Value\":[\""+uid+"\"]},\"00080050\":{\"vr\":\"SH\",\"Value\":[\""+accession+"\"]},\"00100020\":{\"vr\":\"LO\",\"Value\":[\""+patientId+"\"]},"
   +"\"00100010\":{\"vr\":\"PN\",\"Value\":[{\"Alphabetic\":\"SYNTHETIC^PATIENT\"}]},\"00201206\":{\"vr\":\"IS\",\"Value\":[2]},\"00080090\":{\"vr\":\"PN\"}}";
 }
 @Override public void close()throws Exception{stopM02();if(client!=null)client.close();if(web!=null)web.stop(0);}
}
