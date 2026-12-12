package org.medicuria.charts;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.security.TrustedAccessContext;

/**
 * Bedside clinical charts on PostgreSQL (V500, R500): fluid balance, wound care, child growth, immunisation and labour.
 * <ul>
 *  <li>Records what staff observe and give. No clinical threshold, reference range, alert or decision exists here: the fluid chart sums
 *  volumes, the partograph lines are display-only, growth is raw values (no WHO reference table is installed, so no z-score), and doses
 *  are shown as due only against the facility's own immunisation schedule, which ships empty.</li>
 *  <li>Every write is idempotent by command id (the Idempotency-Key): the same id with the same content replays, with other content it is
 *  refused. Every record is append-only; a wrong record is voided once with a reason (the recorder may void their own record, anyone else
 *  needs {@value #VOID}). Each write puts an outbox event (ids and codes only, no clinical values) in the same transaction.</li>
 *  <li>Scope (tenant, facility, actor) comes only from the bound connection and FORCE RLS. Patient records need the patient to be visible at
 *  this facility and not merged; encounter records (fluid, labour) need the encounter to hold a bed for that patient now, read through the
 *  M04 contract {@link BedOccupancyJdbc#placementOf} exactly as the nursing routes do (bed:read).</li>
 * </ul>
 */
public final class ClinicalChartsJdbc {
 public static final String READ="clinical_chart:read",RECORD="clinical_chart:record",VOID="clinical_chart:void",SCHEDULE="immunisation_schedule:manage";
 /** How far back an entry may be charted, and the widest fluid chart window. */
 public static final Duration BACK_ENTRY=Duration.ofDays(7),MAX_WINDOW=Duration.ofDays(7);
 /** Clock tolerance for "now" from a bedside device. */
 public static final Duration SKEW=Duration.ofMinutes(5);

 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Result(UUID id,boolean replayed){}

 /** The chart record kinds: table, id column, outbox aggregate, and whether voiding needs the schedule permission. */
 public enum Kind {
  FLUID("chart_fluid_entries","entry_id","chart_fluid_entry"),
  WOUND("chart_wounds","wound_id","chart_wound"),
  WOUND_ASSESSMENT("chart_wound_assessments","assessment_id","chart_wound_assessment"),
  GROWTH("chart_growth_measurements","measurement_id","chart_growth_measurement"),
  SCHEDULE_ITEM("immunisation_schedule_items","item_id","immunisation_schedule_item"),
  IMMUNISATION("chart_immunisations","dose_id","chart_immunisation"),
  LABOUR("chart_labour_episodes","labour_id","chart_labour_episode"),
  PARTOGRAPH("chart_partograph_observations","observation_id","chart_partograph_observation"),
  DELIVERY("chart_deliveries","delivery_id","chart_delivery");
  final String table,idColumn,aggregate;
  Kind(String table,String idColumn,String aggregate){this.table=table;this.idColumn=idColumn;this.aggregate=aggregate;}
 }

 static final Set<String> INTAKE_ROUTES=Set.of("ORAL","IV","NG","BLOOD","OTHER"),OUTPUT_ROUTES=Set.of("URINE","DRAIN","VOMIT","STOOL","NG","OTHER");
 static final Set<String> WOUND_TYPES=Set.of("PRESSURE_INJURY","SURGICAL","TRAUMATIC","BURN","DIABETIC_FOOT","VENOUS_ULCER","ARTERIAL_ULCER","OTHER");
 static final Set<String> EXUDATE=Set.of("NONE","LOW","MODERATE","HEAVY"),TISSUE=Set.of("GRANULATION","EPITHELIAL","SLOUGH","NECROTIC","MIXED","OTHER");
 static final Set<String> POSITION=Set.of("LYING","STANDING");
 static final Set<String> SITES=Set.of("LEFT_ARM","RIGHT_ARM","LEFT_THIGH","RIGHT_THIGH","MOUTH","NOSE","OTHER"),ROUTES=Set.of("IM","SC","ID","ORAL","INTRANASAL","OTHER");
 static final Set<String> LIQUOR=Set.of("INTACT","CLEAR","MECONIUM","BLOOD","ABSENT"),MOULDING=Set.of("NONE","PLUS1","PLUS2","PLUS3");
 static final Set<String> MODES=Set.of("SPONTANEOUS_VAGINAL","ASSISTED_VACUUM","ASSISTED_FORCEPS","VAGINAL_BREECH","CAESAREAN","OTHER");
 static final Set<String> OUTCOMES=Set.of("LIVE_BIRTH","STILLBIRTH"),SEXES=Set.of("FEMALE","MALE","UNDETERMINED");
 static final Set<String> PERINEUM=Set.of("INTACT","FIRST_DEGREE","SECOND_DEGREE","THIRD_DEGREE","FOURTH_DEGREE","EPISIOTOMY","OTHER");
 private static final Pattern VACCINE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$");

