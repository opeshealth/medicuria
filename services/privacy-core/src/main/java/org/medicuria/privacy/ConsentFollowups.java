package org.medicuria.privacy;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import static org.medicuria.privacy.Rules.*;

/**
 * Consent follow-ups ("consent pending").
 *
 * <p>At Reception the consent question can be answered "Not possible now" (emergency, patient unable,
 * no guardian). That answer is recorded here as an OPEN follow-up with a due time, so the facility has
 * a worklist of patients whose consent still has to be collected. The follow-up closes:
 * <ul>
 *  <li>automatically, when a consent directive is created for the same patient (PrivacyStore.create), or</li>
 *  <li>by hand, with a reason code, by a user who may create directives.</li>
 * </ul>
 *
 * <p>The due time is a facility setting (default from the install, 24 hours) that administrators can
 * change; the value used is stamped on each follow-up row. Every change writes its audit record and outbox
 * row in the same transaction (PrivacyStore.event), and every command is idempotent on its Idempotency-Key.
 */
@Component
public class ConsentFollowups {
 /** Request to record that consent could not be taken now. reason/source are upper-case codes. */
 public record Open(UUID subjectRef,String reason,String source){
  public Open{
   if(subjectRef==null)throw new Problem("invalid_subject");
   reason=code(reason);
   // Source defaults to RECEPTION, the screen this was built for.
   source=source==null||source.isBlank()?"RECEPTION":code(source);
  }
 }
 /** Request to close a follow-up by hand (e.g. PATIENT_DECLINED, PATIENT_DISCHARGED, DUPLICATE). */
 public record Close(long expectedVersion,String reason){
  public Close{
   if(expectedVersion<1)throw new Problem("invalid_version");
   reason=code(reason);
   // CONSENT_RECORDED is reserved for the automatic close by a directive, so the trail stays truthful.
   if("CONSENT_RECORDED".equals(reason))throw new Problem("invalid_close_reason");
  }
 }
 /** Request to change the facility's due-hours setting. */
 public record Setting(int dueHours){
  public Setting{if(dueHours<1||dueHours>720)throw new Problem("invalid_due_hours");}
 }

 private final PrivacyStore store;
 /** Install default for m32.consentFollowup.dueHours, used until a facility saves its own value. */
 private final int installDueHours;

 public ConsentFollowups(PrivacyStore store,
       @Value("${medicuria.privacy.consent-followup.default-due-hours}")int installDueHours){
  if(installDueHours<1||installDueHours>720)throw new IllegalStateException("consent_followup_due_hours_out_of_range");
  this.store=store;this.installDueHours=installDueHours;
 }

 /** The facility's current due-hours value (latest saved version) or the install default. Runs inside a scope. */
 private Map<String,Object> currentSetting(Actor actor){
  var rows=store.jdbc().queryForList("SELECT version,due_hours,changed_by,changed_at FROM medicuria_privacy.consent_followup_settings "+
   "WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",actor.cell(),actor.facility());
  var out=new LinkedHashMap<String,Object>();
  out.put("key","m32.consentFollowup.dueHours");
  if(rows.isEmpty()){
   out.put("dueHours",installDueHours);out.put("version",0L);out.put("source","INSTALL_DEFAULT");
   out.put("changedBy",null);out.put("changedAt",null);
  }else{
   var r=rows.get(0);
   out.put("dueHours",((Number)r.get("due_hours")).intValue());out.put("version",((Number)r.get("version")).longValue());
   out.put("source","FACILITY");out.put("changedBy",String.valueOf(r.get("changed_by")));
   out.put("changedAt",((Timestamp)r.get("changed_at")).toInstant().toString());
  }
  return out;
 }

 /** GET the due-hours setting. */
 public Map<String,Object> setting(Actor actor){
  actor.requireSetting("m32:read");
  return store.scoped(actor,()->currentSetting(actor));
 }

