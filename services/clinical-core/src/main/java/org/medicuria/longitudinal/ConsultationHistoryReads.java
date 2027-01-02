package org.medicuria.longitudinal;

import java.sql.*;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.triage.api.ConsultationWorkReads;

/**
 * M05 reads behind the clinician's Consultations page: the paged history of their own consultations, one row per patient, and the diagnoses of a set of
 * visits (also used by the signed-today list). A consultation is a visit with a note this clinician signed, the same meaning as the weekly count of
 * {@link ConsultationSummaryHttpHandler}. Runs on the caller's scoped connection, for patients in their care scope only.
 * The diagnosis needs diagnosis:read and the reason needs triage:read, as on the routes that own them: without the permission the field is null.
 */
final class ConsultationHistoryReads {
 private ConsultationHistoryReads(){}
 /** The most patients one search may name. */
 static final int MAX_PATIENTS=50;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
 private static final Pattern QUERY=Pattern.compile("^page=(0|[1-9][0-9]{0,3})&size=([1-9][0-9]?|100)(?:&patients=("+U+"(?:,"+U+"){0,"+(MAX_PATIENTS-1)+"}))?$");
 /** The caller's signed visits; a note later marked as entered in error is not a consultation. Binds: tenant, facility, signer, patients. */
 private static String mine(Set<UUID> patients){return "FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND signer_id=? AND signed_at IS NOT NULL AND status IS DISTINCT FROM 'ENTERED_IN_ERROR' AND "+org.medicuria.registration.api.PatientScopeSql.permitted("note_signature_worklist_index.patient_id",patients);}

 /** What was asked: the page, its size and, when a name was searched, the patients it matched (null: every patient). */
 record Request(int page,int size,Set<UUID> patients){}
 /** The request in the query, the defaults for no query, or null when it is malformed. */
 static Request parse(String rawQuery){
  if(rawQuery==null)return new Request(0,25,null);
  var m=QUERY.matcher(rawQuery);
  if(!m.matches())return null;
  Set<UUID> only=null;
  if(m.group(3)!=null){only=new LinkedHashSet<>();for(String id:m.group(3).split(","))only.add(UUID.fromString(id));}
  return new Request(Integer.parseInt(m.group(1)),Integer.parseInt(m.group(2)),only);
 }

 private record Row(UUID patient,long count,java.time.Instant last,UUID encounter){}
 /** One page as JSON, latest consultation first; the total is the number of patients, so the page can always say how many there are. */
 static String page(Connection c,TrustedAccessContext a,Request q)throws SQLException{
  Set<UUID> scope=a.permittedPatientIds();
  if(q.patients()!=null){scope=new LinkedHashSet<>(q.patients());scope.retainAll(a.permittedPatientIds());}
  Array patients=org.medicuria.registration.api.PatientScopeSql.listed(c,scope);
  long total;
  try(PreparedStatement p=c.prepareStatement("SELECT count(DISTINCT patient_id) "+mine(scope))){
   bind(p,a,patients);
   try(ResultSet r=p.executeQuery()){r.next();total=r.getLong(1);}
  }
  var rows=new ArrayList<Row>();
  try(PreparedStatement p=c.prepareStatement("WITH mine AS (SELECT patient_id,encounter_id,max(signed_at) AS signed_at "+mine(scope)+" GROUP BY patient_id,encounter_id) "
    +"SELECT patient_id,count(*),max(signed_at),(array_agg(encounter_id ORDER BY signed_at DESC,encounter_id))[1] FROM mine GROUP BY patient_id ORDER BY max(signed_at) DESC,patient_id LIMIT ? OFFSET ?")){
   bind(p,a,patients);p.setInt(5,q.size());p.setLong(6,(long)q.page()*q.size());
   try(ResultSet r=p.executeQuery()){while(r.next())rows.add(new Row(r.getObject(1,UUID.class),r.getLong(2),r.getTimestamp(3).toInstant(),r.getObject(4,UUID.class)));}
  }
  var visits=rows.stream().map(Row::encounter).toList();
  var reasons=reasons(c,a,visits,rows.stream().map(Row::patient).toList());
  var diagnoses=diagnoses(c,a,visits);
  var items=new StringBuilder();
  for(Row r:rows){
   if(!items.isEmpty())items.append(',');
   items.append("{\"patientId\":\"").append(r.patient()).append("\",\"consultations\":").append(r.count()).append(",\"lastEncounterId\":\"").append(r.encounter())
     .append("\",\"lastSignedAt\":\"").append(r.last()).append("\",\"lastReason\":").append(ConsultationSummaryHttpHandler.json(reasons.get(r.encounter())))
     .append(",\"lastDiagnoses\":").append(diagnoses==null?"null":diagnoses.getOrDefault(r.encounter(),"[]")).append('}');
  }
  return "{\"items\":["+items+"],\"page\":"+q.page()+",\"size\":"+q.size()+",\"total\":"+total+"}";
 }
 private static void bind(PreparedStatement p,TrustedAccessContext a,Array patients)throws SQLException{
  p.setQueryTimeout(10);p.setObject(1,a.tenantId());p.setObject(2,a.facilityId());p.setObject(3,a.actorId());p.setArray(4,patients);
 }

