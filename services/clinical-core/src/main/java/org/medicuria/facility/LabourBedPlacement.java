package org.medicuria.facility;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.medicuria.facility.api.LabourBed;
import org.medicuria.facility.api.PatientBedReads;
import org.medicuria.security.TrustedAccessContext;

/** {@link LabourBed} over the bed authority: the ordinary placement, on the connection of the maternity register. */
public final class LabourBedPlacement implements LabourBed {
 private final BedOccupancyJdbc beds;
 public LabourBedPlacement(GatedPlacementGuard guard){
  // Never opens a connection of its own: the placement belongs to the transaction of the labour.
  this.beds=new BedOccupancyJdbc(()->{throw new SQLException("the labour's transaction only","42501");},Objects.requireNonNull(guard).forLabour());
 }
 @Override public boolean inBed(Connection c,TrustedAccessContext a,UUID patient)throws SQLException{
  return !PatientBedReads.current(c,a.tenantId(),a.facilityId(),List.of(patient)).isEmpty();
 }
 @Override public UUID take(Connection c,TrustedAccessContext a,UUID command,UUID bed,UUID encounter,UUID patient,Instant now)throws SQLException{
  try{return beds.placeWithin(c,a,command,bed,encounter,patient,now).assignmentId();}
  catch(BedOccupancyJdbc.Refused refused){throw new Refused(refused.code());}
 }
}
