package org.medicuria.portal;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import static org.medicuria.portal.Rules.*;

/** Patient portal settings (two-person change unless the hospital switched m18.settingsSecondPerson off) and the installer step log (M18-S07, installer screen).
 * Uses PortalStore's scoped transaction, idempotent command table and audit+outbox writer, so every change
 * writes its audit record and outbox event in the same transaction. The database refuses an approval by the
 * requester (V319) unless that setting, stamped on the row (V1573), allows it, whatever the Java code does. Installation defaults come from configuration whose values
 * are the register defaults in registers/facility-settings.d/portal-admin.json. */
@Component
public class PortalAdminStore {
 /** Whether a second person approves a change of these settings. A change of this one always needs a second person. */
 private static final String SECOND_PERSON="m18.settingsSecondPerson";
 /** Whether another person releases a result and answers a correction request (V1574). It protects the patient, so changing it always takes two people too. */
 private static final String RESULTS_SECOND_PERSON="m18.resultsSecondPerson";
 /** Whether another person decides an access: a suspended account reopened, family access (V1575). */
 private static final String ACCESS_SECOND_PERSON="m18.accessSecondPerson";
 public static final List<String> KEYS=List.of("m18.portalOpen","m18.resultsReleaseHours","m18.patientAppointmentRequests","m18.onePersonOpensAccount",SECOND_PERSON,RESULTS_SECOND_PERSON,ACCESS_SECOND_PERSON);
 /** The rules that say whether a second person is needed: nobody frees themselves from them, so a change always takes two people. */
 private static final Set<String> TWO_PEOPLE=Set.of(SECOND_PERSON,RESULTS_SECOND_PERSON,ACCESS_SECOND_PERSON);
 public static final List<String> STEPS=List.of("SERVER_CHECK","HOSPITAL_DETAILS","FIRST_ADMINISTRATOR",
  "SERVICES","BACKUP_TARGET","CERTIFICATE_NETWORK","RESTORE_TEST");
 public record ChangeRequest(String key,Object value,String reason){
  public ChangeRequest{
   if(key==null||!KEYS.contains(key))throw new Problem("unknown_setting");
   if(reason==null||reason.strip().length()<3||reason.length()>500)throw new Problem("invalid_reason");
   reason=reason.strip();
   if("m18.resultsReleaseHours".equals(key)){
    if(!(value instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue())||n.longValue()<0||n.longValue()>720)
     throw new Problem("invalid_setting_value");
    value=n.longValue();
   }else if(!(value instanceof Boolean))throw new Problem("invalid_setting_value");
  }
 }
 public record Decision(long expectedVersion,String reason){
  public Decision{
   if(expectedVersion<1)throw new Problem("invalid_version");
   if(reason!=null){reason=reason.strip();if(reason.isEmpty())reason=null;else if(reason.length()>500)throw new Problem("invalid_reason");}
  }
 }
 public record StepRecord(String stepCode,String valueText,String state){
  public StepRecord{
   if(stepCode==null||!STEPS.contains(stepCode))throw new Problem("unknown_step");
   if(valueText==null||valueText.isBlank()||valueText.length()>500)throw new Problem("invalid_step_value");
   if(!"DONE".equals(state)&&!"FAILED".equals(state))throw new Problem("invalid_step_state");
   valueText=valueText.strip();
  }
 }

 private final PortalStore store;
 private final JdbcTemplate jdbc;
 private final Map<String,Object> defaults;
 /**
  * Takes the values set at installation. They hold until an approved change replaces them. The delay before results are shown must be between 0 and 720
  * hours.
  */
 public PortalAdminStore(PortalStore store,JdbcTemplate jdbc,
   @Value("${medicuria.portal.settings.portal-open}")boolean portalOpen,
   @Value("${medicuria.portal.settings.results-release-hours}")long releaseHours,
   @Value("${medicuria.portal.settings.patient-appointment-requests}")boolean appointmentRequests,
   @Value("${medicuria.portal.settings.one-person-opens-account:true}")boolean onePersonOpensAccount){
  if(releaseHours<0||releaseHours>720)throw new IllegalStateException("portal_release_hours_out_of_range");
  this.store=store;this.jdbc=jdbc;
  Map<String,Object> d=new LinkedHashMap<>();
  d.put("m18.portalOpen",portalOpen);d.put("m18.resultsReleaseHours",releaseHours);
  d.put("m18.patientAppointmentRequests",appointmentRequests);
  d.put("m18.onePersonOpensAccount",onePersonOpensAccount);
  d.put(SECOND_PERSON,true); // no installation value: the database asks for two people until the hospital has decided (V1573)
  d.put(RESULTS_SECOND_PERSON,true);d.put(ACCESS_SECOND_PERSON,true);
  store.settingDefaults(d);
  this.defaults=Collections.unmodifiableMap(d);
 }

