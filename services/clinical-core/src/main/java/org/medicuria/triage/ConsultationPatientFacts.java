package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * What a doctor's consultation queue and patient summary show about a patient from the M01 registry (owner flow 2026-12-09, steps 4-5).
 * The connections are scoped to the actor's tenant and facility (RLS); the caller (ConsultationHttpHandler.list, ConsultationPatientSummaryHttpHandler)
 * has already decided which patients the actor may see. Nothing here is sent unless that caller puts it in its answer.
 *  - basics: age in whole years (and whether the age is an estimate) and administrative sex, for the queue rows;
 *  - demographics: the registered identity of one patient, read in one transaction with its consultation audit row.
 */
public final class ConsultationPatientFacts {
 /** Age and sex for a queue row. ageYears is null when the registry holds neither a birth date nor an estimated age. */
 public record Basics(UUID patient,Integer ageYears,boolean ageEstimated,String administrativeSex,/** Whole months, only under two years with a known birth date. */ Integer ageMonths){}
 /** Whole months between a birth date and today, for a child under two years; null for everybody else. */
 static Integer months(LocalDate born,LocalDate today){
  if(born==null||today==null||born.isAfter(today))return null;
  long n=Period.between(born,today).toTotalMonths();return n<24?(int)n:null;
 }

 private final BedOccupancyJdbc.Connections connections;private final ZoneId zone;
 /** {@code zone}: the facility's time zone, for the age on today's date. */
 public ConsultationPatientFacts(BedOccupancyJdbc.Connections connections,ZoneId zone){
  this.connections=Objects.requireNonNull(connections);this.zone=Objects.requireNonNull(zone);
 }

 /** The hospital's time zone, so a caller can tell where "today" starts. */
 public ZoneId zone(){return zone;}

 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }

 /** Whole years between a birth date and today; null for a missing or future date. */
 static Integer age(LocalDate born,LocalDate today){
  if(born==null||today==null||born.isAfter(today))return null;
  return Period.between(born,today).getYears();
 }

 /**
  * The registered name of one patient, for the ticket of someone who came for an appointment (V1157). Empty when the registry holds none. The caller
  * has already checked the patient scope and the consent or legal basis, and the arrival it is copied to is audited.
  */
 public Optional<String> registeredName(UUID patient){
  return tx(c->SafetySql.query(c,"SELECT legal_name FROM patient_registration_demographics WHERE patient_id=?",r->r.getString(1),patient)
   .stream().filter(n->n!=null&&!n.isBlank()).findFirst());
 }

 /** Age and sex of each listed patient that the registry knows. Patients the registry does not return are left out. */
 public Map<UUID,Basics> basics(Collection<UUID> patients,Instant now){
  if(patients==null||patients.isEmpty())return Map.of();
  LocalDate today=now.atZone(zone).toLocalDate();
  return tx(c->{
   Map<UUID,Basics> out=new HashMap<>();
   Array ids=c.createArrayOf("uuid",new LinkedHashSet<>(patients).toArray(UUID[]::new));
   try(var s=c.prepareStatement("SELECT patient_id,date_of_birth,estimated_age_years,administrative_sex FROM patient_registration_demographics WHERE patient_id=ANY(?)")){
    s.setQueryTimeout(5);s.setArray(1,ids);
    try(var r=s.executeQuery()){
     while(r.next()){
      var born=r.getDate(2);int estimate=r.getInt(3);boolean noEstimate=r.wasNull();
      Integer years=born!=null?age(born.toLocalDate(),today):noEstimate?null:estimate;
      out.put(r.getObject(1,UUID.class),new Basics(r.getObject(1,UUID.class),years,born==null&&!noEstimate,r.getString(4),born==null?null:months(born.toLocalDate(),today)));
     }
    }
   }finally{ids.free();}
   return out;
  });
 }

 /** The latest queue entry of a visit, in any state (a finished consultation still shows its patient). */
 public Optional<ConsultationJdbc.Entry> latestForEncounter(ConsultationJdbc db,UUID encounterId){
  if(encounterId==null)return Optional.empty();
  UUID entry=tx(c->SafetySql.one(c,"SELECT entry_id FROM consultation_queue_entries WHERE encounter_id=? ORDER BY queued_at DESC,entry_id DESC LIMIT 1",r->r.getObject(1,UUID.class),encounterId).orElse(null));
  return entry==null?Optional.empty():Optional.of(db.find(entry));
 }

 /**
  * The registered identity of one patient, and the consultation audit row of this read, in one transaction: no audit, no answer.
  * Empty when the registry has no such patient in this facility.
  */
 public Optional<Map<String,Object>> demographics(TrustedAccessContext a,UUID entryId,UUID patient,Instant now){
  LocalDate today=now.atZone(zone).toLocalDate();
  return tx(c->{
   var row=SafetySql.one(c,"SELECT m.identity_status,d.legal_name,d.date_of_birth,d.estimated_age_years,d.birth_information_status,d.preferred_language,d.administrative_sex "
     +"FROM patient_master_index m LEFT JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id WHERE m.patient_id=?",r->{
    Map<String,Object> m=new LinkedHashMap<>();
    var born=r.getDate(3);int estimate=r.getInt(4);boolean noEstimate=r.wasNull();
    m.put("identityStatus",r.getString(1));m.put("legalName",r.getString(2));m.put("dateOfBirth",born==null?null:born.toLocalDate().toString());
    m.put("ageYears",born!=null?age(born.toLocalDate(),today):noEstimate?null:estimate);m.put("ageEstimated",born==null&&!noEstimate);
    if(born!=null&&months(born.toLocalDate(),today)!=null)m.put("ageMonths",months(born.toLocalDate(),today));
    m.put("birthInformation",r.getString(5));m.put("language",r.getString(6));m.put("administrativeSex",r.getString(7));
    return m;
   },patient);
   if(row.isEmpty())return Optional.<Map<String,Object>>empty();
   SafetySql.exec(c,"INSERT INTO consultation_audit (tenant_id,facility_id,audit_id,subject_id,patient_id,action,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),entryId,patient,"queue.patient_summary_viewed",a.actorId(),null,now);
   return row;
  });
 }
}
