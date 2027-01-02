package org.medicuria.nursing;

import org.medicuria.registration.api.NewbornRegistration;
import org.medicuria.registration.api.PatientRecordNumbers;
import org.medicuria.registration.api.PatientSexReads;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.safety.HospitalWords;
import org.medicuria.security.TrustedAccessContext;

/**
 * Maternity records (V524/R524) for the wards and maternity drawing: pregnancies, antenatal visits, labours, partograph readings,
 * births (which close the labour and open the newborn record), birth notifications and newborn tag checks. Rides the M10 GATED BUILD
 * (Issue #71). Every write is append-only, idempotent on commandId, and audited (M10 nursing audit chain) and outboxed in the SAME
 * transaction. Tenant, facility and actor come only from the verified bearer; R524 scopes every row to them.
 * Capabilities: maternity:read (lists), maternity:write (records), clinical:workflow_rules (partograph warning limits).
 */
public final class MaternityJdbc {
 /** Naegele's rule: a term pregnancy lasts 280 days from the last menstrual period. Obstetric definition, not a hospital choice. */
 static final long GESTATION_DAYS=280;
 private final NursingHttpHandler.ScopedConnections connections;
 private final String authRef;
 private final NewbornRegistration newbornPatients;
 public record Result(Map<String,Object> body,boolean replayed){}
 public MaternityJdbc(NursingHttpHandler.ScopedConnections connections,String authorizationRef,NewbornRegistration newbornPatients){
  this.connections=Objects.requireNonNull(connections);
  this.newbornPatients=Objects.requireNonNull(newbornPatients);
  this.authRef=NursingDb.authRef(authorizationRef);
 }

