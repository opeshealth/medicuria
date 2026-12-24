package org.medicuria.specialty;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * Hospital statistician, area {@code specialty} (docs/statistics/STATISTICS_CONTRACT.md v1). Read-only aggregates over the M17 episodes and
 * follow-ups, inside the same scoped transaction as every other read (restricted role, forced row-level security, own facility only).
 * No query selects an episode id, a patient reference, a clinician, a team note, an assessment or an outcome: only package codes, states,
 * configured closure reason codes and counts leave this class. No clinical rule lives here.
 */
@Component
public class SpecialtyStatistics{
 /** Views facility aggregates. It opens no episode: every patient-level read still needs m17:read. */
 public static final String PERMISSION="m17:statistics_read";
 public static final List<String> AREAS=List.of("specialty");
 private static final String S="medicuria_specialty.";
 private final SpecialtyStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public SpecialtyStatistics(SpecialtyStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}

 public Map<String,Object> areas(Actor a){
  a.require(PERMISSION);
  return Map.of("areas",AREAS);
 }
 /**
  * Builds the specialty figures of a period. Needs the statistics right. Antenatal contacts appear only when the hospital has said which follow-up codes
  * they are. Counts only, never a patient.
  */
 public Map<String,Object> area(Actor a,String area,String from,String to,String zone){
  a.require(PERMISSION);
  if(!AREAS.contains(area))throw new StatisticsReport.Refused("unknown_area",404);
  StatisticsReport.Period p=StatisticsReport.period(from,to,zone);
  Instant cutoff=clock.instant();
  return store.scoped(a,()->{
   List<String> antenatal=SpecialtyStatisticsSettings.antenatalPurposes(jdbc);
   StatisticsReport report=declare(new StatisticsReport("specialty",p,cutoff),antenatal!=null);
   fill(a,report,p,cutoff);
   if(antenatal!=null)antenatalContacts(a,report,p,antenatal);
   return report.build();
  });
 }

 static StatisticsReport declare(StatisticsReport r){return declare(r,false);}
 /** {@code antenatalDefined}: the hospital has said which follow-up purposes are antenatal contacts (V107), so the contact-number figure is produced. */
 static StatisticsReport declare(StatisticsReport r,boolean antenatalDefined){
  r.indicator("specialty.episodes_started","Specialty episodes started","Épisodes de spécialité commencés","COUNT","EVENTS")
   .indicator("specialty.episodes_closed","Specialty episodes closed","Épisodes de spécialité clôturés","COUNT","EVENTS")
   .indicator("specialty.episodes_cancelled","Specialty episodes cancelled","Épisodes de spécialité annulés","COUNT","EVENTS")
   .indicator("specialty.episodes_open","Specialty episodes open at the cutoff","Épisodes de spécialité ouverts à la date d'arrêt","COUNT","ITEMS")
   .indicator("specialty.followups_scheduled","Follow-ups scheduled","Suivis programmés","COUNT","EVENTS")
   .indicator("specialty.followups_completed","Follow-ups recorded as completed","Suivis enregistrés comme réalisés","COUNT","EVENTS")
   .indicator("specialty.followups_missed","Follow-ups recorded as missed","Suivis enregistrés comme manqués","COUNT","EVENTS")
   .indicator("specialty.people_enrolled","People with a specialty episode started (each person once)","Personnes avec un épisode de spécialité commencé (chaque personne une fois)","COUNT","PEOPLE")
   .indicator("specialty.episodes_assessed","Specialty episodes first assessed","Épisodes de spécialité évalués pour la première fois","COUNT","EVENTS")
   .indicator("specialty.treatment_started","Specialty episodes with treatment started","Épisodes de spécialité dont le traitement a commencé","COUNT","EVENTS")
   .indicator("specialty.assessments_recorded","Specialty assessments recorded (category: assessment kind code)","Évaluations de spécialité enregistrées (catégorie : code du type d'évaluation)","COUNT","EVENTS")
   .indicator("specialty.episodes_closed_with_transfer","Specialty episodes closed with a transfer to another facility","Épisodes de spécialité clôturés avec un transfert vers un autre établissement","COUNT","EVENTS")
   .indicator("specialty.followup_attendance_rate","Follow-up attendance: completed follow-ups divided by completed and missed follow-ups","Présence aux suivis : suivis réalisés divisés par les suivis réalisés et manqués","PERCENT","EVENTS")
   .indicator("specialty.followups_completed_by_rank","Follow-ups completed, by purpose code and rank (rank: the nth completed follow-up with that purpose code in the same episode, counting only what this facility recorded)",
    "Suivis réalisés, par code d'objet et rang (rang : le n-ième suivi réalisé avec ce code d'objet dans le même épisode, en ne comptant que ce que cet établissement a enregistré)","COUNT","EVENTS");
  // The assessment content and the closing outcome are free JSON objects with no coded field, so nothing obstetric can be counted from them. The typed
  // clinical records (V106) would carry coded answers, but they are a review candidate: not commissioned, and closed to the runtime role this read uses.
  r.notCaptured("specialty.delivery_mode","Deliveries by mode of delivery (no coded field: the assessment and outcome contents are free text, and the typed clinical records that would code it are not commissioned)",
    "Accouchements par mode d'accouchement (aucun champ codé : le contenu des évaluations et des issues est du texte libre, et les dossiers cliniques typés qui le coderaient ne sont pas mis en service)","NO_SOURCE_FIELD")
   .notCaptured("specialty.birth_outcomes","Birth outcomes (no coded field: the assessment and outcome contents are free text, and the typed clinical records that would code them are not commissioned)",
    "Issues des naissances (aucun champ codé : le contenu des évaluations et des issues est du texte libre, et les dossiers cliniques typés qui les coderaient ne sont pas mis en service)","NO_SOURCE_FIELD");
  if(antenatalDefined)r.indicator("specialty.antenatal_contacts_by_number",
    "Antenatal contacts completed, by contact number (rank: the nth completed follow-up of the episode whose purpose the hospital lists as an antenatal contact; "+
     "contacts made before enrolment here are not recorded)",
    "Contacts prénatals réalisés, par numéro de contact (rang : le n-ième suivi réalisé de l'épisode dont l'objet figure dans la liste des contacts prénatals de l'hôpital ; "+
     "les contacts antérieurs à l'inscription ici ne sont pas enregistrés)","COUNT","EVENTS");
  else r.notCaptured("specialty.antenatal_contact_number","Antenatal contacts by contact number: the hospital has not defined which follow-up purpose codes are antenatal contacts "+
     "(completed follow-ups by purpose code and rank are shown; contacts made before enrolment here are not recorded)",
    "Contacts prénatals par numéro de contact : l'hôpital n'a pas défini quels codes d'objet de suivi sont des contacts prénatals "+
     "(les suivis réalisés par code d'objet et rang sont affichés ; les contacts antérieurs à l'inscription ici ne sont pas enregistrés)","NEEDS_HOSPITAL_DEFINITION");
  return r;
 }

