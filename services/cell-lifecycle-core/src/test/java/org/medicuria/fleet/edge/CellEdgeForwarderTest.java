package org.medicuria.fleet.edge;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.fleet.domain.Domain;
import org.medicuria.fleet.domain.GatewayRouteAdmission;
import org.medicuria.fleet.domain.RoutingDecisionGate;

/**
 * The edge forwards a request only to the installation of the caller's own hospital, after the last check just before
 * sending. Needs no database.
 */
final class CellEdgeForwarderTest {
 private static final String KEY="m39-test-only-routing-key-very-long-example-0000";
 private static final String ROUTE="hospital-one.example";
 private static final Instant NOW=Instant.parse("2026-11-07T20:00:00Z");
 private static final Clock CLOCK=Clock.fixed(NOW,ZoneOffset.UTC);
 private static final UUID A=UUID.fromString("00000000-0000-4000-8000-000000000011");
 private static final UUID B=UUID.fromString("00000000-0000-4000-8000-000000000022");
 private static final UUID FACILITY=UUID.fromString("00000000-0000-4000-8000-000000000090");
 private final AtomicReference<UUID> signedCell=new AtomicReference<>(A);
 private final AtomicReference<UUID> fencedCell=new AtomicReference<>(A);
 private final AtomicReference<Long> signedEpoch=new AtomicReference<>(5L);
 private final AtomicReference<Long> fencedEpoch=new AtomicReference<>(5L);
 private final AtomicInteger liveReads=new AtomicInteger();
 private final AtomicInteger forwardCalls=new AtomicInteger();
 private final AtomicReference<URI> sentUri=new AtomicReference<>();
 private final AtomicReference<Map<String,String>> sentHeaders=new AtomicReference<>();
 private volatile boolean snapChangesAfterTwo=false;
 private volatile boolean unavailable=false;

 private RoutingDecisionGate.Envelope signed(String route) {
  var d=new Domain.Decision(route,signedCell.get(),signedEpoch.get(),9,
   NOW.minusSeconds(2),NOW.plusSeconds(58));
  return new RoutingDecisionGate.Envelope(route,signedCell.get(),signedEpoch.get(),9,
   d.issuedAt(),d.expiresAt(),Domain.sign(KEY,d));
 }
 private GatewayRouteAdmission.CurrentRoute directory(String route) throws Exception {
  if(unavailable)throw new IllegalStateException("synthetic management plane down");
  int count=liveReads.incrementAndGet();
  long epoch=snapChangesAfterTwo && count>=3 ? fencedEpoch.get()+1 : fencedEpoch.get();
  return new GatewayRouteAdmission.CurrentRoute(
   route,fencedCell.get(),epoch,9,"ACTIVE","HEALTHY",NOW.minusSeconds(2));
 }
 private CellEdgeForwarder gateway(){
  GatewayRouteAdmission.Directory dir=this::directory;
  GatewayRouteAdmission gate=new GatewayRouteAdmission(KEY,CLOCK,this::signed,dir,
   id->id.equals(A)?URI.create("https://a.cell.svc.cluster.local:8443/"):
    id.equals(B)?URI.create("https://b.cell.svc.cluster.local:8443/"):null,
   ".svc.cluster.local");
  return new CellEdgeForwarder(gate,dir,(uri,method,headers,body)->{
   forwardCalls.incrementAndGet();
   sentUri.set(uri);
   sentHeaders.set(headers);
   return new CellEdgeForwarder.EdgeResponse(200,"application/json","{}".getBytes());
  },CLOCK);
 }
 private Jwt jwt(UUID cell,String route){
  return Jwt.withTokenValue("synthetic.jwt.only-not-cryptographically-verified")
   .header("alg","RS256").subject("00000000-0000-4000-8000-000000000077")
   .issuedAt(NOW.minusSeconds(20)).expiresAt(NOW.plusSeconds(120))
   .claim("medicuria_cell",cell.toString())
   .claim("medicuria_facility",FACILITY.toString())
   .claim("medicuria_route_key",route)
   .claim("medicuria_permissions",List.of("clinical:read"))
   .claim("medicuria_grant_expires",NOW.plusSeconds(120).getEpochSecond())
   .build();
 }
 private CellEdgeForwarder.EdgeRequest request(Jwt token){
  return new CellEdgeForwarder.EdgeRequest(ROUTE,"GET",
   "/api/v1/clinical/encounters/123","page=1",Map.of(
    "accept","application/json","x-medicuria-cell-id",B.toString(),
    "host","attacker.invalid","authorization","Bearer wrong"),new byte[0],token);
 }
 private static void denied(String code,Runnable block){
  var e=assertThrows(CellEdgeForwarder.Denied.class,block::run);
  assertEquals(code,e.getMessage());
 }

