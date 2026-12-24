package org.medicuria.programmes;

import static org.medicuria.programmes.Domain.*;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;

/**
 * Hospital statistician, area {@code programmes} (docs/statistics/STATISTICS_CONTRACT.md v1). Read-only aggregates over the surveillance kernel and
 * the programme records of this service, inside the same scoped transaction as every other read (restricted role, forced row-level security, own
 * facility only). No query selects a case id, an episode reference, a patient reference, an area or a reason: only codes and counts leave this class.
 * <p>Nothing is shipped: the conditions, classifications, programme tags, notification delays, report roster, malaria test codes and the result
 * codes that count as positive are the hospital's approved values. Until the hospital approves a condition the rows are zero and the answer says so
 * under notCaptured; a figure that needs an approved list is not shown at all until that list is approved.
 */
@Service
public class ProgrammeStatistics {
 public static final List<String> AREAS=List.of("programmes");
 static final String S="medicuria_programmes.";
 /** A case tagged with a programme through the approved (ACTIVE) condition of its code; one row for each programme tag. */
 private static final String TAGGED=" JOIN "+S+"sur_conditions k ON k.cell_id=c.cell_id AND k.facility_id=c.facility_id AND k.code=c.condition_code AND k.status='ACTIVE' "+
  "CROSS JOIN LATERAL unnest(k.programmes) AS p(programme) ";
 private final Db db;
 public ProgrammeStatistics(Db db){this.db=db;}

 public Map<String,Object> areas(Actor a){
  a.require(Perm.STATISTICS_READ);
  return Db.m("areas",AREAS);
 }
 /** The programme figures of a period: totals only, no patient. Needs STATISTICS_READ. */
 public Map<String,Object> area(Actor a,String area,String from,String to,String zone){
  a.require(Perm.STATISTICS_READ);
  if(!AREAS.contains(area))throw new StatisticsReport.Refused("unknown_area",404);
  StatisticsReport.Period p=StatisticsReport.period(from,to,zone);
  Instant cutoff=db.clock.instant();
  StatisticsReport report=declare(new StatisticsReport("programmes",p,cutoff));
  return db.scoped(a,()->{fill(a,report,p,cutoff);return report.build();});
 }

