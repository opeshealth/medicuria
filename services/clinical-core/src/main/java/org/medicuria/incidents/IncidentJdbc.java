package org.medicuria.incidents;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.medicuria.nursing.NursingDb;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.nursing.NursingHttpHandler;
import org.medicuria.nursing.NursingJson;
import org.medicuria.nursing.NursingModuleGate;
import org.medicuria.security.TrustedAccessContext;

/**
 * Patient-safety incident reports (V514/R514), M10 GATED BUILD (Issue #71): the shared Incidents pages of the staff drawings.
 * A report is append-only: written once, never edited or deleted, audited on the M10 nursing audit chain and outboxed
 * (nursing_incident.reported) in the SAME transaction. Categories and harms are the closed vocabularies of the drawings.
 * The hospital's incident settings (review due hours; severities that alert the head of department at once) are versioned rows;
 * the version in force is stamped on each report and V514's guard recomputes the due time and the alert flag from it.
 * Capabilities: incident:report (write), incident:read (own list), incident:read_unit (facility list). The person an incident is assigned to
 * reads that incident and adds to it while it is theirs; closing it still needs incident:manage.
 * Tenant, facility and actor come only from the verified bearer; R514 scopes every row to them.
 */
public final class IncidentJdbc {
 /** Technical bound on device clock drift for occurredAt (not a hospital choice), as in the ward-round entries. */
 static final long CLOCK_DRIFT_SECONDS=120;

 public static final List<String> CATEGORIES=List.of("MEDICATION_ERROR","PATIENT_FALL","WRONG_PATIENT_OR_RECORD","NEEDLESTICK_INJURY","EQUIPMENT_FAILURE","MISSED_OR_DELAYED_CARE","VIOLENCE_OR_ABUSE","NEAR_MISS","PRIVACY_BREACH","OTHER"); // PRIVACY_BREACH: V1147
 public static final List<String> SEVERITIES=List.of("NO_HARM","MINOR","MODERATE","SEVERE","DEATH");
 private static final Map<String,String> CATEGORY_LABELS=Map.ofEntries(
  Map.entry("MEDICATION ERROR","MEDICATION_ERROR"),Map.entry("PATIENT FALL","PATIENT_FALL"),
  Map.entry("WRONG PATIENT OR RECORD","WRONG_PATIENT_OR_RECORD"),Map.entry("NEEDLESTICK INJURY","NEEDLESTICK_INJURY"),
  Map.entry("EQUIPMENT FAILURE","EQUIPMENT_FAILURE"),Map.entry("MISSED OR DELAYED CARE","MISSED_OR_DELAYED_CARE"),
  Map.entry("VIOLENCE OR ABUSE","VIOLENCE_OR_ABUSE"),Map.entry("NEAR MISS","NEAR_MISS"),Map.entry("PRIVACY BREACH","PRIVACY_BREACH"),Map.entry("PRIVACY","PRIVACY_BREACH"),Map.entry("OTHER","OTHER"));
 private static final Map<String,String> SEVERITY_LABELS=Map.ofEntries(
  Map.entry("NO HARM","NO_HARM"),Map.entry("MINOR","MINOR"),Map.entry("MODERATE","MODERATE"),
  Map.entry("SEVERE","SEVERE"),Map.entry("DEATH","DEATH"));

