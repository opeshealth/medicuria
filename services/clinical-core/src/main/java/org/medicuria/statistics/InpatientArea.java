package org.medicuria.statistics;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * Area "inpatient": ward census, bed movement, bed-days, occupancy and length of stay, from the bed occupancy ledger (V024), the confirmed encounter
 * outcomes (V041) and the bed service history (V454). Aggregates only: no patient, encounter or bed identifier leaves this class.
 *
 * Counting rules (events are counted in [start, end) where end is the earlier of the period end and the cutoff):
 * - A bed stay is one bed_assignments row. Rows released as ASSIGNED_IN_ERROR never happened and are left out everywhere (reported under quality).
 * - A move (BedOccupancyJdbc.transfer) releases one row and places the next in one transaction; the new row's command_id is the old row's
 *   release_command_id. A row that starts without such a predecessor is an ADMISSION; with one in another ward it is a TRANSFER IN (and the
 *   predecessor a TRANSFER OUT); with one in the same ward it is a bed change and is counted as neither.
 * - A row that ends without a successor is an EXIT. Its outcome is DECEASED or DISCHARGED from the release reason; LEFT_AGAINST_ADVICE is stored on
 *   the bed row as DISCHARGED, so it comes from the confirmed encounter outcome. Any other end without a successor is OTHER.
 * - Census at an instant t: rows with assigned_at < t and (not released or released_at >= t). So per ward, and for the facility,
 *   opening + admissions + transfers in - transfers out - exits = closing, and at facility level transfers in and out cancel.
 * - Bed-days follow the hospital's census method ({@link StatisticsAreas.Settings#censusMethod}). EXACT_TIME: occupied = stay time inside the period
 *   / 24 h; available = time each bed was IN_SERVICE inside the period / 24 h. MIDNIGHT: the patients present, and the beds in service, at the end of
 *   each day of the period that has ended. The names of the two figures say which method was used.
 */
public final class InpatientArea implements StatArea {
 private static final String[] OUTCOMES={"DISCHARGED","LEFT_AGAINST_ADVICE","DECEASED","OTHER"};
 private static final BigDecimal DAY=BigDecimal.valueOf(86400);
 private static final String WARD_OF_X="JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id "
  +"JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id ";
 private static final String NOT_ERROR="x.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' ";
 static final int TOP=20;
 /**
  * Hospital stays (one per encounter) whose last bed stay ended in [?, ?): a = admission, r = final exit, last_reason = release reason of the last bed
  * stay. Two timestamptz binds. The same definition as the stays behind stays_ended and average_length_of_stay.
  */
 private static final String ENDED="WITH enc AS (SELECT x.tenant_id,x.facility_id,x.encounter_id,min(x.assigned_at) a,max(x.released_at) r,"
  +"(array_agg(x.release_reason ORDER BY x.released_at DESC,x.assigned_at DESC))[1] last_reason "
  +"FROM bed_assignments x WHERE "+NOT_ERROR+"GROUP BY x.tenant_id,x.facility_id,x.encounter_id "
  +"HAVING bool_and(x.released_at IS NOT NULL) AND max(x.released_at)>=?::timestamptz AND max(x.released_at)<?::timestamptz) ";
 private static final String PRIMARY_OF_ENC="d.tenant_id=enc.tenant_id AND d.facility_id=enc.facility_id AND d.encounter_id=enc.encounter_id AND d.status='ACTIVE' AND d.diagnosis_role='PRIMARY' AND d.certainty<>'RULED_OUT' ";
 private final StatisticsAreas.Settings settings;

 public InpatientArea(){this(StatisticsAreas.DEFAULTS);}
 public InpatientArea(StatisticsAreas.Settings settings){this.settings=Objects.requireNonNull(settings,"settings");}

