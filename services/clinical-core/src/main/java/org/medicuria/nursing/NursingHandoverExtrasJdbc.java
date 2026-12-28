package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 handover extensions (V610-V612): to-do items on a handover, questions on a handover, and the patient's stability per shift.
 * <ul>
 *  <li>To-do: the sender or the receiver adds an item; only the DESIGNATED receiver ticks it done, once (V610 guard enforces the same).</li>
 *  <li>Questions: the designated receiver asks; the sender answers, once (V611 guard enforces the same).</li>
 *  <li>Stability: the sender or the receiver records STABLE, WATCH or UNSTABLE for the handover patient and shift; append-only, latest wins
 *      (V612). The facility "unstable patients" list is each patient's latest judgement on a handover that is not rejected or withdrawn.</li>
 * </ul>
 * Every write is idempotent on its command id (a retry after a lost reply returns the same row, never a duplicate), and writes its hash-chained
 * audit record and outbox event in the same transaction (NursingDb.outbox). Scope comes only from the verified bearer; RLS isolates facilities.
 */
public final class NursingHandoverExtrasJdbc {
 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;private final String authRef;
 public NursingHandoverExtrasJdbc(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);
 }
 private static final Set<String> STABILITY=Set.of("STABLE","WATCH","UNSTABLE");
 private static String clean(String s,int max,String code){
  if(s==null)throw new Refused(code);String v=s.strip();
  if(v.isEmpty()||v.length()>max||v.chars().anyMatch(ch->ch<0x20||ch==0x7F))throw new Refused(code);
  return v;
 }
 private static void needAny(TrustedAccessContext a,String... caps){
  for(String cap:caps)if(a.capabilities().contains(cap))return;
  throw new Refused("permission_denied");
 }
 private record Ho(UUID sender,UUID receiver,UUID patient,String status){}
 private static Ho handover(Connection c,UUID id,boolean lock) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT sender_id,COALESCE(receiver_id,CASE WHEN status='ACKNOWLEDGED' THEN decided_by END),patient_id,status FROM nursing_handovers WHERE handover_id=?"+(lock?" FOR SHARE":""))){
   s.setQueryTimeout(5);s.setObject(1,id);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return new Ho(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4));}
  }
 }
 private static boolean party(Ho h,UUID actor){return actor.equals(h.sender())||actor.equals(h.receiver());}
 private static Map<String,Object> one(Connection c,String sql,UUID id,RowMapper m) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("unavailable");return m.map(r);}}
 }
 private static List<Map<String,Object>> many(Connection c,String sql,UUID id,RowMapper m) throws SQLException {
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);if(id!=null)s.setObject(1,id);try(ResultSet r=s.executeQuery()){while(r.next())out.add(m.map(r));}}
  return out;
 }
 @FunctionalInterface private interface RowMapper{Map<String,Object> map(ResultSet r) throws SQLException;}

 // ---------------------------------------------------------------- to-do items (V610)
 private static final String TODO_COLS="todo_id,handover_id,body,added_by,added_at,done,done_by,done_at,command_id,done_command_id";
 private static Map<String,Object> todoRow(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("todoId",r.getString(1));m.put("handoverId",r.getString(2));m.put("text",r.getString(3));m.put("addedBy",r.getString(4));m.put("addedAt",NursingDb.iso(r,5));
  m.put("done",r.getBoolean(6));m.put("doneBy",r.getString(7));m.put("doneAt",NursingDb.iso(r,8));
  return m;
 }
 public List<Map<String,Object>> todos(TrustedAccessContext a,UUID handoverId){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections::open,c->{handover(c,handoverId,false);return many(c,"SELECT "+TODO_COLS+" FROM nursing_handover_todo_items WHERE handover_id=? ORDER BY added_at,todo_id",handoverId,NursingHandoverExtrasJdbc::todoRow);});
 }
 public record Written(Map<String,Object> row,boolean replayed){}
 /** Adds a to-do to a handover that was not rejected or withdrawn. The sender or the receiver may. */
 public Written addTodo(TrustedAccessContext a,UUID command,UUID handoverId,String text,Instant now){
  needAny(a,"nursing_handover:submit","nursing_handover:acknowledge");
  String body=clean(text,500,"invalid_handover");
  return NursingDb.tx(connections::open,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT "+TODO_COLS+" FROM nursing_handover_todo_items WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!handoverId.toString().equals(r.getString(2))||!body.equals(r.getString(3))||!a.actorId().toString().equals(r.getString(4)))throw new Refused("command_id_reused");
     return new Written(todoRow(r),true);
    }}
   }
   Ho h=handover(c,handoverId,true);
   if(!party(h,a.actorId()))throw new Refused("not_designated_receiver");
   if("REJECTED".equals(h.status())||"WITHDRAWN".equals(h.status()))throw new Refused("already_decided");
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_handover_todo_items (tenant_id,facility_id,todo_id,command_id,handover_id,body,added_by,added_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,handoverId,body,a.actorId(),now,authRef);
   NursingDb.outbox(c,a,"nursing_handover_todo",id,1,"nursing_handover_todo.added",command,authRef,"\"handoverId\":"+NursingJson.quote(handoverId.toString()));
   return new Written(one(c,"SELECT "+TODO_COLS+" FROM nursing_handover_todo_items WHERE todo_id=?",id,NursingHandoverExtrasJdbc::todoRow),false);
  });
 }
 /** Ticks a to-do as done, once. Only the designated receiver may. */
 public Written tickTodo(TrustedAccessContext a,UUID command,UUID handoverId,UUID todoId,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");
  return NursingDb.tx(connections::open,c->{
   UUID ho,doneCmd,doneBy;boolean done;
   try(PreparedStatement s=c.prepareStatement("SELECT handover_id,done,done_command_id,done_by FROM nursing_handover_todo_items WHERE todo_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,todoId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");ho=r.getObject(1,UUID.class);done=r.getBoolean(2);doneCmd=r.getObject(3,UUID.class);doneBy=r.getObject(4,UUID.class);}
   }
   if(!ho.equals(handoverId))throw new Refused("not_found");
   if(command.equals(doneCmd)){
    if(!a.actorId().equals(doneBy))throw new Refused("command_id_reused");
    return new Written(one(c,"SELECT "+TODO_COLS+" FROM nursing_handover_todo_items WHERE todo_id=?",todoId,NursingHandoverExtrasJdbc::todoRow),true);
   }
   Ho h=handover(c,handoverId,false);
   if(a.actorId().equals(h.sender()))throw new Refused("maker_checker_violation");
   if(!a.actorId().equals(h.receiver()))throw new Refused("not_designated_receiver");
   if(done)throw new Refused("already_decided");
   if(NursingDb.exec(c,"UPDATE nursing_handover_todo_items SET done=true,done_command_id=?,done_by=?,done_at=?,done_authorization_ref=? WHERE todo_id=? AND done=false",
    command,a.actorId(),now,authRef,todoId)!=1)throw new Refused("already_decided");
   NursingDb.outbox(c,a,"nursing_handover_todo",todoId,2,"nursing_handover_todo.done",command,authRef,"\"handoverId\":"+NursingJson.quote(handoverId.toString()));
   return new Written(one(c,"SELECT "+TODO_COLS+" FROM nursing_handover_todo_items WHERE todo_id=?",todoId,NursingHandoverExtrasJdbc::todoRow),false);
  });
 }

 // ---------------------------------------------------------------- questions (V611)
 private static final String Q_COLS="question_id,handover_id,asked_by,question,asked_at,answer,answered_by,answered_at,command_id,answer_command_id";
 private static Map<String,Object> qRow(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("questionId",r.getString(1));m.put("handoverId",r.getString(2));m.put("askedBy",r.getString(3));m.put("question",r.getString(4));m.put("askedAt",NursingDb.iso(r,5));
  m.put("answer",r.getString(6));m.put("answeredBy",r.getString(7));m.put("answeredAt",NursingDb.iso(r,8));m.put("status",r.getString(6)==null?"OPEN":"ANSWERED");
  return m;
 }
 public List<Map<String,Object>> questions(TrustedAccessContext a,UUID handoverId){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections::open,c->{handover(c,handoverId,false);return many(c,"SELECT "+Q_COLS+" FROM nursing_handover_questions WHERE handover_id=? ORDER BY asked_at,question_id",handoverId,NursingHandoverExtrasJdbc::qRow);});
 }
 /** Asks a question on a handover. Only the designated receiver may. */
 public Written ask(TrustedAccessContext a,UUID command,UUID handoverId,String question,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");
  String text=clean(question,1000,"invalid_handover");
  return NursingDb.tx(connections::open,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT "+Q_COLS+" FROM nursing_handover_questions WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!handoverId.toString().equals(r.getString(2))||!text.equals(r.getString(4))||!a.actorId().toString().equals(r.getString(3)))throw new Refused("command_id_reused");
     return new Written(qRow(r),true);
    }}
   }
   Ho h=handover(c,handoverId,true);
   if(!a.actorId().equals(h.receiver()))throw new Refused("not_designated_receiver");
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_handover_questions (tenant_id,facility_id,question_id,command_id,handover_id,asked_by,question,asked_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,handoverId,a.actorId(),text,now,authRef);
   NursingDb.outbox(c,a,"nursing_handover_question",id,1,"nursing_handover_question.asked",command,authRef,"\"handoverId\":"+NursingJson.quote(handoverId.toString()));
   return new Written(one(c,"SELECT "+Q_COLS+" FROM nursing_handover_questions WHERE question_id=?",id,NursingHandoverExtrasJdbc::qRow),false);
  });
 }
 /** Answers a question, once. Only the sender of the handover may. */
 public Written answer(TrustedAccessContext a,UUID command,UUID handoverId,UUID questionId,String answer,Instant now){
  NursingDb.need(a,"nursing_handover:submit");
  String text=clean(answer,1000,"invalid_handover");
  return NursingDb.tx(connections::open,c->{
   UUID ho,ansCmd,ansBy;String existing;
   try(PreparedStatement s=c.prepareStatement("SELECT handover_id,answer,answer_command_id,answered_by FROM nursing_handover_questions WHERE question_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,questionId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");ho=r.getObject(1,UUID.class);existing=r.getString(2);ansCmd=r.getObject(3,UUID.class);ansBy=r.getObject(4,UUID.class);}
   }
   if(!ho.equals(handoverId))throw new Refused("not_found");
   if(command.equals(ansCmd)){
    if(!a.actorId().equals(ansBy)||!text.equals(existing))throw new Refused("command_id_reused");
    return new Written(one(c,"SELECT "+Q_COLS+" FROM nursing_handover_questions WHERE question_id=?",questionId,NursingHandoverExtrasJdbc::qRow),true);
   }
   Ho h=handover(c,handoverId,false);
   if(!a.actorId().equals(h.sender()))throw new Refused("not_sender");
   if(existing!=null)throw new Refused("already_decided");
   if(NursingDb.exec(c,"UPDATE nursing_handover_questions SET answer=?,answer_command_id=?,answered_by=?,answered_at=?,answer_authorization_ref=? WHERE question_id=? AND answer IS NULL",
    text,command,a.actorId(),now,authRef,questionId)!=1)throw new Refused("already_decided");
   NursingDb.outbox(c,a,"nursing_handover_question",questionId,2,"nursing_handover_question.answered",command,authRef,"\"handoverId\":"+NursingJson.quote(handoverId.toString()));
   return new Written(one(c,"SELECT "+Q_COLS+" FROM nursing_handover_questions WHERE question_id=?",questionId,NursingHandoverExtrasJdbc::qRow),false);
  });
 }

 // ---------------------------------------------------------------- stability per shift (V612)
 private static final String S_COLS="mark_id,handover_id,patient_id,shift_label,stability,note,recorded_by,recorded_at,command_id";
 private static Map<String,Object> sRow(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("markId",r.getString(1));m.put("handoverId",r.getString(2));m.put("patientId",r.getString(3));m.put("shiftLabel",r.getString(4));
  m.put("stability",r.getString(5));m.put("note",r.getString(6));m.put("recordedBy",r.getString(7));m.put("recordedAt",NursingDb.iso(r,8));
  return m;
 }
 public List<Map<String,Object>> stability(TrustedAccessContext a,UUID handoverId){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections::open,c->{handover(c,handoverId,false);return many(c,"SELECT "+S_COLS+" FROM nursing_handover_stability_marks WHERE handover_id=? ORDER BY recorded_at DESC,mark_id",handoverId,NursingHandoverExtrasJdbc::sRow);});
 }
 /** Records how stable the patient is. The sender or the receiver may. Each judgement is a new row; the latest counts. */
 public Written recordStability(TrustedAccessContext a,UUID command,UUID handoverId,String stability,String shiftLabel,String note,Instant now){
  needAny(a,"nursing_handover:submit","nursing_handover:acknowledge");
  String st=stability==null?null:stability.strip().toUpperCase(Locale.ROOT);
  if(st==null||!STABILITY.contains(st))throw new Refused("invalid_handover");
  String shift=shiftLabel==null||shiftLabel.isBlank()?null:clean(shiftLabel,40,"invalid_handover");
  String n=note==null||note.isBlank()?null:clean(note,500,"invalid_handover");
  return NursingDb.tx(connections::open,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT "+S_COLS+" FROM nursing_handover_stability_marks WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!handoverId.toString().equals(r.getString(2))||!st.equals(r.getString(5))||!Objects.equals(shift,r.getString(4))||!Objects.equals(n,r.getString(6))||!a.actorId().toString().equals(r.getString(7)))throw new Refused("command_id_reused");
     return new Written(sRow(r),true);
    }}
   }
   Ho h=handover(c,handoverId,true);
   if(!party(h,a.actorId()))throw new Refused("not_designated_receiver");
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_handover_stability_marks (tenant_id,facility_id,mark_id,command_id,handover_id,patient_id,shift_label,stability,note,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,handoverId,h.patient(),shift,st,n,a.actorId(),now,authRef);
   NursingDb.outbox(c,a,"nursing_handover_stability",id,1,"nursing_handover_stability.recorded",command,authRef,"\"handoverId\":"+NursingJson.quote(handoverId.toString())+",\"stability\":"+NursingJson.quote(st));
   return new Written(one(c,"SELECT "+S_COLS+" FROM nursing_handover_stability_marks WHERE mark_id=?",id,NursingHandoverExtrasJdbc::sRow),false);
  });
 }
 /**
  * Patients whose CURRENT stability is UNSTABLE. Current = the latest mark on the patient's latest handover that is still live
  * (SUBMITTED or ACKNOWLEDGED); when no mark exists, the stability written on that handover itself (V515) counts.
  * scope "mine": only handovers the caller sent or receives; "unit": the whole facility (RLS-scoped).
  */
 public List<Map<String,Object>> unstable(TrustedAccessContext a,String scope){
  NursingDb.need(a,"nursing_handover:read");
  String sc=scope==null?"mine":scope;
  if(!"mine".equals(sc)&&!"unit".equals(sc))throw new Refused("invalid_filter");
  String sql="WITH latest AS (SELECT DISTINCT ON (h.patient_id) h.handover_id,h.patient_id,h.encounter_id,h.ward_id,h.stability AS ho_stability,h.submitted_at"
   +" FROM nursing_handovers h WHERE h.status IN ('SUBMITTED','ACKNOWLEDGED')"+("mine".equals(sc)?" AND (h.sender_id=? OR h.receiver_id=?)":"")
   +" ORDER BY h.patient_id,h.submitted_at DESC,h.handover_id)"
   +" SELECT l.handover_id,l.patient_id,l.encounter_id,l.ward_id,COALESCE(m.stability,l.ho_stability) AS stability,m.shift_label,m.recorded_at,m.recorded_by"
   +" FROM latest l LEFT JOIN LATERAL (SELECT stability,shift_label,recorded_at,recorded_by FROM nursing_handover_stability_marks s WHERE s.handover_id=l.handover_id ORDER BY s.recorded_at DESC,s.mark_id LIMIT 1) m ON true"
   +" WHERE COALESCE(m.stability,l.ho_stability)='UNSTABLE' ORDER BY COALESCE(m.recorded_at,l.submitted_at) DESC LIMIT 200";
  return NursingDb.tx(connections::open,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);if("mine".equals(sc)){s.setObject(1,a.actorId());s.setObject(2,a.actorId());}
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("handoverId",r.getString(1));m.put("patientId",r.getString(2));m.put("encounterId",r.getString(3));m.put("wardId",r.getString(4));
     m.put("stability",r.getString(5));m.put("shiftLabel",r.getString(6));m.put("recordedAt",NursingDb.iso(r,7));m.put("recordedBy",r.getString(8));
     out.add(m);
    }}
   }
   return out;
  });
 }
}
