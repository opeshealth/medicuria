package org.medicuria.facility;
import org.medicuria.security.TrustedAccessContext;
import java.util.*;
/**
 * May this process serve the signed-in person's hospital? The binding comes from the server's own records, never from the request. The running service
 * does not call it: only a database integration test does.
 */
public final class FacilityAdmissionFence {
 private FacilityAdmissionFence(){}
 /** True only for an active hospital of the same cell, tenant and facility, at the revision the server expects. */
 public static boolean mayServe(TrustedAccessContext actor,FacilityBinding actual,UUID currentCell,long expectedRevision){
  return actor!=null&&actual!=null&&currentCell!=null&&expectedRevision>0
   &&currentCell.equals(actual.cellId())&&actor.tenantId().equals(actual.tenantId())
   &&actor.facilityId().equals(actual.facilityId())&&actual.revision()==expectedRevision
   &&"ACTIVE".equals(actual.status());
 }
}
