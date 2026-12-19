package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Complaints, director follow-up actions and department budgets (V610, contract medicuria-director-governance-v1.yaml).
 * Permissions: gov:read lists; gov:complaints_manage registers, assigns, answers and closes complaints; gov:actions_manage gives
 * actions (the person an action is given to may also mark it done); gov:budget_manage sets budgets. Each change writes its
 * gov_audit_events row and gov_outbox event in the same transaction; a repeated command id of the same actor replays, never duplicates.
 */
@Service
public final class DirectorGovernance {
 private static final String S="medicuria_operations.";
 private static final Set<String> SOURCES=Set.of("PATIENT","FAMILY","STAFF","VISITOR","OTHER");
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public DirectorGovernance(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 /* ---------- small helpers ---------- */
 static String text(Object o,int min,int max,String err){
  if(!(o instanceof String s))throw new WorkflowViolation(err);
  String v=s.strip();
  if(v.length()<min||v.length()>max||v.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation(err);
  return v;
 }
 static UUID uuid(Object o,String err){
  if(o instanceof UUID u)return u;
  try{return UUID.fromString(String.valueOf(o));}catch(RuntimeException e){throw new WorkflowViolation(err);}
 }
 static long version(Object o){if(o instanceof Number n&&n.longValue()>=1)return n.longValue();throw new WorkflowViolation("stale_version");}
 static LocalDate date(Object o,String err){try{return LocalDate.parse(String.valueOf(o));}catch(RuntimeException e){throw new WorkflowViolation(err);}}
 private static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(Exception e){throw new IllegalStateException(e);}
 }
 private static int limit(Integer l){return l==null?100:Math.max(1,Math.min(500,l));}

 /** The earlier result of this command, if the same actor already sent it; null if new. */
 private Map<String,Object> replay(Actor a,UUID cmd,String subjectPrefix){
  var r=jdbc.queryForList("SELECT subject,to_state,subject_version FROM "+S+"gov_audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",a.cell(),a.facility(),a.actor(),cmd);
  if(r.isEmpty())return null;
  String subject=(String)r.getFirst().get("subject");
  if(!subject.startsWith(subjectPrefix))throw new WorkflowViolation("idempotency_collision");
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("id",subject.substring(subject.indexOf(':')+1));m.put("state",r.getFirst().get("to_state"));m.put("version",r.getFirst().get("subject_version"));m.put("replayed",true);
  return m;
 }
 private void audit(Actor a,UUID cmd,String subject,String action,String from,String to,long ver,Map<String,Object> detail){
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO "+S+"gov_audit_events(cell_id,facility_id,event_id,subject,action,from_state,to_state,subject_version,actor_id,command_id,detail_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),id,subject,action,from,to,ver,a.actor(),cmd,sha(json.writeValueAsString(new TreeMap<>(detail))));
  Map<String,Object> p=new LinkedHashMap<>();p.put("subject",subject);p.put("action",action);if(to!=null)p.put("state",to);p.put("version",ver);
  jdbc.update("INSERT INTO "+S+"gov_outbox(cell_id,facility_id,event_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   a.cell(),a.facility(),id,"gov."+action.toLowerCase(Locale.ROOT),json.writeValueAsString(p));
 }
 private static Map<String,Object> result(UUID id,String state,long ver){Map<String,Object> m=new LinkedHashMap<>();m.put("id",id.toString());m.put("state",state);m.put("version",ver);return m;}

 /* ---------- complaints ---------- */
 public Map<String,Object> complaints(Actor a,String state,Integer lim){
  a.require("gov:read");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT complaint_id::text AS \"complaintId\",code,source,subject,detail,department_id::text AS \"departmentId\",state,assigned_to::text AS \"assignedTo\",response,"+
   "answered_at AS \"answeredAt\",closed_at AS \"closedAt\",created_by::text AS \"createdBy\",created_at AS \"createdAt\",version FROM "+S+"gov_complaints "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) ORDER BY created_at DESC LIMIT ?",a.cell(),a.facility(),state,state,limit(lim))));
 }
 public Map<String,Object> registerComplaint(Actor a,Map<String,Object> b){
  a.require("gov:complaints_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String source=String.valueOf(b.get("source"));if(!SOURCES.contains(source))throw new WorkflowViolation("invalid_source");
  String subject=text(b.get("subject"),3,200,"invalid_subject"),detail=text(b.get("detail"),3,2000,"invalid_detail");
  UUID dept=b.get("departmentId")==null?null:uuid(b.get("departmentId"),"invalid_department");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"complaint:");if(r!=null)return r;
   UUID id=UUID.randomUUID();
   Long n=jdbc.queryForObject("SELECT count(*)+1 FROM "+S+"gov_complaints WHERE cell_id=? AND facility_id=?",Long.class,a.cell(),a.facility());
   String code="CMP-"+LocalDate.now().getYear()+"-"+String.format("%05d",n)+"-"+id.toString().substring(0,4).toUpperCase(Locale.ROOT);
   jdbc.update("INSERT INTO "+S+"gov_complaints(cell_id,facility_id,complaint_id,code,source,subject,detail,department_id,created_by) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,code,source,subject,detail,dept,a.actor());
   audit(a,cmd,"complaint:"+id,"COMPLAINT_REGISTERED",null,"OPEN",1,Map.of("source",source));
   var m=result(id,"OPEN",1);m.put("code",code);return m;
  });
 }
 private Map<String,Object> lockComplaint(Actor a,UUID id){
  var r=jdbc.queryForList("SELECT * FROM "+S+"gov_complaints WHERE cell_id=? AND facility_id=? AND complaint_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.size()!=1)throw new WorkflowViolation("not_found");return r.getFirst();
 }
 /** step: assign {assignedTo}, answer {response}, close {}. */
 public Map<String,Object> complaintStep(Actor a,UUID id,String step,Map<String,Object> b){
  a.require("gov:complaints_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");long expected=version(b.get("expectedVersion"));
  return store.scoped(a,()->{
   var r=replay(a,cmd,"complaint:"+id);if(r!=null)return r;
   var c=lockComplaint(a,id);String from=(String)c.get("state");
   if(((Number)c.get("version")).longValue()!=expected)throw new WorkflowViolation("stale_version");
   String to;int n;
   switch(step){
    case "assign"->{
     if(!Set.of("OPEN","ASSIGNED").contains(from))throw new WorkflowViolation("invalid_state");
     UUID who=uuid(b.get("assignedTo"),"invalid_assignee");to="ASSIGNED";
     n=jdbc.update("UPDATE "+S+"gov_complaints SET state=?,assigned_to=?,version=version+1 WHERE cell_id=? AND facility_id=? AND complaint_id=? AND version=?",to,who,a.cell(),a.facility(),id,expected);
    }
    case "answer"->{
     if(!"ASSIGNED".equals(from))throw new WorkflowViolation("invalid_state");
     String resp=text(b.get("response"),3,2000,"invalid_response");to="ANSWERED";
     n=jdbc.update("UPDATE "+S+"gov_complaints SET state=?,response=?,answered_by=?,answered_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND complaint_id=? AND version=?",
      to,resp,a.actor(),a.cell(),a.facility(),id,expected);
    }
    case "close"->{
     if(!"ANSWERED".equals(from))throw new WorkflowViolation("complaint_not_answered");
     to="CLOSED";
     n=jdbc.update("UPDATE "+S+"gov_complaints SET state=?,closed_by=?,closed_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND complaint_id=? AND version=?",
      to,a.actor(),a.cell(),a.facility(),id,expected);
    }
    default->throw new WorkflowViolation("not_found");
   }
   if(n!=1)throw new WorkflowViolation("stale_version");
   audit(a,cmd,"complaint:"+id,"COMPLAINT_"+step.toUpperCase(Locale.ROOT),from,to,expected+1,Map.of("step",step));
   return result(id,to,expected+1);
  });
 }

 /* ---------- follow-up actions ---------- */
 public Map<String,Object> actions(Actor a,String state,Integer lim){
  a.require("gov:read");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT action_id::text AS \"actionId\",title,owner_id::text AS \"ownerId\",due_on AS \"dueOn\",state,(state='OPEN' AND due_on<current_date) AS late,"+
   "done_at AS \"doneAt\",done_note AS \"doneNote\",created_by::text AS \"createdBy\",created_at AS \"createdAt\",version FROM "+S+"gov_actions "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) ORDER BY due_on,created_at LIMIT ?",a.cell(),a.facility(),state,state,limit(lim))));
 }
 public Map<String,Object> giveAction(Actor a,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String title=text(b.get("title"),3,200,"invalid_title");UUID owner=uuid(b.get("ownerId"),"invalid_owner");LocalDate due=date(b.get("dueOn"),"invalid_due");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"action:");if(r!=null)return r;
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"gov_actions(cell_id,facility_id,action_id,title,owner_id,due_on,created_by) VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),id,title,owner,due,a.actor());
   audit(a,cmd,"action:"+id,"ACTION_GIVEN",null,"OPEN",1,Map.of("owner",owner.toString()));
   return result(id,"OPEN",1);
  });
 }
 public Map<String,Object> markDone(Actor a,UUID id,Map<String,Object> b){
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");long expected=version(b.get("expectedVersion"));
  String note=b.get("note")==null?null:text(b.get("note"),1,500,"invalid_note");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"action:"+id);if(r!=null)return r;
   var rows=jdbc.queryForList("SELECT owner_id,state,version FROM "+S+"gov_actions WHERE cell_id=? AND facility_id=? AND action_id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   if(!a.actor().equals(rows.getFirst().get("owner_id"))&&!a.permissions().contains("gov:actions_manage"))throw new WorkflowViolation("capability_denied");
   if(!"OPEN".equals(rows.getFirst().get("state")))throw new WorkflowViolation("invalid_state");
   if(jdbc.update("UPDATE "+S+"gov_actions SET state='DONE',done_by=?,done_at=clock_timestamp(),done_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND action_id=? AND version=?",
     a.actor(),note,a.cell(),a.facility(),id,expected)!=1)throw new WorkflowViolation("stale_version");
   audit(a,cmd,"action:"+id,"ACTION_DONE","OPEN","DONE",expected+1,Map.of());
   return result(id,"DONE",expected+1);
  });
 }

 /* ---------- budgets ---------- */
 public Map<String,Object> budgets(Actor a,LocalDate from,LocalDate to){
  a.require("gov:read");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT budget_id::text AS \"budgetId\",department_id::text AS \"departmentId\",period_from AS \"periodFrom\",period_to AS \"periodTo\",amount_minor AS \"amountMinor\",currency,version "+
   "FROM "+S+"gov_budgets WHERE cell_id=? AND facility_id=? AND (?::date IS NULL OR period_to>=?) AND (?::date IS NULL OR period_from<=?) ORDER BY period_from,department_id",
   a.cell(),a.facility(),from,from,to,to)));
 }
 /** Creates the budget of a department for a period, or changes its amount (expectedVersion of the existing row). */
 public Map<String,Object> setBudget(Actor a,Map<String,Object> b){
  a.require("gov:budget_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");UUID dept=uuid(b.get("departmentId"),"invalid_department");
  LocalDate from=date(b.get("periodFrom"),"invalid_period"),to=date(b.get("periodTo"),"invalid_period");
  if(to.isBefore(from)||to.isAfter(from.plusDays(366)))throw new WorkflowViolation("invalid_period");
  if(!(b.get("amountMinor") instanceof Number amt)||amt.longValue()<0)throw new WorkflowViolation("invalid_amount");
  String cur=String.valueOf(b.get("currency"));if(!cur.matches("[A-Z]{3}"))throw new WorkflowViolation("invalid_currency");
  long expected=b.get("expectedVersion")==null?0:((Number)b.get("expectedVersion")).longValue();
  return store.scoped(a,()->{
   var r=replay(a,cmd,"budget:");if(r!=null)return r;
   var rows=jdbc.queryForList("SELECT budget_id,version FROM "+S+"gov_budgets WHERE cell_id=? AND facility_id=? AND department_id=? AND period_from=? FOR UPDATE",a.cell(),a.facility(),dept,from);
   UUID id;long ver;
   if(rows.isEmpty()){
    if(expected!=0)throw new WorkflowViolation("stale_version");
    id=UUID.randomUUID();ver=1;
    jdbc.update("INSERT INTO "+S+"gov_budgets(cell_id,facility_id,budget_id,department_id,period_from,period_to,amount_minor,currency,updated_by) VALUES(?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,dept,from,to,amt.longValue(),cur,a.actor());
   }else{
    id=(UUID)rows.getFirst().get("budget_id");
    if(((Number)rows.getFirst().get("version")).longValue()!=expected)throw new WorkflowViolation("stale_version");
    ver=expected+1;
    jdbc.update("UPDATE "+S+"gov_budgets SET period_to=?,amount_minor=?,currency=?,updated_by=?,updated_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND budget_id=? AND version=?",
     to,amt.longValue(),cur,a.actor(),a.cell(),a.facility(),id,expected);
   }
   audit(a,cmd,"budget:"+id,"BUDGET_SET",null,null,ver,Map.of("amount",amt.longValue(),"currency",cur));
   return result(id,null,ver);
  });
 }
}
