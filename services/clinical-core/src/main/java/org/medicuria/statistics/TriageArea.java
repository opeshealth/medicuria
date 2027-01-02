package org.medicuria.statistics;

import java.sql.*;
import org.medicuria.triage.api.EmergencyArrivalReads;
import java.util.*;

/**
 * Triage and emergency. Emergency registrations come from the emergency intake link (V036), emergency visits and their wait from the consultation
 * queue (V421). The triage case itself is encrypted and its event log is readable one patient at a time (R035); this area never reads that log.
 * Triage step counts come only from public.m03_triage_statistics_counts (V453, EXECUTE in R453), which returns counts for the bound tenant and
 * facility and no row. Where that function is not installed or not granted, the step counts are reported as not captured (RESTRICTED_SOURCE)
 * instead of as zero. Aggregates only: no patient, case or entry identifier and no text typed by staff.
 */
public final class TriageArea implements StatArea {
 private static final String COUNTS_FN="public.m03_triage_statistics_counts(timestamp with time zone,timestamp with time zone)";
 /** {indicator key, triage operation, English, French}. Cases are counted once per step, however often the step was repeated. */
 private static final String[][] STEPS={
  {"triage.arrivals","ARRIVAL","Triage arrivals (triage cases opened)","Arrivées au triage (dossiers de triage ouverts)"},
  {"triage.assessments_started","ASSESSMENT_BEGIN","Triage cases with an assessment started","Dossiers de triage dont l’évaluation a commencé"},
  {"triage.assessments_completed","ASSESSMENT_ATTEST","Triage cases with a signed assessment","Dossiers de triage dont l’évaluation est signée"},
  {"triage.priority_decisions","CLINICIAN_PRIORITY_SET","Triage cases given a clinician priority","Dossiers de triage ayant reçu une priorité clinique"},
  {"triage.cases_closed","TRIAGE_CLOSED","Triage cases closed","Dossiers de triage clôturés"}};
 /**
  * People whose death was confirmed in the period on an encounter that had an emergency visit in the consultation queue and was never placed in a bed.
  * Two binds: period start and end. The link is the encounter itself; nothing is inferred from another encounter of the patient.
  */
 static final String EMERGENCY_DEATHS="SELECT count(DISTINCT o.patient_id) FROM "+MortalityArea.DEATHS+" o WHERE o.outcome='DECEASED' AND o.status='CONFIRMED' AND o.confirmed_at>=? AND o.confirmed_at<? AND NOT"
  +MortalityArea.bed("o")+"AND EXISTS (SELECT 1 FROM consultation_queue_entries q WHERE q.tenant_id=o.tenant_id AND q.facility_id=o.facility_id AND q.encounter_id=o.encounter_id AND q.emergency UNION ALL SELECT 1 WHERE o.encounter_id IS NULL)";

 public String key(){return "triage";}

 public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult r=new StatResult("triage",p);
  r.indicator("triage.emergency_registrations","Emergency registrations","Enregistrements en urgence","COUNT","VISITS");
  r.indicator("triage.emergency_queue_entries","Emergency visits queued at a consultation point","Visites urgentes mises en file d’attente à un point de consultation","COUNT","VISITS");
  r.indicator("triage.emergency_consultations_started","Emergency consultations started","Consultations urgentes commencées","COUNT","VISITS");
  OutpatientArea.waitIndicators(r,"triage.emergency_wait","emergency visits, queue to clinician","visites urgentes, de la mise en file au clinicien");

  emergencyRegistrations(c,p,r);
  OutpatientArea.visits(c,p,r,"triage.emergency_queue_entries","queued_at","q.emergency",false);
  OutpatientArea.visits(c,p,r,"triage.emergency_consultations_started","started_at","q.emergency AND q.started_at IS NOT NULL",false);
  OutpatientArea.waits(c,p,r,"triage.emergency_wait","q.emergency");
  steps(c,p,r);
  priorities(c,p,r);
  long unlinked=emergencyOutcomes(c,p,r);

  // The priority of a case that was never sent to a consultation point, and the stage of a case, are inside the encrypted triage case only.
  r.notCaptured("triage.acuity_of_cases_not_queued","Acuity level of triage cases never sent to a consultation point","Niveau de gravité des dossiers de triage jamais orientés vers un point de consultation","RESTRICTED_SOURCE");
  r.notCaptured("triage.awaiting_triage_assessment","Patients who have arrived and are waiting for the triage assessment","Patients arrivés en attente de l’évaluation de triage","RESTRICTED_SOURCE");
  // Confirmed as brought in dead by the emergency department: the same people as mortality.brought_in_dead, never among the deaths.
  r.indicator("triage.dead_on_arrival","People brought in dead (not counted as deaths of the hospital)","Personnes arrivées décédées (non comptées comme décès de l’hôpital)","COUNT","PEOPLE");
  r.count("triage.dead_on_arrival",Map.of(),OutpatientArea.scalar(c,"SELECT count(*) FROM "+MortalityArea.BROUGHT_IN_DEAD+" o WHERE o.confirmed_at>=? AND o.confirmed_at<?",p.start(),p.endExclusive()));
  // Neither the arrival modes nor the encounter outcomes have a value for a referral.
  r.notCaptured("triage.referred_from_emergency","Patients referred to another facility from the emergency unit","Patients référés vers un autre établissement depuis les urgences","NO_SOURCE_FIELD");

