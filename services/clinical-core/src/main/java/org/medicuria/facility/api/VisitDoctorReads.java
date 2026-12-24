package org.medicuria.facility.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M04 public read for other modules: the doctor who is responsible for a visit now, also without a bed and after the bed was freed. After an accepted
 * handover that is another person than the one who ordered a test. Runs on the caller's scoped connection (FORCE RLS applies) and filters tenant and facility.
 */
public final class VisitDoctorReads {
 private VisitDoctorReads(){}
 /** Empty while nobody is named for the visit, or for a visit this facility does not hold. */
 public static Optional<UUID> responsible(Connection c,UUID tenant,UUID facility,UUID encounter)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT responsible_clinician FROM encounter_worklist_index WHERE tenant_id=? AND facility_id=? AND encounter_id=?")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,encounter);
   try(ResultSet r=p.executeQuery()){return r.next()?Optional.ofNullable(r.getObject(1,UUID.class)):Optional.empty();}
  }
 }
 /** The responsible doctor of the visit, then the ward of a patient who is in a bed ({@link WardTeamReads}); each person once. */
 public static List<WardTeamReads.Member> withWard(Connection c,UUID tenant,UUID facility,UUID patient,UUID encounter,Instant now)throws SQLException{
  Map<UUID,WardTeamReads.Member> out=new LinkedHashMap<>();
  if(encounter!=null)responsible(c,tenant,facility,encounter).ifPresent(d->out.put(d,new WardTeamReads.Member(d,false)));
  for(var m:WardTeamReads.onDutyFor(c,tenant,facility,patient,now))out.putIfAbsent(m.staff(),m);
  return List.copyOf(out.values());
 }
}