 /** Why the patient came, by visit, from the consultation queue through M03's public read. Empty without triage:read. */
 private static Map<UUID,String> reasons(Connection c,TrustedAccessContext a,Collection<UUID> visits,Collection<UUID> patients)throws SQLException{
  var out=new HashMap<UUID,String>();
  if(visits.isEmpty()||!a.capabilities().contains("triage:read"))return out;
  try(PreparedStatement p=c.prepareStatement(ConsultationWorkReads.REASONS_BY_VISIT)){
   p.setQueryTimeout(10);p.setObject(1,a.tenantId());p.setObject(2,a.facilityId());p.setArray(3,c.createArrayOf("uuid",patients.toArray()));p.setArray(4,c.createArrayOf("uuid",visits.toArray()));
   try(ResultSet r=p.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getString(2));}
  }
  return out;
 }

 /**
  * The live diagnoses of each visit as a JSON array of {display, certainty}, the primary one first; a diagnosis that was ruled out is not one.
  * The certainty goes with the name so that a suspected diagnosis is never shown as a confirmed one. Null when the caller may not read diagnoses.
  */
 static Map<UUID,String> diagnoses(Connection c,TrustedAccessContext a,Collection<UUID> visits)throws SQLException{
  if(!a.capabilities().contains("diagnosis:read"))return null;
  var found=new HashMap<UUID,StringBuilder>();
  if(!visits.isEmpty())try(PreparedStatement p=c.prepareStatement("SELECT encounter_id,display,certainty FROM encounter_diagnoses WHERE tenant_id=? AND facility_id=? AND encounter_id=ANY(?) AND status='ACTIVE' AND certainty<>'RULED_OUT' "
    +"ORDER BY encounter_id,(diagnosis_role='PRIMARY') DESC,recorded_at,diagnosis_id")){
   p.setQueryTimeout(10);p.setObject(1,a.tenantId());p.setObject(2,a.facilityId());p.setArray(3,c.createArrayOf("uuid",visits.toArray()));
   try(ResultSet r=p.executeQuery()){while(r.next()){
    var b=found.computeIfAbsent(r.getObject(1,UUID.class),k->new StringBuilder());
    b.append(b.isEmpty()?"":",").append("{\"display\":").append(ConsultationSummaryHttpHandler.json(r.getString(2))).append(",\"certainty\":\"").append(r.getString(3)).append("\"}");
   }}
  }
  var out=new HashMap<UUID,String>();
  found.forEach((k,v)->out.put(k,"["+v+"]"));
  return out;
 }
}