 /** Save a new due-hours value (append-only versions). Privacy officers (m32:case_review) and whoever changes the hospital's settings. */
 public PrivacyStore.Reply saveSetting(Actor actor,UUID key,Setting s){
  actor.requireSetting("m32:case_review");
  if(s==null)throw new Problem("invalid_due_hours");
  return store.command(actor,key,"SET_CONSENT_FOLLOWUP_DUE_HOURS",s,()->{
   // Serialise concurrent saves for this facility so version numbers never collide.
   store.jdbc().queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,32))::text",
    "m32|consent-followup-setting|"+actor.cell()+"|"+actor.facility());
   Long next=store.jdbc().queryForObject("SELECT coalesce(max(version),0)+1 FROM medicuria_privacy.consent_followup_settings "+
    "WHERE cell_id=? AND facility_id=?",Long.class,actor.cell(),actor.facility());
   store.jdbc().update("INSERT INTO medicuria_privacy.consent_followup_settings(cell_id,facility_id,version,due_hours,changed_by) "+
    "VALUES(?,?,?,?,?)",actor.cell(),actor.facility(),next,s.dueHours(),actor.id());
   // The setting has no row id of its own; the facility id is the aggregate.
   store.event(actor,key,"consent_followup_setting",actor.facility(),"SET",next);
   return new PrivacyStore.Reply(200,currentSetting(actor));
  });
 }

 /**
  * Record "consent pending" for a patient. If one is already open for that patient in this facility, it is
  * returned unchanged (200) instead of a second one, so a repeated "Not possible now" never piles up.
  */
 public PrivacyStore.Reply open(Actor actor,UUID key,Open req){
  if(Collections.disjoint(actor.permissions(),Set.of("m32:directive_create","m32:care_consent_record","m32:consent_followup_open")))throw new Problem("permission_denied");
  if(req==null)throw new Problem("invalid_subject");
  return store.command(actor,key,"OPEN_CONSENT_FOLLOWUP",req,()->{
   var jdbc=store.jdbc();
   // One writer per patient at a time, so two desks cannot both create an open follow-up.
   CareConsents.lock(store,actor,req.subjectRef());
   // A patient whose consent for care is in force needs no follow-up (a known patient arriving at the emergency).
   var care=CareConsents.state(store,actor,req.subjectRef());
   if("RECORDED".equals(care.get("state")))return new PrivacyStore.Reply(200,Map.of("subjectRef",req.subjectRef().toString(),"status","CONSENT_RECORDED"));
   var existing=jdbc.queryForList("SELECT id,version,coalesce(care_until>clock_timestamp(),false) AS running FROM medicuria_privacy.consent_followups WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? AND status='OPEN'",actor.cell(),actor.facility(),req.subjectRef());
   if(!existing.isEmpty()){
    var e=existing.get(0);UUID old=(UUID)e.get("id");
    if(Boolean.TRUE.equals(e.get("running")))return new PrivacyStore.Reply(200,view(row(actor,old),Instant.now()));
    // Its care period is over (or it has none): a person says again that consent is still not possible, on a new follow-up with a new end.
    jdbc.update("UPDATE medicuria_privacy.consent_followups SET status='CLOSED',version=version+1,closed_by=?,closed_at=clock_timestamp(),"+
     "close_reason='RENEWED' WHERE id=? AND cell_id=? AND facility_id=?",actor.id(),old,actor.cell(),actor.facility());
    store.event(actor,key,"consent_followup",old,"CLOSE",((Number)e.get("version")).longValue()+1);
   }
   int careHours=CareConsents.inForce(store,actor).emergencyHours();
   int hours=((Number)currentSetting(actor).get("dueHours")).intValue();
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_privacy.consent_followups(id,cell_id,facility_id,subject_ref,reason,source,due_hours,due_at,care_until,created_by) "+
    "SELECT ?::uuid,?::uuid,?::uuid,?::uuid,?,?,?::int,t+make_interval(hours=>?),t+make_interval(hours=>?),?::uuid FROM (SELECT clock_timestamp() AS t) moment",
    id,actor.cell(),actor.facility(),req.subjectRef(),req.reason(),req.source(),hours,hours,careHours,actor.id());
   store.event(actor,key,"consent_followup",id,"OPEN",1);
   return new PrivacyStore.Reply(201,view(row(actor,id),Instant.now()));
  });
 }

 /** Close one follow-up by hand with a reason code (optimistic version check). */
 public PrivacyStore.Reply close(Actor actor,UUID key,UUID id,Close req){
  actor.require("m32:directive_create");
  if(req==null||id==null)throw new Problem("invalid_version");
  return store.command(actor,key,"CLOSE_CONSENT_FOLLOWUP",List.of(id,req),()->{
   var r=row(actor,id);
   if(((Number)r.get("version")).longValue()!=req.expectedVersion())throw new Problem("stale_version");
   if(!"OPEN".equals(r.get("status")))throw new Problem("invalid_transition");
   store.jdbc().update("UPDATE medicuria_privacy.consent_followups SET status='CLOSED',version=version+1,closed_by=?,"+
    "closed_at=clock_timestamp(),close_reason=? WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),req.reason(),id,actor.cell(),actor.facility());
   store.event(actor,key,"consent_followup",id,"CLOSE",req.expectedVersion()+1);
   return new PrivacyStore.Reply(200,view(row(actor,id),Instant.now()));
  });
 }

 /**
  * Called inside the directive's own transaction: closes the patient's open follow-up (if any) with CONSENT_RECORDED and links the directive.
  * {@code care}: consent for care is now in force. Otherwise a follow-up that allows care for a time is left open. No-op when none is open.
  */
 static void closeOnConsentRecorded(PrivacyStore store,Actor actor,UUID key,UUID subject,UUID directiveId,boolean care){
  var open=store.jdbc().queryForList("SELECT id,version FROM medicuria_privacy.consent_followups WHERE cell_id=? AND facility_id=? "+
   "AND subject_ref=? AND status='OPEN' AND (? OR care_until IS NULL) FOR UPDATE",actor.cell(),actor.facility(),subject,care);
  for(var r:open){
   UUID id=(UUID)r.get("id");long v=((Number)r.get("version")).longValue();
   store.jdbc().update("UPDATE medicuria_privacy.consent_followups SET status='CLOSED',version=version+1,closed_by=?,"+
    "closed_at=clock_timestamp(),close_reason='CONSENT_RECORDED',directive_id=? WHERE id=? AND cell_id=? AND facility_id=?",
    actor.id(),directiveId,id,actor.cell(),actor.facility());
   store.event(actor,key,"consent_followup",id,"CLOSE",v+1);
  }
 }

 /**
  * Facility worklist. status OPEN (default) lists pending consents soonest-due first; CLOSED lists the most
  * recently closed first. overdueOnly narrows OPEN to those past their due time. Optional subjectRef narrows
  * to one patient (e.g. to show a "consent pending" badge on the patient banner).
  */
 public Map<String,Object> worklist(Actor actor,String status,boolean overdueOnly,UUID subject,int limit,int offset){
  actor.require("m32:read");
  String st=status==null||status.isBlank()?"OPEN":status;
  if(!Set.of("OPEN","CLOSED").contains(st))throw new Problem("invalid_status");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  if(offset<0||offset>100000)throw new Problem("invalid_offset");
  return store.scoped(actor,()->{
   var sql=new StringBuilder("SELECT * FROM medicuria_privacy.consent_followups WHERE cell_id=? AND facility_id=? AND status=?");
   var args=new ArrayList<Object>(List.of(actor.cell(),actor.facility(),st));
   if(subject!=null){sql.append(" AND subject_ref=?");args.add(subject);}
   if(overdueOnly&&"OPEN".equals(st))sql.append(" AND due_at<=clock_timestamp()");
   sql.append("OPEN".equals(st)?" ORDER BY due_at,id":" ORDER BY closed_at DESC,id").append(" LIMIT ? OFFSET ?");
   args.add(limit);args.add(offset);
   Instant now=store.jdbc().queryForObject("SELECT clock_timestamp()",Timestamp.class).toInstant();
   var items=store.jdbc().queryForList(sql.toString(),args.toArray()).stream().map(r->view(r,now)).toList();
   Long openCount=store.jdbc().queryForObject("SELECT count(*) FROM medicuria_privacy.consent_followups WHERE cell_id=? AND facility_id=? AND status='OPEN'",
    Long.class,actor.cell(),actor.facility());
   Long overdueCount=store.jdbc().queryForObject("SELECT count(*) FROM medicuria_privacy.consent_followups WHERE cell_id=? AND facility_id=? "+
    "AND status='OPEN' AND due_at<=clock_timestamp()",Long.class,actor.cell(),actor.facility());
   var out=new LinkedHashMap<String,Object>();
   out.put("items",items);out.put("openCount",openCount);out.put("overdueCount",overdueCount);
   out.put("limit",limit);out.put("offset",offset);
   return out;
  });
 }

 /** Load one row in scope, locked for update when inside a command. */
 private Map<String,Object> row(Actor actor,UUID id){
  var rows=store.jdbc().queryForList("SELECT * FROM medicuria_privacy.consent_followups WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",
   actor.cell(),actor.facility(),id);
  if(rows.isEmpty())throw new Problem("not_found");
  return rows.get(0);
 }

 /** API shape of one follow-up (camelCase, ISO-8601 instants). */
 private static Map<String,Object> view(Map<String,Object> r,Instant now){
  var m=new LinkedHashMap<String,Object>();
  Instant due=((Timestamp)r.get("due_at")).toInstant();
  m.put("id",String.valueOf(r.get("id")));
  m.put("subjectRef",String.valueOf(r.get("subject_ref")));
  m.put("reason",r.get("reason"));m.put("source",r.get("source"));
  m.put("status",r.get("status"));
  m.put("createdAt",((Timestamp)r.get("created_at")).toInstant().toString());
  m.put("createdBy",String.valueOf(r.get("created_by")));
  m.put("dueAt",due.toString());m.put("dueHours",((Number)r.get("due_hours")).intValue());
  m.put("overdue","OPEN".equals(r.get("status"))&&!now.isBefore(due));
  m.put("closedAt",r.get("closed_at")==null?null:((Timestamp)r.get("closed_at")).toInstant().toString());
  m.put("closedBy",r.get("closed_by")==null?null:String.valueOf(r.get("closed_by")));
  m.put("closeReason",r.get("close_reason"));
  m.put("directiveId",r.get("directive_id")==null?null:String.valueOf(r.get("directive_id")));
  m.put("version",((Number)r.get("version")).longValue());
  m.put("careUntil",r.get("care_until")==null?null:((Timestamp)r.get("care_until")).toInstant().toString());
  // Elapsed for ordering hints only; the screen formats dates itself.
  m.put("minutesUntilDue",Duration.between(now,due).toMinutes());
  return m;
 }
}
