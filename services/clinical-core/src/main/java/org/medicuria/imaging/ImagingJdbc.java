package org.medicuria.imaging;

import org.medicuria.registration.api.ChartRecords;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.api.PractitionerReads;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.ServicePayment;
import org.medicuria.workflowrules.WorkflowRule;

/**
 * M12 imaging / radiology workflow on PostgreSQL - DARK GATED BUILD (Issue #71): every public method first requires {@link ImagingModuleGate} to be open
 * (flag AND authorization reference) and stamps that reference on the rows and in the hash-chained ledger it writes.
 *
 * Standards: HL7 FHIR R4 ServiceRequest (request), ImagingStudy (acquisition reference), DiagnosticReport (report versions); DICOM Accession Number and Study Instance UID are
 * stored as REFERENCES only; IHE SWF/RAD workflow vocabulary for the worklist/viewer seams (ImagingPorts). ISO 14971 hazard linkage: see the PR body.
 *
 * What this class never does: author clinical content (screening questions, report wording, critical-finding rules are governed configuration and EMPTY by default - with
 * none active, requests and reports are refused), interpret images, store pixel data, talk to a PACS, or duplicate M02 scheduling (booking is a read-contract link).
 * Lock order is always: request row first (it serializes every command of that request), then dependent rows. Maker-checker is checked here AND by the database (V100/V101/V103 triggers and R-overlay WITH CHECKs).
 */
public final class ImagingJdbc {
 public record Result(UUID id,boolean replayed){}
 public record RequestInput(UUID patientId,UUID encounterId,String procedureSystem,String procedureCode,String procedureDisplay,String modalityCode,String priority,
   String indication,boolean contrastRequired,String screeningOutcome,Map<String,Object> screeningAnswers){}
 /**
  * What the technologist confirms at the scanner. The study reference and modality default to the ones sent on the worklist (null = take them from the request);
  * contrast and radiation dose are recorded as stated, never computed. Dose values are decimal strings (the request JSON has integers only).
  */
 public record AcquisitionInput(String studyInstanceUid,String outcome,String modalityCode,int seriesCount,int instanceCount,Instant performedAt,boolean identityConfirmed,
   Boolean contrastGiven,String contrastAgent,java.math.BigDecimal contrastVolumeMl,java.math.BigDecimal ctdiVolMgy,java.math.BigDecimal dlpMgyCm,java.math.BigDecimal dapGyCm2,Integer fluoroSeconds,
   Integer rejectedCount,String rejectReasonCode){
  public AcquisitionInput(String studyInstanceUid,String outcome,String modalityCode,int seriesCount,int instanceCount,Instant performedAt,boolean identityConfirmed){
   this(studyInstanceUid,outcome,modalityCode,seriesCount,instanceCount,performedAt,identityConfirmed,null,null,null,null,null,null,null,null,null);
  }
  public AcquisitionInput(String studyInstanceUid,String outcome,String modalityCode,int seriesCount,int instanceCount,Instant performedAt,boolean identityConfirmed,
    Boolean contrastGiven,String contrastAgent,java.math.BigDecimal contrastVolumeMl,java.math.BigDecimal ctdiVolMgy,java.math.BigDecimal dlpMgyCm,java.math.BigDecimal dapGyCm2,Integer fluoroSeconds){
   this(studyInstanceUid,outcome,modalityCode,seriesCount,instanceCount,performedAt,identityConfirmed,contrastGiven,contrastAgent,contrastVolumeMl,ctdiVolMgy,dlpMgyCm,dapGyCm2,fluoroSeconds,null,null);
  }
 }
 /** V509 vetting decision: ACCEPT with a protocol (priority/contrast may be corrected), or RETURN to the doctor with a reason. */
 public record VetInput(String decision,String protocol,String priority,Boolean contrastRequired,String reasonCode){}
 /** V509 arrival and identity check at the department door. */
 public record CheckInInput(boolean nameConfirmed,boolean dobConfirmed,boolean examConfirmed,String preparation,String paymentReceiptRef,/** V1249: why the patient is taken before the scan is paid. */String paymentOverrideReason){
  public CheckInInput(boolean nameConfirmed,boolean dobConfirmed,boolean examConfirmed,String preparation,String paymentReceiptRef){this(nameConfirmed,dobConfirmed,examConfirmed,preparation,paymentReceiptRef,null);}
  public CheckInInput(boolean nameConfirmed,boolean dobConfirmed,boolean examConfirmed,String preparation){this(nameConfirmed,dobConfirmed,examConfirmed,preparation,null);}
 }
 static final java.util.regex.Pattern RECEIPT=java.util.regex.Pattern.compile("[A-Za-z0-9][A-Za-z0-9 ./_-]{0,63}");
 /** V509 release of a verified result: to the ordering doctor, optionally onward to the patient or a representative. */
 public record ReleaseInput(String releasedToCode,String collectorName,boolean identityChecked){}
 /** V509 imaging settings in force (imaging_settings, V509). Defaults are the facility catalogue: 30 minutes, no escalation role, vetting off. */
 public record ImagingSettings(long version,int ackMinutes,String escalateToRoleCode,boolean vettingRequired,UUID changedBy,Instant changedAt,String reasonCode,WorkflowRules rules){
  public static final ImagingSettings DEFAULT=new ImagingSettings(0,30,null,false,null,null,null,WorkflowRules.DEFAULT);
 }
 /** V870 and V1170: the drawn workflow rules (registers/facility-settings.d/imaging-workflow.json), defaults from that catalogue. */
 public record WorkflowRules(boolean riskyScreeningSecondPerson,boolean onlyOrderingDoctorAcknowledges,boolean paymentBeforeScan,boolean sonographerPreliminaryReports,Boolean scanAfterArrival,
   /** V1247: no scan is recorded before the safety questions were asked at arrival; off, the screens warn. */Boolean arrivalQuestionsRequired,
   /** V1350: a scan names the machine used. */Boolean machineRequired,
   /** V1350: one date format for the imaging screens, as a language tag (fr-FR); empty: the hospital's own format and the reader's language. */String dateLocale,
   /** V1535: minutes a recorded scan may stand without a report before the doctor who asked is told; 0 tells nobody. */Integer unreportedAlertMinutes,
   /** V1620: days beyond that time a scan without a report is still told; an older one is left alone. */Integer unreportedLookBackDays,
   /** V1694: an implant or metal in the body is cleared for an MRI scan with a note that says why it is safe. */Boolean mriImplantNoteRequired){
  public static final WorkflowRules DEFAULT=new WorkflowRules(false,false,true,true,true,false,false,"",60,1,true);
  public WorkflowRules(boolean riskyScreeningSecondPerson,boolean onlyOrderingDoctorAcknowledges,boolean paymentBeforeScan,boolean sonographerPreliminaryReports,Boolean scanAfterArrival,Boolean arrivalQuestionsRequired,Boolean machineRequired,String dateLocale,Integer unreportedAlertMinutes,Integer unreportedLookBackDays){
   this(riskyScreeningSecondPerson,onlyOrderingDoctorAcknowledges,paymentBeforeScan,sonographerPreliminaryReports,scanAfterArrival,arrivalQuestionsRequired,machineRequired,dateLocale,unreportedAlertMinutes,unreportedLookBackDays,null);
  }
  public WorkflowRules(boolean riskyScreeningSecondPerson,boolean onlyOrderingDoctorAcknowledges,boolean paymentBeforeScan,boolean sonographerPreliminaryReports,Boolean scanAfterArrival,Boolean arrivalQuestionsRequired,Boolean machineRequired,String dateLocale,Integer unreportedAlertMinutes){
   this(riskyScreeningSecondPerson,onlyOrderingDoctorAcknowledges,paymentBeforeScan,sonographerPreliminaryReports,scanAfterArrival,arrivalQuestionsRequired,machineRequired,dateLocale,unreportedAlertMinutes,null);
  }
  public WorkflowRules(boolean riskyScreeningSecondPerson,boolean onlyOrderingDoctorAcknowledges,boolean paymentBeforeScan,boolean sonographerPreliminaryReports,Boolean scanAfterArrival,Boolean arrivalQuestionsRequired,Boolean machineRequired,String dateLocale){
   this(riskyScreeningSecondPerson,onlyOrderingDoctorAcknowledges,paymentBeforeScan,sonographerPreliminaryReports,scanAfterArrival,arrivalQuestionsRequired,machineRequired,dateLocale,null,null);
  }
  public WorkflowRules(boolean riskyScreeningSecondPerson,boolean onlyOrderingDoctorAcknowledges,boolean paymentBeforeScan,boolean sonographerPreliminaryReports,Boolean scanAfterArrival){
   this(riskyScreeningSecondPerson,onlyOrderingDoctorAcknowledges,paymentBeforeScan,sonographerPreliminaryReports,scanAfterArrival,null,null,null,null,null);
  }
  /** V1170, V1247, V1350, V1535, V1620: a value the caller did not send (an older client) is null; the value in force is then kept. */
  WorkflowRules orInForce(WorkflowRules now){
   return new WorkflowRules(riskyScreeningSecondPerson,onlyOrderingDoctorAcknowledges,paymentBeforeScan,sonographerPreliminaryReports,
    scanAfterArrival!=null?scanAfterArrival:now.scanAfterArrival(),arrivalQuestionsRequired!=null?arrivalQuestionsRequired:now.arrivalQuestionsRequired(),
    machineRequired!=null?machineRequired:now.machineRequired(),dateLocale!=null?dateLocale:now.dateLocale(),
    unreportedAlertMinutes!=null?unreportedAlertMinutes:now.unreportedAlertMinutes(),
    unreportedLookBackDays!=null?unreportedLookBackDays:now.unreportedLookBackDays(),
    mriImplantNoteRequired!=null?mriImplantNoteRequired:now.mriImplantNoteRequired());
  }
 }
 static final Set<String> ATTEMPT_METHODS=Set.of("PHONE","PAGER","IN_PERSON","SECURE_MESSAGE");
 static final Set<String> ATTEMPT_OUTCOMES=Set.of("REACHED","NO_ANSWER","LEFT_MESSAGE","WRONG_CONTACT");
 static final Set<String> RELEASE_TARGETS=Set.of("ORDERING_DOCTOR","ORDERING_DOCTOR_AND_PATIENT","ORDERING_DOCTOR_AND_REPRESENTATIVE");
 static final Set<String> PREPARATIONS=Set.of("YES","NO","NOT_NEEDED");
 static final Pattern ESCALATE_ROLE=Pattern.compile("^[A-Z][A-Z0-9_]{1,63}$");
 static final Pattern DATE_LOCALE=Pattern.compile("^([a-z]{2,3}(-[A-Z]{2})?)?$");
 static final Pattern MACHINE_CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$");
 /** Screening outcomes a requester may state. Anything but CLEARED is routed to an independent reviewer. */
 static final Set<String> SCREENING_OUTCOMES=Set.of("CLEARED","NOT_CLEARED","UNKNOWN","REFERRED_TO_REVIEWER");
 /**
  * DICOM Study Instance UID of an examination, derived from its request id under the UUID root 2.25 (DICOM PS3.5 B.2). It is sent on the modality worklist
  * (Requested Procedure, 0020,000D) so the scanner stores the study under it, and is the default reference of the acquisition: nobody types it.
  */
 public static String studyUidFor(UUID requestId){
  var b=java.nio.ByteBuffer.allocate(16).putLong(requestId.getMostSignificantBits()).putLong(requestId.getLeastSignificantBits());
  return "2.25."+new java.math.BigInteger(1,b.array());
 }
 /**
  * The question codes of an approved screening protocol, in the same shapes the web form reads: {"questions":[code | {code,...}]} or a map of code to label.
  * A question object without a code is Q1, Q2, ... by its position. In the map shape, "title" and "source" describe the protocol (its name, and where its
  * wording comes from): they are never questions. They were asked as two required boxes (launch test of 28 December 2026, D16).
  */
 static List<String> screeningQuestionCodes(Object content){
  if(!(content instanceof Map<?,?> m))return List.of();
  List<String> out=new ArrayList<>();
  if(m.get("questions") instanceof List<?> list){
   for(int i=0;i<list.size();i++){
    Object q=list.get(i);
    out.add(q instanceof String t?t:q instanceof Map<?,?> o&&o.get("code") instanceof String c?c:"Q"+(i+1));
   }
   return out;
  }
  for(Object k:m.keySet())if(!DESCRIBES_PROTOCOL.contains(String.valueOf(k)))out.add(String.valueOf(k));
  return out;
 }
 /** The questions of a screening protocol that ask about pregnancy, found by their code or their wording. */
 static List<String> pregnancyQuestionCodes(Object content){
  if(!(content instanceof Map<?,?> m))return List.of();
  var codes=screeningQuestionCodes(content);List<String> out=new ArrayList<>();
  for(int i=0;i<codes.size();i++){
   Object q=m.get("questions") instanceof List<?> list?list.get(i):m.get(codes.get(i));
   if(PREGNANCY.matcher(codes.get(i)+" "+q).find())out.add(codes.get(i));
  }
  return out;
 }
 private static final Set<String> DESCRIBES_PROTOCOL=Set.of("title","source");
 private static final Pattern PREGNANCY=Pattern.compile("pregnan|grossesse|enceinte",Pattern.CASE_INSENSITIVE);
 /** An implant or metal in the body (V1694). */private static final Pattern IMPLANT=Pattern.compile("implant|metal|pacemaker|stimulateur",Pattern.CASE_INSENSITIVE);
 private static final Set<String> SAID_NO=Set.of("NO","NON","N"),/** At arrival "does not apply" is an answer of its own. */NOT_PREGNANT=Set.of("NO","NON","N","NOT APPLICABLE");
 public record ReportInput(String findings,String impression,String comparison,boolean criticalFinding,UUID criticalDefinitionId){}

