package org.medicuria.persistence;

import java.sql.*;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * Restricted records (V1332). The privacy officer marks a patient's record; whoever then opens a part of it is asked for a reason, which holds for the hours the
 * hospital chose. A record without a mark is read exactly as before, and nobody is ever refused: a caller that cannot show the question (another service, the phone
 * app, a list of several patients) gets the reading, and the opening is written down as one where no reason was asked.
 *
 * <p>The check stands in {@link RecordReadAudit}, which every part of a record passes when it is read, in the transaction of the read.
 */
public final class RestrictedRecords {
 private RestrictedRecords(){}
 /** Marks a record, takes a mark away and reads who opened a marked record. Held by the privacy officer. */
 public static final String MARK="record:restrict";
 /** Changes the two settings: the same right as the hospital's other clinical rules. */
 public static final String SETTINGS=org.medicuria.workflowrules.WorkflowRules.CHANGE;
 /** Request header with which a front end says it can show the question (value "ask"). It is set by the web server, never copied from a browser. */
 public static final String HEADER="X-Record-Reason";
 public static final int DEFAULT_HOURS=12,LIST=200;
 private static final Pattern CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");

 public static final class Refused extends RuntimeException {
  private final String code;
  Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Settings(int version,boolean askReason,int reasonHours){}
 public record Marked(int version,boolean restricted,boolean replayed){}

 /** Whether the request on this thread can be answered with the question. Set per request by the servlet, cleared when the request ends. */
 private static final ThreadLocal<Boolean> ASKS=new ThreadLocal<>();
 /** @param method only a reading (GET) is ever answered with the question; a command that reads the record on its way is not */
 public static void request(String method,String header){if("GET".equals(method)&&"ask".equals(header))ASKS.set(Boolean.TRUE);else ASKS.remove();}
 public static void requestEnded(){ASKS.remove();}
 /** Reads for a list of several patients: the list is given, and a marked record in it is written down as opened without a reason. */
 public static <T> T withoutAsking(java.util.function.Supplier<T> read){
  Boolean before=ASKS.get();ASKS.remove();
  try{return read.get();}finally{if(before!=null)ASKS.set(before);}
 }

