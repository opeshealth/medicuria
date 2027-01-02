package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.imaging.api.ImagingOrderReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.triage.api.ConsultationWorkReads;

/**
 * M05: how far each of the clinician's own consultations in progress has got (notes, tests sent, results in, diagnosis, signed), for the whole list in
 * one read. The Consultations page used to ask three services for every row. Yes or no only: no text of a note, an order or a diagnosis leaves here.
 *
 * A step keeps the permission of the read it replaces and is null (not read) without it: the notes need the same access evidence for the patient as the
 * visit's own note index, the orders lab:read or lab:order and imaging:read or imaging:request, the diagnosis diagnosis:read. Patients outside the
 * caller's care scope are not read at all, and every statement runs on the caller's scoped connection (FORCE RLS applies).
 */
final class ConsultationProgressReads {
 private ConsultationProgressReads(){}
 /** The most open visits answered at once; a clinician has a handful. */
 static final int MAX_VISITS=200;
 /** How many access checks one list waits for at the same time. */
 private static final int EVIDENCE_PARALLEL=8;
 private record Visit(UUID patient,UUID encounter){}
 private record Count(long all,long verified){}
 private static final String NOTES="SELECT encounter_id,bool_or(status IN ('SIGNED','AMENDED')) FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND encounter_id=ANY(?) AND status IS DISTINCT FROM 'ENTERED_IN_ERROR' GROUP BY encounter_id";
 private static final String DIAGNOSES="SELECT encounter_id,true FROM encounter_diagnoses WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND encounter_id=ANY(?) AND status='ACTIVE' AND certainty<>'RULED_OUT' GROUP BY encounter_id";

 /** The progress of the caller's own open visits. A caller without patients gets an empty list. */
 static String list(ConsultationSummaryHttpHandler.Connections connections,TrustedAccessContext a,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Instant now)throws SQLException{
  var visits=new ArrayList<Visit>();
  if(!a.permittedPatientIds().isEmpty())try(Connection c=connections.open(a)){
   try(PreparedStatement p=c.prepareStatement(ConsultationWorkReads.ownOpenVisits(a.permittedPatientIds()))){
    p.setQueryTimeout(10);p.setObject(1,a.tenantId());p.setObject(2,a.facilityId());p.setObject(3,a.actorId());p.setArray(4,org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()));p.setInt(5,MAX_VISITS);
    try(ResultSet r=p.executeQuery()){while(r.next())visits.add(new Visit(r.getObject(1,UUID.class),r.getObject(2,UUID.class)));}
   }
   c.rollback();
  }
  if(visits.isEmpty())return "{\"items\":[]}";
  // Asked before the second connection is taken, so no database connection waits for the consent service.
  Set<UUID> readable=covered(a,evidence,visits,now);
  boolean lab=any(a,"lab:read","lab:order"),imaging=any(a,"imaging:read","imaging:request"),diagnosis=any(a,"diagnosis:read");
  Map<UUID,Boolean> notes,diagnoses=Map.of();Map<UUID,Count> tests=Map.of(),scans=Map.of();
  try(Connection c=connections.open(a)){
   notes=flags(c,a,NOTES,visits.stream().filter(v->readable.contains(v.patient())).toList());
   if(diagnosis)diagnoses=flags(c,a,DIAGNOSES,visits);
   if(lab)tests=counts(c,a,LabOrderReads.ORDERS_BY_VISIT,visits);
   if(imaging)scans=counts(c,a,ImagingOrderReads.REQUESTS_BY_VISIT,visits);
   c.rollback();
  }
  var items=new StringJoiner(",","{\"items\":[","]}");
  for(Visit v:visits){
   boolean open=readable.contains(v.patient());
   Count t=tests.getOrDefault(v.encounter(),new Count(0,0)),s=scans.getOrDefault(v.encounter(),new Count(0,0));
   long all=t.all()+s.all();
   // With one kind of order unread, "none sent" and "all results in" cannot be said.
   boolean whole=lab&&imaging;
   Boolean sent=all>0?Boolean.TRUE:whole?Boolean.FALSE:null;
   Boolean results=t.verified()+s.verified()<all?Boolean.FALSE:whole?Boolean.valueOf(all>0):null;
   items.add("{\"patientId\":\""+v.patient()+"\",\"encounterId\":\""+v.encounter()+"\",\"notes\":"+(open?(Object)notes.containsKey(v.encounter()):null)+",\"sent\":"+sent+",\"results\":"+results
     +",\"diagnosis\":"+(diagnosis?(Object)diagnoses.containsKey(v.encounter()):null)+",\"signed\":"+(open?(Object)Boolean.TRUE.equals(notes.get(v.encounter())):null)+"}");
  }
  return items.toString();
 }
 private static boolean any(TrustedAccessContext a,String... caps){for(String c:caps)if(a.capabilities().contains(c))return true;return false;}

 /** The patients whose notes this caller may read now: the check the visit's note index makes, asked for the list together. No evidence source means none. */
 private static Set<UUID> covered(TrustedAccessContext a,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,List<Visit> visits,Instant now){
  var out=new HashSet<UUID>();
  if(evidence==null)return out;
  var slots=new Semaphore(EVIDENCE_PARALLEL);
  var answers=new LinkedHashMap<UUID,Future<Boolean>>();
  try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
   for(Visit v:visits)answers.computeIfAbsent(v.patient(),patient->pool.submit(()->{
    slots.acquire();
    try{var proof=evidence.resolve(a,patient,"note.read",now);return proof!=null&&proof.isPresent();}finally{slots.release();}
   }));
   for(var e:answers.entrySet()){
    try{if(e.getValue().get())out.add(e.getKey());}
    catch(ExecutionException failed){throw new IllegalStateException("evidence unavailable",failed);}
    catch(InterruptedException stopped){Thread.currentThread().interrupt();throw new IllegalStateException("evidence unavailable",stopped);}
   }
  }
  return out;
 }
 private static PreparedStatement bound(Connection c,TrustedAccessContext a,String sql,List<Visit> visits)throws SQLException{
  PreparedStatement p=c.prepareStatement(sql);
  p.setQueryTimeout(10);p.setObject(1,a.tenantId());p.setObject(2,a.facilityId());
  p.setArray(3,c.createArrayOf("uuid",visits.stream().map(Visit::patient).distinct().toArray()));p.setArray(4,c.createArrayOf("uuid",visits.stream().map(Visit::encounter).toArray()));
  return p;
 }
 private static Map<UUID,Boolean> flags(Connection c,TrustedAccessContext a,String sql,List<Visit> visits)throws SQLException{
  var out=new HashMap<UUID,Boolean>();
  if(!visits.isEmpty())try(PreparedStatement p=bound(c,a,sql,visits);ResultSet r=p.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getBoolean(2));}
  return out;
 }
 private static Map<UUID,Count> counts(Connection c,TrustedAccessContext a,String sql,List<Visit> visits)throws SQLException{
  var out=new HashMap<UUID,Count>();
  try(PreparedStatement p=bound(c,a,sql,visits);ResultSet r=p.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),new Count(r.getLong(2),r.getLong(3)));}
  return out;
 }
}
