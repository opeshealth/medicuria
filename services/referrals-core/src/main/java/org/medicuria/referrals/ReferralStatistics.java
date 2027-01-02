package org.medicuria.referrals;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import static org.medicuria.referrals.ReferralApplication.*;

/**
 * Hospital statistician, area {@code referrals} (docs/statistics/STATISTICS_CONTRACT.md v1). Read-only aggregates over this service's own tables,
 * inside the same scoped transaction as every other read (restricted role, forced row-level security, own facility only).
 * No query selects a referral id, a patient reference, an actor or a digest: only counts and durations leave this class.
 */
@Component
public class ReferralStatistics{
 /** Views facility aggregates. It opens no referral: every patient-level read still needs m16:read. */
 public static final String PERMISSION="m16:statistics_read";
 public static final List<String> AREAS=List.of("referrals");
 private static final String S="medicuria_referral.";
 private static final String[] DIMS={"facility","category","priority"};
 private static final String DIM_COLUMNS="r.recipient_facility::text AS facility,r.reason_code AS category,coalesce(r.urgency,'unknown') AS priority";
 private static final String JOIN_REFERRAL=" JOIN "+S+"referrals r ON r.cell_id=e.cell_id AND r.facility_id=e.facility_id AND r.id=e.referral_id ";
 /** Step reached (to_status) to indicator. */
 private static final Map<String,String> STEPS=new LinkedHashMap<>();
 static{
  STEPS.put("AUTHORIZED","referrals.authorised");STEPS.put("SENT","referrals.sent");STEPS.put("ACCEPTED","referrals.accepted");
  STEPS.put("REJECTED","referrals.rejected");STEPS.put("TRANSFERRED","referrals.transferred");STEPS.put("ATTENDED","referrals.attended");
  STEPS.put("CLOSED","referrals.closed");STEPS.put("CANCELLED","referrals.cancelled");STEPS.put("WITHDRAWN","referrals.withdrawn");
 }
 private final ReferralStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public ReferralStatistics(ReferralStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}

 public Map<String,Object> areas(Actor a){
  a.require(PERMISSION);
  return Map.of("areas",AREAS);
 }
 /** Builds the referral figures of a period. Needs the statistics right. Counts only, never a patient. */
 public Map<String,Object> area(Actor a,String area,String from,String to,String zone){
  a.require(PERMISSION);
  if(!AREAS.contains(area))throw new StatisticsReport.Refused("unknown_area",404);
  StatisticsReport.Period p=StatisticsReport.period(from,to,zone);
  Instant cutoff=clock.instant();
  return store.scoped(a,()->{
   Map<String,String> groups=ReferralStatisticsSettings.reasonGroups(jdbc);
   StatisticsReport report=declare(new StatisticsReport("referrals",p,cutoff),groups!=null);
   fill(a,report,p,cutoff);
   if(groups!=null)byReasonGroup(a,report,p,groups);
   return report.build();
  });
 }

