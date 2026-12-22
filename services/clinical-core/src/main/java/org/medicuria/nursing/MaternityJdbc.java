package org.medicuria.nursing;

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
 public record Result(Map<String,Object> body,boolean replayed){}
 public MaternityJdbc(NursingHttpHandler.ScopedConnections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);
  this.authRef=NursingDb.authRef(authorizationRef);
 }

 private static void read(TrustedAccessContext a){
  if(!a.capabilities().contains("maternity:read")&&!a.capabilities().contains("maternity:write"))throw new Refused("permission_denied");
 }
 private static PreparedStatement ps(Connection c,String sql,Object... binds) throws SQLException {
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
 private static List<Map<String,Object>> rows(Connection c,String sql,Object... binds) throws SQLException {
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
 private static Map<String,Object> one(Connection c,String sql,Object... binds) throws SQLException {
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
  read(a);return NursingDb.tx(connections.forActor(a),c->settingsBody(settings(c,a)));
 }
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

 // ---------------------------------------------------------------- pregnancies
 private static final String PREG="SELECT p.pregnancy_id AS \"pregnancyId\",p.patient_id AS \"patientId\",p.gravida,p.para,p.due_date AS \"dueDate\",p.blood_group AS \"bloodGroup\",p.registered_at AS \"registeredAt\","
  +"b.hiv_status AS \"hivStatus\",b.risk AS risk,COALESCE(b.version,0) AS \"backgroundVersion\" FROM maternity_pregnancies p "
  +"LEFT JOIN LATERAL (SELECT x.hiv_status,x.risk,x.version FROM maternity_pregnancy_background x WHERE x.pregnancy_id=p.pregnancy_id ORDER BY x.version DESC LIMIT 1) b ON true ";
 public Map<String,Object> pregnancies(TrustedAccessContext a,UUID patient){
  read(a);
  NursingDb.ownPatient(a,patient);
  return NursingDb.tx(connections.forActor(a),c->Map.of("items",patient==null
   ?rows(c,PREG+"ORDER BY p.registered_at DESC LIMIT 200")
   :rows(c,PREG+"WHERE p.patient_id=? ORDER BY p.registered_at DESC LIMIT 200",patient)));
 }
 public Result registerPregnancy(TrustedAccessContext a,UUID command,UUID patient,long gravida,long para,LocalDate due,String blood,Instant now){
  NursingDb.need(a,"maternity:write");
  int g=MaternityRules.range(gravida,1,30,"invalid_pregnancy"),p=MaternityRules.range(para,0,30,"invalid_pregnancy");
  if(p>g)throw new Refused("invalid_pregnancy");
  String bg=MaternityRules.oneOf(blood,MaternityRules.BLOOD_GROUPS,"invalid_blood_group");
  if(due==null)throw new Refused("invalid_pregnancy");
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
 public Result background(TrustedAccessContext a,UUID command,UUID pregnancy,long expectedVersion,String hiv,String risk,Instant now){
  NursingDb.need(a,"maternity:write");
  String h=MaternityRules.oneOf(hiv,MaternityRules.HIV,"invalid_hiv_status");String rk=MaternityRules.note(risk,1000);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_pregnancy_background WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy),true);
   }
   Map<String,Object> cur=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   long v=((Number)cur.get("backgroundVersion")).longValue();
   if(v!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_pregnancy_background (tenant_id,facility_id,pregnancy_id,version,command_id,hiv_status,risk,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),pregnancy,v+1,command,h,rk,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_background",pregnancy,v+1,"background_changed",command,null);
   return new Result(one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy),false);
  });
 }

 // ---------------------------------------------------------------- antenatal visits
 private static final String VISIT="SELECT visit_id AS \"visitId\",pregnancy_id AS \"pregnancyId\",visited_at AS \"visitedAt\",gestation_weeks AS \"gestationWeeks\","
  +"systolic||'/'||diastolic AS \"bloodPressure\",weight_kg AS \"weightKg\",fundal_height_cm AS \"fundalHeightCm\",fetal_heart_rate AS \"fetalHeartRate\",note,next_visit_on AS \"nextVisitOn\" FROM maternity_antenatal_visits ";
 public Map<String,Object> visits(TrustedAccessContext a,UUID pregnancy){
  read(a);
  return NursingDb.tx(connections.forActor(a),c->{one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   return Map.of("items",rows(c,VISIT+"WHERE pregnancy_id=? ORDER BY visited_at DESC LIMIT 200",pregnancy));});
 }
 public Result recordVisit(TrustedAccessContext a,UUID command,UUID pregnancy,String bp,BigDecimal weightKg,long fundal,long fhr,String note,LocalDate next,Instant now){
  NursingDb.need(a,"maternity:write");
  int[] p=MaternityRules.bloodPressure(bp);
  if(weightKg==null||weightKg.compareTo(BigDecimal.valueOf(20))<0||weightKg.compareTo(BigDecimal.valueOf(300))>0||weightKg.scale()>1)throw new Refused("invalid_visit");
  int f=MaternityRules.range(fundal,0,60,"invalid_visit"),h=MaternityRules.range(fhr,0,260,"invalid_visit");
  String n=MaternityRules.note(note,2000);
  if(next==null||next.isBefore(org.medicuria.safety.HospitalDay.of(a,now)))throw new Refused("invalid_visit");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_antenatal_visits","visit_id",command);
   if(prior!=null)return new Result(one(c,VISIT+"WHERE visit_id=?",prior),true);
   Map<String,Object> preg=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   // Gestation from the due date (Naegele: the due date is 280 days after the last period): computed, never typed.
   LocalDate due=LocalDate.parse((String)preg.get("dueDate"));
   long days=GESTATION_DAYS-java.time.temporal.ChronoUnit.DAYS.between(org.medicuria.safety.HospitalDay.of(a,now),due);
   Integer weeks=days<0||days>45*7?null:(int)(days/7);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_antenatal_visits (tenant_id,facility_id,visit_id,command_id,pregnancy_id,visited_at,gestation_weeks,systolic,diastolic,weight_kg,fundal_height_cm,fetal_heart_rate,note,next_visit_on,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,pregnancy,now,weeks,p[0],p[1],weightKg,f,h,n,next,a.actorId())){s.executeUpdate();}
   event(c,a,"maternity_visit",id,1,"visit_recorded",command,null);
   return new Result(one(c,VISIT+"WHERE visit_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- labours and readings
 private static final String LABOUR="SELECT l.labour_id AS \"labourId\",l.pregnancy_id AS \"pregnancyId\",l.patient_id AS \"patientId\",l.bed,l.membranes,l.started_at AS \"startedAt\",l.state,l.closed_at AS \"closedAt\","
  +"r.dilation_cm AS \"lastDilationCm\",r.fetal_heart_rate AS \"lastFetalHeartRate\",r.alert AS \"lastAlert\",cs.called_at AS \"theatreCalledAt\",cs.indication AS \"theatreIndication\" FROM maternity_labours l "
  +"LEFT JOIN LATERAL (SELECT x.dilation_cm,x.fetal_heart_rate,x.alert FROM maternity_labour_readings x WHERE x.labour_id=l.labour_id ORDER BY x.recorded_at DESC LIMIT 1) r ON true "
  +"LEFT JOIN LATERAL (SELECT y.called_at,y.indication FROM maternity_caesarean_calls y WHERE y.labour_id=l.labour_id ORDER BY y.called_at DESC LIMIT 1) cs ON true ";
 public Map<String,Object> labours(TrustedAccessContext a,String state){
  read(a);
  if(state!=null&&!state.equals("ACTIVE")&&!state.equals("DELIVERED"))throw new Refused("invalid_filter");
  return NursingDb.tx(connections.forActor(a),c->Map.of("items",state==null
   ?rows(c,LABOUR+"ORDER BY l.started_at DESC LIMIT 200"):rows(c,LABOUR+"WHERE l.state=? ORDER BY l.started_at DESC LIMIT 200",state)));
 }
 public Result startLabour(TrustedAccessContext a,UUID command,UUID pregnancy,String bed,String membranes,Instant now){
  NursingDb.need(a,"maternity:write");
  String b=MaternityRules.note(bed,40);if(b==null||b.contains("\n"))throw new Refused("invalid_labour");
  String m=MaternityRules.oneOf(membranes,MaternityRules.MEMBRANES,"invalid_labour");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_labours","labour_id",command);
   if(prior!=null)return new Result(one(c,LABOUR+"WHERE l.labour_id=?",prior),true);
   Map<String,Object> preg=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_labours (tenant_id,facility_id,labour_id,command_id,pregnancy_id,patient_id,bed,membranes,started_at,started_by,state) VALUES (?,?,?,?,?,?,?,?,?,?,'ACTIVE')",
     a.tenantId(),a.facilityId(),id,command,pregnancy,UUID.fromString((String)preg.get("patientId")),b,m,now,a.actorId())){s.executeUpdate();}
   event(c,a,"maternity_labour",id,1,"labour_started",command,null);
   return new Result(one(c,LABOUR+"WHERE l.labour_id=?",id),false);
  });
 }
 private static final String READING="SELECT reading_id AS \"readingId\",recorded_at AS \"recordedAt\",dilation_cm AS \"dilationCm\",fetal_heart_rate AS \"fetalHeartRate\","
  +"contractions_per_10 AS \"contractionsPer10Min\",systolic||'/'||diastolic AS \"bloodPressure\",note,alert FROM maternity_labour_readings ";
 public Map<String,Object> readings(TrustedAccessContext a,UUID labour){
  read(a);
  return NursingDb.tx(connections.forActor(a),c->{
   Map<String,Object> m=new LinkedHashMap<>();m.put("labour",one(c,LABOUR+"WHERE l.labour_id=?",labour));
   m.put("items",rows(c,READING+"WHERE labour_id=? ORDER BY recorded_at LIMIT 500",labour));
   m.put("settings",settingsBody(settings(c,a)));return m;
  });
 }
 public Result recordReading(TrustedAccessContext a,UUID command,UUID labour,BigDecimal dilation,long fhr,long contractions,String bp,String note,Instant now){
  NursingDb.need(a,"maternity:write");
  BigDecimal d=MaternityRules.dilation(dilation);
  int h=MaternityRules.range(fhr,0,260,"invalid_reading"),k=MaternityRules.range(contractions,0,15,"invalid_reading");
  int[] p=MaternityRules.bloodPressure(bp);String n=MaternityRules.note(note,2000);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_labour_readings","reading_id",command);
   if(prior!=null)return new Result(one(c,READING+"WHERE reading_id=?",prior),true);
   Map<String,Object> l=one(c,LABOUR+"WHERE l.labour_id=?",labour);
   if(!"ACTIVE".equals(l.get("state")))throw new Refused("labour_closed");
   Settings st=settings(c,a);
   boolean alert=MaternityRules.alert(h,k,st.fhrLow(),st.fhrHigh(),st.maxContractions());
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_labour_readings (tenant_id,facility_id,reading_id,command_id,labour_id,recorded_at,dilation_cm,fetal_heart_rate,contractions_per_10,systolic,diastolic,note,alert,settings_version,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,labour,now,d,h,k,p[0],p[1],n,alert,st.version(),a.actorId())){s.executeUpdate();}
   event(c,a,"maternity_reading",id,1,"reading_recorded",command,"\"labourId\":"+NursingJson.quote(labour.toString())+",\"alert\":"+alert);
   // The doctor is notified through the outbox when a reading crosses the hospital's warning limits.
   if(alert){
    event(c,a,"maternity_reading",id,1,"alert_raised",command,"\"labourId\":"+NursingJson.quote(labour.toString()));
    // Figures only, so the same words serve in English and French.
    tellDoctor(c,a,"LABOUR_ALERT",UUID.fromString((String)l.get("patientId")),id,h+"/min ("+st.fhrLow()+"-"+st.fhrHigh()+") · "+k+"/10 min (max "+st.maxContractions()+") · "+p[0]+"/"+p[1]+" mmHg · "+d.toPlainString()+" cm",command,now);
   }
   return new Result(one(c,READING+"WHERE reading_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- births and newborns
 public record BirthInput(String mode,String outcome,String babySex,long weightGrams,long apgar1,long apgar5,long bloodLossMl,boolean placentaComplete,String perineum){}
 private static final String BIRTH="SELECT b.birth_id AS \"birthId\",b.labour_id AS \"labourId\",b.mother_patient_id AS \"motherPatientId\",b.born_at AS \"bornAt\",b.mode,b.outcome,b.baby_sex AS \"babySex\","
  +"b.weight_grams AS \"weightGrams\",b.apgar1,b.apgar5,b.blood_loss_ml AS \"bloodLossMl\",b.placenta_complete AS \"placentaComplete\",b.perineum,"
  +"n.newborn_id AS \"newbornId\",n.record_no AS \"babyRecordNo\",(x.birth_id IS NOT NULL) AS notified,x.notified_at AS \"notifiedAt\","
  +"b.recorded_by AS \"recordedBy\",ma.mother_alert AS \"motherAlert\",ma.blood_loss_alert_ml AS \"bloodLossAlertMl\" FROM maternity_births b "
  +"LEFT JOIN maternity_newborns n ON n.birth_id=b.birth_id LEFT JOIN maternity_birth_notifications x ON x.birth_id=b.birth_id "
  +"LEFT JOIN maternity_birth_alerts ma ON ma.birth_id=b.birth_id ";
 public Map<String,Object> births(TrustedAccessContext a){
  read(a);return NursingDb.tx(connections.forActor(a),c->Map.of("items",rows(c,BIRTH+"ORDER BY b.born_at DESC LIMIT 200")));
 }
 public Result recordBirth(TrustedAccessContext a,UUID command,UUID labour,BirthInput in,Instant now){
  NursingDb.need(a,"maternity:write");
  String mode=MaternityRules.oneOf(in.mode(),MaternityRules.MODES,"invalid_birth");
  String outcome=MaternityRules.oneOf(in.outcome(),MaternityRules.OUTCOMES,"invalid_birth");
  String sex=MaternityRules.oneOf(in.babySex(),MaternityRules.SEXES,"invalid_sex");
  int w=MaternityRules.range(in.weightGrams(),200,7000,"invalid_birth"),a1=MaternityRules.range(in.apgar1(),0,10,"invalid_birth"),
   a5=MaternityRules.range(in.apgar5(),0,10,"invalid_birth"),loss=MaternityRules.range(in.bloodLossMl(),0,10000,"invalid_birth");
  String per=MaternityRules.note(in.perineum(),200);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_births","birth_id",command);
   if(prior!=null)return new Result(one(c,BIRTH+"WHERE b.birth_id=?",prior),true);
   Map<String,Object> l=one(c,LABOUR+"WHERE l.labour_id=?",labour);
   if(!"ACTIVE".equals(l.get("state")))throw new Refused("labour_closed");
   UUID mother=UUID.fromString((String)l.get("patientId"));
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_births (tenant_id,facility_id,birth_id,command_id,labour_id,mother_patient_id,born_at,mode,outcome,baby_sex,weight_grams,apgar1,apgar5,blood_loss_ml,placenta_complete,perineum,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,labour,mother,now,mode,outcome,sex,w,a1,a5,loss,in.placentaComplete(),per,a.actorId())){s.executeUpdate();}
   try(PreparedStatement s=ps(c,"UPDATE maternity_labours SET state='DELIVERED',closed_at=? WHERE labour_id=? AND state='ACTIVE'",now,labour)){if(s.executeUpdate()!=1)throw new Refused("conflict");}
   if("LIVE_BIRTH".equals(outcome)){
    int year=org.medicuria.safety.HospitalDay.of(a,now).getYear();
    try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_record_no:"+a.tenantId()+":"+a.facilityId()+":"+year)){s.execute();}
    long seq;
    try(PreparedStatement s=ps(c,"SELECT count(*)+1 FROM maternity_newborns WHERE record_no LIKE ?","MAT-"+year+"-%");ResultSet r=s.executeQuery()){r.next();seq=r.getLong(1);}
    try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborns (tenant_id,facility_id,newborn_id,birth_id,record_no,born_at,sex,weight_grams,registered_by) VALUES (?,?,?,?,?,?,?,?,?)",
      a.tenantId(),a.facilityId(),UUID.randomUUID(),id,MaternityRules.recordNo(year,seq),now,sex,w,a.actorId())){s.executeUpdate();}
   }
   event(c,a,"maternity_birth",id,1,"birth_recorded",command,"\"outcome\":"+NursingJson.quote(outcome));
   // V901: "Check the mother now" - blood loss at or above the hospital's limit, or an incomplete placenta; recomputed by the V901 guard.
   BirthAlertSettings bs=birthAlertSettings(c,a);
   boolean motherAlert=MaternityRules.motherAlert(loss,in.placentaComplete(),bs.bloodLossAlertMl());
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_birth_alerts (tenant_id,facility_id,birth_id,settings_version,blood_loss_alert_ml,mother_alert,recorded_by) VALUES (?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,bs.version(),bs.bloodLossAlertMl(),motherAlert,a.actorId())){s.executeUpdate();}
   if(motherAlert){
    event(c,a,"maternity_birth",id,2,"mother_alert_raised",command,"\"bloodLossMl\":"+loss);
    tellDoctor(c,a,"MOTHER_ALERT",mother,id,loss+" mL (max "+bs.bloodLossAlertMl()+" mL) · "+(in.placentaComplete()?"Placenta complete / Placenta complet":"Placenta NOT complete / Placenta INCOMPLET"),command,now);
   }
   return new Result(one(c,BIRTH+"WHERE b.birth_id=?",id),false);
  });
 }
 public Result notifyBirth(TrustedAccessContext a,UUID command,UUID birth,Instant now){
  NursingDb.need(a,"maternity:write");
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT birth_id FROM maternity_birth_notifications WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(one(c,BIRTH+"WHERE b.birth_id=?",birth),true);
   }
   Map<String,Object> b=one(c,BIRTH+"WHERE b.birth_id=?",birth);
   if(Boolean.TRUE.equals(b.get("notified")))throw new Refused("already_notified");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_birth_notifications (tenant_id,facility_id,birth_id,command_id,notified_by,notified_at) VALUES (?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),birth,command,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_notification",birth,1,"birth_notified",command,null);
   return new Result(one(c,BIRTH+"WHERE b.birth_id=?",birth),false);
  });
 }
 private static final String NEWBORN="SELECT n.newborn_id AS \"newbornId\",n.birth_id AS \"birthId\",n.record_no AS \"babyRecordNo\",n.born_at AS \"bornAt\",n.sex,n.weight_grams AS \"weightGrams\","
  +"b.mother_patient_id AS \"motherPatientId\",n.registered_by AS \"registeredBy\",t.checked_at AS \"tagCheckedAt\",t.mother_checked AS \"motherChecked\",t.tag_applied AS \"tagApplied\",t.checked_by AS \"tagCheckedBy\","
  +"cf.confirmed_at AS \"confirmedAt\",cf.confirmed_by AS \"confirmedBy\",cf.corrected,cf.baby_name AS \"babyName\",cf.born_at AS \"confirmedBornAt\",cf.sex AS \"confirmedSex\",cf.weight_grams AS \"confirmedWeightGrams\" FROM maternity_newborns n "
  +"JOIN maternity_births b ON b.birth_id=n.birth_id LEFT JOIN LATERAL (SELECT y.check_id,y.checked_at,y.mother_checked,y.tag_applied,y.checked_by FROM maternity_newborn_tag_checks y WHERE y.newborn_id=n.newborn_id ORDER BY y.checked_at DESC LIMIT 1) t ON true "
  +"LEFT JOIN maternity_newborn_confirmations cf ON cf.newborn_id=n.newborn_id ";
 public Map<String,Object> newborns(TrustedAccessContext a){
  read(a);return NursingDb.tx(connections.forActor(a),c->Map.of("items",rows(c,NEWBORN+"ORDER BY n.born_at DESC LIMIT 200")));
 }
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
     +"WHERE l.state='ACTIVE' ORDER BY l.labour_id,y.called_at DESC) q ORDER BY q.\"calledAt\" LIMIT 201");
   boolean more=items.size()>200;
   Map<String,Object> m=new LinkedHashMap<>();m.put("items",more?items.subList(0,200):items);m.put("truncated",more);return m;
  });
 }
 /** Theatre's right to read the calls for a caesarean, and nothing else of maternity. */
 public static final String CALLS_READ="maternity:caesarean_calls_read";
 private static final String CHECK="SELECT check_id AS \"checkId\",birth_id AS \"birthId\",mother,baby,checked_by AS \"checkedBy\",checked_at AS \"checkedAt\" FROM maternity_postnatal_checks ";
 public Map<String,Object> postnatalChecks(TrustedAccessContext a,UUID birth){
  read(a);return NursingDb.tx(connections.forActor(a),c->{one(c,BIRTH+"WHERE b.birth_id=?",birth);return Map.of("items",rows(c,CHECK+"WHERE birth_id=? ORDER BY checked_at DESC LIMIT 200",birth));});
 }
 public Result postnatalCheck(TrustedAccessContext a,UUID command,UUID birth,String mother,String baby,Instant now){
  NursingDb.need(a,"maternity:write");
  String m=MaternityRules.requiredNote(mother,2000),b=MaternityRules.requiredNote(baby,2000);
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_postnatal_checks","check_id",command);
   if(prior!=null)return new Result(one(c,CHECK+"WHERE check_id=?",prior),true);
   one(c,BIRTH+"WHERE b.birth_id=?",birth);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_postnatal_checks (tenant_id,facility_id,check_id,command_id,birth_id,mother,baby,checked_by,checked_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,birth,m,b,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_postnatal_check",id,1,"postnatal_checked",command,null);
   return new Result(one(c,CHECK+"WHERE check_id=?",id),false);
  });
 }
 private static final String CARE="SELECT care_id AS \"careId\",birth_id AS \"birthId\",care,done_by AS \"doneBy\",done_at AS \"doneAt\" FROM maternity_newborn_care ";
 public Map<String,Object> newbornCare(TrustedAccessContext a,UUID birth){
  read(a);return NursingDb.tx(connections.forActor(a),c->{one(c,BIRTH+"WHERE b.birth_id=?",birth);return Map.of("items",rows(c,CARE+"WHERE birth_id=? ORDER BY done_at",birth));});
 }
 public Result recordNewbornCare(TrustedAccessContext a,UUID command,UUID birth,String care,Instant now){
  NursingDb.need(a,"maternity:write");
  String item=MaternityRules.oneOf(care,MaternityRules.NEWBORN_CARE,"invalid_care");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_newborn_care","care_id",command);
   if(prior!=null)return new Result(one(c,CARE+"WHERE care_id=?",prior),true);
   Map<String,Object> b=one(c,BIRTH+"WHERE b.birth_id=?",birth);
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
  read(a);return NursingDb.tx(connections.forActor(a),c->birthAlertBody(birthAlertSettings(c,a)));
 }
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
  read(a);return NursingDb.tx(connections.forActor(a),c->newbornSettingsBody(newbornSettings(c,a)));
 }
 public Result changeNewbornSettings(TrustedAccessContext a,UUID command,Long expectedVersion,boolean singlePersonAllowed,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_newborn_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(newbornSettingsBody(newbornSettings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_newborn_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   long cur=newbornSettings(c,a).version();
   if(expectedVersion!=null&&cur!=expectedVersion)throw new Refused("version_conflict");
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborn_settings (tenant_id,facility_id,version,command_id,single_person_allowed,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),cur+1,command,singlePersonAllowed,reasonCode,authRef,a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_newborn_settings",new UUID(a.facilityId().getMostSignificantBits(),a.facilityId().getLeastSignificantBits()),cur+1,"newborn_settings_changed",command,"\"version\":"+(cur+1));
   return new Result(newbornSettingsBody(newbornSettings(c,a)),false);
  });
 }
 /** The clerk confirms the record number the service issued, with the details as recorded or corrected. Never a typed number. */
 public record ConfirmInput(Instant bornAt,String sex,long weightGrams,String babyName,String reasonCode){}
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
   boolean corrected=!(Instant.parse((String)nb.get("bornAt")).equals(in.bornAt())&&sex.equals(nb.get("sex"))&&((Number)nb.get("weightGrams")).intValue()==w);
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborn_confirmations (tenant_id,facility_id,confirmation_id,command_id,newborn_id,tag_check_id,tag_checked_by,born_at,sex,weight_grams,baby_name,corrected,reason_code,settings_version,single_person_allowed,confirmed_by,confirmed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,newborn,tagId,tagBy,in.bornAt(),sex,w,name,corrected,in.reasonCode(),ns.version(),ns.singlePersonAllowed(),a.actorId(),now)){s.executeUpdate();}
   event(c,a,"maternity_newborn_confirmation",id,1,"newborn_record_confirmed",command,"\"corrected\":"+corrected);
   return new Result(one(c,NEWBORN+"WHERE n.newborn_id=?",newborn),false);
  });
 }
}