 /** Computes the figures: what happened during the period, then the position at the moment of the report and the notes on data quality. */
 private void fill(Actor a,StatisticsReport r,StatisticsReport.Period p,Instant cutoff){
  Timestamp start=Timestamp.from(p.start()),end=Timestamp.from(p.end());
  // episode_start is a calendar date entered at enrolment, so it is compared with the local dates of the period, not with instants.
  r.spread("specialty.episodes_started",jdbc.queryForList("SELECT package_code AS service,status,count(*) AS n FROM "+S+"episodes "+
   "WHERE cell_id=? AND facility_id=? AND episode_start>=? AND episode_start<=? GROUP BY 1,2",a.cell(),a.facility(),Date.valueOf(p.from()),Date.valueOf(p.to())),"n","service","status");

  // CLOSED and CANCELLED both record closed_at and a configured reason code.
  List<Map<String,Object>> ended=jdbc.queryForList("SELECT package_code AS service,closure_reason_code AS category,"+
   "count(*) FILTER (WHERE status='CLOSED') AS closed,count(*) FILTER (WHERE status='CANCELLED') AS cancelled,"+
   "count(*) FILTER (WHERE status='CLOSED' AND transfer_facility IS NOT NULL) AS transferred FROM "+S+"episodes "+
   "WHERE cell_id=? AND facility_id=? AND status IN('CLOSED','CANCELLED') AND closed_at>=? AND closed_at<? GROUP BY 1,2",a.cell(),a.facility(),start,end);
  r.spread("specialty.episodes_closed",ended,"closed","service","category");
  r.spread("specialty.episodes_cancelled",ended,"cancelled","service","category");
  r.spread("specialty.episodes_closed_with_transfer",ended,"transferred","service");

  // Position at the cutoff, whatever the period.
  List<Map<String,Object>> open=jdbc.queryForList("SELECT package_code AS service,status,count(*) AS n,"+
   "count(*) FILTER (WHERE status='REGISTERED' AND created_at<?) AS unassessed FROM "+S+"episodes "+
   "WHERE cell_id=? AND facility_id=? AND status IN('REGISTERED','ASSESSED','TREATMENT_FOLLOWUP') GROUP BY 1,2",
   Timestamp.from(cutoff.minus(Duration.ofDays(30))),a.cell(),a.facility());
  r.spread("specialty.episodes_open",open,"n","service","status");

  String join=" FROM "+S+"followups f JOIN "+S+"episodes e ON e.cell_id=f.cell_id AND e.facility_id=f.facility_id AND e.id=f.episode_id WHERE f.cell_id=? AND f.facility_id=? ";
  r.spread("specialty.followups_scheduled",jdbc.queryForList("SELECT e.package_code AS service,count(*) AS n"+join+
   "AND f.created_at>=? AND f.created_at<? GROUP BY 1",a.cell(),a.facility(),start,end),"n","service");
  List<Map<String,Object>> resolved=jdbc.queryForList("SELECT e.package_code AS service,count(*) FILTER (WHERE f.status='COMPLETED') AS completed,"+
   "count(*) FILTER (WHERE f.status='MISSED') AS missed"+join+"AND f.status IN('COMPLETED','MISSED') AND f.resolved_at>=? AND f.resolved_at<? GROUP BY 1",
   a.cell(),a.facility(),start,end);
  r.spread("specialty.followups_completed",resolved,"completed","service");
  r.spread("specialty.followups_missed",resolved,"missed","service");
  long completed=sum(resolved,"completed"),missed=sum(resolved,"missed");
  r.ratio("specialty.followup_attendance_rate",Map.of(),BigDecimal.valueOf(completed),BigDecimal.valueOf(completed+missed),1);
  for(Map<String,Object> c:resolved){
   long done=((Number)c.get("completed")).longValue(),lost=((Number)c.get("missed")).longValue();
   r.ratio("specialty.followup_attendance_rate",Map.of("service",String.valueOf(c.get("service"))),BigDecimal.valueOf(done),BigDecimal.valueOf(done+lost),1);
  }

  // The rank is taken over every completed follow-up of the episode with that purpose, before the period filter, so the third contact stays the third
  // even when the first two fell in an earlier period. Each follow-up counts once, so the code and rank rows add up to the total.
  List<Map<String,Object>> ranked=jdbc.queryForList("SELECT e.package_code AS service,x.purpose_code AS code,x.rank::text AS rank,count(*) AS n "+
   "FROM (SELECT f.cell_id,f.facility_id,f.episode_id,f.purpose_code,f.resolved_at,"+
   "row_number() OVER (PARTITION BY f.episode_id,f.purpose_code ORDER BY f.resolved_at,f.id) AS rank FROM "+S+"followups f "+
   "WHERE f.cell_id=? AND f.facility_id=? AND f.status='COMPLETED') x "+
   "JOIN "+S+"episodes e ON e.cell_id=x.cell_id AND e.facility_id=x.facility_id AND e.id=x.episode_id "+
   "WHERE x.resolved_at>=? AND x.resolved_at<? GROUP BY 1,2,3",a.cell(),a.facility(),start,end);
  r.spread("specialty.followups_completed_by_rank",ranked,"n","service","code");
  Map<List<String>,Long> byCodeAndRank=new TreeMap<>(Comparator.comparing((List<String> k)->k.get(0)).thenComparing(k->Integer.parseInt(k.get(1))));
  for(Map<String,Object> c:ranked)byCodeAndRank.merge(List.of(String.valueOf(c.get("code")),String.valueOf(c.get("rank"))),((Number)c.get("n")).longValue(),Long::sum);
  byCodeAndRank.forEach((k,n)->r.count("specialty.followups_completed_by_rank",Map.of("code",k.get(0),"rank",k.get(1)),n));

  // A person with two episodes in the period counts once in the total and once in each specialty: the specialty rows do not add up to the total.
  boolean total=false;
  for(Map<String,Object> c:jdbc.queryForList("SELECT GROUPING(package_code) AS is_total,package_code AS service,count(DISTINCT patient_ref) AS n FROM "+S+"episodes "+
    "WHERE cell_id=? AND facility_id=? AND episode_start>=? AND episode_start<=? AND status<>'CANCELLED' GROUP BY GROUPING SETS ((),(package_code)) ORDER BY 1 DESC,2",
    a.cell(),a.facility(),Date.valueOf(p.from()),Date.valueOf(p.to()))){
   boolean all=((Number)c.get("is_total")).intValue()==1;
   total|=all;
   r.count("specialty.people_enrolled",all?Map.of():Map.of("service",String.valueOf(c.get("service"))),((Number)c.get("n")).longValue());
  }
  if(!total)r.count("specialty.people_enrolled",Map.of(),0);

  // assessed_at and treatment_started_at are set once, when the episode first reaches the step, and are kept when it is closed.
  r.spread("specialty.episodes_assessed",jdbc.queryForList("SELECT package_code AS service,count(*) AS n FROM "+S+"episodes "+
   "WHERE cell_id=? AND facility_id=? AND assessed_at>=? AND assessed_at<? GROUP BY 1",a.cell(),a.facility(),start,end),"n","service");
  r.spread("specialty.treatment_started",jdbc.queryForList("SELECT package_code AS service,count(*) AS n FROM "+S+"episodes "+
   "WHERE cell_id=? AND facility_id=? AND treatment_started_at>=? AND treatment_started_at<? GROUP BY 1",a.cell(),a.facility(),start,end),"n","service");
  // Only the governed kind code of an assessment is read, never its content. A correction (a record that supersedes another) is not a second assessment.
  r.spread("specialty.assessments_recorded",jdbc.queryForList("SELECT e.package_code AS service,s.kind_code AS category,count(*) AS n FROM "+S+"assessments s "+
   "JOIN "+S+"episodes e ON e.cell_id=s.cell_id AND e.facility_id=s.facility_id AND e.id=s.episode_id "+
   "WHERE s.cell_id=? AND s.facility_id=? AND s.supersedes_id IS NULL AND s.recorded_at>=? AND s.recorded_at<? GROUP BY 1,2",a.cell(),a.facility(),start,end),"n","service","category");

  LocalDate today=LocalDate.ofInstant(cutoff,ZoneId.of(p.zone()));
  r.quality("specialty.followups_past_due_unresolved","Follow-ups past their due date with no result recorded","Suivis dont la date est dépassée sans résultat enregistré",
   jdbc.queryForObject("SELECT count(*) FROM "+S+"followups WHERE cell_id=? AND facility_id=? AND status='SCHEDULED' AND due_on<?",Long.class,a.cell(),a.facility(),Date.valueOf(today)));
  r.quality("specialty.registered_over_30_days_not_assessed","Episodes registered more than 30 days ago and not yet assessed",
   "Épisodes enregistrés depuis plus de 30 jours et non encore évalués",sum(open,"unassessed"));
 }
 /**
  * Completed follow-ups whose purpose the hospital lists as an antenatal contact, numbered within their episode across all listed purposes (the
  * third listed contact is contact 3 whichever listed code it carries). As in the rank figure, the number is taken over every completed contact of
  * the episode before the period filter. The codes are bound as a parameter, never written into the SQL.
  */
 private void antenatalContacts(Actor a,StatisticsReport r,StatisticsReport.Period p,List<String> purposes){
  List<Map<String,Object>> ranked=jdbc.queryForList("SELECT e.package_code AS service,x.rank::text AS rank,count(*) AS n "+
   "FROM (SELECT f.cell_id,f.facility_id,f.episode_id,f.resolved_at,"+
   "row_number() OVER (PARTITION BY f.episode_id ORDER BY f.resolved_at,f.id) AS rank FROM "+S+"followups f "+
   "WHERE f.cell_id=? AND f.facility_id=? AND f.status='COMPLETED' AND f.purpose_code=ANY(?::text[])) x "+
   "JOIN "+S+"episodes e ON e.cell_id=x.cell_id AND e.facility_id=x.facility_id AND e.id=x.episode_id "+
   "WHERE x.resolved_at>=? AND x.resolved_at<? GROUP BY 1,2",a.cell(),a.facility(),"{"+String.join(",",purposes)+"}",
   Timestamp.from(p.start()),Timestamp.from(p.end()));
  r.spread("specialty.antenatal_contacts_by_number",ranked,"n","service");
  Map<Integer,Long> byRank=new TreeMap<>();
  for(Map<String,Object> c:ranked)byRank.merge(Integer.parseInt(String.valueOf(c.get("rank"))),((Number)c.get("n")).longValue(),Long::sum);
  byRank.forEach((rank,n)->r.count("specialty.antenatal_contacts_by_number",Map.of("rank",rank.toString()),n));
 }
 private static long sum(List<Map<String,Object>> cells,String column){
  return cells.stream().mapToLong(c->((Number)c.get(column)).longValue()).sum();
 }
}