 @Test void verifiedRouteAndLiveThirdFenceForwardOnlyToTrustedHospital(){
  var result=gateway().forward(request(jwt(A,ROUTE)));
  assertEquals(200,result.status());
  assertEquals(1,forwardCalls.get());
  assertTrue(liveReads.get()>=3);
  assertEquals("a.cell.svc.cluster.local",sentUri.get().getHost());
  assertEquals("/api/v1/clinical/encounters/123",sentUri.get().getRawPath());
  assertEquals("page=1",sentUri.get().getRawQuery());
  assertEquals(A.toString(),sentHeaders.get().get("X-Medicuria-Cell-Id"));
  assertEquals("5",sentHeaders.get().get("X-Medicuria-Route-Epoch"));
  assertFalse(sentHeaders.get().containsKey("host"));
  assertFalse(sentHeaders.get().containsKey("x-medicuria-cell-id"));
  assertEquals("Bearer synthetic.jwt.only-not-cryptographically-verified",
   sentHeaders.get().get("Authorization"));
 }
 @Test void switchedPhysicalCellRequiresNewJwtBoundToCorrectHospital(){
  var gate=gateway();
  gate.forward(request(jwt(A,ROUTE)));
  signedCell.set(B);fencedCell.set(B);signedEpoch.set(6L);fencedEpoch.set(6L);
  denied("clinical_cell_scope_denied",()->gate.forward(request(jwt(A,ROUTE))));
  var result=gate.forward(request(jwt(B,ROUTE)));
  assertEquals(200,result.status());
  assertEquals("b.cell.svc.cluster.local",sentUri.get().getHost());
 }
 @Test void refusesTokenForDifferentHospitalEvenIfSameCell(){
  denied("clinical_cell_scope_denied",
   ()->gateway().forward(request(jwt(A,"hospital-two.example"))));
  assertEquals(0,forwardCalls.get());
 }
 @Test void rejectsMissingIdentityBeforeControlPlaneOrUpstream(){
  denied("verified_identity_required",()->gateway().forward(request(null)));
  assertEquals(0,liveReads.get());assertEquals(0,forwardCalls.get());
 }
 @Test void rejectsInvalidPathAndMethodBeforeAnyControlPlaneCall(){
  var g=gateway();Jwt auth=jwt(A,ROUTE);
  for(String bad:new String[]{"/api/v1/a/../b","/api/v1/a//b",
    "/api/v1/a%2fb","/etc/passwd","https://host","/api/v1/"}) {
   var request=new CellEdgeForwarder.EdgeRequest(ROUTE,"GET",bad,null,
    Map.of(),new byte[0],auth);
   denied("invalid_edge_request",()->g.forward(request));
  }
  var request=new CellEdgeForwarder.EdgeRequest(ROUTE,"TRACE",
   "/api/v1/clinical/encounters/123",null,Map.of(),new byte[0],auth);
  denied("invalid_edge_request",()->g.forward(request));
  assertEquals(0,liveReads.get());assertEquals(0,forwardCalls.get());
 }
 @Test void refusesBadQueriesAndOverlargeBody(){
  var g=gateway();Jwt auth=jwt(A,ROUTE);
  for(String query:new String[]{"x=%0D%0Aevil","a=ok#bad", "x="+ "x".repeat(4097)}){
   denied("invalid_edge_request",()->g.forward(new CellEdgeForwarder.EdgeRequest(
    ROUTE,"GET","/api/v1/a",query,Map.of(),new byte[0],auth)));
  }
  denied("invalid_edge_request",()->g.forward(new CellEdgeForwarder.EdgeRequest(
   ROUTE,"POST","/api/v1/a",null,Map.of(),new byte[CellEdgeForwarder.MAX_REQUEST_BYTES+1],auth)));
  assertEquals(0,forwardCalls.get());
 }
 @Test void rejectsStaleDirectorySwitchAfterSignedAdmissionBeforeDispatch(){
  snapChangesAfterTwo=true;
  denied("routing_fence_changed",()->gateway().forward(request(jwt(A,ROUTE))));
  assertEquals(0,forwardCalls.get());
 }
 @Test void refusesDifferentCellTargetEvenWithSignedEnvelope(){
  fencedCell.set(B);
  var e=assertThrows(CellEdgeForwarder.Denied.class,
   ()->gateway().forward(request(jwt(A,ROUTE))));
  assertTrue(e.getMessage().startsWith("edge_admission") ||
   e.getMessage().equals("routing_target_mismatch"));
  assertEquals(0,forwardCalls.get());
 }
 @Test void managementOutageDoesNotFallbackToPriorTarget(){
  var g=gateway();g.forward(request(jwt(A,ROUTE)));
  unavailable=true;
  denied("edge_admission_or_upstream_unavailable",
   ()->g.forward(request(jwt(A,ROUTE))));
  assertEquals(1,forwardCalls.get());
 }
 @Test void deniesClientForgedContentTypeAndUnexpectedBody(){
  var g=gateway();Jwt auth=jwt(A,ROUTE);
  denied("invalid_edge_header",()->g.forward(new CellEdgeForwarder.EdgeRequest(
    ROUTE,"POST","/api/v1/a",null,Map.of("content-type","text/plain"),
    "{}".getBytes(),auth)));
  denied("edge_content_type_required",()->g.forward(new CellEdgeForwarder.EdgeRequest(
    ROUTE,"POST","/api/v1/a",null,Map.of(),"{}".getBytes(),auth)));
 }
 @Test void rejectsRedirectAndNonJsonResponsesFromUpstream(){
  GatewayRouteAdmission.Directory dir=this::directory;
  var gate=new GatewayRouteAdmission(KEY,CLOCK,this::signed,dir,
   id->URI.create("https://a.cell.svc.cluster.local/"),".svc.cluster.local");
  var bad=new CellEdgeForwarder(gate,dir,(uri,method,headers,body)->
   new CellEdgeForwarder.EdgeResponse(302,"application/json","{}".getBytes()),CLOCK);
  denied("untrusted_edge_response",()->bad.forward(request(jwt(A,ROUTE))));
  var badType=new CellEdgeForwarder(gate,dir,(uri,method,headers,body)->
   new CellEdgeForwarder.EdgeResponse(200,"text/html","<html>".getBytes()),CLOCK);
  denied("untrusted_edge_response",()->badType.forward(request(jwt(A,ROUTE))));
 }
 @Test void routeGrantMustHaveIndependentUnexpiredWorkforceAuthority(){
  Jwt missing=Jwt.withTokenValue("synthetic")
   .header("alg","RS256").subject("test")
   .issuedAt(NOW.minusSeconds(30)).expiresAt(NOW.plusSeconds(120))
   .claim("medicuria_cell",A.toString())
   .claim("medicuria_facility",FACILITY.toString())
   .claim("medicuria_route_key",ROUTE)
   .claim("medicuria_permissions",List.of("clinical:read")).build();
  denied("clinical_workforce_grant_denied",()->gateway().forward(request(missing)));
 }
 @Test void productionSecretFilesFailClosedWhenMissing(){
  assertThrows(IllegalStateException.class,
   ()->EdgeGatewayApp.protectedFile("/nonexistent/private/edge-token",8192));
  assertThrows(IllegalStateException.class,
   ()->EdgeGatewayApp.protectedFile("relative-file",8192));
 }
}
