package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.persistence.RecordReadAudit;
import org.medicuria.persistence.RestrictedRecords;
import org.medicuria.security.TrustedAccessContext;

/**
 * What the hospital's former system held about a patient (V1697). Reading only. Each kind is opened by the right that opens the same kind of record of
 * Medicuria, only for a patient in the caller's care, and the reading is written to the read audit in its own transaction, which also asks the reason for a
 * record the privacy officer marked.
 */
public final class FormerRecords {
 private FormerRecords(){}
 /** The right that opens a kind, and the kind of reading in the audit log. */
 public enum Kind {
  VISIT("encounter.read","chart:read"),ADMISSION("encounter.read","chart:read"),PROCEDURE("encounter.read","chart:read"),
  NOTE("note.read","note:read"),DIAGNOSIS("diagnosis:read","diagnosis:read"),VITALS("observation.read","observation:read"),
  PRESCRIPTION("medication:read","medication:read"),DISPENSING("medication:read","medication:read"),TREATMENT("medication:read","medication:read"),
  LABORATORY("lab:read","lab_result:read"),IMAGING("imaging:read","imaging_report:read"),BIRTH("maternity:read","chart:read"),
  RELATIVE("patient:read","patient:read"),PROFILE("patient:read","patient:read");
  public final String right,reading;
  Kind(String right,String reading){this.right=right;this.reading=reading;}
 }
 /** The laboratory's register is for whoever works for the whole laboratory, as its own lists are. */
 public static final String LABORATORY_WIDE="lab:facility";
 public static final int PAGE=50;
 /** Where a page ends: the time and id of its last record. */
 public record Cursor(Instant at,UUID id){}
 public record Row(UUID id,UUID patient,Kind kind,Instant at,String title,String state,String visit,String fieldsJson,String linesJson){}
 public record Page(List<Row> rows,Cursor next){}

 static boolean inCare(TrustedAccessContext a,UUID patient){return a.permittedPatientIds().contains(patient);}

 /** How many records of each kind there are, for the kinds the caller may read. Numbers only; a mark on the record is respected here too. */
 public static Map<Kind,Long> counts(Connection c,TrustedAccessContext a,UUID patient,Set<Kind> open)throws SQLException{
  Map<Kind,Long> out=new EnumMap<>(Kind.class);
  if(open.isEmpty())return out;
  try(PreparedStatement s=c.prepareStatement("SELECT kind,count(*) FROM former_clinical_records WHERE tenant_id=? AND facility_id=? AND patient_id IN (SELECT patient_chart_records(?)) AND kind=ANY(?) GROUP BY kind")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,patient);s.setArray(4,c.createArrayOf("text",open.stream().map(Enum::name).toArray()));
   try(ResultSet r=s.executeQuery()){while(r.next())out.put(Kind.valueOf(r.getString(1)),r.getLong(2));}
  }
  if(!out.isEmpty())RecordReadAudit.write(c,a,patient,"patient:read");
  return out;
 }
 /** One page of one kind of one patient, newest first. A record merged into this one counts (V1236). */
 public static Page ofPatient(Connection c,TrustedAccessContext a,UUID patient,Kind kind,Cursor after)throws SQLException{
  Page page=read(c,"patient_id IN (SELECT patient_chart_records(?)) AND kind=?",after,a,patient,kind.name());
  if(!page.rows().isEmpty())RecordReadAudit.write(c,a,patient,kind.reading);
  return page;
 }
 /** One page of the laboratory's register between two moments, newest first. Every patient in it is written to the read audit. */
 public static Page laboratory(Connection c,TrustedAccessContext a,Instant from,Instant before,Cursor after)throws SQLException{
  Page page=read(c,"kind='LABORATORY' AND occurred_at>=? AND occurred_at<?",after,a,Timestamp.from(from),Timestamp.from(before));
  Set<UUID> patients=new LinkedHashSet<>();for(Row r:page.rows())patients.add(r.patient());
  RestrictedRecords.withoutAsking(()->{
   try{for(UUID p:patients)RecordReadAudit.write(c,a,p,Kind.LABORATORY.reading);return null;}catch(SQLException e){throw new IllegalStateException(e);}
  });
  return page;
 }
 private static Page read(Connection c,String which,Cursor after,TrustedAccessContext a,Object... values)throws SQLException{
  List<Row> rows=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT record_id,patient_id,kind,occurred_at,title,state,visit_ref,fields::text,lines::text FROM former_clinical_records WHERE tenant_id=? AND facility_id=? AND "+which
    +(after==null?"":" AND (occurred_at,record_id)<(?,?)")+" ORDER BY occurred_at DESC,record_id DESC LIMIT "+(PAGE+1))){
   s.setQueryTimeout(10);int i=1;s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());
   for(Object v:values)s.setObject(i++,v);
   if(after!=null){s.setTimestamp(i++,Timestamp.from(after.at()));s.setObject(i,after.id());}
   try(ResultSet r=s.executeQuery()){while(r.next())rows.add(new Row(r.getObject(1,UUID.class),r.getObject(2,UUID.class),Kind.valueOf(r.getString(3)),r.getTimestamp(4).toInstant(),
    r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getString(9)));}
  }
  if(rows.size()<=PAGE)return new Page(List.copyOf(rows),null);
  Row last=rows.get(PAGE-1);
  return new Page(List.copyOf(rows.subList(0,PAGE)),new Cursor(last.at(),last.id()));
 }
}
