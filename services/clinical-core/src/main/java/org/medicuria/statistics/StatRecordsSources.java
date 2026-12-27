package org.medicuria.statistics;

import java.util.*;
import org.medicuria.triage.api.ArrivalSettingReads;

/**
 * The row-level source of each statistics indicator that has one: the SAME tables, joins and predicates as the area that counts it, written as a
 * relation of records instead of a count. StatRecordsPgTest compares every published count with the number of records found here, so a change to an
 * area that is not mirrored here fails the build instead of drifting.
 *
 * Where an area exposes its predicate to this package it is used directly (OutpatientArea.QUEUE and REDIRECTED, MortalityArea.bed). Predicates that
 * are private to an area are DUPLICATED here, each marked "mirrors"; the area files belong to another owner and were not edited.
 *
 * Every source is a SELECT that may read the period row {@code p} (s inclusive start, e exclusive end, cut the instant of reading, z the zone) and
 * returns: tenant_id, record_id (text), occurred_at (timestamptz, never null), patient_id, place (ward or clinic name, or NULL), status (or NULL), and
 * one b_ column per breakdown key it supports. Sex and age band are added by StatRecordsQuery from the demographics join. Nothing here is request text.
 *
 * Not here, on purpose: rates, means, medians, bed-days and bed counts (no record stands behind one of those), the daily census table, and the
 * triage step counts, whose source is readable one patient at a time only (R035) and is counted through a counts-only function (V453).
 */
final class StatRecordsSources {
 private StatRecordsSources(){}

 /**
  * @param dims breakdown keys that select records of this source
  * @param required breakdown keys that must be present for this source to be the right one (people counted per clinic)
  * @param ignored breakdown keys accepted and not applied (the rank of a ranked table is a position, not a property of a record)
  * @param clampToCutoff the area counts events only up to the cutoff (inpatient)
  */
 record Source(String indicator,String recordType,Set<String> dims,Set<String> required,Set<String> ignored,boolean clampToCutoff,String sql){}

 /** Triage steps: recorded, but not readable facility-wide under the service's database role. Answered as a restricted source, never by widening rights. */
 private static final Set<String> RESTRICTED=Set.of("triage.arrivals","triage.assessments_started","triage.assessments_completed","triage.priority_decisions","triage.cases_closed",
  "triage.acuity_distribution","triage.awaiting_clinical_assessment");
 private static final Map<String,List<Source>> ALL=new LinkedHashMap<>();

 private static Set<String> keys(String list){return list.isEmpty()?Set.of():Set.of(list.split(","));}
 private static void add(String indicator,String recordType,String dims,String sql){add(indicator,recordType,dims,"","",false,sql);}
 private static void add(String indicator,String recordType,String dims,String required,String ignored,boolean clamp,String sql){
  Set<String> d=keys(dims);
  for(String k:d)if(!StatRecordsQuery.COLUMNS.containsKey(k))throw new IllegalStateException("no column for breakdown key "+k);
  if(!d.containsAll(keys(required)))throw new IllegalStateException("required keys must be dims: "+indicator);
  ALL.computeIfAbsent(indicator,k->new ArrayList<>()).add(new Source(indicator,recordType,d,keys(required),keys(ignored),clamp,sql));
 }

 /** The source for this indicator and these breakdown keys, or empty when the indicator has none or a key does not select records of it. */
 static Optional<Source> find(String indicator,Set<String> breakdownKeys){
  for(Source s:ALL.getOrDefault(indicator,List.of())){
   Set<String> applied=new HashSet<>(breakdownKeys);applied.removeAll(s.ignored());
   if(s.dims().containsAll(applied)&&applied.containsAll(s.required()))return Optional.of(s);
  }
  return Optional.empty();
 }
 static boolean known(String indicator){return ALL.containsKey(indicator);}
 static boolean restricted(String indicator){return RESTRICTED.contains(indicator);}
 /** Every indicator key with a row-level source, in area order. */
 static List<String> indicators(){return List.copyOf(ALL.keySet());}
 static List<Source> all(){List<Source> l=new ArrayList<>();for(var v:ALL.values())l.addAll(v);return l;}

 // ------------------------------------------------------------------ outpatient and emergency visits (consultation queue, V421)

 private static final String ENTRY="SELECT q.tenant_id,q.entry_id::text AS record_id,q.%s AS occurred_at,q.patient_id,pt.name_en AS place,q.state AS status,pt.code AS b_clinic,q.source AS b_category";
 /** OutpatientArea.visits: entries whose anchor time is in the period and that satisfy the predicate. */
 private static String visits(String anchor,String predicate){
  return String.format(ENTRY,anchor)+OutpatientArea.QUEUE+" CROSS JOIN p WHERE q."+anchor+">=p.s AND q."+anchor+"<p.e AND "+predicate;
 }
 /** OutpatientArea.waits: entries queued in the period that reached a consultation, with (observation) or without (missing) a usable start time. */
 private static String waits(String predicate,boolean observed){
  return String.format(ENTRY,"queued_at")+OutpatientArea.QUEUE+" CROSS JOIN p WHERE q.queued_at>=p.s AND q.queued_at<p.e AND q.state IN ('IN_CONSULTATION','COMPLETED') AND "+predicate
   +" AND "+(observed?"":"NOT ")+"(q.started_at IS NOT NULL AND q.started_at>=q.queued_at)";
 }
 /** A quality count over queue entries alone (the area does not join the point; the name is looked up without narrowing the count). */
 private static String entries(String at,String where){
  return String.format(ENTRY,at)+" FROM consultation_queue_entries q CROSS JOIN p LEFT JOIN consultation_points pt ON pt.tenant_id=q.tenant_id AND pt.facility_id=q.facility_id AND pt.point_id=q.point_id WHERE "+where;
 }

