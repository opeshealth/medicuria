package org.medicuria.integrationmanagement;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.integrationmanagement.OutboundAdapter.Outcome;
import org.medicuria.integrationmanagement.OutboundAdapter.Request;

/** Conformance of the HTTP FHIR R4 adapter against a local FHIR simulator. Synthetic resources and token only. */
final class FhirR4HttpOutboundAdapterConformanceTest{
 private static final String TOKEN="synthetic-simulator-token";
 private static final String PATIENT="{\"resourceType\":\"Patient\",\"identifier\":[{\"system\":\"urn:synthetic:mrn\",\"value\":\"S-1\"}]}";
 private record Reply(int status,Map<String,String> headers,String body){}
 private record Seen(String method,String path,Map<String,List<String>> headers,String body){}
 private HttpServer server;
 private final List<Seen> seen=new CopyOnWriteArrayList<>();
 private volatile Function<Seen,Reply> behaviour=s->new Reply(201,Map.of("Location",base()+"/Patient/77/_history/1"),"");

 @BeforeEach void start() throws IOException{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.setExecutor(Executors.newCachedThreadPool());
  server.createContext("/fhir",this::handle);
  server.start();
 }
 @AfterEach void stop(){server.stop(0);}
 private String base(){return "http://127.0.0.1:"+server.getAddress().getPort()+"/fhir";}
 private void handle(HttpExchange x) throws IOException{
  Seen s=new Seen(x.getRequestMethod(),x.getRequestURI().getPath(),new HashMap<>(x.getRequestHeaders()),
   new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
  seen.add(s);
  Reply r=behaviour.apply(s);
  r.headers().forEach((k,v)->x.getResponseHeaders().add(k,v));
  byte[] b=r.body().getBytes(StandardCharsets.UTF_8);
  x.sendResponseHeaders(r.status(),b.length==0?-1:b.length);
  if(b.length>0)x.getResponseBody().write(b);
  x.close();
 }
 private FhirR4HttpOutboundAdapter adapter(byte[] payload){
  return new FhirR4HttpOutboundAdapter(Map.of("PARTNER_A",new FhirR4HttpOutboundAdapter.Endpoint(base(),TOKEN,3000)),
   r->Optional.ofNullable(payload),true);
 }
 private static Request request(String partner,byte[] payload){
  return new Request(UUID.randomUUID(),partner,"PATIENT_UPDATED",OutboundPayloads.sha256(payload),"m".repeat(64),1);
 }
 private OutboundAdapter.Result send(String body){
  byte[] p=body.getBytes(StandardCharsets.UTF_8);
  return adapter(p).send(request("PARTNER_A",p));
 }
 private static void refused(OutboundAdapter.Result r,String code){
  assertEquals(Outcome.PERMANENT_FAILURE,r.outcome());assertEquals(code,r.errorCode());assertNull(r.ackRef());
 }

 @Test void createsResourceWithR4HeadersAndConditionalCreate(){
  var r=send(PATIENT);
  assertEquals(Outcome.DELIVERED,r.outcome());
  assertEquals("Patient:77:_history:1",r.ackRef());
  Seen s=seen.getFirst();
  assertEquals("POST",s.method());assertEquals("/fhir/Patient",s.path());
  assertEquals(PATIENT,s.body());
  assertEquals("application/fhir+json; fhirVersion=4.0",s.headers().get("Content-type").getFirst());
  assertEquals("application/fhir+json; fhirVersion=4.0",s.headers().get("Accept").getFirst());
  assertEquals("Bearer "+TOKEN,s.headers().get("Authorization").getFirst());
  assertEquals("identifier=urn%3Asynthetic%3Amrn%7CS-1",s.headers().get("If-none-exist").getFirst());
  assertNotNull(s.headers().get("X-request-id"));
 }
 @Test void conditionalCreateMatchIsDeliveredFromBodyId(){
  behaviour=s->new Reply(200,Map.of(),"{\"resourceType\":\"Patient\",\"id\":\"existing-1\"}");
  assertEquals("Patient:existing-1",send(PATIENT).ackRef());
 }
 @Test void transactionBundlePostsToBaseAndRequiresEveryEntrySuccessful(){
  String bundle="{\"resourceType\":\"Bundle\",\"type\":\"transaction\",\"entry\":[{\"request\":{\"method\":\"PUT\",\"url\":\"Patient/1\"}},"+
   "{\"request\":{\"method\":\"POST\",\"url\":\"Encounter\",\"ifNoneExist\":\"identifier=a|b\"}}]}";
  behaviour=s->new Reply(200,Map.of(),"{\"resourceType\":\"Bundle\",\"type\":\"transaction-response\",\"entry\":["+
   "{\"response\":{\"status\":\"200 OK\",\"location\":\"Patient/1/_history/2\"}},{\"response\":{\"status\":\"201 Created\",\"location\":\"Encounter/9\"}}]}");
  assertEquals("Patient:1:_history:2",send(bundle).ackRef());
  assertEquals("/fhir",seen.getFirst().path());
  behaviour=s->new Reply(200,Map.of(),"{\"resourceType\":\"Bundle\",\"type\":\"batch-response\",\"entry\":["+
   "{\"response\":{\"status\":\"200 OK\",\"location\":\"Patient/1\"}},{\"response\":{\"status\":\"422 Unprocessable\"}}]}");
  refused(send(bundle.replace("\"transaction\"","\"batch\"")),"FHIR_BATCH_PARTIAL_FAILURE");
  behaviour=s->new Reply(200,Map.of(),"{\"resourceType\":\"Bundle\",\"type\":\"transaction-response\",\"entry\":[{\"response\":{\"status\":\"200 OK\",\"location\":\"Patient/1\"}}]}");
  refused(send(bundle),"FHIR_BUNDLE_RESPONSE_MISMATCH");
 }
 @Test void nonIdempotentOrInvalidPayloadsNeverReachThePartner(){
  refused(send("{\"resourceType\":\"Patient\"}"),"FHIR_IDENTIFIER_REQUIRED");
  refused(send("{\"resourceType\":\"Bundle\",\"type\":\"transaction\",\"entry\":[{\"request\":{\"method\":\"POST\",\"url\":\"Patient\"}}]}"),"FHIR_BUNDLE_NOT_IDEMPOTENT");
  refused(send("{\"resourceType\":\"Bundle\",\"type\":\"collection\",\"entry\":[]}"),"FHIR_BUNDLE_TYPE_UNSUPPORTED");
  refused(send("not json"),"FHIR_PAYLOAD_INVALID");
  refused(send("[1]"),"FHIR_PAYLOAD_INVALID");
  assertTrue(seen.isEmpty());
 }
 @Test void digestMismatchUnknownPartnerAndMissingPayloadNeverReachThePartner(){
  byte[] p=PATIENT.getBytes(StandardCharsets.UTF_8);
  refused(adapter(p).send(new Request(UUID.randomUUID(),"PARTNER_A","E","0".repeat(64),"m",1)),"PAYLOAD_DIGEST_MISMATCH");
  refused(adapter(p).send(request("PARTNER_B",p)),"ENDPOINT_NOT_CONFIGURED");
  var missing=adapter(null).send(request("PARTNER_A",p));
  assertEquals(Outcome.TRANSIENT_FAILURE,missing.outcome());assertEquals("PAYLOAD_UNAVAILABLE",missing.errorCode());
  assertTrue(seen.isEmpty());
 }
 @Test void retryableStatusesAreTransient(){
  for(int status:List.of(408,429,500,502,503,504)){
   behaviour=s->new Reply(status,Map.of(),"");
   var r=send(PATIENT);
   assertEquals(Outcome.TRANSIENT_FAILURE,r.outcome(),"status "+status);
   assertEquals("FHIR_HTTP_"+status,r.errorCode());
  }
 }
 @Test void rejectionsArePermanent(){
  Map<Integer,String> expected=Map.of(400,"FHIR_HTTP_400",401,"FHIR_AUTH_REJECTED",403,"FHIR_AUTH_REJECTED",
   412,"FHIR_CONDITIONAL_CONFLICT",422,"FHIR_HTTP_422");
  expected.forEach((status,code)->{behaviour=s->new Reply(status,Map.of(),"");refused(send(PATIENT),code);});
 }
 @Test void redirectIsNotFollowedAndCredentialIsNotForwarded(){
  behaviour=s->new Reply(307,Map.of("Location",base()+"/elsewhere"),"");
  refused(send(PATIENT),"FHIR_HTTP_307");
  assertEquals(1,seen.size());
 }
 @Test void successWithoutPartnerAcknowledgementIsNotDelivery(){
  behaviour=s->new Reply(201,Map.of(),"");refused(send(PATIENT),"FHIR_ACK_MISSING");
  behaviour=s->new Reply(200,Map.of(),"{\"resourceType\":\"Patient\"}");refused(send(PATIENT),"FHIR_ACK_MISSING");
  behaviour=s->new Reply(201,Map.of("Location","not a location"),"");refused(send(PATIENT),"FHIR_ACK_MISSING");
 }
 @Test void connectionFailureIsTransient(){
  byte[] p=PATIENT.getBytes(StandardCharsets.UTF_8);
  var a=adapter(p);
  server.stop(0);
  var r=a.send(request("PARTNER_A",p));
  assertEquals(Outcome.TRANSIENT_FAILURE,r.outcome());assertEquals("FHIR_TRANSPORT_ERROR",r.errorCode());
 }
 @Test void insecureOrIncompleteEndpointsRefuseToConstruct(){
  OutboundPayloadSource src=r->Optional.empty();
  var e=(java.util.function.BiConsumer<FhirR4HttpOutboundAdapter.Endpoint,String>)(ep,code)->assertEquals(code,
   assertThrows(IllegalStateException.class,()->new FhirR4HttpOutboundAdapter(Map.of("P",ep),src,true)).getMessage());
  e.accept(new FhirR4HttpOutboundAdapter.Endpoint("http://partner.example/fhir",TOKEN,null),"m35_fhir_endpoint_insecure");
  e.accept(new FhirR4HttpOutboundAdapter.Endpoint("https://u:p@partner.example/fhir",TOKEN,null),"m35_fhir_endpoint_insecure");
  e.accept(new FhirR4HttpOutboundAdapter.Endpoint("https://partner.example/fhir"," ",null),"m35_fhir_endpoint_incomplete");
  assertEquals("m35_fhir_endpoint_insecure",assertThrows(IllegalStateException.class,()->new FhirR4HttpOutboundAdapter(
   Map.of("P",new FhirR4HttpOutboundAdapter.Endpoint("http://127.0.0.1:1/fhir",TOKEN,null)),src,false)).getMessage());
  assertEquals("m35_payload_source_required",assertThrows(IllegalStateException.class,()->new FhirR4HttpOutboundAdapter(
   Map.of("P",new FhirR4HttpOutboundAdapter.Endpoint("https://partner.example/fhir",TOKEN,null)),null,false)).getMessage());
 }
}
