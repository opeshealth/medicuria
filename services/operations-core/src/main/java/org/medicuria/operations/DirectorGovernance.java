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
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final org.medicuria.operations.api.SystemMessages notices;
 private final java.util.function.BiFunction<UUID,UUID,Optional<java.time.ZoneId>> zones;
 public DirectorGovernance(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this(store,jdbc,json,null);}
 public DirectorGovernance(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,org.medicuria.operations.api.SystemMessages notices){this(store,jdbc,json,notices,"");}
 @org.springframework.beans.factory.annotation.Autowired
 public DirectorGovernance(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,org.medicuria.operations.api.SystemMessages notices,
   @org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){
  this.store=store;this.jdbc=jdbc;this.json=json;this.notices=notices;this.zones=org.medicuria.operations.api.FacilityClock.zones(facilityZone);}
 /** Today at the hospital (UTC while no zone is set). Read before the transaction: it may ask M02 over the network. */
 private LocalDate today(Actor a){return LocalDate.now(zones.apply(a.cell(),a.facility()).orElse(java.time.ZoneOffset.UTC));}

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
 /** The desk and the ward register a complaint with gov:complaints_register, a right that shows no complaint and answers none. */
 public Map<String,Object> registerComplaint(Actor a,Map<String,Object> b){
  if(!a.permissions().contains("gov:complaints_register"))a.require("gov:complaints_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String source=String.valueOf(b.get("source"));if(!SOURCES.contains(source))throw new WorkflowViolation("invalid_source");
  String subject=text(b.get("subject"),3,200,"invalid_subject"),detail=text(b.get("detail"),3,2000,"invalid_detail");
  UUID dept=b.get("departmentId")==null?null:uuid(b.get("departmentId"),"invalid_department");
  int year=today(a).getYear();
  return store.scoped(a,()->{
   var r=replay(a,cmd,"complaint:");if(r!=null)return r;
   UUID id=UUID.randomUUID();
   Long n=jdbc.queryForObject("SELECT count(*)+1 FROM "+S+"gov_complaints WHERE cell_id=? AND facility_id=?",Long.class,a.cell(),a.facility());
   String code="CMP-"+year+"-"+String.format("%05d",n)+"-"+id.toString().substring(0,4).toUpperCase(Locale.ROOT);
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
  LocalDate today=today(a);
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT action_id::text AS \"actionId\",title,owner_id::text AS \"ownerId\",due_on AS \"dueOn\",state,(state='OPEN' AND due_on<?::date) AS late,"+
   "done_at AS \"doneAt\",done_note AS \"doneNote\",created_by::text AS \"createdBy\",created_at AS \"createdAt\",version FROM "+S+"gov_actions "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) ORDER BY due_on,created_at LIMIT ?",java.sql.Date.valueOf(today),a.cell(),a.facility(),state,state,limit(lim))));
 }
 /** Gives a follow-up action to a person, with a due date. Needs gov:actions_manage. */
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
 /** Marks an action done. Allowed to the person it was given to and to gov:actions_manage; only an open action can be closed. */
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

 /* ---------- announcements (V1220) ---------- */
 public Map<String,Object> announcements(Actor a,Integer lim){
  a.require("gov:read");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT announcement_id::text AS \"announcementId\",title,body,audience,sent_by::text AS \"sentBy\",sent_at AS \"sentAt\" FROM "+S+"gov_announcements "+
   "WHERE cell_id=? AND facility_id=? ORDER BY sent_at DESC LIMIT ?",a.cell(),a.facility(),limit(lim))));
 }
 /** Audience codes come from the M19 setting director_announcement_audiences. */
 public Map<String,Object> announce(Actor a,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String title=text(b.get("title"),3,200,"invalid_title"),body=text(b.get("body"),3,4000,"invalid_body");
  String audience=String.valueOf(b.get("audience"));
  return store.scoped(a,()->{
   var r=replay(a,cmd,"announcement:");if(r!=null)return r;
   FacilitySettings.requireCode(jdbc,a.cell(),a.facility(),"M19","director_announcement_audiences",audience,"invalid_audience");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"gov_announcements(cell_id,facility_id,announcement_id,title,body,audience,sent_by) VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),id,title,body,audience,a.actor());
   audit(a,cmd,"announcement:"+id,"ANNOUNCEMENT_SENT",null,"SENT",1,Map.of("audience",audience));
   return result(id,"SENT",1);
  });
 }

 /* ---------- acting director (V1220) ---------- */
 public Map<String,Object> delegations(Actor a,Integer lim){
  a.require("gov:read");
  LocalDate today=today(a);
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT delegation_id::text AS \"delegationId\",delegate_id::text AS \"delegateId\",starts_on AS \"startsOn\",ends_on AS \"endsOn\",reason,"+
   "CASE WHEN state='ACTIVE' AND ends_on<?::date THEN 'EXPIRED' ELSE state END AS state,created_by::text AS \"createdBy\",created_at AS \"createdAt\",version FROM "+S+"gov_delegations "+
   "WHERE cell_id=? AND facility_id=? ORDER BY starts_on DESC LIMIT ?",java.sql.Date.valueOf(today),a.cell(),a.facility(),limit(lim))));
 }
 /**
  * Names a delegate for a period of at most 366 days. Needs gov:actions_manage; nobody names themselves. This records the delegation; it grants
  * no permission.
  */
 public Map<String,Object> delegate(Actor a,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");UUID who=uuid(b.get("delegateId"),"invalid_delegate");
  if(who.equals(a.actor()))throw new WorkflowViolation("self_delegation_refused");
  LocalDate from=date(b.get("startsOn"),"invalid_period"),to=date(b.get("endsOn"),"invalid_period");
  if(to.isBefore(from)||to.isAfter(from.plusDays(366)))throw new WorkflowViolation("invalid_period");
  String reason=b.get("reason")==null?null:text(b.get("reason"),1,500,"invalid_reason");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"delegation:");if(r!=null)return r;
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"gov_delegations(cell_id,facility_id,delegation_id,delegate_id,starts_on,ends_on,reason,created_by) VALUES(?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,who,from,to,reason,a.actor());
   audit(a,cmd,"delegation:"+id,"DELEGATION_NAMED",null,"ACTIVE",1,Map.of("delegate",who.toString()));
   return result(id,"ACTIVE",1);
  });
 }
 /** Ends an active delegation. Needs gov:actions_manage. */
 public Map<String,Object> endDelegation(Actor a,UUID id,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");long expected=version(b.get("expectedVersion"));
  return store.scoped(a,()->{
   var r=replay(a,cmd,"delegation:"+id);if(r!=null)return r;
   if(jdbc.update("UPDATE "+S+"gov_delegations SET state='ENDED',ended_by=?,ended_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND delegation_id=? AND version=? AND state='ACTIVE'",
     a.actor(),a.cell(),a.facility(),id,expected)!=1)throw new WorkflowViolation("stale_version");
   audit(a,cmd,"delegation:"+id,"DELEGATION_ENDED","ACTIVE","ENDED",expected+1,Map.of());
   return result(id,"ENDED",expected+1);
  });
 }

 /* ---------- director's account (V1220): added to, never edited ---------- */
 private static final Set<String> KINDS=Set.of("ADVANCE","REPAYMENT","EXPENSE","REIMBURSEMENT");
 /** A refused correction replaced nothing: the entry it named may be corrected again (V1397). */
 private static final String NOT_REFUSED=" AND NOT EXISTS(SELECT 1 FROM "+S+"gov_account_refusals x WHERE x.cell_id=n.cell_id AND x.facility_id=n.facility_id AND x.entry_id=n.entry_id)";
 /**
  * The account entries with their state: WAITING for a second person, CONFIRMED or REFUSED. Needs gov:read. An entry that needs no second
  * person counts as confirmed.
  */
 public Map<String,Object> accountEntries(Actor a,Integer lim){
  a.require("gov:read");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT e.entry_id::text AS \"entryId\",e.entry_on AS \"entryOn\",e.kind,e.amount_minor AS \"amountMinor\",e.currency,e.note,e.corrects_entry_id::text AS \"correctsEntryId\","+
   "e.recorded_by::text AS \"recordedBy\",e.recorded_at AS \"recordedAt\",c.confirmed_by::text AS \"confirmedBy\",c.confirmed_at AS \"confirmedAt\","+
   "f.refused_by::text AS \"refusedBy\",f.refused_at AS \"refusedAt\",f.reason AS \"refusalReason\","+
   "EXISTS(SELECT 1 FROM "+S+"gov_account_entries n WHERE n.cell_id=e.cell_id AND n.facility_id=e.facility_id AND n.corrects_entry_id=e.entry_id"+NOT_REFUSED+") AS replaced,"+
   "CASE WHEN f.entry_id IS NOT NULL THEN 'REFUSED' WHEN NOT e.second_person_required OR c.entry_id IS NOT NULL THEN 'CONFIRMED' ELSE 'WAITING' END AS state FROM "+S+"gov_account_entries e "+
   "LEFT JOIN "+S+"gov_account_confirmations c ON c.cell_id=e.cell_id AND c.facility_id=e.facility_id AND c.entry_id=e.entry_id "+
   "LEFT JOIN "+S+"gov_account_refusals f ON f.cell_id=e.cell_id AND f.facility_id=e.facility_id AND f.entry_id=e.entry_id "+
   "WHERE e.cell_id=? AND e.facility_id=? ORDER BY e.entry_on DESC,e.recorded_at DESC LIMIT ?",a.cell(),a.facility(),limit(lim))));
 }
 /** Records an entry, or a complete corrected entry that replaces an earlier one (correctsEntryId; each entry is replaced once). */
 public Map<String,Object> recordEntry(Actor a,Map<String,Object> b){
  a.require("gov:budget_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String kind=String.valueOf(b.get("kind"));if(!KINDS.contains(kind))throw new WorkflowViolation("invalid_kind");
  if(!(b.get("amountMinor") instanceof Number amt)||amt.longValue()<=0)throw new WorkflowViolation("invalid_amount");
  String cur=String.valueOf(b.get("currency"));if(!cur.matches("[A-Z]{3}"))throw new WorkflowViolation("invalid_currency");
  LocalDate on=date(b.get("entryOn"),"invalid_date");String note=text(b.get("note"),3,500,"invalid_note");
  UUID corrects=b.get("correctsEntryId")==null?null:uuid(b.get("correctsEntryId"),"invalid_correction");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"account:");if(r!=null)return r;
   if(corrects!=null&&jdbc.queryForObject("SELECT count(*) FROM "+S+"gov_account_entries WHERE cell_id=? AND facility_id=? AND entry_id=?",Long.class,a.cell(),a.facility(),corrects)!=1)throw new WorkflowViolation("not_found");
   if(corrects!=null&&jdbc.queryForObject("SELECT count(*) FROM "+S+"gov_account_entries n WHERE n.cell_id=? AND n.facility_id=? AND n.corrects_entry_id=?"+NOT_REFUSED,Long.class,a.cell(),a.facility(),corrects)>0)throw new WorkflowViolation("already_corrected");
   boolean second=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M19","director_account_second_person")==1;
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"gov_account_entries(cell_id,facility_id,entry_id,entry_on,kind,amount_minor,currency,note,corrects_entry_id,second_person_required,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,on,kind,amt.longValue(),cur,note,corrects,second,a.actor());
   String state=second?"WAITING":"CONFIRMED";
   audit(a,cmd,"account:"+id,"ACCOUNT_ENTRY_RECORDED",null,state,1,Map.of("kind",kind,"amount",amt.longValue(),"currency",cur,"corrects",String.valueOf(corrects)));
   return result(id,state,1);
  });
 }
 /** A second, different person confirms an entry that waits for one. */
 public Map<String,Object> confirmEntry(Actor a,UUID id,Map<String,Object> b){return answerEntry(a,id,b,true);}
 /** The same person who may confirm may refuse instead, with a reason. The entry stays as written and no longer waits. */
 public Map<String,Object> refuseEntry(Actor a,UUID id,Map<String,Object> b){return answerEntry(a,id,b,false);}
 /**
  * Confirms or refuses a waiting account entry. Needs gov:budget_manage and a person other than the one who recorded it. The entry itself is
  * never changed: the answer is a new row.
  */
 private Map<String,Object> answerEntry(Actor a,UUID id,Map<String,Object> b,boolean confirm){
  a.require("gov:budget_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String reason=confirm?null:text(b.get("reason"),3,500,"invalid_reason"),state=confirm?"CONFIRMED":"REFUSED";
  return store.scoped(a,()->{
   var r=replay(a,cmd,"account:"+id);if(r!=null)return r;
   var rows=jdbc.queryForList("SELECT recorded_by,second_person_required FROM "+S+"gov_account_entries WHERE cell_id=? AND facility_id=? AND entry_id=?",a.cell(),a.facility(),id);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   if(a.actor().equals(rows.getFirst().get("recorded_by")))throw new WorkflowViolation("self_approval_refused");
   if(!Boolean.TRUE.equals(rows.getFirst().get("second_person_required"))||answered(a,"confirmations",id)||answered(a,"refusals",id))throw new WorkflowViolation("invalid_state");
   if(confirm)jdbc.update("INSERT INTO "+S+"gov_account_confirmations(cell_id,facility_id,entry_id,confirmed_by) VALUES(?,?,?,?)",a.cell(),a.facility(),id,a.actor());
   else jdbc.update("INSERT INTO "+S+"gov_account_refusals(cell_id,facility_id,entry_id,refused_by,reason) VALUES(?,?,?,?,?)",a.cell(),a.facility(),id,a.actor(),reason);
   audit(a,cmd,"account:"+id,"ACCOUNT_ENTRY_"+state,"WAITING",state,2,confirm?Map.of():Map.of("reason",reason));
   return result(id,state,2);
  });
 }
 private boolean answered(Actor a,String table,UUID id){
  return jdbc.queryForObject("SELECT count(*) FROM "+S+"gov_account_"+table+" WHERE cell_id=? AND facility_id=? AND entry_id=?",Long.class,a.cell(),a.facility(),id)>0;
 }

 /* ---------- reports that leave the hospital (V1221) ---------- */
 public Map<String,Object> reports(Actor a,String state,Integer lim){
  a.require("gov:read");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList(
   "SELECT report_id::text AS \"reportId\",title,destination,period_from AS \"periodFrom\",period_to AS \"periodTo\",state,decided_by::text AS \"decidedBy\",decided_at AS \"decidedAt\","+
   "decision_note AS \"decisionNote\",sent_by::text AS \"sentBy\",sent_at AS \"sentAt\",created_by::text AS \"createdBy\",created_at AS \"createdAt\",version FROM "+S+"gov_reports "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) ORDER BY created_at DESC LIMIT ?",a.cell(),a.facility(),state,state,limit(lim))));
 }
 /** Records a report that needs approval before it is sent. Needs gov:actions_manage. */
 public Map<String,Object> recordReport(Actor a,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");
  String title=text(b.get("title"),3,200,"invalid_title"),dest=text(b.get("destination"),2,200,"invalid_destination");
  LocalDate from=date(b.get("periodFrom"),"invalid_period"),to=date(b.get("periodTo"),"invalid_period");
  if(to.isBefore(from))throw new WorkflowViolation("invalid_period");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"report:");if(r!=null)return r;
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"gov_reports(cell_id,facility_id,report_id,title,destination,period_from,period_to,created_by) VALUES(?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,title,dest,from,to,a.actor());
   audit(a,cmd,"report:"+id,"REPORT_RECORDED",null,"WAITING",1,Map.of("destination",dest));
   return result(id,"WAITING",1);
  });
 }
 /** step: approve or refuse (a different person than the one who recorded it), sent (after approval). */
 public Map<String,Object> reportStep(Actor a,UUID id,String step,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");long expected=version(b.get("expectedVersion"));
  String note=b.get("note")==null?null:text(b.get("note"),1,500,"invalid_note");
  return store.scoped(a,()->{
   var r=replay(a,cmd,"report:"+id);if(r!=null)return r;
   var rows=jdbc.queryForList("SELECT state,created_by,version FROM "+S+"gov_reports WHERE cell_id=? AND facility_id=? AND report_id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   String from=(String)rows.getFirst().get("state");String to;int n;
   switch(step){
    case "approve","refuse"->{
     if(!"WAITING".equals(from))throw new WorkflowViolation("invalid_state");
     if(a.actor().equals(rows.getFirst().get("created_by")))throw new WorkflowViolation("self_approval_refused");
     to="approve".equals(step)?"APPROVED":"REFUSED";
     n=jdbc.update("UPDATE "+S+"gov_reports SET state=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND report_id=? AND version=?",to,a.actor(),note,a.cell(),a.facility(),id,expected);
    }
    case "sent"->{
     if(!"APPROVED".equals(from))throw new WorkflowViolation("report_not_approved");
     to="SENT";
     n=jdbc.update("UPDATE "+S+"gov_reports SET state='SENT',sent_by=?,sent_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND report_id=? AND version=?",a.actor(),a.cell(),a.facility(),id,expected);
    }
    default->throw new WorkflowViolation("not_found");
   }
   if(n!=1)throw new WorkflowViolation("stale_version");
   audit(a,cmd,"report:"+id,"REPORT_"+step.toUpperCase(Locale.ROOT),from,to,expected+1,Map.of("step",step));
   return result(id,to,expected+1);
  });
 }

 /* ---------- ask for more information (V1222) ---------- */
 /**
  * A request for information on an item waiting for the director: a follow-up action given to the requester, linked to the item, due
  * today plus the M19 setting director_info_request_days, and an internal M37 message to the requester in the same transaction (the
  * message goes through M37's api (SystemMessages) as sent by governance on the director's behalf; no user permission is added).
  */
 public Map<String,Object> requestInfo(Actor a,Map<String,Object> b){
  a.require("gov:actions_manage");
  UUID cmd=uuid(b.get("commandId"),"idempotency_key_required");UUID owner=uuid(b.get("requesterId"),"invalid_owner");
  if(owner.equals(a.actor()))throw new WorkflowViolation("self_request_refused");
  String subject=String.valueOf(b.get("subjectRef"));
  if(!subject.matches("[A-Z0-9]{2,4}:[A-Z_]{2,30}:[A-Za-z0-9._-]{1,80}"))throw new WorkflowViolation("invalid_subject");
  String question=text(b.get("question"),3,500,"invalid_question");
  String title=("Information requested: "+question);if(title.length()>200)title=title.substring(0,197)+"...";
  String fTitle=title;LocalDate today=today(a);
  return store.scoped(a,()->{
   var r=replay(a,cmd,"action:");if(r!=null)return r;
   long days=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M19","director_info_request_days");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"gov_actions(cell_id,facility_id,action_id,title,owner_id,due_on,created_by,subject_ref) VALUES(?,?,?,?,?,?::date+?::int,?,?)",
    a.cell(),a.facility(),id,fTitle,owner,java.sql.Date.valueOf(today),(int)days,a.actor(),subject);
   audit(a,cmd,"action:"+id,"INFO_REQUESTED",null,"OPEN",1,Map.of("owner",owner.toString(),"subject",subject));
   // Told through M37's api as a system message sent by governance on the director's behalf; no user permission is added.
   if(notices!=null)notices.sendToStaff(a,"GOV",UUID.nameUUIDFromBytes((cmd+"|notice").getBytes(StandardCharsets.UTF_8)),owner,
    "The director asks for more information",question,"en");

   var m=result(id,"OPEN",1);m.put("subjectRef",subject);return m;
  });
 }
 /** Every follow-up action linked to an item (subjectRef), for the item's page. */
 public Map<String,Object> actionsFor(Actor a,String subject){
  a.require("gov:read");
  if(subject==null||!subject.matches("[A-Z0-9]{2,4}:[A-Z_]{2,30}:[A-Za-z0-9._-]{1,80}"))throw new WorkflowViolation("invalid_subject");
  return store.scoped(a,()->Map.of("items",jdbc.queryForList("SELECT action_id::text AS \"actionId\",title,owner_id::text AS \"ownerId\",due_on AS \"dueOn\",state,done_note AS \"doneNote\",done_at AS \"doneAt\",created_at AS \"createdAt\",version FROM "+S+
   "gov_actions WHERE cell_id=? AND facility_id=? AND subject_ref=? ORDER BY created_at",a.cell(),a.facility(),subject)));
 }
}
