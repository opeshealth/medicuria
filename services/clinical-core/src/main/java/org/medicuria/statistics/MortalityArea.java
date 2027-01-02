package org.medicuria.statistics;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.medicuria.facility.api.DeathReads;
import org.medicuria.triage.api.EmergencyDeathReads;

/** Hospital statistician, area "mortality": morbidity and mortality aggregates from encounter_diagnoses (V025), encounter_outcomes (V041), bed_assignments (V024),
 *  consultation_queue_entries (V421) and patient_registration_demographics (V005, V211). Read-only; counts only, never an identifier, a name or free text.
 *  An encounter is an inpatient stay when it has a bed assignment that was not released as ASSIGNED_IN_ERROR; an outpatient consultation when it has a queue entry and no such bed.
 *  The third ranked table is the PRIMARY DIAGNOSIS OF THE ENCOUNTER of patients who died: clinical-core holds no certified underlying cause of death. */
public final class MortalityArea implements StatArea {
 static final int TOP=20,TIMEOUT=30;
 static final List<String> AGE_BANDS=StatDims.AGE_BANDS,SEXES=StatDims.SEXES;
 private static final String PRIMARY=" AND d.status='ACTIVE' AND d.diagnosis_role='PRIMARY' AND d.certainty<>'RULED_OUT'";
 private static final String CONFIRMED_DEATH=" o.outcome='DECEASED' AND o.status='CONFIRMED' AND o.confirmed_at>=? AND o.confirmed_at<? ";

 /** The person's deaths as counted everywhere: confirmed DECEASED outcomes and deaths signed by a doctor (V518), one per person, the first of them.
  *  A death that was corrected afterwards (V1241) is not counted. The columns are those of encounter_outcomes that the figures read. */
 static final String DEATHS=DeathReads.deaths(EmergencyDeathReads.confirmed("DECEASED"));
 /** Confirmed as brought in dead by the emergency department, and in no figure of deaths. */
 static final String BROUGHT_IN_DEAD=DeathReads.broughtInDead(EmergencyDeathReads.confirmed("DEAD_ON_ARRIVAL"),DEATHS);
 private static final String EXITS=DeathReads.exits(DEATHS);
 private static final String SIGNED=DeathReads.SIGNED;
 /** SQL scalar: the ward of the last bed of the stay of row alias o; null without one. */
 private static final String LAST_WARD="(SELECT w.ward_code FROM bed_assignments b JOIN ward_beds wb ON wb.tenant_id=b.tenant_id AND wb.facility_id=b.facility_id AND wb.bed_id=b.bed_id"
  +" JOIN ward_units w ON w.tenant_id=wb.tenant_id AND w.facility_id=wb.facility_id AND w.ward_id=wb.ward_id WHERE b.tenant_id=o.tenant_id AND b.facility_id=o.facility_id"
  +" AND b.encounter_id=o.encounter_id AND b.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' ORDER BY b.assigned_at DESC,b.assignment_id LIMIT 1)";
 private final StatisticsAreas.Settings settings;

 public MortalityArea(){this(StatisticsAreas.DEFAULTS);}
 public MortalityArea(StatisticsAreas.Settings settings){this.settings=Objects.requireNonNull(settings,"settings");}

 @Override public String key(){return "mortality";}

