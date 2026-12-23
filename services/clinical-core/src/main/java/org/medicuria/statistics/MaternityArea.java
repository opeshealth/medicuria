package org.medicuria.statistics;

import org.medicuria.nursing.api.MaternityCounts;
import java.sql.*;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** Hospital statistician, area "maternity". What it can count truthfully:
 *  - the maternity records of the labour ward (V524, V900, V1242, read through the nursing module): deliveries, births, birth weight, antenatal visits, checks after birth;
 *  - a baby registered as a provisional NEWBORN identity (V172 patient_provisional_reasons), optionally linked to the mother. Twins are two rows with the same
 *    mother: two babies, one woman. The date is the date of REGISTRATION, not a recorded date of delivery;
 *  - neonatal deaths: a confirmed death (V041) of a person whose registered date of birth is at most 28 days before the local date of the death;
 *  - what clinicians CODED: encounters with a delivery diagnosis code, and deaths of women whose encounter carries an obstetric diagnosis code (V025). The code
 *    lists are the facility's ({@link StatisticsAreas.Settings}); a coded diagnosis is not a delivery register.
 *  Counts only, never an identifier. */
public final class MaternityArea implements StatArea {
 private static final String NEWBORN=" r.reason='NEWBORN' AND r.recorded_at>=? AND r.recorded_at<? ";
 private static final String CONFIRMED_DEATH=" o.outcome='DECEASED' AND o.status='CONFIRMED' AND o.confirmed_at>=? AND o.confirmed_at<? ";
 private static final String CODED=" d.status='ACTIVE' AND d.certainty<>'RULED_OUT' AND d.code_system=? ";
 private final StatisticsAreas.Settings settings;

 public MaternityArea(){this(StatisticsAreas.DEFAULTS);}
 public MaternityArea(StatisticsAreas.Settings settings){this.settings=Objects.requireNonNull(settings,"settings");}

 @Override public String key(){return "maternity";}

 @Override public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult r=new StatResult(key(),p);
  r.indicator("maternity.newborns_registered","Babies registered as newborns","Nouveau-nés enregistrés","COUNT","PEOPLE");
  r.indicator("maternity.women_with_newborn_registered","Women with at least one newborn registered","Femmes ayant au moins un nouveau-né enregistré","COUNT","PEOPLE");
  r.indicator("maternity.neonatal_deaths","Neonatal deaths (death confirmed within 28 days of the registered date of birth)","Décès néonatals (décès confirmé dans les 28 jours suivant la date de naissance enregistrée)","COUNT","PEOPLE");
  r.indicator("maternity.encounters_with_delivery_diagnosis","Encounters with a delivery diagnosis code ("+settings.diagnosisCodeSystem()+"), by code group",
   "Épisodes de soins avec un code de diagnostic d'accouchement ("+settings.diagnosisCodeSystem()+"), par groupe de codes","COUNT","VISITS");
  r.indicator("maternity.deaths_with_obstetric_diagnosis","Deaths of women whose encounter has an obstetric diagnosis code ("+settings.diagnosisCodeSystem()+"); not a certified maternal death",
   "Décès de femmes dont l'épisode de soins porte un code de diagnostic obstétrical ("+settings.diagnosisCodeSystem()+") ; ce n'est pas un décès maternel certifié","COUNT","PEOPLE");
  Timestamp from=MortalityArea.ts(p.start()),to=MortalityArea.ts(p.endExclusive());