 // ------------------------------------------------------------------ inpatient (bed ledger V024, outcomes V041)

 private static final String BED_OF_X=" JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id";
 private static final String WARD_OF_B=" JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id";
 /** mirrors InpatientArea.NOT_ERROR */
 private static final String NOT_ERROR="x.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR'";
 /** mirrors the st and cls relations of InpatientArea.compute (census flow): each bed stay touching the period with its predecessor, successor and outcome. */
 private static String flow(String at,String status,String filter){
  return "WITH st AS (SELECT x.tenant_id,x.facility_id,x.assignment_id,x.patient_id,x.encounter_id,x.command_id,x.release_command_id,x.assigned_at a,x.released_at r,x.release_reason rr,b.ward_id"
   +" FROM bed_assignments x CROSS JOIN p"+BED_OF_X+" WHERE "+NOT_ERROR+" AND x.assigned_at<p.e AND (x.released_at IS NULL OR x.released_at>=p.s)),"
   +" cls AS (SELECT s.tenant_id,s.facility_id,s.assignment_id,s.patient_id,s.ward_id,s.a,s.r,s.rr,(pr.command_id IS NOT NULL) has_prev,pr.ward_id prev_ward,(nx.command_id IS NOT NULL) has_next,nx.ward_id next_ward,"
   +"CASE WHEN s.rr='DECEASED' THEN 'DECEASED' WHEN s.rr='DISCHARGED' AND o.outcome IN ('LEFT_AGAINST_ADVICE','DECEASED') THEN o.outcome WHEN s.rr='DISCHARGED' THEN 'DISCHARGED' ELSE 'OTHER' END oc"
   +" FROM st s LEFT JOIN st pr ON pr.tenant_id=s.tenant_id AND pr.facility_id=s.facility_id AND pr.release_command_id=s.command_id"
   +" LEFT JOIN st nx ON nx.tenant_id=s.tenant_id AND nx.facility_id=s.facility_id AND nx.command_id=s.release_command_id"
   +" LEFT JOIN encounter_outcomes o ON o.tenant_id=s.tenant_id AND o.facility_id=s.facility_id AND o.encounter_id=s.encounter_id AND o.status='CONFIRMED')"
   +" SELECT k.tenant_id,k.assignment_id::text AS record_id,"+at+" AS occurred_at,k.patient_id,w.ward_name AS place,"+status+" AS status,w.ward_code AS b_ward,k.oc AS b_outcome"
   +" FROM cls k CROSS JOIN p JOIN ward_units w ON w.tenant_id=k.tenant_id AND w.facility_id=k.facility_id AND w.ward_id=k.ward_id WHERE "+filter;
 }
 /** A quality count over bed stays alone (the area does not join the ward; the name is looked up without narrowing the count). */
 private static String stays(String at,String where){
  return "SELECT x.tenant_id,x.assignment_id::text AS record_id,"+at+" AS occurred_at,x.patient_id,w.ward_name AS place,x.release_reason AS status FROM bed_assignments x CROSS JOIN p"
   +" LEFT JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id"
   +" LEFT JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id WHERE "+where;
 }

 // ------------------------------------------------------------------ mortality, maternity, quality (diagnoses V025, outcomes V041, newborns V172)

 /** mirrors MortalityArea.PRIMARY */
 private static final String PRIMARY=" AND d.status='ACTIVE' AND d.diagnosis_role='PRIMARY' AND d.certainty<>'RULED_OUT'";
 /** mirrors MortalityArea.CONFIRMED_DEATH */
 private static final String CONFIRMED_DEATH=" o.outcome='DECEASED' AND o.status='CONFIRMED' AND o.confirmed_at>=p.s AND o.confirmed_at<p.e ";
 /** mirrors MaternityArea.NEWBORN */
 private static final String NEWBORN=" r.reason='NEWBORN' AND r.recorded_at>=p.s AND r.recorded_at<p.e ";
 /** mirrors ClinicalQualityArea.NO_CONFIRMED_OUTCOME */
 private static final String NO_CONFIRMED_OUTCOME=" NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=e.tenant_id AND o.facility_id=e.facility_id AND o.encounter_id=e.encounter_id AND o.status='CONFIRMED') ";
 private static final String DIAGNOSIS="SELECT d.tenant_id,d.diagnosis_id::text AS record_id,%s AS occurred_at,d.patient_id,NULL::text AS place,d.certainty AS status,d.code AS b_code,d.code_system AS b_code_system,d.certainty AS b_status FROM encounter_diagnoses d CROSS JOIN p ";
 private static final String OUTCOME="SELECT o.tenant_id,o.outcome_id::text AS record_id,%s AS occurred_at,o.patient_id,NULL::text AS place,o.outcome AS status FROM encounter_outcomes o CROSS JOIN p WHERE";
 private static final String PERSON="SELECT g.tenant_id,g.patient_id::text AS record_id,g.recorded_at AS occurred_at,g.patient_id,NULL::text AS place,NULL::text AS status FROM patient_registration_demographics g CROSS JOIN p WHERE ";

