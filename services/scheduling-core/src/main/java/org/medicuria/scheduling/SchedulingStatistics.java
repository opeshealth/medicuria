package org.medicuria.scheduling;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.medicuria.scheduling.SchedulingStatisticsReport.Period;
import org.medicuria.scheduling.SchedulingStatisticsReport.Refusal;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStatisticsReport.by;

/**
 * Hospital statistician figures for appointments (docs/statistics/STATISTICS_CONTRACT.md v1, area "appointments"). Read only, this service's own tables only,
 * the caller's own facility only: every query runs inside {@link SchedulingStore#scoped} (restricted role, row-level security) and also names the cell and facility.
 * Aggregates only. No query selects a patient reference, a proof, an actor or any free text; m02:statistics_read never implies m02:read or m02:read_patient.
 */
@Component
public class SchedulingStatistics {
 public static final String AREA="appointments",PERMISSION="m02:statistics_read";
 private static final String A="appointments.";
 private static final String JOIN=" FROM medicuria_schedule.appointments p JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id ";
 private final SchedulingStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public SchedulingStatistics(SchedulingStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}

 /** Appointments of one breakdown cell by their status at the cutoff. */
 static final class Tally {
  long booked,confirmed,arrived,fulfilled,cancelled,missed,open;
  /** ended: how many of the n had a slot that was over at the cutoff. */
  void add(String status,long n,long ended){
   booked+=n;
   switch(status){
    case "REQUESTED"->open+=ended;
    case "CONFIRMED"->{confirmed+=n;open+=ended;}
    case "ARRIVED"->{arrived+=n;open+=ended;}
    case "FULFILLED"->fulfilled+=n;
    case "CANCELLED"->cancelled+=n;
    case "NO_SHOW"->missed+=n;
    default->throw new IllegalStateException("m02_unknown_appointment_status");
   }
  }
  /** Patients who came or were recorded as missed: the people a no-show rate is about. */
  long expected(){return arrived+fulfilled+missed;}
 }

 public List<String> areas(Actor a){
  a.require(PERMISSION);
  return List.of(AREA);
 }

 /** Appointment figures of a period: totals only, no patient. Needs m02:statistics_read. */
 public Map<String,Object> report(Actor a,String area,String from,String to,String zone){
  a.require(PERMISSION);
  if(!AREA.equals(area))throw new Refusal(404,"unknown_area");
  Period period=Period.parse(from,to,zone);
  return store.scoped(a,()->appointments(a,period,clock.instant()));
 }

 /** Counts appointments by the start of their slot, in days of the asked time zone. The daily figures are given for periods up to 31 days. */
 private Map<String,Object> appointments(Actor a,Period p,Instant cutoff){
  SchedulingStatisticsReport r=new SchedulingStatisticsReport(AREA);
  declare(r);
  boolean daily=p.days()<=31;
  Tally total=new Tally();Tally[] days=new Tally[p.days()];
  for(int i=0;i<days.length;i++)days[i]=new Tally();
  Map<String,Tally> clinics=new TreeMap<>(),types=new TreeMap<>();
  Map<String,Long> reasons=new TreeMap<>(),missedReasons=new TreeMap<>();long reasoned=0,missedReasoned=0;
  for(var row:jdbc.queryForList("SELECT p.status,r.resource_code,r.resource_type,c.reason_code,width_bucket(s.starts_at,?::timestamptz[]) AS bucket,"+
    "count(*) AS n,count(*) FILTER (WHERE s.ends_at<=?) AS ended"+JOIN+
    "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
    "LEFT JOIN medicuria_schedule.appointment_closure_reasons c ON c.cell_id=p.cell_id AND c.facility_id=p.facility_id AND c.appointment_id=p.id AND c.status=p.status "+
    "WHERE p.cell_id=? AND p.facility_id=? AND s.starts_at>=? AND s.starts_at<? GROUP BY 1,2,3,4,5",
    p.dayStartsLiteral(),Timestamp.from(cutoff),a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end()))){
   String status=(String)row.get("status"),type=(String)row.get("resource_type"),reason=(String)row.get("reason_code");
   long n=((Number)row.get("n")).longValue(),ended=((Number)row.get("ended")).longValue();
   int day=Math.min(Math.max(((Number)row.get("bucket")).intValue(),1),days.length)-1;
   total.add(status,n,ended);days[day].add(status,n,ended);
   ("CLINIC".equals(type)?clinics.computeIfAbsent((String)row.get("resource_code"),k->new Tally()):types.computeIfAbsent(type,k->new Tally())).add(status,n,ended);
   if("CANCELLED".equals(status)&&reason!=null){reasons.merge(reason,n,Long::sum);reasoned+=n;}
   if("NO_SHOW".equals(status)&&reason!=null){missedReasons.merge(reason,n,Long::sum);missedReasoned+=n;}
  }
  emit(r,by(),total);
  clinics.forEach((clinic,t)->emit(r,by("clinic",clinic),t));
  types.forEach((type,t)->emit(r,by("category",type),t));
  if(daily)for(int i=0;i<days.length;i++)emit(r,by("date",p.day(i).toString()),days[i]);
  r.count(A+"cancelled_by_reason",by(),reasoned);
  reasons.forEach((reason,n)->r.count(A+"cancelled_by_reason",by("category",reason),n));
  r.count(A+"missed_by_reason",by(),missedReasoned);
  missedReasons.forEach((reason,n)->r.count(A+"missed_by_reason",by("category",reason),n));