  Map<String,Long> sex=new LinkedHashMap<>();for(String x:MortalityArea.SEXES)sex.put(x,0L);long total=0,noSex=0;
  try(PreparedStatement s=c.prepareStatement("SELECT g.administrative_sex,count(*) FROM patient_provisional_reasons r LEFT JOIN patient_registration_demographics g ON g.tenant_id=r.tenant_id AND g.patient_id=r.patient_id"
    +" WHERE"+NEWBORN+"GROUP BY g.administrative_sex")){
   s.setQueryTimeout(MortalityArea.TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next()){long n=q.getLong(2);total+=n;noSex+=OutpatientArea.sexRow(sex,q.getString(1),n);}}
  }
  r.count("maternity.newborns_registered",Map.of(),total);
  for(var e:sex.entrySet())r.count("maternity.newborns_registered",StatDims.of("sex",e.getKey()),e.getValue());
  OutpatientArea.sexNotRecorded(r,"maternity.newborns_registered",noSex);
  r.count("maternity.women_with_newborn_registered",Map.of(),
   MortalityArea.scalar(c,"SELECT count(DISTINCT r.mother_patient_id) FROM patient_provisional_reasons r WHERE"+NEWBORN+"AND r.mother_patient_id IS NOT NULL",from,to));

  neonatalDeaths(c,p,r,from,to);
  deliveryDiagnoses(c,r,from,to);
  obstetricDeaths(c,r,from,to);

  records(c,p,r);

  // {key, English, French}: none of these has a record in clinical-core. A coded diagnosis is offered above where one exists; it is not the register.
  String[][] absent={
   {"maternity.family_planning","Family planning consultations and methods provided","Consultations de planification familiale et méthodes fournies"},
   {"maternity.maternal_complications","Maternal complications","Complications maternelles"},
   {"maternity.neonatal_outcomes","Neonatal outcomes other than death","Issues néonatales autres que le décès"},
   {"maternity.maternal_deaths","Maternal deaths (pregnancy status at death)","Décès maternels (état de grossesse au moment du décès)"},
   {"maternity.child_growth_monitoring","Child growth monitoring","Suivi de la croissance de l'enfant"},
   {"maternity.civil_registration_declarations","Birth and death declarations sent to civil registration","Déclarations de naissance et de décès transmises à l'état civil"}};
  for(String[] a:absent)r.notCaptured(a[0],a[1],a[2],"NO_SOURCE_FIELD");
  return r;
 }

 /** The maternity register itself: what the midwives recorded, each figure with its total. */
 private static void records(Connection c,StatPeriod p,StatResult r)throws SQLException{
  var from=p.start();var to=p.endExclusive();
  r.indicator("maternity.deliveries_by_mode","Deliveries by mode of delivery (delivery register)","Accouchements par mode d'accouchement (registre des accouchements)","COUNT","PEOPLE");
  r.indicator("maternity.live_births_and_stillbirths","Live births and stillbirths","Naissances vivantes et mort-nés","COUNT","PEOPLE");
  r.indicator("maternity.birth_weight_groups","Live births by birth weight (low birth weight: below 2500 g)","Naissances vivantes par poids de naissance (faible poids : moins de 2500 g)","COUNT","PEOPLE");
  r.indicator("maternity.antenatal_contacts_by_number","Antenatal care contacts by contact number (visits recorded at this hospital)","Contacts de consultation prénatale par numéro de contact (visites notées dans cet hôpital)","COUNT","VISITS");
  r.indicator("maternity.postnatal_contacts","Checks of mother and baby after birth","Contrôles de la mère et du bébé après la naissance","COUNT","VISITS");
  groups(r,"maternity.deliveries_by_mode","category",MaternityCounts.deliveriesByMode(c,from,to));
  groups(r,"maternity.live_births_and_stillbirths","outcome",MaternityCounts.birthsByOutcome(c,from,to));
  groups(r,"maternity.birth_weight_groups","category",MaternityCounts.liveBirthsByWeight(c,from,to));
  groups(r,"maternity.antenatal_contacts_by_number","category",MaternityCounts.antenatalVisitsByNumber(c,from,to));
  r.count("maternity.postnatal_contacts",Map.of(),MaternityCounts.checksAfterBirth(c,from,to));
 }
 private static void groups(StatResult r,String key,String by,Map<String,Long> figures){
  r.count(key,Map.of(),figures.values().stream().mapToLong(Long::longValue).sum());
  for(var e:figures.entrySet())r.count(key,StatDims.of(by,e.getKey()),e.getValue());
 }

 /**
  * People whose death was confirmed in the period and whose registered date of birth is 0 to 28 days before the local date of the death (the contract's
  * 0-28d band), split into 0-6 days and 7-28 days. One row per person. A baby with no registered date of birth cannot be placed here: it is counted
  * under quality, never guessed from an estimated age in years.
  */
 private static void neonatalDeaths(Connection c,StatPeriod p,StatResult r,Timestamp from,Timestamp to)throws SQLException{
  long early=0,late=0,undated=0;
  try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT ON (o.patient_id) o.confirmed_at,g.date_of_birth FROM "+MortalityArea.DEATHS+" o"
    +" LEFT JOIN patient_registration_demographics g ON g.tenant_id=o.tenant_id AND g.patient_id=o.patient_id WHERE"+CONFIRMED_DEATH+"ORDER BY o.patient_id,o.confirmed_at")){
   s.setQueryTimeout(MortalityArea.TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);
   try(ResultSet q=s.executeQuery()){while(q.next()){
    LocalDate on=q.getTimestamp(1).toInstant().atZone(p.zone()).toLocalDate(),dob=q.getObject(2,LocalDate.class);
    if(dob==null){undated++;continue;}
    long days=ChronoUnit.DAYS.between(dob,on);
    if(days>=0&&days<=6)early++;else if(days>=7&&days<=28)late++;
   }}
  }
  r.count("maternity.neonatal_deaths",Map.of(),early+late);
  r.count("maternity.neonatal_deaths",StatDims.of("category","0-6d"),early);
  r.count("maternity.neonatal_deaths",StatDims.of("category","7-28d"),late);
  r.quality("maternity.deaths_without_date_of_birth","Deaths of people with no registered date of birth (cannot be classed as neonatal or not)","Décès de personnes sans date de naissance enregistrée (impossible de dire s'ils sont néonatals)",undated);
 }

 /**
  * Distinct encounters with an active, not ruled-out diagnosis recorded in the period whose code starts with one of the facility's delivery prefixes.
  * One row per prefix (an encounter coded under two prefixes is under both) and the facility total of distinct encounters. With an empty list the
  * figure is not applicable, which is not the same as zero.
  */
 private void deliveryDiagnoses(Connection c,StatResult r,Timestamp from,Timestamp to)throws SQLException{
  List<String> prefixes=settings.deliveryCodePrefixes();
  if(prefixes.isEmpty()){r.notApplicable("maternity.encounters_with_delivery_diagnosis",Map.of());return;}
  Map<String,Long> by=new LinkedHashMap<>();for(String x:prefixes)by.put(x,0L);long total=0;
  Array list=c.createArrayOf("text",prefixes.toArray());
  try(PreparedStatement s=c.prepareStatement("SELECT GROUPING(pre.v),pre.v,count(DISTINCT d.encounter_id) FROM encounter_diagnoses d JOIN unnest(?::text[]) AS pre(v) ON left(d.code,length(pre.v))=pre.v"
    +" WHERE"+CODED+"AND d.recorded_at>=? AND d.recorded_at<? GROUP BY GROUPING SETS ((),(pre.v))")){
   s.setQueryTimeout(MortalityArea.TIMEOUT);s.setArray(1,list);s.setString(2,settings.diagnosisCodeSystem());s.setTimestamp(3,from);s.setTimestamp(4,to);
   try(ResultSet q=s.executeQuery()){while(q.next()){if(q.getInt(1)==1)total=q.getLong(3);else by.put(q.getString(2),q.getLong(3));}}
  }finally{list.free();}
  r.count("maternity.encounters_with_delivery_diagnosis",Map.of(),total);
  for(var e:by.entrySet())r.count("maternity.encounters_with_delivery_diagnosis",StatDims.of("code",e.getKey(),"codeSystem",settings.diagnosisCodeSystem()),e.getValue());
 }

 /** Distinct women (registered sex female) whose death was confirmed in the period on an encounter with an active, not ruled-out obstetric diagnosis code. */
 private void obstetricDeaths(Connection c,StatResult r,Timestamp from,Timestamp to)throws SQLException{
  List<String> prefixes=settings.obstetricCodePrefixes();
  if(prefixes.isEmpty()){r.notApplicable("maternity.deaths_with_obstetric_diagnosis",Map.of());return;}
  long n=0;
  Array list=c.createArrayOf("text",prefixes.toArray());
  try(PreparedStatement s=c.prepareStatement("SELECT count(DISTINCT o.patient_id) FROM "+MortalityArea.DEATHS+" o JOIN patient_registration_demographics g ON g.tenant_id=o.tenant_id AND g.patient_id=o.patient_id"
    +" AND g.administrative_sex='female' WHERE"+CONFIRMED_DEATH+"AND EXISTS (SELECT 1 FROM encounter_diagnoses d JOIN unnest(?::text[]) AS pre(v) ON left(d.code,length(pre.v))=pre.v"
    +" WHERE d.tenant_id=o.tenant_id AND d.facility_id=o.facility_id AND d.encounter_id=o.encounter_id AND"+CODED+")")){
   s.setQueryTimeout(MortalityArea.TIMEOUT);s.setTimestamp(1,from);s.setTimestamp(2,to);s.setArray(3,list);s.setString(4,settings.diagnosisCodeSystem());
   try(ResultSet q=s.executeQuery()){if(q.next())n=q.getLong(1);}
  }finally{list.free();}
  r.count("maternity.deaths_with_obstetric_diagnosis",Map.of(),n);
 }
}