 static StatisticsReport declare(StatisticsReport r){
  r.indicator("programmes.cases_observed","Surveillance cases first observed","Cas de surveillance observés pour la première fois","COUNT","EVENTS")
   .indicator("programmes.cases_notified","Surveillance cases notified","Cas de surveillance notifiés","COUNT","EVENTS")
   .indicator("programmes.notification_overdue","Cases whose notification is overdue at the cutoff","Cas dont la notification est en retard à la date d'arrêt","COUNT","ITEMS")
   .indicator("programmes.reports_expected","Periodic reports due","Rapports périodiques attendus","COUNT","ITEMS")
   .indicator("programmes.reports_submitted","Periodic reports submitted","Rapports périodiques soumis","COUNT","ITEMS")
   .indicator("programmes.reports_submitted_on_time","Periodic reports submitted by their due date","Rapports périodiques soumis dans les délais","COUNT","ITEMS")
   .indicator("programmes.reports_zero_attested","Periodic reports submitted as an attested zero report","Rapports périodiques soumis comme rapport zéro attesté","COUNT","ITEMS")
   .indicator("programmes.reports_submitted_rate","Share of due reports submitted","Part des rapports attendus qui ont été soumis","PERCENT","ITEMS")
   .indicator("programmes.reports_on_time_rate","Share of due reports submitted by their due date","Part des rapports attendus soumis dans les délais","PERCENT","ITEMS")
   .indicator("programmes.programme_cases","Cases of conditions tagged with a programme (not discarded or retracted)","Cas d'affections rattachées à un programme (ni écartés ni retirés)","COUNT","EVENTS")
   .indicator("programmes.cases_with_linked_lab_result","Programme cases with a linked laboratory result","Cas de programme avec un résultat de laboratoire lié","COUNT","EVENTS")
   .indicator("programmes.cases_with_linked_treatment","Programme cases with a linked prescription or dispense","Cas de programme avec une prescription ou une dispensation liée","COUNT","EVENTS")
   .indicator("programmes.cases_with_linked_admission","Programme cases with a linked admission","Cas de programme avec une hospitalisation liée","COUNT","EVENTS")
   .indicator("programmes.outcomes_died","Programme cases with a reviewed outcome of death","Cas de programme dont l'issue vérifiée est le décès","COUNT","EVENTS")
   .indicator("programmes.interventions_delivered","Programme interventions delivered","Interventions de programme réalisées","COUNT","EVENTS")
   .indicator("programmes.interventions_not_delivered","Programme interventions recorded as not delivered","Interventions de programme enregistrées comme non réalisées","COUNT","EVENTS")
   .indicator("programmes.cases_notified_acknowledged","Notified cases whose notification the health exchange acknowledged (received, applied or reconciled)",
    "Cas notifiés dont la notification a été accusée par la plateforme d'échange sanitaire (reçue, appliquée ou rapprochée)","COUNT","EVENTS")
   .indicator("programmes.programme_cases_confirmed","Confirmed cases of conditions tagged with a programme","Cas confirmés d'affections rattachées à un programme","COUNT","EVENTS")
   .indicator("programmes.programme_cases_by_classification","Programme cases by approved classification (category: programme, code: classification; simple and severe malaria where the approved classifications separate them)",
    "Cas de programme par classification approuvée (catégorie : programme, code : classification ; paludisme simple et grave si les classifications approuvées les distinguent)","COUNT","EVENTS")
   .indicator("programmes.outcomes_reviewed","Programme cases by reviewed outcome","Cas de programme par issue vérifiée","COUNT","EVENTS")
   .indicator("programmes.programme_outcomes_reviewed","Cases of conditions tagged with a programme, by reviewed outcome (category: programme, outcome: recovered, died, transferred out, lost to follow-up or on treatment)",
    "Cas d'affections rattachées à un programme, par issue vérifiée (catégorie : programme, issue : guéri, décédé, transféré, perdu de vue ou sous traitement)","COUNT","EVENTS");
  // Tuberculosis, HIV and the other programmes share the surveillance case record: their case counts, confirmed cases, linked results and treatments
  // and reviewed outcomes are the rows of the programme figures for the programme code the hospital put on its conditions. What is listed here is
  // what no table of this service holds.
  r.notCaptured("programmes.tuberculosis","Tuberculosis test volumes and positivity, treatment start dates and cohort outcomes by registration group "+
     "(laboratory results are relayed here only for the approved malaria test list, and no tuberculosis register with treatment start or registration group is kept; "+
     "case counts, linked results and treatments and reviewed outcomes are under the programme figures)",
    "Volume et positivité des tests de la tuberculose, dates de mise sous traitement et issues de cohorte par groupe d'enregistrement "+
     "(les résultats de laboratoire ne sont relayés ici que pour la liste approuvée des tests du paludisme, et aucun registre de la tuberculose avec mise sous traitement ou groupe d'enregistrement n'est tenu ; "+
     "le nombre de cas, les résultats et traitements liés et les issues vérifiées figurent dans les chiffres par programme)","NO_SOURCE_FIELD")
   .notCaptured("programmes.hiv","HIV tests done, positive tests, antiretroviral treatment starts and people currently on treatment "+
     "(no HIV testing register or treatment start record is kept here, and laboratory results are relayed only for the approved malaria test list; "+
     "case counts, linked treatments and reviewed outcomes are under the programme figures)",
    "Tests du VIH réalisés, tests positifs, mises sous traitement antirétroviral et personnes actuellement sous traitement "+
     "(aucun registre de dépistage du VIH ni enregistrement de mise sous traitement n'est tenu ici, et les résultats de laboratoire ne sont relayés que pour la liste approuvée des tests du paludisme ; "+
     "le nombre de cas, les traitements liés et les issues vérifiées figurent dans les chiffres par programme)","NO_SOURCE_FIELD")
   .notCaptured("programmes.pmtct","Prevention of mother-to-child transmission indicators (no record of the mother and infant pair is kept here)",
    "Indicateurs de prévention de la transmission mère-enfant (aucun enregistrement du couple mère-enfant n'est conservé ici)","NO_SOURCE_FIELD")
   .notCaptured("programmes.vaccination_by_antigen_dose_age","Vaccinations by antigen, dose and age (no vaccination record is kept here)",
    "Vaccinations par antigène, dose et âge (aucun enregistrement de vaccination n'est conservé ici)","NO_SOURCE_FIELD")
   .notCaptured("programmes.vaccine_stock_wastage","Vaccine stock and wastage (stock is held by pharmacy and general stores)",
    "Stock et pertes de vaccins (le stock est tenu par la pharmacie et les magasins généraux)","NO_SOURCE_FIELD")
   .notCaptured("programmes.nutrition","Nutrition programme indicators (no screening, admission or discharge record of the nutrition programme is kept here)",
    "Indicateurs du programme nutrition (aucun enregistrement de dépistage, d'admission ou de sortie du programme nutrition n'est conservé ici)","NO_SOURCE_FIELD");
  return r;
 }