 private static final class Ward {
  long opening,admissions,in,out,closing,stays,current,bedsIn,bedsOut;final long[] exits=new long[OUTCOMES.length];
  BigDecimal occupied=BigDecimal.ZERO,available=BigDecimal.ZERO,stay=BigDecimal.ZERO;
  /** The ward provided inpatient care in the period: a bed in service at some time in it, or a stay touching it. */
  boolean care;
  long exits(){long n=0;for(long e:exits)n+=e;return n;}
  void add(Ward o){
   care|=o.care;
   opening+=o.opening;admissions+=o.admissions;in+=o.in;out+=o.out;closing+=o.closing;stays+=o.stays;current+=o.current;bedsIn+=o.bedsIn;bedsOut+=o.bedsOut;
   for(int i=0;i<exits.length;i++)exits[i]+=o.exits[i];
   occupied=occupied.add(o.occupied);available=available.add(o.available);stay=stay.add(o.stay);
  }
 }
 private interface Each { void row(ResultSet r) throws SQLException; }
 private static void query(Connection c,String sql,Each each,Instant... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(15);
   for(int i=0;i<binds.length;i++)s.setTimestamp(i+1,Timestamp.from(binds[i]));
   try(ResultSet r=s.executeQuery()){while(r.next())each.row(r);}
  }
 }
 private static long scalar(Connection c,String sql,Instant... binds) throws SQLException {
  long[] n={0};query(c,sql,r->n[0]=r.getLong(1),binds);return n[0];
 }
 private static BigDecimal seconds(ResultSet r,int column) throws SQLException {BigDecimal v=r.getBigDecimal(column);return v==null?BigDecimal.ZERO:v;}
 private static BigDecimal days(BigDecimal seconds){return seconds.divide(DAY,2,RoundingMode.HALF_UP);}

 @Override public String key(){return "inpatient";}

 @Override public StatResult compute(Connection c,StatPeriod p) throws SQLException {
  Instant start=p.start(),cutoff=p.cutoff();
  Instant end=p.endExclusive().isAfter(cutoff)?cutoff:p.endExclusive();
  if(end.isBefore(start))end=start;
  boolean midnight="MIDNIGHT".equals(settings.censusMethod());
  StatResult out=new StatResult(key(),p)
   .indicator("inpatient.opening_census","Inpatients at the start of the period","Patients hospitalisés au début de la période","COUNT","PEOPLE")
   .indicator("inpatient.admissions","Admissions (first placement in a bed; internal transfers are not admissions)","Admissions (première installation dans un lit ; les transferts internes ne sont pas des admissions)","COUNT","EVENTS")
   .indicator("inpatient.transfers_in","Transfers in from another ward","Transferts entrants depuis un autre service","COUNT","EVENTS")
   .indicator("inpatient.transfers_out","Transfers out to another ward","Transferts sortants vers un autre service","COUNT","EVENTS")
   .indicator("inpatient.exits","Exits from hospital stay, by outcome","Sorties d'hospitalisation, par issue","COUNT","EVENTS")
   .indicator("inpatient.closing_census","Inpatients at the end of the period","Patients hospitalisés à la fin de la période","COUNT","PEOPLE")
   .indicator("inpatient.occupied_bed_days",midnight?"Occupied bed-days (patients present at midnight)":"Occupied bed-days (computed from exact stay time)",
    midnight?"Journées-lits occupées (patients présents à minuit)":"Journées-lits occupées (calculées sur la durée exacte des séjours)","DAYS","BED_DAYS")
   .indicator("inpatient.available_bed_days",midnight?"Available bed-days (beds in service at midnight)":"Available bed-days (time each bed was in service)",
    midnight?"Journées-lits disponibles (lits en service à minuit)":"Journées-lits disponibles (temps pendant lequel chaque lit était en service)","DAYS","BED_DAYS")
   .indicator("inpatient.bed_occupancy_rate","Bed occupancy rate (occupied bed-days ÷ available bed-days)","Taux d'occupation des lits (journées-lits occupées ÷ journées-lits disponibles)","PERCENT","BED_DAYS")
   .indicator("inpatient.stays_ended","Hospital stays that ended in the period","Séjours hospitaliers terminés pendant la période","COUNT","VISITS")
   .indicator("inpatient.average_length_of_stay","Average length of stay, admission to final exit across transfers (days)","Durée moyenne de séjour, de l'admission à la sortie finale, transferts compris (jours)","DAYS","VISITS")
   .indicator("inpatient.current_inpatients","Inpatients now (at the cutoff)","Patients hospitalisés actuellement (à l'heure de lecture)","COUNT","PEOPLE")
   .indicator("inpatient.beds_in_service","Beds in service now (at the cutoff)","Lits en service actuellement (à l'heure de lecture)","COUNT","ITEMS")
   .indicator("inpatient.beds_out_of_service","Beds out of service now (at the cutoff)","Lits hors service actuellement (à l'heure de lecture)","COUNT","ITEMS")
   .indicator("inpatient.midnight_census","Inpatients at the end of each day (midnight census)","Patients hospitalisés à la fin de chaque journée (recensement de minuit)","COUNT","PEOPLE")
   .indicator("inpatient.deaths","Inpatient deaths","Décès en hospitalisation","COUNT","EVENTS")
   .indicator("inpatient.deaths_by_time_since_admission","Deaths at the end of a hospital stay, by time from admission to death","Décès en fin de séjour hospitalier, selon le délai entre l'admission et le décès","COUNT","EVENTS")
   .indicator("inpatient.discharge_leading_diagnoses","Primary diagnosis of the hospital stays that ended in the period","Diagnostic principal des séjours hospitaliers terminés pendant la période","COUNT","VISITS");

  Map<String,Ward> wards=new TreeMap<>();
  query(c,"SELECT ward_code FROM ward_units ORDER BY ward_code",r->wards.put(r.getString(1),new Ward()));

  // Census flow and occupied time. st = the bed stays that touch the period; cls adds each stay's predecessor and successor in a move.
  query(c,"WITH p AS (SELECT ?::timestamptz s, ?::timestamptz e), "
   +"st AS (SELECT x.tenant_id,x.facility_id,x.encounter_id,x.command_id,x.release_command_id,x.assigned_at a,x.released_at r,x.release_reason rr,b.ward_id "
   +"FROM bed_assignments x CROSS JOIN p JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id "
   +"WHERE "+NOT_ERROR+"AND x.assigned_at<p.e AND (x.released_at IS NULL OR x.released_at>=p.s)), "
   +"cls AS (SELECT s.tenant_id,s.facility_id,s.ward_id,s.a,s.r,(pr.command_id IS NOT NULL) has_prev,pr.ward_id prev_ward,(nx.command_id IS NOT NULL) has_next,nx.ward_id next_ward,"
   +"CASE WHEN s.rr='DECEASED' THEN 'DECEASED' WHEN s.rr='DISCHARGED' AND o.outcome IN ('LEFT_AGAINST_ADVICE','DECEASED') THEN o.outcome WHEN s.rr='DISCHARGED' THEN 'DISCHARGED' ELSE 'OTHER' END oc "
   +"FROM st s LEFT JOIN st pr ON pr.tenant_id=s.tenant_id AND pr.facility_id=s.facility_id AND pr.release_command_id=s.command_id "
   +"LEFT JOIN st nx ON nx.tenant_id=s.tenant_id AND nx.facility_id=s.facility_id AND nx.command_id=s.release_command_id "
   +"LEFT JOIN encounter_outcomes o ON o.tenant_id=s.tenant_id AND o.facility_id=s.facility_id AND o.encounter_id=s.encounter_id AND o.status='CONFIRMED') "
   +"SELECT w.ward_code,"
   +"count(*) FILTER (WHERE k.a<p.s),"
   +"count(*) FILTER (WHERE k.a>=p.s AND NOT k.has_prev),"
   +"count(*) FILTER (WHERE k.a>=p.s AND k.has_prev AND k.prev_ward<>k.ward_id),"
   +"count(*) FILTER (WHERE k.r<p.e AND k.has_next AND k.next_ward<>k.ward_id),"
   +"count(*) FILTER (WHERE k.r<p.e AND NOT k.has_next AND k.oc='DISCHARGED'),"
   +"count(*) FILTER (WHERE k.r<p.e AND NOT k.has_next AND k.oc='LEFT_AGAINST_ADVICE'),"
   +"count(*) FILTER (WHERE k.r<p.e AND NOT k.has_next AND k.oc='DECEASED'),"
   +"count(*) FILTER (WHERE k.r<p.e AND NOT k.has_next AND k.oc='OTHER'),"
   +"count(*) FILTER (WHERE k.r IS NULL OR k.r>=p.e),"
   +"sum(extract(epoch FROM (LEAST(COALESCE(k.r,p.e),p.e)-GREATEST(k.a,p.s)))) "
   +"FROM cls k CROSS JOIN p JOIN ward_units w ON w.tenant_id=k.tenant_id AND w.facility_id=k.facility_id AND w.ward_id=k.ward_id GROUP BY w.ward_code",r->{
    Ward w=wards.computeIfAbsent(r.getString(1),k->new Ward());
    w.opening=r.getLong(2);w.admissions=r.getLong(3);w.in=r.getLong(4);w.out=r.getLong(5);
    for(int i=0;i<OUTCOMES.length;i++)w.exits[i]=r.getLong(6+i);
    w.closing=r.getLong(10);w.occupied=seconds(r,11);w.care=true;
   },start,end);

  // Available time: each history row holds from effective_from until the next row of the same bed (or still holds).
  query(c,"WITH p AS (SELECT ?::timestamptz s, ?::timestamptz e), "
   +"h AS (SELECT tenant_id,facility_id,ward_id,status,effective_from f,lead(effective_from) OVER (PARTITION BY tenant_id,facility_id,bed_id ORDER BY effective_from,history_id) t FROM ward_bed_service_history) "
   +"SELECT w.ward_code,sum(extract(epoch FROM (LEAST(COALESCE(h.t,p.e),p.e)-GREATEST(h.f,p.s)))) "
   +"FROM h CROSS JOIN p JOIN ward_units w ON w.tenant_id=h.tenant_id AND w.facility_id=h.facility_id AND w.ward_id=h.ward_id "
   +"WHERE h.status='IN_SERVICE' AND h.f<p.e AND (h.t IS NULL OR h.t>p.s) GROUP BY w.ward_code",
   r->{Ward w=wards.computeIfAbsent(r.getString(1),k->new Ward());w.available=seconds(r,2);w.care=true;},start,end);

  if(midnight)atMidnight(c,p,wards);

  // Hospital stays (one per encounter) whose last bed stay ended in the period; the ward is the ward of the final exit.
  query(c,"WITH enc AS (SELECT x.tenant_id,x.facility_id,x.encounter_id,min(x.assigned_at) a,max(x.released_at) r,(array_agg(x.bed_id ORDER BY x.released_at DESC,x.assigned_at DESC))[1] last_bed "
   +"FROM bed_assignments x WHERE "+NOT_ERROR+"GROUP BY x.tenant_id,x.facility_id,x.encounter_id "
   +"HAVING bool_and(x.released_at IS NOT NULL) AND max(x.released_at)>=?::timestamptz AND max(x.released_at)<?::timestamptz) "
   +"SELECT w.ward_code,count(*),sum(extract(epoch FROM (enc.r-enc.a))) FROM enc "
   +"JOIN ward_beds b ON b.tenant_id=enc.tenant_id AND b.facility_id=enc.facility_id AND b.bed_id=enc.last_bed "
   +"JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id GROUP BY w.ward_code",r->{
    Ward w=wards.computeIfAbsent(r.getString(1),k->new Ward());w.stays=r.getLong(2);w.stay=seconds(r,3);
   },start,end);

  // The state right now. One active stay per bed is a database invariant (bed_one_active_occupant), so the join does not multiply beds.
  query(c,"SELECT w.ward_code,count(*) FILTER (WHERE b.status='IN_SERVICE'),count(*) FILTER (WHERE b.status='OUT_OF_SERVICE'),count(x.assignment_id) "
   +"FROM ward_units w JOIN ward_beds b ON b.tenant_id=w.tenant_id AND b.facility_id=w.facility_id AND b.ward_id=w.ward_id "
   +"LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL GROUP BY w.ward_code",r->{
    Ward w=wards.computeIfAbsent(r.getString(1),k->new Ward());w.bedsIn=r.getLong(2);w.bedsOut=r.getLong(3);w.current=r.getLong(4);
   });

  Ward total=new Ward();
  for(Ward w:wards.values())total.add(w);
  write(out,StatDims.of(),null,total);
  for(var e:wards.entrySet())write(out,StatDims.of("ward",e.getKey()),e.getKey(),e.getValue());

  // Daily census table for periods of at most 31 days; a day that has not ended at the cutoff has no row yet.
  if(p.days()<=31){
   for(LocalDate d=p.from();!d.isAfter(p.to());d=d.plusDays(1)){
    Instant t=d.plusDays(1).atStartOfDay(p.zone()).toInstant();
    if(t.isAfter(cutoff))break;
    Map<String,Long> day=new TreeMap<>();
    for(String ward:wards.keySet())day.put(ward,0L);
    query(c,"SELECT w.ward_code,count(*) FROM bed_assignments x "+WARD_OF_X+"WHERE "+NOT_ERROR+"AND x.assigned_at<?::timestamptz AND (x.released_at IS NULL OR x.released_at>=?::timestamptz) GROUP BY w.ward_code",
     r->day.put(r.getString(1),r.getLong(2)),t,t);
    long all=0;String date=d.toString();
    for(var e:day.entrySet()){all+=e.getValue();out.count("inpatient.midnight_census",StatDims.of("ward",e.getKey(),"date",date),e.getValue());}
    out.count("inpatient.midnight_census",StatDims.of("date",date),all);
   }
  }

  admissionsBySexAndAge(c,p,out,start,end);
  deathsByTimeSinceAdmission(c,out,start,end);
  dischargeDiagnoses(c,out,start,end);

  // Neither the bed release reasons nor the encounter outcomes have a value for a transfer to another facility.
  out.notCaptured("inpatient.external_transfers","Transfers to another facility","Transferts vers un autre établissement","NO_SOURCE_FIELD");
  if(scalar(c,"SELECT count(*) FROM ward_bed_service_history WHERE source='BACKFILL' AND recorded_at>?::timestamptz",start)>0)
   out.notCaptured("inpatient.bed_service_changes_before_history","Beds taken out of or returned to service before the service history began (each bed is assumed to have kept its status)",
    "Lits mis hors service ou remis en service avant le début de l'historique (chaque lit est supposé avoir gardé son état)","NO_SOURCE_FIELD");

  out.quality("inpatient.discharge_without_outcome","Stays ended without a confirmed outcome","Séjours terminés sans issue confirmée",
   scalar(c,"SELECT count(*) FROM bed_assignments x WHERE x.release_reason='DISCHARGED' AND x.released_at>=?::timestamptz AND x.released_at<?::timestamptz AND NOT EXISTS "
    +"(SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=x.tenant_id AND o.facility_id=x.facility_id AND o.encounter_id=x.encounter_id AND o.status='CONFIRMED')",start,end));
  out.quality("inpatient.stays_ended_without_primary_diagnosis","Hospital stays ended with no primary diagnosis","Séjours hospitaliers terminés sans diagnostic principal",
   scalar(c,ENDED+"SELECT count(*) FROM enc WHERE NOT EXISTS (SELECT 1 FROM encounter_diagnoses d WHERE "+PRIMARY_OF_ENC+")",start,end));
  out.quality("inpatient.stay_open_over_60_days","Stays still open after more than 60 days","Séjours encore ouverts après plus de 60 jours",
   scalar(c,"SELECT count(*) FROM bed_assignments x WHERE x.released_at IS NULL AND (SELECT min(y.assigned_at) FROM bed_assignments y WHERE y.tenant_id=x.tenant_id AND y.facility_id=x.facility_id "
    +"AND y.encounter_id=x.encounter_id AND y.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR')<?::timestamptz",cutoff.minus(Duration.ofDays(60))));
  out.quality("inpatient.assigned_in_error","Bed placements cancelled as assigned in error","Installations dans un lit annulées pour erreur d'attribution",
   scalar(c,"SELECT count(*) FROM bed_assignments x WHERE x.release_reason='ASSIGNED_IN_ERROR' AND x.released_at>=?::timestamptz AND x.released_at<?::timestamptz",start,end));
  return out;
 }

 /**
  * Replaces the exact times by the midnight counts: per ward, the patients present and the beds in service at the end of each day of the period, added
  * up. A day that has not ended at the cutoff is not counted yet. One person or bed at one midnight is one day.
  */
 private static void atMidnight(Connection c,StatPeriod p,Map<String,Ward> wards) throws SQLException {
  for(Ward w:wards.values()){w.occupied=BigDecimal.ZERO;w.available=BigDecimal.ZERO;}
  String nights="WITH n AS (SELECT t FROM (SELECT ((d::date+1)::timestamp AT TIME ZONE ?) t FROM generate_series(?::date,?::date,interval '1 day') d) x WHERE t<=?::timestamptz) ";
  nights(c,p,nights+"SELECT w.ward_code,count(*) FROM n JOIN bed_assignments x ON x.assigned_at<n.t AND (x.released_at IS NULL OR x.released_at>=n.t) "+WARD_OF_X
   +"WHERE "+NOT_ERROR+"GROUP BY w.ward_code",r->wards.computeIfAbsent(r.getString(1),k->new Ward()).occupied=DAY.multiply(r.getBigDecimal(2)));
  nights(c,p,nights+",h AS (SELECT tenant_id,facility_id,ward_id,status,effective_from f,lead(effective_from) OVER (PARTITION BY tenant_id,facility_id,bed_id ORDER BY effective_from,history_id) u FROM ward_bed_service_history) "
   +"SELECT w.ward_code,count(*) FROM n JOIN h ON h.status='IN_SERVICE' AND h.f<n.t AND (h.u IS NULL OR h.u>=n.t) "
   +"JOIN ward_units w ON w.tenant_id=h.tenant_id AND w.facility_id=h.facility_id AND w.ward_id=h.ward_id GROUP BY w.ward_code",
   r->wards.computeIfAbsent(r.getString(1),k->new Ward()).available=DAY.multiply(r.getBigDecimal(2)));
 }
 private static void nights(Connection c,StatPeriod p,String sql,Each each) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(15);s.setString(1,p.zone().getId());s.setObject(2,p.from());s.setObject(3,p.to());s.setTimestamp(4,Timestamp.from(p.cutoff()));
   try(ResultSet r=s.executeQuery()){while(r.next())each.row(r);}
  }
 }
 /**
  * Admissions of the period (the same events as inpatient.admissions) by sex and by age on the local date of admission. Only groups that occur are
  * written. An admission with no recorded sex is in no sex row; it is counted in the quality figure inpatient.admissions_sex_not_recorded.
  */
 private static void admissionsBySexAndAge(Connection c,StatPeriod p,StatResult out,Instant start,Instant end) throws SQLException {
  Map<String,Long> sex=new TreeMap<>(),band=new TreeMap<>();long noSex=0;
  try(PreparedStatement s=c.prepareStatement("SELECT y.sex,"+StatDims.ageBandSql("y.dob","y.est","y.ev")+",count(*) FROM ("
    +"SELECT g.administrative_sex AS sex,g.date_of_birth AS dob,g.estimated_age_years AS est,(x.assigned_at AT TIME ZONE ?)::date AS ev "
    +"FROM bed_assignments x LEFT JOIN patient_registration_demographics g ON g.tenant_id=x.tenant_id AND g.patient_id=x.patient_id "
    +"WHERE "+NOT_ERROR+"AND x.assigned_at>=?::timestamptz AND x.assigned_at<?::timestamptz AND NOT EXISTS (SELECT 1 FROM bed_assignments pr WHERE pr.tenant_id=x.tenant_id "
    +"AND pr.facility_id=x.facility_id AND pr.release_command_id=x.command_id AND pr.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR')) y GROUP BY 1,2")){
   s.setQueryTimeout(15);s.setString(1,p.zone().getId());s.setTimestamp(2,Timestamp.from(start));s.setTimestamp(3,Timestamp.from(end));
   try(ResultSet r=s.executeQuery()){
    while(r.next()){long n=r.getLong(3);noSex+=OutpatientArea.sexRow(sex,r.getString(1),n);band.merge(r.getString(2)==null?"unknown":r.getString(2),n,Long::sum);}
   }
  }
  for(var e:sex.entrySet())out.count("inpatient.admissions",StatDims.of("sex",e.getKey()),e.getValue());
  for(var e:band.entrySet())out.count("inpatient.admissions",StatDims.of("ageBand",e.getKey()),e.getValue());
  OutpatientArea.sexNotRecorded(out,"inpatient.admissions",noSex);
 }

 /**
  * Hospital stays that ended in death in the period, by the time from the first placement in a bed to the final exit, in three groups cut at the
  * facility's two limits (default 24 and 48 hours). A stay ended in death when its last bed stay was released as DECEASED, or as DISCHARGED with a
  * confirmed encounter outcome DECEASED. All three groups are always written, so a zero is a real zero.
  */
 private void deathsByTimeSinceAdmission(Connection c,StatResult out,Instant start,Instant end) throws SQLException {
  int early=settings.earlyDeathHours(),late=settings.lateDeathHours();
  long[] n=new long[3];
  query(c,ENDED+"SELECT count(*) FILTER (WHERE t.h<"+early+"),count(*) FILTER (WHERE t.h>="+early+" AND t.h<"+late+"),count(*) FILTER (WHERE t.h>="+late+") FROM ("
   +"SELECT extract(epoch FROM (enc.r-enc.a))/3600.0 AS h FROM enc LEFT JOIN encounter_outcomes o ON o.tenant_id=enc.tenant_id AND o.facility_id=enc.facility_id "
   +"AND o.encounter_id=enc.encounter_id AND o.status='CONFIRMED' WHERE enc.last_reason='DECEASED' OR (enc.last_reason='DISCHARGED' AND o.outcome='DECEASED')) t",
   r->{for(int i=0;i<3;i++)n[i]=r.getLong(i+1);},start,end);
  String[] groups={"UNDER_"+early+"H",early+"H_TO_"+late+"H",late+"H_OR_MORE"};
  out.count("inpatient.deaths_by_time_since_admission",StatDims.of(),n[0]+n[1]+n[2]);
  for(int i=0;i<3;i++)out.count("inpatient.deaths_by_time_since_admission",StatDims.of("category",groups[i]),n[i]);
 }

 /**
  * The primary diagnosis of the hospital stays that ended in the period, ranked; the first 20 codes are written. Each encounter has at most one ACTIVE
  * PRIMARY diagnosis (V025), so each stay is counted once. The total row is every ended stay that has one, not only the first 20.
  */
 private static void dischargeDiagnoses(Connection c,StatResult out,Instant start,Instant end) throws SQLException {
  List<String[]> codes=new ArrayList<>();List<Long> counts=new ArrayList<>();long[] total={0};
  query(c,ENDED+"SELECT d.code_system,d.code,count(*) AS n FROM enc JOIN encounter_diagnoses d ON "+PRIMARY_OF_ENC+"GROUP BY d.code_system,d.code ORDER BY n DESC,d.code_system,d.code",r->{
   long n=r.getLong(3);total[0]+=n;
   if(codes.size()<TOP){codes.add(new String[]{r.getString(1),r.getString(2)});counts.add(n);}
  },start,end);
  out.count("inpatient.discharge_leading_diagnoses",StatDims.of(),total[0]);
  for(int i=0;i<codes.size();i++)out.count("inpatient.discharge_leading_diagnoses",StatDims.of("rank",Integer.toString(i+1),"code",codes.get(i)[1],"codeSystem",codes.get(i)[0]),counts.get(i));
 }

 /** All rows of one ward, or of the facility when ward is null. */
 private static void write(StatResult out,Map<String,String> b,String ward,Ward w){
  out.count("inpatient.opening_census",b,w.opening).count("inpatient.admissions",b,w.admissions).count("inpatient.transfers_in",b,w.in).count("inpatient.transfers_out",b,w.out)
   .count("inpatient.exits",b,w.exits());
  for(int i=0;i<OUTCOMES.length;i++)out.count("inpatient.exits",ward==null?StatDims.of("outcome",OUTCOMES[i]):StatDims.of("ward",ward,"outcome",OUTCOMES[i]),w.exits[i]);
  BigDecimal occupied=days(w.occupied),available=days(w.available);
  out.count("inpatient.closing_census",b,w.closing)
   .row("inpatient.occupied_bed_days",b,occupied,"OBSERVED").row("inpatient.available_bed_days",b,available,"OBSERVED")
   .rate("inpatient.bed_occupancy_rate",b,occupied,available,1,true)
   .count("inpatient.stays_ended",b,w.stays).rate("inpatient.average_length_of_stay",b,w.stay.divide(DAY,4,RoundingMode.HALF_UP),BigDecimal.valueOf(w.stays),2,false)
   .count("inpatient.current_inpatients",b,w.current).count("inpatient.beds_in_service",b,w.bedsIn).count("inpatient.beds_out_of_service",b,w.bedsOut);
  // Deaths are the DECEASED exits. A ward that gave no inpatient care in the period has no figure, which is not the same as a zero.
  if(w.care)out.count("inpatient.deaths",b,w.exits[2]);else out.notApplicable("inpatient.deaths",b);
 }
}
