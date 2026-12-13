package org.medicuria.statistics;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Outpatient attendance and consultations, from the registration audit (V005), the registered demographics (V005, V211) and the consultation
 * queue (V421). Aggregates only: no patient, entry or encounter identifier, no name and no text typed by staff is ever selected into a result.
 * A VISIT is one queue entry; a PERSON is one distinct patient. Each figure is attributed to the period by the time of its own event:
 * queued visits by queued_at, started consultations by started_at, completed and removed entries by ended_at.
 * The connection is already bound to the caller's tenant and facility and row-level security does the scoping; nothing here widens it.
 */
public final class OutpatientArea implements StatArea {
 static final int TIMEOUT=30;
 /** Queue entry, its consultation point and the registered demographics of its patient (absent for a patient registered at another facility). */
 static final String QUEUE=" FROM consultation_queue_entries q JOIN consultation_points pt ON pt.tenant_id=q.tenant_id AND pt.facility_id=q.facility_id AND pt.point_id=q.point_id"
  +" LEFT JOIN patient_registration_demographics d ON d.tenant_id=q.tenant_id AND d.patient_id=q.patient_id";
 /** The one end reason the software itself writes: triage sent the patient to another consultation point (ConsultationJdbc.followTriage). */
 static final String REDIRECTED="q.end_reason='destination changed'";
 private static final String CALLS_FN="public.m03_consultation_call_statistics_counts(timestamp with time zone,timestamp with time zone)";
 private static final String[] VISIT_OUTCOMES={"ADMITTED","DISCHARGED","LEFT_AGAINST_ADVICE","DECEASED","NOT_RECORDED"};
 private final StatisticsAreas.Settings settings;

 public OutpatientArea(){this(StatisticsAreas.DEFAULTS);}
 public OutpatientArea(StatisticsAreas.Settings settings){this.settings=Objects.requireNonNull(settings,"settings");}

 public String key(){return "outpatient";}
 /** SQL predicate: the entry of alias {@code a} is not a visit of its own, only the trace of triage sending the patient to another consultation point. */
 static String redirected(String a){return "("+a+".state='REMOVED' AND "+a+".started_at IS NULL AND "+a+".end_reason IS NOT DISTINCT FROM 'destination changed')";}

 public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult r=new StatResult("outpatient",p);
  r.indicator("outpatient.registrations","Patients registered","Patients enregistrés","COUNT","PEOPLE");
  r.indicator("outpatient.people_attending","People attending (at least one queued visit)","Personnes reçues (au moins une visite en file d’attente)","COUNT","PEOPLE");
  r.indicator("outpatient.visits_queued","Visits queued at a consultation point","Visites mises en file d’attente à un point de consultation","COUNT","VISITS");
  r.indicator("outpatient.consultations_started","Consultations started","Consultations commencées","COUNT","VISITS");
  r.indicator("outpatient.consultations_completed","Consultations completed","Consultations terminées","COUNT","VISITS");
  r.indicator("outpatient.removed_before_consultation","Queue entries removed before a consultation started (any reason)","Entrées retirées de la file avant le début d’une consultation (tout motif)","COUNT","VISITS");
  r.indicator("outpatient.removed_redirected","Queue entries removed because triage sent the patient to another consultation point","Entrées retirées parce que le triage a orienté le patient vers un autre point de consultation","COUNT","VISITS");
  waitIndicators(r,"outpatient.wait","queue to start of consultation","de la mise en file au début de la consultation");

  registrations(c,p,r);
  people(c,p,r);
  visits(c,p,r,"outpatient.visits_queued","queued_at","TRUE",true);
  visits(c,p,r,"outpatient.consultations_started","started_at","q.started_at IS NOT NULL",false);
  visits(c,p,r,"outpatient.consultations_completed","ended_at","q.state='COMPLETED'",false);
  visits(c,p,r,"outpatient.removed_before_consultation","ended_at","q.state='REMOVED' AND q.started_at IS NULL",false);
  visits(c,p,r,"outpatient.removed_redirected","ended_at","q.state='REMOVED' AND q.started_at IS NULL AND "+REDIRECTED,false);
  waits(c,p,r,"outpatient.wait","TRUE");
  newAndReturn(c,p,r);
  leftBeforeBeingSeen(c,p,r);
  visitOutcomes(c,p,r);
  calls(c,p,r);