 /** A category code, or the drawing's display label; anything else is refused. */
 public static String category(String raw){
  if(raw==null)throw new Refused("invalid_category");
  String up=raw.strip().toUpperCase(Locale.ROOT);
  if(CATEGORIES.contains(up))return up;
  String byLabel=CATEGORY_LABELS.get(up);
  if(byLabel!=null)return byLabel;
  throw new Refused("invalid_category");
 }
 /** A harm level code, or the drawing's display label; anything else is refused. */
 public static String severity(String raw){
  if(raw==null)throw new Refused("invalid_severity");
  String up=raw.strip().toUpperCase(Locale.ROOT);
  if(SEVERITIES.contains(up))return up;
  String byLabel=SEVERITY_LABELS.get(up);
  if(byLabel!=null)return byLabel;
  throw new Refused("invalid_severity");
 }
 static String text(String s,int max,boolean required){
  if(s==null){if(required)throw new Refused("invalid_incident");return null;}
  String t=s.strip();
  if(t.isEmpty()||t.length()>max||t.chars().anyMatch(ch->ch<0x20||ch==0x7f))throw new Refused("invalid_incident");
  return t;
 }
 private static void lock(Connection c,String key) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,key);s.execute();}
 }

 public record ReportInput(String category,String severity,String description,String immediateAction,String place,
                           java.util.UUID unitId,java.util.UUID encounterId,java.util.UUID patientId,String patientRef,
                           Instant occurredAt,String witness,boolean hideReporter,String whyItHappened,Details details){
   public ReportInput(String category,String severity,String description,String immediateAction,String place,
                      java.util.UUID unitId,java.util.UUID encounterId,java.util.UUID patientId,String patientRef,
                      Instant occurredAt,String witness,boolean hideReporter,String whyItHappened){this(category,severity,description,immediateAction,place,unitId,encounterId,patientId,patientRef,occurredAt,witness,hideReporter,whyItHappened,null);}
   public ReportInput(String category,String severity,String description,String immediateAction,String place,
                      java.util.UUID unitId,java.util.UUID encounterId,java.util.UUID patientId,String patientRef,
                      Instant occurredAt,String witness,boolean hideReporter){this(category,severity,description,immediateAction,place,unitId,encounterId,patientId,patientRef,occurredAt,witness,hideReporter,null,null);}
  }
 /** The rest of the drawn report (V920): who was affected, the order of events, injury and vital signs after, who examined it,
  *  who was told, the factors and how it could be prevented. Every part is optional. */
 public record Details(String affectedPerson,String sequenceOfEvents,String injuryAfter,String vitalsAfter,String examinedBy,
                       String whoWasTold,String contributingFactors,String prevention){
  static final String[] KEYS={"affectedPerson","sequenceOfEvents","injuryAfter","vitalsAfter","examinedBy","whoWasTold","contributingFactors","prevention"};
  static final int[] MAX={200,2000,1000,500,200,300,1000,1000};
  String[] values(){return new String[]{affectedPerson,sequenceOfEvents,injuryAfter,vitalsAfter,examinedBy,whoWasTold,contributingFactors,prevention};}
 }
 public record Result(Map<String,Object> body,boolean replayed){}

 private final NursingHttpHandler.ScopedConnections connections;
 private final String authRef;
 public IncidentJdbc(NursingHttpHandler.ScopedConnections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);
  if(!NursingModuleGate.wellFormedRef(authorizationRef))throw new Refused("module_not_authorized");
  this.authRef=authorizationRef;
 }

 record Settings(long version,int reviewDueHours,List<String> immediateAlertSeverities){}
 /** m10.doctor.mayReportIncidents (V1207): whether this hospital lets doctors report incidents and read their own reports.
  *  Owner decision of 21 December 2026: the right is granted to the doctor's job, and an administrator may switch it off here.
  *  Default true (as drawn in 2-doctor.html). Read from the latest settings version; no row yet means the install default. */
 static boolean doctorMayReport(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT doctor_may_report_incidents FROM incident_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5); // row-level security limits the rows to the caller's own hospital and facility
   try(ResultSet r=s.executeQuery()){return !r.next()||r.getBoolean(1);}
  }
 }
 /** A doctor is told apart by the prescribing right; a person who also reads the whole hospital list (a head of department or
  *  incident officer) is not stopped by this setting. When the setting is off, the doctor is refused with a clear code, even
  *  though the job still holds incident:report and incident:read. */
 static void refuseDoctorWhenOff(Connection c,TrustedAccessContext a) throws SQLException {
  if(a.capabilities().contains("medication:prescribe")&&!a.capabilities().contains("incident:read_unit")&&!doctorMayReport(c))
   throw new Refused("doctor_incident_reporting_off");
 }
 static Settings settings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT version,review_due_hours,immediate_alert_severities FROM incident_settings_current(?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("unavailable");
    java.sql.Array arr=r.getArray(3);
    List<String> severities=arr==null?List.of():List.of((String[])arr.getArray());
    return new Settings(r.getLong(1),r.getInt(2),severities);
   }
  }
 }
 private Map<String,Object> settingsBody(Connection c,TrustedAccessContext a) throws SQLException {
  Settings s=settings(c,a);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",s.version());m.put("reviewDueHours",s.reviewDueHours());m.put("immediateAlertSeverities",s.immediateAlertSeverities());
  m.put("doctorMayReportIncidents",doctorMayReport(c)?1:0); // m10.doctor.mayReportIncidents, 1 = on
  m.put("changedBy",null);m.put("changedAt",null);m.put("reasonCode",null);
  if(s.version()>0){
   try(PreparedStatement p=c.prepareStatement("SELECT changed_by,changed_at,reason_code FROM incident_settings WHERE version=?")){
    p.setQueryTimeout(5);p.setLong(1,s.version());
    try(ResultSet r=p.executeQuery()){if(r.next()){m.put("changedBy",r.getString(1));m.put("changedAt",NursingDb.iso(r,2));m.put("reasonCode",r.getString(3));}}
   }
  }
  return m;
 }
 public Map<String,Object> settings(TrustedAccessContext a){
  if(!a.capabilities().contains("incident:read")&&!a.capabilities().contains("incident:report")
    &&!a.capabilities().contains("clinical:workflow_rules"))throw new Refused("permission_denied");
  return NursingDb.tx(connections.forActor(a),c->settingsBody(c,a));
 }
 public Result changeSettings(TrustedAccessContext a,java.util.UUID command,long expectedVersion,int reviewDueHours,List<String> severities,String reasonCode,Instant now){
  return changeSettings(a,command,expectedVersion,reviewDueHours,severities,null,reasonCode,now);
 }
 /** doctorMayReport: 0 or 1 for m10.doctor.mayReportIncidents; null keeps the value in force. */
 public Result changeSettings(TrustedAccessContext a,java.util.UUID command,long expectedVersion,int reviewDueHours,List<String> severities,Integer doctorMayReport,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  if(doctorMayReport!=null&&doctorMayReport!=0&&doctorMayReport!=1)throw new Refused("invalid_settings");
  if(command==null)throw new Refused("invalid_request");
  if(reviewDueHours<1||reviewDueHours>720)throw new Refused("invalid_settings");
  if(severities==null||severities.isEmpty()||severities.size()>4||new java.util.HashSet<>(severities).size()!=severities.size()
    ||severities.stream().anyMatch(s->!SEVERITIES.contains(s)))throw new Refused("invalid_settings");
  // The digest keeps its earlier form when the doctor setting is not sent, so replays of older commands still match.
  String digest=NursingJson.sha256(reviewDueHours+"\n"+String.join(",",severities)+"\n"+reasonCode+(doctorMayReport==null?"":"\ndoctor="+doctorMayReport));
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=c.prepareStatement("SELECT content_digest FROM incident_settings WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){if(!digest.equals(r.getString(1)))throw new Refused("command_id_reused");return new Result(settingsBody(c,a),true);}}
   }
   lock(c,"incident_settings:"+a.tenantId()+":"+a.facilityId());
   long current=settings(c,a).version();
   if(current!=expectedVersion)throw new Refused("version_conflict");
   java.util.UUID id=java.util.UUID.randomUUID();
   boolean doctorOn=doctorMayReport==null?doctorMayReport(c):doctorMayReport==1; // carried forward when not sent
   try(PreparedStatement s=c.prepareStatement("INSERT INTO incident_settings (tenant_id,facility_id,settings_id,version,command_id,review_due_hours,immediate_alert_severities,content_digest,reason_code,authorization_ref,changed_by,changed_at,doctor_may_report_incidents) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,id);s.setLong(4,current+1);
    s.setObject(5,command);s.setInt(6,reviewDueHours);s.setArray(7,c.createArrayOf("text",severities.toArray(new String[0])));
    s.setString(8,digest);s.setString(9,reasonCode);s.setString(10,authRef);s.setObject(11,a.actorId());
    s.setTimestamp(12,java.sql.Timestamp.from(now));s.setBoolean(13,doctorOn);s.executeUpdate();
   }
   NursingDb.outbox(c,a,"nursing_incident_settings",id,current+1,"nursing_incident_settings.changed",command,authRef,"\"version\":"+(current+1));
   return new Result(settingsBody(c,a),false);
  });
 }

 /** The person who follows an incident up now: the latest assignment counts, an earlier one gives nothing any more. */
 private static final String ASSIGNEE="(SELECT e.assignee_id FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='ASSIGN' ORDER BY e.revision DESC LIMIT 1)";
 private static final String OPEN_TOTAL="SELECT count(*) FROM incident_reports WHERE NOT EXISTS(SELECT 1 FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='CLOSE')";
 private static final String COLS="incident_id,category,severity,description,immediate_action,place,unit_id,encounter_id,patient_id,patient_ref,occurred_at,reported_at,reported_by,hide_reporter,witness,status,review_due_at,immediate_alert,settings_version,why_it_happened,affected_person,sequence_of_events,injury_after,vitals_after,examined_by,who_was_told,contributing_factors,prevention,"
  // V1120 follow-up, derived: latest revision, whether closed, the person following it up
  +"COALESCE((SELECT max(e.revision) FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id),1),"
  +"EXISTS(SELECT 1 FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='CLOSE'),"
  +ASSIGNEE+","
  // V1158: the hospital's own report number, assigned by the database when the report is written
  +"report_number,"
  // How it ended: the closing note, when and by whom (V1120)
  +"(SELECT e.note FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='CLOSE' ORDER BY e.revision DESC LIMIT 1),"
  +"(SELECT e.recorded_at FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='CLOSE' ORDER BY e.revision DESC LIMIT 1),"
  +"(SELECT e.recorded_by FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='CLOSE' ORDER BY e.revision DESC LIMIT 1),"
  // What the person who follows it up was asked to do, written with the latest assignment
  +"(SELECT e.note FROM incident_follow_up_events e WHERE e.tenant_id=incident_reports.tenant_id AND e.facility_id=incident_reports.facility_id AND e.incident_id=incident_reports.incident_id AND e.kind='ASSIGN' ORDER BY e.revision DESC LIMIT 1)";
 /** True when the incident is given to the caller now. Used by the list and by the added information, so both follow one rule. */
 static boolean assignedTo(Connection c,TrustedAccessContext a,java.util.UUID incident) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT "+ASSIGNEE+" FROM incident_reports WHERE incident_id=?")){
   s.setQueryTimeout(5);s.setObject(1,incident);
   try(ResultSet r=s.executeQuery()){return r.next()&&a.actorId().equals(r.getObject(1,java.util.UUID.class));}
  }
 }
 /** One report as the caller may see it. The id of a reporter who asked to stay hidden never leaves; the closing note needs incident:read_unit. */
 private static Map<String,Object> row(ResultSet r,TrustedAccessContext a) throws SQLException {
  boolean hidden=r.getBoolean(14);
  java.util.UUID reporter=r.getObject(13,java.util.UUID.class);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("incidentId",r.getString(1));m.put("category",r.getString(2));m.put("severity",r.getString(3));m.put("harm",r.getString(3));
  m.put("description",r.getString(4));m.put("immediateAction",r.getString(5));m.put("place",r.getString(6));
  m.put("unitId",r.getString(7));m.put("encounterId",r.getString(8));m.put("patientId",r.getString(9));m.put("patientRef",r.getString(10));
  m.put("occurredAt",NursingDb.iso(r,11));m.put("reportedAt",NursingDb.iso(r,12));
  m.put("reportedById",hidden?null:r.getString(13));m.put("reportedByMe",a.actorId().equals(reporter));m.put("hideReporter",hidden);
  m.put("witness",r.getString(15));m.put("status",r.getString(16));m.put("reviewDueAt",NursingDb.iso(r,17));
  m.put("immediateAlert",r.getBoolean(18));m.put("settingsVersion",r.getLong(19));m.put("whyItHappened",r.getString(20));
  for(int k=0;k<Details.KEYS.length;k++)m.put(Details.KEYS[k],r.getString(21+k));
  int f=21+Details.KEYS.length;String assignee=r.getString(f+2);
  long number=r.getLong(f+3);m.put("number",r.wasNull()?null:number); // shown as IN-<number>
  m.put("version",r.getLong(f));m.put("assigneeId",assignee);
  // The closing note may name colleagues: it goes to those who read the whole facility's reports, never to a reporter's own list.
  boolean outcome=a.capabilities().contains("incident:read_unit");
  m.put("closingNote",outcome?r.getString(f+4):null);m.put("closedAt",NursingDb.iso(r,f+5));m.put("closedById",outcome?r.getString(f+6):null);
  // The instruction given with the assignment is for the person who received it and for those who read every report.
  boolean mine=a.actorId().toString().equals(assignee);
  m.put("assignedToMe",mine);m.put("assignmentNote",outcome||mine?r.getString(f+7):null);
  if(r.getBoolean(f+1))m.put("status","CLOSED");else if(assignee!=null)m.put("status","ASSIGNED");
  return m;
 }
 private Map<String,Object> reportBody(Connection c,java.util.UUID incidentId,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM incident_reports WHERE incident_id=?")){
   s.setQueryTimeout(5);s.setObject(1,incidentId);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return row(r,a);}
  }
 }

 public Result report(TrustedAccessContext a,java.util.UUID command,ReportInput in,Instant now){
  NursingDb.need(a,"incident:report");
  if(command==null||in==null||now==null)throw new Refused("invalid_request");
  String cat=category(in.category()),sev=severity(in.severity());
  String description=text(in.description(),1000,true);
  String immediate=text(in.immediateAction(),1000,false);
  String place=text(in.place(),120,false);
  String witness=text(in.witness(),200,false);
   String why=text(in.whyItHappened(),1000,false);
  String[] extra=new String[Details.KEYS.length];
  if(in.details()!=null){String[] v=in.details().values();for(int k=0;k<extra.length;k++)extra[k]=text(v[k],Details.MAX[k],false);}
  String patientRef=in.patientRef()==null?null:in.patientRef().strip();
  if(patientRef!=null&&(patientRef.isEmpty()||patientRef.length()>64||patientRef.chars().anyMatch(ch->ch<0x20||ch==0x7f)))throw new Refused("invalid_incident");
  if(in.patientId()!=null&&patientRef!=null&&!patientRef.equals(in.patientId().toString()))throw new Refused("invalid_incident");
  Instant occurred=in.occurredAt()==null?now:in.occurredAt().truncatedTo(ChronoUnit.MICROS);
  if(occurred.isAfter(now.plusSeconds(CLOCK_DRIFT_SECONDS)))throw new Refused("invalid_occurred_at");
  final Instant at=occurred;
  return NursingDb.tx(connections.forActor(a),c->{
   refuseDoctorWhenOff(c,a); // m10.doctor.mayReportIncidents
   // idempotent replay: the same command with the same content returns the same report
   // Without a typed time of the event, "now" was used the first time: a retry has a later "now" and is still the same report.
   Map<String,Object> prior=null;
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM incident_reports WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next())prior=row(r,a);}
   }
   if(prior!=null){
    boolean same=cat.equals(prior.get("category"))&&sev.equals(prior.get("severity"))&&description.equals(prior.get("description"))
     &&Objects.equals(immediate,prior.get("immediateAction"))&&Objects.equals(place,prior.get("place"))&&Objects.equals(witness,prior.get("witness"))
     &&Objects.equals(in.unitId()==null?null:in.unitId().toString(),prior.get("unitId"))&&Objects.equals(in.encounterId()==null?null:in.encounterId().toString(),prior.get("encounterId"))
     &&Objects.equals(in.patientId()==null?null:in.patientId().toString(),prior.get("patientId"))&&Objects.equals(patientRef,prior.get("patientRef"))
     &&(in.occurredAt()==null||Objects.equals(at.toString(),prior.get("occurredAt")))&&in.hideReporter()==Boolean.TRUE.equals(prior.get("hideReporter"))&&Objects.equals(why,prior.get("whyItHappened"));
    for(int k=0;k<extra.length&&same;k++)same=Objects.equals(extra[k],prior.get(Details.KEYS[k]));
    if(!same)throw new Refused("command_id_reused");
    return new Result(prior,true);
   }
   if(in.patientId()!=null)NursingDb.checkPatient(c,in.patientId());
   Settings settings=settings(c,a);
   Instant due=now.plusSeconds(settings.reviewDueHours()*3600L);
   boolean alert=settings.immediateAlertSeverities().contains(sev);
   java.util.UUID id=java.util.UUID.randomUUID();
   // FK failures (unknown patient, unknown unit) surface as constraint_violation via NursingDb.map
   try(PreparedStatement s=c.prepareStatement("INSERT INTO incident_reports (tenant_id,facility_id,incident_id,command_id,category,severity,description,immediate_action,place,unit_id,encounter_id,patient_id,patient_ref,witness,occurred_at,reported_at,reported_by,hide_reporter,status,review_due_at,immediate_alert,settings_version,why_it_happened,authorization_ref,affected_person,sequence_of_events,injury_after,vitals_after,examined_by,who_was_told,contributing_factors,prevention) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")){
    s.setQueryTimeout(5);int i=1;
    s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());s.setObject(i++,id);s.setObject(i++,command);
    s.setString(i++,cat);s.setString(i++,sev);s.setString(i++,description);s.setString(i++,immediate);s.setString(i++,place);
    s.setObject(i++,in.unitId());s.setObject(i++,in.encounterId());s.setObject(i++,in.patientId());s.setString(i++,patientRef);
    s.setString(i++,witness);s.setTimestamp(i++,java.sql.Timestamp.from(at));s.setTimestamp(i++,java.sql.Timestamp.from(now));
    s.setObject(i++,a.actorId());s.setBoolean(i++,in.hideReporter());s.setString(i++,"REPORTED");
    s.setTimestamp(i++,java.sql.Timestamp.from(due));s.setBoolean(i++,alert);s.setLong(i++,settings.version());s.setString(i++,why);s.setString(i++,authRef);
    for(String v:extra)s.setString(i++,v);
    s.executeUpdate();
   }
   NursingDb.outbox(c,a,"nursing_incident",id,1,"nursing_incident.reported",command,authRef,
    "\"category\":"+NursingJson.quote(cat)+",\"severity\":"+NursingJson.quote(sev)+",\"immediateAlert\":"+alert+",\""+IncidentAlertRelay.TELL+"\":"+alert);
   return new Result(reportBody(c,id,a),false);
  });
 }

 /** Follow-up of an incident (V1120): ASSIGN names who follows it up, CLOSE closes it with a note. incident:manage; versioned
  *  (expectedVersion = the incident's current revision, the report being 1); idempotent by commandId; append-only. Nobody closes an incident
  *  they reported (Java and the V1120 guard). Audit chain and outbox in the same transaction. */
 public Result followUp(TrustedAccessContext a,java.util.UUID command,java.util.UUID incidentId,String kind,long expectedVersion,java.util.UUID assignee,String note){
  NursingDb.need(a,"incident:manage");
  if(command==null||incidentId==null||!("ASSIGN".equals(kind)||"CLOSE".equals(kind)))throw new Refused("invalid_request");
  if("ASSIGN".equals(kind)&&assignee==null)throw new Refused("invalid_request");
  if("CLOSE".equals(kind)&&assignee!=null)throw new Refused("invalid_request");
  String n;
  try{n=text(note,1000,"CLOSE".equals(kind));}catch(Refused e){throw new Refused("invalid_note");}
  return NursingDb.tx(connections.forActor(a),c->{
   try(PreparedStatement s=c.prepareStatement("SELECT incident_id,kind,assignee_id,note FROM incident_follow_up_events WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     boolean same=incidentId.equals(r.getObject(1,java.util.UUID.class))&&kind.equals(r.getString(2))
      &&Objects.equals(assignee,r.getObject(3,java.util.UUID.class))&&Objects.equals(n,r.getString(4));
     if(!same)throw new Refused("command_id_reused");
     return new Result(reportBody(c,incidentId,a),true);
    }}
   }
   lock(c,"incident:"+a.tenantId()+":"+a.facilityId()+":"+incidentId);
   Map<String,Object> cur=reportBody(c,incidentId,a);
   if("CLOSED".equals(cur.get("status")))throw new Refused("already_decided");
   if(((Number)cur.get("version")).longValue()!=expectedVersion)throw new Refused("version_conflict");
   if("CLOSE".equals(kind)&&Boolean.TRUE.equals(cur.get("reportedByMe"))&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.INCIDENT_CLOSE_SECOND_PERSON))throw new Refused("self_close_refused");
   long rev=expectedVersion+1;java.util.UUID id=java.util.UUID.randomUUID();
   try(PreparedStatement s=c.prepareStatement("INSERT INTO incident_follow_up_events (tenant_id,facility_id,event_id,incident_id,command_id,kind,revision,assignee_id,note,recorded_by,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)")){
    s.setQueryTimeout(5);int i=1;
    s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());s.setObject(i++,id);s.setObject(i++,incidentId);s.setObject(i++,command);
    s.setString(i++,kind);s.setLong(i++,rev);s.setObject(i++,assignee);s.setString(i++,n);s.setObject(i++,a.actorId());s.setString(i++,authRef);
    s.executeUpdate();
   }
   NursingDb.outbox(c,a,"nursing_incident",incidentId,rev,"ASSIGN".equals(kind)?"nursing_incident.assigned":"nursing_incident.closed",command,authRef,
    // A person who takes an incident on themselves needs no message about it.
    "\"revision\":"+rev+(assignee==null?"":",\"assigneeId\":\""+assignee+"\",\""+IncidentAlertRelay.TELL_ASSIGNEE+"\":"+!assignee.equals(a.actorId())));
   return new Result(reportBody(c,incidentId,a),false);
  });
 }

 /** scope=mine: the caller's own reports (incident:read or incident:report). scope=unit: every report of the caller's facility
  *  (incident:read_unit). scope=assigned: the reports given to the caller to follow up, whoever wrote them. It needs no
  *  incident right: the assignment itself is the right, and the query returns only the rows given to the caller now.
  *  The facility scope comes from the session row scope, never from a client-sent id. */
 public Map<String,Object> list(TrustedAccessContext a,String scope,int limit){
  boolean unit="unit".equals(scope),assigned="assigned".equals(scope);
  if(unit)NursingDb.need(a,"incident:read_unit");
  else if(!assigned&&!a.capabilities().contains("incident:read")&&!a.capabilities().contains("incident:report"))throw new Refused("permission_denied");
  if(limit<1||limit>100)throw new Refused("invalid_limit");
  return NursingDb.tx(connections.forActor(a),c->{
   // m10.doctor.mayReportIncidents: a doctor's own list. An incident somebody gave to the doctor stays readable: the setting is about reporting.
   if(!unit&&!assigned)refuseDoctorWhenOff(c,a);
   List<Map<String,Object>> out=new java.util.ArrayList<>();
   String sql=unit?"SELECT "+COLS+" FROM incident_reports ORDER BY reported_at DESC,incident_id DESC LIMIT ?"
                  :"SELECT "+COLS+" FROM incident_reports WHERE "+(assigned?ASSIGNEE:"reported_by")+"=? ORDER BY reported_at DESC,incident_id DESC LIMIT ?";
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);
    if(unit)s.setInt(1,limit);else{s.setObject(1,a.actorId());s.setInt(2,limit);}
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(row(r,a));}
   }
   // ownCloseAllowed: whether the reporter may close the report too (V1590); enforced on closing, the flag lets the screen offer it.
   boolean own=!out.isEmpty()&&!org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.INCIDENT_CLOSE_SECOND_PERSON);
   for(var m:out)m.put("ownCloseAllowed",own);
   Map<String,Object> m=new LinkedHashMap<>();m.put("scope",unit?"unit":assigned?"assigned":"mine");m.put("incidents",out);
   // The list ends at the limit: how many of the facility's reports are not closed is counted over all of them.
   if(unit)try(PreparedStatement s=c.prepareStatement(OPEN_TOTAL)){
    s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){r.next();m.put("openTotal",r.getLong(1));}
   }
   return m;
  });
 }
}
