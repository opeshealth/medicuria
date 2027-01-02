package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The hand-offs between theatre and the other departments (V1291, contract medicuria-m14-ward-links-v1.json):
 * what theatre did, for the ward (medicines already given, orders after the operation, the SBAR handover); the ward nurse's "Before theatre" checks,
 * for theatre; and the emergency department's request for theatre. Every write is one idempotent M14 command with its audit row and outbox event in
 * the same transaction. Reading needs m14:read.
 */
@Service
public final class M14WardLinkService {
 private static final String S="medicuria_operations.";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final M14Service theatre;
 public M14WardLinkService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre){this.store=store;this.jdbc=jdbc;this.theatre=theatre;}

 /** The columns of one ward preparation (alias p); M14Service.details reads the same ones. */
 static final String PREP_COLS="p.preparation_id AS \"preparationId\",p.name_band AS \"nameBand\",p.consent_signed AS \"consentSigned\",p.site_marked AS \"siteMarked\",p.allergies_written AS \"allergiesWritten\","+
  "p.jewellery_removed AS \"jewelleryRemoved\",p.vitals_taken AS \"vitalsTaken\",p.last_food_at AS \"lastFoodAt\",p.last_drink_at AS \"lastDrinkAt\",p.recorded_by AS \"recordedBy\",p.recorded_at AS \"recordedAt\"";
 /** The six lines of the drawn form, every one of which must be ticked ("Not ready: every line must be ticked"). */
 static final List<String> TICKS=List.of("nameBand","consentSigned","siteMarked","allergiesWritten","jewelleryRemoved","vitalsTaken");
 static void requireAllTicked(Map<String,Object> b){for(String t:TICKS)if(!Boolean.TRUE.equals(b.get(t)))throw new WorkflowViolation("m14_ward_prep_not_complete");}

 private static Object out(Object v){
  if(v instanceof java.sql.Timestamp t)return t.toInstant().toString();
  if(v instanceof UUID u)return u.toString();
  return v;
 }
 private List<Map<String,Object>> rows(String sql,Object...args){
  return jdbc.queryForList(sql,args).stream().map(r->{Map<String,Object> m=new LinkedHashMap<>();r.forEach((k,v)->m.put(k,out(v)));return m;}).toList();
 }

 // ---------------------------------------------------------------- theatre to ward
 /** Every theatre case of one patient, also one booked under a record that was merged into this one, newest first, with the ward's own preparation, the medicines given, the orders after the operation and the handover. */
 public Map<String,Object> patientCases(Actor a,String patientRef){
  a.require("m14:read");
  String patient=M14PeriopService.text(patientRef,"invalid_patient_ref",1,160);
  return store.scoped(a,()->{
   List<Map<String,Object>> items=new ArrayList<>();
   for(var c:rows("SELECT c.case_id AS \"caseId\",c.state,c.procedure_code AS \"procedureCode\",g.label_en AS \"procedureEn\",g.label_fr AS \"procedureFr\",c.laterality,c.priority,c.room_code AS \"roomCode\",c.scheduled_start AS \"scheduledStart\" "+
    "FROM "+S+"m14_cases c LEFT JOIN "+S+"m14_config_entries g ON g.cell_id=c.cell_id AND g.facility_id=c.facility_id AND g.kind='PROCEDURE' AND g.code=c.procedure_code "+
    "WHERE c.cell_id=? AND c.facility_id=? AND (c.patient_ref=? OR lower(c.patient_ref)=ANY(CASE WHEN ?::text ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN "+S+"patient_records(c.cell_id,c.facility_id,(?::text)::uuid)::text[] END)) "+
    "AND c.state<>'CANCELLED' ORDER BY c.created_at DESC,c.case_id",a.cell(),a.facility(),patient,patient,patient)){
    UUID id=UUID.fromString((String)c.get("caseId"));
    Map<String,Object> m=new LinkedHashMap<>(theatre.withTheatreCare(a,c));
    m.put("preparation",rows("SELECT "+PREP_COLS+" FROM "+S+"m14_ward_preparations p WHERE p.cell_id=? AND p.facility_id=? AND p.case_id=? ORDER BY p.recorded_at DESC,p.preparation_id LIMIT 1",a.cell(),a.facility(),id).stream().findFirst().orElse(null));
    m.put("handover",rows("SELECT q.situation,q.background,q.assessment,q.recommendation,q.submitted_by AS \"submittedBy\",q.submitted_at AS \"submittedAt\",h.completed_at AS \"acceptedAt\",h.acknowledged_by AS \"acceptedBy\" FROM "+S+"m14_handover_requests q "+
     "LEFT JOIN "+S+"m14_handovers h ON h.cell_id=q.cell_id AND h.facility_id=q.facility_id AND h.case_id=q.case_id AND h.request_id=q.request_id WHERE q.cell_id=? AND q.facility_id=? AND q.case_id=? ORDER BY q.revision DESC LIMIT 1",
     a.cell(),a.facility(),id).stream().findFirst().orElse(null));
    items.add(m);
   }
   return Map.of("items",items);
  });
 }

 /**
  * The operations moved, postponed by an emergency or cancelled since the moment the reader names (without one: in the last day), oldest first: the newest
  * change of each, for the clinical service, which knows the ward of the patient and tells its team. changeId is the id of the audit row, so the reader takes a
  * change once. readThrough is the moment to ask from next; more says that the list was cut there. operationAt is the time the operation has now, or had when it
  * was cancelled; empty while it waits for a new one. The reason stays in the case: it can be clinical.
  */
 public Map<String,Object> wardChanges(Actor a,String since){
  a.require("m14:request");
  Instant asked=M14PeriopService.instant(since,"invalid_since",false);
  return store.scoped(a,()->{
   Instant now=jdbc.queryForObject("SELECT clock_timestamp()",java.sql.Timestamp.class).toInstant(),from=asked==null?now.minus(java.time.Duration.ofHours(24)):asked;
   var found=rows("SELECT * FROM (SELECT DISTINCT ON (e.case_id) e.event_id AS \"changeId\",e.case_id AS \"caseId\",c.patient_ref AS \"patientRef\",c.surgeon_id AS \"surgeonId\","+
   "CASE e.action WHEN 'CASE_CANCELLED' THEN 'CANCELLED' WHEN 'CASE_DISPLACED' THEN 'WAITING' ELSE 'MOVED' END AS kind,e.occurred_at AS \"changedAt\","+
   "CASE WHEN e.action<>'CASE_DISPLACED' THEN c.scheduled_start END AS \"operationAt\" "+
   "FROM "+S+"m14_audit_events e JOIN "+S+"m14_cases c ON c.cell_id=e.cell_id AND c.facility_id=e.facility_id AND c.case_id=e.case_id "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.action IN ('CASE_RESCHEDULED','CASE_DISPLACED','CASE_CANCELLED') AND e.occurred_at>=? "+
   "ORDER BY e.case_id,e.occurred_at DESC) x ORDER BY \"changedAt\",\"changeId\" LIMIT "+(CHANGES+1),a.cell(),a.facility(),java.sql.Timestamp.from(from));
   boolean more=found.size()>CHANGES;
   var items=more?found.subList(0,CHANGES):found;
   return Map.of("items",items,"more",more,"readThrough",more?String.valueOf(items.getLast().get("changedAt")):now.toString());
  });
 }

 private static final int CHANGES=500;

 // ---------------------------------------------------------------- ward to theatre
 /** "Ready for theatre" on the ward nurse's form. The ward right is m14:receive, the one the ward already uses to exchange patients with theatre. */
 public Map<String,Object> recordPreparation(Actor a,UUID caseId,Map<String,Object> b){
  if(!a.permissions().contains("m14:readiness"))a.require("m14:receive");
  requireAllTicked(b);
  Instant food=M14PeriopService.instant(b.get("lastFoodAt"),"invalid_last_food",true),drink=M14PeriopService.instant(b.get("lastDrinkAt"),"invalid_last_drink",true),now=Instant.now();
  M14PeriopService.notFuture(food,now,"invalid_last_food");M14PeriopService.notFuture(drink,now,"invalid_last_drink");
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"food",food.toString(),"drink",drink.toString()));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"WARD_PREPARATION",req,()->{
   var c=theatre.lockCase(a,caseId,true);
   if(!Set.of("PROPOSED","BOOKED","PRE_OP_VERIFIED").contains(c.get("state")))throw new WorkflowViolation("m14_ward_prep_wrong_case_state");
   jdbc.update("INSERT INTO "+S+"m14_ward_preparations(cell_id,facility_id,preparation_id,case_id,name_band,consent_signed,site_marked,allergies_written,jewellery_removed,vitals_taken,last_food_at,last_drink_at,recorded_by) VALUES(?,?,?,?,true,true,true,true,true,true,?,?,?)",
    a.cell(),a.facility(),id,caseId,java.sql.Timestamp.from(food),java.sql.Timestamp.from(drink),a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"wardprep:"+id,"WARD_PREPARATION_RECORDED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   theatre.tell(a,theatre.onShift(a,"m14:intraop"),"The ward has prepared a patient / Le service a préparé un patient","Open Readiness."+M14Service.inRoom(c)+" / Ouvrez Préparation."+M14Service.inRoom(c));
   return Map.of("preparationId",id.toString(),"caseId",caseId.toString());
  });
 }

 // ---------------------------------------------------------------- emergency to theatre
 /** Requests not ended yet, oldest first. truncated says when there are more than 200. */
 public Map<String,Object> openRequests(Actor a){
  a.require("m14:read");
  return store.scoped(a,()->{
   var found=rows("SELECT request_id AS \"requestId\",source,patient_ref AS \"patientRef\",reason,requested_by AS \"requestedBy\",requested_at AS \"requestedAt\" FROM "+S+"m14_theatre_requests "+
    "WHERE cell_id=? AND facility_id=? AND closed_at IS NULL ORDER BY requested_at,request_id LIMIT 201",a.cell(),a.facility());
   boolean more=found.size()>200;
   return Map.of("items",more?found.subList(0,200):found,"truncated",more);
  });
 }
 /** One request per emergency record: a second one for the same record answers with the first. */
 public Map<String,Object> request(Actor a,Map<String,Object> b){
  if(!a.permissions().contains("m14:book"))a.require("m14:request");
  String patient=M14PeriopService.text(b.get("patientRef"),"invalid_patient_ref",1,160),reason=M14PeriopService.text(b.get("reason"),"invalid_reason",3,1000);
  // EMERGENCY: "Transferred to theatre" in the emergency record (13-H11). MATERNITY: "Caesarean called" by the midwife (13-H4, V1300).
  String source=M14PeriopService.oneOf(b.get("source"),Set.of("EMERGENCY","MATERNITY"),"invalid_source");UUID ref=M14CssdRules.uuid(b.get("sourceRef"),"invalid_source_ref");
  var req=new TreeMap<String,Object>(Map.of("patient",patient,"reason",reason,"source",source,"ref",ref.toString()));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"THEATRE_REQUEST",req,()->{
   if(jdbc.update("INSERT INTO "+S+"m14_theatre_requests(cell_id,facility_id,request_id,source,source_ref,patient_ref,reason,requested_by) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(cell_id,facility_id,source,source_ref) DO NOTHING",
     a.cell(),a.facility(),id,source,ref,patient,reason,a.actor())==0){
    var first=jdbc.queryForMap("SELECT request_id,patient_ref FROM "+S+"m14_theatre_requests WHERE cell_id=? AND facility_id=? AND source=? AND source_ref=?",a.cell(),a.facility(),source,ref);
    if(!patient.equals(first.get("patient_ref")))throw new WorkflowViolation("m14_theatre_request_other_patient");
    return Map.of("requestId",first.get("request_id").toString(),"alreadySent",true);
   }
   theatre.audit(a,b.get("commandId"),null,"request:"+id,"THEATRE_REQUESTED",null,"WAITING",null,req);
   // The words carry no patient and no clinical value; the theatre team opens Book a procedure to see who is waiting.
   // Somebody must come: when nobody with one of these rights is on shift, all who hold it are told.
   theatre.tell(a,theatre.onShiftOrAll(a,"m14:book","m14:intraop","m14:anaesthesia"),"MATERNITY".equals(source)?"CAESAREAN called: woman sent to theatre / CÉSARIENNE demandée : patiente envoyée au bloc":"EMERGENCY: patient sent to theatre / URGENCE : patient envoyé au bloc",
    "Open Book a procedure, the patient is waiting there. / Ouvrez Programmer un acte, le patient y attend.");
   return Map.of("requestId",id.toString(),"alreadySent",false);
  });
 }
 /**
  * The labour ward takes its call back. The sender knows its own record, not the request, so the request is found by source and record.
  * A request still waiting is closed; one already booked keeps its case, and the theatre team decides whether to cancel it.
  */
 public Map<String,Object> withdrawRequest(Actor a,Map<String,Object> b){
  if(!a.permissions().contains("m14:book"))a.require("m14:request");
  String source=M14PeriopService.oneOf(b.get("source"),Set.of("EMERGENCY","MATERNITY"),"invalid_source");UUID ref=M14CssdRules.uuid(b.get("sourceRef"),"invalid_source_ref");
  var req=new TreeMap<String,Object>(Map.of("source",source,"ref",ref.toString()));
  return theatre.cmd(a,b.get("commandId"),"THEATRE_REQUEST_WITHDRAW",req,()->{
   var found=jdbc.queryForList("SELECT request_id,case_id,closed_at FROM "+S+"m14_theatre_requests WHERE cell_id=? AND facility_id=? AND source=? AND source_ref=? FOR UPDATE",a.cell(),a.facility(),source,ref);
   if(found.isEmpty())return Map.of("known",false);
   UUID id=(UUID)found.getFirst().get("request_id"),caseId=(UUID)found.getFirst().get("case_id");
   boolean waiting=found.getFirst().get("closed_at")==null;
   if(waiting){
    jdbc.update("UPDATE "+S+"m14_theatre_requests SET closed_by=?,closed_at=clock_timestamp(),close_reason=? WHERE cell_id=? AND facility_id=? AND request_id=?",
     a.actor(),"Withdrawn by the department that asked / Retirée par le service demandeur",a.cell(),a.facility(),id);
    theatre.audit(a,b.get("commandId"),null,"request:"+id,"THEATRE_REQUEST_CLOSED","WAITING","CLOSED",null,req);
   }
   if(waiting||caseId!=null){
    // The people the call reached are told to stand down.
    var people=new ArrayList<UUID>(theatre.onShiftOrAll(a,"m14:book","m14:intraop","m14:anaesthesia"));
    if(caseId!=null)people.addAll(theatre.caseTeam(a,caseId));
    theatre.tell(a,people,"MATERNITY".equals(source)?"Caesarean call withdrawn / Demande de césarienne retirée":"Theatre request withdrawn / Demande de bloc retirée",
     caseId==null?"No operation is needed for this request. / Aucune opération n’est nécessaire pour cette demande."
      :"The operation is still booked. Check with the department, then cancel it if needed. / L’opération est toujours programmée. Vérifiez avec le service, puis annulez si nécessaire.");
   }
   return Map.of("known",true,"requestId",id.toString(),"state",caseId!=null?"BOOKED":"CLOSED");
  });
 }
 /** Ends a request: with the case booked for the same patient, or with the reason why no operation is booked. */
 public Map<String,Object> closeRequest(Actor a,UUID requestId,Map<String,Object> b){
  a.require("m14:book");
  UUID caseId=b.get("caseId")==null?null:M14CssdRules.uuid(b.get("caseId"),"invalid_case");
  String reason=caseId!=null?null:M14PeriopService.text(b.get("reason"),"invalid_reason",3,500);
  var req=new TreeMap<String,Object>(Map.of("request",requestId.toString(),"case",String.valueOf(caseId),"reason",String.valueOf(reason)));
  return theatre.cmd(a,b.get("commandId"),"THEATRE_REQUEST_CLOSE",req,()->{
   var r=jdbc.queryForList("SELECT patient_ref,closed_at FROM "+S+"m14_theatre_requests WHERE cell_id=? AND facility_id=? AND request_id=? FOR UPDATE",a.cell(),a.facility(),requestId);
   if(r.size()!=1)throw new WorkflowViolation("not_found");
   if(r.getFirst().get("closed_at")!=null)throw new WorkflowViolation("m14_theatre_request_closed");
   if(caseId!=null&&!r.getFirst().get("patient_ref").equals(theatre.lockCase(a,caseId,false).get("patient_ref")))throw new WorkflowViolation("m14_theatre_request_other_patient");
   jdbc.update("UPDATE "+S+"m14_theatre_requests SET closed_by=?,closed_at=clock_timestamp(),close_reason=?,case_id=? WHERE cell_id=? AND facility_id=? AND request_id=?",a.actor(),reason,caseId,a.cell(),a.facility(),requestId);
   theatre.audit(a,b.get("commandId"),caseId,"request:"+requestId,caseId!=null?"THEATRE_REQUEST_BOOKED":"THEATRE_REQUEST_CLOSED","WAITING",caseId!=null?"BOOKED":"CLOSED",null,req);
   return Map.of("requestId",requestId.toString(),"state",caseId!=null?"BOOKED":"CLOSED");
  });
 }
}