 private final BedOccupancyJdbc.Connections connections;
 public ClinicalChartsJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 // ------------------------------------------------------------------ plumbing
 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();String m=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(m.contains("chart_immunisations_one_active_dose"))return "dose_already_recorded";
   if(m.contains("chart_labour_one_active_per_encounter"))return "labour_open_exists";
   if(m.contains("chart_deliveries_one_active_baby"))return "baby_already_recorded";
   if(m.contains("immunisation_schedule_one_active"))return "schedule_item_exists";
   return "conflict";
  }
  return switch(state){case "42501"->"permission_denied";case "55000"->"already_voided";case "23514","23503","23502","22003","22P02"->"invalid_input";case "40001","40P01"->"conflict";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(a==null||!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static PreparedStatement prepare(Connection c,String sql,Object... binds) throws SQLException {
  PreparedStatement s=c.prepareStatement(sql);
  s.setQueryTimeout(5);
  for(int i=0;i<binds.length;i++){Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b instanceof LocalDate d)s.setObject(i+1,d);
   else if(b==null)s.setNull(i+1,Types.OTHER);
   else s.setObject(i+1,b);}
  return s;
 }
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {try(PreparedStatement s=prepare(c,sql,binds)){return s.executeUpdate();}}
 private static void outbox(Connection c,TrustedAccessContext a,Kind k,UUID id,long revision,String event,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),k.aggregate,id,revision,event,correlation,"{\"kind\":"+ChartsJson.quote(k.name())+"}");
 }
 private static Instant micros(Instant i){return i.truncatedTo(ChronoUnit.MICROS);}
 private static String iso(Timestamp t){return t==null?null:t.toInstant().toString();}

 /** Same stored value as the one submitted (the replay test of the idempotency key). */
 private static boolean same(ResultSet r,int i,Object v) throws SQLException {
  if(v==null)return r.getObject(i)==null;
  if(v instanceof UUID u)return u.equals(r.getObject(i,UUID.class));
  if(v instanceof Instant t){Timestamp ts=r.getTimestamp(i);return ts!=null&&micros(t).equals(micros(ts.toInstant()));}
  if(v instanceof LocalDate d)return d.equals(r.getObject(i,LocalDate.class));
  if(v instanceof BigDecimal d){BigDecimal x=r.getBigDecimal(i);return x!=null&&x.compareTo(d)==0;}
  if(v instanceof Number n){long x=r.getLong(i);return !r.wasNull()&&x==n.longValue();}
  if(v instanceof Boolean b){boolean x=r.getBoolean(i);return !r.wasNull()&&x==b;}
  return v.toString().equals(r.getString(i));
 }
 /**
  * Inserts one record (columns in order, scope and recorder added here) or replays it. A command id already used for this table with any
  * different column value is refused as command_id_reused.
  */
 private static Result insert(Connection c,TrustedAccessContext a,Kind k,UUID command,LinkedHashMap<String,Object> cols,Instant now) throws SQLException {
  List<String> names=new ArrayList<>(cols.keySet());
  try(PreparedStatement s=prepare(c,"SELECT "+k.idColumn+","+String.join(",",names)+",recorded_by FROM "+k.table+" WHERE command_id=?",command);ResultSet r=s.executeQuery()){
   if(r.next()){
    for(int i=0;i<names.size();i++)if(!same(r,i+2,cols.get(names.get(i))))throw new Refused("command_id_reused");
    if(!a.actorId().equals(r.getObject(names.size()+2,UUID.class)))throw new Refused("command_id_reused");
    return new Result(r.getObject(1,UUID.class),true);
   }
  }
  UUID id=UUID.randomUUID();
  List<Object> binds=new ArrayList<>(List.of(a.tenantId(),a.facilityId(),id,command));
  binds.addAll(cols.values());binds.add(a.actorId());binds.add(now);
  exec(c,"INSERT INTO "+k.table+" (tenant_id,facility_id,"+k.idColumn+",command_id,"+String.join(",",names)+",recorded_by,recorded_at) VALUES ("+"?,".repeat(names.size()+5)+"?)",binds.toArray());
  outbox(c,a,k,id,1,"chart.recorded",command);
  return new Result(id,false);
 }
 private static void requirePatient(Connection c,UUID patient) throws SQLException {
  if(patient==null)throw new Refused("invalid_input");
  try(PreparedStatement s=prepare(c,"SELECT identity_status FROM patient_master_index WHERE patient_id=?",patient);ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("not_found");
   if("MERGED".equals(r.getString(1)))throw new Refused("patient_merged");
  }
 }
 private static boolean patientVisible(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=prepare(c,"SELECT 1 FROM patient_master_index WHERE patient_id=?",patient);ResultSet r=s.executeQuery()){return r.next();}
 }
 /** The encounter must hold a bed for this patient now (M04 read contract, bed:read), as for the nursing routes. */
 private void requireInpatient(TrustedAccessContext a,UUID encounter,UUID patient){
  if(encounter==null||patient==null)throw new Refused("invalid_input");
  Map<String,Object> p;
  try{p=new BedOccupancyJdbc(connections).placementOf(a,encounter);}
  catch(BedOccupancyJdbc.Refused r){throw new Refused(switch(r.code()){case "permission_denied"->"permission_denied";case "not_found"->"encounter_not_in_bed";default->"unavailable";});}
  if(!patient.toString().equals(String.valueOf(p.get("patientId"))))throw new Refused("encounter_patient_mismatch");
 }

 // ------------------------------------------------------------------ body readers (closed bodies; bounds are data-entry plausibility only)
 static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(b==null||!b.keySet().containsAll(required))throw new Refused("invalid_request");
  for(String k:b.keySet())if(!required.contains(k)&&!optional.contains(k))throw new Refused("invalid_request");
 }
 static String text(Map<String,Object> b,String k,int min,int max){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s))throw new Refused("invalid_input");
  String t=s.strip();if(t.length()<min||t.length()>max||t.chars().anyMatch(ch->ch<0x20&&ch!='\n'))throw new Refused("invalid_input");
  return t;
 }
 static String code(Map<String,Object> b,String k,Set<String> allowed){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s)||!allowed.contains(s))throw new Refused("invalid_input");
  return s;
 }
 static Long integer(Map<String,Object> b,String k,long min,long max){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof Long n)||n<min||n>max)throw new Refused("invalid_input");
  return n;
 }
 static BigDecimal decimal(Map<String,Object> b,String k,String min,String max,int scale){
  Object v=b.get(k);if(v==null)return null;
  BigDecimal d=v instanceof Long n?BigDecimal.valueOf(n):v instanceof BigDecimal x?x:null;
  if(d==null||d.scale()>scale||d.compareTo(new BigDecimal(min))<0||d.compareTo(new BigDecimal(max))>0)throw new Refused("invalid_input");
  return d;
 }
 static Boolean bool(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof Boolean x))throw new Refused("invalid_input");return x;}
 static UUID uuid(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s)||!s.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new Refused("invalid_input");
  return UUID.fromString(s);
 }
 static Instant instant(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s)||s.length()>40)throw new Refused("invalid_input");
  try{return micros(Instant.parse(s));}catch(DateTimeException e){throw new Refused("invalid_input");}
 }
 static LocalDate date(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s)||!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw new Refused("invalid_input");
  try{return LocalDate.parse(s);}catch(DateTimeException e){throw new Refused("invalid_input");}
 }
 private static <T> T required(T v){if(v==null)throw new Refused("invalid_input");return v;}
 /** A charted time: not in the future (beyond device skew) and not older than {@link #BACK_ENTRY}. */
 static Instant chartedAt(Map<String,Object> b,String k,Instant now){
  Instant t=required(instant(b,k));
  if(t.isAfter(now.plus(SKEW))||t.isBefore(now.minus(BACK_ENTRY)))throw new Refused("invalid_input");
  return t;
 }
 /** A void or retirement reason: 3 to 300 characters, no control characters. */
 public static String reason(String r){
  String v=r==null?"":r.strip();
  if(v.length()<3||v.length()>300||v.chars().anyMatch(ch->ch<0x20))throw new Refused("invalid_reason");
  return v;
 }

 // ------------------------------------------------------------------ void (all kinds)
 /** Voids one record with a reason. Returns true for a replay of the same void command. */
 public boolean voidRecord(TrustedAccessContext a,Kind k,UUID id,UUID command,String why,Instant now){
  if(k==Kind.SCHEDULE_ITEM)need(a,SCHEDULE);
  else if(!a.capabilities().contains(RECORD)&&!a.capabilities().contains(VOID))throw new Refused("permission_denied");
  if(id==null||command==null)throw new Refused("invalid_input");
  String text=reason(why);
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT "+k.idColumn+" FROM "+k.table+" WHERE void_command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next()){if(!id.equals(r.getObject(1,UUID.class)))throw new Refused("command_id_reused");return true;}
   }
   try(PreparedStatement s=prepare(c,"SELECT recorded_by,voided_at FROM "+k.table+" WHERE "+k.idColumn+"=?",id);ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("not_found");
    if(r.getTimestamp(2)!=null)throw new Refused("already_voided");
    if(k!=Kind.SCHEDULE_ITEM&&!a.capabilities().contains(VOID)&&!a.actorId().equals(r.getObject(1,UUID.class)))throw new Refused("permission_denied");
   }
   if(exec(c,"UPDATE "+k.table+" SET voided_at=?,voided_by=?,void_reason=?,void_command_id=? WHERE "+k.idColumn+"=? AND voided_at IS NULL",now,a.actorId(),text,command,id)!=1)throw new Refused("already_voided");
   outbox(c,a,k,id,2,"chart.voided",command);
   return false;
  });
 }
 private static void putVoid(Map<String,Object> m,ResultSet r,int at) throws SQLException {
  Timestamp v=r.getTimestamp(at);
  m.put("voided",v!=null);
  if(v!=null){m.put("voidedAt",v.toInstant().toString());m.put("voidedBy",r.getString(at+1));m.put("voidReason",r.getString(at+2));}
 }
 private static final String VOID_COLS="voided_at,voided_by,void_reason";

 // ------------------------------------------------------------------ 1. fluid balance
 public Result recordFluid(TrustedAccessContext a,UUID encounter,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("patientId","direction","routeCode","volumeMl","occurredAt"),Set.of("note"));
  UUID patient=required(uuid(b,"patientId"));
  String direction=required(code(b,"direction",Set.of("INTAKE","OUTPUT")));
  String route=required(code(b,"routeCode",direction.equals("INTAKE")?INTAKE_ROUTES:OUTPUT_ROUTES));
  long ml=required(integer(b,"volumeMl",1,5000));
  var cols=new LinkedHashMap<String,Object>();
  cols.put("patient_id",patient);cols.put("encounter_id",encounter);cols.put("direction",direction);cols.put("route_code",route);cols.put("volume_ml",(int)ml);
  cols.put("occurred_at",chartedAt(b,"occurredAt",now));cols.put("note",text(b,"note",1,300));
  if(command==null)throw new Refused("invalid_input");
  requireInpatient(a,encounter,patient);
  return tx(c->{requirePatient(c,patient);return insert(c,a,Kind.FLUID,command,cols,now);});
 }
 /** The fluid chart of an encounter over [from,to) (at most {@link #MAX_WINDOW}): hour rows, running 24-hour totals and the entries. */
 public Map<String,Object> fluidBalance(TrustedAccessContext a,UUID encounter,Instant from,Instant to,Instant now){
  need(a,READ);
  Instant end=to==null?now:to,start=from==null?end.minus(ChartMath.DAY):from;
  if(encounter==null||!start.isBefore(end)||Duration.between(start,end).compareTo(MAX_WINDOW)>0)throw new Refused("invalid_input");
  return tx(c->{
   List<ChartMath.Fluid> live=new ArrayList<>();List<Map<String,Object>> entries=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT entry_id,patient_id,direction,route_code,volume_ml,occurred_at,note,recorded_by,recorded_at,"+VOID_COLS+
     " FROM chart_fluid_entries WHERE encounter_id=? AND occurred_at>=? AND occurred_at<? ORDER BY occurred_at,entry_id LIMIT 5000",encounter,start.minus(ChartMath.DAY),end);ResultSet r=s.executeQuery()){
    while(r.next()){
     Instant at=r.getTimestamp(6).toInstant();boolean voided=r.getTimestamp(10)!=null;
     if(!voided)live.add(new ChartMath.Fluid(at,r.getString(3),r.getInt(5)));
     if(at.isBefore(start))continue;
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("entryId",r.getString(1));m.put("patientId",r.getString(2));m.put("direction",r.getString(3));m.put("routeCode",r.getString(4));m.put("volumeMl",(long)r.getInt(5));
     m.put("occurredAt",at.toString());m.put("note",r.getString(7));m.put("recordedBy",r.getString(8));m.put("recordedAt",iso(r.getTimestamp(9)));putVoid(m,r,10);
     entries.add(m);
    }
   }
   Map<String,Object> out=ChartMath.fluidChart(live,start,end);
   out.put("encounterId",encounter.toString());out.put("entries",entries);
   out.put("note","Arithmetic totals of recorded volumes only; voided entries are listed but not counted. No limit or alert is applied.");
   return out;
  });
 }

 // ------------------------------------------------------------------ 2. wound care
 public Result recordWound(TrustedAccessContext a,UUID patient,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("site","woundType"),Set.of("onsetOn","note"));
  var cols=new LinkedHashMap<String,Object>();
  cols.put("patient_id",patient);cols.put("site",required(text(b,"site",2,120)));cols.put("wound_type",required(code(b,"woundType",WOUND_TYPES)));
  LocalDate onset=date(b,"onsetOn");
  if(onset!=null&&(onset.isAfter(LocalDate.ofInstant(now,ZoneOffset.UTC).plusDays(1))||onset.getYear()<1900))throw new Refused("invalid_input");
  cols.put("onset_on",onset);cols.put("note",text(b,"note",1,300));
  if(command==null)throw new Refused("invalid_input");
  return tx(c->{requirePatient(c,patient);return insert(c,a,Kind.WOUND,command,cols,now);});
 }
 public Result assessWound(TrustedAccessContext a,UUID wound,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("assessedAt"),Set.of("lengthMm","widthMm","depthMm","exudate","tissueType","dressing","nextDressingDue","photoRef","note"));
  var cols=new LinkedHashMap<String,Object>();
  cols.put("wound_id",wound);cols.put("patient_id",null);
  cols.put("assessed_at",chartedAt(b,"assessedAt",now));
  Long l=integer(b,"lengthMm",0,2000),w=integer(b,"widthMm",0,2000),d=integer(b,"depthMm",0,500);
  cols.put("length_mm",l==null?null:l.intValue());cols.put("width_mm",w==null?null:w.intValue());cols.put("depth_mm",d==null?null:d.intValue());
  cols.put("exudate",code(b,"exudate",EXUDATE));cols.put("tissue_type",code(b,"tissueType",TISSUE));cols.put("dressing",text(b,"dressing",1,200));
  Instant due=instant(b,"nextDressingDue");
  if(due!=null&&(due.isBefore(now.minus(SKEW))||due.isAfter(now.plus(Duration.ofDays(60)))))throw new Refused("invalid_input");
  cols.put("next_dressing_due",due);cols.put("photo_ref",uuid(b,"photoRef"));cols.put("note",text(b,"note",1,300));
  if(cols.get("length_mm")==null&&cols.get("width_mm")==null&&cols.get("depth_mm")==null&&cols.get("exudate")==null&&cols.get("tissue_type")==null&&cols.get("dressing")==null)throw new Refused("invalid_input");
  if(command==null||wound==null)throw new Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT patient_id,voided_at FROM chart_wounds WHERE wound_id=?",wound);ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("not_found");
    if(r.getTimestamp(2)!=null)throw new Refused("record_voided");
    cols.put("patient_id",r.getObject(1,UUID.class));
   }
   return insert(c,a,Kind.WOUND_ASSESSMENT,command,cols,now);
  });
 }
 /** Every wound of the patient with its assessments, newest assessment first; voided records are listed and marked. */
 public Map<String,Object> wounds(TrustedAccessContext a,UUID patient){
  need(a,READ);
  return tx(c->{
   if(!patientVisible(c,patient))throw new Refused("not_found");
   Map<String,Map<String,Object>> byId=new LinkedHashMap<>();
   try(PreparedStatement s=prepare(c,"SELECT wound_id,site,wound_type,onset_on,note,recorded_by,recorded_at,"+VOID_COLS+" FROM chart_wounds WHERE patient_id=? ORDER BY recorded_at,wound_id LIMIT 200",patient);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("woundId",r.getString(1));m.put("site",r.getString(2));m.put("woundType",r.getString(3));m.put("onsetOn",r.getString(4));m.put("note",r.getString(5));
     m.put("recordedBy",r.getString(6));m.put("recordedAt",iso(r.getTimestamp(7)));putVoid(m,r,8);m.put("assessments",new ArrayList<Map<String,Object>>());
     byId.put(r.getString(1),m);
    }
   }
   try(PreparedStatement s=prepare(c,"SELECT wound_id,assessment_id,assessed_at,length_mm,width_mm,depth_mm,exudate,tissue_type,dressing,next_dressing_due,photo_ref,note,recorded_by,recorded_at,"+VOID_COLS+
     " FROM chart_wound_assessments WHERE patient_id=? ORDER BY assessed_at DESC,assessment_id LIMIT 2000",patient);ResultSet r=s.executeQuery()){
    while(r.next()){
     var w=byId.get(r.getString(1));if(w==null)continue;
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("assessmentId",r.getString(2));m.put("assessedAt",iso(r.getTimestamp(3)));
     m.put("lengthMm",intOrNull(r,4));m.put("widthMm",intOrNull(r,5));m.put("depthMm",intOrNull(r,6));
     m.put("exudate",r.getString(7));m.put("tissueType",r.getString(8));m.put("dressing",r.getString(9));m.put("nextDressingDue",iso(r.getTimestamp(10)));
     m.put("photoRef",r.getString(11));m.put("note",r.getString(12));m.put("recordedBy",r.getString(13));m.put("recordedAt",iso(r.getTimestamp(14)));putVoid(m,r,15);
     @SuppressWarnings("unchecked") var list=(List<Map<String,Object>>)w.get("assessments");list.add(m);
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("patientId",patient.toString());out.put("wounds",new ArrayList<>(byId.values()));
   return out;
  });
 }
 private static Long intOrNull(ResultSet r,int i) throws SQLException {long v=r.getLong(i);return r.wasNull()?null:v;}
 private static BigDecimal decOrNull(ResultSet r,int i) throws SQLException {return r.getBigDecimal(i);}

 // ------------------------------------------------------------------ 3. growth
 public Result recordGrowth(TrustedAccessContext a,UUID patient,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("measuredAt"),Set.of("weightKg","lengthCm","lengthPosition","headCircumferenceCm","muacCm","note"));
  var cols=new LinkedHashMap<String,Object>();
  cols.put("patient_id",patient);cols.put("measured_at",chartedAt(b,"measuredAt",now));
  cols.put("weight_kg",decimal(b,"weightKg","0.2","250",3));cols.put("length_cm",decimal(b,"lengthCm","15","250",1));
  cols.put("length_position",code(b,"lengthPosition",POSITION));cols.put("head_circumference_cm",decimal(b,"headCircumferenceCm","15","80",1));
  cols.put("muac_cm",decimal(b,"muacCm","5","60",1));cols.put("note",text(b,"note",1,300));
  if(cols.get("weight_kg")==null&&cols.get("length_cm")==null&&cols.get("head_circumference_cm")==null&&cols.get("muac_cm")==null)throw new Refused("invalid_input");
  if(cols.get("length_position")!=null&&cols.get("length_cm")==null)throw new Refused("invalid_input");
  if(command==null)throw new Refused("invalid_input");
  return tx(c->{requirePatient(c,patient);return insert(c,a,Kind.GROWTH,command,cols,now);});
 }
 public Map<String,Object> growth(TrustedAccessContext a,UUID patient){
  need(a,READ);
  return tx(c->{
   if(!patientVisible(c,patient))throw new Refused("not_found");
   List<Map<String,Object>> rows=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT measurement_id,measured_at,weight_kg,length_cm,length_position,head_circumference_cm,muac_cm,note,recorded_by,recorded_at,"+VOID_COLS+
     " FROM chart_growth_measurements WHERE patient_id=? ORDER BY measured_at,measurement_id LIMIT 2000",patient);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("measurementId",r.getString(1));m.put("measuredAt",iso(r.getTimestamp(2)));m.put("weightKg",decOrNull(r,3));m.put("lengthCm",decOrNull(r,4));
     m.put("lengthPosition",r.getString(5));m.put("headCircumferenceCm",decOrNull(r,6));m.put("muacCm",decOrNull(r,7));m.put("note",r.getString(8));
     m.put("recordedBy",r.getString(9));m.put("recordedAt",iso(r.getTimestamp(10)));putVoid(m,r,11);
     rows.add(m);
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("patientId",patient.toString());out.put("measurements",rows);
   out.put("zScores","NOT_AVAILABLE");
   out.put("note","Raw measurements only. No WHO growth reference table is installed, so no z-score or centile is computed.");
   return out;
  });
 }

 // ------------------------------------------------------------------ 4. immunisation
 public Result recordDose(TrustedAccessContext a,UUID patient,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("vaccineCode","doseNumber","administeredOn","lotNumber","siteCode","routeCode","adverseEventNoted"),Set.of("vaccineDisplay","givenBy","adverseEventNote"));
  var cols=new LinkedHashMap<String,Object>();
  String vaccine=required(text(b,"vaccineCode",1,40));if(!VACCINE.matcher(vaccine).matches())throw new Refused("invalid_input");
  LocalDate on=required(date(b,"administeredOn"));
  if(on.isAfter(LocalDate.ofInstant(now,ZoneOffset.UTC).plusDays(1))||on.getYear()<1900)throw new Refused("invalid_input");
  boolean adverse=required(bool(b,"adverseEventNoted"));String adverseNote=text(b,"adverseEventNote",1,500);
  if(adverseNote!=null&&!adverse)throw new Refused("invalid_input");
  UUID givenBy=uuid(b,"givenBy");
  cols.put("patient_id",patient);cols.put("vaccine_code",vaccine);cols.put("vaccine_display",text(b,"vaccineDisplay",1,120));
  cols.put("dose_number",required(integer(b,"doseNumber",1,20)).intValue());cols.put("administered_on",on);cols.put("lot_number",required(text(b,"lotNumber",1,40)));
  cols.put("site_code",required(code(b,"siteCode",SITES)));cols.put("route_code",required(code(b,"routeCode",ROUTES)));
  cols.put("given_by",givenBy==null?a.actorId():givenBy);cols.put("adverse_event_noted",adverse);cols.put("adverse_event_note",adverseNote);
  if(command==null)throw new Refused("invalid_input");
  return tx(c->{requirePatient(c,patient);return insert(c,a,Kind.IMMUNISATION,command,cols,now);});
 }
 /** The facility's immunisation schedule (empty until the hospital records one). */
 public List<Map<String,Object>> schedule(TrustedAccessContext a){
  need(a,READ);
  return tx(ClinicalChartsJdbc::activeSchedule);
 }
 private static List<Map<String,Object>> activeSchedule(Connection c) throws SQLException {
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=prepare(c,"SELECT item_id,vaccine_code,vaccine_display,dose_number,due_age_days,overdue_after_days,recorded_by,recorded_at FROM immunisation_schedule_items WHERE voided_at IS NULL ORDER BY due_age_days,vaccine_code,dose_number LIMIT 500");ResultSet r=s.executeQuery()){
   while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("itemId",r.getString(1));m.put("vaccineCode",r.getString(2));m.put("vaccineDisplay",r.getString(3));m.put("doseNumber",(long)r.getInt(4));
    m.put("dueAgeDays",(long)r.getInt(5));m.put("overdueAfterDays",(long)r.getInt(6));m.put("recordedBy",r.getString(7));m.put("recordedAt",iso(r.getTimestamp(8)));
    out.add(m);
   }
  }
  return out;
 }
 public Result addScheduleItem(TrustedAccessContext a,UUID command,Map<String,Object> b,Instant now){
  need(a,SCHEDULE);
  allow(b,Set.of("vaccineCode","vaccineDisplay","doseNumber","dueAgeDays"),Set.of("overdueAfterDays"));
  String vaccine=required(text(b,"vaccineCode",1,40));if(!VACCINE.matcher(vaccine).matches())throw new Refused("invalid_input");
  var cols=new LinkedHashMap<String,Object>();
  cols.put("vaccine_code",vaccine);cols.put("vaccine_display",required(text(b,"vaccineDisplay",1,120)));cols.put("dose_number",required(integer(b,"doseNumber",1,20)).intValue());
  cols.put("due_age_days",required(integer(b,"dueAgeDays",0,36500)).intValue());
  Long over=integer(b,"overdueAfterDays",0,3650);cols.put("overdue_after_days",over==null?0:over.intValue());
  if(command==null)throw new Refused("invalid_input");
  return tx(c->insert(c,a,Kind.SCHEDULE_ITEM,command,cols,now));
 }
 /**
  * The patient's recorded doses and, ONLY when the facility has a schedule and the date of birth is known, the scheduled doses not yet
  * given with their due date: UPCOMING, DUE (from the due date) or OVERDUE (after the item's own overdue days, default 0). Dates are UTC.
  */
 public Map<String,Object> immunisations(TrustedAccessContext a,UUID patient,Instant now){
  need(a,READ);
  return tx(c->{
   if(!patientVisible(c,patient))throw new Refused("not_found");
   List<Map<String,Object>> doses=new ArrayList<>();Set<String> given=new HashSet<>();
   try(PreparedStatement s=prepare(c,"SELECT dose_id,vaccine_code,vaccine_display,dose_number,administered_on,lot_number,site_code,route_code,given_by,adverse_event_noted,adverse_event_note,recorded_by,recorded_at,"+VOID_COLS+
     " FROM chart_immunisations WHERE patient_id=? ORDER BY administered_on,vaccine_code,dose_number LIMIT 1000",patient);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("doseId",r.getString(1));m.put("vaccineCode",r.getString(2));m.put("vaccineDisplay",r.getString(3));m.put("doseNumber",(long)r.getInt(4));
     m.put("administeredOn",r.getString(5));m.put("lotNumber",r.getString(6));m.put("siteCode",r.getString(7));m.put("routeCode",r.getString(8));m.put("givenBy",r.getString(9));
     m.put("adverseEventNoted",r.getBoolean(10));m.put("adverseEventNote",r.getString(11));m.put("recordedBy",r.getString(12));m.put("recordedAt",iso(r.getTimestamp(13)));putVoid(m,r,14);
     if(r.getTimestamp(14)==null)given.add(r.getString(2)+"#"+r.getInt(4));
     doses.add(m);
    }
   }
   List<Map<String,Object>> schedule=activeSchedule(c);
   LocalDate dob=null;
   try(PreparedStatement s=prepare(c,"SELECT date_of_birth FROM patient_registration_demographics WHERE patient_id=?",patient);ResultSet r=s.executeQuery()){
    if(r.next())dob=r.getObject(1,LocalDate.class);
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("patientId",patient.toString());out.put("doses",doses);
   out.put("scheduleConfigured",!schedule.isEmpty());out.put("dateOfBirthKnown",dob!=null);
   List<Map<String,Object>> due=new ArrayList<>();
   if(!schedule.isEmpty()&&dob!=null){
    LocalDate today=LocalDate.ofInstant(now,ZoneOffset.UTC);
    for(var item:schedule){
     if(given.contains(item.get("vaccineCode")+"#"+item.get("doseNumber")))continue;
     LocalDate dueOn=dob.plusDays((Long)item.get("dueAgeDays"));
     String status=today.isBefore(dueOn)?"UPCOMING":today.isAfter(dueOn.plusDays((Long)item.get("overdueAfterDays")))?"OVERDUE":"DUE";
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("itemId",item.get("itemId"));m.put("vaccineCode",item.get("vaccineCode"));m.put("vaccineDisplay",item.get("vaccineDisplay"));m.put("doseNumber",item.get("doseNumber"));
     m.put("dueOn",dueOn.toString());m.put("status",status);
     due.add(m);
    }
   }
   out.put("outstanding",due);
   return out;
  });
 }

 // ------------------------------------------------------------------ 5. labour
 public Result openLabour(TrustedAccessContext a,UUID encounter,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("patientId"),Set.of());
  UUID patient=required(uuid(b,"patientId"));
  if(command==null)throw new Refused("invalid_input");
  var cols=new LinkedHashMap<String,Object>();cols.put("patient_id",patient);cols.put("encounter_id",encounter);
  requireInpatient(a,encounter,patient);
  return tx(c->{requirePatient(c,patient);return insert(c,a,Kind.LABOUR,command,cols,now);});
 }
 private static UUID openLabourPatient(Connection c,UUID labour) throws SQLException {
  try(PreparedStatement s=prepare(c,"SELECT patient_id,voided_at FROM chart_labour_episodes WHERE labour_id=?",labour);ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("not_found");
   if(r.getTimestamp(2)!=null)throw new Refused("record_voided");
   return r.getObject(1,UUID.class);
  }
 }
 public Result recordPartograph(TrustedAccessContext a,UUID labour,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("observedAt"),Set.of("cervixCm","descentFifths","contractionsPer10Min","contractionSeconds","fetalHeartRate","liquor","moulding","maternalPulse",
   "systolicBp","diastolicBp","temperatureC","oxytocinUnitsPerLitre","oxytocinDropsPerMin","drugsGiven","note"));
  var cols=new LinkedHashMap<String,Object>();
  cols.put("labour_id",labour);cols.put("patient_id",null);cols.put("observed_at",chartedAt(b,"observedAt",now));
  cols.put("cervix_cm",small(integer(b,"cervixCm",0,10)));cols.put("descent_fifths",small(integer(b,"descentFifths",0,5)));
  cols.put("contractions_per_10_min",small(integer(b,"contractionsPer10Min",0,10)));cols.put("contraction_seconds",small(integer(b,"contractionSeconds",0,300)));
  cols.put("fetal_heart_rate",small(integer(b,"fetalHeartRate",0,300)));cols.put("liquor",code(b,"liquor",LIQUOR));cols.put("moulding",code(b,"moulding",MOULDING));
  cols.put("maternal_pulse",small(integer(b,"maternalPulse",0,300)));cols.put("systolic_bp",small(integer(b,"systolicBp",0,300)));cols.put("diastolic_bp",small(integer(b,"diastolicBp",0,250)));
  cols.put("temperature_c",decimal(b,"temperatureC","25","45",1));cols.put("oxytocin_units_per_litre",decimal(b,"oxytocinUnitsPerLitre","0","100",1));
  cols.put("oxytocin_drops_per_min",small(integer(b,"oxytocinDropsPerMin",0,200)));cols.put("drugs_given",text(b,"drugsGiven",1,300));cols.put("note",text(b,"note",1,300));
  boolean any=false;for(var e:cols.entrySet())if(!Set.of("labour_id","patient_id","observed_at","note").contains(e.getKey())&&e.getValue()!=null)any=true;
  if(!any)throw new Refused("invalid_input");
  if((cols.get("systolic_bp")==null)!=(cols.get("diastolic_bp")==null))throw new Refused("invalid_input");
  if(cols.get("contraction_seconds")!=null&&cols.get("contractions_per_10_min")==null)throw new Refused("invalid_input");
  if(command==null||labour==null)throw new Refused("invalid_input");
  return tx(c->{cols.put("patient_id",openLabourPatient(c,labour));return insert(c,a,Kind.PARTOGRAPH,command,cols,now);});
 }
 private static Integer small(Long v){return v==null?null:v.intValue();}
 public Result recordDelivery(TrustedAccessContext a,UUID labour,UUID command,Map<String,Object> b,Instant now){
  need(a,RECORD);
  allow(b,Set.of("bornAt","modeCode","outcome","sex","attendantId"),Set.of("babyNumber","birthWeightG","apgar1","apgar5","apgar10","placentaComplete","bloodLossMl","perineum","note"));
  var cols=new LinkedHashMap<String,Object>();
  Long baby=integer(b,"babyNumber",1,8);
  cols.put("labour_id",labour);cols.put("patient_id",null);cols.put("baby_number",baby==null?1:baby.intValue());
  cols.put("born_at",chartedAt(b,"bornAt",now));cols.put("mode_code",required(code(b,"modeCode",MODES)));cols.put("outcome",required(code(b,"outcome",OUTCOMES)));
  cols.put("sex",required(code(b,"sex",SEXES)));cols.put("birth_weight_g",small(integer(b,"birthWeightG",100,7000)));
  cols.put("apgar_1",small(integer(b,"apgar1",0,10)));cols.put("apgar_5",small(integer(b,"apgar5",0,10)));cols.put("apgar_10",small(integer(b,"apgar10",0,10)));
  cols.put("placenta_complete",bool(b,"placentaComplete"));cols.put("blood_loss_ml",small(integer(b,"bloodLossMl",0,10000)));
  cols.put("perineum",code(b,"perineum",PERINEUM));cols.put("attendant_id",required(uuid(b,"attendantId")));cols.put("note",text(b,"note",1,300));
  if(command==null||labour==null)throw new Refused("invalid_input");
  return tx(c->{cols.put("patient_id",openLabourPatient(c,labour));return insert(c,a,Kind.DELIVERY,command,cols,now);});
 }
 public List<Map<String,Object>> labours(TrustedAccessContext a,UUID encounter){
  need(a,READ);
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT labour_id,patient_id,encounter_id,recorded_by,recorded_at,"+VOID_COLS+" FROM chart_labour_episodes WHERE encounter_id=? ORDER BY recorded_at,labour_id LIMIT 50",encounter);ResultSet r=s.executeQuery()){
    while(r.next())out.add(labourRow(r));
   }
   return out;
  });
 }
 private static Map<String,Object> labourRow(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("labourId",r.getString(1));m.put("patientId",r.getString(2));m.put("encounterId",r.getString(3));m.put("recordedBy",r.getString(4));m.put("recordedAt",iso(r.getTimestamp(5)));putVoid(m,r,6);
  return m;
 }
 /** One labour: the partograph series, the display-only alert and action lines, and the deliveries. */
 public Map<String,Object> labour(TrustedAccessContext a,UUID labour){
  need(a,READ);
  return tx(c->{
   Map<String,Object> out;
   try(PreparedStatement s=prepare(c,"SELECT labour_id,patient_id,encounter_id,recorded_by,recorded_at,"+VOID_COLS+" FROM chart_labour_episodes WHERE labour_id=?",labour);ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("not_found");
    out=labourRow(r);
   }
   List<Map<String,Object>> obs=new ArrayList<>();List<ChartMath.Dilatation> dil=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT observation_id,observed_at,cervix_cm,descent_fifths,contractions_per_10_min,contraction_seconds,fetal_heart_rate,liquor,moulding,maternal_pulse,systolic_bp,diastolic_bp,"+
     "temperature_c,oxytocin_units_per_litre,oxytocin_drops_per_min,drugs_given,note,recorded_by,recorded_at,"+VOID_COLS+" FROM chart_partograph_observations WHERE labour_id=? ORDER BY observed_at,observation_id LIMIT 2000",labour);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     Instant at=r.getTimestamp(2).toInstant();
     m.put("observationId",r.getString(1));m.put("observedAt",at.toString());
     Long cervix=intOrNull(r,3);
     m.put("cervixCm",cervix);m.put("descentFifths",intOrNull(r,4));m.put("contractionsPer10Min",intOrNull(r,5));m.put("contractionSeconds",intOrNull(r,6));
     m.put("fetalHeartRate",intOrNull(r,7));m.put("liquor",r.getString(8));m.put("moulding",r.getString(9));m.put("maternalPulse",intOrNull(r,10));
     m.put("systolicBp",intOrNull(r,11));m.put("diastolicBp",intOrNull(r,12));m.put("temperatureC",decOrNull(r,13));m.put("oxytocinUnitsPerLitre",decOrNull(r,14));
     m.put("oxytocinDropsPerMin",intOrNull(r,15));m.put("drugsGiven",r.getString(16));m.put("note",r.getString(17));m.put("recordedBy",r.getString(18));m.put("recordedAt",iso(r.getTimestamp(19)));
     putVoid(m,r,20);
     if(cervix!=null&&r.getTimestamp(20)==null)dil.add(new ChartMath.Dilatation(at,cervix.intValue()));
     obs.add(m);
    }
   }
   List<Map<String,Object>> births=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT delivery_id,baby_number,born_at,mode_code,outcome,sex,birth_weight_g,apgar_1,apgar_5,apgar_10,placenta_complete,blood_loss_ml,perineum,attendant_id,note,recorded_by,recorded_at,"+VOID_COLS+
     " FROM chart_deliveries WHERE labour_id=? ORDER BY baby_number,recorded_at LIMIT 50",labour);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("deliveryId",r.getString(1));m.put("babyNumber",intOrNull(r,2));m.put("bornAt",iso(r.getTimestamp(3)));m.put("modeCode",r.getString(4));m.put("outcome",r.getString(5));
     m.put("sex",r.getString(6));m.put("birthWeightG",intOrNull(r,7));m.put("apgar1",intOrNull(r,8));m.put("apgar5",intOrNull(r,9));m.put("apgar10",intOrNull(r,10));
     boolean pc=r.getBoolean(11);m.put("placentaComplete",r.wasNull()?null:pc);
     m.put("bloodLossMl",intOrNull(r,12));m.put("perineum",r.getString(13));m.put("attendantId",r.getString(14));m.put("note",r.getString(15));
     m.put("recordedBy",r.getString(16));m.put("recordedAt",iso(r.getTimestamp(17)));putVoid(m,r,18);
     births.add(m);
    }
   }
   out.put("observations",obs);
   out.put("partographLines",ChartMath.partographLines(dil));
   out.put("deliveries",births);
   return out;
  });
 }
}
