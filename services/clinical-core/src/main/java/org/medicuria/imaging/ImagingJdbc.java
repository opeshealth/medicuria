package org.medicuria.imaging;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;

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
   Boolean contrastGiven,String contrastAgent,java.math.BigDecimal contrastVolumeMl,java.math.BigDecimal ctdiVolMgy,java.math.BigDecimal dlpMgyCm,java.math.BigDecimal dapGyCm2,Integer fluoroSeconds){
  public AcquisitionInput(String studyInstanceUid,String outcome,String modalityCode,int seriesCount,int instanceCount,Instant performedAt,boolean identityConfirmed){
   this(studyInstanceUid,outcome,modalityCode,seriesCount,instanceCount,performedAt,identityConfirmed,null,null,null,null,null,null,null);
  }
 }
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
  * A question object without a code is Q1, Q2, ... by its position.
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
  for(Object k:m.keySet())out.add(String.valueOf(k));
  return out;
 }
 public record ReportInput(String findings,String impression,String comparison,boolean criticalFinding,UUID criticalDefinitionId){}

 private static final Set<String> PROC_SYSTEMS=Set.of("LOINC","SNOMED-CT","RADLEX","LOCAL");
 private static final Set<String> PRIORITIES=Set.of("ROUTINE","URGENT","ASAP","STAT");
 private static final Set<String> CONFIG_KINDS=Set.of("SCREENING_PROTOCOL","REPORT_TEMPLATE","CRITICAL_FINDING_DEFINITION","SCHEDULING_RESOURCE","PACS_CONNECTION");
 private static final Set<String> LISTS=Set.of("requests","screening","schedule","acquisition","verification","results","modality-worklist","patient-identifiers");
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
 private record Req(UUID patientId,UUID requesterId,String lifecycle,String screening,int version,boolean cancelled,String modality,String accession){}
 private Req lockRequest(Connection c,UUID id) throws SQLException {
  var r=one(c,"SELECT patient_id,requester_id,lifecycle_state,screening_state,version,cancelled_at,modality_code,accession_number FROM imaging_requests WHERE request_id=? FOR UPDATE",id);
  if(r==null)throw new ImagingRefusal("not_found");
  return new Req(uid(r.get("patientId")),uid(r.get("requesterId")),str(r.get("lifecycleState")),str(r.get("screeningState")),((Number)r.get("version")).intValue(),r.get("cancelledAt")!=null,str(r.get("modalityCode")),str(r.get("accessionNumber")));
 }
 private static void versionMatches(Req r,Integer expected){if(expected==null||expected!=r.version())throw new ImagingRefusal("stale_version");}
 private static void liveRequest(Req r){if(r.cancelled())throw new ImagingRefusal("request_cancelled");}
 private void checkPatient(Connection c,UUID patient) throws SQLException {
  var r=one(c,"SELECT identity_status FROM patient_master_index WHERE patient_id=?",patient);
  if(r==null)throw new ImagingRefusal("not_found");
  if("MERGED".equals(r.get("identityStatus")))throw new ImagingRefusal("patient_merged");
 }
 /** Moves the request row (version always +1) and returns the new version. */
 private int touch(Connection c,TrustedAccessContext a,UUID id,Req r,String newLifecycle,Instant now) throws SQLException {
  if(exec(c,"UPDATE imaging_requests SET lifecycle_state=?,version=?,updated_at=? WHERE request_id=? AND version=?",newLifecycle,r.version()+1,now,id,r.version())!=1)throw new ImagingRefusal("stale_version");
  return r.version()+1;
 }

 /** {"<modality>":{"<procedure system>":["<code>",...]}}: the examinations one M02 imaging resource performs. */
 /** Which credentials of this facility are present in the secret store. Never the values. */
 public Map<String,Boolean> pacsCredentials(TrustedAccessContext a){return pacs.credentials(a);}
 private static boolean validResource(Map<String,Object> content){
  return content.entrySet().stream().allMatch(e->MODALITY.matcher(e.getKey()).matches()&&e.getValue() instanceof Map<?,?> systems&&!systems.isEmpty()
   &&systems.entrySet().stream().allMatch(x->PROC_SYSTEMS.contains(x.getKey())&&x.getValue() instanceof List<?> codes&&!codes.isEmpty()&&codes.stream().allMatch(v->v instanceof String code&&CODE.matcher(code).matches())));
 }
 // ---- governed configuration (empty by default; maker-checker) ------------------------------------------------------------------------------------------
 public Result draftConfig(TrustedAccessContext a,UUID command,String kind,String key,Map<String,Object> content,Instant now){
  need(a,"imaging:config-draft");
  if(!CONFIG_KINDS.contains(kind)||key==null||!KEY.matcher(key).matches()||content==null||content.isEmpty()||("SCHEDULING_RESOURCE".equals(kind)&&!validResource(content))
    ||("PACS_CONNECTION".equals(kind)&&!("default".equals(key)&&ImagingFacilityConnections.valid(content))))throw new ImagingRefusal("invalid_configuration");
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
   if("PACS_CONNECTION".equals(kind))audit(c,a,null,"m12.pacs_connection.propose",command,ref);
   return new Result(id,false);
  });
 }
 /** Approval activates the version and retires the previous ACTIVE one of the same kind and key, atomically. The approver must differ from the drafter. */
 public Result approveConfig(TrustedAccessContext a,UUID configId,Instant now){
  need(a,"imaging:config-approve");
  return tx((c,ref)->{
   var cfg=one(c,"SELECT config_kind,config_key,command_id,status,drafted_by,approved_by FROM imaging_config_items WHERE config_id=?",configId);
   if(cfg==null)throw new ImagingRefusal("not_found");
   if("ACTIVE".equals(cfg.get("status"))&&a.actorId().toString().equals(cfg.get("approvedBy")))return new Result(configId,true);
   if(!"DRAFT".equals(cfg.get("status")))throw new ImagingRefusal("illegal_state");
   if(a.actorId().toString().equals(cfg.get("draftedBy")))throw new ImagingRefusal("separation_of_duties");
   exec(c,"UPDATE imaging_config_items SET status='RETIRED',retired_by=?,retired_at=? WHERE config_kind=? AND config_key=? AND status='ACTIVE'",a.actorId(),now,cfg.get("configKind"),cfg.get("configKey"));
   if(exec(c,"UPDATE imaging_config_items SET status='ACTIVE',approved_by=?,approved_at=?,approve_authorization_ref=? WHERE config_id=? AND status='DRAFT'",a.actorId(),now,ref,configId)!=1)throw new ImagingRefusal("illegal_state");
   // Another worklist server does not know the booked examinations yet.
   if("PACS_CONNECTION".equals(cfg.get("configKind"))){
    exec(c,"UPDATE imaging_worklist_entries SET revision=revision+1,updated_at=? WHERE wanted='PRESENT'",now);
    audit(c,a,null,"m12.pacs_connection.approve",uid(cfg.get("commandId")),ref);
   }
   return new Result(configId,false);
  });
 }
 public Result retireConfig(TrustedAccessContext a,UUID configId,Instant now){
  need(a,"imaging:config-approve");
  return tx((c,ref)->{
   var cfg=one(c,"SELECT config_kind,command_id,status FROM imaging_config_items WHERE config_id=?",configId);
   if(cfg==null)throw new ImagingRefusal("not_found");
   if("RETIRED".equals(cfg.get("status")))return new Result(configId,true);
   if(exec(c,"UPDATE imaging_config_items SET status='RETIRED',retired_by=?,retired_at=? WHERE config_id=? AND status IN ('DRAFT','ACTIVE')",a.actorId(),now,configId)!=1)throw new ImagingRefusal("illegal_state");
   if("PACS_CONNECTION".equals(cfg.get("configKind")))audit(c,a,null,"m12.pacs_connection.retire",uid(cfg.get("commandId")),ref);
   return new Result(configId,false);
  });
 }
 public List<Map<String,Object>> listConfig(TrustedAccessContext a,String kind){
  need(a,"imaging:read");
  if(!CONFIG_KINDS.contains(kind))throw new ImagingRefusal("invalid_configuration");
  // draftedByMe: the drafter cannot approve their own draft (enforced on approval); the flag lets the screen not offer it.
  return tx((c,ref)->mine(rows(c,"SELECT config_id,config_kind,config_key,version,status,content,drafted_by,drafted_at,approved_by,approved_at,retired_at FROM imaging_config_items WHERE config_kind=? ORDER BY config_key,version",kind),"draftedBy","draftedByMe",a));
 }

 // ---- S02 request and screening ---------------------------------------------------------------------------------------------------------------------------
 public Result createRequest(TrustedAccessContext a,UUID command,RequestInput in,Instant now){
  need(a,"imaging:request");
  if(in==null||in.patientId()==null||in.encounterId()==null||!PROC_SYSTEMS.contains(in.procedureSystem())||in.procedureCode()==null||!CODE.matcher(in.procedureCode()).matches()
     ||in.procedureDisplay()==null||in.procedureDisplay().isBlank()||in.procedureDisplay().length()>200||in.modalityCode()==null||!MODALITY.matcher(in.modalityCode()).matches()
     ||!PRIORITIES.contains(in.priority())||in.indication()==null||in.indication().isBlank()||in.indication().length()>1000
     ||!SCREENING_OUTCOMES.contains(in.screeningOutcome())||in.screeningAnswers()==null)throw new ImagingRefusal("invalid_request");
  String answers=ImagingJson.render(in.screeningAnswers());
  if(answers.length()>15000)throw new ImagingRefusal("invalid_request");
  return tx((c,ref)->{
   var done=one(c,"SELECT request_id,patient_id,modality_code,requester_id FROM imaging_requests WHERE command_id=?",command);
   if(done!=null){
    if(!in.patientId().toString().equals(done.get("patientId"))||!in.modalityCode().equals(done.get("modalityCode"))||!a.actorId().toString().equals(done.get("requesterId")))throw new ImagingRefusal("command_id_reused");
    return new Result(uid(done.get("requestId")),true);
   }
   checkPatient(c,in.patientId());
   var protocol=one(c,"SELECT config_id,content FROM imaging_config_items WHERE config_kind='SCREENING_PROTOCOL' AND config_key=? AND status='ACTIVE'",in.modalityCode());
   if(protocol==null)throw new ImagingRefusal("screening_protocol_not_configured");
   // Every question of the approved protocol needs an explicit answer: a screening is never sent with a question left blank (audit W3-02).
   for(String q:screeningQuestionCodes(protocol.get("content"))){
    Object answer=in.screeningAnswers().get(q);
    if(!(answer instanceof String t)||t.isBlank())throw new ImagingRefusal("screening_incomplete");
   }
   var acc=one(c,"INSERT INTO imaging_accession_counters (tenant_id,facility_id,next_value) VALUES (?,?,2) ON CONFLICT (tenant_id,facility_id) DO UPDATE SET next_value=imaging_accession_counters.next_value+1 RETURNING lpad((next_value-1)::text,12,'0') AS accession",a.tenantId(),a.facilityId());
   UUID id=UUID.randomUUID();
   // Only an explicit CLEARED by the requester skips review; NOT_CLEARED, UNKNOWN and REFERRED go to an independent reviewer.
   String screening="CLEARED".equals(in.screeningOutcome())?"CLEARED":"PENDING_REVIEW";
   exec(c,"INSERT INTO imaging_requests (tenant_id,facility_id,request_id,command_id,patient_id,encounter_id,requester_id,accession_number,procedure_system,procedure_code,procedure_display,modality_code,priority,indication,contrast_required,screening_config_id,screening_answers,screening_state,lifecycle_state,version,created_at,updated_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,'REQUESTED',1,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,in.patientId(),in.encounterId(),a.actorId(),acc.get("accession"),in.procedureSystem(),in.procedureCode(),in.procedureDisplay().strip(),in.modalityCode(),in.priority(),
    in.indication().strip(),in.contrastRequired(),uid(protocol.get("configId")),answers,screening,now,now,ref);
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
   if(a.actorId().equals(r.requesterId()))throw new ImagingRefusal("separation_of_duties");
   exec(c,"INSERT INTO imaging_screening_reviews (tenant_id,facility_id,review_id,command_id,request_id,reviewer_id,decision,reason_code,reviewed_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,requestId,a.actorId(),decision,reasonCode,now,ref);
   String state="APPROVED".equals(decision)?"REVIEW_APPROVED":"REVIEW_DECLINED";
   if(exec(c,"UPDATE imaging_requests SET screening_state=?,version=?,updated_at=? WHERE request_id=? AND version=?",state,r.version()+1,now,requestId,r.version())!=1)throw new ImagingRefusal("stale_version");
   event(c,a,ref,requestId,command,"SCREENING_REVIEWED",now,m("decision",decision,"reasonCode",reasonCode));
   outbox(c,a,ref,requestId,r.version()+1,"imaging.screening_reviewed",command,m("requestId",requestId.toString(),"decision",decision));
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
   liveRequest(r);versionMatches(r,expectedVersion);
   if(!Set.of("REQUESTED","SCHEDULED").contains(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   if(!Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening()))throw new ImagingRefusal(r.screening().equals("REVIEW_DECLINED")?"screening_declined":"screening_pending");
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
   int v=touch(c,a,requestId,r,"SCHEDULED",now);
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
  need(a,"imaging:acquire");
  if(in==null||in.studyInstanceUid()!=null&&(in.studyInstanceUid().length()>64||!STUDY_UID.matcher(in.studyInstanceUid()).matches())||!Set.of("COMPLETED","PARTIAL").contains(in.outcome())
     ||in.modalityCode()!=null&&!MODALITY.matcher(in.modalityCode()).matches()||in.seriesCount()<0||in.seriesCount()>10000||in.instanceCount()<0||in.instanceCount()>1000000
     ||in.performedAt()==null||in.performedAt().isAfter(now.plusSeconds(300))||!in.identityConfirmed())throw new ImagingRefusal("invalid_acquisition");
  // Contrast: an agent is named whenever contrast was given; volume and agent only then. Dose values are non-negative (recorded, never judged).
  if(Boolean.TRUE.equals(in.contrastGiven())&&(in.contrastAgent()==null||in.contrastAgent().isBlank()||in.contrastAgent().strip().length()>120)
     ||!Boolean.TRUE.equals(in.contrastGiven())&&(in.contrastAgent()!=null||in.contrastVolumeMl()!=null)
     ||badNumber(in.contrastVolumeMl())||badNumber(in.ctdiVolMgy())||badNumber(in.dlpMgyCm())||badNumber(in.dapGyCm2())||in.fluoroSeconds()!=null&&(in.fluoroSeconds()<0||in.fluoroSeconds()>86400))throw new ImagingRefusal("invalid_acquisition");
  return tx((c,ref)->{
   Req r=lockRequest(c,requestId);
   if(seen(c,a,command,"ACQUIRED",requestId)!=null)return new Result(requestId,true);
   liveRequest(r);versionMatches(r,expectedVersion);
   // Walk-in (order-flow setting, V498; on unless the hospital turned it off): a request whose screening is cleared is performed without an appointment.
   boolean walkIn="REQUESTED".equals(r.lifecycle())&&Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening())&&org.medicuria.orderflow.OrderFlowSettings.current(c).imagingWalkIn();
   if(!walkIn&&"REQUESTED".equals(r.lifecycle())&&!Set.of("CLEARED","REVIEW_APPROVED").contains(r.screening()))throw new ImagingRefusal(r.screening().equals("REVIEW_DECLINED")?"screening_declined":"screening_pending");
   if(!walkIn&&!"SCHEDULED".equals(r.lifecycle()))throw new ImagingRefusal("illegal_state");
   checkPatient(c,r.patientId());
   // A request that needs contrast must say whether it was given: an unanswered contrast question is refused, not stored as "no".
   var contrastRequired=one(c,"SELECT contrast_required FROM imaging_requests WHERE request_id=?",requestId);
   if(contrastRequired!=null&&Boolean.TRUE.equals(contrastRequired.get("contrastRequired"))&&in.contrastGiven()==null)throw new ImagingRefusal("contrast_answer_required");
   String study=in.studyInstanceUid()==null?studyUidFor(requestId):in.studyInstanceUid(),modality=in.modalityCode()==null?r.modality():in.modalityCode();
   String appointmentCheck=walkIn?"WALK_IN":recheckAppointment(c,a,requestId,r.patientId());
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO imaging_acquisitions (tenant_id,facility_id,acquisition_id,command_id,request_id,performed_by,outcome,modality_code,study_instance_uid,number_of_series,number_of_instances,identity_confirmed,performed_at,recorded_at,authorization_ref,"
    +"contrast_given,contrast_agent,contrast_volume_ml,ctdi_vol_mgy,dlp_mgy_cm,dap_gy_cm2,fluoro_seconds) VALUES (?,?,?,?,?,?,?,?,?,?,?,true,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,requestId,a.actorId(),in.outcome(),modality,study,in.seriesCount(),in.instanceCount(),in.performedAt(),now,ref,
    in.contrastGiven(),in.contrastAgent()==null?null:in.contrastAgent().strip(),in.contrastVolumeMl(),in.ctdiVolMgy(),in.dlpMgyCm(),in.dapGyCm2(),in.fluoroSeconds());
   int v=touch(c,a,requestId,r,"ACQUIRED",now);
   if(!walkIn)want(c,a,requestId,"ABSENT",now); // a walk-in was never on the scanner worklist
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
   }
   return new Result(versionId,false);
  });
 }
 /** S07 verification: the verifier must differ from the author (here and in the database); a lost race on the same version admits exactly one verifier. */
 public Result verifyReport(TrustedAccessContext a,UUID command,UUID versionId,Integer expectedRowVersion,Instant now){
  need(a,"imaging:verify");
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_VERIFIED",v.requestId())!=null)return new Result(versionId,true);
   Req r=lockRequest(c,v.requestId());
   if(a.actorId().equals(v.authorId()))throw new ImagingRefusal("separation_of_duties");
   if(!"SUBMITTED".equals(v.status()))throw new ImagingRefusal(Set.of("VERIFIED","RETURNED").contains(v.status())?"report_already_decided":"illegal_state");
   if(expectedRowVersion==null||expectedRowVersion!=v.rowVersion())throw new ImagingRefusal("stale_version");
   int rv=v.rowVersion()+1;
   if(exec(c,"UPDATE imaging_report_versions SET status='VERIFIED',verified_by=?,verified_at=?,verify_authorization_ref=?,row_version=? WHERE version_id=? AND status='SUBMITTED' AND row_version=?",
      a.actorId(),now,ref,rv,versionId,v.rowVersion())!=1)throw new ImagingRefusal("report_already_decided");
   if("ORIGINAL".equals(v.kind())&&"REPORTED".equals(r.lifecycle()))touch(c,a,v.requestId(),r,"VERIFIED",now);
   event(c,a,ref,v.requestId(),command,"REPORT_VERIFIED",now,m("versionId",versionId.toString(),"kind",v.kind()));
   outbox(c,a,ref,versionId,rv,"AMENDMENT".equals(v.kind())?"imaging.report_amended":"imaging.report_verified",command,
    m("requestId",v.requestId().toString(),"reportVersionId",versionId.toString(),"accessionNumber",r.accession(),"patientId",r.patientId().toString(),"critical",v.critical(),
     "requestingClinicianId",r.requesterId().toString()));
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
   if(!a.actorId().equals(r.requesterId()))throw new ImagingRefusal("permission_denied");
   if(!"VERIFIED".equals(v.status()))throw new ImagingRefusal("illegal_state");
   var latest=one(c,"SELECT version_id FROM imaging_report_versions WHERE request_id=? AND status='VERIFIED' ORDER BY version_no DESC LIMIT 1",v.requestId());
   if(!versionId.equals(uid(latest.get("versionId"))))throw new ImagingRefusal("stale_version");
   if(one(c,"SELECT 1 AS done FROM imaging_events WHERE request_id=? AND event_type='REPORT_ACKNOWLEDGED' AND detail->>'versionId'=?",v.requestId(),versionId.toString())!=null)return new Result(versionId,true);
   event(c,a,ref,v.requestId(),command,"REPORT_ACKNOWLEDGED",now,m("versionId",versionId.toString(),"kind",v.kind()));
   return new Result(versionId,false);
  });
 }
 public Result returnReport(TrustedAccessContext a,UUID command,UUID versionId,String reasonCode,Integer expectedRowVersion,Instant now){
  need(a,"imaging:verify");
  if(reasonCode==null||!REASON.matcher(reasonCode).matches())throw new ImagingRefusal("invalid_reason");
  return tx((c,ref)->{
   Ver v=lockVersion(c,versionId);
   if(seen(c,a,command,"REPORT_RETURNED",v.requestId())!=null)return new Result(versionId,true);
   Req r=lockRequest(c,v.requestId());
   if(a.actorId().equals(v.authorId()))throw new ImagingRefusal("separation_of_duties");
   if(!"SUBMITTED".equals(v.status()))throw new ImagingRefusal(Set.of("VERIFIED","RETURNED").contains(v.status())?"report_already_decided":"illegal_state");
   if(expectedRowVersion==null||expectedRowVersion!=v.rowVersion())throw new ImagingRefusal("stale_version");
   int rv=v.rowVersion()+1;
   if(exec(c,"UPDATE imaging_report_versions SET status='RETURNED',returned_by=?,returned_at=?,return_reason_code=?,row_version=? WHERE version_id=? AND status='SUBMITTED' AND row_version=?",
      a.actorId(),now,reasonCode,rv,versionId,v.rowVersion())!=1)throw new ImagingRefusal("report_already_decided");
   event(c,a,ref,v.requestId(),command,"REPORT_RETURNED",now,m("versionId",versionId.toString(),"reasonCode",reasonCode));
   outbox(c,a,ref,versionId,rv,"imaging.report_returned",command,m("requestId",v.requestId().toString(),"reportVersionId",versionId.toString(),"accessionNumber",r.accession(),"reasonCode",reasonCode));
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
    if(a.actorId().toString().equals(row.get("proposedBy")))throw new ImagingRefusal("separation_of_duties");
    checkPatient(c,uid(row.get("patientId")));
    exec(c,"UPDATE imaging_patient_identifiers SET status='ACTIVE',approved_by=?,approved_at=? WHERE mapping_id=?",a.actorId(),now,mapping);
   }else exec(c,"UPDATE imaging_patient_identifiers SET status='RETIRED',retired_by=?,retired_at=? WHERE mapping_id=?",a.actorId(),now,mapping);
   // Booked examinations of this patient are sent to the scanners again with the identifier that now applies.
   exec(c,"UPDATE imaging_worklist_entries SET revision=revision+1,updated_at=? WHERE wanted='PRESENT' AND request_id IN (SELECT request_id FROM imaging_requests WHERE patient_id=?)",now,uid(row.get("patientId")));
   audit(c,a,uid(row.get("patientId")),approve?"m12.patient_identifier.approve":"m12.patient_identifier.retire",uid(row.get("commandId")),ref);
   return new Result(mapping,false);
  });
 }

 // ---- reads (S01, S03, S04, S07) ---------------------------------------------------------------------------------------------------------------------
 private static final String REQ_COLS="request_id,accession_number,patient_id,encounter_id,requester_id,procedure_system,procedure_code,procedure_display,modality_code,priority,indication,contrast_required,screening_state,lifecycle_state,version,cancelled_at,cancel_reason_code,created_at,updated_at";
 public List<Map<String,Object>> list(TrustedAccessContext a,String name){
  need(a,"imaging:read");
  if(!LISTS.contains(name))throw new ImagingRefusal("not_found");
  return tx((c,ref)->switch(name){
   case "results"->rows(c,"SELECT r.request_id,r.accession_number,r.patient_id,r.procedure_display,r.modality_code,v.version_id,v.version_no,v.kind,v.amendment_reason_code,v.critical_finding,v.verified_at FROM imaging_requests r"
    +" CROSS JOIN LATERAL (SELECT * FROM imaging_report_versions x WHERE x.tenant_id=r.tenant_id AND x.facility_id=r.facility_id AND x.request_id=r.request_id AND x.status='VERIFIED' ORDER BY x.version_no DESC LIMIT 1) v"
    +" WHERE r.requester_id=? AND NOT EXISTS (SELECT 1 FROM imaging_events e WHERE e.tenant_id=r.tenant_id AND e.facility_id=r.facility_id AND e.request_id=r.request_id AND e.event_type='REPORT_ACKNOWLEDGED' AND e.detail->>'versionId'=v.version_id::text)"
    +" ORDER BY v.critical_finding DESC,v.verified_at,v.version_id LIMIT 200",a.actorId());
   case "modality-worklist"->rows(c,"SELECT w.request_id,r.accession_number,r.procedure_display,w.wanted,w.attempts,w.last_reason,w.updated_at FROM imaging_worklist_entries w JOIN imaging_requests r ON r.tenant_id=w.tenant_id AND r.facility_id=w.facility_id AND r.request_id=w.request_id WHERE w.confirmed_revision<w.revision ORDER BY w.updated_at,w.request_id LIMIT 200");
   case "patient-identifiers"->mine(rows(c,"SELECT mapping_id,patient_id,issuer,external_id,status,proposed_by,proposed_at,approved_by,approved_at,retired_at FROM imaging_patient_identifiers ORDER BY (status='PROPOSED') DESC,proposed_at DESC,mapping_id LIMIT 200"),"proposedBy","proposedByMe",a);
   case "requests"->rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests ORDER BY created_at DESC,request_id LIMIT 200");
   case "screening"->rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests WHERE screening_state='PENDING_REVIEW' AND cancelled_at IS NULL ORDER BY created_at,request_id LIMIT 200");
   case "schedule"->rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests WHERE cancelled_at IS NULL AND lifecycle_state IN ('REQUESTED','SCHEDULED') AND screening_state IN ('CLEARED','REVIEW_APPROVED') ORDER BY created_at,request_id LIMIT 200");
   // Each examination carries the study reference sent on the scanner worklist, so the acquisition form shows it instead of asking for it.
   // With walk-in allowed (V498) the radiographer also sees requests that are cleared and not yet booked.
   case "acquisition"->withStudyUid(rows(c,"SELECT "+REQ_COLS+" FROM imaging_requests WHERE cancelled_at IS NULL AND (lifecycle_state='SCHEDULED' OR lifecycle_state='REQUESTED' AND screening_state IN ('CLEARED','REVIEW_APPROVED') AND ?) ORDER BY created_at,request_id LIMIT 200",
    org.medicuria.orderflow.OrderFlowSettings.current(c).imagingWalkIn()));
   default->rows(c,"SELECT v.version_id,v.request_id,r.accession_number,r.patient_id,r.procedure_display,v.version_no,v.kind,v.author_id,v.submitted_at,v.critical_finding,v.row_version FROM imaging_report_versions v JOIN imaging_requests r ON r.tenant_id=v.tenant_id AND r.facility_id=v.facility_id AND r.request_id=v.request_id WHERE v.status='SUBMITTED' ORDER BY v.submitted_at,v.version_id LIMIT 200");
  });
 }
 private static boolean badNumber(java.math.BigDecimal v){return v!=null&&(v.signum()<0||v.precision()-v.scale()>8||v.scale()>4);}
 private static List<Map<String,Object>> mine(List<Map<String,Object>> rows,String by,String flag,TrustedAccessContext a){
  for(var r:rows)r.put(flag,a.actorId().toString().equals(r.get(by)));
  return rows;
 }
 private static List<Map<String,Object>> withStudyUid(List<Map<String,Object>> rows){
  for(var r:rows)if(r.get("requestId") instanceof String id)r.put("worklistStudyUid",studyUidFor(UUID.fromString(id)));
  return rows;
 }
 public Map<String,Object> detail(TrustedAccessContext a,UUID requestId){
  need(a,"imaging:read");
  return tx((c,ref)->{
   var req=one(c,"SELECT "+REQ_COLS+",screening_answers FROM imaging_requests WHERE request_id=?",requestId);
   if(req==null)throw new ImagingRefusal("not_found");
   Map<String,Object> out=new LinkedHashMap<>(req);
   out.put("bookings",rows(c,"SELECT booking_id,appointment_ref,resource_ref,starts_at,ends_at,status,booked_by,booked_at,released_at,release_reason_code FROM imaging_bookings WHERE request_id=? ORDER BY booked_at",requestId));
   out.put("acquisition",one(c,"SELECT acquisition_id,performed_by,outcome,modality_code,study_instance_uid,number_of_series,number_of_instances,performed_at,contrast_given,contrast_agent,contrast_volume_ml::text AS contrast_volume_ml,"
    +"ctdi_vol_mgy::text AS ctdi_vol_mgy,dlp_mgy_cm::text AS dlp_mgy_cm,dap_gy_cm2::text AS dap_gy_cm2,fluoro_seconds FROM imaging_acquisitions WHERE request_id=?",requestId));
   out.put("worklistStudyUid",studyUidFor(requestId));
   out.put("screeningReview",one(c,"SELECT reviewer_id,decision,reason_code,reviewed_at FROM imaging_screening_reviews WHERE request_id=?",requestId));
   out.put("reports",rows(c,"SELECT version_id,version_no,kind,amends_version_id,amendment_reason_code,status,findings,impression,comparison,critical_finding,critical_definition_id,author_id,authored_at,submitted_at,verified_by,verified_at,returned_by,returned_at,return_reason_code,row_version FROM imaging_report_versions WHERE request_id=? ORDER BY version_no",requestId));
   out.put("events",rows(c,"SELECT seq,event_type,actor_id,authorization_ref,occurred_at,detail,encode(digest,'hex') AS digest FROM imaging_events WHERE request_id=? ORDER BY seq",requestId));
   return out;
  });
 }
}