 /** Counts the figures from the surveillance and report tables of this hospital. */
 private void fill(Actor a,StatisticsReport r,StatisticsReport.Period p,Instant cutoff){
  Timestamp start=Timestamp.from(p.start()),end=Timestamp.from(p.end()),now=Timestamp.from(cutoff);
  var jdbc=db.jdbc;
  if(jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_conditions WHERE cell_id=? AND facility_id=? AND status='ACTIVE'",Long.class,a.cell(),a.facility())==0)
   r.notCaptured("programmes.condition_list","Surveillance figures: the hospital has not approved its list of conditions",
    "Chiffres de surveillance : l'hôpital n'a pas approuvé sa liste d'affections","NEEDS_HOSPITAL_DEFINITION");

  List<Map<String,Object>> cases=jdbc.queryForList("SELECT c.condition_code AS code,c.state AS status,coalesce(c.classification,'unclassified') AS category,"+
   "count(*) AS n,count(*) FILTER (WHERE c.synthetic) AS synthetic FROM "+S+"sur_cases c "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.first_observed_at>=? AND c.first_observed_at<? GROUP BY 1,2,3",a.cell(),a.facility(),start,end);
  r.spread("programmes.cases_observed",cases,"n","code","status","category");

  // A case notified again after a correction counts once.
  r.spread("programmes.cases_notified",jdbc.queryForList("SELECT c.condition_code AS code,count(DISTINCT v.case_id) AS n FROM "+S+"sur_case_revisions v "+
   "JOIN "+S+"sur_cases c ON c.cell_id=v.cell_id AND c.facility_id=v.facility_id AND c.id=v.case_id "+
   "WHERE v.cell_id=? AND v.facility_id=? AND v.action='NOTIFIED' AND v.recorded_at>=? AND v.recorded_at<? GROUP BY 1",a.cell(),a.facility(),start,end),"n","code");

  // The notification leaves through the exchange outbox; its message state says whether the receiver answered. A message still queued, in retry,
  // rejected or quarantined is not acknowledged. A case notified again after a correction counts once.
  r.spread("programmes.cases_notified_acknowledged",jdbc.queryForList("SELECT c.condition_code AS code,count(DISTINCT v.case_id) AS n FROM "+S+"sur_case_revisions v "+
   "JOIN "+S+"sur_cases c ON c.cell_id=v.cell_id AND c.facility_id=v.facility_id AND c.id=v.case_id "+
   "JOIN "+S+"outbox_messages o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.event_id=v.event_id "+
   "WHERE v.cell_id=? AND v.facility_id=? AND v.action='NOTIFIED' AND v.recorded_at>=? AND v.recorded_at<? AND o.state IN('received','applied','reconciled') GROUP BY 1",
   a.cell(),a.facility(),start,end),"n","code");

  // Position at the cutoff, whatever the period: the approved delay of the condition has passed and no notification was recorded.
  r.spread("programmes.notification_overdue",jdbc.queryForList("SELECT c.condition_code AS code,count(*) AS n FROM "+S+"sur_cases c "+
   "JOIN "+S+"sur_conditions k ON k.cell_id=c.cell_id AND k.facility_id=c.facility_id AND k.code=c.condition_code AND k.status='ACTIVE' "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.notified_revision IS NULL AND c.state NOT IN('discarded','retracted') "+
   "AND c.first_observed_at+make_interval(hours=>k.notify_within_hours)<? GROUP BY 1",a.cell(),a.facility(),now),"n","code");

  // Reports of the roster that fall due in the period. A superseded revision was submitted before it was replaced.
  List<Map<String,Object>> reports=jdbc.queryForList("SELECT r.report_code AS code,count(*) AS expected,"+
   "count(*) FILTER (WHERE s.submissions>0) AS submitted,count(*) FILTER (WHERE s.submissions>0 AND s.first_submitted<=r.due_at) AS on_time,"+
   "count(*) FILTER (WHERE s.zero) AS zero FROM "+S+"sur_report_roster r "+
   "LEFT JOIN LATERAL (SELECT count(*) AS submissions,min(v.decided_at) AS first_submitted,"+
   "coalesce(bool_or(v.status='SUBMITTED' AND v.zero_attestation IS TRUE),false) AS zero FROM "+S+"sur_report_revisions v "+
   "WHERE v.cell_id=r.cell_id AND v.facility_id=r.facility_id AND v.roster_id=r.id AND v.status IN('SUBMITTED','SUPERSEDED')) s ON true "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.due_at>=? AND r.due_at<? GROUP BY 1",a.cell(),a.facility(),start,end);
  r.spread("programmes.reports_expected",reports,"expected","code");
  r.spread("programmes.reports_submitted",reports,"submitted","code");
  r.spread("programmes.reports_submitted_on_time",reports,"on_time","code");
  r.spread("programmes.reports_zero_attested",reports,"zero","code");
  BigDecimal expected=BigDecimal.valueOf(sum(reports,"expected"));
  r.ratio("programmes.reports_submitted_rate",Map.of(),BigDecimal.valueOf(sum(reports,"submitted")),expected,1);
  r.ratio("programmes.reports_on_time_rate",Map.of(),BigDecimal.valueOf(sum(reports,"on_time")),expected,1);

  // Cases of conditions the hospital tagged with a programme. A link is a reference to the owner module's record: it says the record exists, not what it holds.
  List<Map<String,Object>> tagged=jdbc.queryForList("SELECT GROUPING(x.programme) AS is_total,x.programme AS category,count(DISTINCT x.id) AS cases,"+
   "count(DISTINCT x.id) FILTER (WHERE x.lab) AS lab,count(DISTINCT x.id) FILTER (WHERE x.treatment) AS treatment,count(DISTINCT x.id) FILTER (WHERE x.admission) AS admission "+
   "FROM (SELECT c.id,p.programme,"+linked("'LAB_RESULT'")+" AS lab,"+linked("'PRESCRIPTION','DISPENSE'")+" AS treatment,"+linked("'ADMISSION'")+" AS admission "+
   "FROM "+S+"sur_cases c"+TAGGED+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.state NOT IN('discarded','retracted') AND c.first_observed_at>=? AND c.first_observed_at<?) x "+
   "GROUP BY GROUPING SETS ((),(x.programme)) ORDER BY 1 DESC,2",a.cell(),a.facility(),start,end);
  grouped(r,"programmes.programme_cases",tagged,"cases");
  grouped(r,"programmes.cases_with_linked_lab_result",tagged,"lab");
  grouped(r,"programmes.cases_with_linked_treatment",tagged,"treatment");
  grouped(r,"programmes.cases_with_linked_admission",tagged,"admission");
  if(jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_conditions WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND cardinality(programmes)>0",Long.class,a.cell(),a.facility())==0)
   r.notCaptured("programmes.programme_tags","Programme figures: no approved condition is tagged with a programme",
    "Chiffres par programme : aucune affection approuvée n'est rattachée à un programme","NEEDS_HOSPITAL_DEFINITION");

  // The classification is one of the codes the hospital approved for the condition; nothing here decides which code means simple or severe.
  boolean total=false;
  for(Map<String,Object> c:jdbc.queryForList("SELECT GROUPING(x.programme) AS is_total,GROUPING(x.classification) AS no_classification,x.programme AS category,x.classification AS code,"+
    "count(DISTINCT x.id) AS cases,count(DISTINCT x.id) FILTER (WHERE x.state='confirmed') AS confirmed "+
    "FROM (SELECT c.id,p.programme,c.state,coalesce(c.classification,'unclassified') AS classification FROM "+S+"sur_cases c"+TAGGED+
    "WHERE c.cell_id=? AND c.facility_id=? AND c.state NOT IN('discarded','retracted') AND c.first_observed_at>=? AND c.first_observed_at<?) x "+
    "GROUP BY GROUPING SETS ((),(x.programme),(x.programme,x.classification)) ORDER BY 1 DESC,2 DESC,3,4",a.cell(),a.facility(),start,end)){
   long counted=((Number)c.get("cases")).longValue(),confirmed=((Number)c.get("confirmed")).longValue();
   if(((Number)c.get("is_total")).intValue()==1){
    total=true;
    r.count("programmes.programme_cases_confirmed",Map.of(),confirmed);r.count("programmes.programme_cases_by_classification",Map.of(),counted);
   }else if(((Number)c.get("no_classification")).intValue()==1)r.count("programmes.programme_cases_confirmed",Map.of("category",String.valueOf(c.get("category"))),confirmed);
   else r.count("programmes.programme_cases_by_classification",Map.of("category",String.valueOf(c.get("category")),"code",String.valueOf(c.get("code"))),counted);
  }
  if(!total){r.count("programmes.programme_cases_confirmed",Map.of(),0);r.count("programmes.programme_cases_by_classification",Map.of(),0);}

  // The outcome in force: REVIEWED by a second person, dated inside the period.
  grouped(r,"programmes.outcomes_died",jdbc.queryForList("SELECT GROUPING(x.programme) AS is_total,x.programme AS category,count(DISTINCT x.id) AS n "+
   "FROM (SELECT c.id,p.programme FROM "+S+"episode_outcomes o JOIN "+S+"sur_cases c ON c.cell_id=o.cell_id AND c.facility_id=o.facility_id AND c.id=o.case_id"+TAGGED+
   "WHERE o.cell_id=? AND o.facility_id=? AND o.outcome='DIED' AND o.status='REVIEWED' AND o.outcome_date>=? AND o.outcome_date<=?) x "+
   "GROUP BY GROUPING SETS ((),(x.programme)) ORDER BY 1 DESC,2",a.cell(),a.facility(),Date.valueOf(p.from()),Date.valueOf(p.to())),"n");

  // One REVIEWED revision is in force for a case at a time; an outcome still unknown has no date and is not counted.
  r.spread("programmes.outcomes_reviewed",jdbc.queryForList("SELECT o.outcome AS outcome,count(DISTINCT o.case_id) AS n FROM "+S+"episode_outcomes o "+
   "WHERE o.cell_id=? AND o.facility_id=? AND o.status='REVIEWED' AND o.outcome<>'UNKNOWN' AND o.outcome_date>=? AND o.outcome_date<=? GROUP BY 1",
   a.cell(),a.facility(),Date.valueOf(p.from()),Date.valueOf(p.to())),"n","outcome");

  // The same reviewed outcomes for cases of conditions tagged with a programme: tuberculosis and HIV treatment outcomes where the hospital tagged those
  // conditions. A case tagged with two programmes counts once in the facility total.
  boolean outcomeTotal=false;
  for(Map<String,Object> c:jdbc.queryForList("SELECT GROUPING(x.programme) AS is_total,GROUPING(x.outcome) AS no_outcome,x.programme AS category,x.outcome AS outcome,"+
    "count(DISTINCT x.id) AS n FROM (SELECT c.id,p.programme,o.outcome FROM "+S+"episode_outcomes o "+
    "JOIN "+S+"sur_cases c ON c.cell_id=o.cell_id AND c.facility_id=o.facility_id AND c.id=o.case_id"+TAGGED+
    "WHERE o.cell_id=? AND o.facility_id=? AND o.status='REVIEWED' AND o.outcome<>'UNKNOWN' AND o.outcome_date>=? AND o.outcome_date<=?) x "+
    "GROUP BY GROUPING SETS ((),(x.programme),(x.programme,x.outcome)) ORDER BY 1 DESC,2 DESC,3,4",a.cell(),a.facility(),Date.valueOf(p.from()),Date.valueOf(p.to()))){
   long n=((Number)c.get("n")).longValue();
   if(((Number)c.get("is_total")).intValue()==1){outcomeTotal=true;r.count("programmes.programme_outcomes_reviewed",Map.of(),n);}
   else if(((Number)c.get("no_outcome")).intValue()==1)r.count("programmes.programme_outcomes_reviewed",Map.of("category",String.valueOf(c.get("category"))),n);
   else r.count("programmes.programme_outcomes_reviewed",Map.of("category",String.valueOf(c.get("category")),"outcome",String.valueOf(c.get("outcome"))),n);
  }
  if(!outcomeTotal)r.count("programmes.programme_outcomes_reviewed",Map.of(),0);

  // The product is a code of the approved PRODUCT list: antenatal preventive treatment and campaign products are counted by that code.
  List<Map<String,Object>> interventions=jdbc.queryForList("SELECT i.kind AS category,i.product_code AS product,count(*) FILTER (WHERE i.delivery_status='DELIVERED') AS delivered,"+
   "count(*) FILTER (WHERE i.delivery_status='NOT_DELIVERED') AS not_delivered,count(*) FILTER (WHERE i.synthetic) AS synthetic FROM "+S+"interventions i "+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.status='RECORDED' AND i.delivered_at>=? AND i.delivered_at<? GROUP BY 1,2",a.cell(),a.facility(),start,end);
  r.spread("programmes.interventions_delivered",interventions,"delivered","category","product");
  r.spread("programmes.interventions_not_delivered",interventions,"not_delivered","category","product");

  long syntheticTests=malariaTests(a,r,start,end);

  r.quality("programmes.cases_under_review_over_7_days","Cases still under review more than 7 days after they were first observed",
   "Cas toujours en cours d'examen plus de 7 jours après leur première observation",
   jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_cases WHERE cell_id=? AND facility_id=? AND state='under_review' AND first_observed_at<?",Long.class,
    a.cell(),a.facility(),Timestamp.from(cutoff.minus(Duration.ofDays(7)))));
  r.quality("programmes.reports_overdue","Periodic reports past their due date and not submitted","Rapports périodiques en retard et non soumis",
   jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_report_roster r WHERE r.cell_id=? AND r.facility_id=? AND r.due_at<? AND NOT EXISTS(SELECT 1 FROM "+S+"sur_report_revisions v "+
    "WHERE v.cell_id=r.cell_id AND v.facility_id=r.facility_id AND v.roster_id=r.id AND v.status IN('SUBMITTED','SUPERSEDED'))",Long.class,a.cell(),a.facility(),now));
  r.quality("programmes.synthetic_records_in_period","Records marked as not about a real patient, counted in this period",
   "Enregistrements marqués synthétiques (données de test) comptés dans cette période",sum(cases,"synthetic")+sum(interventions,"synthetic")+syntheticTests);
 }

 /**
  * Malaria tests with a verified result relayed by the laboratory (MAL-F-P04): the result in force (a corrected result replaces the one before), dated
  * by the time the laboratory observed it. The test code is one of the approved TEST list and the interpretation is the code the laboratory sent.
  * Which interpretation codes count as positive is the hospital's approved POSITIVE_RESULT list; with no such list the positive count and the
  * positivity rate are not shown, never zero. Returns how many of the counted results are marked synthetic.
  */
 private long malariaTests(Actor a,StatisticsReport r,Timestamp start,Timestamp end){
  var jdbc=db.jdbc;
  List<Map<String,Object>> tests=jdbc.queryForList("SELECT l.test_code AS code,coalesce(o.payload->>'interpretation','unknown') AS outcome,count(*) AS n,"+
   "count(*) FILTER (WHERE o.synthetic) AS synthetic FROM "+S+"care_links l "+
   "JOIN "+S+"outbox_messages o ON o.cell_id=l.cell_id AND o.facility_id=l.facility_id AND o.event_id=l.event_id "+
   "WHERE l.cell_id=? AND l.facility_id=? AND l.kind='LAB_RESULT' AND l.status='ACTIVE' AND o.observed_at>=? AND o.observed_at<? GROUP BY 1,2",a.cell(),a.facility(),start,end);
  if(tests.isEmpty()&&approvedCodes(a,"TEST").isEmpty()){
   r.notCaptured("programmes.malaria_tests_resulted","Malaria tests with a verified result: the hospital has not approved its list of malaria test codes",
    "Tests du paludisme avec un résultat validé : l'hôpital n'a pas approuvé sa liste de codes de tests du paludisme","NEEDS_HOSPITAL_DEFINITION");
   r.notCaptured("programmes.malaria_tests_positive","Positive malaria tests and positivity rate: the hospital has not approved its list of malaria test codes",
    "Tests du paludisme positifs et taux de positivité : l'hôpital n'a pas approuvé sa liste de codes de tests du paludisme","NEEDS_HOSPITAL_DEFINITION");
   return 0;
  }
  r.indicator("programmes.malaria_tests_resulted","Malaria tests with a verified result (code: test code, outcome: interpretation code sent by the laboratory)",
   "Tests du paludisme avec un résultat validé (code : code du test, issue : code d'interprétation transmis par le laboratoire)","COUNT","EVENTS");
  r.spread("programmes.malaria_tests_resulted",tests,"n","code","outcome");
  Set<String> positive=Set.copyOf(approvedCodes(a,"POSITIVE_RESULT"));
  if(positive.isEmpty()){
   r.notCaptured("programmes.malaria_tests_positive","Positive malaria tests and positivity rate: the hospital has not approved which result codes count as positive",
    "Tests du paludisme positifs et taux de positivité : l'hôpital n'a pas approuvé les codes de résultat qui comptent comme positifs","NEEDS_HOSPITAL_DEFINITION");
   return sum(tests,"synthetic");
  }
  r.indicator("programmes.malaria_tests_positive","Malaria tests with a result code on the approved list of positive results","Tests du paludisme dont le code de résultat figure sur la liste approuvée des résultats positifs","COUNT","EVENTS")
   .indicator("programmes.malaria_test_positivity_rate","Malaria test positivity: positive tests divided by tests with a verified result","Taux de positivité du paludisme : tests positifs divisés par les tests avec un résultat validé","PERCENT","EVENTS");
  Map<String,long[]> byTest=new TreeMap<>();
  long all=0,hits=0;
  for(Map<String,Object> c:tests){
   long n=((Number)c.get("n")).longValue(),hit=positive.contains(String.valueOf(c.get("outcome")))?n:0;
   all+=n;hits+=hit;
   long[] cell=byTest.computeIfAbsent(String.valueOf(c.get("code")),k->new long[2]);
   cell[0]+=hit;cell[1]+=n;
  }
  r.count("programmes.malaria_tests_positive",Map.of(),hits);
  r.ratio("programmes.malaria_test_positivity_rate",Map.of(),BigDecimal.valueOf(hits),BigDecimal.valueOf(all),1);
  byTest.forEach((test,cell)->{
   r.count("programmes.malaria_tests_positive",Map.of("code",test),cell[0]);
   r.ratio("programmes.malaria_test_positivity_rate",Map.of("code",test),BigDecimal.valueOf(cell[0]),BigDecimal.valueOf(cell[1]),1);
  });
  return sum(tests,"synthetic");
 }
 /** Codes of the ACTIVE malaria list of this purpose; empty when the hospital has approved none. {@code purpose} is a fixed word from this class. */
 private List<String> approvedCodes(Actor a,String purpose){
  return db.jdbc.queryForList("SELECT unnest(codes) FROM "+S+"code_lists WHERE cell_id=? AND facility_id=? AND programme='MAL' AND purpose=? AND status='ACTIVE'",String.class,a.cell(),a.facility(),purpose);
 }

 /** True when the case has an ACTIVE reference of one of these kinds. {@code kinds} is a fixed SQL list from this class, never caller input. */
 private static String linked(String kinds){
  return "EXISTS(SELECT 1 FROM "+S+"care_links l WHERE l.cell_id=c.cell_id AND l.facility_id=c.facility_id AND l.case_id=c.id AND l.status='ACTIVE' AND l.kind IN("+kinds+"))";
 }
 /** Rows of a GROUPING SETS ((),(programme)) query: the facility total, then one row for each programme code under {@code category}. */
 private static void grouped(StatisticsReport r,String indicator,List<Map<String,Object>> cells,String column){
  boolean total=false;
  for(Map<String,Object> c:cells){
   boolean all=((Number)c.get("is_total")).intValue()==1;
   total|=all;
   r.count(indicator,all?Map.of():Map.of("category",String.valueOf(c.get("category"))),((Number)c.get(column)).longValue());
  }
  if(!total)r.count(indicator,Map.of(),0);
 }
 private static long sum(List<Map<String,Object>> cells,String column){
  return cells.stream().mapToLong(c->((Number)c.get(column)).longValue()).sum();
 }
}