  r.quality("triage.emergency_completed_without_start","Emergency consultations completed with no recorded start time","Consultations urgentes terminées sans heure de début enregistrée",
   OutpatientArea.scalar(c,"SELECT count(*) FROM consultation_queue_entries q WHERE q.ended_at>=? AND q.ended_at<? AND q.emergency AND q.state='COMPLETED' AND q.started_at IS NULL",p.start(),p.endExclusive()));
  r.quality("triage.emergency_registration_never_queued","Emergency registrations with no visit queued at any consultation point","Enregistrements en urgence sans visite mise en file à un point de consultation",
   OutpatientArea.scalar(c,"SELECT count(*) FROM m03_emergency_intakes i WHERE i.created_at>=? AND i.created_at<? AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries q"
    +" WHERE q.tenant_id=i.tenant_id AND q.facility_id=i.facility_id AND q.patient_id=i.patient_id)",p.start(),p.endExclusive()));
  r.quality("triage.emergency_visits_without_encounter_link","Emergency visits with no link to an encounter (their admission or death cannot be known)","Visites urgentes sans lien avec un épisode de soins (leur hospitalisation ou leur décès ne peut pas être connu)",unlinked);
  return r;
 }

 /**
  * Triage cases sent to a consultation point in the period, by the clinician priority copied to the queue entry (the facility's own acuity label code);
  * "unknown" when the case was queued without a priority. A case queued at two points is one case, with the priority of its latest entry that has one.
  * Also the triaged patients waiting for the clinician right now (at the cutoff), whatever the period.
  */
 private static void priorities(Connection c,StatPeriod p,StatResult r)throws SQLException{
  r.indicator("triage.queued_cases_by_priority","Triage cases sent to a consultation point, by clinician priority","Dossiers de triage orientés vers un point de consultation, par priorité clinique","COUNT","VISITS");
  r.indicator("triage.waiting_for_clinician_now","Triaged patients waiting for the clinician now (at the cutoff)","Patients triés en attente du clinicien actuellement (à l’heure de lecture)","COUNT","VISITS");
  long total=0;Map<String,Long> priority=new TreeMap<>();
  try(PreparedStatement s=c.prepareStatement("SELECT x.pr,count(*) FROM (SELECT DISTINCT ON (q.triage_case_id) COALESCE(q.priority_code,'unknown') AS pr FROM consultation_queue_entries q"
    +" WHERE q.triage_case_id IS NOT NULL AND q.queued_at>=? AND q.queued_at<? ORDER BY q.triage_case_id,(q.priority_code IS NULL),q.queued_at DESC,q.entry_id) x GROUP BY 1")){
   s.setQueryTimeout(OutpatientArea.TIMEOUT);OutpatientArea.bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){while(q.next()){long n=q.getLong(2);total+=n;priority.put(q.getString(1),n);}}
  }
  OutpatientArea.emit(r,"triage.queued_cases_by_priority",total,Map.of("priority",priority));
  r.count("triage.waiting_for_clinician_now",Map.of(),
   OutpatientArea.scalar(c,"SELECT count(*) FROM consultation_queue_entries q WHERE q.triage_case_id IS NOT NULL AND q.state IN ('WAITING','CALLED')"));
 }

 /**
  * What became of emergency visits, from the encounter linked to the queue entry: visits queued in the period whose encounter was placed in a bed
  * (admitted), and people who died on an emergency visit without being admitted. Returns the number of emergency visits of the period with no linked
  * encounter, for which neither can be known.
  */
 private static long emergencyOutcomes(Connection c,StatPeriod p,StatResult r)throws SQLException{
  r.indicator("triage.emergency_visits_admitted","Emergency visits whose encounter was admitted to a bed","Visites urgentes dont l’épisode de soins a conduit à une hospitalisation","COUNT","VISITS");
  r.indicator("triage.deaths_on_emergency_visits","Deaths confirmed on an emergency visit that was never admitted to a bed","Décès confirmés lors d’une visite urgente sans hospitalisation","COUNT","PEOPLE");
  long admitted=0,unlinked=0;
  try(PreparedStatement s=c.prepareStatement("SELECT count(*) FILTER (WHERE x.admitted),count(*) FILTER (WHERE x.unlinked) FROM (SELECT (q.encounter_id IS NOT NULL AND"+MortalityArea.bed("q")+") AS admitted,"
    +"(q.encounter_id IS NULL) AS unlinked FROM consultation_queue_entries q WHERE q.queued_at>=? AND q.queued_at<? AND q.emergency AND NOT "+OutpatientArea.redirected("q")+") x")){
   s.setQueryTimeout(OutpatientArea.TIMEOUT);OutpatientArea.bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){if(q.next()){admitted=q.getLong(1);unlinked=q.getLong(2);}}
  }
  r.count("triage.emergency_visits_admitted",Map.of(),admitted);
  r.count("triage.deaths_on_emergency_visits",Map.of(),OutpatientArea.scalar(c,EMERGENCY_DEATHS,p.start(),p.endExclusive()));
  return unlinked;
 }

 /** One intake row per emergency registration: total, by arrival mode (a coded value, as category), by sex and by age at the registration date. */
 private static void emergencyRegistrations(Connection c,StatPeriod p,StatResult r)throws SQLException{
  String sql="SELECT x.mode,x.sex,"+StatDims.ageBandSql("x.dob","x.est","x.ev")+",count(*) FROM ("
   +"SELECT i.arrival_mode AS mode,d.administrative_sex AS sex,d.date_of_birth AS dob,d.estimated_age_years AS est,(i.created_at AT TIME ZONE ?)::date AS ev"
   +" FROM m03_emergency_intakes i LEFT JOIN patient_registration_demographics d ON d.tenant_id=i.tenant_id AND d.patient_id=i.patient_id"
   +" WHERE i.created_at>=? AND i.created_at<?"
   // V841: emergency arrivals of patients already on file (EMERGENCY_KNOWN) are emergency registrations too.
   +" UNION ALL SELECT k.arrival_mode,d.administrative_sex,d.date_of_birth,d.estimated_age_years,(k.recorded_at AT TIME ZONE ?)::date"
   +" FROM "+EmergencyArrivalReads.KNOWN_ARRIVALS+" k LEFT JOIN patient_registration_demographics d ON d.tenant_id=k.tenant_id AND d.patient_id=k.patient_id"
   +" WHERE k.recorded_at>=? AND k.recorded_at<?) x GROUP BY 1,2,3";
  long total=0,noSex=0;Map<String,Long> mode=new TreeMap<>(),sex=new TreeMap<>(),band=new TreeMap<>();
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(OutpatientArea.TIMEOUT);OutpatientArea.bind(s,p.zone().getId(),p.start(),p.endExclusive(),p.zone().getId(),p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){
    while(q.next()){
     long n=q.getLong(4);total+=n;
     mode.merge(q.getString(1),n,Long::sum);noSex+=OutpatientArea.sexRow(sex,q.getString(2),n);band.merge(OutpatientArea.band(q.getString(3)),n,Long::sum);
    }
   }
  }
  // The monthly activity report reads the patients who came with a referral: none is a real zero, not a missing figure.
  mode.putIfAbsent("REFERRAL",0L);
  Map<String,Map<String,Long>> by=new LinkedHashMap<>();
  by.put("category",mode);by.put("sex",sex);by.put("ageBand",band);
  OutpatientArea.emit(r,"triage.emergency_registrations",total,by);
  // An emergency patient may be registered before the sex is known: those intakes are counted here until it is recorded.
  OutpatientArea.sexNotRecorded(r,"triage.emergency_registrations",noSex);
 }

 /** Triage step counts through the counts-only function, or not captured when this role may not call it. The check runs first so a refusal never aborts the transaction. */
 private static void steps(Connection c,StatPeriod p,StatResult r)throws SQLException{
  boolean callable;
  try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(has_function_privilege(to_regprocedure(?),'EXECUTE'),false)")){
   s.setQueryTimeout(OutpatientArea.TIMEOUT);s.setString(1,COUNTS_FN);
   try(ResultSet q=s.executeQuery()){callable=q.next()&&q.getBoolean(1);}
  }
  if(!callable){
   for(String[] step:STEPS)r.notCaptured(step[0],step[2],step[3],"RESTRICTED_SOURCE");
   return;
  }
  Map<String,Long> cases=new HashMap<>();
  try(PreparedStatement s=c.prepareStatement("SELECT operation,cases FROM public.m03_triage_statistics_counts(?::timestamptz,?::timestamptz)")){
   s.setQueryTimeout(OutpatientArea.TIMEOUT);OutpatientArea.bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){while(q.next())cases.put(q.getString(1),q.getLong(2));}
  }
  for(String[] step:STEPS){
   r.indicator(step[0],step[2],step[3],"COUNT","VISITS");
   r.count(step[0],Map.of(),cases.getOrDefault(step[1],0L));
  }
 }
}
