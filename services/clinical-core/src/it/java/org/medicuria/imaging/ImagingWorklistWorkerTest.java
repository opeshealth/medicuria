package org.medicuria.imaging;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M12: the background retry acts as the configured service identity, per listed facility, with imaging:schedule only. No database. */
final class ImagingWorklistWorkerTest {
 private final UUID tenant=UUID.randomUUID(),actor=UUID.randomUUID(),f1=UUID.randomUUID(),f2=UUID.randomUUID();

 @Test void eachRoundRetriesEveryListedFacilityAsTheServiceIdentity(){
  List<TrustedAccessContext> seen=new ArrayList<>();
  var w=ImagingWorklistWorker.configured(Map.of("MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID",actor.toString(),"MEDICURIA_M12_WORKLIST_WORKER_FACILITIES",f1+", "+f2)::get,tenant,a->{
   seen.add(a);if(a.facilityId().equals(f1))throw new ImagingRefusal("worklist_unavailable");return Map.of("confirmed",3);},new ArrayList<>());
  assertEquals(3,w.runOnce(),"a facility whose server is down does not stop the others");
  assertEquals(List.of(f1,f2),seen.stream().map(TrustedAccessContext::facilityId).toList());
  for(var a:seen){assertEquals(actor,a.actorId());assertEquals(tenant,a.tenantId());assertEquals(Set.of("imaging:schedule"),a.capabilities());assertTrue(a.permittedPatientIds().isEmpty());}
 }
 @Test void withoutAServiceIdentityThereIsNoWorkerAndAHalfSettingIsReported(){
  List<String> warnings=new ArrayList<>();
  assertNull(ImagingWorklistWorker.configured(Map.<String,String>of()::get,tenant,a->Map.of(),warnings));assertTrue(warnings.isEmpty());
  assertNull(ImagingWorklistWorker.configured(Map.of("MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID",actor.toString())::get,tenant,a->Map.of(),warnings));
  assertNull(ImagingWorklistWorker.configured(Map.of("MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID","nobody","MEDICURIA_M12_WORKLIST_WORKER_FACILITIES",f1.toString())::get,tenant,a->Map.of(),warnings));
  assertNull(ImagingWorklistWorker.configured(Map.of("MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID",actor.toString(),"MEDICURIA_M12_WORKLIST_WORKER_FACILITIES",f1+","+f1)::get,tenant,a->Map.of(),warnings));
  assertEquals(3,warnings.size());
 }
}
