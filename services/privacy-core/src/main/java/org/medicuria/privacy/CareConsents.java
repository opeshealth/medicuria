package org.medicuria.privacy;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Component;
import static org.medicuria.privacy.Rules.*;

/**
 * Consent for care by the hospital's own team.
 *
 * <p>The person at the desk (or the nurse or doctor with the patient in front of them) records that the patient, or a relative, agrees. With the facility
 * setting AT_DESK (default) that consent is in force at once; with SECOND_PERSON it waits as a draft for the verify and activate steps of every other
 * directive. A refusal, or a consent taken back, stops care reads immediately and outranks the emergency period: only a later consent lifts it.
 *
 * <p>All of this closes the record only while the facility setting "required" is on. It is off by default (owner, 22 December 2026): consent is recorded
 * and shown, and care goes on whatever was recorded, so a doctor or nurse is never kept out for want of a consent.
 *
 * <p>While it is on, care without a consent is possible only under an open follow-up ("Not possible now", see {@link ConsentFollowups}) and only until its care_until.
 * With nothing recorded the answer is then no.
 */
@Component
public class CareConsents {
 /** The one purpose this class governs. The clinical service asks for exactly these three codes (its M32 policy file). */
 public static final String PURPOSE="CARE",RECIPIENT="CARE_TEAM",OPERATION="READ";
 static final String AT_DESK="AT_DESK",SECOND_PERSON="SECOND_PERSON";
 /** Who may record a consent for care: the narrow permission, or the one that creates any directive. */
 private static final Set<String> RECORDERS=Set.of("m32:care_consent_record","m32:directive_create");
 private static final Set<String> READERS=Set.of("m32:care_consent_record","m32:directive_create","m32:read");
 private static final Set<String> SETTING_READERS=Set.of("m32:care_consent_record","m32:directive_create","m32:read",Rules.SETTINGS);

 /**
  * decision GIVEN or REFUSED (a refusal also takes back a consent in force); givenBy PATIENT or RELATIVE. The name and relationship of the relative or
  * guardian, the language spoken and the notice shown are kept when they are known; they are never asked for before a patient can be registered.
  * subjectAgeYears: the patient's age when it is known. A consent for a child (setting guardianUnderAge) is taken from a named parent or guardian only.
  * Without an age the consent is kept and its activity record ends in _AGE_NOT_KNOWN.
  */
 public record Statement(UUID subjectRef,String decision,String givenBy,String giverName,String giverRelationship,String language,String noticeVersion,Integer subjectAgeYears){
  public Statement(UUID subjectRef,String decision,String givenBy,String giverName,String giverRelationship,String language,String noticeVersion){
   this(subjectRef,decision,givenBy,giverName,giverRelationship,language,noticeVersion,null);
  }
  public Statement{
   giverName=optional(giverName,160);giverRelationship=optional(giverRelationship,80);language=optional(language,8);noticeVersion=optional(noticeVersion,40);
   if(subjectRef==null)throw new Problem("invalid_subject");
   if(!Set.of("GIVEN","REFUSED").contains(Objects.toString(decision,"")))throw new Problem("invalid_decision");
   if(!Set.of("PATIENT","RELATIVE").contains(Objects.toString(givenBy,"")))throw new Problem("invalid_given_by");
   if(subjectAgeYears!=null&&(subjectAgeYears<0||subjectAgeYears>150))throw new Problem("invalid_age");
  }
 }
 private static String optional(String v,int max){
  if(v==null||v.isBlank())return null;
  String s=v.strip();
  if(s.length()>max||s.chars().anyMatch(c->c<32))throw new Problem("invalid_given_by");
  return s;
 }
 /** A change of the settings; a field left out keeps its value. caseDueDays: days to answer a patient's request (PrivacyStore.openCase, V011). guardianUnderAge: 0 never asks (V012). */
 public record Setting(String approval,Integer validDays,Integer emergencyHours,Boolean required,Integer caseDueDays,Integer guardianUnderAge){
  public Setting(String approval,Integer validDays,Integer emergencyHours,Boolean required,Integer caseDueDays){this(approval,validDays,emergencyHours,required,caseDueDays,null);}
  public Setting{
   if(guardianUnderAge!=null&&(guardianUnderAge<0||guardianUnderAge>25))throw new Problem("invalid_setting");
   if(approval==null&&validDays==null&&emergencyHours==null&&required==null&&caseDueDays==null&&guardianUnderAge==null)throw new Problem("invalid_setting");
   if(approval!=null&&!Set.of(AT_DESK,SECOND_PERSON).contains(approval))throw new Problem("invalid_setting");
   if(validDays!=null&&(validDays<1||validDays>3650))throw new Problem("invalid_setting");
   if(emergencyHours!=null&&(emergencyHours<1||emergencyHours>720))throw new Problem("invalid_setting");
   if(caseDueDays!=null&&(caseDueDays<1||caseDueDays>365))throw new Problem("invalid_setting");
  }
 }
 record InForce(boolean required,String approval,int validDays,int emergencyHours,int caseDueDays,int guardianUnderAge,long version,Object changedBy,Object changedAt){}

