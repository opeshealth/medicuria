package org.medicuria.facility.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.NurseShiftAssignmentJdbc;

/**
 * M04 public read for other modules: who looks after a patient who is in a bed now, so a result reaches the ward as well as the doctor who asked for it.
 * The responsible doctor of the stay, and the nurses whose shift assignment covers the bed (or its whole ward) at this moment.
 * Runs on the caller's scoped connection (FORCE RLS applies) and also filters tenant and facility explicitly. Empty for a patient without a bed.
 */
public final class WardTeamReads {
 private WardTeamReads(){}
 public record Member(UUID staff,boolean nurse){}
 /** Most nurses told about one result: a longer list is a wrong shift plan, not a team. */
 private static final int MOST=12;
 /** The code of the bed the patient is in now, so a message can say which patient without a name. */
 public static Optional<String> bedOf(Connection c,UUID tenant,UUID facility,UUID patient)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT b.bed_code FROM bed_assignments a JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id"
   +" WHERE a.tenant_id=? AND a.facility_id=? AND a.patient_id=? AND a.released_at IS NULL ORDER BY a.assigned_at DESC LIMIT 1")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);
   try(ResultSet r=p.executeQuery()){return r.next()?Optional.of(r.getString(1)):Optional.empty();}
  }
 }
 /** Who answers for the patient's ward now, the doctor first. A person who is both doctor and nurse there is listed once. */
 public static List<Member> onDutyFor(Connection c,UUID tenant,UUID facility,UUID patient,Instant now)throws SQLException{
  Map<UUID,Member> out=new LinkedHashMap<>();
  try(PreparedStatement p=c.prepareStatement("SELECT DISTINCT i.responsible_clinician FROM bed_assignments a JOIN encounter_worklist_index i"
   +" ON i.tenant_id=a.tenant_id AND i.facility_id=a.facility_id AND i.patient_id=a.patient_id AND i.encounter_id=a.encounter_id"
   +" WHERE a.tenant_id=? AND a.facility_id=? AND a.patient_id=? AND a.released_at IS NULL AND i.responsible_clinician IS NOT NULL")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);
   try(ResultSet r=p.executeQuery()){while(r.next()){UUID doctor=r.getObject(1,UUID.class);out.put(doctor,new Member(doctor,false));}}
  }
  for(UUID nurse:NurseShiftAssignmentJdbc.onDutyFor(c,tenant,facility,patient,now,MOST))out.putIfAbsent(nurse,new Member(nurse,true));
  return List.copyOf(out.values());
 }
}
