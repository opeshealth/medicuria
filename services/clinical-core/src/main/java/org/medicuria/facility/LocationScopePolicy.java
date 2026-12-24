package org.medicuria.facility;
import org.medicuria.security.TrustedAccessContext;
import java.util.*;
/**
 * Does a place of the hospital belong to the caller's own hospital? A pure check over the records it is given; it grants no right by itself. The running
 * service does not call it: only its unit test does.
 */
public final class LocationScopePolicy {
 public record Department(UUID tenant,UUID facility,UUID id,boolean active) {
  public Department {Objects.requireNonNull(tenant);Objects.requireNonNull(facility);Objects.requireNonNull(id);}
 }
 public record Location(UUID tenant,UUID facility,UUID department,UUID id,boolean active) {
  public Location {Objects.requireNonNull(tenant);Objects.requireNonNull(facility);Objects.requireNonNull(department);Objects.requireNonNull(id);}
 }
 public static boolean permits(TrustedAccessContext caller,FacilityDirectory directory,UUID expectedCell,
                 Department department,Location location){
  if(caller==null||directory==null||expectedCell==null||department==null||location==null)return false;
  return directory.permitsActiveFacility(caller,expectedCell) && department.active() && location.active()
   && caller.tenantId().equals(department.tenant()) && caller.tenantId().equals(location.tenant())
   && caller.facilityId().equals(department.facility()) && caller.facilityId().equals(location.facility())
   && department.id().equals(location.department());
 }
}