 private static final Set<String> PROC_SYSTEMS=Set.of("LOINC","SNOMED-CT","RADLEX","LOCAL");
 private static final Set<String> PRIORITIES=Set.of("ROUTINE","URGENT","ASAP","STAT");
 private static final Set<String> CONFIG_KINDS=Set.of("SCREENING_PROTOCOL","REPORT_TEMPLATE","CRITICAL_FINDING_DEFINITION","SCHEDULING_RESOURCE","PACS_CONNECTION");
 private static final Set<String> LISTS=Set.of("requests","screening","schedule","acquisition","verification","results","modality-worklist","patient-identifiers",
   "dose-log","repeat-reject","staff-badges","contrast-stock","machines","maintenance-records","audit-trail","my-drafts","summary");
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9.\\-]{0,31}$");
 private static final Pattern MODALITY=Pattern.compile("^[A-Z]{1,4}$");
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final Pattern KEY=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$");
 private static final Pattern ISSUER=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,63}$"),EXTERNAL_ID=Pattern.compile("^(?:[A-Za-z0-9]|[A-Za-z0-9][A-Za-z0-9 ._:/-]{0,62}[A-Za-z0-9])$");
 private static final Pattern STUDY_UID=Pattern.compile("^[0-9]+(\\.[0-9]+)*$");

 private final BedOccupancyJdbc.Connections connections;
 private final ImagingModuleGate gate;
 private final SchedulingReadContract scheduling;
 private final PacsViewerPort pacs;
 private final ModalityWorklistPort worklist;
 private ServicePayment.Billing billing=ServicePayment.UNCONFIGURED;
 /** Billing's answer whether an examination is paid (V1249). Without it no scan waits for a payment. Set once, by the composition root. */
 public ImagingJdbc withServicePayment(ServicePayment.Billing source){billing=Objects.requireNonNull(source);return this;}
 /** The ground of payment before the scan, decided before the transaction opens so that a slow billing service never holds a lock. Not asked: the request is not in scope, or the patient was checked in. */
 private ServicePayment.Ground paymentGround(TrustedAccessContext a,UUID requestId,boolean onlyBeforeArrival,String reason){
  record Facts(boolean asked,boolean later,UUID patient){}
  Facts f=tx((c,ref)->{
   ServicePayment.inHospitalDay(c,a);
   var r=one(c,"SELECT patient_id,priority,(arrived_at IS NOT NULL) AS arrived,patient_pays_later(tenant_id,facility_id,patient_id,created_at) AS later FROM imaging_requests WHERE request_id=?",requestId);
   if(r==null||onlyBeforeArrival&&Boolean.TRUE.equals(r.get("arrived")))return null;
   UUID patient=uid(r.get("patientId"));
   return new Facts(settingsCurrent(c).rules().paymentBeforeScan(),ServicePayment.urgent(str(r.get("priority")))||Boolean.TRUE.equals(r.get("later")),patient);
  });
  return f==null?ServicePayment.NOT_ASKED:ServicePayment.decide(billing,a,ServicePayment.IMAGING,f.asked(),f.later(),f.patient(),List.of(requestId),reason);
 }
 /** Adds the payment facts of V1249 to examinations that were not done yet, for the people who book, receive and scan, and for the doctor on their own requests. Billing is asked once for the whole list. */
 private void putPayment(TrustedAccessContext a,List<Map<String,Object>> list){
  boolean room=a.capabilities().contains("imaging:schedule")||a.capabilities().contains("imaging:acquire");
  var waiting=list.stream().filter(r->(room||a.actorId().toString().equals(String.valueOf(r.get("requesterId"))))&&Set.of("REQUESTED","SCHEDULED").contains(String.valueOf(r.get("lifecycleState")))&&r.get("cancelledAt")==null).toList();
  if(waiting.isEmpty())return;
  Set<UUID> patients=new HashSet<>(),later=new HashSet<>();waiting.forEach(r->patients.add(uid(r.get("patientId"))));
  boolean asked=tx((c,ref)->{later.addAll(ServicePayment.paysLater(c,a,patients));return settingsCurrent(c).rules().paymentBeforeScan();});
  var answer=billing.read(a,ServicePayment.IMAGING,waiting.stream().map(r->uid(r.get("requestId"))).toList(),patients);
  for(var r:waiting){
   UUID patient=uid(r.get("patientId"));
   ServicePayment.tag(r,asked,ServicePayment.urgent(str(r.get("priority")))||later.contains(patient),answer,patient,List.of(uid(r.get("requestId"))));
  }
 }
 public ImagingJdbc(BedOccupancyJdbc.Connections connections,ImagingModuleGate gate,SchedulingReadContract scheduling,PacsViewerPort pacs){this(connections,gate,scheduling,pacs,new RefusingModalityWorklistPort());}
 public ImagingJdbc(BedOccupancyJdbc.Connections connections,ImagingModuleGate gate,SchedulingReadContract scheduling,PacsViewerPort pacs,ModalityWorklistPort worklist){
  this.worklist=Objects.requireNonNull(worklist);
  this.connections=Objects.requireNonNull(connections);this.gate=Objects.requireNonNull(gate);
  this.scheduling=Objects.requireNonNull(scheduling);this.pacs=Objects.requireNonNull(pacs);
 }

 // ---- plumbing -------------------------------------------------------------------------------------------------------------------------------------------
 private interface Work<T>{T run(Connection c,String ref) throws SQLException;}
 private <T> T tx(Work<T> work){
  String ref=gate.requireAuthorizationReference();
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new ImagingRefusal("unavailable");
   try{T out=work.run(c,ref);c.commit();return out;}
   catch(ImagingRefusal r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new ImagingRefusal(map(e));}
  }catch(SQLException e){throw new ImagingRefusal("unavailable");}
 }
 /** Central audit (M34 reads it through the relay), in the command's own transaction. Approval and retirement carry the command id of the proposal they decide on. */
 private static void audit(Connection c,TrustedAccessContext a,UUID patient,String operation,UUID command,String ref)throws SQLException{SafetyAudit.record(c,a,patient,"M12",operation,command,ref,"OK",null);}
 /**
  * Turns the name of a database constraint, or the text of a trigger, into the refusal code the screens know. A migration that renames one must change
  * it here too.
  */
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState(),m=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(m.contains("imaging_booking_one_active_per_appointment"))return "appointment_already_linked";
   if(m.contains("imaging_booking_one_active_per_request"))return "conflict";
   if(m.contains("imaging_report_one_open"))return "report_already_open";
   if(m.contains("imaging_acq_study_uid_unique"))return "study_already_recorded";
   if(m.contains("imaging_patient_identifier_one"))return "patient_identifier_conflict";
   return "conflict";
  }
  if(state.equals("23514")){
   if(m.contains("payment before the scan"))return "payment_required";
   if(m.contains("vetting is required"))return "vetting_required";
   if(m.contains("arrival safety screening is not cleared"))return "arrival_screening_not_cleared";
   if(m.contains("sent back to the doctor"))return "order_returned";
   if(m.contains("may be pregnant"))return "screening_reason_required";
   if(m.contains("cleared for MRI with a note"))return "implant_reason_required";
   if(m.contains("only the verified report in force"))return "stale_version";
   if(m.contains("machine used is not named"))return "machine_required";
   if(m.contains("machine is out of service"))return "machine_out_of_service";
   if(m.contains("unacknowledged critical"))return "critical_unacknowledged";
   if(m.contains("only while the alert is open"))return "alert_closed";
   if(m.contains("separation of duties")||m.contains("maker-checker"))return "separation_of_duties";
   if(m.contains("refuses to act on empty configuration")||m.contains("not an ACTIVE governed"))return "configuration_not_active";
   return "constraint_violation";
  }
  return switch(state){case "42501"->"forbidden";case "23503","23502"->"constraint_violation";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new ImagingRefusal("permission_denied");}
 private static PreparedStatement prep(Connection c,String sql,Object... binds) throws SQLException {
  PreparedStatement s=c.prepareStatement(sql);
  s.setQueryTimeout(5);
  for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
  return s;
 }
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {try(PreparedStatement s=prep(c,sql,binds)){return s.executeUpdate();}}
 private static List<Map<String,Object>> rows(Connection c,String sql,Object... binds) throws SQLException {
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=prep(c,sql,binds);ResultSet r=s.executeQuery()){
   ResultSetMetaData md=r.getMetaData();
   while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    for(int i=1;i<=md.getColumnCount();i++){
     Object v=r.getObject(i);
     if(v!=null&&"jsonb".equals(md.getColumnTypeName(i)))v=ImagingJson.parseValue(v.toString());
     else if(v instanceof Timestamp t)v=t.toInstant().toString();
     else if(v instanceof byte[] b){StringBuilder h=new StringBuilder();for(byte x:b)h.append(String.format("%02x",x));v=h.toString();}
     else if(v instanceof UUID u)v=u.toString();
     else if(v!=null&&!(v instanceof Number)&&!(v instanceof Boolean))v=v.toString();
     m.put(camel(md.getColumnLabel(i)),v);
    }
    out.add(m);
   }
  }
  return out;
 }
 private static String camel(String snake){
  StringBuilder b=new StringBuilder();boolean up=false;
  for(char ch:snake.toCharArray()){if(ch=='_')up=true;else{b.append(up?Character.toUpperCase(ch):ch);up=false;}}
  return b.toString();
 }
 private static Map<String,Object> one(Connection c,String sql,Object... binds) throws SQLException {var l=rows(c,sql,binds);return l.isEmpty()?null:l.get(0);}

 private static void event(Connection c,TrustedAccessContext a,String ref,UUID request,UUID command,String type,Instant now,Map<String,Object> detail) throws SQLException {
  exec(c,"INSERT INTO imaging_events (tenant_id,facility_id,event_id,request_id,command_id,event_type,actor_id,authorization_ref,occurred_at,detail) VALUES (?,?,?,?,?,?,?,?,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),request,command,type,a.actorId(),ref,now,ImagingJson.render(detail));
 }
 /** Identifiers and codes only: never findings text, never study bytes. */
 private void outbox(Connection c,TrustedAccessContext a,String ref,UUID aggregate,long revision,String type,UUID correlation,Map<String,Object> payload) throws SQLException {
  Map<String,Object> p=new LinkedHashMap<>(payload);p.put("authorizationRef",ref);
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'imaging',?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),aggregate,revision,type,correlation,ImagingJson.render(p));
 }
 private static Map<String,Object> m(Object... kv){Map<String,Object> out=new LinkedHashMap<>();for(int i=0;i<kv.length;i+=2)out.put((String)kv[i],kv[i+1]);return out;}
 private static String str(Object o){return o==null?null:o.toString();}
 private static UUID uid(Object o){return o==null?null:UUID.fromString(o.toString());}

 /** Replay: the same command id and event type already produced its effect. Returns the request id, or null; a different actor or request is command_id_reused. */
 private UUID seen(Connection c,TrustedAccessContext a,UUID command,String type,UUID expectedRequest) throws SQLException {
  var r=one(c,"SELECT request_id,actor_id FROM imaging_events WHERE command_id=? AND event_type=?",command,type);
  if(r==null)return null;
  UUID req=uid(r.get("requestId"));
  if(!a.actorId().equals(uid(r.get("actorId")))||(expectedRequest!=null&&!expectedRequest.equals(req)))throw new ImagingRefusal("command_id_reused");
  return req;
 }
 private record Req(UUID patientId,UUID requesterId,String lifecycle,String screening,int version,boolean cancelled,String modality,String accession,
   String vettingState,boolean arrived,boolean released,boolean noShow){}
 private Req lockRequest(Connection c,UUID id) throws SQLException {
  var r=one(c,"SELECT patient_id,requester_id,lifecycle_state,screening_state,version,cancelled_at,modality_code,accession_number,vetting_state,arrived_at,released_at,no_show_at FROM imaging_requests WHERE request_id=? FOR UPDATE",id);
  if(r==null)throw new ImagingRefusal("not_found");
  return new Req(uid(r.get("patientId")),uid(r.get("requesterId")),str(r.get("lifecycleState")),str(r.get("screeningState")),((Number)r.get("version")).intValue(),r.get("cancelledAt")!=null,str(r.get("modalityCode")),str(r.get("accessionNumber")),
   str(r.get("vettingState")),r.get("arrivedAt")!=null,r.get("releasedAt")!=null,r.get("noShowAt")!=null);
 }
 private static void needAny(TrustedAccessContext a,String... capabilities){for(String cap:capabilities)if(a.capabilities().contains(cap))return;throw new ImagingRefusal("permission_denied");}
 private static void versionMatches(Req r,Integer expected){if(expected==null||expected!=r.version())throw new ImagingRefusal("stale_version");}
 private static void liveRequest(Req r){if(r.cancelled())throw new ImagingRefusal("request_cancelled");}
 /** An order the radiologist sent back waits for the doctor who asked (resend), whether or not the hospital asks for vetting (V1690). */
 private static void notReturned(Req r){if("RETURNED".equals(r.vettingState()))throw new ImagingRefusal("order_returned");}
 private void checkPatient(Connection c,UUID patient) throws SQLException {
  var r=one(c,"SELECT identity_status FROM patient_master_index WHERE patient_id=?",patient);
  if(r==null)throw new ImagingRefusal("not_found");
  if("MERGED".equals(r.get("identityStatus")))throw new ImagingRefusal("patient_merged");
 }
 /** Moves the request row (version always +1) and returns the new version. */
 private int touch(Connection c,TrustedAccessContext a,UUID id,Req r,String newLifecycle,Instant now) throws SQLException {return touch(c,a,id,r,newLifecycle,now,false);}
 /** With clearNoShow (a new booking) the current missed-appointment record is cleared in the same update; the count and the ledger keep the history (V522). */
 private int touch(Connection c,TrustedAccessContext a,UUID id,Req r,String newLifecycle,Instant now,boolean clearNoShow) throws SQLException {
  if(exec(c,"UPDATE imaging_requests SET lifecycle_state=?,"+(clearNoShow?"no_show_at=NULL,no_show_by=NULL,no_show_reason_code=NULL,":"")+"version=?,updated_at=? WHERE request_id=? AND version=?",newLifecycle,r.version()+1,now,id,r.version())!=1)throw new ImagingRefusal("stale_version");
  return r.version()+1;
 }

 /** {"<modality>":{"<procedure system>":["<code>",...]}}: the examinations one M02 imaging resource performs. */
 /** Which credentials of this facility are present in the secret store. Never the values. */
 public Map<String,Boolean> pacsCredentials(TrustedAccessContext a){return pacs.credentials(a);}
 private static boolean validResource(Map<String,Object> content){
  return content.entrySet().stream().allMatch(e->MODALITY.matcher(e.getKey()).matches()&&e.getValue() instanceof Map<?,?> systems&&!systems.isEmpty()
   &&systems.entrySet().stream().allMatch(x->PROC_SYSTEMS.contains(x.getKey())&&x.getValue() instanceof List<?> codes&&!codes.isEmpty()&&codes.stream().allMatch(v->v instanceof String code&&CODE.matcher(code).matches())));
 }
 /**
  * The control panel's rights (hospital administrator, hospital director, IT administrator): the imaging settings and nothing else. No patient number,
  * machine, dose badge, stock or examination opens with them; imaging:config-draft and imaging:config-approve keep all they opened before.
  */
 public static final String SETTINGS_PROPOSE="imaging:settings_propose",SETTINGS_APPROVE="imaging:settings_approve";
 // ---- governed configuration (empty by default; maker-checker) ------------------------------------------------------------------------------------------
 public Result draftConfig(TrustedAccessContext a,UUID command,String kind,String key,Map<String,Object> content,Instant now){
  needAny(a,"imaging:config-draft",SETTINGS_PROPOSE);
  if(!CONFIG_KINDS.contains(kind)||key==null||!KEY.matcher(key).matches()||content==null||content.isEmpty()||("SCHEDULING_RESOURCE".equals(kind)&&!validResource(content))
    ||("PACS_CONNECTION".equals(kind)&&!("default".equals(key)&&ImagingFacilityConnections.valid(content))))throw new ImagingRefusal("invalid_configuration");
  // Questions and report templates are looked up by the modality code of the examination (createRequest, draftReport): under any other name they would never be used.
  if(Set.of("SCREENING_PROTOCOL","REPORT_TEMPLATE").contains(kind)&&!MODALITY.matcher(key).matches())throw new ImagingRefusal("modality_code_required");
  String json=ImagingJson.render(content);
  if(json.length()>60000)throw new ImagingRefusal("invalid_configuration");
  return tx((c,ref)->{
   var done=one(c,"SELECT config_id,config_kind,config_key,drafted_by FROM imaging_config_items WHERE command_id=?",command);
   if(done!=null){
    if(!kind.equals(done.get("configKind"))||!key.equals(done.get("configKey"))||!a.actorId().toString().equals(done.get("draftedBy")))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("configId")),true);
   }
   var next=one(c,"SELECT COALESCE(max(version),0)+1 AS v FROM imaging_config_items WHERE config_kind=? AND config_key=?",kind,key);
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_config_items (tenant_id,facility_id,config_id,command_id,config_kind,config_key,version,status,content,content_digest,drafted_by,drafted_at,draft_authorization_ref) VALUES (?,?,?,?,?,?,?,'DRAFT',?::jsonb,'\\x00'::bytea,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,kind,key,((Number)next.get("v")).intValue(),json,a.actorId(),now,ref);
   audit(c,a,null,configOperation(kind,"propose"),command,ref);
   return new Result(id,false);
  });
 }
 /** Name in the command audit of a step of a setting. The archive connection keeps its own name; the other kinds share one, and the command id leads to the row. */
 private static String configOperation(Object kind,String step){return ("PACS_CONNECTION".equals(kind)?"m12.pacs_connection.":"m12.config.")+step;}
 /** Approval activates the version and retires the previous ACTIVE one of the same kind and key, atomically. The approver differs from the drafter, unless the hospital allows one
  *  person (rule imaging.lists_second_person); the archive connection always needs two, it decides where the images of patients are sent. */
 public Result approveConfig(TrustedAccessContext a,UUID configId,Instant now){
  needAny(a,"imaging:config-approve",SETTINGS_APPROVE);
  return tx((c,ref)->{
   var cfg=one(c,"SELECT config_kind,config_key,command_id,status,drafted_by,approved_by FROM imaging_config_items WHERE config_id=?",configId);
   if(cfg==null)throw new ImagingRefusal("not_found");
   if("ACTIVE".equals(cfg.get("status"))&&a.actorId().toString().equals(cfg.get("approvedBy")))return new Result(configId,true);
   if(!"DRAFT".equals(cfg.get("status")))throw new ImagingRefusal("illegal_state");
   boolean alone=a.actorId().toString().equals(cfg.get("draftedBy"));
   if(alone&&org.medicuria.workflowrules.WorkflowRules.on(c,a,"PACS_CONNECTION".equals(cfg.get("configKind"))?WorkflowRule.IMAGING_ARCHIVE_SECOND_PERSON:WorkflowRule.IMAGING_LISTS_SECOND_PERSON))throw new ImagingRefusal("separation_of_duties");
   exec(c,"UPDATE imaging_config_items SET status='RETIRED',retired_by=?,retired_at=? WHERE config_kind=? AND config_key=? AND status='ACTIVE'",a.actorId(),now,cfg.get("configKind"),cfg.get("configKey"));
   if(exec(c,"UPDATE imaging_config_items SET status='ACTIVE',approved_by=?,approved_at=?,approve_authorization_ref=? WHERE config_id=? AND status='DRAFT'",a.actorId(),now,ref,configId)!=1)throw new ImagingRefusal("illegal_state");
   // Another worklist server does not know the booked examinations yet.
   if("PACS_CONNECTION".equals(cfg.get("configKind"))){
    exec(c,"UPDATE imaging_worklist_entries SET revision=revision+1,updated_at=? WHERE wanted='PRESENT'",now);
   }
   audit(c,a,null,configOperation(cfg.get("configKind"),"approve"),uid(cfg.get("commandId")),ref);
   if(alone)audit(c,a,null,"m12.config.one_person",uid(cfg.get("commandId")),ref);
   return new Result(configId,false);
  });
 }
 /** Takes a setting out of use. Needs imaging:config-approve or imaging:settings_approve. Retiring it again changes nothing. */
 public Result retireConfig(TrustedAccessContext a,UUID configId,Instant now){
  needAny(a,"imaging:config-approve",SETTINGS_APPROVE);
  return tx((c,ref)->{
   var cfg=one(c,"SELECT config_kind,command_id,status FROM imaging_config_items WHERE config_id=?",configId);
   if(cfg==null)throw new ImagingRefusal("not_found");
   if("RETIRED".equals(cfg.get("status")))return new Result(configId,true);
   if(exec(c,"UPDATE imaging_config_items SET status='RETIRED',retired_by=?,retired_at=? WHERE config_id=? AND status IN ('DRAFT','ACTIVE')",a.actorId(),now,configId)!=1)throw new ImagingRefusal("illegal_state");
   audit(c,a,null,configOperation(cfg.get("configKind"),"retire"),uid(cfg.get("commandId")),ref);
   return new Result(configId,false);
  });
 }
 public List<Map<String,Object>> listConfig(TrustedAccessContext a,String kind){
  needAny(a,"imaging:read",SETTINGS_PROPOSE,SETTINGS_APPROVE);
  if(!CONFIG_KINDS.contains(kind))throw new ImagingRefusal("invalid_configuration");
  // draftedByMe with ownProposalAllowed: whether the drafter may approve their own draft (enforced on approval); the flags let the screen not offer it.
  return tx((c,ref)->{
   var items=mine(rows(c,"SELECT config_id,config_kind,config_key,version,status,content,drafted_by,drafted_at,approved_by,approved_at,retired_at FROM imaging_config_items WHERE config_kind=? ORDER BY config_key,version",kind),"draftedBy","draftedByMe",a);
   boolean own=!org.medicuria.workflowrules.WorkflowRules.on(c,a,"PACS_CONNECTION".equals(kind)?WorkflowRule.IMAGING_ARCHIVE_SECOND_PERSON:WorkflowRule.IMAGING_LISTS_SECOND_PERSON);
   for(var i:items)i.put("ownProposalAllowed",own);
   putNames(c,items,"draftedBy");
   return items;
  });
 }

 // ---- S02 request and screening ---------------------------------------------------------------------------------------------------------------------------
 public Result createRequest(TrustedAccessContext a,UUID command,RequestInput in,Instant now){return createRequest(a,command,in,null,now);}
 /** confirmReason: why the doctor clears the examination although the patient is, or may be, pregnant. The doctor decides; the reason is kept (V1247). */
 public Result createRequest(TrustedAccessContext a,UUID command,RequestInput in,String confirmReason,Instant now){
  need(a,"imaging:request");
  if(in==null||in.patientId()==null||in.encounterId()==null||!PROC_SYSTEMS.contains(in.procedureSystem())||in.procedureCode()==null||!CODE.matcher(in.procedureCode()).matches()
     ||in.procedureDisplay()==null||in.procedureDisplay().isBlank()||in.procedureDisplay().length()>200||in.modalityCode()==null||!MODALITY.matcher(in.modalityCode()).matches()
     ||!PRIORITIES.contains(in.priority())||in.indication()==null||in.indication().isBlank()||in.indication().length()>1000
     ||!SCREENING_OUTCOMES.contains(in.screeningOutcome())||in.screeningAnswers()==null)throw new ImagingRefusal("invalid_request");
  if(confirmReason!=null&&(confirmReason.strip().length()<3||confirmReason.strip().length()>500))throw new ImagingRefusal("invalid_request");
  String answers=ImagingJson.render(in.screeningAnswers());
  if(answers.length()>15000)throw new ImagingRefusal("invalid_request");
  return tx((c,ref)->{
   var done=one(c,"SELECT request_id,patient_id,modality_code,requester_id FROM imaging_requests WHERE command_id=?",command);
   if(done!=null){
    if(!in.patientId().toString().equals(done.get("patientId"))||!in.modalityCode().equals(done.get("modalityCode"))||!a.actorId().toString().equals(done.get("requesterId")))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("requestId")),true);
   }
   checkPatient(c,in.patientId());
   if(org.medicuria.registration.api.DeathMarks.deceased(c,a.tenantId(),in.patientId()))throw new ImagingRefusal("patient_deceased");
   var protocol=one(c,"SELECT config_id,content FROM imaging_config_items WHERE config_kind='SCREENING_PROTOCOL' AND config_key=? AND status='ACTIVE'",in.modalityCode());
   if(protocol==null)throw new ImagingRefusal("screening_protocol_not_configured");
   // Every question of the approved protocol needs an explicit answer: a screening is never sent with a question left blank (audit W3-02).
   for(String q:screeningQuestionCodes(protocol.get("content"))){
    Object answer=in.screeningAnswers().get(q);
    if(!(answer instanceof String t)||t.isBlank())throw new ImagingRefusal("screening_incomplete");
   }
   // Pregnant, perhaps pregnant or not known, and cleared all the same: the doctor says why. Any other outcome goes to the safety review.
   if("CLEARED".equals(in.screeningOutcome())&&confirmReason==null)for(String q:pregnancyQuestionCodes(protocol.get("content")))
    if(!SAID_NO.contains(String.valueOf(in.screeningAnswers().get(q)).strip().toUpperCase(Locale.ROOT)))throw new ImagingRefusal("screening_reason_required");
   var acc=one(c,"INSERT INTO imaging_accession_counters (tenant_id,facility_id,next_value) VALUES (?,?,2) ON CONFLICT (tenant_id,facility_id) DO UPDATE SET next_value=imaging_accession_counters.next_value+1 RETURNING lpad((next_value-1)::text,12,'0') AS accession",a.tenantId(),a.facilityId());
   UUID id=UUID.randomUUID();
   // Only an explicit CLEARED by the requester skips review; NOT_CLEARED, UNKNOWN and REFERRED go to an independent reviewer.
   String screening="CLEARED".equals(in.screeningOutcome())?"CLEARED":"PENDING_REVIEW";
   exec(c,"INSERT INTO imaging_requests (tenant_id,facility_id,request_id,command_id,patient_id,encounter_id,requester_id,accession_number,procedure_system,procedure_code,procedure_display,modality_code,priority,indication,contrast_required,screening_config_id,screening_answers,screening_state,lifecycle_state,version,created_at,updated_at,authorization_ref,screening_confirm_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,'REQUESTED',1,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,in.patientId(),in.encounterId(),a.actorId(),acc.get("accession"),in.procedureSystem(),in.procedureCode(),in.procedureDisplay().strip(),in.modalityCode(),in.priority(),
    in.indication().strip(),in.contrastRequired(),uid(protocol.get("configId")),answers,screening,now,now,ref,confirmReason==null?null:confirmReason.strip());
   event(c,a,ref,id,command,"REQUESTED",now,m("screeningState",screening,"modality",in.modalityCode(),"priority",in.priority()));
   outbox(c,a,ref,id,1,"imaging.requested",command,m("requestId",id.toString(),"accessionNumber",acc.get("accession"),"patientId",in.patientId().toString(),"modality",in.modalityCode(),"priority",in.priority()));
   return new Result(id,false);
  });
 }
 /** Failed or uncertain screening is routed to an authorized reviewer who is NOT the requester (database-enforced). The decision is recorded, never computed. */
 public Result reviewScreening(TrustedAccessContext a,UUID command,UUID requestId,String decision,String reasonCode,Instant now){
  need(a,"imaging:screening-review");
  if(!Set.of("APPROVED","DECLINED").contains(decision)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_review");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"SCREENING_REVIEWED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);
   if(!"PENDING_REVIEW".equals(r.screening()))throw new ImagingRefusal("illegal_state");
   // Setting (default off since V1232): while it is on, a risky screening is reviewed by someone other than the requester; the database checks it again.
   if(a.actorId().equals(r.requesterId())&&settingsCurrent(c).rules().riskyScreeningSecondPerson())throw new ImagingRefusal("separation_of_duties");
   exec(c,"INSERT INTO imaging_screening_reviews (tenant_id,facility_id,review_id,command_id,request_id,reviewer_id,decision,reason_code,reviewed_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,requestId,a.actorId(),decision,reasonCode,now,ref);
   String state="APPROVED".equals(decision)?"REVIEW_APPROVED":"REVIEW_DECLINED";
   if(exec(c,"UPDATE imaging_requests SET screening_state=?,version=?,updated_at=? WHERE request_id=? AND version=?",state,r.version()+1,now,requestId,r.version())!=1)throw new ImagingRefusal("stale_version");
   event(c,a,ref,requestId,command,"SCREENING_REVIEWED",now,m("decision",decision,"reasonCode",reasonCode));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.screening_reviewed",command,m("requestId",requestId.toString(),"decision",decision));
   return new Result(requestId,false);
  });
 }

 // ---- Item 118: safety screening asked again when the patient arrives (V1187) ------------------------------------------------------------------------
 /** What the arrival form sends: the protocol answers, the three allergy questions and the outcome the staff member chose (CLEARED or REVIEW). */
 public record ArrivalScreeningInput(Map<String,Object> answers,Boolean allergyContrast,Boolean allergyDrugs,Boolean allergyLatex,String allergyNote,String outcome){}
 /**
  * Records the arrival screening. The outcome is the staff member's decision, never computed here; a REVIEW blocks the scan until someone
  * with imaging:screening-review decides. Ledger event and outbox are written in the same transaction.
  */
 public Result recordArrivalScreening(TrustedAccessContext a,UUID command,UUID requestId,Integer expectedVersion,ArrivalScreeningInput in,Instant now){
  need(a,"imaging:acquire");
  if(in==null||in.answers()==null||in.answers().size()>100||!Set.of("CLEARED","REVIEW").contains(in.outcome())
   ||in.allergyContrast()==null||in.allergyDrugs()==null||in.allergyLatex()==null
   ||(in.allergyNote()!=null&&in.allergyNote().length()>500))throw new ImagingRefusal("invalid_screening");
  // An answered allergy is a reason to look again: a CLEARED outcome with a recorded allergy needs a note saying why it is safe.
  if("CLEARED".equals(in.outcome())&&(in.allergyContrast()||in.allergyDrugs()||in.allergyLatex())&&(in.allergyNote()==null||in.allergyNote().isBlank()))throw new ImagingRefusal("invalid_screening");
  for(var e:in.answers().entrySet())if(!KEY.matcher(e.getKey()).matches()||!(e.getValue() instanceof String t)||t.isBlank()||t.length()>200)throw new ImagingRefusal("invalid_screening");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"ARRIVAL_SCREENED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);versionMatches(r,expectedVersion);
   if(!Set.of("REQUESTED","SCHEDULED").contains(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   if("CLEARED".equals(in.outcome())){
    // Answers held for the radiologist, or declined, are never cleared by asking again: only the review lets the scan go ahead. The V1690 trigger checks it again.
    var held=one(c,"SELECT outcome FROM imaging_arrival_screenings WHERE request_id=? ORDER BY recorded_at DESC,screening_id DESC LIMIT 1",requestId);
    if(held!=null&&Set.of("REVIEW","DECLINED").contains(str(held.get("outcome"))))throw new ImagingRefusal("arrival_screening_not_cleared");
    // Pregnant, or perhaps: the note says why the scan may go ahead, unless the doctor who asked wrote it already. Ultrasound uses no radiation.
    if((in.allergyNote()==null||in.allergyNote().isBlank())&&!"US".equals(r.modality())
      &&in.answers().entrySet().stream().anyMatch(e->PREGNANCY.matcher(e.getKey()).find()&&!NOT_PREGNANT.contains(String.valueOf(e.getValue()).strip().toUpperCase(Locale.ROOT)))
      &&one(c,"SELECT screening_confirm_reason FROM imaging_requests WHERE request_id=?",requestId).get("screeningConfirmReason")==null)throw new ImagingRefusal("screening_reason_required");
    // An MRI scanner pulls and heats metal: the note says why this implant is safe (V1694, a setting; the trigger checks it again).
    if((in.allergyNote()==null||in.allergyNote().isBlank())&&"MR".equals(r.modality())
      &&in.answers().entrySet().stream().anyMatch(e->IMPLANT.matcher(e.getKey()).find()&&!NOT_PREGNANT.contains(String.valueOf(e.getValue()).strip().toUpperCase(Locale.ROOT)))
      &&settingsCurrent(c).rules().mriImplantNoteRequired())throw new ImagingRefusal("implant_reason_required");
   }
   exec(c,"INSERT INTO imaging_arrival_screenings (tenant_id,facility_id,screening_id,command_id,request_id,kind,outcome,answers,allergy_contrast,allergy_drugs,allergy_latex,allergy_note,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,'ARRIVAL',?,?::jsonb,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,requestId,in.outcome(),ImagingJson.render(in.answers()),in.allergyContrast(),in.allergyDrugs(),in.allergyLatex(),
    in.allergyNote()==null||in.allergyNote().isBlank()?null:in.allergyNote().strip(),a.actorId(),now,ref);
   // The request row moves (version +1) so every open screen sees the change and a stale form is refused.
   int v=touch(c,a,requestId,r,r.lifecycle(),now);
   event(c,a,ref,requestId,command,"ARRIVAL_SCREENED",now,m("outcome",in.outcome()));
   outbox(c,a,ref,requestId,v,"imaging.arrival_screened",command,m("requestId",requestId.toString(),"patientId",r.patientId().toString(),"outcome",in.outcome()));
   return new Result(requestId,false);
  });
 }
 /** The reviewer's decision on an arrival screening waiting for review: CLEARED lets the scan go ahead, DECLINED keeps it refused. */
 public Result reviewArrivalScreening(TrustedAccessContext a,UUID command,UUID requestId,Integer expectedVersion,String decision,String reasonCode,Instant now){
  need(a,"imaging:screening-review");
  if(!Set.of("CLEARED","DECLINED").contains(decision)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_review");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"ARRIVAL_SCREENING_REVIEWED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);versionMatches(r,expectedVersion);
   var latest=one(c,"SELECT outcome,recorded_by FROM imaging_arrival_screenings WHERE request_id=? ORDER BY recorded_at DESC,screening_id DESC LIMIT 1",requestId);
   if(latest==null||!"REVIEW".equals(latest.get("outcome")))throw new ImagingRefusal("illegal_state");
   // Same setting as the order-time screening: while it is on, the reviewer is someone else (the V1232 trigger checks it again).
   if(a.actorId().equals(uid(latest.get("recordedBy")))&&settingsCurrent(c).rules().riskyScreeningSecondPerson())throw new ImagingRefusal("separation_of_duties");
   exec(c,"INSERT INTO imaging_arrival_screenings (tenant_id,facility_id,screening_id,command_id,request_id,kind,outcome,reason_code,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,'REVIEW',?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,requestId,decision,reasonCode,a.actorId(),now,ref);
   int v=touch(c,a,requestId,r,r.lifecycle(),now);
   event(c,a,ref,requestId,command,"ARRIVAL_SCREENING_REVIEWED",now,m("decision",decision,"reasonCode",reasonCode));
   outbox(c,a,ref,requestId,v,"imaging.arrival_screening_reviewed",command,m("requestId",requestId.toString(),"patientId",r.patientId().toString(),"decision",decision));
   return new Result(requestId,false);
  });
 }

 // ---- S03 schedule: a LINK to M02 through the read contract; M12 owns no slots or rooms -----------------------------------------------------------------
 public Result book(TrustedAccessContext a,UUID command,UUID requestId,UUID appointmentRef,Integer expectedVersion,Instant now){
  need(a,"imaging:schedule");
  if(appointmentRef==null)throw new ImagingRefusal("invalid_booking");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"BOOKED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);notReturned(r);versionMatches(r,expectedVersion);
   if(!Set.of("REQUESTED","SCHEDULED").contains(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   if(!Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening()))throw new ImagingRefusal(r.screening().equals("REVIEW_DECLINED")?"screening_declined":"screening_pending");
   if(settingsCurrent(c).vettingRequired()&&!"VETTED".equals(r.vettingState()))throw new ImagingRefusal("vetting_required");
   var appt=scheduling.appointment(a,appointmentRef).orElseThrow(()->new ImagingRefusal("appointment_not_found"));
   if(!appt.active())throw new ImagingRefusal("appointment_not_active");
   if(!r.patientId().equals(appt.patientId()))throw new ImagingRefusal("appointment_patient_mismatch");
   if(appt.startsAt()==null||appt.endsAt()==null||!appt.endsAt().isAfter(appt.startsAt())||appt.resourceRef()==null)throw new ImagingRefusal("appointment_not_usable");
   // The appointment is for this examination only when the facility has approved its resource for the requested modality and procedure (also enforced by V148).
   var resource=one(c,"SELECT COALESCE(jsonb_typeof(i.content #> ARRAY[r.modality_code,r.procedure_system])='array' AND jsonb_exists(i.content #> ARRAY[r.modality_code,r.procedure_system],r.procedure_code),false) AS performs"
    +" FROM imaging_config_items i JOIN imaging_requests r ON r.tenant_id=i.tenant_id AND r.facility_id=i.facility_id WHERE r.request_id=? AND i.config_kind='SCHEDULING_RESOURCE' AND i.config_key=? AND i.status='ACTIVE'",requestId,appt.resourceRef());
   if(resource==null)throw new ImagingRefusal("imaging_resource_not_configured");
   if(!Boolean.TRUE.equals(resource.get("performs")))throw new ImagingRefusal("appointment_procedure_mismatch");
   var old=one(c,"SELECT booking_id FROM imaging_bookings WHERE request_id=? AND status='ACTIVE' FOR UPDATE",requestId);
   if(old!=null){
    exec(c,"UPDATE imaging_bookings SET status='RELEASED',released_by=?,released_at=?,release_reason_code='RESCHEDULED' WHERE booking_id=? AND status='ACTIVE'",a.actorId(),now,uid(old.get("bookingId")));
    event(c,a,ref,requestId,null,"BOOKING_RELEASED",now,m("bookingId",old.get("bookingId"),"reasonCode","RESCHEDULED"));
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_bookings (tenant_id,facility_id,booking_id,command_id,request_id,appointment_ref,resource_ref,starts_at,ends_at,status,booked_by,booked_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,'ACTIVE',?,?,?)",
    a.tenantId(),a.facilityId(),id,command,requestId,appointmentRef,appt.resourceRef(),appt.startsAt(),appt.endsAt(),a.actorId(),now,ref);
   int v=touch(c,a,requestId,r,"SCHEDULED",now,true);
   want(c,a,requestId,"PRESENT",now);
   event(c,a,ref,requestId,command,"BOOKED",now,m("bookingId",id.toString(),"appointmentRef",appointmentRef.toString(),"resourceRef",appt.resourceRef()));
   outbox(c,a,ref,requestId,v,"imaging.scheduled",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"modality",r.modality(),
    "appointmentRef",appointmentRef.toString(),"startsAt",appt.startsAt().toString()));
   return new Result(id,false);
  });
 }

 /**
  * M02 may cancel or close the appointment after it was linked. A definite cancellation refuses the acquisition until the examination is linked to a live appointment.
  * An M02 outage does not stop the department recording an examination that took place: the ledger says the check could not be made.
  */
 private String recheckAppointment(Connection c,TrustedAccessContext a,UUID requestId,UUID patient) throws SQLException {
  var booking=one(c,"SELECT appointment_ref FROM imaging_bookings WHERE request_id=? AND status='ACTIVE'",requestId);
  if(booking==null)throw new ImagingRefusal("illegal_state");
  Optional<SchedulingReadContract.AppointmentView> appt;
  try{appt=scheduling.appointment(a,uid(booking.get("appointmentRef")));}
  catch(ImagingRefusal e){if("scheduling_unavailable".equals(e.code()))return "UNAVAILABLE";throw e;}
  if(appt.isEmpty()||!(appt.get().active()||appt.get().fulfilled()))throw new ImagingRefusal("appointment_not_active");
  if(!patient.equals(appt.get().patientId()))throw new ImagingRefusal("appointment_patient_mismatch");
  return "CURRENT";
 }

 // ---- S04 acquisition worklist: confirm the outcome; the study is a REFERENCE (StudyInstanceUID), counts only ------------------------------------------
 public Result acquire(TrustedAccessContext a,UUID command,UUID requestId,AcquisitionInput in,Integer expectedVersion,Instant now){
  return acquire(a,command,requestId,in,expectedVersion,null,now);
 }
 /** Item 119: the same, naming the machine used (optional; a machine out of service is refused here and by the V1188 trigger). */
 public Result acquire(TrustedAccessContext a,UUID command,UUID requestId,AcquisitionInput in,Integer expectedVersion,UUID machineId,Instant now){
  return acquire(a,command,requestId,in,expectedVersion,machineId,null,now);
 }
 /** {@code paymentOverrideReason}: why a patient who was not checked in is scanned before the examination is paid (V1249). */
 public Result acquire(TrustedAccessContext a,UUID command,UUID requestId,AcquisitionInput in,Integer expectedVersion,UUID machineId,String paymentOverrideReason,Instant now){
  need(a,"imaging:acquire");
  if(in==null||in.studyInstanceUid()!=null&&(in.studyInstanceUid().length()>64||!STUDY_UID.matcher(in.studyInstanceUid()).matches())||!Set.of("COMPLETED","PARTIAL").contains(in.outcome())
     ||in.modalityCode()!=null&&!MODALITY.matcher(in.modalityCode()).matches()||in.seriesCount()<0||in.seriesCount()>10000||in.instanceCount()<0||in.instanceCount()>1000000
     ||in.performedAt()==null||in.performedAt().isAfter(now.plusSeconds(300))||!in.identityConfirmed())throw new ImagingRefusal("invalid_acquisition");
  // Contrast: an agent is named whenever contrast was given; volume and agent only then. Dose values are non-negative (recorded, never judged).
  if((in.rejectedCount()==null)!=(in.rejectReasonCode()==null)||(in.rejectedCount()!=null&&(in.rejectedCount()<1||in.rejectedCount()>100000||!REASON.matcher(in.rejectReasonCode()).matches())))throw new ImagingRefusal("invalid_acquisition");
   if(Boolean.TRUE.equals(in.contrastGiven())&&(in.contrastAgent()==null||in.contrastAgent().isBlank()||in.contrastAgent().strip().length()>120)
     ||!Boolean.TRUE.equals(in.contrastGiven())&&(in.contrastAgent()!=null||in.contrastVolumeMl()!=null)
     ||badNumber(in.contrastVolumeMl())||badNumber(in.ctdiVolMgy())||badNumber(in.dlpMgyCm())||badNumber(in.dapGyCm2())||in.fluoroSeconds()!=null&&(in.fluoroSeconds()<0||in.fluoroSeconds()>86400))throw new ImagingRefusal("invalid_acquisition");
  String unpaidReason=ServicePayment.reason(paymentOverrideReason);
  if(!ServicePayment.validReason(unpaidReason))throw new ImagingRefusal("invalid_acquisition");
  // A scan without a check-in asks about the payment here; a patient who was checked in passed it at the door.
  final ServicePayment.Ground ground=paymentGround(a,requestId,true,unpaidReason);
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"ACQUIRED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);notReturned(r);versionMatches(r,expectedVersion);
   // Walk-in (order-flow setting, V498; on unless the hospital turned it off): a request whose screening is cleared is performed without an appointment.
   boolean walkIn="REQUESTED".equals(r.lifecycle())&&Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening())&&org.medicuria.orderflow.OrderFlowSettings.current(c).imagingWalkIn();
   if(walkIn&&settingsCurrent(c).vettingRequired()&&!"VETTED".equals(r.vettingState()))throw new ImagingRefusal("vetting_required");
   if(!walkIn&&"REQUESTED".equals(r.lifecycle())&&!Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening()))throw new ImagingRefusal(r.screening().equals("REVIEW_DECLINED")?"screening_declined":"screening_pending");
   if(!walkIn&&!"SCHEDULED".equals(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   checkPatient(c,r.patientId());
   // Item 118 (patient safety, never a setting): no scan while the safety screening asked at arrival waits for review or was declined. V1187 checks it again.
   var arrival=one(c,"SELECT outcome FROM imaging_arrival_screenings WHERE request_id=? ORDER BY recorded_at DESC,screening_id DESC LIMIT 1",requestId);
   if(arrival!=null&&Set.of("REVIEW","DECLINED").contains(str(arrival.get("outcome"))))throw new ImagingRefusal("arrival_screening_not_cleared");
   // Setting (V1247, off by default: the screen warns); the database checks it again.
   if(arrival==null&&Boolean.TRUE.equals(settingsCurrent(c).rules().arrivalQuestionsRequired()))throw new ImagingRefusal("arrival_screening_required");
   // Setting (V1350, off by default); the database checks it again.
   if(machineId==null&&settingsCurrent(c).rules().machineRequired())throw new ImagingRefusal("machine_required");
   // Item 119: the machine must be in the register and not out of service.
   if(machineId!=null){
    var machine=one(c,"SELECT state_code FROM imaging_machines WHERE machine_id=?",machineId);
    if(machine==null)throw new ImagingRefusal("invalid_acquisition");
    if("OUT_OF_SERVICE".equals(machine.get("stateCode")))throw new ImagingRefusal("machine_out_of_service");
   }
   // A request that needs contrast must say whether it was given: an unanswered contrast question is refused, not stored as "no".
   var contrastRequired=one(c,"SELECT contrast_required FROM imaging_requests WHERE request_id=?",requestId);
   if(contrastRequired!=null&&Boolean.TRUE.equals(contrastRequired.get("contrastRequired"))&&in.contrastGiven()==null)throw new ImagingRefusal("contrast_answer_required");
   String study=in.studyInstanceUid()==null?studyUidFor(requestId):in.studyInstanceUid(),modality=in.modalityCode()==null?r.modality():in.modalityCode();
   if(ground.refusal()!=null)throw new ImagingRefusal(ground.refusal());
   ServicePayment.record(c,a,"M12",ref,ServicePayment.IMAGING,requestId,r.patientId(),command,ground,now);
   String appointmentCheck=walkIn?"WALK_IN":recheckAppointment(c,a,requestId,r.patientId());
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_acquisitions (tenant_id,facility_id,acquisition_id,command_id,request_id,performed_by,outcome,modality_code,study_instance_uid,number_of_series,number_of_instances,identity_confirmed,performed_at,recorded_at,authorization_ref,"
    +"contrast_given,contrast_agent,contrast_volume_ml,ctdi_vol_mgy,dlp_mgy_cm,dap_gy_cm2,fluoro_seconds,machine_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,true,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,requestId,a.actorId(),in.outcome(),modality,study,in.seriesCount(),in.instanceCount(),in.performedAt(),now,ref,
    in.contrastGiven(),in.contrastAgent()==null?null:in.contrastAgent().strip(),in.contrastVolumeMl(),in.ctdiVolMgy(),in.dlpMgyCm(),in.dapGyCm2(),in.fluoroSeconds(),machineId);
   int v=touch(c,a,requestId,r,"ACQUIRED",now);
   if(!walkIn)want(c,a,requestId,"ABSENT",now); // a walk-in was never on the scanner worklist
   if(in.rejectedCount()!=null)insertRepeat(c,a,ref,command,requestId,in.rejectReasonCode(),in.rejectedCount(),null,now);
   event(c,a,ref,requestId,command,"ACQUIRED",now,m("acquisitionId",id.toString(),"outcome",in.outcome(),"studyInstanceUid",study,"appointmentCheck",appointmentCheck));
   outbox(c,a,ref,requestId,v,"imaging.acquired",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"studyInstanceUid",study,"outcome",in.outcome()));
   return new Result(id,false);
  });
 }

 // ---- cancellation (before acquisition only) ----------------------------------------------------------------------------------------------------------
 public Result cancel(TrustedAccessContext a,UUID command,UUID requestId,String reasonCode,Integer expectedVersion,Instant now){
  need(a,"imaging:cancel");
  if(reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_reason");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"CANCELLED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);versionMatches(r,expectedVersion);
   if(!Set.of("REQUESTED","SCHEDULED").contains(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   var booking=one(c,"SELECT booking_id FROM imaging_bookings WHERE request_id=? AND status='ACTIVE' FOR UPDATE",requestId);
   if(booking!=null){
    exec(c,"UPDATE imaging_bookings SET status='RELEASED',released_by=?,released_at=?,release_reason_code=? WHERE booking_id=? AND status='ACTIVE'",a.actorId(),now,reasonCode,uid(booking.get("bookingId")));
    event(c,a,ref,requestId,null,"BOOKING_RELEASED",now,m("bookingId",booking.get("bookingId"),"reasonCode",reasonCode));
   }
   if(exec(c,"UPDATE imaging_requests SET cancelled_at=?,cancelled_by=?,cancel_reason_code=?,version=?,updated_at=? WHERE request_id=? AND version=?",now,a.actorId(),reasonCode,r.version()+1,now,requestId,r.version())!=1)throw new ImagingRefusal("stale_version");
   if(booking!=null)want(c,a,requestId,"ABSENT",now);
   event(c,a,ref,requestId,command,"CANCELLED",now,m("reasonCode",reasonCode,"fromState",r.lifecycle()));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.cancelled",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"reasonCode",reasonCode));
   return new Result(requestId,false);
  });
 }

 // ---- S06 report authoring ---------------------------------------------------------------------------------------------------------------------------
 private static void validateReport(ReportInput in){
  if(in==null||in.findings()==null||in.impression()==null||in.comparison()==null||in.findings().length()>20000||in.impression().length()>4000||in.comparison().length()>4000
     ||(in.criticalDefinitionId()!=null&&!in.criticalFinding()))throw new ImagingRefusal("invalid_report");
 }
 /** New report version as a DRAFT. With amendsVersionId it is an AMENDMENT of the latest VERIFIED version (the verified text is never touched). */
 public Result draftReport(TrustedAccessContext a,UUID command,UUID requestId,ReportInput in,UUID amendsVersionId,String amendmentReasonCode,Instant now){
  need(a,"imaging:report");validateReport(in);
  if((amendsVersionId==null)!=(amendmentReasonCode==null)||(amendmentReasonCode!=null&&!REASON.matcher(amendmentReasonCode).matches()))throw new ImagingRefusal("invalid_report");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"REPORT_DRAFTED",requestId)!=null){
    var v=one(c,"SELECT version_id FROM imaging_report_versions WHERE command_id=?",command);
    return new Result(uid(v.get("versionId")),true);
   }
   liveRequest(r);
   if(!Set.of("ACQUIRED","REPORTED","VERIFIED").contains(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   // V870 setting "Sonographer writes preliminary echography reports" (default on): when off, an ultrasound report is drafted only by a
   // reporting radiologist (imaging:verify). A capability rule, so Java only; verification by a second person is unchanged.
   if("US".equals(r.modality())&&!a.capabilities().contains("imaging:verify")&&!settingsCurrent(c).rules().sonographerPreliminaryReports())
    throw new ImagingRefusal("sonographer_reports_off");
   var tpl=one(c,"SELECT config_id FROM imaging_config_items WHERE config_kind='REPORT_TEMPLATE' AND config_key=? AND status='ACTIVE'",r.modality());
   if(tpl==null)throw new ImagingRefusal("report_template_not_configured");
   var next=one(c,"SELECT COALESCE(max(version_no),0)+1 AS n FROM imaging_report_versions WHERE request_id=?",requestId);
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_report_versions (tenant_id,facility_id,version_id,command_id,request_id,version_no,kind,amends_version_id,amendment_reason_code,status,template_config_id,findings,impression,comparison,critical_finding,critical_definition_id,author_id,authored_at,row_version,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,1,?)",
    a.tenantId(),a.facilityId(),id,command,requestId,((Number)next.get("n")).intValue(),amendsVersionId==null?"ORIGINAL":"AMENDMENT",amendsVersionId,amendmentReasonCode,uid(tpl.get("configId")),
    in.findings(),in.impression(),in.comparison(),in.criticalFinding(),in.criticalDefinitionId(),a.actorId(),now,ref);
   event(c,a,ref,requestId,command,"REPORT_DRAFTED",now,m("versionId",id.toString(),"kind",amendsVersionId==null?"ORIGINAL":"AMENDMENT"));
   return new Result(id,false);
  });
 }
 private record Ver(UUID requestId,UUID authorId,String status,String kind,int rowVersion,boolean critical,UUID criticalDefinition){}
 private Ver version(Connection c,UUID versionId,boolean lock) throws SQLException {
  var v=one(c,"SELECT request_id,author_id,status,kind,row_version,critical_finding,critical_definition_id FROM imaging_report_versions WHERE version_id=?"+(lock?" FOR UPDATE":""),versionId);
  if(v==null)throw new ImagingRefusal("not_found");
  return new Ver(uid(v.get("requestId")),uid(v.get("authorId")),str(v.get("status")),str(v.get("kind")),((Number)v.get("rowVersion")).intValue(),(Boolean)v.get("criticalFinding"),uid(v.get("criticalDefinitionId")));
 }
 /** Request row first, then the version row: the same order in every report command so two verifiers or an author and a verifier cannot deadlock. */
 private Ver lockVersion(Connection c,UUID versionId) throws SQLException {
  Ver peek=version(c,versionId,false);
  lockRequest(c,peek.requestId());
  // The request row lock is the serialization point for every report command of that request. The version row is re-read (not locked): under FORCE RLS a FOR UPDATE
  // lock would hide rows that no UPDATE policy admits for this actor, and the guarded UPDATE statements already carry status and row_version predicates.
  return version(c,versionId,false);
 }
 /** Changes the text of a report. Needs imaging:report. Only the author, only while it is a draft, and only on the version the author has on screen. */
 public Result editDraft(TrustedAccessContext a,UUID command,UUID versionId,ReportInput in,Integer expectedRowVersion,Instant now){
  need(a,"imaging:report");validateReport(in);
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_EDITED",v.requestId())!=null)return new Result(versionId,true);
   if(!a.actorId().equals(v.authorId()))throw new ImagingRefusal("permission_denied");
   if(!"DRAFT".equals(v.status()))throw new ImagingRefusal("illegal_state");
   if(expectedRowVersion==null||expectedRowVersion!=v.rowVersion())throw new ImagingRefusal("stale_version");
   if(exec(c,"UPDATE imaging_report_versions SET findings=?,impression=?,comparison=?,critical_finding=?,critical_definition_id=?,row_version=? WHERE version_id=? AND status='DRAFT' AND row_version=?",
      in.findings(),in.impression(),in.comparison(),in.criticalFinding(),in.criticalDefinitionId(),v.rowVersion()+1,versionId,v.rowVersion())!=1)throw new ImagingRefusal("stale_version");
   event(c,a,ref,v.requestId(),command,"REPORT_EDITED",now,m("versionId",versionId.toString()));
   return new Result(versionId,false);
  });
 }
 /** Submit for verification. A critical finding is escalated through the M37 outbox at submission, not held back until verification. */
 public Result submitReport(TrustedAccessContext a,UUID command,UUID versionId,Integer expectedRowVersion,Instant now){
  need(a,"imaging:report");
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_SUBMITTED",v.requestId())!=null)return new Result(versionId,true);
   Req r=lockRequest(c,v.requestId());
   if(!a.actorId().equals(v.authorId()))throw new ImagingRefusal("permission_denied");
   liveRequest(r);
   if(!"DRAFT".equals(v.status()))throw new ImagingRefusal("illegal_state");
   if(expectedRowVersion==null||expectedRowVersion!=v.rowVersion())throw new ImagingRefusal("stale_version");
   var text=one(c,"SELECT btrim(findings)<>'' AND btrim(impression)<>'' AS complete FROM imaging_report_versions WHERE version_id=?",versionId);
   if(!Boolean.TRUE.equals(text.get("complete")))throw new ImagingRefusal("report_incomplete");
   int rv=v.rowVersion()+1;
   if(exec(c,"UPDATE imaging_report_versions SET status='SUBMITTED',submitted_at=?,row_version=? WHERE version_id=? AND status='DRAFT' AND row_version=?",now,rv,versionId,v.rowVersion())!=1)throw new ImagingRefusal("stale_version");
   if("ORIGINAL".equals(v.kind())&&"ACQUIRED".equals(r.lifecycle()))touch(c,a,v.requestId(),r,"REPORTED",now);
   event(c,a,ref,v.requestId(),command,"REPORT_SUBMITTED",now,m("versionId",versionId.toString(),"kind",v.kind(),"critical",v.critical()));
   outbox(c,a,ref,versionId,rv,"imaging.report_submitted",command,m("requestId",v.requestId().toString(),"reportVersionId",versionId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"critical",v.critical()));
   if(v.critical()){
    event(c,a,ref,v.requestId(),null,"CRITICAL_FINDING_FLAGGED",now,m("versionId",versionId.toString(),"definitionId",v.criticalDefinition()==null?null:v.criticalDefinition().toString()));
    outbox(c,a,ref,versionId,rv,"imaging.critical_finding",command,m("requestId",v.requestId().toString(),"reportVersionId",versionId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),
     "definitionId",v.criticalDefinition()==null?null:v.criticalDefinition().toString(),"requestingClinicianId",r.requesterId().toString()));
    createCriticalAlert(c,a,ref,versionId,v.requestId(),r.patientId(),r.requesterId(),command,now);
   }
   return new Result(versionId,false);
  });
 }
 /** S07 verification: the verifier differs from the author when the hospital asks for a second reader (here and in the database, V1219); a lost race on the same version admits exactly one verifier. */
 public Result verifyReport(TrustedAccessContext a,UUID command,UUID versionId,Integer expectedRowVersion,Instant now){
  need(a,"imaging:verify");
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_VERIFIED",v.requestId())!=null)return new Result(versionId,true);
   Req r=lockRequest(c,v.requestId());
   if(a.actorId().equals(v.authorId())&&org.medicuria.workflowrules.WorkflowRules.on(c,a,WorkflowRule.IMAGING_REPORT_SECOND_READER))throw new ImagingRefusal("separation_of_duties");
   if(!"SUBMITTED".equals(v.status()))throw new ImagingRefusal(Set.of("VERIFIED","RETURNED").contains(v.status())?"report_already_decided":"illegal_state");
   if(expectedRowVersion==null||expectedRowVersion!=v.rowVersion())throw new ImagingRefusal("stale_version");
   int rv=v.rowVersion()+1;
   if(exec(c,"UPDATE imaging_report_versions SET status='VERIFIED',verified_by=?,verified_at=?,verify_authorization_ref=?,row_version=? WHERE version_id=? AND status='SUBMITTED' AND row_version=?",
      a.actorId(),now,ref,rv,versionId,v.rowVersion())!=1)throw new ImagingRefusal("report_already_decided");
   if("ORIGINAL".equals(v.kind())&&"REPORTED".equals(r.lifecycle()))touch(c,a,v.requestId(),r,"VERIFIED",now);
   event(c,a,ref,v.requestId(),command,"REPORT_VERIFIED",now,m("versionId",versionId.toString(),"kind",v.kind()));
   outbox(c,a,ref,versionId,rv,"AMENDMENT".equals(v.kind())?"imaging.report_amended":"imaging.report_verified",command,
    m("requestId",v.requestId().toString(),"reportVersionId",versionId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"critical",v.critical(),
     "requestingClinicianId",r.requesterId().toString(),
     // The doctor hears with the correction that the patient was given an earlier version (V1692).
     "patientHoldsOlderReport","AMENDMENT".equals(v.kind())&&one(c,"SELECT 1 AS older WHERE imaging_patient_report_version(?,?,?)<imaging_current_report_version(?,?,?)",a.tenantId(),a.facilityId(),v.requestId(),a.tenantId(),a.facilityId(),v.requestId())!=null));
   return new Result(versionId,false);
  });
 }
 /**
  * The requesting clinician confirms receipt of the current verified report. Each version needs its own receipt, so an amendment returns to the clinician's results list
  * even when the report it corrects was already acknowledged (FHIR DiagnosticReport status amended).
  */
 public Result acknowledgeReport(TrustedAccessContext a,UUID command,UUID versionId,Instant now){
  need(a,"imaging:request");
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_ACKNOWLEDGED",v.requestId())!=null)return new Result(versionId,true);
   Req r=lockRequest(c,v.requestId());
   // The doctor who asked, or a doctor with the patient in care: the event says in which capacity.
   boolean own=a.actorId().equals(r.requesterId());
   if(!own&&!a.permittedPatientIds().contains(r.patientId()))throw new ImagingRefusal("permission_denied");
   if(!"VERIFIED".equals(v.status()))throw new ImagingRefusal("illegal_state");
   var latest=one(c,"SELECT version_id FROM imaging_report_versions WHERE request_id=? AND status='VERIFIED' ORDER BY version_no DESC LIMIT 1",v.requestId());
   if(!versionId.equals(uid(latest.get("versionId"))))throw new ImagingRefusal("stale_version");
   if(one(c,"SELECT 1 AS done FROM imaging_events WHERE request_id=? AND event_type='REPORT_ACKNOWLEDGED' AND detail->>'versionId'=? AND (actor_id=? OR ?)",v.requestId(),versionId.toString(),a.actorId(),!own)!=null)return new Result(versionId,true);
   event(c,a,ref,v.requestId(),command,"REPORT_ACKNOWLEDGED",now,m("versionId",versionId.toString(),"kind",v.kind(),"capacity",own?"REQUESTER":"CARE_TEAM"));
   return new Result(versionId,false);
  });
 }
 /**
  * Sends a report back to its author with a reason instead of verifying it. Needs imaging:verify; not the author while the hospital asks for a second reader.
  * On a draft its author left behind, a colleague closes it the same way and writes the next version (V1420): the text stays under the name of who wrote it.
  */
 public Result returnReport(TrustedAccessContext a,UUID command,UUID versionId,String reasonCode,Integer expectedRowVersion,Instant now){
  need(a,"imaging:verify");
  if(reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_reason");
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_RETURNED",v.requestId())!=null)return new Result(versionId,true);
   Req r=lockRequest(c,v.requestId());
   if(a.actorId().equals(v.authorId())&&org.medicuria.workflowrules.WorkflowRules.on(c,a,WorkflowRule.IMAGING_REPORT_SECOND_READER))throw new ImagingRefusal("separation_of_duties");
   boolean takenOver="DRAFT".equals(v.status())&&!a.actorId().equals(v.authorId());
   if(!"SUBMITTED".equals(v.status())&&!takenOver)throw new ImagingRefusal(Set.of("VERIFIED","RETURNED").contains(v.status())?"report_already_decided":"illegal_state");
   if(expectedRowVersion==null||expectedRowVersion!=v.rowVersion())throw new ImagingRefusal("stale_version");
   int rv=v.rowVersion()+1;
   if(exec(c,"UPDATE imaging_report_versions SET status='RETURNED',returned_by=?,returned_at=?,return_reason_code=?,row_version=? WHERE version_id=? AND status=? AND row_version=?",
      a.actorId(),now,reasonCode,rv,versionId,v.status(),v.rowVersion())!=1)throw new ImagingRefusal("report_already_decided");
   event(c,a,ref,v.requestId(),command,"REPORT_RETURNED",now,m("versionId",versionId.toString(),"reasonCode",reasonCode,"draftTakenOver",takenOver));
   outbox(c,a,ref,versionId,rv,"imaging.report_returned",command,m("requestId",v.requestId().toString(),"reportVersionId",versionId.toString(),"accessionNumber",r.accession(),"reasonCode",reasonCode,
    // A finding was told when the report was submitted; a draft never raised one.
    "criticalFinding",v.critical()&&"SUBMITTED".equals(v.status()),"patientId",r.patientId().toString(),"requestingClinicianId",r.requesterId().toString()));
   return new Result(versionId,false);
  });
 }

 // ---- S05 viewer launch. The PACS is called between two short transactions, so a slow PACS never holds the request row. Every outcome is audited, and the
 // study metadata is returned whether or not the PACS answers.
 // Every address handed out has its own committed event: a command that already opened the viewer is refused and no address is stored or replayed. Two concurrent calls with one
 // command meet at the request row and the loser's address is discarded. A refused command may be retried once the PACS is available; a second refusal cannot be audited under
 // the same command (imaging_events_command_once), so it is refused as well.
 private void unusedLaunch(Connection c,TrustedAccessContext a,UUID command,String type,UUID requestId) throws SQLException {
  if(seen(c,a,command,type,requestId)!=null)throw new ImagingRefusal("viewer_launch_already_used");
 }
 private record Study(PacsViewerPort.StudyReference reference,Map<String,Object> metadata){}
 /** Opens the images of a request. The archive is called between two transactions, so no lock is held while it answers. The stored launch can be used once. */
 public Map<String,Object> launchViewer(TrustedAccessContext a,UUID command,UUID requestId,Instant now){
  need(a,"imaging:pacs-launch");
  Study study=tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   unusedLaunch(c,a,command,"PACS_LAUNCHED",requestId);
   var acq=one(c,"SELECT study_instance_uid,number_of_series,number_of_instances,outcome FROM imaging_acquisitions WHERE request_id=?",requestId);
   if(acq==null)throw new ImagingRefusal("study_not_acquired");
   return new Study(new PacsViewerPort.StudyReference(r.accession(),str(acq.get("studyInstanceUid")),r.patientId(),externalIds(c,r.patientId())),
    m("accessionNumber",r.accession(),"studyInstanceUid",acq.get("studyInstanceUid"),"numberOfSeries",acq.get("numberOfSeries"),"numberOfInstances",acq.get("numberOfInstances"),"outcome",acq.get("outcome")));
  });
  var outcome=pacs.launch(a,study.reference());
  return tx((c,ref)->{
   lockRequest(c,requestId);
   String type=outcome.available()?"PACS_LAUNCHED":"PACS_LAUNCH_REFUSED";
   unusedLaunch(c,a,command,"PACS_LAUNCHED",requestId);
   if(!outcome.available())unusedLaunch(c,a,command,type,requestId);
   Map<String,Object> audit=m("reason",outcome.reason());
   outcome.launchId().ifPresent(id->audit.put("jti",id));
   // The row the viewer gateway uses once (V188). 300 seconds is the longest launch token; the token's own expiry is checked as well.
   if(outcome.available()){
    Instant issued=Instant.now();
    exec(c,"INSERT INTO imaging_viewer_launches (tenant_id,facility_id,launch_id,request_id,patient_id,actor_id,study_instance_uid,issued_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),UUID.fromString(outcome.launchId().get()),requestId,study.reference().patientId(),a.actorId(),study.reference().studyInstanceUid(),issued,issued.plusSeconds(300));
   }
   event(c,a,ref,requestId,command,type,now,audit);
   Map<String,Object> pac=m("available",outcome.available(),"reason",outcome.reason());
   outcome.launchReference().ifPresent(l->pac.put("launchReference",l));
   return m("pacs",pac,"study",study.metadata());
  });
 }

 /** Ledger entry of the viewer gateway, in the transaction that uses the launch. */
 static void viewerOpened(Connection c,TrustedAccessContext a,String ref,UUID request,UUID launch,Instant now) throws SQLException {event(c,a,ref,request,null,"VIEWER_OPENED",now,m("jti",launch.toString()));}

 // ---- modality worklist (DICOM PS3.4 Annex K; IHE SWF). The wanted state commits with the booking, acquisition or cancellation; the server is called afterwards under a lease.
 private void want(Connection c,TrustedAccessContext a,UUID request,String state,Instant now) throws SQLException {
  exec(c,"INSERT INTO imaging_worklist_entries AS w (tenant_id,facility_id,request_id,wanted,revision,updated_at) VALUES (?,?,?,?,1,?) ON CONFLICT (tenant_id,facility_id,request_id) DO UPDATE SET wanted=EXCLUDED.wanted,revision=w.revision+1,updated_at=EXCLUDED.updated_at",
   a.tenantId(),a.facilityId(),request,state,now);
 }
 private record Claim(UUID request,UUID lease,long revision,ModalityWorklistPort.WorklistEntry entry){}
 private static Map<String,String> externalIds(Connection c,UUID patient) throws SQLException {
  Map<String,String> out=new LinkedHashMap<>();
  for(var r:rows(c,"SELECT issuer,external_id FROM imaging_patient_identifiers WHERE patient_id=? AND status='ACTIVE'",patient))out.put(str(r.get("issuer")),str(r.get("externalId")));
  return out;
 }
 /** Takes one worklist entry for 30 seconds. When the entry has a newer revision, only the newer one is sent. */
 private Claim claim(Connection c,UUID request) throws SQLException {
  UUID lease=UUID.randomUUID();
  var w=one(c,"UPDATE imaging_worklist_entries SET lease_id=?,lease_until=clock_timestamp()+interval '30 seconds',attempts=attempts+1 WHERE request_id=? AND confirmed_revision<revision AND (lease_until IS NULL OR lease_until<clock_timestamp()) RETURNING wanted,revision",lease,request);
  if(w==null)return null;
  long revision=((Number)w.get("revision")).longValue();
  if("ABSENT".equals(w.get("wanted")))return new Claim(request,lease,revision,null);
  var e=one(c,"SELECT r.accession_number,r.patient_id,r.modality_code,r.procedure_code,r.procedure_display,b.resource_ref,b.starts_at,d.legal_name,d.date_of_birth,d.administrative_sex FROM imaging_requests r"
   +" JOIN imaging_bookings b ON b.tenant_id=r.tenant_id AND b.facility_id=r.facility_id AND b.request_id=r.request_id AND b.status='ACTIVE'"
   +" LEFT JOIN patient_registration_demographics d ON d.tenant_id=r.tenant_id AND d.patient_id=r.patient_id WHERE r.request_id=?",request);
  if(e==null)throw new ImagingRefusal("illegal_state");
  UUID patient=uid(e.get("patientId"));
  return new Claim(request,lease,revision,new ModalityWorklistPort.WorklistEntry(request,str(e.get("accessionNumber")),patient,externalIds(c,patient),str(e.get("legalName")),
   e.get("dateOfBirth")==null?null:java.time.LocalDate.parse(str(e.get("dateOfBirth"))),
   e.get("administrativeSex")==null?null:org.medicuria.registration.RegistrationDraft.AdministrativeSex.fromCode(str(e.get("administrativeSex"))),str(e.get("modalityCode")),str(e.get("procedureCode")),str(e.get("procedureDisplay")),str(e.get("resourceRef")),Instant.parse(str(e.get("startsAt")))));
 }
 /** "confirmed", "nothing_to_do" or the reason the worklist server could not be brought up to date. A newer booking during the call keeps the entry unconfirmed. */
 private String deliver(TrustedAccessContext a,UUID request){
  Claim claim=tx((c,ref)->claim(c,request));
  if(claim==null)return "nothing_to_do";
  String reason;
  try{if(claim.entry()==null)worklist.withdraw(a,request);else worklist.publish(a,claim.entry());reason=null;}
  catch(ImagingRefusal e){reason=e.code();}
  catch(RuntimeException e){reason="worklist_unavailable";}
  String failed=reason;
  return tx((c,ref)->{
   boolean held=exec(c,"UPDATE imaging_worklist_entries SET confirmed_revision=CASE WHEN ? THEN ? ELSE confirmed_revision END,last_reason=?,lease_id=NULL,lease_until=NULL,updated_at=clock_timestamp() WHERE request_id=? AND lease_id=?",failed==null,claim.revision(),failed,request,claim.lease())==1;
   if(!held)return "worklist_lease_lost";
   if(failed!=null)return failed;
   event(c,a,ref,request,null,claim.entry()==null?"WORKLIST_WITHDRAWN":"WORKLIST_PUBLISHED",Instant.now(),m("revision",claim.revision()));
   return "confirmed";
  });
 }
 /** First attempt right after the command committed. The command already succeeded, so a worklist problem is recorded on the entry and never fails it. */
 void afterScheduleChange(TrustedAccessContext a,UUID request){try{deliver(a,request);}catch(ImagingRefusal recorded){/* the entry stays unconfirmed and is listed in modality-worklist */}}
 /** Repeats the delivery of up to 25 unconfirmed entries, oldest first. Stops at the first server failure so an outage is not multiplied by the batch. */
 public Map<String,Object> syncModalityWorklist(TrustedAccessContext a){
  need(a,"imaging:schedule");
  var due=tx((c,ref)->rows(c,"SELECT request_id FROM imaging_worklist_entries WHERE confirmed_revision<revision AND (lease_until IS NULL OR lease_until<clock_timestamp()) ORDER BY updated_at,request_id LIMIT 25"));
  int confirmed=0;String reason=null;
  for(var r:due){
   String result=deliver(a,uid(r.get("requestId")));
   if("confirmed".equals(result))confirmed++;
   else if(!Set.of("nothing_to_do","worklist_lease_lost").contains(result)){reason=result;break;}
  }
  return m("confirmed",confirmed,"due",due.size(),"reason",reason);
 }

 // ---- external patient identifiers (V190): the Medicuria patient UUID stays canonical; a PACS number is used only after a second person approved it
 public Result proposePatientIdentifier(TrustedAccessContext a,UUID command,UUID patient,String issuer,String externalId,Instant now){
  need(a,"imaging:config-draft");
  if(patient==null||issuer==null||!ISSUER.matcher(issuer).matches()||externalId==null||!EXTERNAL_ID.matcher(externalId).matches())throw new ImagingRefusal("invalid_patient_identifier");
  return tx((c,ref)->{
   var done=one(c,"SELECT mapping_id,patient_id,issuer,external_id,proposed_by FROM imaging_patient_identifiers WHERE command_id=?",command);
   if(done!=null){
    if(!patient.toString().equals(done.get("patientId"))||!issuer.equals(done.get("issuer"))||!externalId.equals(done.get("externalId"))||!a.actorId().toString().equals(done.get("proposedBy")))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("mappingId")),true);
   }
   checkPatient(c,patient);
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_patient_identifiers (tenant_id,facility_id,mapping_id,command_id,patient_id,issuer,external_id,status,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,?,'PROPOSED',?,?)",a.tenantId(),a.facilityId(),id,command,patient,issuer,externalId,a.actorId(),now);
   audit(c,a,patient,"m12.patient_identifier.propose",command,ref);
   return new Result(id,false);
  });
 }
 /** Approves or retires a patient number from outside. A second person approves; one person may retire it. The entries already on the scanners are sent again. */
 public Result decidePatientIdentifier(TrustedAccessContext a,UUID mapping,boolean approve,Instant now){
  need(a,"imaging:config-approve");
  return tx((c,ref)->{
   var row=one(c,"SELECT patient_id,command_id,status,proposed_by,approved_by FROM imaging_patient_identifiers WHERE mapping_id=? FOR UPDATE",mapping);
   if(row==null){
    // FORCE RLS hides a RETIRED row from a row lock; a plain read tells a repeated retirement from an unknown id.
    var retired=one(c,"SELECT 1 AS found FROM imaging_patient_identifiers WHERE mapping_id=?",mapping);
    if(retired==null)throw new ImagingRefusal("not_found");
    if(approve)throw new ImagingRefusal("illegal_state");
    return new Result(mapping,true);
   }
   String status=str(row.get("status"));
   if(approve){
    if("ACTIVE".equals(status)&&a.actorId().toString().equals(row.get("approvedBy")))return new Result(mapping,true);
    if(!"PROPOSED".equals(status))throw new ImagingRefusal("illegal_state");
    if(a.actorId().toString().equals(row.get("proposedBy"))&&org.medicuria.workflowrules.WorkflowRules.on(c,a,WorkflowRule.IMAGING_ARCHIVE_SECOND_PERSON))throw new ImagingRefusal("separation_of_duties");
    checkPatient(c,uid(row.get("patientId")));
    exec(c,"UPDATE imaging_patient_identifiers SET status='ACTIVE',approved_by=?,approved_at=? WHERE mapping_id=?",a.actorId(),now,mapping);
   }else exec(c,"UPDATE imaging_patient_identifiers SET status='RETIRED',retired_by=?,retired_at=? WHERE mapping_id=?",a.actorId(),now,mapping);
   // Booked examinations of this patient are sent to the scanners again with the identifier that now applies.
   exec(c,"UPDATE imaging_worklist_entries SET revision=revision+1,updated_at=? WHERE wanted='PRESENT' AND request_id IN (SELECT request_id FROM imaging_requests WHERE patient_id=?)",now,uid(row.get("patientId")));
   audit(c,a,uid(row.get("patientId")),approve?"m12.patient_identifier.approve":"m12.patient_identifier.retire",uid(row.get("commandId")),ref);
   return new Result(mapping,false);
  });
 }

 // ---- V509 imaging settings: acknowledgement minutes, escalation role, vetting required ---------------------------------------------
 /** The settings validation that runs before any database access (the HTTP boundary refuses it with no database at all). */
 static void validateSettingsInput(int ackMinutes,String escalateToRoleCode,String reasonCode){
  if(ackMinutes<1||ackMinutes>1440||(escalateToRoleCode!=null&&!ESCALATE_ROLE.matcher(escalateToRoleCode).matches())||reasonCode==null||!REASON.matcher(reasonCode).matches())
   throw new ImagingRefusal("invalid_settings");
 }
 private static ImagingSettings settingsCurrent(Connection c)throws SQLException{
  var r=one(c,"SELECT version,ack_minutes,escalate_to_role_code,vetting_required,changed_by,changed_at,reason_code,risky_screening_second_person,only_ordering_doctor_acknowledges,imaging_payment_before_scan(tenant_id,facility_id) AS payment_before_scan,sonographer_preliminary_reports,scan_after_arrival,arrival_questions_required,machine_required,date_locale,unreported_alert_minutes,unreported_look_back_days,mri_implant_note_required FROM imaging_settings ORDER BY version DESC LIMIT 1");
  if(r==null)return ImagingSettings.DEFAULT;
  return new ImagingSettings(((Number)r.get("version")).longValue(),((Number)r.get("ackMinutes")).intValue(),str(r.get("escalateToRoleCode")),
   Boolean.TRUE.equals(r.get("vettingRequired")),uid(r.get("changedBy")),r.get("changedAt")==null?null:Instant.parse(str(r.get("changedAt"))),str(r.get("reasonCode")),rulesOf(r));
 }
 /** The workflow rules of one settings row. */
 private static WorkflowRules rulesOf(Map<String,Object> r){
  return new WorkflowRules(Boolean.TRUE.equals(r.get("riskyScreeningSecondPerson")),Boolean.TRUE.equals(r.get("onlyOrderingDoctorAcknowledges")),
   Boolean.TRUE.equals(r.get("paymentBeforeScan")),Boolean.TRUE.equals(r.get("sonographerPreliminaryReports")),Boolean.TRUE.equals(r.get("scanAfterArrival")),Boolean.TRUE.equals(r.get("arrivalQuestionsRequired")),
   Boolean.TRUE.equals(r.get("machineRequired")),str(r.get("dateLocale")),((Number)r.get("unreportedAlertMinutes")).intValue(),((Number)r.get("unreportedLookBackDays")).intValue(),Boolean.TRUE.equals(r.get("mriImplantNoteRequired")));
 }
 public Map<String,Object> imagingSettingsView(TrustedAccessContext a){
  needAny(a,"imaging:read",SETTINGS_PROPOSE,SETTINGS_APPROVE);
  return tx((c,ref)->{
   ImagingSettings s=settingsCurrent(c);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("version",s.version());out.put("ackMinutes",s.ackMinutes());out.put("escalateToRoleCode",s.escalateToRoleCode());
   out.put("vettingRequired",s.vettingRequired());out.put("changedBy",s.changedBy()==null?null:s.changedBy().toString());
   out.put("changedAt",s.changedAt()==null?null:s.changedAt().toString());out.put("reasonCode",s.reasonCode());
   out.put("imagingWalkIn",org.medicuria.orderflow.OrderFlowSettings.current(c).imagingWalkIn());
   WorkflowRules w=s.rules();
   out.put("riskyScreeningSecondPerson",w.riskyScreeningSecondPerson());out.put("onlyOrderingDoctorAcknowledges",w.onlyOrderingDoctorAcknowledges());
   out.put("paymentBeforeScan",w.paymentBeforeScan());out.put("sonographerPreliminaryReports",w.sonographerPreliminaryReports());out.put("scanAfterArrival",w.scanAfterArrival());out.put("arrivalQuestionsRequired",w.arrivalQuestionsRequired());
   out.put("machineRequired",w.machineRequired());out.put("dateLocale",w.dateLocale());out.put("unreportedAlertMinutes",w.unreportedAlertMinutes());out.put("unreportedLookBackDays",w.unreportedLookBackDays());out.put("mriImplantNoteRequired",w.mriImplantNoteRequired());
   // Can this server store the safety questions asked on arrival? Without the right of R1399 every one of them is refused, so the phone must not open the form.
   out.put("arrivalAnswersKept",one(c,"SELECT 1 AS ok FROM pg_policies WHERE tablename='clinical_outbox' AND policyname='m12_outbox_arrival_price_insert'")!=null);
   return out;
  });
 }
 /** Stores one new settings version. The same command with the same values is a replay; with other values it is command_id_reused. */
 public Map<String,Object> changeImagingSettings(TrustedAccessContext a,UUID command,int ackMinutes,String escalateToRoleCode,boolean vettingRequired,String reasonCode,Instant now){
  return changeImagingSettings(a,command,ackMinutes,escalateToRoleCode,vettingRequired,reasonCode,null,now);
 }
 /** As above with the V870 workflow rules; null rules keep the rules in force (an older client never resets them). */
 public Map<String,Object> changeImagingSettings(TrustedAccessContext a,UUID command,int ackMinutes,String escalateToRoleCode,boolean vettingRequired,String reasonCode,WorkflowRules rulesIn,Instant now){
  needAny(a,"imaging:config-approve",SETTINGS_APPROVE);validateSettingsInput(ackMinutes,escalateToRoleCode,reasonCode);
  if(rulesIn!=null&&rulesIn.dateLocale()!=null&&!DATE_LOCALE.matcher(rulesIn.dateLocale()).matches())throw new ImagingRefusal("invalid_settings");
  if(rulesIn!=null&&rulesIn.unreportedAlertMinutes()!=null&&(rulesIn.unreportedAlertMinutes()<0||rulesIn.unreportedAlertMinutes()>1440))throw new ImagingRefusal("invalid_settings");
  if(rulesIn!=null&&rulesIn.unreportedLookBackDays()!=null&&(rulesIn.unreportedLookBackDays()<1||rulesIn.unreportedLookBackDays()>30))throw new ImagingRefusal("invalid_settings");
  return tx((c,ref)->{
   final ImagingSettings held=settingsCurrent(c);final WorkflowRules inForce=held.rules(),rules=rulesIn!=null?rulesIn.orInForce(inForce):inForce;
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"imaging-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
   var done=one(c,"SELECT version,ack_minutes,escalate_to_role_code,vetting_required,risky_screening_second_person,only_ordering_doctor_acknowledges,payment_before_scan,sonographer_preliminary_reports,scan_after_arrival,arrival_questions_required,machine_required,date_locale,unreported_alert_minutes,unreported_look_back_days,mri_implant_note_required FROM imaging_settings WHERE command_id=?",command);
   if(done!=null){
    if(((Number)done.get("ackMinutes")).intValue()!=ackMinutes||!Objects.equals(str(done.get("escalateToRoleCode")),escalateToRoleCode)||!Boolean.valueOf(vettingRequired).equals(done.get("vettingRequired"))
     ||(rulesIn!=null&&!rulesIn.orInForce(rulesOf(done)).equals(rulesOf(done))))
     throw new ImagingRefusal("command_id_reused");
    return m("version",done.get("version"),"replayed",true);
   }
   var next=one(c,"SELECT COALESCE(max(version),0)+1 AS v FROM imaging_settings");
   long v=((Number)next.get("v")).longValue();
   // Letting one person do both steps waits for another person, who makes the same change (V1590).
   if(inForce.riskyScreeningSecondPerson()&&!rules.riskyScreeningSecondPerson()
     &&org.medicuria.workflowrules.WorkflowRules.choiceWaits(c,a,command,"m12.workflow.riskyScreeningSecondPerson",v-1,reasonCode,now)){
    // The rest of the change would be lost without a word, so it is sent on its own.
    WorkflowRules only=new WorkflowRules(false,inForce.onlyOrderingDoctorAcknowledges(),inForce.paymentBeforeScan(),inForce.sonographerPreliminaryReports(),inForce.scanAfterArrival(),inForce.arrivalQuestionsRequired(),inForce.machineRequired(),inForce.dateLocale(),inForce.unreportedAlertMinutes(),inForce.unreportedLookBackDays(),inForce.mriImplantNoteRequired());
    if(!rules.equals(only)||held.ackMinutes()!=ackMinutes||!Objects.equals(held.escalateToRoleCode(),escalateToRoleCode)||held.vettingRequired()!=vettingRequired)throw new ImagingRefusal("send_change_alone");
    return m("version",v-1,"replayed",false,"waiting",true);
   }
   exec(c,"INSERT INTO imaging_settings (tenant_id,facility_id,version,command_id,ack_minutes,escalate_to_role_code,vetting_required,reason_code,changed_by,changed_at,"
     +"risky_screening_second_person,only_ordering_doctor_acknowledges,payment_before_scan,sonographer_preliminary_reports,scan_after_arrival,arrival_questions_required,machine_required,date_locale,unreported_alert_minutes,unreported_look_back_days,mri_implant_note_required,payment_rule_saved) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,true)",
    a.tenantId(),a.facilityId(),v,command,ackMinutes,escalateToRoleCode,vettingRequired,reasonCode,a.actorId(),now,
    rules.riskyScreeningSecondPerson(),rules.onlyOrderingDoctorAcknowledges(),rules.paymentBeforeScan(),rules.sonographerPreliminaryReports(),rules.scanAfterArrival(),rules.arrivalQuestionsRequired(),rules.machineRequired(),rules.dateLocale(),rules.unreportedAlertMinutes(),rules.unreportedLookBackDays(),rules.mriImplantNoteRequired());
   audit(c,a,null,"m12.settings.change",command,ref);
   return m("version",v,"replayed",false);
  });
 }

 // ---- V509 critical findings: the consumer of imaging.critical_finding ------------------------------------------------------------
 /** Writes the alert for one critical report version in the submission transaction (the outbox event imaging.critical_finding is still
  *  published for the notification relay; this row is what the requesting clinician's list reads). Idempotent per report version. */
 private void createCriticalAlert(Connection c,TrustedAccessContext a,String ref,UUID versionId,UUID requestId,UUID patientId,UUID recipientId,UUID command,Instant at)throws SQLException{
  ImagingSettings s=settingsCurrent(c);
  exec(c,"INSERT INTO imaging_critical_alerts (tenant_id,facility_id,alert_id,raising_command_id,report_version_id,request_id,patient_id,recipient_id,status,version,raised_at,ack_minutes,due_at,escalate_to_role_code,authorization_ref)"
   +" VALUES (?,?,?,?,?,?,?,?,'OPEN',1,?,?,?,?,?) ON CONFLICT (tenant_id, facility_id, report_version_id) DO NOTHING",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),command,versionId,requestId,patientId,recipientId,at,s.ackMinutes(),java.sql.Timestamp.from(at.plusSeconds(s.ackMinutes()*60L)),s.escalateToRoleCode(),ref);
 }
 /** Alerts for critical versions submitted before this consumer existed (and any missed by a path that flagged without creating one). */
 private void backfillCriticalAlerts(Connection c,TrustedAccessContext a,String ref)throws SQLException{
  ImagingSettings s=settingsCurrent(c);
  exec(c,"INSERT INTO imaging_critical_alerts (tenant_id,facility_id,alert_id,raising_command_id,report_version_id,request_id,patient_id,recipient_id,status,version,raised_at,ack_minutes,due_at,escalate_to_role_code,authorization_ref)"
   +" SELECT ?,?,gen_random_uuid(),NULL,v.version_id,v.request_id,r.patient_id,r.requester_id,'OPEN',1,v.submitted_at,?,v.submitted_at+(?::text||' minutes')::interval,?,?"
   +" FROM imaging_report_versions v JOIN imaging_requests r ON r.tenant_id=v.tenant_id AND r.facility_id=v.facility_id AND r.request_id=v.request_id"
   +" WHERE v.critical_finding AND v.submitted_at IS NOT NULL"
   +" ON CONFLICT (tenant_id, facility_id, report_version_id) DO NOTHING",
   a.tenantId(),a.facilityId(),s.ackMinutes(),s.ackMinutes(),s.escalateToRoleCode(),ref);
 }
 private void outboxAlert(Connection c,TrustedAccessContext a,String ref,UUID alertId,long revision,String type,UUID correlation,Map<String,Object> payload)throws SQLException{
  Map<String,Object> p=new LinkedHashMap<>(payload);p.put("authorizationRef",ref);
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'imaging_critical',?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),alertId,revision,type,correlation,ImagingJson.render(p));
 }
 /** Records the escalation of every OPEN alert past its due time (the lab H05 pattern: timing escalates, never closes). Runs inside the
  *  alert reads and commands, so escalation needs no separate worker to become visible; each alert escalates exactly once. */
 private void escalateDueAlerts(Connection c,TrustedAccessContext a,String ref,Instant now)throws SQLException{
  var due=rows(c,"SELECT alert_id,request_id,patient_id,recipient_id,version,escalate_to_role_code FROM imaging_critical_alerts WHERE status='OPEN' AND escalated_at IS NULL AND due_at<=? ORDER BY due_at,alert_id LIMIT 100 FOR UPDATE SKIP LOCKED",java.sql.Timestamp.from(now));
  for(var d:due){
   UUID alertId=uid(d.get("alertId"));
   if(exec(c,"UPDATE imaging_critical_alerts SET escalated_at=?,version=? WHERE alert_id=? AND status='OPEN' AND escalated_at IS NULL AND version=?",
     java.sql.Timestamp.from(now),((Number)d.get("version")).intValue()+1,alertId,((Number)d.get("version")).intValue())!=1)continue;
   event(c,a,ref,uid(d.get("requestId")),null,"CRITICAL_FINDING_ESCALATED",now,m("alertId",alertId.toString(),"escalateToRoleCode",str(d.get("escalateToRoleCode"))));
   outboxAlert(c,a,ref,alertId,((Number)d.get("version")).intValue()+1,"imaging.critical_finding_escalated",alertId,
    m("alertId",alertId.toString(),"requestId",str(d.get("requestId")),"patientId",str(d.get("patientId")),"recipientId",str(d.get("recipientId")),"escalateToRoleCode",str(d.get("escalateToRoleCode"))));
  }
 }
 /** Records the escalation of overdue findings for one facility; the scheduled {@link ImagingEscalationWorker} calls it, nobody has to open a list. */
 public void escalateOverdue(TrustedAccessContext a,Instant now){
  need(a,ImagingEscalationWorker.CAPABILITY);
  tx((c,ref)->{backfillCriticalAlerts(c,a,ref);escalateDueAlerts(c,a,ref,now);return null;});
 }
 /**
  * A scan that stands without a report for longer than the hospital's setting is told once to the doctor who asked (V1535). It writes the ledger
  * event and the outbox event in one transaction; the acquisition is the command id, so a scan is told once however often this runs. A scan older
  * than the hospital's number of days beyond that time (V1620, one day by default) is left alone, so the first start does not announce old work.
  */
 public void tellUnreported(TrustedAccessContext a,Instant now){
  need(a,ImagingEscalationWorker.CAPABILITY);
  tx((c,ref)->{
   var rules=settingsCurrent(c).rules();int minutes=rules.unreportedAlertMinutes(),days=rules.unreportedLookBackDays();
   if(minutes==0)return null;
   Instant due=now.minusSeconds(minutes*60L);
   for(var d:rows(c,"SELECT q.acquisition_id,r.request_id,r.patient_id,r.requester_id,r.version FROM imaging_acquisitions q"
     +" JOIN imaging_requests r ON r.tenant_id=q.tenant_id AND r.facility_id=q.facility_id AND r.request_id=q.request_id"
     +" WHERE r.lifecycle_state='ACQUIRED' AND r.cancelled_at IS NULL AND q.recorded_at<=? AND q.recorded_at>?"
     +" AND NOT EXISTS (SELECT 1 FROM imaging_events e WHERE e.request_id=r.request_id AND e.event_type='UNREPORTED_TOLD')"
     +" ORDER BY q.recorded_at,q.acquisition_id LIMIT 100 FOR UPDATE OF r SKIP LOCKED",java.sql.Timestamp.from(due),java.sql.Timestamp.from(due.minusSeconds(days*24*3600L)))){
    UUID request=uid(d.get("requestId")),scan=uid(d.get("acquisitionId"));
    event(c,a,ref,request,scan,"UNREPORTED_TOLD",now,m("acquisitionId",scan.toString()));
    outbox(c,a,ref,request,((Number)d.get("version")).longValue(),"imaging.images_unreported",scan,
     m("requestId",request.toString(),"patientId",str(d.get("patientId")),"requestingClinicianId",str(d.get("requesterId"))));
   }
   return null;
  });
 }
 /** After escalation the doctors on duty (people who may ask for imaging) and the radiologists see it. */
 private static boolean escalatedTo(TrustedAccessContext a,boolean escalated){return escalated&&(a.capabilities().contains("imaging:verify")||a.capabilities().contains("imaging:request"));}
 private static boolean alertVisible(TrustedAccessContext a,UUID patient,UUID recipient,boolean escalated){
  return a.actorId().equals(recipient)||a.permittedPatientIds().contains(patient)||escalatedTo(a,escalated);
 }
 /** The doctor who asked, at any time a doctor with the patient in care, and after escalation the doctors on duty; always under their own name. */
 private static boolean alertCanAcknowledge(TrustedAccessContext a,UUID patient,UUID recipient,boolean escalated){
  return a.actorId().equals(recipient)||a.capabilities().contains("imaging:request")&&a.permittedPatientIds().contains(patient)||escalatedTo(a,escalated);
 }
 /** The alerts of one request as the detail and the critical list show them, attempts grouped per alert. */
 private List<Map<String,Object>> alertRows(Connection c,List<Map<String,Object>> alerts,TrustedAccessContext a)throws SQLException{
  if(alerts.isEmpty())return alerts;
  boolean onlyDoctor=settingsCurrent(c).rules().onlyOrderingDoctorAcknowledges();
  // The person to call, by name: whoever makes the call may not read the staff register.
  putNames(c,alerts,"recipientId");
  Object[] ids=alerts.stream().map(r->uid(r.get("alertId"))).toArray();
  var attempts=rows(c,"SELECT attempt_id,alert_id,method_code,outcome_code,attempted_by,attempted_at,reached_staff_id FROM imaging_critical_attempts WHERE alert_id=ANY(?) ORDER BY attempted_at,attempt_id",c.createArrayOf("uuid",ids));
  Map<String,List<Map<String,Object>>> byAlert=new LinkedHashMap<>();
  for(var t:attempts)byAlert.computeIfAbsent(str(t.get("alertId")),k->new ArrayList<>()).add(t);
  for(var r:alerts){
   boolean escalated=r.get("escalatedAt")!=null;
   r.put("escalateToRole",str(r.get("escalateToRoleCode"))==null?"":str(r.get("escalateToRoleCode")));
   r.put("recipientIsMe",a.actorId().equals(uid(r.get("recipientId"))));
   r.put("canAcknowledge",alertCanAcknowledge(a,uid(r.get("patientId")),uid(r.get("recipientId")),escalated)&&(!onlyDoctor||a.actorId().equals(uid(r.get("recipientId")))));
   r.put("attempts",byAlert.getOrDefault(str(r.get("alertId")),List.of()));
  }
  return alerts;
 }
 private static final String ALERT_COLS="a.alert_id,a.report_version_id,a.request_id,a.patient_id,a.recipient_id,a.status,a.version,a.raised_at,a.due_at,a.ack_minutes,a.escalate_to_role_code,a.escalated_at,a.acknowledged_by,a.acknowledged_at,"
   +"r.accession_number,r.procedure_display,r.modality_code,v.status AS report_status,"
   // Whether the finding still stands: its report may be sent back for correction, or replaced by a later one.
   +"CASE WHEN later.critical_finding IS NOT NULL THEN 'REPLACED' WHEN v.status='RETURNED' THEN 'RETURNED' ELSE 'STANDS' END AS finding_state,later.critical_finding AS later_critical_finding";
 private static final String ALERT_JOIN=" FROM imaging_critical_alerts a JOIN imaging_requests r ON r.tenant_id=a.tenant_id AND r.facility_id=a.facility_id AND r.request_id=a.request_id"
   +" JOIN imaging_report_versions v ON v.tenant_id=a.tenant_id AND v.facility_id=a.facility_id AND v.version_id=a.report_version_id"
   // The newest later version that replaces this one: a verified one, or, once this one was sent back, the next one submitted.
   +" LEFT JOIN LATERAL (SELECT n.critical_finding FROM imaging_report_versions n WHERE n.tenant_id=v.tenant_id AND n.facility_id=v.facility_id AND n.request_id=v.request_id AND n.version_no>v.version_no"
   +" AND (n.status='VERIFIED' OR (v.status='RETURNED' AND n.status='SUBMITTED')) ORDER BY n.version_no DESC LIMIT 1) later ON true";
 /** Open (default) or all critical alerts visible to this actor: the recipient always, patients in scope, and after escalation the doctors and the radiologists. */
 public List<Map<String,Object>> listCriticalAlerts(TrustedAccessContext a,String state,Instant now){
  need(a,"imaging:read");
  if(!Set.of("open","all").contains(state))throw new ImagingRefusal("invalid_filter");
  return tx((c,ref)->{
   backfillCriticalAlerts(c,a,ref);escalateDueAlerts(c,a,ref,now);
   String sql="SELECT "+ALERT_COLS+ALERT_JOIN+" WHERE (a.recipient_id=? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("a.patient_id",a.permittedPatientIds())+" OR (a.escalated_at IS NOT NULL AND ?))"
    +("open".equals(state)?" AND a.status='OPEN'":"")+" ORDER BY (a.status='OPEN') DESC,a.raised_at DESC,a.alert_id LIMIT 200";
   var found=rows(c,sql,a.actorId(),org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()),escalatedTo(a,true));
   return alertRows(c,found,a);
  });
 }
 /** The clinical acknowledgement: read-back confirmed, by the recipient, a doctor with the patient in care, or after escalation a doctor on duty or a radiologist. */
 public Result acknowledgeCritical(TrustedAccessContext a,UUID command,UUID alertId,boolean readBackConfirmed,Integer expectedVersion,String note,Instant now){
  need(a,"imaging:read");
  if(!readBackConfirmed)throw new ImagingRefusal("read_back_required");
  if(note!=null&&(note.isBlank()||note.length()>300))throw new ImagingRefusal("invalid_attempt");
  if(expectedVersion==null||expectedVersion<1)throw new ImagingRefusal("stale_version");
  return tx((c,ref)->{
   var peek=one(c,"SELECT request_id FROM imaging_critical_alerts WHERE alert_id=?",alertId);
   if(peek==null)throw new ImagingRefusal("not_found");
   UUID requestId=uid(peek.get("requestId"));lockRequest(c,requestId);
   if(seen(c,a,command,"CRITICAL_ACKNOWLEDGED",requestId)!=null)return new Result(alertId,true);
   var al=one(c,"SELECT status,version,recipient_id,patient_id,escalated_at,report_version_id FROM imaging_critical_alerts WHERE alert_id=?",alertId);
   if(al==null)throw new ImagingRefusal("not_found");
   boolean escalated=al.get("escalatedAt")!=null;
   if(!alertVisible(a,uid(al.get("patientId")),uid(al.get("recipientId")),escalated))throw new ImagingRefusal("not_found");
   if(!"OPEN".equals(al.get("status")))throw new ImagingRefusal("alert_closed");
   if(!alertCanAcknowledge(a,uid(al.get("patientId")),uid(al.get("recipientId")),escalated))throw new ImagingRefusal("not_recipient");
   // V870 setting: when on, only the ordering doctor (the recipient) acknowledges, even after escalation. The V870 trigger checks it again.
   if(settingsCurrent(c).rules().onlyOrderingDoctorAcknowledges()&&!a.actorId().equals(uid(al.get("recipientId"))))throw new ImagingRefusal("not_recipient");
   if(expectedVersion!=((Number)al.get("version")).intValue())throw new ImagingRefusal("stale_version");
   if(exec(c,"UPDATE imaging_critical_alerts SET status='ACKNOWLEDGED',version=?,acknowledged_by=?,acknowledged_at=?,read_back_confirmed=true,ack_note=? WHERE alert_id=? AND status='OPEN' AND version=?",
     expectedVersion+1,a.actorId(),java.sql.Timestamp.from(now),note,alertId,expectedVersion)!=1)throw new ImagingRefusal("alert_closed");
   event(c,a,ref,requestId,command,"CRITICAL_ACKNOWLEDGED",now,m("alertId",alertId.toString(),"versionId",str(al.get("reportVersionId"))));
   outboxAlert(c,a,ref,alertId,expectedVersion+1,"imaging.critical_finding_acknowledged",command,m("alertId",alertId.toString(),"requestId",requestId.toString(),"acknowledgedBy",a.actorId().toString()));
   audit(c,a,uid(al.get("patientId")),"m12.critical_alert.acknowledge",command,ref);
   return new Result(alertId,false);
  });
 }
 /** One communication attempt (call, pager, in person, secure message), append-only; REACHED names the clinician who received it. */
 public Result recordCriticalAttempt(TrustedAccessContext a,UUID command,UUID alertId,String methodCode,String outcomeCode,UUID reachedStaffId,Instant now){
  needAny(a,"imaging:verify","imaging:acquire");
  if(methodCode==null||!ATTEMPT_METHODS.contains(methodCode)||outcomeCode==null||!ATTEMPT_OUTCOMES.contains(outcomeCode))throw new ImagingRefusal("invalid_attempt");
  if("REACHED".equals(outcomeCode)!=(reachedStaffId!=null))throw new ImagingRefusal("receiver_required");
  return tx((c,ref)->{
   var done=one(c,"SELECT attempt_id,attempted_by,alert_id FROM imaging_critical_attempts WHERE command_id=?",command);
   if(done!=null){
    if(!a.actorId().equals(uid(done.get("attemptedBy")))||!alertId.equals(uid(done.get("alertId"))))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("attemptId")),true);
   }
   var peek=one(c,"SELECT request_id FROM imaging_critical_alerts WHERE alert_id=?",alertId);
   if(peek==null)throw new ImagingRefusal("not_found");
   UUID requestId=uid(peek.get("requestId"));lockRequest(c,requestId);
   var al=one(c,"SELECT status,patient_id,recipient_id,escalated_at FROM imaging_critical_alerts WHERE alert_id=?",alertId);
   if(al==null||!alertVisible(a,uid(al.get("patientId")),uid(al.get("recipientId")),al.get("escalatedAt")!=null))throw new ImagingRefusal("not_found");
   if(!"OPEN".equals(al.get("status")))throw new ImagingRefusal("alert_closed");
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_critical_attempts (tenant_id,facility_id,attempt_id,command_id,alert_id,method_code,outcome_code,attempted_by,attempted_at,reached_staff_id,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,alertId,methodCode,outcomeCode,a.actorId(),java.sql.Timestamp.from(now),reachedStaffId,ref);
   event(c,a,ref,requestId,command,"CRITICAL_ATTEMPT_LOGGED",now,m("alertId",alertId.toString(),"methodCode",methodCode,"outcomeCode",outcomeCode,"reachedStaffId",reachedStaffId==null?null:reachedStaffId.toString()));
   // The outbox admits one event per alert, type and revision: the revision is the number of this call. The request row is locked above, so two people
   // calling at once count one after the other. Nothing is waiting on the number: no relay claims this event, and the other alert events have their own type.
   long call=((Number)one(c,"SELECT count(*) AS n FROM imaging_critical_attempts WHERE alert_id=?",alertId).get("n")).longValue();
   outboxAlert(c,a,ref,alertId,call,"imaging.critical_finding_attempted",command,m("alertId",alertId.toString(),"requestId",requestId.toString(),"attemptId",id.toString()));
   audit(c,a,uid(al.get("patientId")),"m12.critical_alert.attempt",command,ref);
   return new Result(id,false);
  });
 }

 // ---- V509 vetting, resend, arrival check-in, release and the repeat/reject log --------------------------------------------------
 public Result vet(TrustedAccessContext a,UUID command,UUID requestId,VetInput in,Instant now){
  need(a,"imaging:screening-review");
  if(in==null||!("ACCEPT".equals(in.decision())||"RETURN".equals(in.decision())))throw new ImagingRefusal("invalid_vetting");
  if("ACCEPT".equals(in.decision())){
   if(in.protocol()==null||in.protocol().isBlank()||in.protocol().strip().length()>120||(in.priority()!=null&&!PRIORITIES.contains(in.priority())))throw new ImagingRefusal("invalid_vetting");
  }else if(in.reasonCode()==null||!REASON.matcher(in.reasonCode()).matches())throw new ImagingRefusal("invalid_vetting");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   String eventType="ACCEPT".equals(in.decision())?"VET_ACCEPTED":"ORDER_RETURNED";
   if(seen(c,a,command,eventType,requestId)!=null)return new Result(requestId,true);
   liveRequest(r);
   if(!"REQUESTED".equals(r.lifecycle())||!"NEW".equals(r.vettingState()))throw new ImagingRefusal("illegal_state");
   boolean accept="ACCEPT".equals(in.decision());
   if(exec(c,"UPDATE imaging_requests SET vetting_state=?,vetting_protocol=?,vetted_by=?,vetted_at=?,vetting_return_reason_code=?,priority=COALESCE(?,priority),contrast_required=COALESCE(?,contrast_required),version=?,updated_at=? WHERE request_id=? AND version=?",
     accept?"VETTED":"RETURNED",accept?in.protocol().strip():null,a.actorId(),java.sql.Timestamp.from(now),accept?null:in.reasonCode(),in.priority(),in.contrastRequired(),r.version()+1,java.sql.Timestamp.from(now),requestId,r.version())!=1)
    throw new ImagingRefusal("stale_version");
   event(c,a,ref,requestId,command,eventType,now,m("protocol",accept?in.protocol().strip():null,"reasonCode",accept?null:in.reasonCode()));
   outbox(c,a,ref,requestId,r.version()+1,accept?"imaging.vetted":"imaging.order_returned",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),accept?"protocol":"reasonCode",accept?in.protocol().strip():in.reasonCode()));
   return new Result(requestId,false);
  });
 }
 /** The requesting clinician answers a returned order; it goes back to the request queue as new vetting work. */
 public Result resend(TrustedAccessContext a,UUID command,UUID requestId,String note,Instant now){
  need(a,"imaging:request");
  if(note!=null&&note.length()>500)throw new ImagingRefusal("invalid_vetting");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"ORDER_RESENT",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);
   if(!a.actorId().equals(r.requesterId()))throw new ImagingRefusal("permission_denied");
   if(!"RETURNED".equals(r.vettingState()))throw new ImagingRefusal("illegal_state");
   if(exec(c,"UPDATE imaging_requests SET vetting_state='NEW',vetting_protocol=NULL,vetted_by=NULL,vetted_at=NULL,version=?,updated_at=? WHERE request_id=? AND version=?",
     r.version()+1,java.sql.Timestamp.from(now),requestId,r.version())!=1)throw new ImagingRefusal("stale_version");
   event(c,a,ref,requestId,command,"ORDER_RESENT",now,m("note",note));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.order_resent",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString()));
   return new Result(requestId,false);
  });
 }
 /** Arrival and identity check at the door: the patient states their full name, date of birth or age matches, examination and side confirmed. */
 public Result checkIn(TrustedAccessContext a,UUID command,UUID requestId,Integer expectedVersion,CheckInInput in,Instant now){
  need(a,"imaging:schedule");
  if(in==null||!in.nameConfirmed()||!in.dobConfirmed()||!in.examConfirmed()||!PREPARATIONS.contains(in.preparation())
   ||(in.paymentReceiptRef()!=null&&!RECEIPT.matcher(in.paymentReceiptRef()).matches()))throw new ImagingRefusal("invalid_check_in");
  String unpaidReason=ServicePayment.reason(in.paymentOverrideReason());
  if(!ServicePayment.validReason(unpaidReason))throw new ImagingRefusal("invalid_check_in");
  // Payment before the scan (V870, V1249): billing says whether it is settled. A receipt number shown by the patient is written down, but it
  // counts only when billing has no charge or no price to look it up against: when billing says "not paid", a typed number does not make it paid.
  ServicePayment.Ground asked=paymentGround(a,requestId,false,unpaidReason);
  final ServicePayment.Ground ground=in.paymentReceiptRef()!=null&&asked.state()!=null&&Set.of("NO_PRICE","NOT_CHARGED").contains(asked.state())&&(asked.refusal()!=null||"OVERRIDE".equals(asked.basis()))?new ServicePayment.Ground("RECEIPT",asked.state(),null,unpaidReason):asked;
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"ARRIVED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);notReturned(r);versionMatches(r,expectedVersion);
   if(r.arrived())throw new ImagingRefusal("already_arrived");
   // Two records of this patient were joined: the order stands on the one that is no longer used. The answer says what to do.
   checkPatient(c,r.patientId());
    if(r.noShow())throw new ImagingRefusal("illegal_state");
   // Without a booking: the same two settings as the scan itself (acquire), so nobody is checked in, or pays, for a scan that is then refused.
   if("REQUESTED".equals(r.lifecycle())&&Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening())){
    if(!org.medicuria.orderflow.OrderFlowSettings.current(c).imagingWalkIn())throw new ImagingRefusal("walk_in_not_allowed");
    if(settingsCurrent(c).vettingRequired()&&!"VETTED".equals(r.vettingState()))throw new ImagingRefusal("vetting_required");
   }
   if(!"SCHEDULED".equals(r.lifecycle())&&!("REQUESTED".equals(r.lifecycle())&&Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening())))throw new ImagingRefusal("illegal_state");
   // Never for an emergency, an urgent order or an admitted patient. Inside the command, so a retry of a check-in already done is answered as done; V1249 checks it again.
   if(ground.refusal()!=null)throw new ImagingRefusal(ground.refusal());
   ServicePayment.record(c,a,"M12",ref,ServicePayment.IMAGING,requestId,r.patientId(),command,ground,now);
   String checks=ImagingJson.render(m("nameConfirmed",true,"dobConfirmed",true,"examConfirmed",true));
   if(exec(c,"UPDATE imaging_requests SET arrived_at=?,arrived_by=?,identity_checks=?::jsonb,preparation_code=?,payment_receipt_ref=COALESCE(payment_receipt_ref,?),version=?,updated_at=? WHERE request_id=? AND version=?",
     java.sql.Timestamp.from(now),a.actorId(),checks,in.preparation(),in.paymentReceiptRef(),r.version()+1,java.sql.Timestamp.from(now),requestId,r.version())!=1)throw new ImagingRefusal("stale_version");
   event(c,a,ref,requestId,command,"ARRIVED",now,m("preparation",in.preparation()));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.arrived",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString()));
   return new Result(requestId,false);
  });
 }
 /**
  * The patient did not come to the booked slot (V522): the missed appointment is recorded with a coded reason, the booking is released so the room is free
  * again, and the scanner worklist entry is withdrawn. The examination stays SCHEDULED until it is booked again (booking clears the current record; the
  * count and the ledger keep the history). Refused once the patient arrived, before the booked slot has started, or when there is no active booking.
  */
 public Result noShow(TrustedAccessContext a,UUID command,UUID requestId,Integer expectedVersion,String reasonCode,Instant now){
  need(a,"imaging:schedule");
  if(reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_reason");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"NO_SHOW",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);versionMatches(r,expectedVersion);
   if(r.arrived())throw new ImagingRefusal("already_arrived");
   if(r.noShow()||!"SCHEDULED".equals(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   var booking=one(c,"SELECT booking_id,(starts_at<=?) AS started FROM imaging_bookings WHERE request_id=? AND status='ACTIVE' FOR UPDATE",java.sql.Timestamp.from(now),requestId);
   if(booking==null||!Boolean.TRUE.equals(booking.get("started")))throw new ImagingRefusal("illegal_state");
   exec(c,"UPDATE imaging_bookings SET status='RELEASED',released_by=?,released_at=?,release_reason_code='NO_SHOW' WHERE booking_id=? AND status='ACTIVE'",a.actorId(),now,uid(booking.get("bookingId")));
   event(c,a,ref,requestId,null,"BOOKING_RELEASED",now,m("bookingId",booking.get("bookingId"),"reasonCode","NO_SHOW"));
   if(exec(c,"UPDATE imaging_requests SET no_show_at=?,no_show_by=?,no_show_reason_code=?,no_show_count=no_show_count+1,version=?,updated_at=? WHERE request_id=? AND version=?",
     now,a.actorId(),reasonCode,r.version()+1,now,requestId,r.version())!=1)throw new ImagingRefusal("stale_version");
   want(c,a,requestId,"ABSENT",now);
   event(c,a,ref,requestId,command,"NO_SHOW",now,m("reasonCode",reasonCode,"bookingId",booking.get("bookingId")));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.no_show",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"reasonCode",reasonCode));
   return new Result(requestId,false);
  });
 }
 /** Release of a verified result to the ordering doctor and, when named, to the patient or representative whose identity was checked. */
 /**
  * Gives out the verified report in force and records who took which version (V1692). The first handover also stands on the request, as before; a corrected
  * report is handed over again, and a report first released to the doctor alone can be given to the patient later. The same version twice is refused.
  */
 public Result release(TrustedAccessContext a,UUID command,UUID requestId,Integer expectedVersion,ReleaseInput in,Instant now){
  needAny(a,"imaging:schedule","imaging:verify");
  if(in==null||!RELEASE_TARGETS.contains(in.releasedToCode())||!in.identityChecked()
   ||(!"ORDERING_DOCTOR".equals(in.releasedToCode())&&(in.collectorName()==null||in.collectorName().isBlank()||in.collectorName().strip().length()>120))
   ||(in.collectorName()!=null&&in.collectorName().strip().length()>120))throw new ImagingRefusal("invalid_release");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"RESULTS_RELEASED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);versionMatches(r,expectedVersion);
   if(!"VERIFIED".equals(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   boolean toPatient=!"ORDERING_DOCTOR".equals(in.releasedToCode());
   var report=one(c,"SELECT version_id,version_no,imaging_patient_report_version(tenant_id,facility_id,request_id) AS patient_has FROM imaging_report_versions WHERE request_id=? AND status='VERIFIED' ORDER BY version_no DESC LIMIT 1",requestId);
   if(report==null)throw new ImagingRefusal("illegal_state");
   int reportNo=((Number)report.get("versionNo")).intValue();
   if(r.released()&&(toPatient?report.get("patientHas")!=null&&((Number)report.get("patientHas")).intValue()>=reportNo
     :reportNo==1||one(c,"SELECT 1 AS given FROM imaging_report_handovers WHERE version_id=?",uid(report.get("versionId")))!=null))throw new ImagingRefusal("already_released");
   if(one(c,"SELECT 1 AS open FROM imaging_critical_alerts WHERE request_id=? AND status='OPEN'",requestId)!=null)throw new ImagingRefusal("critical_unacknowledged");
   String collector=in.collectorName()==null||in.collectorName().isBlank()?null:in.collectorName().strip();
   exec(c,"INSERT INTO imaging_report_handovers (tenant_id,facility_id,handover_id,command_id,request_id,version_id,version_no,released_to_code,collector_name,identity_checked,handed_by,handed_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,true,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,requestId,uid(report.get("versionId")),reportNo,in.releasedToCode(),collector,a.actorId(),now,ref);
   if(r.released())touch(c,a,requestId,r,r.lifecycle(),now);
   else if(exec(c,"UPDATE imaging_requests SET released_at=?,released_by=?,released_to_code=?,release_collector_name=?,release_identity_checked=true,version=?,updated_at=? WHERE request_id=? AND version=?",
     java.sql.Timestamp.from(now),a.actorId(),in.releasedToCode(),collector,r.version()+1,java.sql.Timestamp.from(now),requestId,r.version())!=1)
    throw new ImagingRefusal("stale_version");
   event(c,a,ref,requestId,command,"RESULTS_RELEASED",now,m("releasedToCode",in.releasedToCode(),"collector",in.collectorName(),"reportVersionNo",reportNo));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.results_released",command,m("requestId",requestId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"releasedToCode",in.releasedToCode()));
   return new Result(requestId,false);
  });
 }
 private UUID insertRepeat(Connection c,TrustedAccessContext a,String ref,UUID command,UUID requestId,String reasonCode,int count,String note,Instant now)throws SQLException{
  UUID id=UUID.randomUUID();
  exec(c,"INSERT INTO imaging_repeat_rejects (tenant_id,facility_id,repeat_id,command_id,request_id,reason_code,rejected_count,note,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,requestId,reasonCode,count,note,a.actorId(),java.sql.Timestamp.from(now),ref);
  return id;
 }
 /** Log rejected or repeated images for an acquired examination, with the reason. Append-only register. */
 public Result recordRepeat(TrustedAccessContext a,UUID command,UUID requestId,String reasonCode,Integer count,String note,Instant now){
  need(a,"imaging:acquire");
  if(reasonCode==null||!REASON.matcher(reasonCode).matches()||count==null||count<1||count>100000||(note!=null&&note.length()>500))throw new ImagingRefusal("invalid_repeat_reject");
  return tx((c,ref)->{
   lockRequest(c,requestId);
   var done=one(c,"SELECT repeat_id,recorded_by,request_id FROM imaging_repeat_rejects WHERE command_id=?",command);
   if(done!=null){
    if(!a.actorId().equals(uid(done.get("recordedBy")))||!requestId.equals(uid(done.get("requestId"))))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("repeatId")),true);
   }
   if(one(c,"SELECT 1 AS acq FROM imaging_acquisitions WHERE request_id=?",requestId)==null)throw new ImagingRefusal("illegal_state");
   UUID id=insertRepeat(c,a,ref,command,requestId,reasonCode,count,note,now);
   event(c,a,ref,requestId,command,"REPEAT_LOGGED",now,m("reasonCode",reasonCode,"count",count,"note",note));
   return new Result(id,false);
  });
 }

 // ---- V630 study measurements ----------------------------------------------------------------------------------------------------
 public record Measurement(String code,String value,String unit){}
 private static final Pattern MEASURE_GROUP=Pattern.compile("^[A-Za-z][A-Za-z ]{1,39}$");
 private static final Pattern MEASURE_CODE=Pattern.compile("^[a-z][a-z0-9_]{1,63}$");
 private static final Pattern MEASURE_UNIT=Pattern.compile("^[A-Za-z%/0-9.]{1,16}$");
 /** Record a set of measurements on an acquired study, one row each. Append-only: a correction is a new row; readers take the latest per code.
  * Idempotent by command id (same actor, same request). Closed once the report is verified unless a draft amendment is open (database enforced). */
 public Result recordMeasurements(TrustedAccessContext a,UUID command,UUID requestId,String group,List<Measurement> items,Instant now){
  need(a,"imaging:report");
  if(group==null||!MEASURE_GROUP.matcher(group).matches()||items==null||items.isEmpty()||items.size()>40)throw new ImagingRefusal("invalid_measurement");
  Set<String> seen=new HashSet<>();
  for(var it:items){
   if(it==null||it.code()==null||!MEASURE_CODE.matcher(it.code()).matches()||!seen.add(it.code())||it.value()==null||it.value().isBlank()||it.value().strip().length()>120
    ||(it.unit()!=null&&!MEASURE_UNIT.matcher(it.unit()).matches()))throw new ImagingRefusal("invalid_measurement");
  }
  return tx((c,ref)->{
   lockRequest(c,requestId);
   var done=one(c,"SELECT recorded_by,request_id FROM imaging_study_measurements WHERE command_id=? LIMIT 1",command);
   if(done!=null){
    if(!a.actorId().equals(uid(done.get("recordedBy")))||!requestId.equals(uid(done.get("requestId"))))throw new ImagingRefusal("command_id_reused");
    return new Result(command,true);
   }
   if(one(c,"SELECT 1 AS acq FROM imaging_acquisitions WHERE request_id=?",requestId)==null)throw new ImagingRefusal("illegal_state");
   for(var it:items)
    exec(c,"INSERT INTO imaging_study_measurements (tenant_id,facility_id,measurement_id,command_id,request_id,group_code,measurement_code,value_text,unit_code,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),UUID.randomUUID(),command,requestId,group,it.code(),it.value().strip(),it.unit(),a.actorId(),java.sql.Timestamp.from(now),ref);
   event(c,a,ref,requestId,command,"MEASUREMENTS_RECORDED",now,m("group",group,"count",items.size()));
   return new Result(command,false);
  });
 }

 // ---- V631 price change requests to finance -----------------------------------------------------------------------------------------
 private static final Pattern CHARGE_CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$");
 /** Ask finance to change an imaging price. Recorded append-only; the outbox event imaging.price_change_requested goes to operations
  * billing in the same transaction. Idempotent by command id. Imaging never changes a price itself. */
 public Result requestPriceChange(TrustedAccessContext a,UUID command,String chargeCode,Long proposedMinor,String reason,Instant now){
  need(a,"imaging:config-draft");
  if(chargeCode==null||!CHARGE_CODE.matcher(chargeCode).matches()||proposedMinor==null||proposedMinor<0||proposedMinor>1_000_000_000_000L
   ||reason==null||reason.isBlank()||reason.strip().length()>1000)throw new ImagingRefusal("invalid_price_request");
  return tx((c,ref)->{
   var done=one(c,"SELECT price_request_id,requested_by,charge_code,proposed_minor FROM imaging_price_requests WHERE command_id=?",command);
   if(done!=null){
    if(!a.actorId().equals(uid(done.get("requestedBy")))||!chargeCode.equals(done.get("chargeCode"))||proposedMinor.longValue()!=((Number)done.get("proposedMinor")).longValue())throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("priceRequestId")),true);
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_price_requests (tenant_id,facility_id,price_request_id,command_id,charge_code,proposed_minor,reason,requested_by,requested_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,chargeCode,proposedMinor,reason.strip(),a.actorId(),java.sql.Timestamp.from(now),ref);
   outbox(c,a,ref,id,1,"imaging.price_change_requested",command,m("priceRequestId",id.toString(),"chargeCode",chargeCode,"proposedMinor",proposedMinor,"reason",reason.strip(),"requestedBy",a.actorId().toString()));
   audit(c,a,null,"m12.price.change_requested",command,ref);
   return new Result(id,false);
  });
 }

 // ---- V509 machine register, maintenance and QC ------------------------------------------------------------------------------------
 public Result createMachine(TrustedAccessContext a,UUID command,String code,String name,String room,String modalityCode,String model,String serialNumber,String aeTitle,java.time.LocalDate nextServiceDate,Instant now){
  need(a,"imaging:config-draft");
  if(code==null||!MACHINE_CODE.matcher(code).matches()||name==null||name.isBlank()||name.strip().length()>120||room==null||room.isBlank()||room.strip().length()>80
   ||modalityCode==null||!MODALITY.matcher(modalityCode).matches()
   ||(model!=null&&(model.isBlank()||model.strip().length()>120))||(serialNumber!=null&&(serialNumber.isBlank()||serialNumber.strip().length()>80))
   ||(aeTitle!=null&&(aeTitle.isBlank()||aeTitle.strip().length()>64)))throw new ImagingRefusal("invalid_machine");
  return tx((c,ref)->{
   var done=one(c,"SELECT machine_id,code FROM imaging_machines WHERE command_id=?",command);
   if(done!=null){
    if(!code.equals(done.get("code")))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("machineId")),true);
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_machines (tenant_id,facility_id,machine_id,command_id,code,name,room,modality_code,model,serial_number,ae_title,state_code,next_service_date,version,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,'IN_SERVICE',?,1,?)",
    a.tenantId(),a.facilityId(),id,command,code,name.strip(),room.strip(),modalityCode,model==null?null:model.strip(),serialNumber==null?null:serialNumber.strip(),aeTitle==null?null:aeTitle.strip(),nextServiceDate,ref);
   audit(c,a,null,"m12.machine.create",command,ref);
   return new Result(id,false);
  });
 }
 /** Puts a machine in service, under restriction or out of service. Needs imaging:config-approve. The same state again changes nothing. */
 public Result changeMachineState(TrustedAccessContext a,UUID command,UUID machineId,String state,String reasonCode,Instant now){
  need(a,"imaging:config-approve");
  if(!Set.of("IN_SERVICE","RESTRICTED","OUT_OF_SERVICE").contains(state)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_machine");
  return tx((c,ref)->{
   var mc=one(c,"SELECT code,state_code,version FROM imaging_machines WHERE machine_id=? FOR UPDATE",machineId);
   if(mc==null)throw new ImagingRefusal("not_found");
   if(state.equals(mc.get("stateCode")))return new Result(machineId,true);
   if(exec(c,"UPDATE imaging_machines SET state_code=?,version=? WHERE machine_id=? AND version=?",state,((Number)mc.get("version")).intValue()+1,machineId,((Number)mc.get("version")).intValue())!=1)
    throw new ImagingRefusal("stale_version");
   if("OUT_OF_SERVICE".equals(state))machineFault(c,a,ref,command,machineId,String.valueOf(mc.get("code")),state);
   // The reason the person gave stays with the change (the audit keeps codes in small letters).
   SafetyAudit.record(c,a,null,"M12","m12.machine.state",command,ref,"OK",reasonCode.toLowerCase(Locale.ROOT));
   return new Result(machineId,false);
  });
 }
 /** Hands a fault to maintenance in the caller's transaction (ImagingAlertRelay to M37): the machine's own code and its state, never the note. */
 private void machineFault(Connection c,TrustedAccessContext a,String ref,UUID command,UUID machineId,String code,String state)throws SQLException{
  outbox(c,a,ref,UUID.randomUUID(),1,"imaging.machine_fault",command,m("machineId",machineId.toString(),"machineCode",code,"stateCode",state));
 }
 /** Report a fault (work order OPEN) or open a quality check (DUE); machineStateCode withdraws/restricts/restores the machine in the same transaction. */
 public Result reportMaintenance(TrustedAccessContext a,UUID command,UUID machineId,String kind,String title,java.time.LocalDate dueDate,String resultValue,String note,String machineStateCode,Instant now){
  needAny(a,"imaging:acquire","imaging:verify");
  if(!Set.of("WORK_ORDER","QC_CHECK").contains(kind)||title==null||title.isBlank()||title.strip().length()>200
   ||(resultValue!=null&&resultValue.length()>500)||(note!=null&&note.length()>1000)
   ||(machineStateCode!=null&&!Set.of("IN_SERVICE","RESTRICTED","OUT_OF_SERVICE").contains(machineStateCode)))throw new ImagingRefusal("invalid_maintenance");
  return tx((c,ref)->{
   var done=one(c,"SELECT record_id,machine_id FROM imaging_maintenance_records WHERE command_id=?",command);
   if(done!=null){
    if(!machineId.equals(uid(done.get("machineId"))))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("recordId")),true);
   }
   var mc=one(c,"SELECT machine_id,code,state_code,version FROM imaging_machines WHERE machine_id=? FOR UPDATE",machineId);
   if(mc==null)throw new ImagingRefusal("not_found");
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_maintenance_records (tenant_id,facility_id,record_id,command_id,machine_id,kind,title,state_code,due_date,result_value,note,reported_by,reported_at,version,authorization_ref) VALUES (?,?,?,?,?,?,?, ?,?,?,?,?,?,1,?)",
    a.tenantId(),a.facilityId(),id,command,machineId,kind,title.strip(),"WORK_ORDER".equals(kind)?"OPEN":"DUE",dueDate,resultValue,note,a.actorId(),java.sql.Timestamp.from(now),ref);
   if(machineStateCode!=null&&!machineStateCode.equals(mc.get("stateCode")))
    exec(c,"UPDATE imaging_machines SET state_code=?,version=? WHERE machine_id=? AND version=?",machineStateCode,((Number)mc.get("version")).intValue()+1,machineId,((Number)mc.get("version")).intValue());
   // One message for one report, also when it takes the machine out of service at the same time.
   String after=machineStateCode==null?String.valueOf(mc.get("stateCode")):machineStateCode;
   if("WORK_ORDER".equals(kind)||("OUT_OF_SERVICE".equals(after)&&!after.equals(mc.get("stateCode"))))machineFault(c,a,ref,command,machineId,String.valueOf(mc.get("code")),after);
   audit(c,a,null,"m12.maintenance.report",command,ref);
   return new Result(id,false);
  });
 }
 /** Update a work order (OPEN/PLANNED/CLOSED) or record a QC result (PASSED/FAILED). A failed check restricts the machine when it is in service. */
 public Result updateMaintenance(TrustedAccessContext a,UUID command,UUID recordId,String state,String resultValue,String note,Instant now){
  return updateMaintenance(a,command,recordId,state,resultValue,note,false,now);
 }
 /**
  * Item 127: with returnToService, closing a work order (CLOSED) or passing a quality check (PASSED) puts the machine back IN_SERVICE in the same
  * transaction. Refused with any other state, so a machine never comes back on an open or failed record.
  */
 public Result updateMaintenance(TrustedAccessContext a,UUID command,UUID recordId,String state,String resultValue,String note,boolean returnToService,Instant now){
  needAny(a,"imaging:acquire","imaging:verify");
  if(returnToService&&!Set.of("CLOSED","PASSED").contains(state))throw new ImagingRefusal("invalid_maintenance");
  if(state==null||note==null||note.isBlank()||note.length()>1000||(resultValue!=null&&resultValue.length()>500))throw new ImagingRefusal("invalid_maintenance");
  return tx((c,ref)->{
   var rec=one(c,"SELECT machine_id,kind,state_code,version FROM imaging_maintenance_records WHERE record_id=? FOR UPDATE",recordId);
   if(rec==null)throw new ImagingRefusal("not_found");
   if(state.equals(rec.get("stateCode")))return new Result(recordId,true);
   boolean workOrder="WORK_ORDER".equals(rec.get("kind"));
   boolean legal=workOrder?Set.of("OPEN","PLANNED","CLOSED").contains(state):Set.of("PASSED","FAILED").contains(state);
   if(!legal||Set.of("CLOSED","PASSED","FAILED").contains(rec.get("stateCode")))throw new ImagingRefusal("illegal_state");
   if(!workOrder&&(resultValue==null||resultValue.isBlank()))throw new ImagingRefusal("invalid_maintenance");
   if(exec(c,"UPDATE imaging_maintenance_records SET state_code=?,result_value=?,note=?,updated_by=?,updated_at=?,version=? WHERE record_id=? AND version=?",
     state,resultValue,note.strip(),a.actorId(),java.sql.Timestamp.from(now),((Number)rec.get("version")).intValue()+1,recordId,((Number)rec.get("version")).intValue())!=1)
    throw new ImagingRefusal("stale_version");
   if(!workOrder&&"FAILED".equals(state)){
    var mc=one(c,"SELECT state_code,version FROM imaging_machines WHERE machine_id=? FOR UPDATE",uid(rec.get("machineId")));
    if(mc!=null&&"IN_SERVICE".equals(mc.get("stateCode")))
     exec(c,"UPDATE imaging_machines SET state_code='RESTRICTED',version=? WHERE machine_id=? AND version=?",((Number)mc.get("version")).intValue()+1,uid(rec.get("machineId")),((Number)mc.get("version")).intValue());
   }
   if(returnToService){
    var mc=one(c,"SELECT state_code,version FROM imaging_machines WHERE machine_id=? FOR UPDATE",uid(rec.get("machineId")));
    if(mc!=null&&!"IN_SERVICE".equals(mc.get("stateCode"))
      &&exec(c,"UPDATE imaging_machines SET state_code='IN_SERVICE',version=? WHERE machine_id=? AND version=?",((Number)mc.get("version")).intValue()+1,uid(rec.get("machineId")),((Number)mc.get("version")).intValue())!=1)
     throw new ImagingRefusal("stale_version");
    audit(c,a,null,"m12.machine.state",command,ref);
   }
   audit(c,a,null,"m12.maintenance.update",command,ref);
   return new Result(recordId,false);
  });
 }

 // ---- V509 staff dose badges and contrast/consumable stock ------------------------------------------------------------------------
 public Result enterBadge(TrustedAccessContext a,UUID command,UUID wearerId,String badgeCode,String periodLabel,java.math.BigDecimal monthMsv,java.math.BigDecimal yearMsv,Instant now){
  need(a,"imaging:config-approve");
  if(wearerId==null||badgeCode==null||!MACHINE_CODE.matcher(badgeCode).matches()||periodLabel==null||periodLabel.isBlank()||periodLabel.strip().length()>80
   ||badNumber(monthMsv)||badNumber(yearMsv)||monthMsv==null||yearMsv==null)throw new ImagingRefusal("invalid_badge");
  return tx((c,ref)->{
   var done=one(c,"SELECT badge_id,wearer_id FROM imaging_dose_badges WHERE command_id=?",command);
   if(done!=null){
    if(!wearerId.equals(uid(done.get("wearerId"))))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("badgeId")),true);
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_dose_badges (tenant_id,facility_id,badge_id,command_id,wearer_id,badge_code,period_label,month_msv,year_msv,state_code,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,'WORN',?,?,?)",
    a.tenantId(),a.facilityId(),id,command,wearerId,badgeCode,periodLabel.strip(),monthMsv,yearMsv,a.actorId(),java.sql.Timestamp.from(now),ref);
   audit(c,a,null,"m12.badge.enter",command,ref);
   return new Result(id,false);
  });
 }
 /** Marks a worn dose badge as sent to the reading laboratory. Needs imaging:config-approve. */
 public Result sendBadgeForReading(TrustedAccessContext a,UUID command,UUID badgeId,Instant now){
  need(a,"imaging:config-approve");
  return tx((c,ref)->{
   var b=one(c,"SELECT state_code FROM imaging_dose_badges WHERE badge_id=? FOR UPDATE",badgeId);
   if(b==null)throw new ImagingRefusal("not_found");
   if("SENT_FOR_READING".equals(b.get("stateCode")))return new Result(badgeId,true);
   if(exec(c,"UPDATE imaging_dose_badges SET state_code='SENT_FOR_READING',sent_by=?,sent_at=? WHERE badge_id=? AND state_code='WORN'",a.actorId(),java.sql.Timestamp.from(now),badgeId)!=1)
    throw new ImagingRefusal("illegal_state");
   audit(c,a,null,"m12.badge.send_for_reading",command,ref);
   return new Result(badgeId,false);
  });
 }
 /** Adds a contrast or consumable lot. Needs imaging:config-draft. The same command again returns the first item; the same id for another item is refused. */
 public Result createStockItem(TrustedAccessContext a,UUID command,String name,String kind,String lot,java.time.LocalDate expiryDate,int onHand,int minimum,Instant now){
  need(a,"imaging:config-draft");
  if(name==null||name.isBlank()||name.strip().length()>160||!Set.of("CONTRAST","CONSUMABLE").contains(kind)||lot==null||lot.isBlank()||lot.strip().length()>80||onHand<0||minimum<0)
   throw new ImagingRefusal("invalid_stock");
  return tx((c,ref)->{
   var done=one(c,"SELECT item_id,name,lot FROM imaging_stock_items WHERE command_id=?",command);
   if(done!=null){
    if(!name.strip().equals(done.get("name"))||!lot.strip().equals(done.get("lot")))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("itemId")),true);
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_stock_items (tenant_id,facility_id,item_id,command_id,name,kind,lot,expiry_date,on_hand,minimum,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,name.strip(),kind,lot.strip(),expiryDate,onHand,minimum,ref);
   audit(c,a,null,"m12.stock.item_create",command,ref);
   return new Result(id,false);
  });
 }
 /** USED/WASTED subtract (never below zero); COUNTED sets the counted quantity. The movement row is the evidence. */
 public Result recordStockMovement(TrustedAccessContext a,UUID command,UUID itemId,String movementKind,int quantity,String reference,Instant now){
  need(a,"imaging:acquire");
  if(!Set.of("USED","WASTED","COUNTED").contains(movementKind)||quantity<0||("COUNTED".equals(movementKind)?quantity<0:quantity<1)||(reference!=null&&reference.length()>200))
   throw new ImagingRefusal("invalid_stock");
  return tx((c,ref)->{
   var done=one(c,"SELECT movement_id,item_id FROM imaging_stock_movements WHERE command_id=?",command);
   if(done!=null){
    if(!itemId.equals(uid(done.get("itemId"))))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("movementId")),true);
   }
   var item=one(c,"SELECT on_hand FROM imaging_stock_items WHERE item_id=? FOR UPDATE",itemId);
   if(item==null)throw new ImagingRefusal("not_found");
   int onHand=((Number)item.get("onHand")).intValue();
   int updated;
   if("COUNTED".equals(movementKind))updated=quantity;
   else{
    if(quantity>onHand)throw new ImagingRefusal("insufficient_stock");
    updated=onHand-quantity;
   }
   exec(c,"UPDATE imaging_stock_items SET on_hand=? WHERE item_id=?",updated,itemId);
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_stock_movements (tenant_id,facility_id,movement_id,command_id,item_id,movement_kind,quantity,reference,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,itemId,movementKind,quantity,reference,a.actorId(),java.sql.Timestamp.from(now),ref);
   audit(c,a,null,"m12.stock.movement",command,ref);
   return new Result(id,false);
  });
 }

 // ---- V509 room-by-time schedule ---------------------------------------------------------------------------------------------------
 private static java.time.ZoneId scheduleZone(Connection c)throws SQLException{
  var zone=one(c,"SELECT content->>'worklistZone' AS zone FROM imaging_config_items WHERE config_kind='PACS_CONNECTION' AND status='ACTIVE' ORDER BY version DESC LIMIT 1");
  String z=zone==null?null:str(zone.get("zone"));
  if(z!=null)try{return java.time.ZoneId.of(z);}catch(RuntimeException ignored){}
  // No scanner zone: the deployment's facility time zone (MEDICURIA_FACILITY_TIME_ZONE, the setting FacilityZone uses) when it is set;
  // otherwise the platform default time zone (AGENTS section 4), exactly as before (owner rule 2026-12-20: live behaviour unchanged).
  String deployment=System.getenv(org.medicuria.facility.FacilityZone.SETTING);
  if(deployment!=null&&!deployment.isBlank())return org.medicuria.facility.FacilityZone.deployment(System::getenv,new java.util.ArrayList<>());
  return java.time.ZoneId.of("Africa/Douala");
 }
 /** One column per scheduling resource for a day: its active bookings, plus the requests still waiting to be scheduled. */
 public Map<String,Object> scheduleGrid(TrustedAccessContext a,java.time.LocalDate day){
  need(a,"imaging:read");
  return tx((c,ref)->{
   java.time.ZoneId zone=scheduleZone(c);
   Instant from=day.atStartOfDay(zone).toInstant(),to=day.plusDays(1).atStartOfDay(zone).toInstant();
   var resources=rows(c,"SELECT config_key AS resource_ref FROM imaging_config_items WHERE config_kind='SCHEDULING_RESOURCE' AND status='ACTIVE' ORDER BY config_key");
   var bookings=rows(c,"SELECT b.resource_ref,b.starts_at,b.ends_at,b.booking_id,r.request_id,r.accession_number,r.patient_id,r.procedure_display,r.modality_code,r.priority,r.lifecycle_state,r.vetting_state"
    +" FROM imaging_bookings b JOIN imaging_requests r ON r.tenant_id=b.tenant_id AND r.facility_id=b.facility_id AND r.request_id=b.request_id"
    +" WHERE b.status='ACTIVE' AND b.starts_at>=? AND b.starts_at<? ORDER BY b.starts_at,b.resource_ref",java.sql.Timestamp.from(from),java.sql.Timestamp.from(to));
   Map<String,List<Map<String,Object>>> byRoom=new LinkedHashMap<>();
   for(var b:bookings)byRoom.computeIfAbsent(str(b.get("resourceRef")),k->new ArrayList<>()).add(b);
   List<Map<String,Object>> rooms=new ArrayList<>();
   Set<String> seen=new LinkedHashSet<>();
   for(var r:resources){String key=str(r.get("resourceRef"));if(seen.add(key))rooms.add(m("resourceRef",key,"bookings",byRoom.getOrDefault(key,List.of())));}
   for(String key:byRoom.keySet())if(seen.add(key))rooms.add(m("resourceRef",key,"bookings",byRoom.get(key)));
   var unbooked=rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests WHERE cancelled_at IS NULL AND vetting_state<>'RETURNED' AND (lifecycle_state='REQUESTED' AND screening_state IN ('CLEARED','REVIEW_APPROVED') OR lifecycle_state='SCHEDULED' AND no_show_at IS NOT NULL) ORDER BY created_at,request_id LIMIT 200");
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("day",day.toString());out.put("zone",zone.getId());out.put("rooms",rooms);out.put("unbooked",unbooked);
   return out;
  });
 }

 // ---- reads (S01, S03, S04, S07) ---------------------------------------------------------------------------------------------------------------------
 private static final String REQ_COLS="request_id,accession_number,patient_id,encounter_id,requester_id,procedure_system,procedure_code,procedure_display,modality_code,priority,indication,contrast_required,screening_state,screening_confirm_reason,lifecycle_state,version,cancelled_at,cancel_reason_code,created_at,updated_at"
   +",vetting_state,vetting_protocol,vetted_by,vetted_at,vetting_return_reason_code,arrived_at,arrived_by,identity_checks,preparation_code,released_at,released_by,released_to_code,release_collector_name,release_identity_checked,no_show_at,no_show_by,no_show_reason_code,no_show_count";
 /** The version the patient holds and the verified one in force (V1692). */
 private static final String REPORT_HELD=",imaging_patient_report_version(tenant_id,facility_id,request_id) AS patient_report_version,imaging_current_report_version(tenant_id,facility_id,request_id) AS current_report_version",
  REPORT_HELD_R=REPORT_HELD.replace("(tenant_id,facility_id,request_id)","(r.tenant_id,r.facility_id,r.request_id)");
 /** One of the lists of the department, at most 200 lines. Needs imaging:read; the audit trail needs imaging:audit. */
 public List<Map<String,Object>> list(TrustedAccessContext a,String name){
  need(a,"imaging:read");
  if(!LISTS.contains(name))throw new ImagingRefusal("not_found");
  // Item 123: the department audit trail is for the head of department only (AGENTS section 6: no fetch of what the viewer may not see).
  if("audit-trail".equals(name))need(a,"imaging:audit");
  List<Map<String,Object>> out=tx((c,ref)->switch(name){
   // Item 121: "My drafts": report versions still DRAFT written by the person asking, newest first.
   case "my-drafts"->rows(c,"SELECT v.version_id,v.request_id,v.version_no,v.kind,v.authored_at,v.row_version,r.accession_number,r.patient_id,r.procedure_display,r.modality_code,r.priority"
    +" FROM imaging_report_versions v JOIN imaging_requests r ON r.tenant_id=v.tenant_id AND r.facility_id=v.facility_id AND r.request_id=v.request_id"
    +" WHERE v.status='DRAFT' AND v.author_id=? AND r.cancelled_at IS NULL ORDER BY v.authored_at DESC,v.version_id LIMIT 200",a.actorId());
   // Item 122: true counts per queue, counted by the database, so tiles, registers and reports never undercount a list capped at 200 rows.
   // Each row is {queue,count}; the screen shows "200+" with "showing the latest 200" when a count passes the list cap.
   case "summary"->summaryCounts(c,a);
   // The reports the doctor asked for, until this doctor read them; and those of the patients in the doctor's care, until somebody of the care team did.
   case "results"->rows(c,"SELECT r.request_id,(r.requester_id=?) AS requested_by_me,r.accession_number,r.patient_id,r.procedure_display,r.modality_code,v.version_id,v.version_no,v.kind,v.amendment_reason_code,v.critical_finding,v.verified_at FROM imaging_requests r"
    +" CROSS JOIN LATERAL (SELECT * FROM imaging_report_versions x WHERE x.tenant_id=r.tenant_id AND x.facility_id=r.facility_id AND x.request_id=r.request_id AND x.status='VERIFIED' ORDER BY x.version_no DESC LIMIT 1) v"
    +" WHERE (r.requester_id=? OR ? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("r.patient_id",a.permittedPatientIds())+") AND NOT EXISTS (SELECT 1 FROM imaging_events e WHERE e.tenant_id=r.tenant_id AND e.facility_id=r.facility_id AND e.request_id=r.request_id AND e.event_type='REPORT_ACKNOWLEDGED' AND e.detail->>'versionId'=v.version_id::text AND (e.actor_id=? OR r.requester_id<>?))"
    +" ORDER BY v.critical_finding DESC,(r.requester_id=?) DESC,v.verified_at,v.version_id LIMIT 200",a.actorId(),a.actorId(),a.capabilities().contains("imaging:request"),org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()),a.actorId(),a.actorId(),a.actorId());
   case "modality-worklist"->rows(c,"SELECT w.request_id,r.accession_number,r.procedure_display,w.wanted,w.attempts,w.last_reason,w.updated_at FROM imaging_worklist_entries w JOIN imaging_requests r ON r.tenant_id=w.tenant_id AND r.facility_id=w.facility_id AND r.request_id=w.request_id WHERE w.confirmed_revision<w.revision ORDER BY w.updated_at,w.request_id LIMIT 200");
   case "patient-identifiers"->ownAllowed(c,a,mine(rows(c,"SELECT mapping_id,patient_id,issuer,external_id,status,proposed_by,proposed_at,approved_by,approved_at,retired_at FROM imaging_patient_identifiers ORDER BY (status='PROPOSED') DESC,proposed_at DESC,mapping_id LIMIT 200"),"proposedBy","proposedByMe",a));
   // 08-H6, 08-H7: each request also says where its latest report stands, so a returned report or an unfinished amendment is found by its author.
   // The caller's own requests come first, so a busy department never pushes a doctor's request out of the list. Then reports waiting for their author, then every request still to finish: an old one must not fall behind 200 newer finished ones.
   case "requests"->mine(mine(rows(c,"SELECT "+REQ_COLS+REPORT_HELD_R+",(SELECT s.outcome FROM imaging_arrival_screenings s WHERE s.tenant_id=r.tenant_id AND s.facility_id=r.facility_id AND s.request_id=r.request_id ORDER BY s.recorded_at DESC,s.screening_id DESC LIMIT 1) AS arrival_screening"
     // The booked time and the number of pictures, so a list says them for any day and not for today's bookings only.
     +",(SELECT b.starts_at FROM imaging_bookings b WHERE b.tenant_id=r.tenant_id AND b.facility_id=r.facility_id AND b.request_id=r.request_id AND b.status='ACTIVE' ORDER BY b.starts_at LIMIT 1) AS booked_starts_at"
     +",(SELECT q.number_of_instances FROM imaging_acquisitions q WHERE q.tenant_id=r.tenant_id AND q.facility_id=r.facility_id AND q.request_id=r.request_id) AS number_of_images"
     +",l.report_version_id,l.report_kind,l.report_status,l.report_author_id,l.report_return_reason_code,l.report_returned_at FROM imaging_requests r"
     +" LEFT JOIN LATERAL (SELECT v.version_id AS report_version_id,v.kind AS report_kind,v.status AS report_status,v.author_id AS report_author_id,v.return_reason_code AS report_return_reason_code,v.returned_at AS report_returned_at"
     +" FROM imaging_report_versions v WHERE v.tenant_id=r.tenant_id AND v.facility_id=r.facility_id AND v.request_id=r.request_id ORDER BY v.version_no DESC LIMIT 1) l ON true"
     +" ORDER BY (r.requester_id=?) DESC,(l.report_status IS NOT NULL AND l.report_status IN ('DRAFT','RETURNED')) DESC,(r.released_at IS NOT NULL AND imaging_patient_report_version(r.tenant_id,r.facility_id,r.request_id)<imaging_current_report_version(r.tenant_id,r.facility_id,r.request_id)) IS TRUE DESC,(r.cancelled_at IS NULL AND r.released_at IS NULL) DESC,r.created_at DESC,r.request_id LIMIT 200",a.actorId()),"reportAuthorId","reportByMe",a),"requesterId","requestedByMe",a);
   // Item 118: the review queue also holds requests whose arrival screening waits for review (arrivalScreeningReview=true).
   case "screening"->rows(c,"SELECT "+REQ_COLS+",(screening_state<>'PENDING_REVIEW') AS arrival_screening_review FROM imaging_requests r WHERE cancelled_at IS NULL AND (screening_state='PENDING_REVIEW'"
     +" OR (SELECT s.outcome FROM imaging_arrival_screenings s WHERE s.tenant_id=r.tenant_id AND s.facility_id=r.facility_id AND s.request_id=r.request_id ORDER BY s.recorded_at DESC,s.screening_id DESC LIMIT 1)='REVIEW')"
     +" ORDER BY created_at,request_id LIMIT 200");
   case "schedule"->rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests WHERE cancelled_at IS NULL AND vetting_state<>'RETURNED' AND lifecycle_state IN ('REQUESTED','SCHEDULED') AND screening_state IN ('CLEARED','REVIEW_APPROVED') ORDER BY created_at,request_id LIMIT 200");
   // Each examination carries the study reference sent on the scanner worklist, so the acquisition form shows it instead of asking for it.
   // With walk-in allowed (V498) the radiographer also sees requests that are cleared and not yet booked.
   // V1170: readyToScan says whether the drawn scanning queue lists it: the patient was checked in, unless the hospital lists before the check-in.
   // Item 118: each row says how its arrival screening stands (null when none was recorded) so the queue shows Ready or Review.
   case "acquisition"->readyToScan(settingsCurrent(c).rules().scanAfterArrival(),withStudyUid(rows(c,"SELECT "+REQ_COLS+",(SELECT s.outcome FROM imaging_arrival_screenings s WHERE s.tenant_id=r.tenant_id AND s.facility_id=r.facility_id AND s.request_id=r.request_id ORDER BY s.recorded_at DESC,s.screening_id DESC LIMIT 1) AS arrival_screening FROM imaging_requests r WHERE cancelled_at IS NULL AND no_show_at IS NULL AND vetting_state<>'RETURNED' AND (lifecycle_state='SCHEDULED' OR lifecycle_state='REQUESTED' AND screening_state IN ('CLEARED','REVIEW_APPROVED') AND ?) ORDER BY created_at,request_id LIMIT 200",
    org.medicuria.orderflow.OrderFlowSettings.current(c).imagingWalkIn())));
   case "dose-log"->rows(c,"SELECT r.request_id,r.accession_number,r.patient_id,r.procedure_display,r.modality_code,r.priority,a.acquisition_id,a.performed_by,a.performed_at,a.outcome,a.number_of_series,a.number_of_instances,"
     +"a.contrast_given,a.contrast_agent,a.contrast_volume_ml::text AS contrast_volume_ml,a.ctdi_vol_mgy::text AS ctdi_vol_mgy,a.dlp_mgy_cm::text AS dlp_mgy_cm,a.dap_gy_cm2::text AS dap_gy_cm2,a.fluoro_seconds,"
     // Item 119: the dose log names the machine used (V1188), when one was recorded.
     +"a.machine_id,mc.name AS machine_name,mc.code AS machine_code"
     +" FROM imaging_acquisitions a JOIN imaging_requests r ON r.tenant_id=a.tenant_id AND r.facility_id=a.facility_id AND r.request_id=a.request_id"
     +" LEFT JOIN imaging_machines mc ON mc.tenant_id=a.tenant_id AND mc.facility_id=a.facility_id AND mc.machine_id=a.machine_id WHERE a.modality_code<>'US' ORDER BY a.performed_at DESC,r.accession_number LIMIT 200");
   case "repeat-reject"->rows(c,"SELECT rr.repeat_id,rr.request_id,rr.reason_code,rr.rejected_count,rr.note,rr.recorded_by,rr.recorded_at,r.accession_number,r.patient_id,r.procedure_display,r.modality_code"
     +" FROM imaging_repeat_rejects rr JOIN imaging_requests r ON r.tenant_id=rr.tenant_id AND r.facility_id=rr.facility_id AND r.request_id=rr.request_id ORDER BY rr.recorded_at DESC,rr.repeat_id LIMIT 200");
   case "staff-badges"->rows(c,"SELECT badge_id,wearer_id,badge_code,period_label,month_msv::text AS month_msv,year_msv::text AS year_msv,state_code,recorded_by,recorded_at,sent_by,sent_at"
     +" FROM imaging_dose_badges WHERE wearer_id=? OR ? ORDER BY recorded_at DESC,badge_id LIMIT 200",a.actorId(),a.capabilities().contains("imaging:verify"));
   case "contrast-stock"->rows(c,"SELECT item_id,name,kind,lot,expiry_date,on_hand,minimum FROM imaging_stock_items ORDER BY kind,name,lot,item_id LIMIT 200");
   case "machines"->rows(c,"SELECT machine_id,code,name,room,modality_code,model,serial_number,ae_title,state_code,next_service_date,version FROM imaging_machines ORDER BY room,name,machine_id LIMIT 200");
   case "maintenance-records"->rows(c,"SELECT rec.record_id,rec.machine_id,rec.kind,rec.title,rec.state_code,rec.due_date,rec.result_value,rec.note,rec.reported_by,rec.reported_at,rec.updated_by,rec.updated_at,rec.version,"
     +"m.name AS machine_name,m.code AS machine_code,m.room AS machine_room,m.state_code AS machine_state_code FROM imaging_maintenance_records rec JOIN imaging_machines m ON m.tenant_id=rec.tenant_id AND m.facility_id=rec.facility_id AND m.machine_id=rec.machine_id ORDER BY rec.reported_at DESC,rec.record_id LIMIT 200");
   case "audit-trail"->rows(c,"SELECT e.seq,e.event_type,e.actor_id,e.occurred_at,e.request_id,e.command_id,e.detail,r.accession_number,r.patient_id"
     +" FROM imaging_events e LEFT JOIN imaging_requests r ON r.tenant_id=e.tenant_id AND r.facility_id=e.facility_id AND r.request_id=e.request_id ORDER BY e.occurred_at DESC,e.seq DESC LIMIT 200");
   default->rows(c,"SELECT v.version_id,v.request_id,r.accession_number,r.patient_id,r.procedure_display,v.version_no,v.kind,v.author_id,v.submitted_at,v.critical_finding,v.row_version FROM imaging_report_versions v JOIN imaging_requests r ON r.tenant_id=v.tenant_id AND r.facility_id=v.facility_id AND r.request_id=v.request_id WHERE v.status='SUBMITTED' ORDER BY v.submitted_at,v.version_id LIMIT 200");
  });
  if(Set.of("requests","schedule","acquisition").contains(name))putPayment(a,out);
  if(Set.of("requests","screening","schedule","acquisition").contains(name))putRequesterNames(out);
  // Who did it, by name, for the same reason: a list of the department never asks for the whole staff register.
  String by=switch(name){case "dose-log"->"performedBy";case "repeat-reject"->"recordedBy";case "staff-badges"->"wearerId";case "audit-trail"->"actorId";default->null;};
  if(by!=null&&!out.isEmpty())tx((c,ref)->{putNames(c,out,by);return null;});
  return out;
 }
 /** Beside each id of a person its registered name: performedBy gives performedName, wearerId gives wearerName. Null for a person who is not in the staff register. */
 private static void putNames(Connection c,List<Map<String,Object>> list,String idKey)throws SQLException{
  Set<UUID> people=new HashSet<>();for(var r:list)if(r.get(idKey)!=null)people.add(uid(r.get(idKey)));
  Map<UUID,String> names=PractitionerReads.names(c,people);
  String nameKey=idKey.replaceFirst("(By|Id)$","")+"Name";
  for(var r:list)r.put(nameKey,r.get(idKey)==null?null:names.get(uid(r.get(idKey))));
 }
 /** The name of the doctor who asked, beside the id: the imaging room does not hold the right to read the whole staff register. Null for a person who is not in it. */
 private void putRequesterNames(List<Map<String,Object>> list){
  if(list.isEmpty())return;
  Set<UUID> people=new HashSet<>();for(var r:list)people.add(uid(r.get("requesterId")));
  Map<UUID,String> names=tx((c,ref)->PractitionerReads.names(c,people));
  for(var r:list)r.put("requesterName",names.get(uid(r.get("requesterId"))));
 }
 private static boolean badNumber(java.math.BigDecimal v){return v!=null&&(v.signum()<0||v.precision()-v.scale()>8||v.scale()>4);}
 /** ownProposalAllowed: whether the person who proposed an archive number may approve it (V1590); enforced on approval, the flag lets the screen offer it. */
 private static List<Map<String,Object>> ownAllowed(Connection c,TrustedAccessContext a,List<Map<String,Object>> rows)throws SQLException{
  boolean own=!rows.isEmpty()&&!org.medicuria.workflowrules.WorkflowRules.on(c,a,WorkflowRule.IMAGING_ARCHIVE_SECOND_PERSON);
  for(var r:rows)r.put("ownProposalAllowed",own);
  return rows;
 }
 private static List<Map<String,Object>> mine(List<Map<String,Object>> rows,String by,String flag,TrustedAccessContext a){
  for(var r:rows)r.put(flag,a.actorId().toString().equals(r.get(by)));
  return rows;
 }
 private static List<Map<String,Object>> readyToScan(boolean afterArrival,List<Map<String,Object>> rows){
  // Item 118: a patient whose arrival screening waits for review, or was declined, is never ready to scan.
  for(var r:rows)r.put("readyToScan",(!afterArrival||r.get("arrivedAt")!=null)&&!Set.of("REVIEW","DECLINED").contains(String.valueOf(r.get("arrivalScreening"))));
  return rows;
 }
 /** Item 122: database counts per queue (no row cap). Same filters as the lists above, so a tile and its list agree. */
 private static List<Map<String,Object>> summaryCounts(Connection c,TrustedAccessContext a) throws SQLException {
  var row=one(c,"SELECT"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL) AS requests,"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL AND vetting_state='NEW' AND lifecycle_state='REQUESTED' AND arrived_at IS NULL AND screening_state IN ('CLEARED','REVIEW_APPROVED')) AS to_vet,"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL AND vetting_state='RETURNED') AS returned_orders,"
   // A patient held by the answers given at arrival waits for the same review.
   +" (SELECT count(*) FROM imaging_requests r WHERE cancelled_at IS NULL AND (screening_state='PENDING_REVIEW' OR (SELECT s.outcome FROM imaging_arrival_screenings s WHERE s.tenant_id=r.tenant_id AND s.facility_id=r.facility_id AND s.request_id=r.request_id ORDER BY s.recorded_at DESC,s.screening_id DESC LIMIT 1)='REVIEW')) AS screening,"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL AND vetting_state<>'RETURNED' AND lifecycle_state IN ('REQUESTED','SCHEDULED') AND screening_state IN ('CLEARED','REVIEW_APPROVED')) AS schedule,"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL AND lifecycle_state='SCHEDULED' AND arrived_at IS NULL AND no_show_at IS NULL) AS awaiting_arrival,"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL AND arrived_at IS NOT NULL AND lifecycle_state IN ('REQUESTED','SCHEDULED')) AS arrived,"
   +" (SELECT count(*) FROM imaging_requests WHERE cancelled_at IS NULL AND lifecycle_state='ACQUIRED') AS to_report,"
   +" (SELECT count(*) FROM imaging_report_versions WHERE status='SUBMITTED') AS verification,"
   +" (SELECT count(*) FROM imaging_report_versions WHERE status='DRAFT' AND author_id=?) AS my_drafts,"
   +" (SELECT count(*) FROM imaging_requests WHERE lifecycle_state='VERIFIED' AND (released_at IS NULL OR imaging_patient_report_version(tenant_id,facility_id,request_id)<imaging_current_report_version(tenant_id,facility_id,request_id))) AS to_release,"
   +" (SELECT count(*) FROM imaging_critical_alerts WHERE status='OPEN') AS open_critical,"
   +" (SELECT count(*) FROM imaging_acquisitions WHERE modality_code<>'US') AS dose_log,"
   +" (SELECT count(*) FROM imaging_repeat_rejects) AS repeat_reject,"
   +" (SELECT count(*) FROM imaging_machines) AS machines,"
   +" (SELECT count(*) FROM imaging_machines WHERE state_code<>'IN_SERVICE') AS machines_not_in_service,"
   +" (SELECT count(*) FROM imaging_maintenance_records WHERE state_code IN ('OPEN','PLANNED','DUE')) AS maintenance_open,"
   +" (SELECT count(*) FROM imaging_stock_items WHERE on_hand<=minimum) AS stock_low",a.actorId());
  List<Map<String,Object>> out=new ArrayList<>();
  // The list cap of the worklists, so the screen can say "200+ - showing the latest 200".
  if(row!=null)for(var e:row.entrySet())out.add(m("queue",e.getKey(),"count",e.getValue(),"listCap",200));
  return out;
 }
 private static List<Map<String,Object>> withStudyUid(List<Map<String,Object>> rows){
  for(var r:rows)if(r.get("requestId") instanceof String id)r.put("worklistStudyUid",studyUidFor(UUID.fromString(id)));
  return rows;
 }
 /** One row in the read audit when a patient's reports are given, not one per report. */
 private static List<Map<String,Object>> reportsRead(Connection c,TrustedAccessContext a,UUID patient,List<Map<String,Object>> reports) throws SQLException {
  if(!reports.isEmpty())org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"imaging_report:read");
  return reports;
 }
 /** One patient's requests, or the latest verified report of each, newest first: read by patient, so an older one is never cut off by the hospital's other work. */
 public List<Map<String,Object>> patientList(TrustedAccessContext a,UUID patient,String name){
  // The requests of a record merged into this one are in the list (REG-01): patientId is the record a request was filed under, chartPatientId the one asked for.
  String chart=ChartRecords.belongs("imaging_requests","r.request_id::text","r.patient_id");
  need(a,"imaging:read");
  if(!a.permittedPatientIds().contains(patient))throw new ImagingRefusal("not_found");
  return tx((c,ref)->inChart(patient,"results".equals(name)
   ?reportsRead(c,a,patient,rows(c,"SELECT r.request_id,r.accession_number,r.patient_id,r.encounter_id,r.procedure_display,r.modality_code,v.version_id,v.version_no,v.kind,v.amendment_reason_code,v.critical_finding,v.verified_at FROM imaging_requests r"
     +" CROSS JOIN LATERAL (SELECT * FROM imaging_report_versions x WHERE x.tenant_id=r.tenant_id AND x.facility_id=r.facility_id AND x.request_id=r.request_id AND x.status='VERIFIED' ORDER BY x.version_no DESC LIMIT 1) v"
     +" WHERE "+chart+" ORDER BY v.verified_at DESC,v.version_id LIMIT 500",patient,patient,patient))
   :rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests r WHERE "+chart+" ORDER BY created_at DESC,request_id LIMIT 500",patient,patient,patient)));
 }
 private static List<Map<String,Object>> inChart(UUID patient,List<Map<String,Object>> rows){for(var r:rows)r.put("chartPatientId",patient.toString());return rows;}
 /** One request with everything that belongs to it. Needs imaging:read. When reports are shown, the reading is written to the audit. */
 public Map<String,Object> detail(TrustedAccessContext a,UUID requestId){
  need(a,"imaging:read");
  Map<String,Object> found=tx((c,ref)->{
   var req=one(c,"SELECT "+REQ_COLS+",screening_answers,released_at,released_to_code,release_collector_name,release_identity_checked,preparation_code"+REPORT_HELD+" FROM imaging_requests WHERE request_id=?",requestId);
   if(req==null)throw new ImagingRefusal("not_found");
   Map<String,Object> out=new LinkedHashMap<>(req);
   out.put("bookings",rows(c,"SELECT booking_id,appointment_ref,resource_ref,starts_at,ends_at,status,booked_by,booked_at,released_at,release_reason_code FROM imaging_bookings WHERE request_id=? ORDER BY booked_at",requestId));
   out.put("acquisition",one(c,"SELECT acquisition_id,performed_by,outcome,modality_code,study_instance_uid,number_of_series,number_of_instances,performed_at,contrast_given,contrast_agent,contrast_volume_ml::text AS contrast_volume_ml,"
    +"ctdi_vol_mgy::text AS ctdi_vol_mgy,dlp_mgy_cm::text AS dlp_mgy_cm,dap_gy_cm2::text AS dap_gy_cm2,fluoro_seconds,machine_id FROM imaging_acquisitions WHERE request_id=?",requestId));
   out.put("worklistStudyUid",studyUidFor(requestId));
   out.put("screeningReview",one(c,"SELECT reviewer_id,decision,reason_code,reviewed_at FROM imaging_screening_reviews WHERE request_id=?",requestId));
   // Item 118: every arrival screening and review, oldest first; the last one decides.
   out.put("arrivalScreenings",rows(c,"SELECT screening_id,kind,outcome,answers,allergy_contrast,allergy_drugs,allergy_latex,allergy_note,reason_code,recorded_by,recorded_at FROM imaging_arrival_screenings WHERE request_id=? ORDER BY recorded_at,screening_id",requestId));
   out.put("reports",rows(c,"SELECT version_id,version_no,kind,amends_version_id,amendment_reason_code,status,findings,impression,comparison,critical_finding,critical_definition_id,author_id,authored_at,submitted_at,verified_by,verified_at,returned_by,returned_at,return_reason_code,row_version FROM imaging_report_versions WHERE request_id=? ORDER BY version_no",requestId));
   out.put("events",rows(c,"SELECT seq,event_type,actor_id,authorization_ref,occurred_at,detail,encode(digest,'hex') AS digest FROM imaging_events WHERE request_id=? ORDER BY seq",requestId));
   out.put("criticalAlerts",alertRows(c,rows(c,"SELECT "+ALERT_COLS+ALERT_JOIN+" WHERE a.request_id=? ORDER BY a.raised_at,a.alert_id",requestId),a));
   // Every time the report was given out, oldest first: which version, to whom, who took it (V1692).
   out.put("handovers",rows(c,"SELECT handover_id,version_id,version_no,released_to_code,collector_name,identity_checked,handed_by,handed_at FROM imaging_report_handovers WHERE request_id=? ORDER BY handed_at,handover_id",requestId));
   out.put("repeatRejects",rows(c,"SELECT repeat_id,reason_code,rejected_count,note,recorded_by,recorded_at FROM imaging_repeat_rejects WHERE request_id=? ORDER BY recorded_at",requestId));
   out.put("measurements",rows(c,"SELECT DISTINCT ON (measurement_code) measurement_code,group_code,value_text,unit_code,recorded_by,recorded_at FROM imaging_study_measurements WHERE request_id=? ORDER BY measurement_code,recorded_at DESC,measurement_id",requestId));
   if(!((List<?>)out.get("reports")).isEmpty())org.medicuria.persistence.RecordReadAudit.write(c,a,uid(req.get("patientId")),"imaging_report:read");
   return out;
  });
  putPayment(a,List.of(found));   // the examination page says that it waits for payment before anybody tries, as the lists do
  return found;
 }
}
