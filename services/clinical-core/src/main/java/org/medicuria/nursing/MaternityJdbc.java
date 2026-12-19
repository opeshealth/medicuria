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
 public Result changeSettings(TrustedAccessContext a,UUID command,long expectedVersion,int low,int high,int maxC,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);MaternityRules.settings(low,high,maxC);
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=ps(c,"SELECT 1 FROM maternity_settings WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next())return new Result(settingsBody(settings(c,a)),true);
   }
   try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_settings:"+a.tenantId()+":"+a.facilityId())){s.execute();}
   long cur=settings(c,a).version();
   if(cur!=expectedVersion)throw new Refused("version_conflict");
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
   NursingDb.checkPatient(c,patient);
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
  if(next==null||next.isBefore(now.atZone(ZoneOffset.UTC).toLocalDate()))throw new Refused("invalid_visit");
  return NursingDb.tx(connections.forActor(a),c->{
   UUID prior=existing(c,"maternity_antenatal_visits","visit_id",command);
   if(prior!=null)return new Result(one(c,VISIT+"WHERE visit_id=?",prior),true);
   Map<String,Object> preg=one(c,PREG+"WHERE p.pregnancy_id=?",pregnancy);
   // Gestation from the due date (Naegele: the due date is 280 days after the last period): computed, never typed.
   LocalDate due=LocalDate.parse((String)preg.get("dueDate"));
   long days=GESTATION_DAYS-java.time.temporal.ChronoUnit.DAYS.between(now.atZone(ZoneOffset.UTC).toLocalDate(),due);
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
  +"r.dilation_cm AS \"lastDilationCm\",r.fetal_heart_rate AS \"lastFetalHeartRate\",r.alert AS \"lastAlert\" FROM maternity_labours l "
  +"LEFT JOIN LATERAL (SELECT x.dilation_cm,x.fetal_heart_rate,x.alert FROM maternity_labour_readings x WHERE x.labour_id=l.labour_id ORDER BY x.recorded_at DESC LIMIT 1) r ON true ";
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
   if(alert)event(c,a,"maternity_reading",id,1,"alert_raised",command,"\"labourId\":"+NursingJson.quote(labour.toString()));
   return new Result(one(c,READING+"WHERE reading_id=?",id),false);
  });
 }

 // ---------------------------------------------------------------- births and newborns
 public record BirthInput(String mode,String outcome,String babySex,long weightGrams,long apgar1,long apgar5,long bloodLossMl,boolean placentaComplete,String perineum){}
 private static final String BIRTH="SELECT b.birth_id AS \"birthId\",b.labour_id AS \"labourId\",b.mother_patient_id AS \"motherPatientId\",b.born_at AS \"bornAt\",b.mode,b.outcome,b.baby_sex AS \"babySex\","
  +"b.weight_grams AS \"weightGrams\",b.apgar1,b.apgar5,b.blood_loss_ml AS \"bloodLossMl\",b.placenta_complete AS \"placentaComplete\",b.perineum,"
  +"n.newborn_id AS \"newbornId\",n.record_no AS \"babyRecordNo\",(x.birth_id IS NOT NULL) AS notified,x.notified_at AS \"notifiedAt\" FROM maternity_births b "
  +"LEFT JOIN maternity_newborns n ON n.birth_id=b.birth_id LEFT JOIN maternity_birth_notifications x ON x.birth_id=b.birth_id ";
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
    int year=now.atZone(ZoneOffset.UTC).getYear();
    try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","maternity_record_no:"+a.tenantId()+":"+a.facilityId()+":"+year)){s.execute();}
    long seq;
    try(PreparedStatement s=ps(c,"SELECT count(*)+1 FROM maternity_newborns WHERE record_no LIKE ?","MAT-"+year+"-%");ResultSet r=s.executeQuery()){r.next();seq=r.getLong(1);}
    try(PreparedStatement s=ps(c,"INSERT INTO maternity_newborns (tenant_id,facility_id,newborn_id,birth_id,record_no,born_at,sex,weight_grams,registered_by) VALUES (?,?,?,?,?,?,?,?,?)",
      a.tenantId(),a.facilityId(),UUID.randomUUID(),id,MaternityRules.recordNo(year,seq),now,sex,w,a.actorId())){s.executeUpdate();}
   }
   event(c,a,"maternity_birth",id,1,"birth_recorded",command,"\"outcome\":"+NursingJson.quote(outcome));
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
  +"b.mother_patient_id AS \"motherPatientId\",n.registered_by AS \"registeredBy\",t.checked_at AS \"tagCheckedAt\",t.mother_checked AS \"motherChecked\",t.tag_applied AS \"tagApplied\" FROM maternity_newborns n "
  +"JOIN maternity_births b ON b.birth_id=n.birth_id LEFT JOIN LATERAL (SELECT y.checked_at,y.mother_checked,y.tag_applied FROM maternity_newborn_tag_checks y WHERE y.newborn_id=n.newborn_id ORDER BY y.checked_at DESC LIMIT 1) t ON true ";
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
}