 // ------------------------------------------------------------------ laboratory (V091-V093)

 /** mirrors LaboratoryArea.ORIGINAL */
 private static final String ORIGINAL=" AND r.amends_result_id IS NULL AND r.status IN ('VERIFIED','AMENDED') ";
 private static final String ORDER="SELECT o.tenant_id,o.order_id::text AS record_id,o.%s AS occurred_at,o.patient_id,NULL::text AS place,o.status AS status,o.priority AS b_priority FROM lab_orders o CROSS JOIN p WHERE ";
 /** The tests of the orders requested in the period, each with "done" as LaboratoryArea defines it. */
 private static final String TEST="SELECT i.tenant_id,i.item_id::text AS record_id,o.requested_at AS occurred_at,o.patient_id,NULL::text AS place,"
  +"CASE WHEN t.done THEN 'COMPLETED' WHEN o.status='CANCELLED' THEN 'CANCELLED' ELSE 'PENDING' END AS status,i.test_code AS b_code"
  +" FROM lab_order_items i JOIN lab_orders o ON (o.tenant_id,o.facility_id,o.order_id)=(i.tenant_id,i.facility_id,i.order_id) CROSS JOIN p"
  +" CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(i.tenant_id,i.facility_id,i.order_id,i.test_code)"+ORIGINAL+") AS done) t"
  +" WHERE o.requested_at>=p.s AND o.requested_at<p.e";
 private static final String RESULT="SELECT r.tenant_id,r.result_id::text AS record_id,r.verified_at AS occurred_at,r.patient_id,NULL::text AS place,r.status AS status,r.test_code AS b_code FROM lab_results r CROSS JOIN p"
  +" WHERE r.status IN ('VERIFIED','AMENDED') AND r.verified_at>=p.s AND r.verified_at<p.e";
 private static String specimens(String at,String category,String extra){
  return "SELECT s.tenant_id,s.specimen_id::text AS record_id,s."+at+" AS occurred_at,s.patient_id,NULL::text AS place,s.status AS status,s."+category+" AS b_category FROM lab_specimens s CROSS JOIN p"
   +" WHERE s."+at+">=p.s AND s."+at+"<p.e"+extra;
 }
 private static final String REPORT="SELECT r.tenant_id,r.report_id::text AS record_id,r.released_at AS occurred_at,r.patient_id,NULL::text AS place,NULL::text AS status FROM lab_reports r CROSS JOIN p"
  +" WHERE r.released_at>=p.s AND r.released_at<p.e";
 /** mirrors the f relation of the laboratory turnaround: the FIRST result of a test verified as first reported, when that happened in the period. */
 private static final String FIRST_VERIFIED="SELECT r.tenant_id,r.result_id::text AS record_id,r.verified_at AS occurred_at,r.patient_id,NULL::text AS place,r.status AS status,r.test_code AS b_code FROM lab_results r"
  +" JOIN lab_specimens s ON (s.tenant_id,s.facility_id,s.specimen_id)=(r.tenant_id,r.facility_id,r.specimen_id) CROSS JOIN p"
  +" WHERE r.verified_at>=p.s AND r.verified_at<p.e"+ORIGINAL
  +" AND NOT EXISTS (SELECT 1 FROM lab_results e WHERE (e.tenant_id,e.facility_id,e.order_id,e.test_code)=(r.tenant_id,r.facility_id,r.order_id,r.test_code)"
  +" AND e.amends_result_id IS NULL AND e.status IN ('VERIFIED','AMENDED') AND (e.verified_at<r.verified_at OR (e.verified_at=r.verified_at AND e.result_id<r.result_id)))";

 // ------------------------------------------------------------------ imaging (V101-V103)