 private final PrivacyStore store;
 public CareConsents(PrivacyStore store){this.store=store;}

 private static void any(Actor actor,Set<String> permissions){
  if(Collections.disjoint(actor.permissions(),permissions))throw new Problem("permission_denied");
 }
 static boolean isCare(String purpose,String recipient,String operation){
  return PURPOSE.equals(purpose)&&RECIPIENT.equals(recipient)&&OPERATION.equals(operation);
 }
 /** One writer per patient at a time: a consent, a refusal and a follow-up never pass each other. */
 static void lock(PrivacyStore store,Actor actor,UUID subject){
  store.jdbc().queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,32))::text",
   "m32|consent-followup|"+actor.cell()+"|"+actor.facility()+"|"+subject);
 }
 /** The consent rules in force: the newest version the hospital saved, else the installation defaults. */
 static InForce inForce(PrivacyStore store,Actor actor){
  var rows=store.jdbc().queryForList("SELECT * FROM medicuria_privacy.care_consent_settings WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",
   actor.cell(),actor.facility());
  // The install defaults of the facility settings (registers/facility-settings.d/care-consent.json), the same the database assumes (V009 to V012).
  if(rows.isEmpty())return new InForce(false,AT_DESK,365,72,30,18,0,null,null);
  var r=rows.get(0);
  return new InForce(Boolean.TRUE.equals(r.get("required")),(String)r.get("approval_mode"),((Number)r.get("valid_days")).intValue(),((Number)r.get("emergency_hours")).intValue(),
   ((Number)r.get("case_due_days")).intValue(),((Number)r.get("guardian_under_age")).intValue(),
   ((Number)r.get("version")).longValue(),r.get("changed_by"),r.get("changed_at"));
 }
 /** The rules as the settings screen shows them, with where they come from and who changed them last. */
 private static Map<String,Object> view(InForce s){
  var out=new LinkedHashMap<String,Object>();
  out.put("required",s.required());out.put("approval",s.approval());out.put("validDays",s.validDays());out.put("emergencyHours",s.emergencyHours());out.put("caseDueDays",s.caseDueDays());out.put("guardianUnderAge",s.guardianUnderAge());out.put("version",s.version());
  out.put("source",s.version()==0?"INSTALL_DEFAULT":"FACILITY");
  out.put("changedBy",s.changedBy()==null?null:s.changedBy().toString());
  out.put("changedAt",s.changedAt()==null?null:((Timestamp)s.changedAt()).toInstant().toString());
  return out;
 }
 public Map<String,Object> setting(Actor actor){
  any(actor,SETTING_READERS);
  return store.scoped(actor,()->view(inForce(store,actor)));
 }
 /** A new version of the settings. Privacy officers (m32:case_review) and whoever changes the hospital's settings; audited like the follow-up setting. */
 public PrivacyStore.Reply saveSetting(Actor actor,UUID key,Setting change){
  actor.requireSetting("m32:case_review");
  if(change==null)throw new Problem("invalid_setting");
  return store.command(actor,key,"SET_CARE_CONSENT",change,()->{
   store.jdbc().queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,32))::text","m32|care-consent-setting|"+actor.cell()+"|"+actor.facility());
   var now=inForce(store,actor);long next=now.version()+1;
   store.jdbc().update("INSERT INTO medicuria_privacy.care_consent_settings(cell_id,facility_id,version,approval_mode,valid_days,emergency_hours,changed_by,required,case_due_days,guardian_under_age) VALUES(?,?,?,?,?,?,?,?,?,?)",
    actor.cell(),actor.facility(),next,change.approval()==null?now.approval():change.approval(),change.validDays()==null?now.validDays():change.validDays(),
    change.emergencyHours()==null?now.emergencyHours():change.emergencyHours(),actor.id(),
    change.required()==null?now.required():change.required(),change.caseDueDays()==null?now.caseDueDays():change.caseDueDays(),
    change.guardianUnderAge()==null?now.guardianUnderAge():change.guardianUnderAge());
   store.event(actor,key,"care_consent_setting",actor.facility(),"SET",next);
   return new PrivacyStore.Reply(200,view(inForce(store,actor)));
  });
 }

 /** Records what the patient or relative said. A consent already in force is returned unchanged (200), so a second click or a retry makes no second consent. */
 public PrivacyStore.Reply record(Actor actor,UUID key,Statement said){
  any(actor,RECORDERS);
  if(said==null)throw new Problem("invalid_subject");
  return store.command(actor,key,"RECORD_CARE_CONSENT",said,()->{
   UUID subject=said.subjectRef();
   lock(store,actor,subject);
   if("REFUSED".equals(said.decision())){
    UUID id=UUID.randomUUID();
    store.jdbc().update("INSERT INTO medicuria_privacy.care_consent_refusals(id,cell_id,facility_id,subject_ref,given_by,recorded_by,giver_name,giver_relationship,consent_language,notice_version) VALUES(?,?,?,?,?,?,?,?,?,?)",
     id,actor.cell(),actor.facility(),subject,said.givenBy(),actor.id(),said.giverName(),said.giverRelationship(),said.language(),said.noticeVersion());
    store.event(actor,key,"care_consent_refusal",id,"REFUSE",1);
    store.endCareConsents(actor,key,subject);
    return new PrivacyStore.Reply(201,state(store,actor,subject));
   }
   var s=inForce(store,actor);boolean atOnce=AT_DESK.equals(s.approval());
   var before=state(store,actor,subject);
   // A draft still waiting under SECOND_PERSON is the same consent; once the hospital works AT_DESK the desk's own record counts.
   if("RECORDED".equals(before.get("state"))||(!atOnce&&before.containsKey("waitingDirectiveId")))return new PrivacyStore.Reply(200,before);
   boolean child=said.subjectAgeYears()!=null&&said.subjectAgeYears()<s.guardianUnderAge();
   if(child&&(!"RELATIVE".equals(said.givenBy())||said.giverName()==null||said.giverRelationship()==null))throw new Problem("guardian_required");
   UUID id=UUID.randomUUID();
   store.jdbc().update("INSERT INTO medicuria_privacy.directives(id,cell_id,facility_id,subject_ref,purpose,recipient,operation,effective_at,expires_at,creator_id,"+
     "status,activated_by,approval_mode,given_by,giver_name,giver_relationship,consent_language,notice_version,guardian_needed) "+
     "SELECT ?::uuid,?::uuid,?::uuid,?::uuid,?,?,?,t,t+make_interval(days=>?),?::uuid,?,?::uuid,?,?,?,?,?,?,? FROM (SELECT clock_timestamp() AS t) moment",
    id,actor.cell(),actor.facility(),subject,PURPOSE,RECIPIENT,OPERATION,s.validDays(),actor.id(),atOnce?"ACTIVE":"DRAFT",atOnce?actor.id():null,s.approval(),said.givenBy(),
    said.giverName(),said.giverRelationship(),said.language(),said.noticeVersion(),child);
   // No age was sent and the hospital asks for a guardian: the consent is kept, and the activity record says that the rule could not be checked.
   boolean unchecked=said.subjectAgeYears()==null&&s.guardianUnderAge()>0&&!(said.giverName()!=null&&said.giverRelationship()!=null);
   store.event(actor,key,"directive",id,(atOnce?"RECORD_AT_DESK":"CREATE")+(unchecked?"_AGE_NOT_KNOWN":""),1);
   if(atOnce){
    store.supersedeCare(actor,key,id,subject);
    ConsentFollowups.closeOnConsentRecorded(store,actor,key,subject,id,true);
   }
   return new PrivacyStore.Reply(201,state(store,actor,subject));
  });
 }
 /** Whether the care team may read this patient's record now, and why. */
 public Map<String,Object> stateOf(Actor actor,UUID subject){
  any(actor,READERS);
  if(subject==null)throw new Problem("invalid_subject");
  return store.scoped(actor,()->{var out=state(store,actor,subject);out.put("mayRecord",!Collections.disjoint(actor.permissions(),RECORDERS));return out;});
 }

 /**
  * What was recorded, and whether care may go on. "required" says whether this hospital closes the record without a consent; when it does not, "allowed"
  * is always true and the state is information only.
  */
 static Map<String,Object> state(PrivacyStore store,Actor actor,UUID subject){
  var out=recorded(store,actor,subject);boolean required=inForce(store,actor).required();
  out.put("required",required);if(!required)out.put("allowed",true);
  // The patient asked that the record is used for care only: said to the care team, never a stop on care.
  var since=store.limitedSince(actor,subject);if(since!=null)out.put("useLimitedSince",since.toInstant().toString());
  return out;
 }
 /**
  * With consent required: RECORDED and EMERGENCY allow care; REFUSED, WAITING_APPROVAL, EMERGENCY_ENDED and NOT_RECORDED do not. Runs inside a scope.
  * A refusal or a withdrawal counts until a consent given after it: both times are compared with when the consent was given, not when it was approved.
  */
 private static Map<String,Object> recorded(PrivacyStore store,Actor actor,UUID subject){
  var jdbc=store.jdbc();
  var directives=jdbc.queryForList("SELECT * FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
   "AND purpose='CARE' AND recipient='CARE_TEAM' AND operation='READ' ORDER BY created_at DESC,id LIMIT 100",actor.cell(),actor.facility(),subject);
  Timestamp no=jdbc.queryForObject("SELECT greatest((SELECT max(recorded_at) FROM medicuria_privacy.care_consent_refusals WHERE cell_id=? AND facility_id=? AND subject_ref=?),"+
   "(SELECT max(revoked_at) FROM medicuria_privacy.directives WHERE cell_id=? AND facility_id=? AND subject_ref=? AND purpose='CARE' AND recipient='CARE_TEAM' AND operation='READ'))",
   Timestamp.class,actor.cell(),actor.facility(),subject,actor.cell(),actor.facility(),subject);
  Instant refused=no==null?null:no.toInstant();
  var out=new LinkedHashMap<String,Object>();
  out.put("subjectRef",subject.toString());
  Map<String,Object> valid=null,waiting=null;boolean lifted=false;
  for(var d:directives){
   if(refused!=null&&!((Timestamp)d.get("created_at")).toInstant().isAfter(refused))continue;
   if(Set.of("DRAFT","VERIFIED").contains((String)d.get("status"))){if(waiting==null)waiting=d;continue;}
   lifted=true;
   if(valid==null&&store.active(actor,d))valid=d;
  }
  if(valid!=null)return consent(out,"RECORDED",valid);
  if(waiting!=null)out.put("waitingDirectiveId",waiting.get("id").toString());
  if(refused!=null&&!lifted){out.put("state","REFUSED");out.put("allowed",false);out.put("recordedAt",refused.toString());return out;}
  var open=jdbc.queryForList("SELECT care_until,created_by,created_at,care_until>clock_timestamp() AS running FROM medicuria_privacy.consent_followups "+
   "WHERE cell_id=? AND facility_id=? AND subject_ref=? AND status='OPEN'",actor.cell(),actor.facility(),subject);
  if(!open.isEmpty()&&open.get(0).get("care_until")!=null){
   var f=open.get(0);boolean running=Boolean.TRUE.equals(f.get("running"));
   if(running||waiting==null){
    out.put("state",running?"EMERGENCY":"EMERGENCY_ENDED");out.put("allowed",running);
    out.put("recordedAt",((Timestamp)f.get("created_at")).toInstant().toString());out.put("recordedBy",f.get("created_by").toString());
    out.put("careUntil",((Timestamp)f.get("care_until")).toInstant().toString());
    return out;
   }
  }
  if(waiting!=null)return consent(out,"WAITING_APPROVAL",waiting);
  out.put("state","NOT_RECORDED");out.put("allowed",false);
  return out;
 }
 /** Adds the consent record to the answer. Only a recorded consent counts as allowed. */
 private static Map<String,Object> consent(Map<String,Object> out,String state,Map<String,Object> d){
  out.put("state",state);out.put("allowed","RECORDED".equals(state));out.put("directiveId",d.get("id").toString());
  out.put("givenBy",d.get("given_by"));out.put("recordedBy",d.get("creator_id").toString());
  out.put("recordedAt",((Timestamp)d.get("created_at")).toInstant().toString());out.put("expiresAt",((Timestamp)d.get("expires_at")).toInstant().toString());
  return out;
 }
}