 /** SQL predicate: the encounter of row alias {@code a} was an inpatient stay. */
 static String bed(String a){return " EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id="+a+".tenant_id AND b.facility_id="+a+".facility_id AND b.encounter_id="+a+".encounter_id AND b.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR') ";}
 static Timestamp ts(Instant i){return Timestamp.from(i);}
 static long scalar(Connection c,String sql,Object...a)throws SQLException{
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(TIMEOUT);for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getLong(1):0L;}}
 }

 @Override public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult r=new StatResult(key(),p);
  table(r,"mortality.outpatient_leading_causes","Leading causes of outpatient consultation (primary diagnosis)","Principales causes de consultation externe (diagnostic principal)","VISITS");
  table(r,"mortality.admission_leading_causes","Leading causes of admission (primary diagnosis)","Principales causes d'hospitalisation (diagnostic principal)","VISITS");
  table(r,"mortality.death_leading_diagnoses","Primary diagnosis of the encounter of patients who died (not a certified cause of death)","Diagnostic principal du séjour des patients décédés (ce n'est pas une cause de décès certifiée)","PEOPLE");
  r.indicator("mortality.deaths","Deaths confirmed in the period","Décès confirmés pendant la période","COUNT","PEOPLE");
  r.indicator("mortality.diagnoses_by_certainty","Diagnoses recorded, by certainty","Diagnostics enregistrés, par degré de certitude","COUNT","ITEMS");
  r.indicator("mortality.deaths_on_emergency_visits","Deaths confirmed on an emergency visit that was never admitted to a bed","Décès confirmés lors d'une visite urgente sans hospitalisation","COUNT","PEOPLE");
  r.indicator("mortality.diagnoses_by_classification","Diagnoses recorded, by the classification used for coding","Diagnostics enregistrés, selon la classification utilisée pour le codage","COUNT","ITEMS");
  // The hospital mortality report (Print lists) is made from these four: the same people as mortality.deaths, so each of them adds up to it.
  r.indicator("mortality.deaths_by_place_age_and_sex","Deaths by ward of the last bed (category OTHER: never in a bed), age group and sex","Décès par service du dernier lit (catégorie OTHER : jamais dans un lit), tranche d'âge et sexe","COUNT","PEOPLE");
  r.indicator("mortality.deaths_by_time_since_admission","Deaths of admitted patients, by time from the first bed to the death","Décès de patients hospitalisés, selon le délai entre le premier lit et le décès","COUNT","PEOPLE");
  r.indicator("mortality.deaths_by_coded_cause","Deaths with a coded cause on the medical certificate (underlying cause; failing that the cause it was due to, then the direct one)","Décès dont une cause est codée sur le certificat médical (cause initiale ; à défaut la cause dont elle découle, puis la cause directe)","COUNT","PEOPLE");
  r.indicator("mortality.institutional_death_rate","Institutional death rate (deaths among inpatient exits)","Taux de mortalité hospitalière (décès parmi les sorties d'hospitalisation)","PERCENT","VISITS");
  Timestamp from=ts(p.start()),to=ts(p.endExclusive());

  ranked(c,r,"mortality.outpatient_leading_causes","WHERE d.recorded_at>=? AND d.recorded_at<? AND EXISTS (SELECT 1 FROM consultation_queue_entries q WHERE q.tenant_id=d.tenant_id AND q.facility_id=d.facility_id AND q.encounter_id=d.encounter_id) AND NOT"+bed("d"),from,to);
  ranked(c,r,"mortality.admission_leading_causes","JOIN (SELECT tenant_id,facility_id,encounter_id,min(assigned_at) AS first_at FROM bed_assignments WHERE release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' GROUP BY tenant_id,facility_id,encounter_id) a"
   +" ON a.tenant_id=d.tenant_id AND a.facility_id=d.facility_id AND a.encounter_id=d.encounter_id WHERE a.first_at>=? AND a.first_at<?",from,to);
  ranked(c,r,"mortality.death_leading_diagnoses","JOIN "+DEATHS+" o ON o.tenant_id=d.tenant_id AND o.facility_id=d.facility_id AND o.encounter_id=d.encounter_id WHERE"+CONFIRMED_DEATH,from,to);

  deaths(c,p,r,from,to);

  Map<String,Long> certainty=new LinkedHashMap<>();for(String k:List.of("SUSPECTED","PROVISIONAL","CONFIRMED"))certainty.put(k,0L);
  try(PreparedStatement s=c.prepareStatement("SELECT certainty,count(*) FROM encounter_diagnoses WHERE status='ACTIVE' AND certainty IN ('SUSPECTED','PROVISIONAL','CONFIRMED') AND recorded_at>=? AND recorded_at<? GROUP BY certainty")){
   s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next())certainty.put(q.getString(1),q.getLong(2));}
  }
  long all=0;for(var e:certainty.entrySet()){all+=e.getValue();r.count("mortality.diagnoses_by_certainty",StatDims.of("status",e.getKey()),e.getValue());}
  r.count("mortality.diagnoses_by_certainty",Map.of(),all);

  // Which classification each active diagnosis of the period was coded in. The version of the classification is not recorded (see notCaptured).
  Map<String,Long> system=new TreeMap<>();long coded=0;
  try(PreparedStatement s=c.prepareStatement("SELECT code_system,count(*) FROM encounter_diagnoses WHERE status='ACTIVE' AND recorded_at>=? AND recorded_at<? GROUP BY code_system")){
   s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next()){system.put(q.getString(1),q.getLong(2));coded+=q.getLong(2);}}
  }
  r.count("mortality.diagnoses_by_classification",Map.of(),coded);
  for(var e:system.entrySet())r.count("mortality.diagnoses_by_classification",StatDims.of("codeSystem",e.getKey()),e.getValue());

  r.count("mortality.deaths_on_emergency_visits",Map.of(),scalar(c,TriageArea.EMERGENCY_DEATHS,from,to));
  r.indicator("mortality.brought_in_dead","People brought in dead (not counted as deaths of the hospital)","Personnes arrivées décédées (non comptées comme décès de l'hôpital)","COUNT","PEOPLE");
  r.count("mortality.brought_in_dead",Map.of(),scalar(c,"SELECT count(*) FROM "+BROUGHT_IN_DEAD+" o WHERE o.confirmed_at>=? AND o.confirmed_at<?",from,to));

  try(PreparedStatement s=c.prepareStatement("SELECT count(*) FILTER (WHERE o.outcome='DECEASED'),count(*) FROM "+EXITS+" o WHERE o.status='CONFIRMED'"
    +" AND o.confirmed_at>=? AND o.confirmed_at<? AND"+bed("o"))){
   s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){q.next();r.rate("mortality.institutional_death_rate",Map.of(),BigDecimal.valueOf(q.getLong(1)),BigDecimal.valueOf(q.getLong(2)),2,true);}
  }
  // The same rate for each ward a stay ended in: the numerators and the denominators add up to those of the hospital.
  try(PreparedStatement s=c.prepareStatement("SELECT x.ward,count(*) FILTER (WHERE x.outcome='DECEASED'),count(*) FROM (SELECT o.outcome,COALESCE("+LAST_WARD+",'unknown') AS ward FROM "+EXITS+" o WHERE o.status='CONFIRMED'"
    +" AND o.confirmed_at>=? AND o.confirmed_at<? AND"+bed("o")+") x GROUP BY x.ward ORDER BY x.ward")){
   s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next())r.rate("mortality.institutional_death_rate",StatDims.of("ward",q.getString(1)),BigDecimal.valueOf(q.getLong(2)),BigDecimal.valueOf(q.getLong(3)),2,true);}
  }

  r.quality("mortality.deaths_without_primary_diagnosis","Deaths whose encounter has no primary diagnosis","Décès dont le séjour n'a pas de diagnostic principal",
   scalar(c,"SELECT count(*) FROM "+DEATHS+" o WHERE"+CONFIRMED_DEATH+"AND o.encounter_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM encounter_diagnoses d WHERE d.tenant_id=o.tenant_id AND d.facility_id=o.facility_id AND d.encounter_id=o.encounter_id"+PRIMARY+")",from,to));

  r.notCaptured("mortality.certified_underlying_cause_of_death","Certified underlying cause of death","Cause initiale de décès certifiée","NO_SOURCE_FIELD");
  // V1330: what was written down after the signature. Deaths signed by a doctor only; one closed without that form has no cause to code and nothing to declare from.
  r.indicator("mortality.deaths_declared_to_civil_registry","Deaths signed by a doctor, by declaration at the civil registry","Décès signés par un médecin, selon la déclaration à l'état civil","COUNT","PEOPLE");
  long signed=scalar(c,"SELECT count(*) FROM "+SIGNED+" o WHERE o.confirmed_at>=? AND o.confirmed_at<?",from,to);
  long declared=scalar(c,"SELECT count(*) FROM "+SIGNED+" o WHERE o.confirmed_at>=? AND o.confirmed_at<? AND o.declared_on IS NOT NULL",from,to);
  r.count("mortality.deaths_declared_to_civil_registry",Map.of(),signed);
  r.count("mortality.deaths_declared_to_civil_registry",StatDims.of("status","DECLARED"),declared);
  r.count("mortality.deaths_declared_to_civil_registry",StatDims.of("status","NOT_DECLARED"),signed-declared);
  r.indicator("mortality.deaths_pending_cause_coding","Deaths awaiting cause-of-death coding","Décès en attente de codage de la cause","COUNT","PEOPLE");
  r.count("mortality.deaths_pending_cause_coding",Map.of(),scalar(c,"SELECT count(*) FROM "+SIGNED+" o WHERE o.confirmed_at>=? AND o.confirmed_at<? AND o.code_underlying IS NULL AND o.code_due_to IS NULL AND o.code_direct IS NULL",from,to));
  // Deaths are given by ward. A ward or a consultation point is not tied to a clinical service anywhere, so the hospital must say which belongs to which.
  r.notCaptured("mortality.leading_causes_by_service","Leading causes of illness and death by clinical service","Principales causes de morbidité et de mortalité par service clinique","NEEDS_HOSPITAL_DEFINITION");
  r.notCaptured("mortality.classification_version","Version of the classification used for coding","Version de la classification utilisée pour le codage","NO_SOURCE_FIELD");
  return r;
 }

 private static void table(StatResult r,String key,String en,String fr,String counts){
  r.indicator(key,en,fr,"COUNT",counts);
  r.indicator(key+"_share",en+": share of the table total",fr+" : part du total du tableau","PERCENT",counts);
 }

 /** One ranked table. Each encounter has at most one ACTIVE PRIMARY diagnosis (V025 unique index), so each encounter is counted once. The total row is the whole table, not only the top 20. */
 private static void ranked(Connection c,StatResult r,String key,String scope,Timestamp from,Timestamp to)throws SQLException{
  List<String[]> codes=new ArrayList<>();List<Long> counts=new ArrayList<>();long total=0;
  try(PreparedStatement s=c.prepareStatement("SELECT d.code_system,d.code,count(*) AS n FROM encounter_diagnoses d "+scope+PRIMARY+" GROUP BY d.code_system,d.code ORDER BY n DESC,d.code_system,d.code")){
   s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next()){long n=q.getLong(3);total+=n;if(codes.size()<TOP){codes.add(new String[]{q.getString(1),q.getString(2)});counts.add(n);}}}
  }
  r.count(key,Map.of(),total);
  r.rate(key+"_share",Map.of(),BigDecimal.valueOf(total),BigDecimal.valueOf(total),1,true);
  for(int i=0;i<codes.size();i++){
   Map<String,String> dims=StatDims.of("rank",Integer.toString(i+1),"code",codes.get(i)[1],"codeSystem",codes.get(i)[0]);
   r.count(key,dims,counts.get(i));
   r.rate(key+"_share",dims,BigDecimal.valueOf(counts.get(i)),BigDecimal.valueOf(total),1,true);
  }
 }

 /** Deaths count PEOPLE: one row per patient even if a data error left two confirmed death outcomes. Age is the age on the local date of confirmation. */
 private void deaths(Connection c,StatPeriod p,StatResult r,Timestamp from,Timestamp to)throws SQLException{
  int early=settings.earlyDeathHours(),late=settings.lateDeathHours();
  String[] groups={"UNDER_"+early+"H",early+"H_TO_"+late+"H",late+"H_OR_MORE"};
  Map<Map<String,String>,Long> detail=new LinkedHashMap<>(),delay=new LinkedHashMap<>(),cause=new LinkedHashMap<>();
  detail.put(Map.of(),0L);delay.put(Map.of(),0L);for(String g:groups)delay.put(StatDims.of("category",g),0L);cause.put(Map.of(),0L);
  Map<String,Long> category=new LinkedHashMap<>(),age=new LinkedHashMap<>(),sex=new LinkedHashMap<>(),ward=new TreeMap<>();long total=0,noSex=0;
  category.put("INPATIENT",0L);category.put("OTHER",0L);for(String b:AGE_BANDS)age.put(b,0L);for(String x:SEXES)sex.put(x,0L);
  try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT ON (o.patient_id) o.confirmed_at,g.date_of_birth,g.estimated_age_years,g.administrative_sex,"+bed("o")+"AS inpatient,"
    +LAST_WARD+" AS last_ward,"
    +"(SELECT min(b.assigned_at) FROM bed_assignments b WHERE b.tenant_id=o.tenant_id AND b.facility_id=o.facility_id AND b.encounter_id=o.encounter_id AND b.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR') AS first_bed_at,"
    +"COALESCE(v.code_underlying,v.code_due_to,v.code_direct) AS cause_code FROM "+DEATHS+" o"
    +" LEFT JOIN "+SIGNED+" v ON v.tenant_id=o.tenant_id AND v.facility_id=o.facility_id AND v.patient_id=o.patient_id"
    +" LEFT JOIN patient_registration_demographics g ON g.tenant_id=o.tenant_id AND g.patient_id=o.patient_id WHERE"+CONFIRMED_DEATH+"ORDER BY o.patient_id,o.confirmed_at")){
   s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next()){
    total++;
    LocalDate on=q.getTimestamp(1).toInstant().atZone(p.zone()).toLocalDate();
    LocalDate dob=q.getObject(2,LocalDate.class);int est=q.getInt(3);Integer estimated=q.wasNull()?null:Integer.valueOf(est);String sx=q.getString(4);
    category.merge(q.getBoolean(5)?"INPATIENT":"OTHER",1L,Long::sum);
    age.merge(StatDims.ageBand(dob,estimated,on),1L,Long::sum);
    noSex+=OutpatientArea.sexRow(sex,sx,1L);
    String lastWard=q.getString(6);if(lastWard!=null)ward.merge(lastWard,1L,Long::sum);
    boolean inpatient=q.getBoolean(5);String band=StatDims.ageBand(dob,estimated,on),known=StatDims.sex(sx);
    String by=inpatient?"ward":"category",place=!inpatient?"OTHER":lastWard==null?"unknown":lastWard;
    detail.merge(Map.of(),1L,Long::sum);detail.merge(StatDims.of(by,place,"ageBand",band),1L,Long::sum);
    if(known!=null)detail.merge(StatDims.of(by,place,"ageBand",band,"sex",known),1L,Long::sum);
    Timestamp firstBed=q.getTimestamp(7);
    if(inpatient&&firstBed!=null){
     long hours=Duration.between(firstBed.toInstant(),q.getTimestamp(1).toInstant()).toHours();
     String g=groups[hours<early?0:hours<late?1:2];
     delay.merge(Map.of(),1L,Long::sum);delay.merge(StatDims.of("category",g),1L,Long::sum);delay.merge(StatDims.of("ward",place,"category",g),1L,Long::sum);
    }
    String code=q.getString(8);
    if(code!=null){cause.merge(Map.of(),1L,Long::sum);cause.merge(StatDims.of("code",code),1L,Long::sum);cause.merge(StatDims.of(by,place,"code",code),1L,Long::sum);}
   }}
  }
  r.count("mortality.deaths",Map.of(),total);
  for(var e:category.entrySet())r.count("mortality.deaths",StatDims.of("category",e.getKey()),e.getValue());
  for(var e:age.entrySet())r.count("mortality.deaths",StatDims.of("ageBand",e.getKey()),e.getValue());
  for(var e:sex.entrySet())r.count("mortality.deaths",StatDims.of("sex",e.getKey()),e.getValue());
  OutpatientArea.sexNotRecorded(r,"mortality.deaths",noSex);
  for(var e:detail.entrySet())r.count("mortality.deaths_by_place_age_and_sex",e.getKey(),e.getValue());
  OutpatientArea.sexNotRecorded(r,"mortality.deaths_by_place_age_and_sex",noSex);
  for(var e:delay.entrySet())r.count("mortality.deaths_by_time_since_admission",e.getKey(),e.getValue());
  for(var e:cause.entrySet())r.count("mortality.deaths_by_coded_cause",e.getKey(),e.getValue());
  // Inpatient deaths by the ward of the last bed of the stay; only wards with a death are written, and they add up to category INPATIENT.
  for(var e:ward.entrySet())r.count("mortality.deaths",StatDims.of("ward",e.getKey()),e.getValue());
 }
}
