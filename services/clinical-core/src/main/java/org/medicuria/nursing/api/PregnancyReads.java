package org.medicuria.nursing.api;

import java.sql.*;
import java.time.LocalDate;
import java.util.UUID;

/**
 * M10 public read for other modules: what the maternity register of this hospital knows about a woman's latest pregnancy. Runs on the caller's scoped
 * connection inside its transaction (FORCE RLS applies). A pregnancy nobody registered is not here, so an empty answer never means "not pregnant".
 */
public final class PregnancyReads {
 private PregnancyReads(){}
 /** {@code bornOn} is the day of the last birth recorded for this pregnancy; null while none is recorded. {@code dueDate} is null while it is not known.
  * {@code ended}: staff closed it because it ended early or she gave birth elsewhere. Followed at another hospital is not an end: she may still be pregnant. */
 public record Latest(LocalDate dueDate,LocalDate bornOn,boolean ended){
  public Latest(LocalDate dueDate,LocalDate bornOn){this(dueDate,bornOn,false);}
 }
 /** True while a labour of this woman is open: started and neither delivered nor closed. */
 public static boolean inLabour(Connection c,UUID tenant,UUID facility,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id=? AND l.facility_id=? AND l.patient_id IN (SELECT patient_chart_records(?::uuid)) AND l.state='ACTIVE')")){
   s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,patient);
   try(ResultSet r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
  }
 }
 /** The latest registered pregnancy of the patient, or null. {@code zone} decides the calendar day of the birth. */
 public static Latest of(Connection c,UUID tenant,UUID facility,UUID patient,java.time.ZoneId zone) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT COALESCE((SELECT x.due_date FROM maternity_pregnancy_background x WHERE x.tenant_id=p.tenant_id AND x.facility_id=p.facility_id AND x.pregnancy_id=p.pregnancy_id"
   +" AND x.due_date IS NOT NULL ORDER BY x.version DESC LIMIT 1),p.due_date),"
   +"(SELECT max(COALESCE((SELECT k.born_at FROM maternity_birth_corrections k WHERE k.tenant_id=b.tenant_id AND k.facility_id=b.facility_id AND k.birth_id=b.birth_id ORDER BY k.corrected_at DESC LIMIT 1),b.born_at))"
   +" FROM maternity_births b JOIN maternity_labours l ON l.tenant_id=b.tenant_id AND l.facility_id=b.facility_id AND l.labour_id=b.labour_id"
   +" WHERE l.tenant_id=p.tenant_id AND l.facility_id=p.facility_id AND l.pregnancy_id=p.pregnancy_id)"
   +",EXISTS (SELECT 1 FROM maternity_pregnancy_closures e WHERE e.tenant_id=p.tenant_id AND e.facility_id=p.facility_id AND e.pregnancy_id=p.pregnancy_id AND e.reason IN ('PREGNANCY_ENDED_EARLY','BORN_ELSEWHERE'))"
   +" FROM maternity_pregnancies p WHERE p.tenant_id=? AND p.facility_id=? AND p.patient_id IN (SELECT patient_chart_records(?::uuid))"
   // One opened by mistake says nothing; the one before it counts.
   +" AND NOT EXISTS (SELECT 1 FROM maternity_pregnancy_closures m WHERE m.tenant_id=p.tenant_id AND m.facility_id=p.facility_id AND m.pregnancy_id=p.pregnancy_id AND m.reason='OPENED_IN_ERROR')"
   +" ORDER BY p.registered_at DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,patient);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    Timestamp born=r.getTimestamp(2);
    return new Latest(r.getObject(1,LocalDate.class),born==null?null:born.toInstant().atZone(zone).toLocalDate(),r.getBoolean(3));
   }
  }
 }
}