  // The arrival channel is inside the encrypted triage case, which is readable one patient at a time only.
  r.notCaptured("outpatient.arrival_channel","Visits by arrival channel (walk-in, appointment, referral, transfer)","Visites par mode d’arrivée (sans rendez-vous, rendez-vous, référence, transfert)","RESTRICTED_SOURCE");
  // An encounter outcome has no value for a referral and the queue entry records no destination outside the facility.
  r.notCaptured("outpatient.referred_to_another_facility","Outpatient visits ending in a referral to another facility","Visites externes terminées par une référence vers un autre établissement","NO_SOURCE_FIELD");

  r.quality("outpatient.completed_without_start","Consultations completed with no recorded start time","Consultations terminées sans heure de début enregistrée",
   scalar(c,"SELECT count(*) FROM consultation_queue_entries q WHERE q.ended_at>=? AND q.ended_at<? AND q.state='COMPLETED' AND q.started_at IS NULL",p.start(),p.endExclusive()));
  r.quality("outpatient.started_never_ended","Consultations started more than 24 hours ago and never ended","Consultations commencées depuis plus de 24 heures et jamais terminées",
   scalar(c,"SELECT count(*) FROM consultation_queue_entries q WHERE q.state='IN_CONSULTATION' AND q.started_at<?",p.cutoff().minus(Duration.ofHours(24))));
  r.quality("outpatient.completed_without_encounter_link","Consultations completed with no link to an encounter (their outcome cannot be known)","Consultations terminées sans lien avec un séjour ou une consultation (leur issue ne peut pas être connue)",
   scalar(c,"SELECT count(*) FROM consultation_queue_entries q WHERE q.ended_at>=? AND q.ended_at<? AND q.state='COMPLETED' AND q.encounter_id IS NULL",p.start(),p.endExclusive()));
  return r;
 }

 /**
  * New and return visits among the visits queued in the period, by the facility's rule (default: a visit is NEW when it is the person's first visit at
  * the facility in the calendar year of the visit, in the reporting zone; every later one is a RETURN). An entry that only records a redirection by
  * triage is not a visit here, so one attendance sent on to another point is counted once. New + return = visits queued - redirected entries queued.
  * The queue is the only visit register: a visit made before the queue was in use is unknown to it.
  */
 private void newAndReturn(Connection c,StatPeriod p,StatResult r)throws SQLException{
  String rule=settings.newVisitRule();
  String ruleEn=switch(rule){case "CALENDAR_YEAR"->"first visit of the person at the facility in the calendar year";case "ROLLING_12_MONTHS"->"no visit of the person at the facility in the 12 months before";default->"first visit of the person ever recorded at the facility";};
  String ruleFr=switch(rule){case "CALENDAR_YEAR"->"première visite de la personne dans l’établissement pendant l’année civile";case "ROLLING_12_MONTHS"->"aucune visite de la personne dans l’établissement au cours des 12 mois précédents";default->"première visite de la personne jamais enregistrée dans l’établissement";};
  r.indicator("outpatient.new_visits","New visits ("+ruleEn+")","Nouvelles visites ("+ruleFr+")","COUNT","VISITS");
  r.indicator("outpatient.return_visits","Return visits (every visit that is not a new visit)","Visites de suivi (toute visite qui n’est pas une nouvelle visite)","COUNT","VISITS");
  String since=switch(rule){
   case "CALENDAR_YEAR"->" AND e.queued_at>=(date_trunc('year',q.queued_at AT TIME ZONE ?) AT TIME ZONE ?)";
   case "ROLLING_12_MONTHS"->" AND e.queued_at>=q.queued_at-interval '12 months'";
   default->"";
  };
  String sql="SELECT x.is_new,x.code,x.sex,count(*) FROM (SELECT pt.code,d.administrative_sex AS sex,NOT EXISTS (SELECT 1 FROM consultation_queue_entries e"
   +" WHERE e.tenant_id=q.tenant_id AND e.facility_id=q.facility_id AND e.patient_id=q.patient_id AND NOT "+redirected("e")
   +" AND (e.queued_at<q.queued_at OR (e.queued_at=q.queued_at AND e.entry_id<q.entry_id))"+since+") AS is_new"
   +QUEUE+" WHERE q.queued_at>=? AND q.queued_at<? AND NOT "+redirected("q")+") x GROUP BY 1,2,3";
  long[] total=new long[2],noSex=new long[2];
  List<Map<String,Long>> clinic=List.of(new TreeMap<>(),new TreeMap<>()),sex=List.of(new TreeMap<>(),new TreeMap<>());
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);
   if(rule.equals("CALENDAR_YEAR"))bind(s,p.zone().getId(),p.zone().getId(),p.start(),p.endExclusive());else bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){
    while(q.next()){
     int k=q.getBoolean(1)?0:1;long n=q.getLong(4);total[k]+=n;
     clinic.get(k).merge(q.getString(2),n,Long::sum);noSex[k]+=sexRow(sex.get(k),q.getString(3),n);
    }
   }
  }
  String[] keys={"outpatient.new_visits","outpatient.return_visits"};
  for(int k=0;k<2;k++){
   Map<String,Map<String,Long>> by=new LinkedHashMap<>();by.put("clinic",clinic.get(k));by.put("sex",sex.get(k));
   emit(r,keys[k],total[k],by);
   sexNotRecorded(r,keys[k],noSex[k]);
  }
 }

 /**
  * Left before being seen, two recorded facts added together: an entry removed from the queue before a consultation started (a redirection by triage is
  * not one), counted at the time it was removed; and an entry still waiting, never started, when the facility's limit (default 24 hours) ran out after
  * it was queued, counted at the time the limit ran out. An entry is in one of the two only. The reason staff typed for a removal is never read.
  */
 private void leftBeforeBeingSeen(Connection c,StatPeriod p,StatResult r)throws SQLException{
  int hours=settings.leftBeforeSeenHours();
  r.indicator("outpatient.left_before_being_seen","Visits that left before being seen (removed from the queue before a consultation started, or still waiting after "+hours+" hours)",
   "Visites parties avant d’être vues (retirées de la file avant le début d’une consultation, ou encore en attente après "+hours+" heures)","COUNT","VISITS");
  Duration limit=Duration.ofHours(hours);
  Instant lapsedTo=p.endExclusive().isAfter(p.cutoff())?p.cutoff():p.endExclusive();
  String points=" FROM consultation_queue_entries q JOIN consultation_points pt ON pt.tenant_id=q.tenant_id AND pt.facility_id=q.facility_id AND pt.point_id=q.point_id";
  String sql="SELECT x.kind,x.code,count(*) FROM (SELECT 'REMOVED_BEFORE_CONSULTATION' AS kind,pt.code"+points
   +" WHERE q.ended_at>=? AND q.ended_at<? AND q.state='REMOVED' AND q.started_at IS NULL AND q.end_reason IS DISTINCT FROM 'destination changed'"
   +" UNION ALL SELECT 'STILL_WAITING_PAST_LIMIT' AS kind,pt.code"+points
   +" WHERE q.state IN ('WAITING','CALLED') AND q.queued_at>=? AND q.queued_at<?) x GROUP BY 1,2";
  long total=0;Map<String,Long> kind=new LinkedHashMap<>(),clinic=new TreeMap<>();
  kind.put("REMOVED_BEFORE_CONSULTATION",0L);kind.put("STILL_WAITING_PAST_LIMIT",0L);
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,p.start(),p.endExclusive(),p.start().minus(limit),lapsedTo.minus(limit));
   try(ResultSet q=s.executeQuery()){
    while(q.next()){long n=q.getLong(3);total+=n;kind.merge(q.getString(1),n,Long::sum);clinic.merge(q.getString(2),n,Long::sum);}
   }
  }
  Map<String,Map<String,Long>> by=new LinkedHashMap<>();by.put("category",kind);by.put("clinic",clinic);
  emit(r,"outpatient.left_before_being_seen",total,by);
 }

 /**
  * Consultations completed in the period by the outcome recorded for the SAME encounter: ADMITTED when that encounter was placed in a bed, otherwise its
  * confirmed outcome, otherwise NOT_RECORDED (no encounter linked to the queue entry, or no confirmed outcome yet). Nothing is inferred from another
  * encounter of the patient. All five outcomes are always written, so a zero is a real zero.
  */
 private static void visitOutcomes(Connection c,StatPeriod p,StatResult r)throws SQLException{
  r.indicator("outpatient.visit_outcomes","Consultations completed, by the outcome recorded for the same encounter","Consultations terminées, selon l’issue enregistrée pour le même épisode de soins","COUNT","VISITS");
  String sql="SELECT CASE WHEN q.encounter_id IS NULL THEN 'NOT_RECORDED' WHEN"+MortalityArea.bed("q")+"THEN 'ADMITTED' ELSE COALESCE((SELECT o.outcome FROM encounter_outcomes o"
   +" WHERE o.tenant_id=q.tenant_id AND o.facility_id=q.facility_id AND o.encounter_id=q.encounter_id AND o.status='CONFIRMED' AND o.outcome<>'ADMISSION_CANCELLED'),'NOT_RECORDED') END,count(*)"
   +" FROM consultation_queue_entries q WHERE q.ended_at>=? AND q.ended_at<? AND q.state='COMPLETED' GROUP BY 1";
  long total=0;Map<String,Long> outcome=new LinkedHashMap<>();for(String o:VISIT_OUTCOMES)outcome.put(o,0L);
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){while(q.next()){long n=q.getLong(2);total+=n;outcome.merge(q.getString(1),n,Long::sum);}}
  }
  emit(r,"outpatient.visit_outcomes",total,Map.of("outcome",outcome));
 }

 /**
  * Calls and unanswered calls, through the counts-only function of V455 (EXECUTE in R455): the consultation audit that records them is not readable by
  * this role. Where the function is not installed or not granted the figures are not captured instead of zero. The check runs first so a refusal never
  * aborts the transaction.
  */
 private static void calls(Connection c,StatPeriod p,StatResult r)throws SQLException{
  String[][] figures={
   {"outpatient.calls","queue.call","Calls of a waiting patient","Appels d’un patient en attente","EVENTS"},
   {"outpatient.no_answer_calls","queue.no_answer","Calls with no answer","Appels restés sans réponse","EVENTS"},
   {"outpatient.visits_with_no_answer_call","queue.no_answer","Visits with at least one call with no answer","Visites ayant eu au moins un appel resté sans réponse","VISITS"}};
  boolean callable;
  try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(has_function_privilege(to_regprocedure(?),'EXECUTE'),false)")){
   s.setQueryTimeout(TIMEOUT);s.setString(1,CALLS_FN);
   try(ResultSet q=s.executeQuery()){callable=q.next()&&q.getBoolean(1);}
  }
  if(!callable){
   for(String[] f:figures)r.notCaptured(f[0],f[2],f[3],"RESTRICTED_SOURCE");
   return;
  }
  Map<String,long[]> counts=new HashMap<>();
  try(PreparedStatement s=c.prepareStatement("SELECT action,events,entries FROM public.m03_consultation_call_statistics_counts(?::timestamptz,?::timestamptz)")){
   s.setQueryTimeout(TIMEOUT);bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){while(q.next())counts.put(q.getString(1),new long[]{q.getLong(2),q.getLong(3)});}
  }
  for(String[] f:figures){
   r.indicator(f[0],f[2],f[3],"COUNT",f[4]);
   r.count(f[0],Map.of(),counts.getOrDefault(f[1],new long[2])[f[4].equals("VISITS")?1:0]);
  }
 }

 /** People registered in the period (one registration audit row per registered patient), by sex and by age at the registration date. */
 private static void registrations(Connection c,StatPeriod p,StatResult r)throws SQLException{
  String sql="SELECT x.sex,"+StatDims.ageBandSql("x.dob","x.est","x.ev")+",(x.dob IS NULL AND x.est IS NULL),count(*) FROM ("
   +"SELECT a.patient_id,d.administrative_sex AS sex,d.date_of_birth AS dob,d.estimated_age_years AS est,(min(a.recorded_at) AT TIME ZONE ?)::date AS ev"
   +" FROM patient_registration_audit a LEFT JOIN patient_registration_demographics d ON d.tenant_id=a.tenant_id AND d.patient_id=a.patient_id"
   +" WHERE a.operation='patient:register:provisional' AND a.recorded_at>=? AND a.recorded_at<?"
   +" GROUP BY a.patient_id,d.administrative_sex,d.date_of_birth,d.estimated_age_years) x GROUP BY 1,2,3";
  long total=0,noSex=0,noAge=0;Map<String,Long> sex=new TreeMap<>(),band=new TreeMap<>();
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,p.zone().getId(),p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){
    while(q.next()){
     long n=q.getLong(4);
     total+=n;noSex+=sexRow(sex,q.getString(1),n);band.merge(band(q.getString(2)),n,Long::sum);
     if(q.getBoolean(3))noAge+=n;
    }
   }
  }
  emit(r,"outpatient.registrations",total,Map.of("sex",sex,"ageBand",band));
  // Registered with no sex recorded (only the emergency and quick-entry paths allow it, to be completed later): female + male + this = the total.
  r.quality("outpatient.registration_sex_not_recorded","Registrations with sex not recorded","Enregistrements dont le sexe n’est pas renseigné",noSex);
  r.quality("outpatient.registration_no_age","Registrations with neither a date of birth nor an estimated age","Enregistrements sans date de naissance ni âge estimé",noAge);
 }

 /** Distinct people with a visit queued in the period. Each person is placed in one sex and one age band (age at the first visit of the period). */
 private static void people(Connection c,StatPeriod p,StatResult r)throws SQLException{
  String sql="SELECT x.sex,"+StatDims.ageBandSql("x.dob","x.est","x.ev")+",count(*) FROM ("
   +"SELECT q.patient_id,d.administrative_sex AS sex,d.date_of_birth AS dob,d.estimated_age_years AS est,(min(q.queued_at) AT TIME ZONE ?)::date AS ev"
   +QUEUE+" WHERE q.queued_at>=? AND q.queued_at<? GROUP BY q.patient_id,d.administrative_sex,d.date_of_birth,d.estimated_age_years) x GROUP BY 1,2";
  long total=0,noSex=0;Map<String,Long> sex=new TreeMap<>(),band=new TreeMap<>(),clinic=new TreeMap<>();
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,p.zone().getId(),p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){
    while(q.next()){long n=q.getLong(3);total+=n;noSex+=sexRow(sex,q.getString(1),n);band.merge(band(q.getString(2)),n,Long::sum);}
   }
  }
  // The same person may attend two clinics: clinic rows count people per clinic and are not meant to add up to the total.
  try(PreparedStatement s=c.prepareStatement("SELECT pt.code,count(DISTINCT q.patient_id)"+QUEUE+" WHERE q.queued_at>=? AND q.queued_at<? GROUP BY 1")){
   s.setQueryTimeout(TIMEOUT);bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){while(q.next())clinic.put(q.getString(1),q.getLong(2));}
  }
  emit(r,"outpatient.people_attending",total,Map.of("clinic",clinic,"sex",sex,"ageBand",band));
  sexNotRecorded(r,"outpatient.people_attending",noSex);
 }

 /**
  * Counts queue entries whose {@code anchor} time falls in the period and that satisfy {@code predicate}: the facility total, then one breakdown at a
  * time by clinic (consultation point code), sex and age band (age at the anchor date), and by queue source when asked. Anchor and predicate are
  * constants of this package, never request text.
  */
 static void visits(Connection c,StatPeriod p,StatResult r,String indicator,String anchor,String predicate,boolean bySource)throws SQLException{
  String sql="SELECT x.code,x.source,x.sex,"+StatDims.ageBandSql("x.dob","x.est","x.ev")+",count(*) FROM ("
   +"SELECT pt.code,q.source,d.administrative_sex AS sex,d.date_of_birth AS dob,d.estimated_age_years AS est,(q."+anchor+" AT TIME ZONE ?)::date AS ev"
   +QUEUE+" WHERE q."+anchor+">=? AND q."+anchor+"<? AND "+predicate+") x GROUP BY 1,2,3,4";
  long total=0,noSex=0;Map<String,Long> clinic=new TreeMap<>(),source=new TreeMap<>(),sex=new TreeMap<>(),band=new TreeMap<>();
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,p.zone().getId(),p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){
    while(q.next()){
     long n=q.getLong(5);total+=n;
     clinic.merge(q.getString(1),n,Long::sum);source.merge(q.getString(2),n,Long::sum);
     noSex+=sexRow(sex,q.getString(3),n);band.merge(band(q.getString(4)),n,Long::sum);
    }
   }
  }
  Map<String,Map<String,Long>> by=new LinkedHashMap<>();
  by.put("clinic",clinic);if(bySource)by.put("category",source);by.put("sex",sex);by.put("ageBand",band);
  emit(r,indicator,total,by);
  sexNotRecorded(r,indicator,noSex);
 }

 static void waitIndicators(StatResult r,String prefix,String en,String fr){
  r.indicator(prefix+"_median_minutes","Median wait, "+en,"Attente médiane, "+fr,"MINUTES","VISITS");
  r.indicator(prefix+"_mean_minutes","Mean wait, "+en,"Attente moyenne, "+fr,"MINUTES","VISITS");
  r.indicator(prefix+"_observations","Visits with both times recorded, used for the wait ("+en+")","Visites avec les deux heures enregistrées, retenues pour l’attente ("+fr+")","COUNT","VISITS");
  r.indicator(prefix+"_missing_timestamp","Visits that reached a consultation with a missing or inconsistent start time ("+en+")","Visites arrivées en consultation avec une heure de début absente ou incohérente ("+fr+")","COUNT","VISITS");
 }

 /**
  * Wait from queued_at to started_at in minutes, for entries queued in the period that reached a consultation (IN_CONSULTATION or COMPLETED).
  * An entry counts as an observation when started_at exists and is not before queued_at; otherwise it is counted as a missing timestamp and left
  * out of the median and mean. Total and per clinic. With no observation the median and mean are UNDEFINED, never zero.
  */
 static void waits(Connection c,StatPeriod p,StatResult r,String prefix,String predicate)throws SQLException{
  String sql="SELECT GROUPING(pt.code),pt.code,count(*) FILTER (WHERE w.ok),count(*) FILTER (WHERE NOT w.ok),"
   +"round((sum(w.mins) FILTER (WHERE w.ok))::numeric,1),round((percentile_cont(0.5) WITHIN GROUP (ORDER BY w.mins) FILTER (WHERE w.ok))::numeric,1) FROM ("
   +"SELECT q.tenant_id,q.facility_id,q.point_id,(q.started_at IS NOT NULL AND q.started_at>=q.queued_at) AS ok,(EXTRACT(EPOCH FROM (q.started_at-q.queued_at))/60.0)::double precision AS mins"
   +" FROM consultation_queue_entries q WHERE q.queued_at>=? AND q.queued_at<? AND q.state IN ('IN_CONSULTATION','COMPLETED') AND "+predicate+") w"
   +" JOIN consultation_points pt ON pt.tenant_id=w.tenant_id AND pt.facility_id=w.facility_id AND pt.point_id=w.point_id GROUP BY GROUPING SETS ((pt.code),())";
  boolean total=false;
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,p.start(),p.endExclusive());
   try(ResultSet q=s.executeQuery()){
    while(q.next()){
     boolean all=q.getInt(1)==1;if(all)total=true;
     waitRows(r,prefix,all?Map.<String,String>of():StatDims.of("clinic",q.getString(2)),q.getLong(3),q.getLong(4),q.getBigDecimal(5),q.getBigDecimal(6));
    }
   }
  }
  if(!total)waitRows(r,prefix,Map.of(),0,0,null,null);
 }
 private static void waitRows(StatResult r,String prefix,Map<String,String> by,long observed,long missing,BigDecimal sum,BigDecimal median){
  r.count(prefix+"_observations",by,observed);
  r.count(prefix+"_missing_timestamp",by,missing);
  r.rate(prefix+"_mean_minutes",by,sum==null?BigDecimal.ZERO:sum,BigDecimal.valueOf(observed),1,false);
  r.row(prefix+"_median_minutes",by,observed==0?null:median,observed==0?"UNDEFINED":"OBSERVED");
 }

 /** The facility total (always present, zero included) and then each breakdown on its own. */
 static void emit(StatResult r,String indicator,long total,Map<String,Map<String,Long>> by){
  r.count(indicator,Map.of(),total);
  for(var dimension:by.entrySet())for(var e:dimension.getValue().entrySet())r.count(indicator,StatDims.of(dimension.getKey(),e.getKey()),e.getValue());
 }
 /**
  * Adds n records of the stored sex to its female or male row. A record with no recorded sex is in no sex row: the call returns n for the caller to
  * count as "sex not recorded" (otherwise 0), so female + male + not recorded = the total. A sex is never invented.
  */
 static long sexRow(Map<String,Long> sex,String storedSex,long n){
  String sx=StatDims.sex(storedSex);
  if(sx==null)return n;
  sex.merge(sx,n,Long::sum);return 0;
 }
 /** The quality figure "<indicator>_sex_not_recorded": the indicator's records with no recorded sex. Always written, zero included. */
 static void sexNotRecorded(StatResult r,String indicator,long n){
  r.quality(indicator+"_sex_not_recorded",r.label(indicator,false)+": sex not recorded",r.label(indicator,true)+"\u00a0: sexe non renseigné",n);
 }
 static String band(String sqlBand){return sqlBand==null||sqlBand.isBlank()?"unknown":sqlBand;}
 static long scalar(Connection c,String sql,Object... a)throws SQLException{
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(TIMEOUT);bind(s,a);
   try(ResultSet q=s.executeQuery()){return q.next()?q.getLong(1):0;}
  }
 }
 static void bind(PreparedStatement s,Object... a)throws SQLException{
  for(int i=0;i<a.length;i++){if(a[i] instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,a[i]);}
 }
}
