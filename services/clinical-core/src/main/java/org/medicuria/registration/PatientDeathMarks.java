package org.medicuria.registration;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.registration.api.DeathMarks;
import org.medicuria.registration.api.RecordedDeaths;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01: the death mark of a patient (V1241). A death recorded in the hospital sets it in the database, in the same transaction. Here the person who may verify
 * identities marks a death that happened elsewhere, or takes a wrong mark back; both need a reason and add a revision, nothing is overwritten.
 */
final class PatientDeathMarks {
 private final PatientIdentityJdbc db;
 private final RecordedDeaths followers;
 PatientDeathMarks(RegistrationJdbc.Connections connections,RecordedDeaths followers){this.db=new PatientIdentityJdbc(connections);this.followers=Objects.requireNonNull(followers);}
 record Outcome(int revision,boolean deceased,boolean replayed){}

 /** The mark in force; without one only {@code deceased:false} and revision 0. */
 Map<String,Object> read(TrustedAccessContext a,UUID patient){
  PatientIdentityJdbc.need(a,"patient:read");
  return db.tx(c->{
   known(c,patient);
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("patientId",patient.toString());m.put("deceased",DeathMarks.deceased(c,a.tenantId(),patient));m.put("revision",0L);
   try(PreparedStatement s=c.prepareStatement("SELECT revision,source,reason,occurred_at,recorded_by,recorded_at FROM patient_death_marks WHERE tenant_id=? AND patient_id=? ORDER BY revision DESC LIMIT 1")){
    s.setQueryTimeout(5);PatientIdentityJdbc.bind(s,a.tenantId(),patient);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     m.put("revision",r.getLong(1));m.put("source",r.getString(2));m.put("reason",r.getString(3));m.put("occurredAt",r.getTimestamp(4).toInstant().toString());
     m.put("recordedBy",r.getString(5));m.put("recordedAt",r.getTimestamp(6).toInstant().toString());
    }}
   }
   return m;
  });
 }
 /** expectedRevision is the revision the person saw. occurredAt is only given with a death. */
 Outcome change(TrustedAccessContext a,UUID command,UUID patient,int expectedRevision,boolean deceased,String reason,Instant occurredAt,Instant now){
  PatientIdentityJdbc.need(a,"patient:identity-verify");
  if(command==null||patient==null||reason==null||reason.strip().length()<3||reason.strip().length()>500||reason.chars().anyMatch(ch->ch<32))throw new PatientIdentityJdbc.Refused("invalid_reason");
  if(!deceased&&occurredAt!=null||occurredAt!=null&&occurredAt.isAfter(now))throw new PatientIdentityJdbc.Refused("invalid_value");
  String why=reason.strip(),state=deceased?"DECEASED":"CORRECTED";
  Outcome done=db.tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended('patient-death|' || ?::text || '|' || ?::text, 0))")){
    s.setQueryTimeout(5);PatientIdentityJdbc.bind(s,a.tenantId().toString(),patient.toString());s.executeQuery().close();
   }
   known(c,patient);
   try(PreparedStatement s=c.prepareStatement("SELECT revision,state,reason,patient_id FROM patient_death_marks WHERE source='RECORDS' AND source_id=?")){
    s.setQueryTimeout(5);PatientIdentityJdbc.bind(s,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!state.equals(r.getString(2))||!why.equals(r.getString(3))||!patient.equals(r.getObject(4,UUID.class)))throw new PatientIdentityJdbc.Refused("command_id_reused");
     return new Outcome(r.getInt(1),deceased,true);}}
   }
   int last=0;String current="CORRECTED";
   try(PreparedStatement s=c.prepareStatement("SELECT revision,state FROM patient_death_marks WHERE tenant_id=? AND patient_id=? ORDER BY revision DESC LIMIT 1")){
    s.setQueryTimeout(5);PatientIdentityJdbc.bind(s,a.tenantId(),patient);
    try(ResultSet r=s.executeQuery()){if(r.next()){last=r.getInt(1);current=r.getString(2);}}
   }
   if(last!=expectedRevision||state.equals(current))throw new PatientIdentityJdbc.Refused("stale_revision");
   PatientIdentityJdbc.exec(c,"INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at) VALUES (?,?,?,?,?,'RECORDS',?,?,?,?,?)",
    a.tenantId(),a.facilityId(),patient,last+1,state,command,why,occurredAt==null?now:occurredAt,a.actorId(),now);
   // A mark stops the open medicine orders here, in this transaction. So does taking it back: an order still open then is from before the death (new ones are refused
   // while the mark is in force) and must not start again by itself. The doctor orders again.
   followers.stopOrders(c,a,command,patient,now);
   return new Outcome(last+1,deceased,false);
  });
  if(!done.replayed())followers.committed(a,patient);
  return done;
 }
 private static void known(Connection c,UUID patient)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_master_index WHERE patient_id=?")){
   s.setQueryTimeout(5);PatientIdentityJdbc.bind(s,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new PatientIdentityJdbc.Refused("not_found");}
  }
 }
}