 /** In the transaction of the read, on a connection bound to the caller's tenant, facility and person. */
 static void opened(Connection c,TrustedAccessContext a,UUID patient)throws SQLException{
  if(!marked(c,a,patient))return;
  Settings s=settings(c,a);
  if(!s.askReason()||reasonHolds(c,a,patient,s.reasonHours()))return;
  if(Boolean.TRUE.equals(ASKS.get()))throw new RecordReasonRequired(patient);
  // One line an hour for each person and patient: a screen that reads again every minute must not fill the list. The reading itself is in clinical_read_audit, which the central log gets.
  try(PreparedStatement q=c.prepareStatement("INSERT INTO restricted_record_openings(tenant_id,facility_id,opening_id,patient_id,actor_id) SELECT ?,?,?,?,? WHERE NOT EXISTS"
    +" (SELECT 1 FROM restricted_record_openings o WHERE o.tenant_id=? AND o.facility_id=? AND o.actor_id=? AND o.patient_id=? AND o.opened_at>transaction_timestamp()-interval '1 hour')")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,UUID.randomUUID());q.setObject(4,patient);q.setObject(5,a.actorId());
   q.setObject(6,a.tenantId());q.setObject(7,a.facilityId());q.setObject(8,a.actorId());q.setObject(9,patient);q.executeUpdate();
  }
 }
 /** The latest mark of the record, or of a record merged into it (V1236), says restricted. */
 private static boolean marked(Connection c,TrustedAccessContext a,UUID patient)throws SQLException{
  try(PreparedStatement q=c.prepareStatement("SELECT EXISTS (SELECT 1 FROM restricted_record_marks m WHERE m.tenant_id=? AND m.facility_id=? AND m.patient_id IN (SELECT patient_chart_records(?)) AND m.restricted"
    +" AND NOT EXISTS (SELECT 1 FROM restricted_record_marks n WHERE n.tenant_id=m.tenant_id AND n.facility_id=m.facility_id AND n.patient_id=m.patient_id AND n.version>m.version))")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,patient);
   try(ResultSet r=q.executeQuery()){r.next();return r.getBoolean(1);}
  }
 }
 private static boolean reasonHolds(Connection c,TrustedAccessContext a,UUID patient,int hours)throws SQLException{
  try(PreparedStatement q=c.prepareStatement("SELECT EXISTS (SELECT 1 FROM restricted_record_openings WHERE tenant_id=? AND facility_id=? AND actor_id=? AND patient_id=? AND reason_code IS NOT NULL"
    +" AND opened_at>transaction_timestamp()-make_interval(hours=>?))")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,a.actorId());q.setObject(4,patient);q.setInt(5,hours);
   try(ResultSet r=q.executeQuery()){r.next();return r.getBoolean(1);}
  }
 }

 /** The hospital's rule in force, or the installation default with version 0. */
 public static Settings settings(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement q=c.prepareStatement("SELECT version,ask_reason,reason_hours FROM restricted_record_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());
   try(ResultSet r=q.executeQuery()){return r.next()?new Settings(r.getInt(1),r.getBoolean(2),r.getInt(3)):new Settings(0,true,DEFAULT_HOURS);}
  }
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static String note(String note){
  String n=note==null||note.isBlank()?null:note.strip();
  if(n!=null&&n.length()>300)throw new Refused("invalid_request");
  return n;
 }
 private static void lock(Connection c,TrustedAccessContext a,Object of)throws SQLException{
  try(PreparedStatement q=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   q.setQueryTimeout(5);q.setString(1,"restricted-records|"+a.tenantId()+"|"+a.facilityId()+"|"+of);q.executeQuery().close();
  }
 }

 /** Null leaves a value as it is. {@code seen} is the version on the administrator's screen, or null for "on top of what is in force". */
 public static Settings change(Connection c,TrustedAccessContext a,UUID command,Long seen,Boolean ask,Integer hours,String reasonCode)throws SQLException{
  need(a,SETTINGS);
  if(command==null||(ask==null&&hours==null)||(hours!=null&&(hours<1||hours>168))||reasonCode==null||!CODE.matcher(reasonCode).matches())throw new Refused("invalid_request");
  lock(c,a,"settings");
  try(PreparedStatement q=c.prepareStatement("SELECT version,ask_reason,reason_hours,changed_by FROM restricted_record_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,command);
   try(ResultSet r=q.executeQuery()){if(r.next()){
    if(!a.actorId().equals(r.getObject(4,UUID.class))||(ask!=null&&ask!=r.getBoolean(2))||(hours!=null&&hours!=r.getInt(3)))throw new Refused("command_id_reused");
    return new Settings(r.getInt(1),r.getBoolean(2),r.getInt(3));
   }}
  }
  Settings now=settings(c,a);
  if(seen!=null&&seen!=now.version())throw new Refused("stale_revision");
  Settings next=new Settings(now.version()+1,ask==null?now.askReason():ask,hours==null?now.reasonHours():hours);
  try(PreparedStatement q=c.prepareStatement("INSERT INTO restricted_record_settings(tenant_id,facility_id,version,command_id,ask_reason,reason_hours,reason_code,changed_by) VALUES(?,?,?,?,?,?,?,?)")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setInt(3,next.version());q.setObject(4,command);q.setBoolean(5,next.askReason());
   q.setInt(6,next.reasonHours());q.setString(7,reasonCode);q.setObject(8,a.actorId());q.executeUpdate();
  }
  SafetyAudit.record(c,a,null,"M32","restricted_record.settings",command,"STAFF-JOB-RIGHT","OK",null);
  return next;
 }

 /** Sets or takes away the mark. The same command answers again; asking for the state that already stands is refused, so two officers do not write twice. */
 public static Marked mark(Connection c,TrustedAccessContext a,UUID command,UUID patient,boolean restricted,String reasonCode,String note)throws SQLException{
  need(a,MARK);String n=note(note);
  if(command==null||reasonCode==null||!CODE.matcher(reasonCode).matches())throw new Refused("invalid_request");
  lock(c,a,patient);
  try(PreparedStatement q=c.prepareStatement("SELECT patient_id,version,restricted,reason_code,set_by,note FROM restricted_record_marks WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,command);
   try(ResultSet r=q.executeQuery()){if(r.next()){
    if(!patient.equals(r.getObject(1,UUID.class))||restricted!=r.getBoolean(3)||!reasonCode.equals(r.getString(4))||!a.actorId().equals(r.getObject(5,UUID.class))||!Objects.equals(n,r.getString(6)))throw new Refused("command_id_reused");
    return new Marked(r.getInt(2),restricted,true);
   }}
  }
  int last=0;boolean inForce=false;
  try(PreparedStatement q=c.prepareStatement("SELECT version,restricted FROM restricted_record_marks WHERE tenant_id=? AND facility_id=? AND patient_id=? ORDER BY version DESC LIMIT 1")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,patient);
   try(ResultSet r=q.executeQuery()){if(r.next()){last=r.getInt(1);inForce=r.getBoolean(2);}}
  }
  if(inForce==restricted)throw new Refused(restricted?"already_restricted":"not_restricted");
  try(PreparedStatement q=c.prepareStatement("INSERT INTO restricted_record_marks(tenant_id,facility_id,patient_id,version,command_id,restricted,reason_code,note,set_by) VALUES(?,?,?,?,?,?,?,?,?)")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,patient);q.setInt(4,last+1);q.setObject(5,command);q.setBoolean(6,restricted);
   q.setString(7,reasonCode);q.setString(8,n);q.setObject(9,a.actorId());q.executeUpdate();
  }catch(SQLException e){if("23503".equals(e.getSQLState()))throw new Refused("not_found");throw e;}
  SafetyAudit.record(c,a,patient,"M32",restricted?"restricted_record.mark":"restricted_record.unmark",command,"STAFF-JOB-RIGHT","OK",null);
  return new Marked(last+1,restricted,false);
 }

 /** Why this person opens the record. It opens nothing by itself: every reading still checks its own right and the patients of the person. False when no reason is needed. */
 public static boolean reason(Connection c,TrustedAccessContext a,UUID command,UUID patient,String reasonCode,String note)throws SQLException{
  String n=note(note);
  if(command==null||reasonCode==null||!CODE.matcher(reasonCode).matches())throw new Refused("invalid_request");
  if(!marked(c,a,patient))return false;
  try(PreparedStatement q=c.prepareStatement("INSERT INTO restricted_record_openings(tenant_id,facility_id,opening_id,patient_id,actor_id,reason_code,note) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,command);q.setObject(4,patient);q.setObject(5,a.actorId());q.setString(6,reasonCode);q.setString(7,n);
   if(q.executeUpdate()==1){SafetyAudit.record(c,a,patient,"M32","restricted_record.open_reason",command,"STAFF-JOB-RIGHT","OK",null);return true;}
  }
  try(PreparedStatement q=c.prepareStatement("SELECT 1 FROM restricted_record_openings WHERE tenant_id=? AND facility_id=? AND opening_id=? AND patient_id=? AND actor_id=? AND reason_code=? AND note IS NOT DISTINCT FROM ?")){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,command);q.setObject(4,patient);q.setObject(5,a.actorId());q.setString(6,reasonCode);q.setString(7,n);
   try(ResultSet r=q.executeQuery()){if(!r.next())throw new Refused("command_id_reused");}
  }
  return true;
 }

 /** The records in force, newest mark first, with the settings. */
 public static Map<String,Object> list(Connection c,TrustedAccessContext a)throws SQLException{
  need(a,MARK);
  var rows=new ArrayList<Object>();
  try(PreparedStatement q=c.prepareStatement("SELECT m.patient_id,m.version,m.reason_code,m.note,m.set_by,m.set_at,(SELECT count(*) FROM restricted_record_openings o WHERE o.tenant_id=m.tenant_id AND o.facility_id=m.facility_id AND o.patient_id=m.patient_id)"
    +" FROM restricted_record_marks m WHERE m.tenant_id=? AND m.facility_id=? AND m.restricted AND NOT EXISTS (SELECT 1 FROM restricted_record_marks n WHERE n.tenant_id=m.tenant_id AND n.facility_id=m.facility_id AND n.patient_id=m.patient_id AND n.version>m.version)"
    +" ORDER BY m.set_at DESC,m.patient_id LIMIT "+LIST)){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());
   try(ResultSet r=q.executeQuery()){while(r.next()){
    var m=new LinkedHashMap<String,Object>();
    m.put("patientId",r.getObject(1,UUID.class).toString());m.put("version",r.getInt(2));m.put("reasonCode",r.getString(3));m.put("note",r.getString(4));
    m.put("setBy",r.getObject(5,UUID.class).toString());m.put("setAt",r.getTimestamp(6).toInstant().toString());m.put("openings",r.getLong(7));rows.add(m);
   }}
  }
  var out=new LinkedHashMap<String,Object>(view(settings(c,a)));out.put("records",rows);out.put("listCap",LIST);
  return out;
 }
 /** Who opened the marked record, newest first. A line without a reason was given to a screen or service that cannot ask. */
 public static Map<String,Object> openings(Connection c,TrustedAccessContext a,UUID patient)throws SQLException{
  need(a,MARK);
  var rows=new ArrayList<Object>();
  try(PreparedStatement q=c.prepareStatement("SELECT opening_id,actor_id,reason_code,note,opened_at FROM restricted_record_openings WHERE tenant_id=? AND facility_id=? AND patient_id IN (SELECT patient_chart_records(?)) ORDER BY opened_at DESC,opening_id LIMIT "+LIST)){
   q.setQueryTimeout(5);q.setObject(1,a.tenantId());q.setObject(2,a.facilityId());q.setObject(3,patient);
   try(ResultSet r=q.executeQuery()){while(r.next()){
    var m=new LinkedHashMap<String,Object>();
    m.put("openingId",r.getObject(1,UUID.class).toString());m.put("actorId",r.getObject(2,UUID.class).toString());m.put("reasonCode",r.getString(3));m.put("note",r.getString(4));m.put("openedAt",r.getTimestamp(5).toInstant().toString());rows.add(m);
   }}
  }
  var out=new LinkedHashMap<String,Object>();out.put("patientId",patient.toString());out.put("openings",rows);out.put("listCap",LIST);
  return out;
 }
 public static Map<String,Object> settingsView(Connection c,TrustedAccessContext a)throws SQLException{
  if(!a.capabilities().contains(MARK))need(a,SETTINGS);
  return view(settings(c,a));
 }
 public static Map<String,Object> view(Settings s){
  var m=new LinkedHashMap<String,Object>();m.put("version",s.version());m.put("askReason",s.askReason());m.put("reasonHours",s.reasonHours());return m;
 }
}