 private static final String EXAM_COLUMNS="q.patient_id,NULL::text AS place,CASE WHEN q.cancelled_at IS NOT NULL THEN 'CANCELLED' ELSE q.lifecycle_state END AS status,"
  +"q.modality_code AS b_modality,q.procedure_code AS b_code,q.procedure_system AS b_code_system";
 private static final String EXAM="SELECT q.tenant_id,q.request_id::text AS record_id,q.%s AS occurred_at,"+EXAM_COLUMNS+" FROM imaging_requests q CROSS JOIN p WHERE ";
 /** mirrors ImagingArea.REQUEST */
 private static final String REQUEST=" JOIN imaging_requests q ON (q.tenant_id,q.facility_id,q.request_id)=";
 private static final String NOT_ACQUIRED="NOT EXISTS (SELECT 1 FROM imaging_acquisitions a WHERE (a.tenant_id,a.facility_id,a.request_id)=(q.tenant_id,q.facility_id,q.request_id))";
 /** mirrors the f relation of the imaging turnaround: the first VERIFIED ORIGINAL report version of a request, when that verification is in the period. */
 private static final String FIRST_REPORT="SELECT rv.tenant_id,rv.version_id::text AS record_id,rv.verified_at AS occurred_at,q.patient_id,NULL::text AS place,rv.status AS status,"
  +"q.modality_code AS b_modality,q.procedure_code AS b_code,q.procedure_system AS b_code_system FROM imaging_report_versions rv"+REQUEST+"(rv.tenant_id,rv.facility_id,rv.request_id)"
  +" LEFT JOIN imaging_acquisitions a ON (a.tenant_id,a.facility_id,a.request_id)=(rv.tenant_id,rv.facility_id,rv.request_id) CROSS JOIN p"
  +" WHERE rv.kind='ORIGINAL' AND rv.status='VERIFIED' AND rv.verified_at>=p.s AND rv.verified_at<p.e"
  +" AND NOT EXISTS (SELECT 1 FROM imaging_report_versions e WHERE (e.tenant_id,e.facility_id,e.request_id)=(rv.tenant_id,rv.facility_id,rv.request_id)"
  +" AND e.kind='ORIGINAL' AND e.status='VERIFIED' AND (e.verified_at<rv.verified_at OR (e.verified_at=rv.verified_at AND e.version_no<rv.version_no)))";