 static StatisticsReport declare(StatisticsReport r){return declare(r,false);}
 /** {@code grouped}: the hospital has set its reason groups (V007), so referrals.by_reason_group is an indicator instead of not captured. */
 static StatisticsReport declare(StatisticsReport r,boolean grouped){
  r.indicator("referrals.initiated","Outgoing referrals started","Références sortantes initiées","COUNT","EVENTS")
   .indicator("referrals.authorised","Referrals authorised","Références autorisées","COUNT","EVENTS")
   .indicator("referrals.sent","Referrals sent","Références envoyées","COUNT","EVENTS")
   .indicator("referrals.accepted","Referrals accepted by the receiving facility","Références acceptées par l'établissement d'accueil","COUNT","EVENTS")
   .indicator("referrals.rejected","Referrals rejected by the receiving facility","Références refusées par l'établissement d'accueil","COUNT","EVENTS")
   .indicator("referrals.transferred","Patients handed over to the receiving facility","Patients transférés à l'établissement d'accueil","COUNT","EVENTS")
   .indicator("referrals.attended","Referrals attended at the receiving facility","Références honorées dans l'établissement d'accueil","COUNT","EVENTS")
   .indicator("referrals.closed","Referrals completed (closed with feedback)","Références terminées (clôturées avec retour d'information)","COUNT","EVENTS")
   .indicator("referrals.cancelled","Referrals cancelled before sending","Références annulées avant l'envoi","COUNT","EVENTS")
   .indicator("referrals.withdrawn","Referrals withdrawn","Références retirées","COUNT","EVENTS")
   .indicator("referrals.reopened","Rejected referrals reopened as drafts","Références refusées rouvertes en brouillon","COUNT","EVENTS")
   .indicator("referrals.closed_with_returned_advice","Referrals closed with a returned-advice record","Références clôturées avec un avis de retour enregistré","COUNT","EVENTS")
   .indicator("referrals.escalations_raised","Escalations raised on referrals","Escalades signalées sur des références","COUNT","EVENTS")
   .indicator("referrals.awaiting_response","Referrals sent and awaiting a decision at the cutoff","Références envoyées en attente de décision à la date d'arrêt","COUNT","ITEMS")
   .indicator("referrals.awaiting_feedback","Referrals attended and awaiting feedback at the cutoff","Références honorées en attente de retour d'information à la date d'arrêt","COUNT","ITEMS")
   .indicator("referrals.past_response_deadline","Referrals awaiting a decision past their response deadline at the cutoff","Références en attente de décision après l'échéance de réponse à la date d'arrêt","COUNT","ITEMS")
   .indicator("referrals.sent_to_decision_observations","Decisions in the period with a recorded sending time","Décisions de la période avec une heure d'envoi enregistrée","COUNT","EVENTS")
   .indicator("referrals.sent_to_decision_mean_hours","Mean time from sending to decision","Délai moyen entre l'envoi et la décision","HOURS","EVENTS")
   .indicator("referrals.sent_to_decision_median_hours","Median time from sending to decision","Délai médian entre l'envoi et la décision","HOURS","EVENTS")
   .indicator("referrals.sent_to_closed_observations","Closures in the period with a recorded sending time","Clôtures de la période avec une heure d'envoi enregistrée","COUNT","EVENTS")
   .indicator("referrals.sent_to_closed_mean_hours","Mean time from sending to closure","Délai moyen entre l'envoi et la clôture","HOURS","EVENTS")
   .indicator("referrals.sent_to_closed_median_hours","Median time from sending to closure","Délai médian entre l'envoi et la clôture","HOURS","EVENTS")
   .indicator("referrals.acceptance_rate","Share of decisions that were acceptances (accepted divided by accepted and rejected)","Part des décisions qui sont des acceptations (acceptées divisées par acceptées et refusées)","PERCENT","EVENTS")
   .indicator("referrals.rejected_by_reason","Referrals rejected, by the rejection reason code recorded","Références refusées, par code du motif de refus enregistré","COUNT","EVENTS")
   .indicator("referrals.withdrawn_by_reason","Referrals withdrawn, by the withdrawal reason code recorded","Références retirées, par code du motif de retrait enregistré","COUNT","EVENTS")
   .indicator("referrals.decided_within_deadline","Decisions received by the response deadline of the referral","Décisions reçues avant l'échéance de réponse de la référence","COUNT","EVENTS")
   .indicator("referrals.decided_within_deadline_rate","Share of decisions on referrals with a response deadline that were received by that deadline","Part des décisions sur des références avec échéance de réponse reçues avant cette échéance","PERCENT","EVENTS")
   .indicator("referrals.returned_advice_rate","Share of completed referrals closed with a returned-advice record (counter-referral)","Part des références terminées clôturées avec un avis de retour enregistré (contre-référence)","PERCENT","EVENTS")
   .indicator("referrals.sent_to_attended_observations","Attendances in the period with a recorded sending time","Prises en charge de la période avec une heure d'envoi enregistrée","COUNT","EVENTS")
   .indicator("referrals.sent_to_attended_mean_hours","Mean time from sending to attendance at the receiving facility","Délai moyen entre l'envoi et la prise en charge dans l'établissement d'accueil","HOURS","EVENTS")
   .indicator("referrals.sent_to_attended_median_hours","Median time from sending to attendance at the receiving facility","Délai médian entre l'envoi et la prise en charge dans l'établissement d'accueil","HOURS","EVENTS");
  // A referral another hospital of this installation sent here is readable once it was sent (policy received_read, V100). Its steps stay with the sender,
  // so the date is the one on the referral itself. A patient who comes with a paper referral is counted at the emergency desk (triage.emergency_registrations).
  r.indicator("referrals.incoming","Referrals received from other hospitals of this system (by the date the other hospital wrote them; paper referrals are not in this count)",
    "Références reçues d'autres hôpitaux de ce système (à la date de leur rédaction par l'autre hôpital ; les références sur papier ne sont pas dans ce compte)","COUNT","EVENTS")
   .notCaptured("referrals.by_service_referred_to","Referrals by service or specialty referred to (a referral names the receiving facility, not a service)",
    "Références par service ou spécialité de destination (une référence désigne l'établissement d'accueil, pas un service)","NO_SOURCE_FIELD");
  if(grouped)r.indicator("referrals.by_reason_group","Outgoing referrals started, by the hospital's reason group (category: group code; UNMAPPED for a reason code the hospital has not grouped)",
    "Références sortantes initiées, par groupe de motifs de l'hôpital (catégorie : code du groupe ; UNMAPPED pour un code de motif que l'hôpital n'a pas groupé)","COUNT","EVENTS");
  else r.notCaptured("referrals.by_reason_group","Referrals by reason group (each reason code is counted under category; the hospital has not said which codes form a group)",
    "Références par groupe de motifs (chaque code de motif est compté sous catégorie ; l'hôpital n'a pas indiqué quels codes forment un groupe)","NEEDS_HOSPITAL_DEFINITION");
  r.notCaptured("referrals.counter_referral_content","Counter-referral and returned advice content (only its fingerprint is kept here; the text stays with the documents service)",
    "Contenu de la contre-référence et de l'avis de retour (seule son empreinte est conservée ici ; le texte reste dans le service des documents)","NO_SOURCE_FIELD");
  return r;
 }