 /** Current value of each setting (latest applied change, else the installation default) and any pending change. */
 public List<Map<String,Object>> settings(Actor actor){
  actor.require("m18:portal_settings");
  return store.scoped(actor,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(String k:KEYS){
    Map<String,Object> row=new LinkedHashMap<>();
    row.put("key",k);row.put("default",defaults.get(k));
    // What the page says before a change is sent: does it wait for somebody else?
    row.put("secondPerson",!alone(actor,k)||!actor.permissions().contains("m18:portal_settings_approve"));
    var applied=jdbc.queryForList("SELECT value_json::text AS v,decided_at,decided_by,requested_by FROM medicuria_portal.setting_changes "+
     "WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='APPLIED' ORDER BY decided_at DESC,id LIMIT 1",
     actor.cell(),actor.facility(),k);
    if(applied.isEmpty()){row.put("value",defaults.get(k));row.put("source","DEFAULT");}
    else{var a=applied.get(0);row.put("value",store.decode((String)a.get("v")));row.put("source","CHANGED");
     row.put("changedAt",String.valueOf(a.get("decided_at")));row.put("requestedBy",String.valueOf(a.get("requested_by")));
     row.put("approvedBy",String.valueOf(a.get("decided_by")));}
    var pending=jdbc.queryForList("SELECT id,value_json::text AS v,reason,requested_by,version,created_at FROM medicuria_portal.setting_changes "+
     "WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='PENDING'",actor.cell(),actor.facility(),k);
    if(!pending.isEmpty()){var p=pending.get(0);Map<String,Object> pc=new LinkedHashMap<>();
     pc.put("id",String.valueOf(p.get("id")));pc.put("value",store.decode((String)p.get("v")));pc.put("reason",p.get("reason"));
     pc.put("requestedBy",String.valueOf(p.get("requested_by")));pc.put("requestedAt",String.valueOf(p.get("created_at")));
     pc.put("version",((Number)p.get("version")).longValue());
     pc.put("mine",actor.id().toString().equals(String.valueOf(p.get("requested_by"))));
     row.put("pending",pc);}
    else row.put("pending",null);
    out.add(row);
   }
   return out;
  });
 }

 /** Asks for another value of a portal setting. Needs m18:portal_settings. One open request per setting. Nothing changes until someone else
  * approves it, unless the hospital lets one person decide and the person asking may approve: then it applies at once. */
 public PortalStore.Reply requestChange(Actor actor,UUID key,ChangeRequest c){
  actor.require("m18:portal_settings");
  if(c==null)throw new Problem("invalid_setting_change");
  return store.command(actor,key,"REQUEST_SETTING_CHANGE",c,()->{
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.setting_changes WHERE cell_id=? AND facility_id=? "+
    "AND setting_key=? AND status='PENDING'",Long.class,actor.cell(),actor.facility(),c.key());
   if(open!=null&&open>0)throw new Problem("duplicate_pending_change");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.setting_changes(id,cell_id,facility_id,setting_key,value_json,reason,requested_by) "+
    "VALUES(?,?,?,?,?::jsonb,?,?)",id,actor.cell(),actor.facility(),c.key(),store.encode(c.value()),c.reason(),actor.id());
   store.event(actor,key,"setting",id,"REQUEST",1);
   if(alone(actor,c.key())&&actor.permissions().contains("m18:portal_settings_approve"))close(actor,key,id,"APPLIED",null,1,true);
   return new PortalStore.Reply(201,change(actor,id));
  });
 }
 public PortalStore.Reply approve(Actor actor,UUID key,UUID id,Decision d){return decide(actor,key,id,d,true);}
 public PortalStore.Reply reject(Actor actor,UUID key,UUID id,Decision d){
  if(d==null||d.reason()==null||d.reason().length()<3)throw new Problem("invalid_reason");
  return decide(actor,key,id,d,false);
 }
 /** Approves or rejects a setting change. Needs m18:portal_settings_approve, and somebody other than the person who asked while m18.settingsSecondPerson is on. */
 private PortalStore.Reply decide(Actor actor,UUID key,UUID id,Decision d,boolean apply){
  actor.require("m18:portal_settings_approve");
  if(d==null)throw new Problem("invalid_version");
  return store.command(actor,key,apply?"APPROVE_SETTING_CHANGE":"REJECT_SETTING_CHANGE",List.of(id,d),()->{
   Map<String,Object> row;
   try{row=jdbc.queryForMap("SELECT status,setting_key,requested_by,version FROM medicuria_portal.setting_changes "+
    "WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",actor.cell(),actor.facility(),id);}
   catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
   if(((Number)row.get("version")).longValue()!=d.expectedVersion())throw new Problem("stale_version");
   if(!"PENDING".equals(row.get("status")))throw new Problem("change_not_pending");
   boolean alone=alone(actor,(String)row.get("setting_key"));
   if(!alone&&actor.id().equals(row.get("requested_by")))throw new Problem("independent_checker_required");
   close(actor,key,id,apply?"APPLIED":"REJECTED",d.reason(),d.expectedVersion(),alone);
   return new PortalStore.Reply(200,change(actor,id));
  });
 }
 /** May one person ask for this change and approve it? Inside a scoped transaction. */
 private boolean alone(Actor actor,String settingKey){return !TWO_PEOPLE.contains(settingKey)&&Boolean.FALSE.equals(store.setting(actor,SECOND_PERSON));}
 /** Writes the decision with its audit row. The database stamps the rule itself and does not read the value sent (V1573). */
 private void close(Actor actor,UUID key,UUID id,String status,String reason,long version,boolean alone){
  jdbc.update("UPDATE medicuria_portal.setting_changes SET status=?,decided_by=?,decision_reason=?,decided_at=clock_timestamp(),"+
   "single_person_allowed=?,version=version+1,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
   status,actor.id(),reason,alone,id,actor.cell(),actor.facility());
  store.event(actor,key,"setting",id,"APPLIED".equals(status)?"APPLY":"REJECT",version+1);
 }
 /** A change request as the screen shows it. */
 private Map<String,Object> change(Actor actor,UUID id){
  var r=jdbc.queryForMap("SELECT setting_key,value_json::text AS v,status,version FROM medicuria_portal.setting_changes "+
   "WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),id);
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("id",id.toString());out.put("key",r.get("setting_key"));out.put("value",store.decode((String)r.get("v")));
  out.put("status",r.get("status"));out.put("version",((Number)r.get("version")).longValue());
  return out;
 }

 /** The latest record of each installer step, in installer order; a step never recorded has state NOT_RECORDED. */
 public List<Map<String,Object>> steps(Actor actor){
  actor.require("m18:installer_record");
  return store.scoped(actor,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(String s:STEPS){
    Map<String,Object> row=new LinkedHashMap<>();row.put("stepCode",s);
    var last=jdbc.queryForList("SELECT id,value_text,state,recorded_by,created_at FROM medicuria_portal.installer_steps "+
     "WHERE cell_id=? AND facility_id=? AND step_code=? ORDER BY created_at DESC,id LIMIT 1",actor.cell(),actor.facility(),s);
    if(last.isEmpty()){row.put("state","NOT_RECORDED");row.put("value",null);}
    else{var l=last.get(0);row.put("id",String.valueOf(l.get("id")));row.put("state",l.get("state"));row.put("value",l.get("value_text"));
     row.put("recordedBy",String.valueOf(l.get("recorded_by")));row.put("recordedAt",String.valueOf(l.get("created_at")));}
    out.add(row);
   }
   return out;
  });
 }
 /** Records one step of the installation check list. Needs m18:installer_record. Each record is a new row; earlier ones stay. */
 public PortalStore.Reply recordStep(Actor actor,UUID key,StepRecord s){
  actor.require("m18:installer_record");
  if(s==null)throw new Problem("invalid_step");
  return store.command(actor,key,"RECORD_INSTALLER_STEP",s,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.installer_steps(id,cell_id,facility_id,step_code,value_text,state,recorded_by) "+
    "VALUES(?,?,?,?,?,?,?)",id,actor.cell(),actor.facility(),s.stepCode(),s.valueText(),s.state(),actor.id());
   store.event(actor,key,"installer",id,"RECORD_"+s.stepCode(),1);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("id",id.toString());out.put("stepCode",s.stepCode());out.put("state",s.state());out.put("version",1L);
   return new PortalStore.Reply(201,out);
  });
 }
}