  // Waiting time from booking to the visit: only appointments the patient came to (arrived or fulfilled). A moved appointment keeps the time it was first booked.
  boolean anyVisit=false;
  for(var row:jdbc.queryForList("SELECT GROUPING(x.clinic) AS is_total,x.clinic,count(*) AS n,round(avg(x.days)::numeric,2) AS mean_days,"+
    "round((percentile_cont(0.5) WITHIN GROUP (ORDER BY x.days))::numeric,2) AS median_days "+
    "FROM (SELECT CASE WHEN r.resource_type='CLINIC' THEN r.resource_code END AS clinic,"+
    "greatest(extract(epoch FROM (s.starts_at-p.created_at))/86400.0,0)::double precision AS days"+JOIN+
    "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.status IN('ARRIVED','FULFILLED') AND s.starts_at>=? AND s.starts_at<?) x "+
    "GROUP BY GROUPING SETS ((),(x.clinic)) ORDER BY 1 DESC,2",a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end()))){
   boolean all=((Number)row.get("is_total")).intValue()==1;
   if(!all&&row.get("clinic")==null)continue; // resources that are not clinics are in the total only
   anyVisit|=all;
   leadTime(r,all?by():by("clinic",(String)row.get("clinic")),((Number)row.get("n")).longValue(),(BigDecimal)row.get("mean_days"),(BigDecimal)row.get("median_days"));
  }
  if(!anyVisit)leadTime(r,by(),0,null,null);

  // A move is counted when it was recorded, whatever the date of the slot it moved to.
  Long moved=jdbc.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE cell_id=? AND facility_id=? AND lower(aggregate_type)='appointment' "+
   "AND action='RESCHEDULE' AND created_at>=? AND created_at<?",Long.class,a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end()));
  r.count(A+"rescheduled",by(),moved==null?0:moved);

  long added=0;
  Map<String,Long> waitStatus=new TreeMap<>();
  for(var row:jdbc.queryForList("SELECT status,count(*) AS n FROM medicuria_schedule.waitlist WHERE cell_id=? AND facility_id=? AND created_at>=? AND created_at<? GROUP BY 1",
    a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end()))){
   long n=((Number)row.get("n")).longValue();
   added+=n;waitStatus.merge((String)row.get("status"),n,Long::sum);
  }
  r.count(A+"waitlist_added",by(),added);
  waitStatus.forEach((status,n)->r.count(A+"waitlist_added",by("status",status),n));
  Long waiting=jdbc.queryForObject("SELECT count(*) FROM medicuria_schedule.waitlist WHERE cell_id=? AND facility_id=? AND status IN('WAITING','OFFERED')",Long.class,a.cell(),a.facility());
  r.count(A+"waitlist_waiting",by(),waiting==null?0:waiting);

  r.notCaptured(A+"walk_ins","Walk-in attendances (a walk-in is not an appointment)","Consultations sans rendez-vous (une venue sans rendez-vous n'est pas un rendez-vous)","NO_SOURCE_FIELD")
   .notCaptured(A+"by_age_band","Appointments by age band (this service holds only a patient reference)","Rendez-vous par tranche d'âge (ce service ne détient qu'une référence du patient)","NO_SOURCE_FIELD")
   .notCaptured(A+"by_sex","Appointments by sex (this service holds only a patient reference)","Rendez-vous par sexe (ce service ne détient qu'une référence du patient)","NO_SOURCE_FIELD");
  Long overdue=jdbc.queryForObject("SELECT count(*)"+JOIN+"WHERE p.cell_id=? AND p.facility_id=? AND p.status IN('REQUESTED','CONFIRMED') AND s.ends_at<?",Long.class,
   a.cell(),a.facility(),Timestamp.from(cutoff.minus(Duration.ofHours(24))));
  r.quality(A+"not_closed_24h_after_slot","Appointments still requested or confirmed more than 24 hours after their slot ended (all dates)",
   "Rendez-vous encore demandés ou confirmés plus de 24 heures après la fin de leur créneau (toutes dates)",overdue==null?0:overdue);
  return r.build(p,cutoff);
 }

 private static void declare(SchedulingStatisticsReport r){
  r.indicator(A+"booked","Appointments booked for a slot that starts in the period (every status)","Rendez-vous pris pour un créneau qui commence pendant la période (tous statuts)","COUNT","EVENTS")
   .indicator(A+"confirmed","Appointments in status confirmed at cutoff (not yet arrived, cancelled or missed)","Rendez-vous au statut confirmé au moment de la lecture (pas encore arrivés, annulés ou manqués)","COUNT","EVENTS")
   .indicator(A+"arrived","Appointments in status arrived at cutoff (patient arrived, appointment not yet fulfilled)","Rendez-vous au statut arrivé au moment de la lecture (patient arrivé, rendez-vous pas encore honoré)","COUNT","EVENTS")
   .indicator(A+"fulfilled","Appointments fulfilled","Rendez-vous honorés","COUNT","EVENTS")
   .indicator(A+"cancelled","Appointments cancelled","Rendez-vous annulés","COUNT","EVENTS")
   .indicator(A+"missed","Appointments missed (no-show)","Rendez-vous manqués (patient absent)","COUNT","EVENTS")
   .indicator(A+"open_after_slot_end","Appointments still requested, confirmed or arrived at cutoff although their slot had ended","Rendez-vous encore demandés, confirmés ou arrivés au moment de la lecture alors que leur créneau était terminé","COUNT","EVENTS")
   .indicator(A+"no_show_rate","No-show rate: missed appointments divided by arrived, fulfilled and missed appointments","Taux d'absence : rendez-vous manqués divisés par les rendez-vous arrivés, honorés et manqués","PERCENT","EVENTS")
   .indicator(A+"cancelled_by_reason","Appointments cancelled with a recorded reason (category: cancellation reason code)","Rendez-vous annulés avec un motif enregistré (catégorie : code du motif d'annulation)","COUNT","EVENTS")
   .indicator(A+"missed_by_reason","Appointments missed with a recorded reason (category: no-show reason code)","Rendez-vous manqués avec un motif enregistré (catégorie : code du motif d'absence)","COUNT","EVENTS")
   .indicator(A+"booking_to_visit_observations","Attended appointments (arrived or fulfilled) used for the waiting time from booking to visit","Rendez-vous où le patient est venu (arrivé ou honoré) retenus pour le délai entre la prise de rendez-vous et la visite","COUNT","EVENTS")
   .indicator(A+"booking_to_visit_mean_days","Mean waiting time from booking to the visit","Délai moyen entre la prise de rendez-vous et la visite","DAYS","EVENTS")
   .indicator(A+"booking_to_visit_median_days","Median waiting time from booking to the visit","Délai médian entre la prise de rendez-vous et la visite","DAYS","EVENTS")
   .indicator(A+"rescheduled","Appointment moves to another slot recorded in the period","Déplacements de rendez-vous vers un autre créneau enregistrés pendant la période","COUNT","EVENTS")
   .indicator(A+"waitlist_added","Waiting-list entries added in the period (status: their status at cutoff)","Inscriptions sur liste d'attente ajoutées pendant la période (statut : leur statut au moment de la lecture)","COUNT","EVENTS")
   .indicator(A+"waitlist_waiting","Waiting-list entries still waiting or holding an offer at cutoff (all dates)","Inscriptions sur liste d'attente encore en attente ou avec une offre en cours au moment de la lecture (toutes dates)","COUNT","ITEMS");
 }
 private static void leadTime(SchedulingStatisticsReport r,Map<String,String> by,long n,BigDecimal mean,BigDecimal median){
  r.count(A+"booking_to_visit_observations",by,n).statistic(A+"booking_to_visit_mean_days",by,mean,n).statistic(A+"booking_to_visit_median_days",by,median,n);
 }
 /** Writes the figures of one group. */
 private static void emit(SchedulingStatisticsReport r,Map<String,String> by,Tally t){
  r.count(A+"booked",by,t.booked).count(A+"confirmed",by,t.confirmed).count(A+"arrived",by,t.arrived).count(A+"fulfilled",by,t.fulfilled)
   .count(A+"cancelled",by,t.cancelled).count(A+"missed",by,t.missed).count(A+"open_after_slot_end",by,t.open)
   .percent(A+"no_show_rate",by,t.missed,t.expected());
 }
}
