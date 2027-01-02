package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Drawn perioperative records of 13-theatre.html (V1076, contract medicuria-m14-periop-v1.json), all add-only:
 * the anaesthesia assessment (m14:anaesthesia), the operation record (m14:intraop) and the medicines and fluids given
 * (m14:anaesthesia or m14:recovery). A correction is a new row naming the row it corrects, once, with a reason.
 * Every write is one idempotent M14 command with its audit record and outbox event in the same transaction; reading needs m14:read.
 */
@Service
public final class M14PeriopService {
 private static final String S="medicuria_operations.";
 static final Set<String> PLANS=Set.of("GENERAL","SPINAL","EPIDURAL","REGIONAL_BLOCK","LOCAL","SEDATION");
 static final Set<String> ROUTES=Set.of("IV","IM","SC","PO","INHALED","EPIDURAL","SPINAL","INFILTRATION","OTHER");
 private final OperationsStore store;private final JdbcTemplate jdbc;private final M14Service theatre;
 public M14PeriopService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre){this.store=store;this.jdbc=jdbc;this.theatre=theatre;}

 private static Object out(Object v){
  if(v instanceof java.sql.Timestamp t)return t.toInstant().toString();
  if(v instanceof UUID u)return u.toString();
  return v;
 }
 private List<Map<String,Object>> rows(String sql,Object...args){
  return jdbc.queryForList(sql,args).stream().map(r->{Map<String,Object> m=new LinkedHashMap<>();r.forEach((k,v)->m.put(k,out(v)));return m;}).toList();
 }
 // ---- pure field rules, tested without a database ----
 static String text(Object v,String err,int min,int max){
  if(!(v instanceof String s))throw new WorkflowViolation(err);
  String t=s.strip();if(t.length()<min||t.length()>max||t.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation(err);
  return t;
 }
 static int whole(Object v,String err,int min,int max){
  if(!(v instanceof Number n)||n.doubleValue()!=n.intValue()||n.intValue()<min||n.intValue()>max)throw new WorkflowViolation(err);
  return n.intValue();
 }
 static boolean flag(Object v,String err){if(!(v instanceof Boolean b))throw new WorkflowViolation(err);return b;}
 static Instant instant(Object v,String err,boolean required){
  if(v==null){if(required)throw new WorkflowViolation(err);return null;}
  try{return Instant.parse(v.toString());}catch(RuntimeException e){throw new WorkflowViolation(err);}
 }
 static String oneOf(Object v,Set<String> allowed,String err){if(!(v instanceof String s)||!allowed.contains(s))throw new WorkflowViolation(err);return s;}
 /** A time that is not in the future (5 minutes of clock drift allowed), as the database checks. */
 static void notFuture(Instant t,Instant now,String err){if(t!=null&&t.isAfter(now.plusSeconds(300)))throw new WorkflowViolation(err);}
 private static UUID optionalId(Object v,String err){
  if(v==null)return null;
  try{return UUID.fromString(v.toString());}catch(RuntimeException e){throw new WorkflowViolation(err);}
 }
 private static String reason(Object correctsId,Object reason){
  if(correctsId==null){if(reason!=null)throw new WorkflowViolation("invalid_correction_reason");return null;}
  return text(reason,"invalid_correction_reason",8,500);
 }
 private static java.sql.Timestamp ts(Instant i){return i==null?null:java.sql.Timestamp.from(i);}
 private Map<String,Object> list(Actor a,UUID caseId,String table,String cols,String order){
  a.require("m14:read");
  return store.scoped(a,()->{theatre.lockCase(a,caseId,false);
   return Map.of("items",rows("SELECT "+cols+" FROM "+S+table+" t WHERE t.cell_id=? AND t.facility_id=? AND t.case_id=? ORDER BY "+order+" LIMIT 500",a.cell(),a.facility(),caseId));});
 }
 private void requireState(Map<String,Object> c,Set<String> states){if(!states.contains(c.get("state")))throw new WorkflowViolation("m14_periop_wrong_case_state");}
 private long ver(Map<String,Object> c){return ((Number)c.get("version")).longValue();}

 // ---------------------------------------------------------------- anaesthesia assessment
 private static final String ASSESS_COLS="t.assessment_id AS \"assessmentId\",t.asa_class AS \"asaClass\",t.emergency_suffix AS \"emergency\",t.airway,t.last_food_at AS \"lastFoodAt\","+
  "t.planned_anaesthesia AS \"plannedAnaesthesia\",t.blood_reserved AS \"bloodReserved\",t.results_seen AS \"resultsSeen\",t.corrects_assessment_id AS \"correctsId\",t.recorded_by AS \"recordedBy\",t.recorded_at AS \"recordedAt\"";
 /** The anaesthesia assessments of a case, newest first. */
 public Map<String,Object> assessments(Actor a,UUID caseId){return list(a,caseId,"m14_preop_assessments",ASSESS_COLS,"t.recorded_at DESC,t.assessment_id");}
 /** Records the assessment before anaesthesia, or a correction of an earlier one. Needs m14:anaesthesia, before or during the procedure. */
 public Map<String,Object> recordAssessment(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:anaesthesia");
  int asa=whole(b.get("asaClass"),"invalid_asa",1,6);boolean emergency=Boolean.TRUE.equals(b.get("emergency"));
  String airway=text(b.get("airway"),"invalid_airway",1,300);Instant food=instant(b.get("lastFoodAt"),"invalid_last_food",false);
  notFuture(food,Instant.now(),"invalid_last_food");
  String plan=oneOf(b.get("plannedAnaesthesia"),PLANS,"invalid_planned_anaesthesia");
  boolean blood=flag(b.get("bloodReserved"),"invalid_blood_reserved"),seen=flag(b.get("resultsSeen"),"invalid_results_seen");
  UUID corrects=optionalId(b.get("correctsId"),"invalid_correction");
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"asa",asa,"em",emergency,"airway",airway,"food",String.valueOf(food),"plan",plan,"blood",blood,"seen",seen,"corrects",String.valueOf(corrects)));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"PREOP_ASSESSMENT",req,()->{
   var c=theatre.lockCase(a,caseId,true);requireState(c,Set.of("PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE"));
   jdbc.update("INSERT INTO "+S+"m14_preop_assessments(cell_id,facility_id,assessment_id,case_id,asa_class,emergency_suffix,airway,last_food_at,planned_anaesthesia,blood_reserved,results_seen,corrects_assessment_id,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,caseId,asa,emergency,airway,ts(food),plan,blood,seen,corrects,a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"assessment:"+id,corrects==null?"PREOP_ASSESSMENT_RECORDED":"PREOP_ASSESSMENT_CORRECTED",(String)c.get("state"),(String)c.get("state"),ver(c),req);
   return Map.of("assessmentId",id.toString(),"caseId",caseId.toString());
  });
 }

 // ---------------------------------------------------------------- operation record
 private static final String NOTE_COLS="t.note_id AS \"noteId\",t.procedure_done AS \"procedureDone\",t.findings,t.blood_loss_ml AS \"bloodLossMl\",t.post_op_orders AS \"postOpOrders\","+
  "t.counted_at_closing AS \"countedAtClosing\",t.corrects_note_id AS \"correctsId\",t.correction_reason AS \"correctionReason\",t.recorded_by AS \"recordedBy\",t.recorded_at AS \"recordedAt\","+
  "(SELECT g.signed_by FROM "+S+"m14_operative_note_signatures g WHERE g.cell_id=t.cell_id AND g.facility_id=t.facility_id AND g.note_id=t.note_id) AS \"signedBy\","+
  "(SELECT g.signed_at FROM "+S+"m14_operative_note_signatures g WHERE g.cell_id=t.cell_id AND g.facility_id=t.facility_id AND g.note_id=t.note_id) AS \"signedAt\"";
 /** The operation records of a case, newest first. */
 public Map<String,Object> operativeNotes(Actor a,UUID caseId){return list(a,caseId,"m14_operative_notes",NOTE_COLS,"t.recorded_at DESC,t.note_id");}
 /** Records the operation as the surgeon wrote it, or a correction with its reason. Needs m14:perform or m14:intraop, or the doctor who operates on this case; from the procedure onwards. */
 public Map<String,Object> recordOperativeNote(Actor a,UUID caseId,Map<String,Object> b){
  M14Service.mayBeOperating(a,"m14:intraop","m14:perform");
  String done=text(b.get("procedureDone"),"invalid_procedure_done",3,500),findings=text(b.get("findings"),"invalid_findings",3,4000);
  int loss=whole(b.get("bloodLossMl"),"invalid_blood_loss",0,20000);
  String orders=text(b.get("postOpOrders"),"invalid_post_op_orders",3,4000);boolean counted=flag(b.get("countedAtClosing"),"invalid_counted_at_closing");
  UUID corrects=optionalId(b.get("correctsId"),"invalid_correction");String why=reason(corrects,b.get("correctionReason"));
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"done",done,"findings",findings,"loss",loss,"orders",orders,"counted",counted,"corrects",String.valueOf(corrects),"why",String.valueOf(why)));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"OPERATIVE_NOTE",req,()->{
   var c=theatre.lockCase(a,caseId,true);theatre.operationRight(a,c);requireState(c,Set.of("IN_PROCEDURE","RECOVERY","COMPLETED"));
   jdbc.update("INSERT INTO "+S+"m14_operative_notes(cell_id,facility_id,note_id,case_id,procedure_done,findings,blood_loss_ml,post_op_orders,counted_at_closing,corrects_note_id,correction_reason,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,caseId,done,findings,loss,orders,counted,corrects,why,a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"opnote:"+id,corrects==null?"OPERATIVE_NOTE_RECORDED":"OPERATIVE_NOTE_CORRECTED",(String)c.get("state"),(String)c.get("state"),ver(c),Map.of("note",id.toString(),"bloodLossMl",loss,"countedAtClosing",counted));
   return Map.of("noteId",id.toString(),"caseId",caseId.toString());
  });
 }

 // ---------------------------------------------------------------- medicines and fluids given
 private static final String MED_COLS="t.entry_id AS \"entryId\",t.kind,t.name,t.dose,t.route,t.given_at AS \"givenAt\",t.given_by AS \"givenBy\",t.corrects_entry_id AS \"correctsId\","+
  "t.correction_reason AS \"correctionReason\",t.recorded_by AS \"recordedBy\",t.recorded_at AS \"recordedAt\",t.allergies_checked AS \"allergiesChecked\"";
 /** The medicines and fluids given in theatre, in the order they were given. */
 public Map<String,Object> medications(Actor a,UUID caseId){return list(a,caseId,"m14_medication_entries",MED_COLS,"t.given_at,t.entry_id");}
 /**
  * Records one medicine or fluid given, or a correction with its reason. Needs m14:anaesthesia or m14:recovery. A medicine without the allergy
  * check is refused while the facility asks for it; a time in the future is refused.
  */
 public Map<String,Object> recordMedication(Actor a,UUID caseId,Map<String,Object> b){
  if(!a.permissions().contains("m14:recovery"))a.require("m14:anaesthesia");
  String kind=oneOf(b.get("kind"),Set.of("MEDICINE","FLUID"),"invalid_kind"),name=text(b.get("name"),"invalid_name",2,200),dose=text(b.get("dose"),"invalid_dose",1,60);
  String route=oneOf(b.get("route"),ROUTES,"invalid_route");Instant at=instant(b.get("givenAt"),"invalid_given_at",true);notFuture(at,Instant.now(),"invalid_given_at");
  UUID by=optionalId(b.get("givenBy"),"invalid_given_by");if(by==null)throw new WorkflowViolation("invalid_given_by");
  UUID corrects=optionalId(b.get("correctsId"),"invalid_correction");String why=reason(corrects,b.get("correctionReason"));
  // Drawn "Allergies checked" (V1315): the tick before a medicine. Absent counts as not ticked; fluids carry none.
  Boolean ticked=b.get("allergiesChecked")==null?null:flag(b.get("allergiesChecked"),"invalid_allergies_checked");
  if(kind.equals("FLUID"))ticked=null;
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"kind",kind,"name",name,"dose",dose,"route",route,"at",at.toString(),"by",by.toString(),"corrects",String.valueOf(corrects),"why",String.valueOf(why)));
  req.put("allergies",String.valueOf(ticked));
  UUID id=UUID.randomUUID();final Boolean tick=ticked;
  return theatre.cmd(a,b.get("commandId"),"MEDICATION_GIVEN",req,()->{
   var c=theatre.lockCase(a,caseId,true);
   // A wrong line is still corrected when the operation is over (V1990); a new medicine is not added then.
   requireState(c,corrects==null?Set.of("PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"):Set.of("PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY","COMPLETED"));
   // One line has one correction: two people correcting the same line would leave two lines in force, one dose counted twice. The case is locked above.
   if(corrects!=null&&jdbc.queryForObject("SELECT count(*) FROM "+S+"m14_medication_entries WHERE cell_id=? AND facility_id=? AND corrects_entry_id=?",Long.class,a.cell(),a.facility(),corrects)>0)
    throw new WorkflowViolation("m14_periop_already_corrected");
   // theatre_medicine_allergy_tick (default 1, a safety check) is stamped on the row; the database repeats the refusal from the stamp.
   boolean required=kind.equals("MEDICINE")&&FacilitySettings.number(jdbc,a.cell(),a.facility(),"M14","theatre_medicine_allergy_tick")==1;
   if(required&&!Boolean.TRUE.equals(tick))throw new WorkflowViolation("m14_allergy_check_missing");
   jdbc.update("INSERT INTO "+S+"m14_medication_entries(cell_id,facility_id,entry_id,case_id,kind,name,dose,route,given_at,given_by,corrects_entry_id,correction_reason,recorded_by,allergies_checked,allergy_check_required) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,caseId,kind,name,dose,route,ts(at),by,corrects,why,a.actor(),tick,kind.equals("MEDICINE")?required:null);
   // The outbox event carries the entry, the line it corrects and the patient reference (identifiers only), so the ward medication round
   // can show the dose as already given in theatre and never give it twice.
   Map<String,Object> routing=new java.util.LinkedHashMap<>();routing.put("entryId",id.toString());routing.put("patientRef",String.valueOf(c.get("patient_ref")));
   if(corrects!=null)routing.put("correctsId",corrects.toString());
   theatre.audit(a,b.get("commandId"),caseId,"medication:"+id,corrects==null?"MEDICATION_RECORDED":"MEDICATION_CORRECTED",(String)c.get("state"),(String)c.get("state"),ver(c),req,routing);
   return Map.of("entryId",id.toString(),"caseId",caseId.toString());
  });
 }
 /** "Sign record" (V1077): the surgeon signs their own operation record, once; it locks that note. A correction stays a new row, signed in its turn. */
 public Map<String,Object> signOperativeNote(Actor a,UUID caseId,UUID noteId,Map<String,Object> b){
  M14Service.mayBeOperating(a,"m14:intraop","m14:perform");
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"note",noteId.toString()));
  return theatre.cmd(a,b.get("commandId"),"OPERATIVE_NOTE_SIGN",req,()->{
   var c=theatre.lockCase(a,caseId,true);theatre.operationRight(a,c);
   var n=jdbc.queryForList("SELECT recorded_by FROM "+S+"m14_operative_notes WHERE cell_id=? AND facility_id=? AND case_id=? AND note_id=?",a.cell(),a.facility(),caseId,noteId);
   if(n.isEmpty())throw new WorkflowViolation("not_found");
   requireOwnRecord(a.actor(),(UUID)n.getFirst().get("recorded_by"));
   if(jdbc.queryForObject("SELECT count(*) FROM "+S+"m14_operative_note_signatures WHERE cell_id=? AND facility_id=? AND note_id=?",Long.class,a.cell(),a.facility(),noteId)>0)
    throw new WorkflowViolation("m14_record_already_signed");
   jdbc.update("INSERT INTO "+S+"m14_operative_note_signatures(cell_id,facility_id,note_id,signed_by) VALUES(?,?,?,?)",a.cell(),a.facility(),noteId,a.actor());
   theatre.audit(a,b.get("commandId"),caseId,"opnote:"+noteId,"OPERATIVE_NOTE_SIGNED",(String)c.get("state"),(String)c.get("state"),ver(c),req);
   return Map.of("noteId",noteId.toString(),"signed",true);
  });
 }
 static void requireOwnRecord(UUID actor,UUID author){if(!actor.equals(author))throw new WorkflowViolation("m14_sign_own_record_only");}
}
