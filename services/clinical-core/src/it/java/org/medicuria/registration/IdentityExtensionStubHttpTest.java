package org.medicuria.registration;

import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Gap register B25: the M01 identity-extension contract promises 401/403/501 not_implemented_fail_closed, and the router answered 404.
 * Runs without a database: the handler never opens a connection. Synthetic identifiers only.
 */
final class IdentityExtensionStubHttpTest {
 private static final String REG="MEDICURIA_M01_STUB_TEST_TOKEN_REG_0123456789",VIEW="MEDICURIA_M01_STUB_TEST_TOKEN_VIEW_0123456789";
 private final UUID patient=UUID.randomUUID();
 private HttpServer server;private URI base;private final HttpClient client=HttpClient.newHttpClient();

 @BeforeEach void start()throws Exception{
  UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID();Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->REG.equals(t)||VIEW.equals(t)?Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",
    UUID.nameUUIDFromBytes(t.getBytes(java.nio.charset.StandardCharsets.UTF_8)),tenant,facility,now.minusSeconds(60),now.plusSeconds(600),true,false)):Optional.empty(),
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(UUID.nameUUIDFromBytes(REG.getBytes(java.nio.charset.StandardCharsets.UTF_8)))?Set.of("patient:read","patient:register"):Set.of("patient:read"),Set.of(),true,true)),
   "synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new IdentityExtensionStubHttpHandler(new BearerAdmission(session),Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);}

 private HttpResponse<String> call(String method,String path,String token)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path)).method(method,"GET".equals(method)?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString("{}")).header("Content-Type","application/json");
  if(token!=null)b.header("Authorization","Bearer "+token);
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private Map<String,String> routes(){
  Map<String,String> r=new LinkedHashMap<>();
  r.put("/api/v1/clinical/patients/"+patient+"/guardian-relationships","GUARDIANSHIP_LEGAL_BASIS");
  r.put("/api/v1/clinical/patients/"+patient+"/health-id-link","HEALTH_ID_MPI_PROVIDER_CREDENTIALS");
  r.put("/api/v1/clinical/cross-facility/patient-lookups","CROSS_FACILITY_CONSENT_AND_LEGAL_BASIS");
  return r;
 }

 @Test void anAuthorizedCallerGets501WithTheNamedGateAndNothingElse()throws Exception{
  for(var e:routes().entrySet()){
   var res=call("POST",e.getKey(),REG);
   assertEquals(501,res.statusCode(),e.getKey());
   assertEquals("{\"status\":501,\"code\":\"not_implemented_fail_closed\",\"gate\":\""+e.getValue()+"\"}",res.body(),e.getKey());
  }
 }
 @Test void authenticationAndAuthorizationRunFirst()throws Exception{
  for(String p:routes().keySet()){
   assertEquals(401,call("POST",p,null).statusCode(),p);
   assertEquals(401,call("POST",p,"MEDICURIA_M01_STUB_TEST_TOKEN_NONE_0123456789").statusCode(),p);
   assertEquals(403,call("POST",p,VIEW).statusCode(),p);
   assertEquals(405,call("GET",p,REG).statusCode(),p);
  }
 }
 @Test void ownsOnlyTheThreeContractPathsAndNothingTheRegistryOwns(){
  for(String p:routes().keySet()){assertTrue(IdentityExtensionStubHttpHandler.handles(p),p);assertFalse(PatientRegistryHttpHandler.handles(p),p);}
  for(String p:List.of("/api/v1/clinical/patients","/api/v1/clinical/patients/"+patient,"/api/v1/clinical/patients/"+patient+"/demographics",
    "/api/v1/clinical/patients/not-a-uuid/health-id-link","/api/v1/clinical/patients/"+patient+"/health-id-link/x","/api/v1/clinical/cross-facility"))
   assertFalse(IdentityExtensionStubHttpHandler.handles(p),p);
 }
}