 /** Computes the figures: what happened during the period, then the position at the moment of the report. */
 private void fill(Actor a,StatisticsReport r,StatisticsReport.Period p,Instant cutoff){
  Timestamp start=Timestamp.from(p.start()),end=Timestamp.from(p.end()),now=Timestamp.from(cutoff);
  r.spread("referrals.initiated",jdbc.queryForList("SELECT "+DIM_COLUMNS+",count(*) AS n FROM "+S+"referrals r "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.created_at>=? AND r.created_at<? GROUP BY 1,2,3",a.cell(),a.facility(),start,end),"n",DIMS);

  // Row-level security shows a received referral only once it was sent. "facility" is the hospital that sent it.
  r.spread("referrals.incoming",jdbc.queryForList("SELECT r.facility_id::text AS facility,r.reason_code AS category,coalesce(r.urgency,'unknown') AS priority,count(*) AS n FROM "+S+"referrals r "+
   "WHERE r.cell_id=? AND r.recipient_facility=? AND r.facility_id<>? AND r.created_at>=? AND r.created_at<? GROUP BY 1,2,3",a.cell(),a.facility(),a.facility(),start,end),"n",DIMS);

  // Steps come from the immutable transition history, so a referral that was reopened and sent again counts once for each time it reached the step.
  List<Map<String,Object>> steps=jdbc.queryForList("SELECT CASE WHEN e.to_status='DRAFT' THEN 'REOPENED' ELSE e.to_status END AS step,"+DIM_COLUMNS+",count(*) AS n,"+
   "count(*) FILTER (WHERE e.to_status='CLOSED' AND d.returned_advice_sha256 IS NOT NULL) AS advice "+
   "FROM "+S+"transition_events e"+JOIN_REFERRAL+
   "LEFT JOIN "+S+"transition_details d ON d.cell_id=e.cell_id AND d.facility_id=e.facility_id AND d.referral_id=e.referral_id AND d.version=e.version "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.occurred_at>=? AND e.occurred_at<? "+
   "AND (e.to_status IN('AUTHORIZED','SENT','ACCEPTED','REJECTED','TRANSFERRED','ATTENDED','CLOSED','CANCELLED','WITHDRAWN') OR (e.to_status='DRAFT' AND e.version>1)) "+
   "GROUP BY 1,2,3,4",a.cell(),a.facility(),start,end);
  STEPS.forEach((status,indicator)->r.spread(indicator,only(steps,status),"n",DIMS));
  r.spread("referrals.reopened",only(steps,"REOPENED"),"n",DIMS);
  r.spread("referrals.closed_with_returned_advice",only(steps,"CLOSED"),"advice",DIMS);
  r.ratio("referrals.returned_advice_rate",Map.of(),BigDecimal.valueOf(sum(only(steps,"CLOSED"),"advice")),BigDecimal.valueOf(sum(only(steps,"CLOSED"),"n")),1);

  // Outcome of the receiving facility's review: the facility total and one rate for each priority that had a decision.
  Map<String,long[]> decisions=new TreeMap<>();
  long accepted=0,rejected=0;
  for(Map<String,Object> c:steps){
   boolean yes="ACCEPTED".equals(c.get("step"));
   if(!yes&&!"REJECTED".equals(c.get("step")))continue;
   long n=((Number)c.get("n")).longValue();
   if(yes)accepted+=n;else rejected+=n;
   decisions.computeIfAbsent(String.valueOf(c.get("priority")),k->new long[2])[yes?0:1]+=n;
  }
  r.ratio("referrals.acceptance_rate",Map.of(),BigDecimal.valueOf(accepted),BigDecimal.valueOf(accepted+rejected),1);
  decisions.forEach((priority,n)->r.ratio("referrals.acceptance_rate",Map.of("priority",priority),BigDecimal.valueOf(n[0]),BigDecimal.valueOf(n[0]+n[1]),1));

  // The reason is the governed code written on the immutable transition; the database refuses a rejection or a withdrawal without one.
  List<Map<String,Object>> reasons=jdbc.queryForList("SELECT e.to_status AS step,coalesce(e.reason_code,'unknown') AS code,count(*) AS n FROM "+S+"transition_events e "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.to_status IN('REJECTED','WITHDRAWN') AND e.occurred_at>=? AND e.occurred_at<? GROUP BY 1,2",a.cell(),a.facility(),start,end);
  r.spread("referrals.rejected_by_reason",only(reasons,"REJECTED"),"n","code");
  r.spread("referrals.withdrawn_by_reason",only(reasons,"WITHDRAWN"),"n","code");

  // A referral created before response deadlines existed has none: it is left out of the rate, never counted as late.
  List<Map<String,Object>> deadlines=jdbc.queryForList("SELECT coalesce(r.urgency,'unknown') AS priority,count(*) FILTER (WHERE r.response_deadline IS NOT NULL) AS due,"+
   "count(*) FILTER (WHERE e.occurred_at<=r.response_deadline) AS on_time FROM "+S+"transition_events e"+JOIN_REFERRAL+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.to_status IN('ACCEPTED','REJECTED') AND e.occurred_at>=? AND e.occurred_at<? GROUP BY 1",a.cell(),a.facility(),start,end);
  r.spread("referrals.decided_within_deadline",deadlines,"on_time","priority");
  r.ratio("referrals.decided_within_deadline_rate",Map.of(),BigDecimal.valueOf(sum(deadlines,"on_time")),BigDecimal.valueOf(sum(deadlines,"due")),1);
  for(Map<String,Object> c:deadlines){
   long due=((Number)c.get("due")).longValue();
   if(due>0)r.ratio("referrals.decided_within_deadline_rate",Map.of("priority",String.valueOf(c.get("priority"))),BigDecimal.valueOf(((Number)c.get("on_time")).longValue()),BigDecimal.valueOf(due),1);
  }

  r.spread("referrals.escalations_raised",jdbc.queryForList("SELECT "+DIM_COLUMNS+",count(*) AS n FROM "+S+"referral_escalations e"+JOIN_REFERRAL+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.raised_at>=? AND e.raised_at<? GROUP BY 1,2,3",a.cell(),a.facility(),start,end),"n",DIMS);

  // Position at the cutoff: the present state of each referral, whatever the period.
  Timestamp sentBefore=Timestamp.from(cutoff.minus(Duration.ofDays(7))),attendedBefore=Timestamp.from(cutoff.minus(Duration.ofDays(30)));
  List<Map<String,Object>> open=jdbc.queryForList("SELECT "+DIM_COLUMNS+","+
   "count(*) FILTER (WHERE r.status='SENT') AS awaiting_response,"+
   "count(*) FILTER (WHERE r.status='ATTENDED') AS awaiting_feedback,"+
   "count(*) FILTER (WHERE r.status='SENT' AND r.response_deadline<?) AS past_deadline,"+
   "count(*) FILTER (WHERE r.status='SENT' AND s.sent_at<?) AS stale_sent,"+
   "count(*) FILTER (WHERE r.status='ATTENDED' AND r.attended_at<?) AS stale_attended "+
   "FROM "+S+"referrals r LEFT JOIN LATERAL (SELECT max(e.occurred_at) AS sent_at FROM "+S+"transition_events e "+
   "WHERE e.cell_id=r.cell_id AND e.facility_id=r.facility_id AND e.referral_id=r.id AND e.to_status='SENT') s ON true "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.status IN('SENT','ATTENDED') GROUP BY 1,2,3",now,sentBefore,attendedBefore,a.cell(),a.facility());
  r.spread("referrals.awaiting_response",open,"awaiting_response",DIMS);
  r.spread("referrals.awaiting_feedback",open,"awaiting_feedback",DIMS);
  r.spread("referrals.past_response_deadline",open,"past_deadline",DIMS);

  durations(a,r,"referrals.sent_to_decision","'ACCEPTED','REJECTED'",start,end);
  durations(a,r,"referrals.sent_to_closed","'CLOSED'",start,end);
  durations(a,r,"referrals.sent_to_attended","'ATTENDED'",start,end);

  r.quality("referrals.sent_over_7_days_without_decision","Referrals sent more than 7 days ago with no decision",
   "Références envoyées depuis plus de 7 jours sans décision",sum(open,"stale_sent"));
  r.quality("referrals.attended_over_30_days_not_closed","Referrals attended more than 30 days ago and not closed",
   "Références honorées depuis plus de 30 jours et non clôturées",sum(open,"stale_attended"));
  r.quality("referrals.escalations_unacknowledged","Escalations not yet acknowledged","Escalades non encore prises en compte",
   jdbc.queryForObject("SELECT count(*) FROM "+S+"referral_escalations WHERE cell_id=? AND facility_id=? AND acknowledged_at IS NULL",Long.class,a.cell(),a.facility()));
 }

 /**
  * Outgoing referrals started in the period, counted under the hospital's group of their reason code. A code the hospital has not grouped is
  * counted under UNMAPPED, never dropped, and the number of such codes is a data-quality figure.
  */
 private void byReasonGroup(Actor a,StatisticsReport r,StatisticsReport.Period p,Map<String,String> groups){
  List<Map<String,Object>> codes=jdbc.queryForList("SELECT r.reason_code AS code,count(*) AS n FROM "+S+"referrals r "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.created_at>=? AND r.created_at<? GROUP BY 1",a.cell(),a.facility(),Timestamp.from(p.start()),Timestamp.from(p.end()));
  List<Map<String,Object>> cells=new ArrayList<>();
  long ungrouped=0;
  for(Map<String,Object> c:codes){
   String group=groups.get(String.valueOf(c.get("code")));
   if(group==null){group=ReferralStatisticsSettings.UNMAPPED;ungrouped++;}
   cells.add(Map.of("category",group,"n",c.get("n")));
  }
  r.spread("referrals.by_reason_group",cells,"n","category");
  r.quality("referrals.reason_codes_without_group","Referral reason codes used in the period that the hospital has not put in a reason group",
   "Codes de motif de référence utilisés pendant la période que l'hôpital n'a placés dans aucun groupe de motifs",ungrouped);
 }

 /**
  * Hours from the last sending before the step to the step itself, for steps reached in the period: facility total and by priority.
  * {@code statuses} is a fixed SQL list from this class, never caller input.
  */
 private void durations(Actor a,StatisticsReport r,String prefix,String statuses,Timestamp start,Timestamp end){
  List<Map<String,Object>> cells=jdbc.queryForList("SELECT GROUPING(x.priority) AS is_total,x.priority,count(*) AS n,"+
   "round(coalesce(sum(x.hours),0)::numeric,2) AS total_hours,round((percentile_cont(0.5) WITHIN GROUP (ORDER BY x.hours))::numeric,2) AS median_hours "+
   "FROM (SELECT coalesce(r.urgency,'unknown') AS priority,(extract(epoch FROM (e.occurred_at-s.sent_at))/3600.0)::double precision AS hours "+
   "FROM "+S+"transition_events e"+JOIN_REFERRAL+
   "JOIN LATERAL (SELECT max(b.occurred_at) AS sent_at FROM "+S+"transition_events b WHERE b.cell_id=e.cell_id AND b.facility_id=e.facility_id "+
   "AND b.referral_id=e.referral_id AND b.to_status='SENT' AND b.version<e.version) s ON s.sent_at IS NOT NULL "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.to_status IN("+statuses+") AND e.occurred_at>=? AND e.occurred_at<?) x "+
   "GROUP BY GROUPING SETS ((),(x.priority)) ORDER BY 1 DESC,2",a.cell(),a.facility(),start,end);
  boolean total=false;
  for(Map<String,Object> c:cells){
   boolean all=((Number)c.get("is_total")).intValue()==1;
   total|=all;
   duration(r,prefix,all?Map.of():Map.of("priority",String.valueOf(c.get("priority"))),((Number)c.get("n")).longValue(),
    (BigDecimal)c.get("total_hours"),(BigDecimal)c.get("median_hours"));
  }
  if(!total)duration(r,prefix,Map.of(),0,BigDecimal.ZERO,null);
 }
 private static void duration(StatisticsReport r,String prefix,Map<String,String> breakdown,long n,BigDecimal totalHours,BigDecimal medianHours){
  r.count(prefix+"_observations",breakdown,n);
  r.ratio(prefix+"_mean_hours",breakdown,totalHours,BigDecimal.valueOf(n),2);
  r.statistic(prefix+"_median_hours",breakdown,medianHours,n);
 }
 private static List<Map<String,Object>> only(List<Map<String,Object>> cells,String step){
  return cells.stream().filter(c->step.equals(c.get("step"))).toList();
 }
 private static long sum(List<Map<String,Object>> cells,String column){
  return cells.stream().mapToLong(c->((Number)c.get(column)).longValue()).sum();
 }
}