 static{
  // ---- outpatient
  add("outpatient.registrations","patient","sex,ageBand",
   "SELECT a.tenant_id,a.patient_id::text AS record_id,min(a.recorded_at) AS occurred_at,a.patient_id,NULL::text AS place,NULL::text AS status FROM patient_registration_audit a CROSS JOIN p"
   +" WHERE a.operation='patient:register:provisional' AND a.recorded_at>=p.s AND a.recorded_at<p.e GROUP BY a.tenant_id,a.patient_id");
  // One row per person, dated at the first visit of the period, as OutpatientArea.people places each person.
  add("outpatient.people_attending","patient","sex,ageBand",
   "SELECT q.tenant_id,q.patient_id::text AS record_id,min(q.queued_at) AS occurred_at,q.patient_id,NULL::text AS place,NULL::text AS status"+OutpatientArea.QUEUE
   +" CROSS JOIN p WHERE q.queued_at>=p.s AND q.queued_at<p.e GROUP BY q.tenant_id,q.patient_id");
  // Per clinic the area counts people of that clinic; a person who attended two clinics is behind both figures.
  add("outpatient.people_attending","patient","clinic","clinic","",false,
   "SELECT q.tenant_id,q.patient_id::text AS record_id,min(q.queued_at) AS occurred_at,q.patient_id,min(pt.name_en) AS place,NULL::text AS status,pt.code AS b_clinic"+OutpatientArea.QUEUE
   +" CROSS JOIN p WHERE q.queued_at>=p.s AND q.queued_at<p.e GROUP BY q.tenant_id,q.patient_id,pt.code");
  add("outpatient.visits_queued","queue_entry","clinic,category,sex,ageBand",visits("queued_at","TRUE"));
  add("outpatient.consultations_started","queue_entry","clinic,sex,ageBand",visits("started_at","q.started_at IS NOT NULL"));
  add("outpatient.consultations_completed","queue_entry","clinic,sex,ageBand",visits("ended_at","q.state='COMPLETED'"));
  add("outpatient.removed_before_consultation","queue_entry","clinic,sex,ageBand",visits("ended_at","q.state='REMOVED' AND q.started_at IS NULL"));
  add("outpatient.removed_redirected","queue_entry","clinic,sex,ageBand",visits("ended_at","q.state='REMOVED' AND q.started_at IS NULL AND "+OutpatientArea.REDIRECTED));
  add("outpatient.wait_observations","queue_entry","clinic",waits("TRUE",true));
  add("outpatient.wait_missing_timestamp","queue_entry","clinic",waits("TRUE",false));
  add("outpatient.completed_without_start","queue_entry","",entries("ended_at","q.ended_at>=p.s AND q.ended_at<p.e AND q.state='COMPLETED' AND q.started_at IS NULL"));
  add("outpatient.started_never_ended","queue_entry","",entries("started_at","q.state='IN_CONSULTATION' AND q.started_at<p.cut-interval '24 hours'"));

  // ---- triage and emergency: the intake link and the queue only. The triage steps are in RESTRICTED.
  add("triage.emergency_registrations","emergency_registration","category,sex,ageBand",
   "SELECT i.tenant_id,i.case_id::text AS record_id,i.created_at AS occurred_at,i.patient_id,NULL::text AS place,NULL::text AS status,i.arrival_mode AS b_category FROM m03_emergency_intakes i CROSS JOIN p"
   +" WHERE i.created_at>=p.s AND i.created_at<p.e");
  add("triage.emergency_queue_entries","queue_entry","clinic,sex,ageBand",visits("queued_at","q.emergency"));
  add("triage.emergency_consultations_started","queue_entry","clinic,sex,ageBand",visits("started_at","q.emergency AND q.started_at IS NOT NULL"));
  add("triage.emergency_wait_observations","queue_entry","clinic",waits("q.emergency",true));
  add("triage.emergency_wait_missing_timestamp","queue_entry","clinic",waits("q.emergency",false));
  add("triage.emergency_completed_without_start","queue_entry","",entries("ended_at","q.ended_at>=p.s AND q.ended_at<p.e AND q.emergency AND q.state='COMPLETED' AND q.started_at IS NULL"));
  add("triage.emergency_registration_never_queued","emergency_registration","",
   "SELECT i.tenant_id,i.case_id::text AS record_id,i.created_at AS occurred_at,i.patient_id,NULL::text AS place,NULL::text AS status FROM m03_emergency_intakes i CROSS JOIN p"
   +" WHERE i.created_at>=p.s AND i.created_at<p.e AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries q WHERE q.tenant_id=i.tenant_id AND q.facility_id=i.facility_id AND q.patient_id=i.patient_id)");

  // ---- inpatient: one record is one bed stay, except stays_ended (one hospital stay) which is one encounter.
  add("inpatient.opening_census","bed_stay","ward","","",true,flow("k.a","k.rr","k.a<p.s"));
  add("inpatient.admissions","bed_stay","ward","","",true,flow("k.a","k.rr","k.a>=p.s AND NOT k.has_prev"));
  add("inpatient.transfers_in","bed_stay","ward","","",true,flow("k.a","k.rr","k.a>=p.s AND k.has_prev AND k.prev_ward<>k.ward_id"));
  add("inpatient.transfers_out","bed_stay","ward","","",true,flow("k.r","k.rr","k.r<p.e AND k.has_next AND k.next_ward<>k.ward_id"));
  add("inpatient.exits","bed_stay","ward,outcome","","",true,flow("k.r","k.oc","k.r<p.e AND NOT k.has_next"));
  add("inpatient.deaths","bed_stay","ward","","",true,flow("k.r","k.oc","k.r<p.e AND NOT k.has_next AND k.oc='DECEASED'"));
  add("inpatient.closing_census","bed_stay","ward","","",true,flow("k.a","k.rr","(k.r IS NULL OR k.r>=p.e)"));
  add("inpatient.stays_ended","hospital_stay","ward","","",true,
   "WITH enc AS (SELECT x.tenant_id,x.facility_id,x.encounter_id,min(x.assigned_at) a,max(x.released_at) r,(array_agg(x.bed_id ORDER BY x.released_at DESC,x.assigned_at DESC))[1] last_bed,"
   +"(array_agg(x.patient_id ORDER BY x.released_at DESC,x.assigned_at DESC))[1] patient_id FROM bed_assignments x WHERE "+NOT_ERROR+" GROUP BY x.tenant_id,x.facility_id,x.encounter_id"
   +" HAVING bool_and(x.released_at IS NOT NULL) AND max(x.released_at)>=(SELECT s FROM p) AND max(x.released_at)<(SELECT e FROM p))"
   +" SELECT enc.tenant_id,enc.encounter_id::text AS record_id,enc.r AS occurred_at,enc.patient_id,w.ward_name AS place,NULL::text AS status,w.ward_code AS b_ward FROM enc"
   +" JOIN ward_beds b ON b.tenant_id=enc.tenant_id AND b.facility_id=enc.facility_id AND b.bed_id=enc.last_bed"+WARD_OF_B);
  add("inpatient.current_inpatients","bed_stay","ward",
   "SELECT x.tenant_id,x.assignment_id::text AS record_id,x.assigned_at AS occurred_at,x.patient_id,w.ward_name AS place,NULL::text AS status,w.ward_code AS b_ward FROM ward_units w"
   +" JOIN ward_beds b ON b.tenant_id=w.tenant_id AND b.facility_id=w.facility_id AND b.ward_id=w.ward_id"
   +" JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL");
  add("inpatient.discharge_without_outcome","bed_stay","","","",true,stays("x.released_at","x.release_reason='DISCHARGED' AND x.released_at>=p.s AND x.released_at<p.e AND NOT EXISTS "
   +"(SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=x.tenant_id AND o.facility_id=x.facility_id AND o.encounter_id=x.encounter_id AND o.status='CONFIRMED')"));
  // 1440 hours is the area's Duration.ofDays(60): exact time, not calendar days.
  add("inpatient.stay_open_over_60_days","bed_stay","",stays("x.assigned_at","x.released_at IS NULL AND (SELECT min(y.assigned_at) FROM bed_assignments y WHERE y.tenant_id=x.tenant_id AND y.facility_id=x.facility_id "
   +"AND y.encounter_id=x.encounter_id AND y.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR')<p.cut-interval '1440 hours'"));
  add("inpatient.assigned_in_error","bed_stay","","","",true,stays("x.released_at","x.release_reason='ASSIGNED_IN_ERROR' AND x.released_at>=p.s AND x.released_at<p.e"));

  // ---- mortality
  // One record per person, the earliest confirmed death of the period, as MortalityArea.deaths counts people.
  add("mortality.deaths","encounter_outcome","category,sex,ageBand",
   "SELECT DISTINCT ON (o.patient_id) o.tenant_id,o.outcome_id::text AS record_id,o.confirmed_at AS occurred_at,o.patient_id,NULL::text AS place,o.outcome AS status,"
   +"CASE WHEN"+MortalityArea.bed("o")+"THEN 'INPATIENT' ELSE 'OTHER' END AS b_category FROM "+MortalityArea.DEATHS+" o CROSS JOIN p WHERE"+CONFIRMED_DEATH+"ORDER BY o.patient_id,o.confirmed_at");
  add("mortality.outpatient_leading_causes","diagnosis","code,codeSystem","","rank",false,String.format(DIAGNOSIS,"d.recorded_at")
   +"WHERE d.recorded_at>=p.s AND d.recorded_at<p.e AND EXISTS (SELECT 1 FROM consultation_queue_entries q WHERE q.tenant_id=d.tenant_id AND q.facility_id=d.facility_id AND q.encounter_id=d.encounter_id) AND NOT"
   +MortalityArea.bed("d")+PRIMARY);
  add("mortality.admission_leading_causes","diagnosis","code,codeSystem","","rank",false,String.format(DIAGNOSIS,"a.first_at")
   +"JOIN (SELECT tenant_id,facility_id,encounter_id,min(assigned_at) AS first_at FROM bed_assignments WHERE release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' GROUP BY tenant_id,facility_id,encounter_id) a"
   +" ON a.tenant_id=d.tenant_id AND a.facility_id=d.facility_id AND a.encounter_id=d.encounter_id WHERE a.first_at>=p.s AND a.first_at<p.e"+PRIMARY);
  add("mortality.death_leading_diagnoses","diagnosis","code,codeSystem","","rank",false,String.format(DIAGNOSIS,"o.confirmed_at")
   +"JOIN "+MortalityArea.DEATHS+" o ON o.tenant_id=d.tenant_id AND o.facility_id=d.facility_id AND o.encounter_id=d.encounter_id WHERE"+CONFIRMED_DEATH+PRIMARY);
  add("mortality.diagnoses_by_certainty","diagnosis","status",String.format(DIAGNOSIS,"d.recorded_at")
   +"WHERE d.status='ACTIVE' AND d.certainty IN ('SUSPECTED','PROVISIONAL','CONFIRMED') AND d.recorded_at>=p.s AND d.recorded_at<p.e");
  add("mortality.deaths_without_primary_diagnosis","encounter_outcome","",String.format(OUTCOME,"o.confirmed_at").replace("FROM encounter_outcomes o","FROM "+MortalityArea.DEATHS+" o")+CONFIRMED_DEATH
   +"AND o.encounter_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM encounter_diagnoses d WHERE d.tenant_id=o.tenant_id AND d.facility_id=o.facility_id AND d.encounter_id=o.encounter_id"+PRIMARY+")");

  // ---- maternity
  add("maternity.newborns_registered","patient","sex",
   "SELECT r.tenant_id,r.patient_id::text AS record_id,r.recorded_at AS occurred_at,r.patient_id,NULL::text AS place,NULL::text AS status FROM patient_provisional_reasons r CROSS JOIN p WHERE"+NEWBORN);
  // One record per woman, dated at her first newborn registration of the period; the patient of the record is the mother.
  add("maternity.women_with_newborn_registered","patient","",
   "SELECT r.tenant_id,r.mother_patient_id::text AS record_id,min(r.recorded_at) AS occurred_at,r.mother_patient_id AS patient_id,NULL::text AS place,NULL::text AS status FROM patient_provisional_reasons r CROSS JOIN p"
   +" WHERE"+NEWBORN+"AND r.mother_patient_id IS NOT NULL GROUP BY r.tenant_id,r.mother_patient_id");

  // ---- quality (ClinicalQualityArea). possible_duplicate_queue_entries counts groups of entries, so no single record stands behind it.
  add("quality.discharged_without_confirmed_outcome","encounter","",
   "SELECT u.tenant_id,u.encounter_id::text AS record_id,max(u.at) AS occurred_at,(array_agg(u.patient_id))[1] AS patient_id,NULL::text AS place,NULL::text AS status FROM ("
   +"SELECT e.tenant_id,e.encounter_id,e.patient_id,e.updated_at AS at FROM encounter_worklist_index e CROSS JOIN p WHERE e.stage='DISCHARGED' AND e.updated_at>=p.s AND e.updated_at<p.e AND"+NO_CONFIRMED_OUTCOME
   +"UNION ALL SELECT e.tenant_id,e.encounter_id,e.patient_id,e.released_at AS at FROM bed_assignments e CROSS JOIN p WHERE e.release_reason='DISCHARGED' AND e.released_at>=p.s AND e.released_at<p.e AND"+NO_CONFIRMED_OUTCOME
   +") u GROUP BY u.tenant_id,u.encounter_id");
  add("quality.outcome_without_primary_diagnosis","encounter_outcome","",String.format(OUTCOME,"o.confirmed_at")
   +" o.status='CONFIRMED' AND o.outcome<>'ADMISSION_CANCELLED' AND o.confirmed_at>=p.s AND o.confirmed_at<p.e AND NOT EXISTS (SELECT 1 FROM encounter_diagnoses d"
   +" WHERE d.tenant_id=o.tenant_id AND d.facility_id=o.facility_id AND d.encounter_id=o.encounter_id AND d.status='ACTIVE' AND d.diagnosis_role='PRIMARY')");
  add("quality.diagnoses_with_local_code","diagnosis","",String.format(DIAGNOSIS,"d.recorded_at")+"WHERE d.status='ACTIVE' AND d.code_system='LOCAL' AND d.recorded_at>=p.s AND d.recorded_at<p.e");
  add("quality.outcomes_awaiting_confirmation_48h","encounter_outcome","",String.format(OUTCOME,"o.proposed_at")+" o.status='PROPOSED' AND o.proposed_at<p.cut-make_interval(hours=>"+ArrivalSettingReads.OUTCOME_LATE_HOURS+")");
  add("quality.newborn_without_mother_link","patient","",
   "SELECT r.tenant_id,r.patient_id::text AS record_id,r.recorded_at AS occurred_at,r.patient_id,NULL::text AS place,NULL::text AS status FROM patient_provisional_reasons r CROSS JOIN p"
   +" WHERE r.reason='NEWBORN' AND r.mother_patient_id IS NULL AND r.recorded_at>=p.s AND r.recorded_at<p.e");
  add("quality.registration_sex_not_recorded","patient","",PERSON+"g.administrative_sex IS NULL AND g.recorded_at>=p.s AND g.recorded_at<p.e");
  add("quality.registration_no_age_information","patient","",PERSON+"g.birth_information_status='UNKNOWN' AND g.recorded_at>=p.s AND g.recorded_at<p.e");

  // ---- laboratory
  add("laboratory.orders_requested","lab_order","priority",String.format(ORDER,"requested_at")+"o.requested_at>=p.s AND o.requested_at<p.e");
  add("laboratory.orders_cancelled","lab_order","priority",String.format(ORDER,"cancelled_at")+"o.cancelled_at>=p.s AND o.cancelled_at<p.e");
  add("laboratory.tests_ordered","lab_test","code",TEST);
  add("laboratory.tests_completed","lab_test","code",TEST+" AND t.done");
  add("laboratory.tests_pending","lab_test","code",TEST+" AND NOT t.done AND NOT o.status='CANCELLED'");
  add("laboratory.tests_cancelled_with_order","lab_test","code",TEST+" AND NOT t.done AND o.status='CANCELLED'");
  add("laboratory.results_verified","lab_result","code",RESULT+" AND r.amends_result_id IS NULL");
  add("laboratory.result_amendments","lab_result","code",RESULT+" AND r.amends_result_id IS NOT NULL");
  add("laboratory.results_outside_reference","lab_result","code",RESULT+" AND r.amends_result_id IS NULL AND r.interpretation='OUTSIDE_REFERENCE'");
  add("laboratory.results_critical","lab_result","code",RESULT+" AND r.amends_result_id IS NULL AND r.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH')");
  add("laboratory.specimens_collected","lab_specimen","category",specimens("collected_at","specimen_type_code",""));
  add("laboratory.specimens_received","lab_specimen","category",specimens("received_at","specimen_type_code",""));
  add("laboratory.specimens_rejected","lab_specimen","category",specimens("rejected_at","reject_reason_code",""));
  add("laboratory.specimens_recollected","lab_specimen","category",specimens("created_at","specimen_type_code"," AND s.replaces_specimen_id IS NOT NULL"));
  add("laboratory.reports_released","lab_report","",REPORT+" AND r.amends_report_id IS NULL");
  add("laboratory.report_amendments","lab_report","",REPORT+" AND r.amends_report_id IS NOT NULL");
  add("laboratory.tests_verified","lab_result","code",FIRST_VERIFIED);
  add("laboratory.turnaround_eligible","lab_result","code",FIRST_VERIFIED+" AND s.collected_at IS NOT NULL AND r.verified_at>=s.collected_at");
  add("laboratory.turnaround_missing_collection_time","lab_result","code",FIRST_VERIFIED+" AND s.collected_at IS NULL");
  add("laboratory.verified_before_collection_time","lab_result","",FIRST_VERIFIED+" AND r.verified_at<s.collected_at");
  add("laboratory.verified_without_collection_time","lab_result","",
   "SELECT r.tenant_id,r.result_id::text AS record_id,r.verified_at AS occurred_at,r.patient_id,NULL::text AS place,r.status AS status FROM lab_results r"
   +" JOIN lab_specimens s ON (s.tenant_id,s.facility_id,s.specimen_id)=(r.tenant_id,r.facility_id,r.specimen_id) CROSS JOIN p"
   +" WHERE r.status IN ('VERIFIED','AMENDED') AND r.verified_at>=p.s AND r.verified_at<p.e AND s.collected_at IS NULL");
  add("laboratory.orders_open_over_7_days","lab_order","",String.format(ORDER,"requested_at")+"o.requested_at<p.cut-make_interval(days=>"+ArrivalSettingReads.ORDER_OVERDUE_DAYS+") AND o.status NOT IN ('VERIFIED','CANCELLED')");

  // ---- imaging: one record is one examination request, one acquisition, or one report version.
  add("imaging.examinations_requested","imaging_request","modality,code,codeSystem",String.format(EXAM,"created_at")+"q.created_at>=p.s AND q.created_at<p.e");
  add("imaging.examinations_cancelled","imaging_request","modality,code,codeSystem",String.format(EXAM,"cancelled_at")+"q.cancelled_at>=p.s AND q.cancelled_at<p.e");
  add("imaging.examinations_pending","imaging_request","modality,code,codeSystem",String.format(EXAM,"created_at")+"q.created_at>=p.s AND q.created_at<p.e AND q.cancelled_at IS NULL AND "+NOT_ACQUIRED);
  // An examination booked, released and booked again in the period is one record, dated at its first booking of the period.
  add("imaging.examinations_scheduled","imaging_request","modality,code,codeSystem",
   "SELECT q.tenant_id,q.request_id::text AS record_id,min(b.booked_at) AS occurred_at,"+EXAM_COLUMNS+" FROM imaging_bookings b"+REQUEST+"(b.tenant_id,b.facility_id,b.request_id) CROSS JOIN p"
   +" WHERE b.booked_at>=p.s AND b.booked_at<p.e GROUP BY q.tenant_id,q.request_id,q.patient_id,q.cancelled_at,q.lifecycle_state,q.modality_code,q.procedure_code,q.procedure_system");
  // The modality is the one recorded at acquisition, as in the area.
  add("imaging.examinations_performed","imaging_acquisition","outcome,modality,code,codeSystem",
   "SELECT a.tenant_id,a.acquisition_id::text AS record_id,a.performed_at AS occurred_at,q.patient_id,NULL::text AS place,a.outcome AS status,a.outcome AS b_outcome,a.modality_code AS b_modality,"
   +"q.procedure_code AS b_code,q.procedure_system AS b_code_system FROM imaging_acquisitions a"+REQUEST+"(a.tenant_id,a.facility_id,a.request_id) CROSS JOIN p WHERE a.performed_at>=p.s AND a.performed_at<p.e");
  add("imaging.report_amendments","imaging_report","modality,code,codeSystem",
   "SELECT v.tenant_id,v.version_id::text AS record_id,v.verified_at AS occurred_at,q.patient_id,NULL::text AS place,v.status AS status,q.modality_code AS b_modality,q.procedure_code AS b_code,"
   +"q.procedure_system AS b_code_system FROM imaging_report_versions v"+REQUEST+"(v.tenant_id,v.facility_id,v.request_id) CROSS JOIN p"
   +" WHERE v.kind='AMENDMENT' AND v.status='VERIFIED' AND v.verified_at>=p.s AND v.verified_at<p.e");
  add("imaging.examinations_reported","imaging_report","modality,code,codeSystem",FIRST_REPORT);
  add("imaging.turnaround_eligible","imaging_report","modality,code,codeSystem",FIRST_REPORT+" AND a.performed_at IS NOT NULL AND rv.verified_at>=a.performed_at");
  add("imaging.turnaround_missing_performed_time","imaging_report","modality,code,codeSystem",FIRST_REPORT+" AND a.performed_at IS NULL");
  add("imaging.verified_before_performed_time","imaging_report","",FIRST_REPORT+" AND rv.verified_at<a.performed_at");
  add("imaging.acquired_over_7_days_without_verified_report","imaging_acquisition","",
   "SELECT a.tenant_id,a.acquisition_id::text AS record_id,a.performed_at AS occurred_at,q.patient_id,NULL::text AS place,a.outcome AS status FROM imaging_acquisitions a"
   +REQUEST+"(a.tenant_id,a.facility_id,a.request_id) CROSS JOIN p WHERE a.performed_at<p.cut-make_interval(days=>"+ArrivalSettingReads.ORDER_OVERDUE_DAYS+") AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v"
   +" WHERE (v.tenant_id,v.facility_id,v.request_id)=(a.tenant_id,a.facility_id,a.request_id) AND v.status='VERIFIED')");
 }
}
