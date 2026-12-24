package org.medicuria.nursing;

import java.sql.*;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.triage.api.ConsultationWorkReads;
import org.medicuria.longitudinal.api.ClinicalNoteWorkReads;
import org.medicuria.medication.api.MedicationOrderReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.imaging.api.ImagingOrderReads;
import org.medicuria.facility.api.BedWorkReads;
import org.medicuria.persistence.TenantScopedPatientJdbc;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * "My reports" totals: the signed-in clinician's OWN work in a period (2-doctor.html, Reports; 19 Dec 2026). Every count is bound to the
 * connection's actor (the verified bearer), never to a query field, so nobody reads another person's figures here; row level security still
 * scopes the tenant and facility. Read only, no new data, no migration: each figure is a read published by the owning module's api package and counts rows the clinical runtime already reads, by the column
 * that names who did the work. How each figure is counted is in {@link #FIGURES} and in the OpenAPI contract (clinical-my-work-totals).
 * Reading one's own totals needs no extra right (the same rule as V614 own activity).
 */
public final class MyWorkTotalsJdbc {
 /** The longest period one read may cover (a quarter plus a day for month ends). */
 public static final Duration MAX_PERIOD=Duration.ofDays(93);
 /** Figure key, SQL counting rows of the actor between [from,to). Binds: tenant, facility, actor, from, to. */
 static final Map<String,String> FIGURES;
 static {
  Map<String,String> m=new LinkedHashMap<>();
  m.put("patientsSeen",ConsultationWorkReads.PATIENTS_SEEN);
  m.put("consultationsSigned",ClinicalNoteWorkReads.CONSULTATIONS_SIGNED);
  m.put("prescriptions",MedicationOrderReads.PRESCRIPTIONS_BY_ACTOR);
  m.put("labRequests",LabOrderReads.LAB_REQUESTS_BY_ACTOR);
  m.put("imagingRequests",ImagingOrderReads.IMAGING_REQUESTS_BY_ACTOR);
  m.put("admissions",BedWorkReads.ADMISSIONS_BY_ACTOR);
  m.put("resultsReviewed",LabOrderReads.RESULTS_REVIEWED_BY_ACTOR);
  FIGURES=Collections.unmodifiableMap(m);
 }
 static final String AVERAGE_WAIT=ConsultationWorkReads.AVERAGE_WAIT;
 static final String SEEN_BY_DAY=ConsultationWorkReads.SEEN_BY_DAY;
 static final String TOP_DIAGNOSES=ClinicalNoteWorkReads.TOP_DIAGNOSES;

 private final TenantScopedPatientJdbc.Connections connections;
 public MyWorkTotalsJdbc(TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** A period the read accepts: both ends, from before to, at most {@link #MAX_PERIOD}; a valid IANA zone for the day breakdown. */
 public static ZoneId check(Instant from,Instant to,String zone){
  if(from==null||to==null||!from.isBefore(to)||Duration.between(from,to).compareTo(MAX_PERIOD)>0)throw new Refused("invalid_period");
  if(zone==null||!zone.matches("[A-Za-z][A-Za-z0-9_+/-]{0,63}"))throw new Refused("invalid_period");
  try{return ZoneId.of(zone);}catch(DateTimeException e){throw new Refused("invalid_period");}
 }

 /** The caller's own totals for one period, the patients seen by day in the given time zone, and the most frequent diagnoses. */
 public Map<String,Object> mine(TrustedAccessContext a,Instant from,Instant to,String zone){
  if(a==null||a.actorId()==null)throw new Refused("permission_denied");
  ZoneId z=check(from,to,zone);
  return NursingDb.tx(connections::open,c->{
   Map<String,Object> totals=new LinkedHashMap<>();
   for(var e:FIGURES.entrySet())totals.put(e.getKey(),one(c,e.getValue(),a,from,to));
   totals.put("averageWaitMinutes",one(c,AVERAGE_WAIT,a,from,to));
   // V1177: how many of the reviewed results were reviewed within the hospital's target, and the rules the report prints.
   Map<String,Object> rules=DoctorReportSettings.view(c,a);
   try(PreparedStatement s=c.prepareStatement(LabOrderReads.RESULTS_REVIEWED_ON_TIME_BY_ACTOR)){
    s.setQueryTimeout(5);bind(s,1,a,from,to);s.setInt(6,((Long)rules.get("reviewTargetMinutes")).intValue());
    try(ResultSet r=s.executeQuery()){r.next();totals.put("resultsReviewedOnTime",r.getLong(1));}
   }
   Map<String,Object> reportRules=new LinkedHashMap<>();
   for(String k:List.of("reviewTargetMinutes","criticalResultBy","overdueTaskBy","unsignedDocumentBy","openConsultationBy","incidentBy"))reportRules.put(k,rules.get(k));
   List<Map<String,Object>> days=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(SEEN_BY_DAY)){
    s.setQueryTimeout(5);s.setString(1,z.getId());bind(s,2,a,from,to);
    try(ResultSet r=s.executeQuery()){while(r.next())days.add(Map.of("date",r.getDate(1).toLocalDate().toString(),"patientsSeen",r.getLong(2)));}
   }
   List<Map<String,Object>> dx=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(TOP_DIAGNOSES)){
    s.setQueryTimeout(5);bind(s,1,a,from,to);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     // the name can be missing on an old diagnosis, so this is not an immutable map
     Map<String,Object> line=new LinkedHashMap<>();line.put("codeSystem",r.getString(1));line.put("code",r.getString(2));line.put("count",r.getLong(3));line.put("display",r.getString(4));dx.add(line);}}
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("from",from.toString());out.put("to",to.toString());out.put("zone",z.getId());
   out.put("totals",totals);out.put("seenByDay",days);out.put("topDiagnoses",dx);out.put("reportRules",reportRules);
   return out;
  });
 }
 private static void bind(PreparedStatement s,int i,TrustedAccessContext a,Instant from,Instant to) throws SQLException {
  s.setObject(i,a.tenantId());s.setObject(i+1,a.facilityId());s.setObject(i+2,a.actorId());s.setTimestamp(i+3,Timestamp.from(from));s.setTimestamp(i+4,Timestamp.from(to));
 }
 private static Long one(Connection c,String sql,TrustedAccessContext a,Instant from,Instant to) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);bind(s,1,a,from,to);
   try(ResultSet r=s.executeQuery()){if(!r.next())return 0L;long v=r.getLong(1);return r.wasNull()?null:v;}
  }
 }
}
