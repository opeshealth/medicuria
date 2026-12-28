package org.medicuria.facility.api;

import java.sql.*;
import java.time.Instant;
import java.util.UUID;

/**
 * M04 public read for other modules: the hospital stay of one visit. Runs on the caller's scoped connection inside its transaction
 * (FORCE RLS applies) and also filters tenant and facility explicitly.
 */
public final class StayReads {
 private StayReads(){}
 /** A visit whose outcome is confirmed or whose death is recorded, or that had a bed, holds none now and is closed. {@code o} is the alias of a row with tenant_id, facility_id and encounter_id. */
 public static String ended(String o){
  String same="x.tenant_id="+o+".tenant_id AND x.facility_id="+o+".facility_id AND x.encounter_id="+o+".encounter_id";
  return "(NOT EXISTS (SELECT 1 FROM bed_assignments x WHERE "+same+" AND x.released_at IS NULL) AND ("
   +"EXISTS (SELECT 1 FROM encounter_outcomes x WHERE "+same+" AND x.status='CONFIRMED' AND x.outcome<>'ADMISSION_CANCELLED') "
   +"OR EXISTS (SELECT 1 FROM death_confirmations x WHERE "+same+") "
   +"OR (EXISTS (SELECT 1 FROM bed_assignments x WHERE "+same+") AND EXISTS (SELECT 1 FROM encounter_worklist_index x WHERE "+same+" AND x.stage='DISCHARGED'))))";
 }
 /** The patient of this visit is in a bed now. */
 public static String inBed(String o){
  return "EXISTS (SELECT 1 FROM bed_assignments x WHERE x.tenant_id="+o+".tenant_id AND x.facility_id="+o+".facility_id AND x.encounter_id="+o+".encounter_id AND x.released_at IS NULL)";
 }
 /** An admission was asked for this visit and no bed was given yet (one assigned in error does not count). */
 public static String waitingForBed(String o){
  String same="x.tenant_id="+o+".tenant_id AND x.facility_id="+o+".facility_id AND x.encounter_id="+o+".encounter_id";
  return "(EXISTS (SELECT 1 FROM admission_request_details x WHERE "+same+") AND NOT EXISTS (SELECT 1 FROM bed_assignments x WHERE "+same+" AND x.release_reason<>'ASSIGNED_IN_ERROR'))";
 }
 /** stage of the visit as the worklist shows it (null when the visit is not listed) and whether a bed is held now. */
 public record Now(boolean inBed,String stage){}
 public static Now now(Connection c,UUID tenant,UUID facility,UUID encounter)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id=? AND b.facility_id=? AND b.encounter_id=? AND b.released_at IS NULL),"
   +"(SELECT i.stage FROM encounter_worklist_index i WHERE i.tenant_id=? AND i.facility_id=? AND i.encounter_id=?)")){
   p.setQueryTimeout(5);int n=0;for(int k=0;k<2;k++){p.setObject(++n,tenant);p.setObject(++n,facility);p.setObject(++n,encounter);}
   try(ResultSet r=p.executeQuery()){r.next();return new Now(r.getBoolean(1),r.getString(2));}
  }
 }
 /**
  * The patient's visit in progress that was touched at or after {@code since}, the most recent first; null when there is none. Asked when a woman
  * is admitted in labour, to continue her visit instead of opening a second one.
  */
 public static UUID visitInProgress(Connection c,UUID tenant,UUID facility,UUID patient,Instant since)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT i.encounter_id FROM encounter_worklist_index i WHERE i.tenant_id=? AND i.facility_id=? AND i.patient_id=? AND i.stage='ACTIVE' AND i.updated_at>=? "
   +"ORDER BY i.updated_at DESC,i.encounter_id LIMIT 1")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);p.setTimestamp(4,Timestamp.from(since));
   try(ResultSet r=p.executeQuery()){return r.next()?r.getObject(1,UUID.class):null;}
  }
 }
 /**
  * Until when this visit was a stay: {@link Instant#MAX} while a bed is held, else the end of the last stay or the recorded time of death,
  * null when there was neither. A closed visit still takes what was observed before that moment.
  */
 public static Instant until(Connection c,UUID tenant,UUID facility,UUID encounter)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id=? AND b.facility_id=? AND b.encounter_id=? AND b.released_at IS NULL),"
   +"GREATEST((SELECT max(b.released_at) FROM bed_assignments b WHERE b.tenant_id=? AND b.facility_id=? AND b.encounter_id=? AND b.release_reason<>'ASSIGNED_IN_ERROR'),"
   +"(SELECT max(d.confirmed_at) FROM death_confirmations d WHERE d.tenant_id=? AND d.facility_id=? AND d.encounter_id=?))")){
   p.setQueryTimeout(5);int n=0;for(int k=0;k<3;k++){p.setObject(++n,tenant);p.setObject(++n,facility);p.setObject(++n,encounter);}
   try(ResultSet r=p.executeQuery()){r.next();if(r.getBoolean(1))return Instant.MAX;Timestamp t=r.getTimestamp(2);return t==null?null:t.toInstant();}
  }
 }
}
