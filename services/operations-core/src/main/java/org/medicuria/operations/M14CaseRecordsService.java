package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Incidents and implants of a theatre case (drawing 13-theatre.html, V539, contract medicuria-m14-case-records-v1.json). Append-only: an implant
 * line is corrected by a new line naming it. Every write is one idempotent M14 command with its audit row and outbox event in the same transaction;
 * an incident also raises m14.case_incident_reported (case and kind only, no narrative) for the theatre lead's notification.
 * Reporting an incident is open to the whole theatre team (m14:intraop, m14:anaesthesia, m14:recovery or m14:readiness); recording an implant
 * needs m14:intraop; reading needs m14:read.
 */
@Service
public final class M14CaseRecordsService {
 private static final String S="medicuria_operations.";
 private static final Set<String> REPORTERS=Set.of("m14:intraop","m14:anaesthesia","m14:recovery","m14:readiness");
 private final OperationsStore store;private final JdbcTemplate jdbc;private final M14Service theatre;
 public M14CaseRecordsService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre){this.store=store;this.jdbc=jdbc;this.theatre=theatre;}

 private static Object out(Object v){
  if(v instanceof java.sql.Timestamp t)return t.toInstant().toString();
  if(v instanceof UUID u)return u.toString();
  return v;
 }
 private List<Map<String,Object>> rows(String sql,Object...args){
  return jdbc.queryForList(sql,args).stream().map(r->{Map<String,Object> m=new LinkedHashMap<>();r.forEach((k,v)->m.put(k,out(v)));return m;}).toList();
 }
 static void requireReporter(Actor a){
  if(REPORTERS.stream().noneMatch(a.permissions()::contains))a.require("m14:intraop");
 }
 private static final String INCIDENT_COLS="i.incident_id AS \"incidentId\",i.case_id AS \"caseId\",i.kind,i.narrative,i.reported_by AS \"reportedBy\",i.reported_at AS \"reportedAt\"";
 private static final String IMPLANT_COLS="i.implant_id AS \"implantId\",i.case_id AS \"caseId\",i.description,i.lot_or_serial AS \"lotOrSerial\",i.corrects_implant_id AS \"correctsImplantId\","+
  "i.correction_reason AS \"correctionReason\",i.recorded_by AS \"recordedBy\",i.recorded_at AS \"recordedAt\","+
  "EXISTS(SELECT 1 FROM "+S+"m14_case_implants x WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id AND x.corrects_implant_id=i.implant_id) AS \"corrected\"";
 private static final String REGISTER_JOIN=" JOIN "+S+"m14_cases c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.case_id=i.case_id";
 private static final String CASE_COLS=",c.patient_ref AS \"patientRef\",c.procedure_code AS \"procedureCode\",c.room_code AS \"roomCode\"";

 // ---------------------------------------------------------------- incidents
 public Map<String,Object> caseIncidents(Actor a,UUID caseId){
  a.require("m14:read");
  return store.scoped(a,()->{
   theatre.lockCase(a,caseId,false);
   var m=new LinkedHashMap<String,Object>();
   m.put("items",rows("SELECT "+INCIDENT_COLS+" FROM "+S+"m14_case_incidents i WHERE i.cell_id=? AND i.facility_id=? AND i.case_id=? ORDER BY i.reported_at DESC,i.incident_id LIMIT 200",a.cell(),a.facility(),caseId));
   m.put("kinds",kinds(a));
   return m;
  });
 }
 private Object kinds(Actor a){
  Object v=FacilitySettings.stored(jdbc,a.cell(),a.facility(),M14CssdService.MODULE,"theatre_incident_kinds");
  return v!=null?v:FacilitySettings.SPECS.get(M14CssdService.MODULE).stream().filter(s->s.key().equals("theatre_incident_kinds")).findFirst().orElseThrow().fallback();
 }
 /**
  * Reports an incident of a theatre case. Open to the whole theatre team. Writes the incident with its audit row and event, and tells the
  * surgeon and the theatre nurse.
  */
 public Map<String,Object> reportIncident(Actor a,UUID caseId,Map<String,Object> b){
  requireReporter(a);
  String kind=M14CssdRules.code(b.get("kind"),"invalid_kind");String narrative=M14CssdRules.text(b.get("narrative"),"invalid_narrative",3,2000);
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"kind",kind,"narrative",narrative));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"CASE_INCIDENT",req,()->{
   FacilitySettings.requireCode(jdbc,a.cell(),a.facility(),M14CssdService.MODULE,"theatre_incident_kinds",kind,"m14_incident_kind_not_configured");
   var c=theatre.lockCase(a,caseId,false);
   jdbc.update("INSERT INTO "+S+"m14_case_incidents(cell_id,facility_id,incident_id,case_id,kind,narrative,reported_by) VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),id,caseId,kind,narrative,a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"incident:"+id,"CASE_INCIDENT_REPORTED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),Map.of("kind",kind,"incident",id.toString()));
   // Drawn: an incident is told at once to the surgeon and the theatre nurse (the kind and the story stay on the case).
   theatre.tell(a,theatre.caseTeamAnd(a,caseId,"m14:intraop"),"Theatre incident / Incident au bloc","Open the case to read it."+M14Service.inRoom(c)+" / Ouvrez l’intervention pour le lire."+M14Service.inRoom(c));
   return Map.of("incidentId",id.toString(),"caseId",caseId.toString(),"kind",kind);
  });
 }
 /** The latest incidents of the facility, without a search. */
 public Map<String,Object> incidentRegister(Actor a,Integer limit){return incidentRegister(a,limit,null);}
 /** offset pages past the first page (0..1 000 000, invalid_offset otherwise). */
 public Map<String,Object> incidentRegister(Actor a,Integer limit,Integer offset){
  a.require("m14:read");int n=M14CssdRules.limit(limit);int o=M14CssdRules.offset(offset);
  return store.scoped(a,()->Map.of("items",rows("SELECT "+INCIDENT_COLS+CASE_COLS+" FROM "+S+"m14_case_incidents i"+REGISTER_JOIN+" WHERE i.cell_id=? AND i.facility_id=? ORDER BY i.reported_at DESC,i.incident_id LIMIT ? OFFSET ?",
   a.cell(),a.facility(),n,o),"kinds",kinds(a)));
 }

 // ---------------------------------------------------------------- implants
 public Map<String,Object> caseImplants(Actor a,UUID caseId){
  a.require("m14:read");
  return store.scoped(a,()->{
   theatre.lockCase(a,caseId,false);
   return Map.of("items",rows("SELECT "+IMPLANT_COLS+" FROM "+S+"m14_case_implants i WHERE i.cell_id=? AND i.facility_id=? AND i.case_id=? ORDER BY i.recorded_at,i.implant_id LIMIT 500",a.cell(),a.facility(),caseId));
  });
 }
 /**
  * Records an implant with its lot or serial number, or a correction of an earlier line with its reason. Needs m14:intraop and a case that is
  * in the procedure or after it.
  */
 public Map<String,Object> recordImplant(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:intraop");
  String description=M14CssdRules.text(b.get("description"),"invalid_description",1,200),lot=M14CssdRules.text(b.get("lotOrSerial"),"invalid_lot",1,80);
  UUID corrects=b.get("correctsImplantId")==null?null:M14CssdRules.uuid(b.get("correctsImplantId"),"invalid_correction");
  String reason=corrects==null?null:M14CssdRules.text(b.get("correctionReason"),"invalid_correction_reason",8,500);
  if(corrects==null&&b.get("correctionReason")!=null)throw new WorkflowViolation("invalid_correction_reason");
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"description",description,"lot",lot,"corrects",String.valueOf(corrects),"reason",String.valueOf(reason)));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"CASE_IMPLANT",req,()->{
   var c=theatre.lockCase(a,caseId,true);
   if(!Set.of("IN_PROCEDURE","RECOVERY","COMPLETED").contains(c.get("state")))throw new WorkflowViolation("m14_implant_wrong_case_state");
   jdbc.update("INSERT INTO "+S+"m14_case_implants(cell_id,facility_id,implant_id,case_id,description,lot_or_serial,corrects_implant_id,correction_reason,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,caseId,description,lot,corrects,reason,a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"implant:"+id,corrects==null?"CASE_IMPLANT_RECORDED":"CASE_IMPLANT_CORRECTED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   var out=new LinkedHashMap<String,Object>();out.put("implantId",id.toString());out.put("caseId",caseId.toString());if(corrects!=null)out.put("correctsImplantId",corrects.toString());
   return out;
  });
 }
 /** The latest implants of the facility, without a search. */
 public Map<String,Object> implantRegister(Actor a,Integer limit){return implantRegister(a,limit,null);}
 /** offset pages past the first page (0..1 000 000, invalid_offset otherwise). */
 public Map<String,Object> implantRegister(Actor a,Integer limit,Integer offset){
  a.require("m14:read");int n=M14CssdRules.limit(limit);int o=M14CssdRules.offset(offset);
  return store.scoped(a,()->Map.of("items",rows("SELECT "+IMPLANT_COLS+CASE_COLS+" FROM "+S+"m14_case_implants i"+REGISTER_JOIN+" WHERE i.cell_id=? AND i.facility_id=? ORDER BY i.recorded_at DESC,i.implant_id LIMIT ? OFFSET ?",
   a.cell(),a.facility(),n,o)));
 }

 // ---------------------------------------------------------------- times (V1069, drawing card "Times", form "Record times")
 private static final String TIMES_COLS="t.times_id AS \"timesId\",t.anaesthesia_start AS \"anaesthesiaStart\",t.incision,t.closure,t.anaesthesia_end AS \"anaesthesiaEnd\",t.recorded_by AS \"recordedBy\",t.recorded_at AS \"recordedAt\"";
 /** The times of a case: the latest entry and every earlier one. Needs m14:read. */
 public Map<String,Object> caseTimes(Actor a,UUID caseId){
  a.require("m14:read");
  return store.scoped(a,()->{
   theatre.lockCase(a,caseId,false);
   var all=rows("SELECT "+TIMES_COLS+" FROM "+S+"m14_case_times t WHERE t.cell_id=? AND t.facility_id=? AND t.case_id=? ORDER BY t.recorded_at DESC,t.times_id LIMIT 50",a.cell(),a.facility(),caseId);
   var m=new LinkedHashMap<String,Object>();m.put("current",all.isEmpty()?null:all.get(0));m.put("history",all);
   return m;
  });
 }
 /** Parses an ISO instant, or null when absent; invalid_&lt;field&gt; otherwise. */
 static java.time.Instant instant(Object v,String field,boolean required){
  if(v==null||(v instanceof String x&&x.isBlank())){if(required)throw new WorkflowViolation("invalid_"+field);return null;}
  try{return java.time.Instant.parse(v.toString());}catch(RuntimeException e){throw new WorkflowViolation("invalid_"+field);}
 }
 /** Anaesthesia start, incision, closure and anaesthesia end must follow each other (absent ones are skipped). */
 static void requireInOrder(java.time.Instant...times){
  java.time.Instant last=null;
  for(var t:times){if(t==null)continue;if(last!=null&&t.isBefore(last))throw new WorkflowViolation("m14_times_out_of_order");last=t;}
 }
 /**
  * Records the anaesthesia and incision times of a case. Needs m14:anaesthesia. The times must be in order; a new entry replaces the earlier
  * one on screen but never deletes it.
  */
 public Map<String,Object> recordTimes(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:anaesthesia");
  var start=instant(b.get("anaesthesiaStart"),"anaesthesia_start",true);var cut=instant(b.get("incision"),"incision",false);
  var close=instant(b.get("closure"),"closure",false);var end=instant(b.get("anaesthesiaEnd"),"anaesthesia_end",false);
  requireInOrder(start,cut,close,end);
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"start",start.toString(),"cut",String.valueOf(cut),"close",String.valueOf(close),"end",String.valueOf(end)));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"CASE_TIMES",req,()->{
   var c=theatre.lockCase(a,caseId,true);
   if(!Set.of("IN_PROCEDURE","RECOVERY","COMPLETED").contains(c.get("state")))throw new WorkflowViolation("m14_times_wrong_case_state");
   jdbc.update("INSERT INTO "+S+"m14_case_times(cell_id,facility_id,times_id,case_id,anaesthesia_start,incision,closure,anaesthesia_end,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,caseId,ts(start),ts(cut),ts(close),ts(end),a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"times:"+id,"CASE_TIMES_RECORDED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   return Map.of("timesId",id.toString(),"caseId",caseId.toString());
  });
 }
 private static java.sql.Timestamp ts(java.time.Instant i){return i==null?null:java.sql.Timestamp.from(i);}
}