 static void read(TrustedAccessContext a){
  if(!a.capabilities().contains("maternity:read")&&!a.capabilities().contains("maternity:write"))throw new Refused("permission_denied");
 }
 /** The hospital's maternity settings and vaccine calendar hold no patient: whoever may change them (clinical:workflow_rules) reads them too. */
 static void readRules(TrustedAccessContext a){if(!a.capabilities().contains("clinical:workflow_rules"))read(a);}
 static PreparedStatement ps(Connection c,String sql,Object... binds) throws SQLException {
  PreparedStatement s=c.prepareStatement(sql);s.setQueryTimeout(5);
  for(int i=0;i<binds.length;i++){Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b instanceof LocalDate d)s.setDate(i+1,Date.valueOf(d));
   else s.setObject(i+1,b);}
  return s;
 }
 private static UUID existing(Connection c,String table,String idCol,UUID command) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT "+idCol+" FROM "+table+" WHERE command_id=?",command);ResultSet r=s.executeQuery()){
   return r.next()?r.getObject(1,UUID.class):null;
  }
 }
 /** Rows as maps for the answer. The column label is the field name; times and dates become ISO text. */
 static List<Map<String,Object>> rows(Connection c,String sql,Object... binds) throws SQLException {
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=ps(c,sql,binds);ResultSet r=s.executeQuery()){
   var md=r.getMetaData();
   while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    for(int i=1;i<=md.getColumnCount();i++){
     Object v=r.getObject(i);
     if(v instanceof Timestamp t)v=t.toInstant().toString();
     else if(v instanceof Date d)v=d.toLocalDate().toString();
     else if(v instanceof UUID u)v=u.toString();
     m.put(md.getColumnLabel(i),v);
    }
    out.add(m);
   }
  }
  return out;
 }
 static Map<String,Object> one(Connection c,String sql,Object... binds) throws SQLException {
  var l=rows(c,sql,binds);if(l.isEmpty())throw new Refused("not_found");return l.get(0);
 }
 private void event(Connection c,TrustedAccessContext a,String aggregate,UUID id,long revision,String event,UUID command,String extra) throws SQLException {
  NursingDb.outbox(c,a,aggregate,id,revision,"nursing_maternity."+event,command,authRef,extra);
 }

 /**
  * Tells the doctor on duty, in the caller's transaction: the same report a nurse's call makes (V1165, kinds of V1181), which the relay hands to
  * M37 and the doctor's Notifications page shows. source is the call, the reading or the birth. The words stay in the report, not in the message.
  */
 private void tellDoctor(Connection c,TrustedAccessContext a,String kind,UUID patient,UUID source,String note,UUID command,Instant now) throws SQLException {
  NurseDoctorReportJdbc.raise(c,a,authRef,command,new NurseDoctorReportJdbc.New(kind,patient,null,source,null,null,null,null,note,a.actorId(),now),now);
 }

 // ---------------------------------------------------------------- settings
 record Settings(long version,int fhrLow,int fhrHigh,int maxContractions){}
 static Settings settings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT version,fhr_low,fhr_high,max_contractions FROM maternity_settings_current(?,?)",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("unavailable");
   return new Settings(r.getLong(1),r.getInt(2),r.getInt(3),r.getInt(4));
  }
 }
 private static Map<String,Object> settingsBody(Settings s){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",s.version());m.put("fetalHeartLow",s.fhrLow());m.put("fetalHeartHigh",s.fhrHigh());m.put("maxContractionsPer10Min",s.maxContractions());
  return m;
 }
 public Map<String,Object> readSettings(TrustedAccessContext a){
  readRules(a);return NursingDb.tx(connections.forActor(a),c->settingsBody(settings(c,a)));
 }
 /** Changes the fetal heart and contraction limits of the partograph. Needs clinical:workflow_rules. Writes a new version; readings already taken keep the version they were judged by. */
 public Result changeSettings(TrustedAccessContext a,UUID command,Long expectedVersion,int low,int high,int maxC,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);MaternityRules.settings(low,high,maxC);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(settingsBody(settings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   long cur=settings(c,a).version();
   if(expectedVersion!=null&&cur!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_settings (tenant_id,facility_id,version,command_id,fhr_low,fhr_high,max_contractions,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),cur+1,command,low,high,maxC,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_settings",new UUID(a.facilityId().getMostSignificantBits(),a.facilityId().getLeastSignificantBits()),cur+1,"settings_changed",command,"\"version\":"+(cur+1));
   return new Result(settingsBody(settings(c,a)),false);
  });
 }

 // ---------------------------------------------------------------- V1242: blood pressure limits (facility setting)
 record PressureSettings(long version,int systolicLow,int systolicHigh,int diastolicHigh){
  boolean alert(int systolic,int diastolic){return MaternityRules.pressureAlert(systolic,diastolic,systolicLow,systolicHigh,diastolicHigh);}
  /** The limits as figures, so the same words serve in English and French. */
  String words(){return systolicLow+"-"+(systolicHigh-1)+" / <"+diastolicHigh;}
 }
 static PressureSettings pressureSettings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT version,systolic_low,systolic_high,diastolic_high FROM maternity_pressure_settings_current(?,?)",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("unavailable");
   return new PressureSettings(r.getLong(1),r.getInt(2),r.getInt(3),r.getInt(4));
  }
 }
 private static Map<String,Object> pressureBody(PressureSettings s){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",s.version());m.put("systolicLow",s.systolicLow());m.put("systolicHigh",s.systolicHigh());m.put("diastolicHigh",s.diastolicHigh());
  return m;
 }
 public Map<String,Object> readPressureSettings(TrustedAccessContext a){
  readRules(a);return NursingDb.tx(connections.forActor(a),c->pressureBody(pressureSettings(c,a)));
 }
 /** Changes the blood pressure limits. Needs clinical:workflow_rules. Writes a new version, like {@link #changeSettings}. */
 public Result changePressureSettings(TrustedAccessContext a,UUID command,Long expectedVersion,long systolicLow,long systolicHigh,long diastolicHigh,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);MaternityRules.pressureSettings(systolicLow,systolicHigh,diastolicHigh);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_pressure_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(pressureBody(pressureSettings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_pressure_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   long cur=pressureSettings(c,a).version();
   if(expectedVersion!=null&&cur!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_pressure_settings (tenant_id,facility_id,version,command_id,systolic_low,systolic_high,diastolic_high,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),cur+1,command,(int)systolicLow,(int)systolicHigh,(int)diastolicHigh,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_pressure_settings",a.facilityId(),cur+1,"pressure_settings_changed",command,"\"version\":"+(cur+1));
   return new Result(pressureBody(pressureSettings(c,a)),false);
  });
 }
 // ---------------------------------------------------------------- V1702: when an antenatal test prompts the midwife (facility setting)
 /** Haemoglobin below the limit, or protein from the grade, is marked on the visit by the database (maternity_visits_test_prompts). No message goes out. */
 record AntenatalTestSettings(long version,int haemoglobinLow,int haemoglobinLowSecondTrimester,String urineProteinFrom){}
 static AntenatalTestSettings antenatalTestSettings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT version,haemoglobin_low_g_l,haemoglobin_low_second_trimester_g_l,urine_protein_from FROM maternity_antenatal_test_settings_current(?,?)",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("unavailable");
   return new AntenatalTestSettings(r.getLong(1),r.getInt(2),r.getInt(3),r.getString(4));
  }
 }
 private static Map<String,Object> antenatalTestBody(AntenatalTestSettings s){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",s.version());m.put("haemoglobinLowGl",s.haemoglobinLow());m.put("haemoglobinLowSecondTrimesterGl",s.haemoglobinLowSecondTrimester());m.put("urineProteinFrom",s.urineProteinFrom());
  return m;
 }
 public Map<String,Object> readAntenatalTestSettings(TrustedAccessContext a){
  readRules(a);return NursingDb.tx(connections.forActor(a),c->antenatalTestBody(antenatalTestSettings(c,a)));
 }
 /** Changes the limits. Needs clinical:workflow_rules. Writes a new version; visits already recorded keep the marks they were given. */
 public Result changeAntenatalTestSettings(TrustedAccessContext a,UUID command,Long expectedVersion,long haemoglobinLow,long haemoglobinLowSecondTrimester,String urineProteinFrom,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  int low=MaternityRules.range(haemoglobinLow,60,150,"invalid_settings"),second=MaternityRules.range(haemoglobinLowSecondTrimester,60,150,"invalid_settings");
  String from=MaternityRules.oneOf(urineProteinFrom,List.of("TRACE","PLUS_1","PLUS_2","PLUS_3"),"invalid_settings");
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_antenatal_test_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(antenatalTestBody(antenatalTestSettings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_antenatal_test_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   long cur=antenatalTestSettings(c,a).version();
   if(expectedVersion!=null&&cur!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_antenatal_test_settings (tenant_id,facility_id,version,command_id,haemoglobin_low_g_l,haemoglobin_low_second_trimester_g_l,urine_protein_from,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),cur+1,command,low,second,from,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_antenatal_test_settings",a.facilityId(),cur+1,"antenatal_test_settings_changed",command,"\"version\":"+(cur+1));
   return new Result(antenatalTestBody(antenatalTestSettings(c,a)),false);
  });
 }
 /** More rows than one page holds: said on the screen, never cut in silence. The caller asks for one row more than the page. */
 private static final int PAGE=200;
 private static Map<String,Object> page(List<Map<String,Object>> found){
  boolean more=found.size()>PAGE;
  Map<String,Object> m=new LinkedHashMap<>();m.put("items",more?found.subList(0,PAGE):found);m.put("truncated",more);return m;
 }
 /** A list with whether this person may also write, so a page for readers offers no form the service would refuse. */
 private static Map<String,Object> listFor(TrustedAccessContext a,List<Map<String,Object>> found){
  Map<String,Object> m=page(found);m.put("mayWrite",a.capabilities().contains("maternity:write"));return m;
 }
 /** A period of hospital days, both included; null is open. */
 public record Period(LocalDate from,LocalDate to){
  public static final Period ALL=new Period(null,null);
  public Period{if(from!=null&&to!=null&&to.isBefore(from))throw new Refused("invalid_filter");}
  Instant start(TrustedAccessContext a){return (from==null?LocalDate.of(1900,1,1):from).atStartOfDay(org.medicuria.safety.HospitalDay.zone(a)).toInstant();}
  Instant end(TrustedAccessContext a){return (to==null?LocalDate.of(9000,1,1):to.plusDays(1)).atStartOfDay(org.medicuria.safety.HospitalDay.zone(a)).toInstant();}
 }

 // ---------------------------------------------------------------- pregnancies
 private static final String PREG="SELECT p.pregnancy_id AS \"pregnancyId\",p.patient_id AS \"patientId\",p.gravida,p.para,COALESCE(dd.due_date,p.due_date) AS \"dueDate\",COALESCE(bg.blood_group,p.blood_group) AS \"bloodGroup\",p.registered_at AS \"registeredAt\","
  +"EXISTS (SELECT 1 FROM maternity_labours dl WHERE dl.pregnancy_id=p.pregnancy_id AND dl.state='DELIVERED') AS delivered,pc.reason AS \"closeReason\",pc.note AS \"closeNote\",pc.closed_at AS \"closedAt\","
  +"b.hiv_status AS \"hivStatus\",b.risk AS risk,COALESCE(b.version,0) AS \"backgroundVersion\",COALESCE(lv.alert,false) AS \"lastVisitAlert\" FROM maternity_pregnancies p LEFT JOIN maternity_pregnancy_closures pc ON pc.tenant_id=p.tenant_id AND pc.facility_id=p.facility_id AND pc.pregnancy_id=p.pregnancy_id "
  +"LEFT JOIN LATERAL (SELECT x.hiv_status,x.risk,x.version FROM maternity_pregnancy_background x WHERE x.pregnancy_id=p.pregnancy_id ORDER BY x.version DESC LIMIT 1) b ON true "
  // Not known at registration, added later (V1242): the latest version that names it.
  +"LEFT JOIN LATERAL (SELECT x.due_date FROM maternity_pregnancy_background x WHERE x.pregnancy_id=p.pregnancy_id AND x.due_date IS NOT NULL ORDER BY x.version DESC LIMIT 1) dd ON true "
  +"LEFT JOIN LATERAL (SELECT x.blood_group FROM maternity_pregnancy_background x WHERE x.pregnancy_id=p.pregnancy_id AND x.blood_group IS NOT NULL ORDER BY x.version DESC LIMIT 1) bg ON true "
  // Launch test MA1: the latest antenatal visit was outside the hospital's limits (judged and stamped when it was written), so the lists mark the risk.
  +"LEFT JOIN LATERAL (SELECT x.alert FROM maternity_antenatal_visits x WHERE x.pregnancy_id=p.pregnancy_id ORDER BY x.visited_at DESC LIMIT 1) lv ON true ";
 /** The latest 200 pregnancies, or those of one patient. Needs maternity:read. */
 public Map<String,Object> pregnancies(TrustedAccessContext a,UUID patient){
  read(a);
  NursingDb.ownPatient(a,patient);
  return NursingDb.tx(connections.forActor(a),c->listFor(a,patient==null
   ?rows(c,PREG+"ORDER BY p.registered_at DESC LIMIT 201")
   :rows(c,PREG+"WHERE p.patient_id=? ORDER BY p.registered_at DESC LIMIT 201",patient)));
 }
 /**
  * Opens a pregnancy record. Needs maternity:write. Refuses a patient recorded as male, a merged record, and more births than pregnancies.
  * The due date and blood group may stay empty until they are known.
  */
 public Result registerPregnancy(TrustedAccessContext a,UUID command,UUID patient,long gravida,long para,LocalDate due,String blood,Instant now){
  NursingDb.need(a,"maternity:write");
  int g=MaternityRules.range(gravida,1,30,"invalid_pregnancy"),p=MaternityRules.range(para,0,30,"invalid_pregnancy");
  if(p>g)throw new Refused("invalid_pregnancy");
  // Not known yet is an empty value, never a guess; both can be added later with the background.
  String bg=blood==null?null:MaternityRules.oneOf(blood,MaternityRules.BLOOD_GROUPS,"invalid_blood_group");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_pregnancies","pregnancy_id",command);
   if(prior!=null)return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",prior),true);
   NursingDb.checkPatient(c,a,patient);
   var demographics=PatientSexReads.administrativeSex(c,patient);
   if(demographics.isPresent())MaternityRules.motherSex(demographics.get().administrativeSex());
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_pregnancies (tenant_id,facility_id,pregnancy_id,command_id,patient_id,gravida,para,due_date,blood_group,registered_by,registered_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,patient,g,p,due,bg,a.actorId(),now,authRef)){s.executeUpdate();}
   event(c,a,"maternity_pregnancy",id,1,"pregnancy_registered",command,null);
   return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",id),false);
  });
 }
 /** Adds a new version of the background: HIV status, risks, due date, blood group. Needs maternity:write. Refuses a version the caller did not see. */
 public Result background(TrustedAccessContext a,UUID command,UUID pregnancy,long expectedVersion,String hiv,String risk,LocalDate due,String blood,Instant now){
  NursingDb.need(a,"maternity:write");
  String bg=blood==null?null:MaternityRules.oneOf(blood,MaternityRules.BLOOD_GROUPS,"invalid_blood_group");
  String h=MaternityRules.oneOf(hiv,MaternityRules.HIV,"invalid_hiv_status");String rk=MaternityRules.note(risk,1000);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_pregnancy_background WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy),true);
   }
   Map<String,Object> cur=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   long v=((Number)cur.get("backgroundVersion")).longValue();
   if(v!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_pregnancy_background (tenant_id,facility_id,pregnancy_id,version,command_id,hiv_status,risk,due_date,blood_group,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),pregnancy,v+1,command,h,rk,due,bg,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_background",pregnancy,v+1,"background_changed",command,null);
   return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy),false);
  });
 }

 /** Nothing new is planned, visited or started on a pregnancy somebody closed; the V1451 guards refuse it too. */
 static void openPregnancy(Connection c,UUID pregnancy) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_pregnancy_closures WHERE pregnancy_id=?",pregnancy);ResultSet r=s.executeQuery()){if(r.next())throw new Refused("pregnancy_closed");}
 }
 /**
  * Closes a pregnancy that ended without a birth recorded here, with a reason. Needs maternity:write. Refused once a birth is recorded, and while a
  * labour is open: that labour is closed first. The record stays; only the choices for new care end.
  */
 public Result closePregnancy(TrustedAccessContext a,UUID command,UUID pregnancy,String reason,String note,Instant now){
  NursingDb.need(a,"maternity:write");
  String why=MaternityRules.oneOf(reason,MaternityRules.PREGNANCY_CLOSE_REASONS,"invalid_reason"),n=MaternityRules.note(note,1000);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_pregnancy_closures","pregnancy_id",command);
   if(prior!=null){if(!prior.equals(pregnancy))throw new Refused("conflict");return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy),true);}
   Map<String,Object> preg=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   openPregnancy(c,pregnancy);
   if(Boolean.TRUE.equals(preg.get("delivered")))throw new Refused("pregnancy_has_birth");
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_labours WHERE pregnancy_id=? AND state='ACTIVE'",pregnancy);ResultSet r=s.executeQuery()){if(r.next())throw new Refused("labour_open");}
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_pregnancy_closures (tenant_id,facility_id,pregnancy_id,command_id,reason,note,closed_by,closed_at) VALUES (?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),pregnancy,command,why,n,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_pregnancy",pregnancy,2,"pregnancy_closed",command,"\"reason\":"+NursingJson.quote(why));
   return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy),false);
  });
 }

 // ---------------------------------------------------------------- antenatal visits
 private static final String VISIT="SELECT visit_id AS \"visitId\",pregnancy_id AS \"pregnancyId\",visited_at AS \"visitedAt\",gestation_weeks AS \"gestationWeeks\","
  +"systolic||'/'||diastolic AS \"bloodPressure\",weight_kg AS \"weightKg\",fundal_height_cm AS \"fundalHeightCm\",fetal_heart_rate AS \"fetalHeartRate\",note,next_visit_on AS \"nextVisitOn\",alert,"
  // V1631: the antenatal card fields; each is empty when it was not tested, not given or not felt.
  +"urine_protein AS \"urineProtein\",haemoglobin_g_dl AS \"haemoglobinGdl\",malaria_prevention_dose AS \"malariaPreventionDose\",tetanus_dose AS \"tetanusDose\",iron_folate_given AS \"ironFolateGiven\",presentation,"
  // V1702: the database compares both tests with the hospital's limits; empty when not tested, or recorded before.
  +"low_haemoglobin AS \"lowHaemoglobin\",protein_found AS \"proteinFound\" FROM maternity_antenatal_visits ";
 public Map<String,Object> visits(TrustedAccessContext a,UUID pregnancy){
  read(a);
  return NursingDb.tx(connections.forActor(a),c->{one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   return page(rows(c,VISIT+"WHERE pregnancy_id=? ORDER BY visited_at DESC LIMIT 201",pregnancy));});
 }
 /**
  * The fields of a standard antenatal card beside the measurements (MA2, V1631). Every one is optional: empty means not tested, none given or not
  * felt yet. The dose numbers are those of the card (malaria prevention with SP, tetanus vaccine); the ranges are limits of plausibility, as for the
  * weight, and the database checks the same ones.
  */
 public record AntenatalCard(String urineProtein,BigDecimal haemoglobinGdl,Long malariaPreventionDose,Long tetanusDose,Boolean ironFolateGiven,String presentation){
  public static final AntenatalCard EMPTY=new AntenatalCard(null,null,null,null,null,null);
  static final List<String> URINE_PROTEIN=List.of("NEGATIVE","TRACE","PLUS_1","PLUS_2","PLUS_3"),PRESENTATION=List.of("CEPHALIC","BREECH","TRANSVERSE","OBLIQUE");
  /** The same card with its choices as the database keeps them; a value outside its range is refused as invalid_visit. */
  AntenatalCard checked(){
   if(haemoglobinGdl!=null&&(haemoglobinGdl.compareTo(BigDecimal.valueOf(2))<0||haemoglobinGdl.compareTo(BigDecimal.valueOf(25))>0||haemoglobinGdl.scale()>1))throw new Refused("invalid_visit");
   if(malariaPreventionDose!=null)MaternityRules.range(malariaPreventionDose,1,8,"invalid_visit");
   if(tetanusDose!=null)MaternityRules.range(tetanusDose,1,5,"invalid_visit");
   return new AntenatalCard(urineProtein==null?null:MaternityRules.oneOf(urineProtein,URINE_PROTEIN,"invalid_visit"),haemoglobinGdl,malariaPreventionDose,tetanusDose,ironFolateGiven,
    presentation==null?null:MaternityRules.oneOf(presentation,PRESENTATION,"invalid_visit"));
  }
 }
 /**
  * Records an antenatal visit. Needs maternity:write. Weeks are computed from the due date.
  * A pressure or fetal heart outside the hospital's limits marks the visit and tells the doctor in the same transaction.
  */
 public Result recordVisit(TrustedAccessContext a,UUID command,UUID pregnancy,String bp,BigDecimal weightKg,Long fundal,Long fhr,String note,LocalDate next,Instant now){
  return recordVisit(a,command,pregnancy,bp,weightKg,fundal,fhr,note,next,AntenatalCard.EMPTY,now);
 }
 public Result recordVisit(TrustedAccessContext a,UUID command,UUID pregnancy,String bp,BigDecimal weightKg,Long fundal,Long fhr,String note,LocalDate next,AntenatalCard given,Instant now){
  NursingDb.need(a,"maternity:write");
  final AntenatalCard card=Objects.requireNonNull(given).checked();
  int[] p=MaternityRules.bloodPressure(bp);
  if(weightKg==null||weightKg.compareTo(BigDecimal.valueOf(20))<0||weightKg.compareTo(BigDecimal.valueOf(300))>0||weightKg.scale()>1)throw new Refused("invalid_visit");
  // Early in the pregnancy the height is not measured and the fetal heart is not heard: empty, never a made-up figure.
  Integer f=fundal==null?null:MaternityRules.range(fundal,0,60,"invalid_visit"),h=fhr==null?null:MaternityRules.range(fhr,0,260,"invalid_visit");
  String n=MaternityRules.note(note,2000);
  if(next==null||next.isBefore(org.medicuria.safety.HospitalDay.of(a,now)))throw new Refused("invalid_visit");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_antenatal_visits","visit_id",command);
   if(prior!=null)return new Result(one(c,VISIT+"WHERE visit_id=?",prior),true);
   Map<String,Object> preg=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   openPregnancy(c,pregnancy);
   // Gestation from the due date (Naegele: the due date is 280 days after the last period): computed, never typed.
   Integer weeks=null;
   if(preg.get("dueDate") instanceof String day){
    long days=GESTATION_DAYS-java.time.temporal.ChronoUnit.DAYS.between(org.medicuria.safety.HospitalDay.of(a,now),LocalDate.parse(day));
    if(days>=0&&days<=45*7)weeks=(int)(days/7);
   }
   // Pressure or fetal heart outside the hospital's limits: the V1242 guard recomputes the same warning.
   Settings st=settings(c,a);PressureSettings limits=pressureSettings(c,a);
   boolean alert=limits.alert(p[0],p[1])||(h!=null&&(h<st.fhrLow()||h>st.fhrHigh()));
   // A visit that was charged at the arrival keeps that id, so it is on the bill once (V1396).
   UUID id=MaternityPlannedCare.take(c,a,pregnancy,MaternityPlannedCare.ANTENATAL,null,command,now,authRef);
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_antenatal_visits (tenant_id,facility_id,visit_id,command_id,pregnancy_id,visited_at,gestation_weeks,systolic,diastolic,weight_kg,fundal_height_cm,fetal_heart_rate,note,next_visit_on,alert,settings_version,pressure_settings_version,recorded_by,"
     +"urine_protein,haemoglobin_g_dl,malaria_prevention_dose,tetanus_dose,iron_folate_given,presentation) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,pregnancy,now,weeks,p[0],p[1],weightKg,f,h,n,next,alert,st.version(),limits.version(),a.actorId(),
     card.urineProtein(),card.haemoglobinGdl(),card.malariaPreventionDose()==null?null:card.malariaPreventionDose().intValue(),card.tetanusDose()==null?null:card.tetanusDose().intValue(),card.ironFolateGiven(),card.presentation())){s.executeUpdate();}
   event(c,a,"maternity_visit",id,1,"visit_recorded",command,null);
   if(alert){
    event(c,a,"maternity_visit",id,2,"alert_raised",command,null);
    tellDoctor(c,a,"ANTENATAL_ALERT",UUID.fromString((String)preg.get("patientId")),id,p[0]+"/"+p[1]+" mmHg ("+limits.words()+")"+(h==null?"":" · "+h+"/min ("+st.fhrLow()+"-"+st.fhrHigh()+")"),command,now);
   }
   return new Result(one(c,VISIT+"WHERE visit_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- labours and readings
 private static final String LABOUR="SELECT l.labour_id AS \"labourId\",l.pregnancy_id AS \"pregnancyId\",l.patient_id AS \"patientId\",l.bed,l.membranes,l.started_at AS \"startedAt\",l.state,l.closed_at AS \"closedAt\","
  +"r.dilation_cm AS \"lastDilationCm\",r.fetal_heart_rate AS \"lastFetalHeartRate\",r.alert AS \"lastAlert\",cs.call_id AS \"theatreCallId\",cs.called_at AS \"theatreCalledAt\",cs.indication AS \"theatreIndication\",tr.told_at AS \"theatreToldAt\","
  +"r.systolic||'/'||r.diastolic AS \"lastBloodPressure\",cl.reason AS \"closeReason\",cl.note AS \"closeNote\",(SELECT count(*) FROM maternity_births bb WHERE bb.labour_id=l.labour_id) AS babies FROM maternity_labours l "
  +"LEFT JOIN LATERAL (SELECT x.dilation_cm,x.fetal_heart_rate,x.alert,x.systolic,x.diastolic FROM maternity_labour_readings x WHERE x.labour_id=l.labour_id ORDER BY x.recorded_at DESC LIMIT 1) r ON true "
  +"LEFT JOIN LATERAL (SELECT y.call_id,y.called_at,y.indication FROM maternity_caesarean_calls y WHERE y.labour_id=l.labour_id AND NOT EXISTS (SELECT 1 FROM maternity_caesarean_withdrawals wd WHERE wd.call_id=y.call_id) ORDER BY y.called_at DESC LIMIT 1) cs ON true "
  +"LEFT JOIN maternity_theatre_requests tr ON tr.call_id=cs.call_id LEFT JOIN maternity_labour_closures cl ON cl.labour_id=l.labour_id ";
 /** The latest 200 labours, or those in one state (ACTIVE, DELIVERED, CLOSED). Needs maternity:read. */
 public Map<String,Object> labours(TrustedAccessContext a,String state){
  read(a);
  if(state!=null&&!java.util.Set.of("ACTIVE","DELIVERED","CLOSED").contains(state))throw new Refused("invalid_filter");
  return NursingDb.tx(connections.forActor(a),c->listFor(a,state==null
   ?rows(c,LABOUR+"ORDER BY l.started_at DESC LIMIT 201"):rows(c,LABOUR+"WHERE l.state=? ORDER BY l.started_at DESC LIMIT 201",state)));
 }
 private org.medicuria.longitudinal.api.LabourVisit labourVisit;
 private org.medicuria.facility.api.LabourBed labourBed;
 /** Who opens the visit and gives the bed when a woman is admitted in labour with a bed of the bed board (MA7). Without them only the labour is recorded. */
 public MaternityJdbc admitting(org.medicuria.longitudinal.api.LabourVisit visit,org.medicuria.facility.api.LabourBed bed){this.labourVisit=visit;this.labourBed=bed;return this;}
 /** The reasons a bed is not given although the labour is saved: a rule of the hospital asks for somebody else. Every other refusal of the bed refuses the labour too. */
 private static final java.util.Set<String> BED_WAITS=java.util.Set.of("ward_privilege_required","consent_required");
 /** Starts a labour for a registered pregnancy, with the bed as words only. Needs maternity:write. */
 public Result startLabour(TrustedAccessContext a,UUID command,UUID pregnancy,String bed,String membranes,Instant now){return startLabour(a,command,pregnancy,bed,null,null,membranes,now);}
 /**
  * Starts a labour for a registered pregnancy. Needs maternity:write. With {@code bedId}, a bed of the bed board, the woman is admitted in the same
  * transaction (MA7): her visit is continued or opened, the admission is requested and approved, and the bed is given with its audit record, so the
  * bed board shows her at once and billing counts her bed days like any inpatient's. A bed that is taken, held for somebody else, not clean, out of
  * service or unknown refuses the whole step with its code: nothing is saved and another bed is chosen. A woman who already holds a bed keeps it
  * (she is moved with a transfer). Where a rule of the hospital asks for somebody else (a second person on admissions, a ward right, a consent to
  * admission) the labour is saved, the admission is requested with the bed proposed, and the answer says what it waits for.
  * The answer carries {@code admission}: BED_TAKEN, ALREADY_IN_BED, REQUESTED or NOT_TAKEN (no bed work is connected), with {@code encounterId}
  * and {@code admissionWaitsFor} where they apply. A repeated command answers the labour alone.
  */
 public Result startLabour(TrustedAccessContext a,UUID command,UUID pregnancy,String bed,UUID bedId,String admissionReason,String membranes,Instant now){
  NursingDb.need(a,"maternity:write");
  String b=MaternityRules.note(bed,40);if(b==null||b.contains("\n"))throw new Refused("invalid_labour");
  String m=MaternityRules.oneOf(membranes,MaternityRules.MEMBRANES,"invalid_labour");
  String why=MaternityRules.note(admissionReason,200);if(why!=null&&why.contains("\n"))throw new Refused("invalid_labour");
  final String reason=why==null?"Labour":why;
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_labours","labour_id",command);
   if(prior!=null)return new Result(one(c,LABOUR+"WHERE l.labour_id=?",prior),true);
   Map<String,Object> preg=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   openPregnancy(c,pregnancy);
   UUID patient=UUID.fromString((String)preg.get("patientId"));
   Map<String,Object> admission=bedId==null?Map.of():admit(c,a,command,patient,bedId,reason,now);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_labours (tenant_id,facility_id,labour_id,command_id,pregnancy_id,patient_id,bed,membranes,started_at,started_by,state) VALUES (?,?,?,?,?,?,?,?,?,?,'ACTIVE')",
     a.tenantId(),a.facilityId(),id,command,pregnancy,patient,b,m,now,a.actorId())){s.executeUpdate();}
   event(c,a,"maternity_labour",id,1,"labour_started",command,null);
   Map<String,Object> out=new LinkedHashMap<>(one(c,LABOUR+"WHERE l.labour_id=?",id));out.putAll(admission);
   return new Result(out,false);
  });
 }
 /** The visit and the bed of a woman admitted in labour, in the transaction of the labour. What is refused here undoes the whole step. */
 private Map<String,Object> admit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID bedId,String reason,Instant now) throws SQLException {
  Map<String,Object> out=new LinkedHashMap<>();
  if(labourVisit==null||labourBed==null){out.put("admission","NOT_TAKEN");return out;}
  if(labourBed.inBed(c,a,patient)){out.put("admission","ALREADY_IN_BED");return out;}
  org.medicuria.longitudinal.api.LabourVisit.Admission visit;
  try{visit=labourVisit.admit(c,a,command,patient,bedId,reason,now);}
  catch(org.medicuria.longitudinal.api.LabourVisit.Refused refused){throw new Refused(refused.code());}
  out.put("encounterId",visit.encounterId().toString());
  if(!visit.approved()){out.put("admission","REQUESTED");out.put("admissionWaitsFor","second_person");return out;}
  try{labourBed.take(c,a,command,bedId,visit.encounterId(),patient,now);out.put("admission","BED_TAKEN");}
  catch(org.medicuria.facility.api.LabourBed.Refused refused){
   if(!BED_WAITS.contains(refused.code()))throw new Refused(refused.code());
   out.put("admission","REQUESTED");out.put("admissionWaitsFor",refused.code());
  }
  return out;
 }
 private static final String READING="SELECT reading_id AS \"readingId\",recorded_at AS \"recordedAt\",dilation_cm AS \"dilationCm\",fetal_heart_rate AS \"fetalHeartRate\","
  +"contractions_per_10 AS \"contractionsPer10Min\",systolic||'/'||diastolic AS \"bloodPressure\",note,alert FROM maternity_labour_readings ";
 /** The partograph of one labour: its readings, oldest first, and the limits in force now. Needs maternity:read. */
 public Map<String,Object> readings(TrustedAccessContext a,UUID labour){
  read(a);
  return NursingDb.tx(connections.forActor(a),c->{
   Map<String,Object> m=new LinkedHashMap<>();m.put("labour",one(c,LABOUR+"WHERE l.labour_id=?",labour));
   m.put("items",rows(c,READING+"WHERE labour_id=? ORDER BY recorded_at LIMIT 500",labour));
   m.put("settings",settingsBody(settings(c,a)));m.put("pressureSettings",pressureBody(pressureSettings(c,a)));return m;
  });
 }
 /**
  * Adds one partograph reading to an active labour. Needs maternity:write. The reading keeps the time it was taken and the time it was written.
  * A reading outside the hospital's limits is marked and the doctor is told in the same transaction.
  */
 public Result recordReading(TrustedAccessContext a,UUID command,UUID labour,BigDecimal dilation,long fhr,long contractions,String bp,String note,Instant taken,Instant now){
  NursingDb.need(a,"maternity:write");
  BigDecimal d=MaternityRules.dilation(dilation);
  int h=MaternityRules.range(fhr,0,260,"invalid_reading"),k=MaternityRules.range(contractions,0,15,"invalid_reading");
  int[] p=MaternityRules.bloodPressure(bp);String n=MaternityRules.note(note,2000);
  Instant at=MaternityRules.happenedAt(taken,now,"invalid_time");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_labour_readings","reading_id",command);
   if(prior!=null)return new Result(one(c,READING+"WHERE reading_id=?",prior),true);
   Map<String,Object> l=one(c,LABOUR+"WHERE l.labour_id=?",labour);
   if(!"ACTIVE".equals(l.get("state")))throw new Refused("labour_closed");
   Settings st=settings(c,a);
   PressureSettings limits=pressureSettings(c,a);
   boolean alert=MaternityRules.alert(h,k,st.fhrLow(),st.fhrHigh(),st.maxContractions())||limits.alert(p[0],p[1]);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_labour_readings (tenant_id,facility_id,reading_id,command_id,labour_id,recorded_at,dilation_cm,fetal_heart_rate,contractions_per_10,systolic,diastolic,note,alert,settings_version,pressure_settings_version,written_at,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,labour,at,d,h,k,p[0],p[1],n,alert,st.version(),limits.version(),now,a.actorId())){s.executeUpdate();}
   event(c,a,"maternity_reading",id,1,"reading_recorded",command,"\"labourId\":"+NursingJson.quote(labour.toString())+",\"alert\":"+alert);
   // The doctor is notified through the outbox when a reading crosses the hospital's warning limits.
   if(alert){
    event(c,a,"maternity_reading",id,1,"alert_raised",command,"\"labourId\":"+NursingJson.quote(labour.toString()));
    // Figures only, so the same words serve in English and French.
    tellDoctor(c,a,"LABOUR_ALERT",UUID.fromString((String)l.get("patientId")),id,h+"/min ("+st.fhrLow()+"-"+st.fhrHigh()+") · "+k+"/10 min (max "+st.maxContractions()+") · "+p[0]+"/"+p[1]+" mmHg ("+limits.words()+") · "+d.toPlainString()+" cm",command,now);
   }
   return new Result(one(c,READING+"WHERE reading_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- births and newborns
 public record BirthInput(String mode,String outcome,String babySex,long weightGrams,long apgar1,long apgar5,long bloodLossMl,boolean placentaComplete,String perineum,Instant bornAt,boolean lastBaby,boolean additionalBaby){}
 /** The detail that stands: a change made when the record number was confirmed, if it came after the last birth correction; else that correction. */
 private static String latest(String corrected,String confirmed,String first){
  return "CASE WHEN cf.corrected AND cf.confirmed_at>co.corrected_at THEN cf."+confirmed+" ELSE COALESCE(co."+corrected+",cf."+confirmed+","+first+") END";
 }
 private static final String BIRTH="SELECT b.birth_id AS \"birthId\",b.labour_id AS \"labourId\",b.mother_patient_id AS \"motherPatientId\",b.mode,b.outcome,"
  // The corrected details stand in for the first ones (V1242), then the ones confirmed with the record number; what was first written is kept beside them.
  +""+latest("born_at","born_at","b.born_at")+" AS \"bornAt\","+latest("baby_sex","sex","b.baby_sex")+" AS \"babySex\","+latest("weight_grams","weight_grams","b.weight_grams")+" AS \"weightGrams\","
  +"b.born_at AS \"firstBornAt\",b.baby_sex AS \"firstBabySex\",b.weight_grams AS \"firstWeightGrams\",co.corrected_at AS \"correctedAt\",co.reason AS \"correctionReason\",cf.baby_name AS \"babyName\","
  +"b.baby_number AS \"babyNumber\",b.last_baby AS \"lastBaby\",COALESCE(b.written_at,b.born_at) AS \"writtenAt\",n.patient_id AS \"babyPatientId\","
  +"b.apgar1,b.apgar5,b.blood_loss_ml AS \"bloodLossMl\",b.placenta_complete AS \"placentaComplete\",b.perineum,"
  +"n.newborn_id AS \"newbornId\",n.record_no AS \"babyRecordNo\",(x.birth_id IS NOT NULL) AS notified,x.notified_at AS \"notifiedAt\","
  +"b.recorded_by AS \"recordedBy\",ma.mother_alert AS \"motherAlert\",ma.blood_loss_alert_ml AS \"bloodLossAlertMl\",lc.checked_at AS \"lastCheckAt\",lc.alert AS \"lastCheckAlert\" FROM maternity_births b "
  +"LEFT JOIN maternity_newborns n ON n.birth_id=b.birth_id LEFT JOIN maternity_birth_notifications x ON x.birth_id=b.birth_id "
  +"LEFT JOIN maternity_birth_alerts ma ON ma.birth_id=b.birth_id "
  // The mother's last measured check, whichever twin it was written under: it says whether she still needs a look. One without a pressure clears nothing.
  +"LEFT JOIN LATERAL (SELECT pc.checked_at,pc.alert FROM maternity_postnatal_checks pc JOIN maternity_births sb ON sb.birth_id=pc.birth_id "
  +"WHERE sb.labour_id=b.labour_id AND (pc.alert OR pc.systolic IS NOT NULL) ORDER BY pc.checked_at DESC LIMIT 1) lc ON true "
  +"LEFT JOIN maternity_newborn_confirmations cf ON cf.newborn_id=n.newborn_id "
  +"LEFT JOIN LATERAL (SELECT k.born_at,k.baby_sex,k.weight_grams,k.corrected_at,k.reason FROM maternity_birth_corrections k WHERE k.birth_id=b.birth_id ORDER BY k.corrected_at DESC LIMIT 1) co ON true ";
 /** Adds the baby's hospital record number to rows that name the baby's patient record. */
 private static List<Map<String,Object>> withPatientNumber(Connection c,List<Map<String,Object>> rows) throws SQLException {
  List<UUID> babies=new ArrayList<>();for(var m:rows)if(m.get("babyPatientId") instanceof String id)babies.add(UUID.fromString(id));
  var numbers=PatientRecordNumbers.of(c,babies);
  for(var m:rows)m.put("babyPatientNumber",m.get("babyPatientId") instanceof String id?numbers.get(UUID.fromString(id)):null);
  return rows;
 }
 private static Map<String,Object> birth(Connection c,UUID id) throws SQLException {
  var found=withPatientNumber(c,rows(c,BIRTH+"WHERE b.birth_id=?",id));if(found.isEmpty())throw new Refused("not_found");return found.get(0);
 }
 /** The births of one mother, newest first, for the timeline of her record. */
 public Map<String,Object> birthsOf(TrustedAccessContext a,UUID mother){
  read(a);NursingDb.ownPatient(a,mother);
  return NursingDb.tx(connections.forActor(a),c->listFor(a,withPatientNumber(c,rows(c,BIRTH+"WHERE b.mother_patient_id=? ORDER BY b.born_at DESC LIMIT 201",mother))));
 }
 public Map<String,Object> births(TrustedAccessContext a,Period period){
  read(a);return NursingDb.tx(connections.forActor(a),c->listFor(a,withPatientNumber(c,rows(c,BIRTH+"WHERE b.born_at>=? AND b.born_at<? ORDER BY b.born_at DESC LIMIT 201",period.start(a),period.end(a)))));
 }
 /**
  * Records the birth of one baby. Needs maternity:write. The last baby closes the labour; a twin found later needs additionalBaby.
  * A live birth also opens the newborn record and the baby's own patient record, linked to the mother.
  * Too much blood lost over the whole labour, or an incomplete placenta, raises the mother alert. All of it is one transaction.
  */
 public Result recordBirth(TrustedAccessContext a,UUID command,UUID labour,BirthInput in,Instant now){
  NursingDb.need(a,"maternity:write");
  String mode=MaternityRules.oneOf(in.mode(),MaternityRules.MODES,"invalid_birth");
  String outcome=MaternityRules.oneOf(in.outcome(),MaternityRules.OUTCOMES,"invalid_birth");
  String sex=MaternityRules.oneOf(in.babySex(),MaternityRules.SEXES,"invalid_sex");
  int w=MaternityRules.range(in.weightGrams(),200,7000,"invalid_birth"),a1=MaternityRules.range(in.apgar1(),0,10,"invalid_birth"),
   a5=MaternityRules.range(in.apgar5(),0,10,"invalid_birth"),loss=MaternityRules.range(in.bloodLossMl(),0,10000,"invalid_birth");
  String per=MaternityRules.note(in.perineum(),200);
  Instant bornAt=MaternityRules.happenedAt(in.bornAt(),now,"invalid_time");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_births","birth_id",command);
   if(prior!=null)return new Result(birth(c,prior),true);
   // Two births of one labour wait for each other, so the babies are numbered in turn.
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_labours WHERE labour_id=? FOR UPDATE",labour);ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");}
   prior=existing(c,"maternity_births","birth_id",command);
   if(prior!=null)return new Result(birth(c,prior),true);
   Map<String,Object> l=one(c,LABOUR+"WHERE l.labour_id=?",labour);
   boolean open="ACTIVE".equals(l.get("state"));
   // One more baby found after the labour was closed by a birth is added on purpose, never by sending the form twice.
   if(!open&&!("DELIVERED".equals(l.get("state"))&&in.additionalBaby()))throw new Refused("labour_closed");
   int number=((Number)l.get("babies")).intValue()+1;
   boolean last=in.lastBaby()||!open;
   if(number>9)throw new Refused("invalid_birth");
   UUID mother=UUID.fromString((String)l.get("patientId"));
   // Billing charges a delivery by its first baby; a planned birth was charged under the id of its plan (V1396).
   UUID id=number==1?MaternityPlannedCare.take(c,a,UUID.fromString((String)l.get("pregnancyId")),MaternityPlannedCare.BIRTH,mode,command,now,authRef):UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_births (tenant_id,facility_id,birth_id,command_id,labour_id,mother_patient_id,born_at,mode,outcome,baby_sex,weight_grams,apgar1,apgar5,blood_loss_ml,placenta_complete,perineum,baby_number,last_baby,written_at,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,labour,mother,bornAt,mode,outcome,sex,w,a1,a5,loss,in.placentaComplete(),per,number,last,now,a.actorId())){s.executeUpdate();}
   if(open&&last)try(PreparedStatement s=ps(c,"UPDATE maternity_labours SET state='DELIVERED',closed_at=? WHERE labour_id=? AND state='ACTIVE'",now,labour)){if(s.executeUpdate()!=1)throw new Refused("conflict");}
   if("LIVE_BIRTH".equals(outcome)){
    int year=org.medicuria.safety.HospitalDay.of(a,bornAt).getYear();
    // One record number at a time in a hospital and year, so two births never take the same number.
    try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_record_no:"+a.tenantId()+":"+a.facilityId()+":"+year)){s.execute();}
    long seq;
    try(PreparedStatement s=ps(c,"SELECT count(*)+1 FROM maternity_newborns WHERE record_no LIKE ?","MAT-"+year+"-%");ResultSet r=s.executeQuery()){r.next();seq=r.getLong(1);}
    // The baby is a patient from birth: one provisional record linked to the mother, saved with the birth, so nobody registers the baby a second time.
    UUID baby=newbornPatients.register(c,a,command,mother,number,sex,bornAt,now),newborn=UUID.randomUUID();
    try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborns (tenant_id,facility_id,newborn_id,birth_id,record_no,born_at,sex,weight_grams,patient_id,registered_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
      a.tenantId(),a.facilityId(),newborn,id,MaternityRules.recordNo(year,seq),bornAt,sex,w,baby,a.actorId())){s.executeUpdate();}
    event(c,a,"maternity_newborn",newborn,1,"newborn_patient_registered",command,"\"patientId\":"+NursingJson.quote(baby.toString()));
   }
   event(c,a,"maternity_birth",id,1,"birth_recorded",command,"\"outcome\":"+NursingJson.quote(outcome)+",\"babyNumber\":"+number+",\"mode\":"+NursingJson.quote(mode)+",\"motherPatientId\":"+NursingJson.quote(mother.toString()));
   // V901: "Check the mother now" - blood loss at or above the hospital's limit, or an incomplete placenta; recomputed by the V901 guard.
   BirthAlertSettings bs=birthAlertSettings(c,a);
   int total;
   try(PreparedStatement s=ps(c,"SELECT maternity_labour_blood_loss(?,?,?)",a.tenantId(),a.facilityId(),labour);ResultSet r=s.executeQuery()){r.next();total=r.getInt(1);}
   boolean motherAlert=MaternityRules.motherAlert(total,in.placentaComplete(),last,bs.bloodLossAlertMl());
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_birth_alerts (tenant_id,facility_id,birth_id,settings_version,blood_loss_alert_ml,mother_alert,recorded_by) VALUES (?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,bs.version(),bs.bloodLossAlertMl(),motherAlert,a.actorId())){s.executeUpdate();}
   if(motherAlert){
    event(c,a,"maternity_birth",id,2,"mother_alert_raised",command,"\"bloodLossMl\":"+total);
    tellDoctor(c,a,"MOTHER_ALERT",mother,id,total+" mL (max "+bs.bloodLossAlertMl()+" mL) · "+(in.placentaComplete()?"Placenta complete / Placenta complet":"Placenta NOT complete / Placenta INCOMPLET"),command,now);
   }
   return new Result(birth(c,id),false);
  });
 }
 /** Marks a birth as notified, once. Needs maternity:write. */
 public Result notifyBirth(TrustedAccessContext a,UUID command,UUID birth,Instant now){
  NursingDb.need(a,"maternity:write");
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT birth_id FROM maternity_birth_notifications WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(birth(c,birth),true);
   }
   Map<String,Object> b=birth(c,birth);
   if(Boolean.TRUE.equals(b.get("notified")))throw new Refused("already_notified");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_birth_notifications (tenant_id,facility_id,birth_id,command_id,notified_by,notified_at) VALUES (?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),birth,command,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_notification",birth,1,"birth_notified",command,null);
   return new Result(birth(c,birth),false);
  });
 }
 /** Corrects when a baby was born, the sex or the weight, for a live birth or a stillbirth. The first record stays; the baby's patient record follows. */
 public Result correctBirth(TrustedAccessContext a,UUID command,UUID birth,Instant bornAt,String babySex,long weightGrams,String reason,Instant now){
  NursingDb.need(a,"maternity:write");
  String sex=MaternityRules.oneOf(babySex,MaternityRules.SEXES,"invalid_sex"),why=MaternityRules.requiredNote(reason,500);
  if(why.length()<3)throw new Refused("invalid_note");
  int w=MaternityRules.range(weightGrams,200,7000,"invalid_birth");
  if(bornAt==null)throw new Refused("invalid_time");
  Instant at=MaternityRules.happenedAt(bornAt,now,"invalid_time");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_birth_corrections","correction_id",command);
   if(prior!=null)return new Result(birth(c,birth),true);
   Map<String,Object> b=birth(c,birth);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_birth_corrections (tenant_id,facility_id,correction_id,command_id,birth_id,born_at,baby_sex,weight_grams,reason,corrected_by,corrected_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,birth,at,sex,w,why,a.actorId(),now)){s.executeUpdate();}
   Boolean followed=b.get("babyPatientId") instanceof String baby?newbornPatients.correct(c,a,command,UUID.fromString(baby),null,sex,at,now):null;
   long nth;
   try(PreparedStatement s=ps(c,"SELECT count(*) FROM maternity_birth_corrections WHERE birth_id=?",birth);ResultSet r=s.executeQuery()){r.next();nth=r.getLong(1);}
   event(c,a,"maternity_birth",birth,2+nth,"birth_corrected",command,"\"correctionId\":"+NursingJson.quote(id.toString()));
   Map<String,Object> out=birth(c,birth);out.put("patientRecordUpdated",followed);
   return new Result(out,false);
  });
 }
 private static final String NEWBORN="SELECT n.newborn_id AS \"newbornId\",n.birth_id AS \"birthId\",n.record_no AS \"babyRecordNo\",n.born_at AS \"bornAt\",n.sex,n.weight_grams AS \"weightGrams\","
  +"b.mother_patient_id AS \"motherPatientId\",b.baby_number AS \"babyNumber\",n.patient_id AS \"babyPatientId\",n.registered_by AS \"registeredBy\",t.checked_at AS \"tagCheckedAt\",t.mother_checked AS \"motherChecked\",t.tag_applied AS \"tagApplied\",t.checked_by AS \"tagCheckedBy\","
  +"cf.confirmed_at AS \"confirmedAt\",cf.confirmed_by AS \"confirmedBy\",cf.corrected,cf.baby_name AS \"babyName\","+latest("born_at","born_at","NULL")+" AS \"confirmedBornAt\","+latest("baby_sex","sex","NULL")+" AS \"confirmedSex\","+latest("weight_grams","weight_grams","NULL")+" AS \"confirmedWeightGrams\" FROM maternity_newborns n "
  +"JOIN maternity_births b ON b.birth_id=n.birth_id LEFT JOIN LATERAL (SELECT y.check_id,y.checked_at,y.mother_checked,y.tag_applied,y.checked_by FROM maternity_newborn_tag_checks y WHERE y.newborn_id=n.newborn_id ORDER BY y.checked_at DESC LIMIT 1) t ON true "
  +"LEFT JOIN maternity_newborn_confirmations cf ON cf.newborn_id=n.newborn_id "
  +"LEFT JOIN LATERAL (SELECT k.born_at,k.baby_sex,k.weight_grams,k.corrected_at FROM maternity_birth_corrections k WHERE k.birth_id=n.birth_id ORDER BY k.corrected_at DESC LIMIT 1) co ON true ";
 public Map<String,Object> newborns(TrustedAccessContext a,Period period){
  read(a);return NursingDb.tx(connections.forActor(a),c->listFor(a,withPatientNumber(c,rows(c,NEWBORN+"WHERE n.born_at>=? AND n.born_at<? ORDER BY n.born_at DESC LIMIT 201",period.start(a),period.end(a)))));
 }
 /** Records the identity check of a newborn against the mother, and whether the tag is on. Needs maternity:write. Each check is a new row. */
 public Result tagCheck(TrustedAccessContext a,UUID command,UUID newborn,boolean motherChecked,boolean tagApplied,Instant now){
  NursingDb.need(a,"maternity:write");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_newborn_tag_checks","check_id",command);
   if(prior!=null)return new Result(one(c,NEWBORN+"WHERE n.newborn_id=?",newborn),true);
   one(c,NEWBORN+"WHERE n.newborn_id=?",newborn);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborn_tag_checks (tenant_id,facility_id,check_id,command_id,newborn_id,mother_checked,tag_applied,checked_by,checked_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,newborn,motherChecked,tagApplied,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_tag_check",id,1,"tag_checked",command,null);
   return new Result(one(c,NEWBORN+"WHERE n.newborn_id=?",newborn),false);
  });
 }

 // ---------------------------------------------------------------- V900: caesarean call, check after birth, newborn care
 /** Call for caesarean: the labour stays ACTIVE (its birth, mode CAESAREAN, closes it); the doctor is told through the outbox. */
 public Result callCaesarean(TrustedAccessContext a,UUID command,UUID labour,String indication,Instant now){
  NursingDb.need(a,"maternity:write");
  String why=MaternityRules.requiredNote(indication,2000);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_caesarean_calls","call_id",command);
   if(prior!=null)return new Result(one(c,LABOUR+"WHERE l.labour_id=?",labour),true);
   Map<String,Object> l=one(c,LABOUR+"WHERE l.labour_id=?",labour);
   if(!"ACTIVE".equals(l.get("state")))throw new Refused("labour_closed");
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_caesarean_calls (tenant_id,facility_id,call_id,command_id,labour_id,indication,called_by,called_at) VALUES (?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,labour,why,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_caesarean",id,1,"caesarean_called",command,"\"labourId\":"+NursingJson.quote(labour.toString()));
   tellDoctor(c,a,"CAESAREAN_CALLED",UUID.fromString((String)l.get("patientId")),id,why,command,now);
   return new Result(one(c,LABOUR+"WHERE l.labour_id=?",labour),false);
  });
 }
 /** Withdraws the call in force: it leaves the theatre list, and the relay closes theatre's waiting request. An operation already booked stays until theatre cancels it. */
 public Result withdrawCaesarean(TrustedAccessContext a,UUID command,UUID labour,String reason,Instant now){
  NursingDb.need(a,"maternity:write");
  String why=MaternityRules.requiredNote(reason,1000);
  if(why.length()<3)throw new Refused("invalid_note");
  return NursingDb.tx(connections.forActor(a),c->{
   if(existing(c,"maternity_caesarean_withdrawals","call_id",command)!=null)return new Result(one(c,LABOUR+"WHERE l.labour_id=?",labour),true);
   if(!(one(c,LABOUR+"WHERE l.labour_id=?",labour).get("theatreCallId") instanceof String call))throw new Refused("no_caesarean_call");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_caesarean_withdrawals (tenant_id,facility_id,call_id,command_id,reason,withdrawn_by,withdrawn_at) VALUES (?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),UUID.fromString(call),command,why,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_caesarean",UUID.fromString(call),2,"caesarean_withdrawn",command,"\"labourId\":"+NursingJson.quote(labour.toString()));
   return new Result(one(c,LABOUR+"WHERE l.labour_id=?",labour),false);
  });
 }
 /** A labour that ends without a birth here: not in labour, sent elsewhere, left, died before delivery, or opened by mistake. Refused once a baby is recorded. */
 public Result closeLabour(TrustedAccessContext a,UUID command,UUID labour,String reason,String note,Instant now){
  NursingDb.need(a,"maternity:write");
  String why=MaternityRules.oneOf(reason,MaternityRules.CLOSE_REASONS,"invalid_reason"),n=MaternityRules.note(note,1000);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_labours WHERE labour_id=? FOR UPDATE",labour);ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");}
   if(existing(c,"maternity_labour_closures","labour_id",command)!=null)return new Result(one(c,LABOUR+"WHERE l.labour_id=?",labour),true);
   Map<String,Object> l=one(c,LABOUR+"WHERE l.labour_id=?",labour);
   if(!"ACTIVE".equals(l.get("state")))throw new Refused("labour_closed");
   if(((Number)l.get("babies")).intValue()>0)throw new Refused("labour_has_birth");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_labour_closures (tenant_id,facility_id,labour_id,command_id,reason,note,closed_by,closed_at) VALUES (?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),labour,command,why,n,a.actorId(),now)){s.executeUpdate();}
   try(PreparedStatement s=ps(c,"UPDATE maternity_labours SET state='CLOSED',closed_at=? WHERE labour_id=? AND state='ACTIVE'",now,labour)){if(s.executeUpdate()!=1)throw new Refused("conflict");}
   event(c,a,"maternity_labour",labour,2,"labour_closed",command,"\"reason\":"+NursingJson.quote(why));
   return new Result(one(c,LABOUR+"WHERE l.labour_id=?",labour),false);
  });
 }
 /** What theatre needs of one call, for the relay: who, why, and whether it still stands. Null when there is no such call. */
 record TheatreCall(UUID patient,String indication,boolean stands,boolean told){}
 TheatreCall theatreCall(TrustedAccessContext relay,UUID call){
  return NursingDb.tx(connections.forActor(relay),c->{
   try(PreparedStatement s=ps(c,"SELECT l.patient_id,y.indication,l.state='ACTIVE' AND NOT EXISTS (SELECT 1 FROM maternity_caesarean_withdrawals wd WHERE wd.call_id=y.call_id),"
     +"EXISTS (SELECT 1 FROM maternity_theatre_requests t WHERE t.call_id=y.call_id) FROM maternity_caesarean_calls y JOIN maternity_labours l ON l.labour_id=y.labour_id WHERE y.call_id=?",call);ResultSet r=s.executeQuery()){
    return r.next()?new TheatreCall(r.getObject(1,UUID.class),r.getString(2),r.getBoolean(3),r.getBoolean(4)):null;
   }
  });
 }
 /** Theatre holds the request. Recorded once, with its audit row, so the labour ward sees that theatre was told. */
 void theatreTold(TrustedAccessContext relay,UUID call,UUID request,UUID event,Instant now){
  NursingDb.<Void>tx(connections.forActor(relay),c->{
   int n;
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_theatre_requests (tenant_id,facility_id,call_id,request_id,event_id,told_at,recorded_by) VALUES (?,?,?,?,?,?,?) ON CONFLICT (tenant_id,facility_id,call_id) DO NOTHING",
     relay.tenantId(),relay.facilityId(),call,request,event,now,relay.actorId())){n=s.executeUpdate();}
   if(n==1)NursingDb.audit(c,relay,"maternity_caesarean",call,"nursing_maternity.theatre_told",event,authRef);
   return null;
  });
 }
 /**
  * The calls for a caesarean whose birth is not recorded yet, oldest first: what theatre has to prepare (the drawn "Sent to theatre"). One row per
  * labour, its latest call. Maternity readers, and theatre staff through a narrow right of their own that shows no other maternity record.
  * truncated says when there are more than 200.
  */
 public Map<String,Object> caesareanCalls(TrustedAccessContext a){
  if(!a.capabilities().contains(CALLS_READ))read(a);
  return NursingDb.tx(connections.forActor(a),c->{
   var items=rows(c,"SELECT * FROM (SELECT DISTINCT ON (l.labour_id) y.call_id AS \"callId\",l.labour_id AS \"labourId\",l.patient_id AS \"patientId\",l.bed,y.indication,y.called_by AS \"calledBy\",y.called_at AS \"calledAt\" "
     +"FROM maternity_caesarean_calls y JOIN maternity_labours l ON l.tenant_id=y.tenant_id AND l.facility_id=y.facility_id AND l.labour_id=y.labour_id "
     +"WHERE l.state='ACTIVE' AND NOT EXISTS (SELECT 1 FROM maternity_caesarean_withdrawals wd WHERE wd.call_id=y.call_id) ORDER BY l.labour_id,y.called_at DESC) q ORDER BY q.\"calledAt\" LIMIT 201");
   boolean more=items.size()>200;
   Map<String,Object> m=new LinkedHashMap<>();m.put("items",more?items.subList(0,200):items);m.put("truncated",more);return m;
  });
 }
 /** Theatre's right to read the calls for a caesarean, and nothing else of maternity. */
 public static final String CALLS_READ="maternity:caesarean_calls_read";
 private static final String CHECK="SELECT check_id AS \"checkId\",birth_id AS \"birthId\",pregnancy_id AS \"pregnancyId\",mother,baby,blood_loss_ml AS \"bloodLossMl\",systolic||'/'||diastolic AS \"bloodPressure\",pulse,temperature_c AS \"temperatureC\",alert,checked_by AS \"checkedBy\",checked_at AS \"checkedAt\" FROM maternity_postnatal_checks ";
 public Map<String,Object> postnatalChecks(TrustedAccessContext a,UUID birth){
  read(a);return NursingDb.tx(connections.forActor(a),c->{birth(c,birth);return page(rows(c,CHECK+"WHERE birth_id=? ORDER BY checked_at DESC LIMIT 201",birth));});
 }
 /** Checks of a woman who gave birth elsewhere, filed under her pregnancy. */
 public Map<String,Object> postnatalChecksOfPregnancy(TrustedAccessContext a,UUID pregnancy){
  read(a);return NursingDb.tx(connections.forActor(a),c->{one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);return page(rows(c,CHECK+"WHERE pregnancy_id=? ORDER BY checked_at DESC LIMIT 201",pregnancy));});
 }
 /** The measured part of a check after birth; every item may be empty. */
 public record CheckMeasures(Long bloodLossMl,String bloodPressure,Long pulse,BigDecimal temperatureC){}
 /** Exactly one of birth (born here) and pregnancy (gave birth elsewhere) is given. */
 public Result postnatalCheck(TrustedAccessContext a,UUID command,UUID birth,UUID pregnancy,String mother,String baby,CheckMeasures in,Instant now){
  NursingDb.need(a,"maternity:write");
  Integer loss=in.bloodLossMl()==null?null:MaternityRules.range(in.bloodLossMl(),0,10000,"invalid_check"),pulse=in.pulse()==null?null:MaternityRules.range(in.pulse(),20,250,"invalid_check");
  int[] p=in.bloodPressure()==null?null:MaternityRules.bloodPressure(in.bloodPressure());
  BigDecimal temp=in.temperatureC();
  if(temp!=null&&(temp.scale()>1||temp.compareTo(BigDecimal.valueOf(30))<0||temp.compareTo(BigDecimal.valueOf(45))>0))throw new Refused("invalid_check");
  String m=MaternityRules.requiredNote(mother,2000),b=MaternityRules.requiredNote(baby,2000);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_postnatal_checks","check_id",command);
   if(prior!=null)return new Result(one(c,CHECK+"WHERE check_id=?",prior),true);
   UUID woman=UUID.fromString((String)(birth!=null?birth(c,birth).get("motherPatientId"):one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy).get("patientId")));
   // Pressure outside the limits, or the blood lost in the last 24 hours reaching the hospital's limit: the V1242 guard recomputes the same.
   PressureSettings limits=pressureSettings(c,a);BirthAlertSettings bs=birthAlertSettings(c,a);
   int total=0;
   if(loss!=null&&loss>0)try(PreparedStatement s=ps(c,"SELECT maternity_recent_blood_loss(?,?,?::uuid,?::uuid,?)",a.tenantId(),a.facilityId(),birth==null?null:birth.toString(),pregnancy==null?null:pregnancy.toString(),now);ResultSet r=s.executeQuery()){r.next();total=loss+r.getInt(1);}
   boolean bleeding=total>=bs.bloodLossAlertMl(),alert=bleeding||(p!=null&&limits.alert(p[0],p[1]));
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_postnatal_checks (tenant_id,facility_id,check_id,command_id,birth_id,pregnancy_id,mother,baby,blood_loss_ml,systolic,diastolic,pulse,temperature_c,alert,birth_alert_settings_version,pressure_settings_version,checked_by,checked_at) VALUES (?,?,?,?,?::uuid,?::uuid,?,?,?::integer,?::integer,?::integer,?::integer,?::numeric,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,birth==null?null:birth.toString(),pregnancy==null?null:pregnancy.toString(),m,b,loss,p==null?null:p[0],p==null?null:p[1],pulse,temp,alert,bs.version(),limits.version(),a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_postnatal_check",id,1,"postnatal_checked",command,null);
   if(alert){
    event(c,a,"maternity_postnatal_check",id,2,"postnatal_alert_raised",command,null);
    tellDoctor(c,a,"POSTNATAL_ALERT",woman,id,(total>0?total+" mL / 24 h (max "+bs.bloodLossAlertMl()+" mL)":"")+(total>0&&p!=null?" · ":"")+(p==null?"":p[0]+"/"+p[1]+" mmHg ("+limits.words()+")"),command,now);
   }
   return new Result(one(c,CHECK+"WHERE check_id=?",id),false);
  });
 }
 private static final String CARE="SELECT care_id AS \"careId\",birth_id AS \"birthId\",care,done_by AS \"doneBy\",done_at AS \"doneAt\" FROM maternity_newborn_care ";
 public Map<String,Object> newbornCare(TrustedAccessContext a,UUID birth){
  read(a);return NursingDb.tx(connections.forActor(a),c->{birth(c,birth);return Map.of("items",rows(c,CARE+"WHERE birth_id=? ORDER BY done_at",birth));});
 }
 /** Records one step of newborn care, once for each live birth. Needs maternity:write. */
 public Result recordNewbornCare(TrustedAccessContext a,UUID command,UUID birth,String care,Instant now){
  NursingDb.need(a,"maternity:write");
  // A code that is not one of the standard steps may be one the hospital added (V1621); that is asked inside the transaction.
  boolean own=care!=null&&HospitalWords.CODE.matcher(care).matches()&&!MaternityRules.NEWBORN_CARE.contains(care);
  String item=own?care:MaternityRules.oneOf(care,MaternityRules.NEWBORN_CARE,"invalid_care");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_newborn_care","care_id",command);
   if(prior!=null)return new Result(one(c,CARE+"WHERE care_id=?",prior),true);
   if(own&&!HospitalWords.known(c,a,"newbornCare",item))throw new Refused("invalid_care");
   Map<String,Object> b=birth(c,birth);
   if(!"LIVE_BIRTH".equals(b.get("outcome")))throw new Refused("not_live_birth");
   if(!rows(c,CARE+"WHERE birth_id=? AND care=?",birth,item).isEmpty())throw new Refused("already_recorded");
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborn_care (tenant_id,facility_id,care_id,command_id,birth_id,care,done_by,done_at) VALUES (?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,birth,item,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_newborn_care",id,1,"newborn_care_recorded",command,"\"care\":"+NursingJson.quote(item));
   return new Result(one(c,CARE+"WHERE care_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- V901: blood-loss limit for "Check the mother now" (facility setting)
 record BirthAlertSettings(long version,int bloodLossAlertMl){}
 static BirthAlertSettings birthAlertSettings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT version,blood_loss_alert_ml FROM maternity_birth_alert_settings_current(?,?)",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("unavailable");
   return new BirthAlertSettings(r.getLong(1),r.getInt(2));
  }
 }
 private static Map<String,Object> birthAlertBody(BirthAlertSettings s){
  Map<String,Object> m=new LinkedHashMap<>();m.put("version",s.version());m.put("bloodLossAlertMl",s.bloodLossAlertMl());return m;
 }
 public Map<String,Object> readBirthAlertSettings(TrustedAccessContext a){
  readRules(a);return NursingDb.tx(connections.forActor(a),c->birthAlertBody(birthAlertSettings(c,a)));
 }
 /** Changes the blood loss that raises the mother alert. Needs clinical:workflow_rules. Writes a new version. */
 public Result changeBirthAlertSettings(TrustedAccessContext a,UUID command,Long expectedVersion,long bloodLossAlertMl,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  int ml=MaternityRules.range(bloodLossAlertMl,100,5000,"invalid_settings");
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_birth_alert_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(birthAlertBody(birthAlertSettings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_birth_alert_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   long cur=birthAlertSettings(c,a).version();
   if(expectedVersion!=null&&cur!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_birth_alert_settings (tenant_id,facility_id,version,command_id,blood_loss_alert_ml,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),cur+1,command,ml,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_birth_alert_settings",new UUID(a.facilityId().getMostSignificantBits(),a.facilityId().getLeastSignificantBits()),cur+1,"birth_alert_settings_changed",command,"\"version\":"+(cur+1));
   return new Result(birthAlertBody(birthAlertSettings(c,a)),false);
  });
 }

 // ---------------------------------------------------------------- V902: the clerk confirms the issued record number (second person)
 record NewbornSettings(long version,boolean singlePersonAllowed){}
 static NewbornSettings newbornSettings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=ps(c,"SELECT version,single_person_allowed FROM maternity_newborn_settings_current(?,?)",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("unavailable");
   return new NewbornSettings(r.getLong(1),r.getBoolean(2));
  }
 }
 private static Map<String,Object> newbornSettingsBody(NewbornSettings s){
  Map<String,Object> m=new LinkedHashMap<>();m.put("version",s.version());m.put("singlePersonAllowed",s.singlePersonAllowed());return m;
 }
 public Map<String,Object> readNewbornSettings(TrustedAccessContext a){
  readRules(a);return NursingDb.tx(connections.forActor(a),c->newbornSettingsBody(newbornSettings(c,a)));
 }
 /** Changes whether the person who checked the tag may also confirm the newborn record. Needs clinical:workflow_rules. Writes a new version. */
 public Result changeNewbornSettings(TrustedAccessContext a,UUID command,Long expectedVersion,boolean singlePersonAllowed,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_newborn_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(newbornSettingsBody(newbornSettings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_newborn_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   NewbornSettings held=newbornSettings(c,a);long cur=held.version();
   if(expectedVersion!=null&&cur!=expectedVersion)throw new Refused("version_conflict");
   // Letting one person do both steps waits for another person, who makes the same change (V1590).
   if(singlePersonAllowed&&!held.singlePersonAllowed()&&org.medicuria.workflowrules.WorkflowRules.choiceWaits(c,a,command,"maternity.newborn.confirm_single_person_allowed",cur,reasonCode,now)){
    Map<String,Object> asked=newbornSettingsBody(held);asked.put("waiting",true);return new Result(asked,false);
   }
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborn_settings (tenant_id,facility_id,version,command_id,single_person_allowed,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),cur+1,command,singlePersonAllowed,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_newborn_settings",new UUID(a.facilityId().getMostSignificantBits(),a.facilityId().getLeastSignificantBits()),cur+1,"newborn_settings_changed",command,"\"version\":"+(cur+1));
   return new Result(newbornSettingsBody(newbornSettings(c,a)),false);
  });
 }
 /** The clerk confirms the record number the service issued, with the details as recorded or corrected. Never a typed number. */
 public record ConfirmInput(Instant bornAt,String sex,long weightGrams,String babyName,String reasonCode){}
 /**
  * Confirms a newborn record, once. Needs maternity:write, a completed tag check and, unless the hospital allows one person, somebody else than the checker.
  * Corrections stay beside the first entry; the original birth row does not change.
  */
 public Result confirmNewborn(TrustedAccessContext a,UUID command,UUID newborn,ConfirmInput in,Instant now){
  NursingDb.need(a,"maternity:write");NursingDb.reason(in.reasonCode());
  String sex=MaternityRules.oneOf(in.sex(),MaternityRules.SEXES,"invalid_sex");
  int w=MaternityRules.range(in.weightGrams(),200,7000,"invalid_birth");
  String name=MaternityRules.note(in.babyName(),200);
  if(in.bornAt()==null||in.bornAt().isAfter(now))throw new Refused("invalid_birth");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_newborn_confirmations","confirmation_id",command);
   if(prior!=null)return new Result(one(c,NEWBORN+"WHERE n.newborn_id=?",newborn),true);
   Map<String,Object> nb=one(c,NEWBORN+"WHERE n.newborn_id=?",newborn);
   if(nb.get("confirmedAt")!=null)throw new Refused("already_recorded");
   if(!Boolean.TRUE.equals(nb.get("motherChecked"))||!Boolean.TRUE.equals(nb.get("tagApplied")))throw new Refused("tag_not_checked");
   UUID tagBy=UUID.fromString((String)nb.get("tagCheckedBy"));
   UUID tagId;
   try(PreparedStatement s=ps(c,"SELECT check_id FROM maternity_newborn_tag_checks WHERE newborn_id=? ORDER BY checked_at DESC LIMIT 1",newborn);ResultSet r=s.executeQuery()){r.next();tagId=r.getObject(1,UUID.class);}
   NewbornSettings ns=newbornSettings(c,a);
   if(!MaternityRules.secondPersonOk(a.actorId(),tagBy,ns.singlePersonAllowed()))throw new Refused("second_person_required");
   // An older page still sends the birth as first written: refused, so that the correction is not undone unseen.
   if(nb.get("confirmedBornAt") instanceof String fixed&&MaternityRules.staleNewborn(in.bornAt(),sex,w,Instant.parse((String)nb.get("bornAt")),(String)nb.get("sex"),((Number)nb.get("weightGrams")).longValue(),
     Instant.parse(fixed),(String)nb.get("confirmedSex"),((Number)nb.get("confirmedWeightGrams")).longValue()))throw new Refused("version_conflict");
   boolean corrected=!(Instant.parse((String)nb.get("bornAt")).equals(in.bornAt())&&sex.equals(nb.get("sex"))&&((Number)nb.get("weightGrams")).intValue()==w);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborn_confirmations (tenant_id,facility_id,confirmation_id,command_id,newborn_id,tag_check_id,tag_checked_by,born_at,sex,weight_grams,baby_name,corrected,reason_code,settings_version,single_person_allowed,confirmed_by,confirmed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,newborn,tagId,tagBy,in.bornAt(),sex,w,name,corrected,in.reasonCode(),ns.version(),ns.singlePersonAllowed(),a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_newborn_confirmation",id,1,"newborn_record_confirmed",command,"\"corrected\":"+corrected);
   // The baby's patient record takes the confirmed name, day of birth and sex, while reception has not completed it.
   if(nb.get("babyPatientId") instanceof String baby)newbornPatients.correct(c,a,command,UUID.fromString(baby),name,sex,in.bornAt(),now);
   return new Result(one(c,NEWBORN+"WHERE n.newborn_id=?",newborn),false);
  });
 }
}
