package org.medicuria.operations.domain;

import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Retiring an asset needs evidence, a method and a second person; also the steps of a facility request. Needs no
 * database.
 */
final class M23FacilitiesDisposalTest {
 private static final UUID A=UUID.fromString("11111111-1111-4111-8111-111111111111");
 private static final UUID B=UUID.fromString("22222222-2222-4222-8222-222222222222");
 private static final UUID CELL=UUID.fromString("33333333-3333-4333-8333-333333333333");
 private static final UUID FAC=UUID.fromString("44444444-4444-4444-8444-444444444444");
 private static OperationWorkflow.Actor actor(UUID id,String...caps){return new OperationWorkflow.Actor(id,CELL,FAC,Set.of(caps));}
 private static final OperationWorkflow.TrustedEvidence NONE=OperationWorkflow.TrustedEvidence.none();

 private static OperationWorkflow.Item activeAsset(){
  var i=OperationWorkflow.create("M23","ASSET",UUID.randomUUID(),actor(A,"m23:create"),
   Map.of("title","Infusion pump","serial","BIO-77","locationRef","ward-2","inspectionRef","INSP-77"));
  i=OperationWorkflow.advance(i,"COMMISSION",1,actor(B,"m23:commission"),new OperationWorkflow.TrustedEvidence(Set.of("biomed_inspection")),Map.of()).item();
  return OperationWorkflow.advance(i,"ACTIVATE",2,actor(B,"m23:activate"),NONE,Map.of()).item();
 }
 @Test void retirementNeedsDisposalEvidenceMethodAndSecondPerson(){
  var asset=activeAsset();
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(asset,"RETIRE",3,actor(B,"m23:retire"),NONE,Map.of()));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(asset,"RETIRE",3,actor(B,"m23:retire"),NONE,Map.of("disposalRef","DISP-1")));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(asset,"RETIRE",3,actor(B,"m23:retire"),NONE,Map.of("disposalRef","DISP-1","disposalMethod","bury it")));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(asset,"RETIRE",3,actor(A,"m23:retire"),NONE,Map.of("disposalRef","DISP-1","disposalMethod","SCRAP")));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(asset,"RETIRE",3,actor(B,"m23:activate"),NONE,Map.of("disposalRef","DISP-1","disposalMethod","SCRAP")));
  var retired=OperationWorkflow.advance(asset,"RETIRE",3,actor(B,"m23:retire"),NONE,Map.of("disposalRef","DISP-1","disposalMethod","SCRAP")).item();
  assertEquals("RETIRED",retired.status());
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(retired,"ACTIVATE",4,actor(B,"m23:activate"),NONE,Map.of()));
 }
 @Test void facilityRequestLifecycleAndGuards(){
  var r=OperationWorkflow.create("M23","FACILITY_REQUEST",UUID.randomUUID(),actor(A,"m23:create"),
   Map.of("title","Leaking ceiling ward 3","description","Water on floor"));
  assertEquals("FACILITY_REQUESTED",r.status());
  var req=r;
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(req,"TRIAGE_REQUEST",1,actor(B,"m23:maintenance"),NONE,Map.of()));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(req,"TRIAGE_REQUEST",1,actor(B,"m23:maintenance"),NONE,Map.of("requestCategory","by magic","locationRef","ward-3")));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(req,"TRIAGE_REQUEST",1,actor(B,"m23:create"),NONE,Map.of("requestCategory","PLUMBING","locationRef","ward-3")));
  r=OperationWorkflow.advance(r,"TRIAGE_REQUEST",1,actor(B,"m23:maintenance"),NONE,Map.of("requestCategory","PLUMBING","locationRef","ward-3")).item();
  var triaged=r;
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(triaged,"RESOLVE_REQUEST",2,actor(B,"m23:maintenance"),NONE,Map.of()));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(triaged,"ASSIGN_REQUEST",2,actor(B,"m23:maintenance"),NONE,Map.of()));
  r=OperationWorkflow.advance(r,"ASSIGN_REQUEST",2,actor(B,"m23:maintenance"),NONE,Map.of("technicianRef",UUID.randomUUID().toString())).item();
  r=OperationWorkflow.advance(r,"RESOLVE_REQUEST",3,actor(B,"m23:maintenance"),NONE,Map.of()).item();
  var resolved=r;
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(resolved,"CLOSE_REQUEST",4,actor(A,"m23:maintenance"),NONE,Map.of()),"requester cannot self-close");
  r=OperationWorkflow.advance(r,"CLOSE_REQUEST",4,actor(B,"m23:maintenance"),NONE,Map.of()).item();
  assertEquals("FACILITY_CLOSED",r.status());
  var closed=r;
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(closed,"REOPEN_REQUEST",5,actor(B,"m23:maintenance"),NONE,Map.of()));
 }
 @Test void facilityRequestCrossScopeAndStaleVersionDenied(){
  var r=OperationWorkflow.create("M23","FACILITY_REQUEST",UUID.randomUUID(),actor(A,"m23:create"),Map.of("title","Broken door"));
  var other=new OperationWorkflow.Actor(B,UUID.randomUUID(),FAC,Set.of("m23:maintenance"));
  var fields=Map.<String,Object>of("requestCategory","STRUCTURAL","locationRef","ward-1");
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(r,"TRIAGE_REQUEST",1,other,NONE,fields));
  assertThrows(WorkflowViolation.class,()->OperationWorkflow.advance(r,"TRIAGE_REQUEST",7,actor(B,"m23:maintenance"),NONE,fields));
 }
}
