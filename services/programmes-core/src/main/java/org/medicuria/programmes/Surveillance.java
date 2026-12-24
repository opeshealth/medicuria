package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Shared surveillance kernel of the facility: approved conditions, signals, the one case and episode record of the hospital, notification through the
 * exchange outbox, and routine reports with an explicit zero. Malaria and every other programme read these records; none keeps its own case.
 * Every change is one transaction with its idempotency record, audit event and, when it leaves the hospital, its outbox event.
 */
@Service
public class Surveillance {
 static final String S="medicuria_programmes.";
 static final String CASE_DATASET="surveillance.case.revised.v1";
 private final Db db;private final Exchange exchange;private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_PROGRAMMES_FACILITY_ZONE when set, as in {@link Registers}. */
 public Surveillance(Db db,Exchange exchange){this(db,exchange,System.getenv().getOrDefault("MEDICURIA_PROGRAMMES_FACILITY_ZONE",""));}
 @org.springframework.beans.factory.annotation.Autowired
 public Surveillance(Db db,Exchange exchange,@org.springframework.beans.factory.annotation.Value("${medicuria.programmes.facility-zone:}") String facilityZone){
  this.db=db;this.exchange=exchange;this.zones=FacilityZones.programmes(facilityZone);}

 private static long version(Map<String,Object> r){return ((Number)r.get("version")).longValue();}
 private static int integer(Map<String,Object> r,String k){return ((Number)r.get(k)).intValue();}
 private static void at(Map<String,Object> row,Long expected){if(expected==null||version(row)!=expected)throw new Violation("stale_version");}
 private static List<String> refs(List<String> v,String field,int max){
  if(v==null||v.isEmpty()||v.size()>max)throw new Violation("invalid_field",List.of(field));
  var out=new ArrayList<>(new LinkedHashSet<>(v));
  out.forEach(x->code(x,field));
  return out;
 }
 private static String[] array(Collection<String> v){return v.toArray(String[]::new);}
 private static String optional(String v,String field){return v==null||v.isBlank()?null:code(v,field);}
 /** The active definition of a condition; refused when the hospital has not approved it. */
 private Map<String,Object> condition(String code){
  var l=db.rows("SELECT * FROM "+S+"sur_conditions WHERE code=? AND status='ACTIVE'",code(code,"condition"));
  if(l.isEmpty())throw new Violation("condition_not_approved",List.of(code));
  return l.getFirst();
 }

 // ================================================================== approved conditions (SUR-F-P03 configuration)
 public record ConditionRequest(String code,String labelEn,String labelFr,String definitionVersion,List<String> classifications,Integer notifyWithinHours,List<String> programmes,String approvalRef,String reason){}
 public record Decision(Long expectedVersion,Boolean approve,String reason){}
 public Map<String,Object> conditions(Actor a){
  a.require(Perm.SURVEILLANCE_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM "+S+"sur_conditions ORDER BY code,revision DESC LIMIT 400")));
 }
 /** Proposes a new revision of a condition with its time limit for notification. The diagnosis codes of the last revision are kept. */
 public Reply proposeCondition(Actor a,UUID cmd,ConditionRequest q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  code(q.code(),"code");text(q.labelEn(),"labelEn",2,160);text(q.labelFr(),"labelFr",2,160);code(q.definitionVersion(),"definitionVersion");code(q.approvalRef(),"approvalRef");
  var classes=refs(q.classifications(),"classifications",12);
  if(q.notifyWithinHours()==null||q.notifyWithinHours()<1||q.notifyWithinHours()>720)throw new Violation("invalid_field",List.of("notifyWithinHours"));
  var programmes=q.programmes()==null?List.<String>of():refs(q.programmes(),"programmes",10);
  String why=reason(q.reason());
  return db.command(a,cmd,"SUR_CONDITION",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,50))::text",a.facility()+"|"+q.code());
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"sur_conditions WHERE code=?",Integer.class,q.code());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,programmes,approval_ref,created_by,reason,icd_prefixes) "+
    "VALUES(?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,coalesce((SELECT icd_prefixes FROM "+S+"sur_conditions WHERE code=? ORDER BY revision DESC LIMIT 1),'{}'))",id,a.cell(),a.facility(),q.code(),rev,q.labelEn().strip(),q.labelFr().strip(),q.definitionVersion(),array(classes),q.notifyWithinHours(),array(programmes),q.approvalRef(),a.id(),why,q.code());
   db.audit(a,cmd,"SUR_CONDITION",id,"DRAFTED",null,"DRAFT",1,m("code",q.code(),"revision",rev));
   return new Reply(201,db.one("SELECT * FROM "+S+"sur_conditions WHERE id=?",id));
  });
 }
 /** The drafter of the conditions the product ships (V106): the decision on them belongs to a person of the hospital. */
 static final UUID SHIPPED=UUID.fromString("00000000-0000-4000-8000-000000000106");
 static final List<String> SHIPPED_CLASSES=List.of("suspected","confirmed","discarded");
 /** Adds the shipped notifiable diseases as drafts. A condition the hospital already has, in any state, is left as it is. */
 public Reply loadCatalogue(Actor a,UUID cmd){
  if(!a.has(Perm.SURVEILLANCE_COMMAND)&&!a.has(Perm.SURVEILLANCE_APPROVE))throw new Violation("permission_denied");
  return db.command(a,cmd,"SUR_CONDITION_CATALOGUE",m("source","catalogue"),()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,50))::text",a.facility()+"|catalogue");
   int added=0;
   for(var x:db.rows("SELECT * FROM "+S+"sur_condition_catalogue k WHERE NOT EXISTS(SELECT 1 FROM "+S+"sur_conditions c WHERE c.code=k.code) ORDER BY k.code")){
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,icd_prefixes,approval_ref,created_by,reason) "+
     "SELECT ?,?,?,code,1,'DRAFT',label_en,label_fr,source,?,notify_within_hours,icd_prefixes,source,?,'Shipped list of notifiable diseases' FROM "+S+"sur_condition_catalogue WHERE code=?",
     id,a.cell(),a.facility(),array(SHIPPED_CLASSES),SHIPPED,x.get("code"));
    db.audit(a,cmd,"SUR_CONDITION",id,"DRAFTED",null,"DRAFT",1,m("code",x.get("code"),"revision",1));added++;
   }
   return new Reply(200,m("added",added));
  });
 }
 /** A second person activates the condition; the revision in force retires in the same transaction. */
 public Reply decideCondition(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.SURVEILLANCE_APPROVE);
  String why=reason(d.reason());boolean yes=need(d.approve(),"approve");
  return db.command(a,cmd,"SUR_CONDITION_DECISION|"+id,d,()->{
   var r=db.one("SELECT * FROM "+S+"sur_conditions WHERE id=? FOR UPDATE",id);
   at(r,d.expectedVersion());
   if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   if(yes)for(var old:db.rows("SELECT id,version FROM "+S+"sur_conditions WHERE code=? AND status='ACTIVE' FOR UPDATE",r.get("code"))){
    db.jdbc.update("UPDATE "+S+"sur_conditions SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,"SUR_CONDITION",(UUID)old.get("id"),"RETIRED","ACTIVE","RETIRED",version(old)+1,m("by",id.toString()));
   }
   db.jdbc.update("UPDATE "+S+"sur_conditions SET status=?,approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",yes?"ACTIVE":"REJECTED",a.id(),id);
   db.audit(a,cmd,"SUR_CONDITION",id,yes?"ACTIVATED":"REJECTED","DRAFT",yes?"ACTIVE":"REJECTED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"sur_conditions WHERE id=?",id));
  });
 }

 // ================================================================== SUR-F-P02 signals
 public record SignalRequest(String sourceRef,Integer sourceVersion,String condition,String ruleRef,UUID patient,UUID encounter,Instant observedAt,String signalType,List<String> evidence,Boolean synthetic){}
 public record Review(Long expectedVersion,String decision,String reason){}
 /**
  * The surveillance signals, newest first, page by page. The confirmation of a line of the signal register (caseFrom) is left out: that line is already in the
  * register, and the case shows both.
  */
 private static final String LISTED=" AND source_ref NOT LIKE 'SIGNAL:%' ";
 public Map<String,Object> signals(Actor a,String status,int page,int size){
  a.require(Perm.SURVEILLANCE_READ);
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  return db.scoped(a,()->db.pageOf(db.rows("SELECT * FROM "+S+"sur_signals WHERE (?::text IS NULL OR status=?)"+LISTED+"ORDER BY observed_at DESC,id LIMIT ? OFFSET ?",status,status,size,(long)page*size),page,size,
   db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_signals WHERE (?::text IS NULL OR status=?)"+LISTED,Long.class,status,status)));
 }
 /**
  * A diagnosis or laboratory signal needs the reference of an approved rule and an approved condition; an event or a manual signal needs only the condition.
  * The same source version is accepted once, so a feed that repeats itself never adds a case.
  */
 public Reply raiseSignal(Actor a,UUID cmd,SignalRequest q){
  if(!a.has(Perm.SURVEILLANCE_SIGNAL)&&!a.has(Perm.SURVEILLANCE_COMMAND))throw new Violation("permission_denied");
  code(q.sourceRef(),"sourceRef");code(q.condition(),"condition");oneOf(q.signalType(),"signalType","DIAGNOSIS","LAB","EVENT","MANUAL");
  if(q.sourceVersion()==null||q.sourceVersion()<1)throw new Violation("invalid_field",List.of("sourceVersion"));
  need(q.observedAt(),"observedAt");need(q.synthetic(),"synthetic");
  boolean automatic=Set.of("DIAGNOSIS","LAB").contains(q.signalType());
  if(automatic&&q.ruleRef()==null)throw new Violation("rule_not_approved");
  String rule=optional(q.ruleRef(),"ruleRef");
  var evidence=refs(q.evidence(),"evidence",20);
  if(q.encounter()!=null&&q.patient()==null)throw new Violation("invalid_field",List.of("patient"));
  return db.command(a,cmd,"SUR_SIGNAL",q,()->{
   var c=condition(q.condition());
   if(q.observedAt().isAfter(db.clock.instant().plusSeconds(300)))throw new Violation("invalid_field",List.of("observedAt"));
   var same=db.rows("SELECT * FROM "+S+"sur_signals WHERE source_ref=? AND source_version=? AND condition_code=?",q.sourceRef(),q.sourceVersion(),q.condition());
   if(!same.isEmpty())return new Reply(200,same.getFirst());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"sur_signals(id,cell_id,facility_id,source_ref,source_version,condition_code,rule_ref,patient_ref,encounter_ref,observed_at,signal_type,evidence_refs,synthetic,status,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'OPEN',?)",id,a.cell(),a.facility(),q.sourceRef(),q.sourceVersion(),c.get("code"),rule,q.patient(),q.encounter(),Timestamp.from(q.observedAt()),q.signalType(),array(evidence),q.synthetic(),a.id());
   db.audit(a,cmd,"SUR_SIGNAL",id,"RAISED",null,"OPEN",1,m("condition",c.get("code"),"type",q.signalType()));
   return new Reply(201,db.one("SELECT * FROM "+S+"sur_signals WHERE id=?",id));
  });
 }
 /** ACCEPT routes the signal to the open episode of the same patient and condition, or opens one; DISMISS keeps the signal with its reason. */
 public Reply reviewSignal(Actor a,UUID cmd,UUID id,Review q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  oneOf(q.decision(),"decision","ACCEPT","DISMISS");String why=reason(q.reason());
  return db.command(a,cmd,"SUR_SIGNAL_REVIEW|"+id,q,()->{
   var s=db.one("SELECT * FROM "+S+"sur_signals WHERE id=? FOR UPDATE",id);
   at(s,q.expectedVersion());
   if(!"OPEN".equals(s.get("status")))throw new Violation("invalid_transition");
   UUID caseId=null;
   if("ACCEPT".equals(q.decision())){
    var c=condition((String)s.get("conditionCode"));
    caseId=joinOrOpen(a,cmd,c,s,why);
   }
   db.jdbc.update("UPDATE "+S+"sur_signals SET status=?,case_id=?,review_reason=?,reviewed_by=?,reviewed_at=clock_timestamp(),version=version+1 WHERE id=?",
    "ACCEPT".equals(q.decision())?"ROUTED":"DISMISSED",caseId,why,a.id(),id);
   db.audit(a,cmd,"SUR_SIGNAL",id,"ACCEPT".equals(q.decision())?"ROUTED":"DISMISSED","OPEN","ACCEPT".equals(q.decision())?"ROUTED":"DISMISSED",version(s)+1,m("case",caseId==null?null:caseId.toString()));
   return new Reply(200,db.one("SELECT * FROM "+S+"sur_signals WHERE id=?",id));
  });
 }
 /**
  * Makes the case of a line that a person confirmed on the signal list or the laboratory review, inside that person's own transaction. The confirmation is
  * kept as a routed signal named after the line, so the same line never makes a second case and the case shows where it came from.
  */
 UUID caseFrom(Actor a,UUID cmd,String sourceRef,String conditionCode,UUID patient,Instant observedAt,String why){
  a.require(Perm.SURVEILLANCE_COMMAND);
  code(sourceRef,"sourceRef");
  var before=db.rows("SELECT case_id FROM "+S+"sur_signals WHERE source_ref=? AND status='ROUTED'",sourceRef);
  if(!before.isEmpty())return (UUID)before.getFirst().get("caseId");
  if(conditionCode==null||conditionCode.isBlank())throw new Violation("invalid_field",List.of("condition"));
  var c=condition(conditionCode);UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO "+S+"sur_signals(id,cell_id,facility_id,source_ref,source_version,condition_code,patient_ref,observed_at,signal_type,evidence_refs,synthetic,status,created_by) "+
   "VALUES(?,?,?,?,1,?,?,?,'MANUAL',?,false,'OPEN',?)",id,a.cell(),a.facility(),sourceRef,c.get("code"),patient,Timestamp.from(observedAt),array(List.of(sourceRef)),a.id());
  db.audit(a,cmd,"SUR_SIGNAL",id,"RAISED",null,"OPEN",1,m("condition",c.get("code"),"type","MANUAL"));
  UUID caseId=joinOrOpen(a,cmd,c,db.one("SELECT * FROM "+S+"sur_signals WHERE id=?",id),why);
  db.jdbc.update("UPDATE "+S+"sur_signals SET status='ROUTED',case_id=?,review_reason=?,reviewed_by=?,reviewed_at=clock_timestamp(),version=version+1 WHERE id=?",caseId,why,a.id(),id);
  db.audit(a,cmd,"SUR_SIGNAL",id,"ROUTED","OPEN","ROUTED",2,m("case",caseId.toString()));
  return caseId;
 }
 /** Adds the signal to the patient's open case of this condition, or opens a new case. The lock keeps two signals from opening two cases. */
 @SuppressWarnings("unchecked")
 private UUID joinOrOpen(Actor a,UUID cmd,Map<String,Object> c,Map<String,Object> s,String why){
  UUID patient=(UUID)s.get("patientRef");
  if(patient!=null){
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,51))::text",a.facility()+"|"+c.get("code")+"|"+patient);
   var open=db.rows("SELECT * FROM "+S+"sur_cases WHERE condition_code=? AND patient_ref=? AND state NOT IN('discarded','retracted') FOR UPDATE",c.get("code"),patient);
   if(!open.isEmpty()){
    var k=open.getFirst();UUID caseId=(UUID)k.get("id");
    revision(a,k,"JOINED",(String)k.get("state"),(String)k.get("classification"),(List<String>)s.get("evidenceRefs"),why,null,null);
    return caseId;
   }
  }
  UUID caseId=UUID.randomUUID();
  db.jdbc.update("INSERT INTO "+S+"sur_cases(id,cell_id,facility_id,condition_code,episode_ref,patient_ref,synthetic,state,definition_version,first_observed_at,created_by) VALUES(?,?,?,?,?,?,?,'under_review',?,?,?)",
   caseId,a.cell(),a.facility(),c.get("code"),"EP-"+caseId,patient,s.get("synthetic"),c.get("definitionVersion"),Timestamp.from(Instant.parse((String)s.get("observedAt"))),a.id());
  db.jdbc.update("INSERT INTO "+S+"sur_case_revisions(cell_id,facility_id,case_id,revision,action,state,evidence_refs,reason,actor_id) VALUES(?,?,?,1,'OPENED','under_review',?,?,?)",
   a.cell(),a.facility(),caseId,array((List<String>)s.get("evidenceRefs")),why,a.id());
  db.audit(a,cmd,"SUR_CASE",caseId,"OPENED",null,"under_review",1,m("condition",c.get("code")));
  return caseId;
 }
 /** Adds a line to the history of a case. Joining a signal and notifying do not raise the revision number. */
 @SuppressWarnings("unchecked")
 private void revision(Actor a,Map<String,Object> k,String action,String state,String classification,List<String> evidence,String why,UUID event,String fallback){
  int rev=integer(k,"revision")+("JOINED".equals(action)||"NOTIFIED".equals(action)?0:1);
  db.jdbc.update("INSERT INTO "+S+"sur_case_revisions(cell_id,facility_id,case_id,revision,action,state,classification,evidence_refs,reason,event_id,fallback_ref,actor_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),k.get("id"),rev,action,state,classification,array(evidence==null?List.of():evidence),why,event,fallback,a.id());
 }

 // ================================================================== SUR-F-P04 case list and correction
 public record CaseRevision(Long expectedVersion,String action,String classification,LocalDate onsetDate,String residenceArea,String exposureArea,List<String> evidence,String reason){}
 /** One page of cases. A case is overdue when it was not notified in time and is neither under review, discarded nor retracted. */
 public Map<String,Object> cases(Actor a,String condition,String state,String programme,int page,int size){
  a.require(Perm.SURVEILLANCE_READ);
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  String where="WHERE (?::text IS NULL OR c.condition_code=?) AND (?::text IS NULL OR c.state=?) AND (?::text IS NULL OR EXISTS(SELECT 1 FROM "+S+"sur_conditions d WHERE d.code=c.condition_code AND d.status='ACTIVE' AND ?=ANY(d.programmes))) ";
  Object[] w={condition,condition,state,state,programme,programme};
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>(Arrays.asList(w));args.add(size);args.add((long)page*size);
   var rows=db.rows("SELECT c.*,d.notify_within_hours,c.first_observed_at+make_interval(hours=>d.notify_within_hours) AS notify_due_at,"+
    "(SELECT o.state FROM "+S+"outbox_messages o WHERE o.event_id=c.last_event_id) AS notification_state FROM "+S+"sur_cases c LEFT JOIN "+S+"sur_conditions d ON d.code=c.condition_code AND d.status='ACTIVE' "+
    where+"ORDER BY c.first_observed_at DESC,c.id LIMIT ? OFFSET ?",args.toArray());
   Instant now=db.clock.instant();
   for(var r:rows)r.put("notificationOverdue",r.get("notifyDueAt")!=null&&r.get("notifiedRevision")==null&&!List.of("discarded","retracted","under_review").contains(r.get("state"))&&now.isAfter(Instant.parse((String)r.get("notifyDueAt"))));
   return db.pageOf(rows,page,size,db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_cases c "+where,Long.class,w));
  });
 }
 /** One case with all its revisions and the signals it was made from. */
 public Map<String,Object> caseDetail(Actor a,UUID id){
  a.require(Perm.SURVEILLANCE_READ);
  return db.scoped(a,()->{
   var c=db.one("SELECT * FROM "+S+"sur_cases WHERE id=?",id);
   c.put("history",db.rows("SELECT case_id,revision,action,state,classification,evidence_refs,reason,event_id,fallback_ref,actor_id,recorded_at FROM "+S+"sur_case_revisions WHERE case_id=? ORDER BY recorded_at,revision",id));
   c.put("signals",db.rows("SELECT id,source_ref,source_version,signal_type,observed_at,status FROM "+S+"sur_signals WHERE case_id=? ORDER BY observed_at",id));
   return c;
  });
 }
 /**
  * CLASSIFY sets an allowed classification of the approved condition, CORRECT changes onset or areas, RETRACT withdraws the case, REOPEN puts it back under
  * review after new evidence. History is never edited. When the case was already notified, the correction or retraction is notified at once in the same transaction.
  */
 @SuppressWarnings("unchecked")
 public Reply reviseCase(Actor a,UUID cmd,UUID id,CaseRevision q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  oneOf(q.action(),"action","CLASSIFY","CORRECT","RETRACT","REOPEN");String why=reason(q.reason());
  // The hospital's day, read before the transaction: against the UTC day today's date was refused in the first hour after midnight.
  LocalDate today=LocalDate.ofInstant(db.clock.instant(),zones.readOrUtc(a.cell(),a.facility()));
  return db.command(a,cmd,"SUR_CASE_REVISE|"+id,q,()->{
   var k=db.one("SELECT * FROM "+S+"sur_cases WHERE id=? FOR UPDATE",id);
   at(k,q.expectedVersion());
   String from=(String)k.get("state");
   if("retracted".equals(from))throw new Violation("invalid_transition");
   var c=condition((String)k.get("conditionCode"));
   String state=from,classification=(String)k.get("classification");
   switch(q.action()){
    case "CLASSIFY"->{
     if(!((List<String>)c.get("classifications")).contains(code(q.classification(),"classification")))throw new Violation("unknown_code",List.of("classification"));
     classification=q.classification();state=engineState(classification);
    }
    case "CORRECT"->{if(q.onsetDate()==null&&q.residenceArea()==null&&q.exposureArea()==null)throw new Violation("invalid_field",List.of("onsetDate"));if("under_review".equals(from))throw new Violation("invalid_transition");}
    case "RETRACT"->state="retracted";
    default->{if("under_review".equals(from))throw new Violation("invalid_transition");state="under_review";classification=null;}
   }
   if(q.onsetDate()!=null&&q.onsetDate().isAfter(today))throw new Violation("invalid_field",List.of("onsetDate"));
   db.jdbc.update("UPDATE "+S+"sur_cases SET state=?,classification=?,onset_date=coalesce(?,onset_date),residence_area=coalesce(?,residence_area),exposure_area=coalesce(?,exposure_area),"+
    "revision=revision+1,updated_at=clock_timestamp(),version=version+1 WHERE id=?",state,classification,q.onsetDate(),optional(q.residenceArea(),"residenceArea"),optional(q.exposureArea(),"exposureArea"),id);
   var now=db.one("SELECT * FROM "+S+"sur_cases WHERE id=?",id);
   String action=switch(q.action()){case "CLASSIFY"->"CLASSIFIED";case "CORRECT"->"CORRECTED";case "RETRACT"->"RETRACTED";default->"REOPENED";};
   revision(a,k,action,state,classification,q.evidence()==null?List.of():refs(q.evidence(),"evidence",20),why,null,null);
   db.audit(a,cmd,"SUR_CASE",id,action,from,state,version(k)+1,m("revision",now.get("revision")));
   if(k.get("notifiedRevision")!=null&&!"REOPEN".equals(q.action()))notifyNow(a,cmd,now,c,(String)k.get("reportingArea"),"RETRACT".equals(q.action())?"retract":"correct",why,null);
   return new Reply(200,db.one("SELECT * FROM "+S+"sur_cases WHERE id=?",id));
  });
 }
 /** Engineering label of a classification code. The national meaning stays in the approved pack: only these words decide the engine state. */
 static String engineState(String classification){
  String c=classification.toLowerCase(Locale.ROOT);
  if(c.contains("discard")||c.contains("not_a_case")||c.contains("excluded"))return "discarded";
  if(c.contains("confirm"))return "confirmed";
  if(c.contains("indeterm")||c.contains("unknown"))return "indeterminate";
  return "suspected";
 }

 // ================================================================== SUR-F-P03 notification
 public record Notify(Long expectedVersion,String reportingArea,String fallbackRef,String reason){}
 /**
  * Sends the minimum case dataset through the exchange outbox in the same transaction. With no connection the message waits; when legal reporting cannot wait,
  * the officer records the approved fallback (for example a telephone report) as its reference. No chart travels.
  */
 public Reply notifyCase(Actor a,UUID cmd,UUID id,Notify q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  code(q.reportingArea(),"reportingArea");String why=reason(q.reason());String fallback=optional(q.fallbackRef(),"fallbackRef");
  return db.command(a,cmd,"SUR_NOTIFY|"+id,q,()->{
   var k=db.one("SELECT * FROM "+S+"sur_cases WHERE id=? FOR UPDATE",id);
   at(k,q.expectedVersion());
   if(List.of("under_review","retracted").contains(k.get("state")))throw new Violation("classification_required");
   if(k.get("notifiedRevision")!=null&&integer(k,"notifiedRevision")==integer(k,"revision"))throw new Violation("already_notified");
   var c=condition((String)k.get("conditionCode"));
   UUID event=notifyNow(a,cmd,k,c,q.reportingArea(),k.get("lastEventId")==null?"upsert":"correct",why,fallback);
   return new Reply(200,m("case",db.one("SELECT * FROM "+S+"sur_cases WHERE id=?",id),"eventId",event.toString()));
  });
 }
 @SuppressWarnings("unchecked")
 private UUID notifyNow(Actor a,UUID cmd,Map<String,Object> k,Map<String,Object> c,String area,String operation,String why,String fallback){return notifyNow(a,cmd,k,c,area,operation,why,fallback,Map.of());}
 /** Puts the notification of a case into the outbox. A second one names the message it replaces. */
 @SuppressWarnings("unchecked")
 private UUID notifyNow(Actor a,UUID cmd,Map<String,Object> k,Map<String,Object> c,String area,String operation,String why,String fallback,Map<String,Object> attribution){
  if(area==null)throw new Violation("invalid_field",List.of("reportingArea"));
  UUID id=(UUID)k.get("id"),event=UUID.randomUUID(),previous=(UUID)k.get("lastEventId");
  var evidence=db.jdbc.queryForList("SELECT DISTINCT unnest(evidence_refs) FROM "+S+"sur_case_revisions WHERE case_id=? ORDER BY 1",String.class,id);
  Map<String,Object> p=new TreeMap<>();
  p.put("case_ref",id.toString());p.put("episode_ref",k.get("episodeRef"));p.put("classification","retract".equals(operation)?"retracted":k.get("classification"));
  p.put("condition_code",k.get("conditionCode"));p.put("definition_version",c.get("definitionVersion"));p.put("evidence_refs",evidence.isEmpty()?List.of("none"):evidence);
  p.put("onset_at",k.get("onsetDate")==null?"unknown":k.get("onsetDate"));p.put("reporting_area",area);
  if(k.get("residenceArea")!=null)p.put("residence_area",k.get("residenceArea"));
  if(k.get("exposureArea")!=null)p.put("exposure_area",k.get("exposureArea"));
  if(previous!=null)p.put("supersedes",previous.toString());
  p.putAll(attribution);
  int aggregateVersion=db.jdbc.queryForObject("SELECT count(*)::int+1 FROM "+S+"sur_case_revisions WHERE case_id=? AND action='NOTIFIED'",Integer.class,id);
  Instant now=db.clock.instant();
  exchange.enqueue(a,cmd,new Exchange.Event(event,CASE_DATASET,"1.0.0","SUR",id.toString(),"surveillance_case",id.toString(),aggregateVersion,previous,
   previous==null?"upsert":operation,Instant.parse((String)k.get("firstObservedAt")),now,id,null,(Boolean)k.get("synthetic"),(UUID)k.get("patientRef"),null,null,p));
  db.jdbc.update("UPDATE "+S+"sur_cases SET notified_revision=revision,last_event_id=?,reporting_area=?,updated_at=clock_timestamp(),version=version+1 WHERE id=?",event,area,id);
  revision(a,db.one("SELECT * FROM "+S+"sur_cases WHERE id=?",id),"NOTIFIED",(String)k.get("state"),(String)k.get("classification"),List.of(),why,event,fallback);
  db.audit(a,cmd,"SUR_CASE",id,"NOTIFIED",(String)k.get("state"),(String)k.get("state"),version(k)+1,m("event",event.toString(),"operation",previous==null?"upsert":operation,"fallback",fallback!=null));
  return event;
 }

 /**
  * A reviewed outcome attribution (MAL-F-P09) of a case that was already notified travels as a correction of the same case, with the previous and the
  * new attribution. Call inside the scoped transaction of the review. Returns null when the case was never notified: nothing leaves then.
  */
 UUID notifyAttribution(Actor a,UUID cmd,UUID caseId,String previous,String now,String why){
  var k=db.one("SELECT * FROM "+S+"sur_cases WHERE id=? FOR UPDATE",caseId);
  if(k.get("notifiedRevision")==null||"retracted".equals(k.get("state")))return null;
  var c=condition((String)k.get("conditionCode"));
  return notifyNow(a,cmd,k,c,(String)k.get("reportingArea"),"correct",why,null,m("previous_attribution",previous,"new_attribution",now));
 }

 // ================================================================== SUR-F-P10 routine report, explicit zero and missing
 public record RosterRequest(String reportCode,String orgUnit,LocalDate periodStart,LocalDate periodEnd,Instant dueAt,List<String> conditions,UUID routeId,String reason){}
 public record DraftRequest(UUID rosterId,Boolean zeroAttestation,String reason){}
 public record ReportDecision(Long expectedVersion,Boolean approve,String approvalRef,String reason){}
 /** Programme views (for example MAL) see the reports that count at least one condition approved for that programme. */
 public Map<String,Object> reports(Actor a,String programme){
  a.require(Perm.SURVEILLANCE_READ);
  if(programme!=null)code(programme,"programme");
  return db.scoped(a,()->{
   var roster=db.rows("SELECT * FROM "+S+"sur_report_roster r WHERE ?::text IS NULL OR EXISTS(SELECT 1 FROM "+S+"sur_conditions d WHERE d.status='ACTIVE' AND d.code=ANY(r.conditions) AND ?=ANY(d.programmes)) "+
    "ORDER BY period_start DESC,report_code LIMIT 200",programme,programme);
   Instant now=db.clock.instant();
   for(var r:roster){
    var revs=db.rows("SELECT * FROM "+S+"sur_report_revisions WHERE roster_id=? ORDER BY revision DESC",r.get("id"));
    var submitted=revs.stream().filter(x->"SUBMITTED".equals(x.get("status"))).findFirst();
    r.put("revisions",revs);
    r.put("reportState",submitted.isPresent()?"SUBMITTED":now.isAfter(Instant.parse((String)r.get("dueAt")))?"MISSING":"DUE");
    // A case change after the submitted snapshot makes the report stale: the correction must reach the aggregate as a new revision.
    r.put("stale",submitted.isPresent()&&!submitted.get().get("watermark").equals(watermark(r)));
   }
   return m("items",roster);
  });
 }
 /** The end of the hospital's weekly report day (setting surveillance_weekly_report_day) that first comes on or after the end of the week. */
 static Instant weeklyDueAt(LocalDate periodEnd,int isoDay,ZoneId zone){
  return periodEnd.with(TemporalAdjusters.nextOrSame(DayOfWeek.of(isoDay))).plusDays(1).atStartOfDay(zone).toInstant();
 }
 /** Without a due time a weekly report takes the hospital's report day; any other period must name its own. */
 public Reply addRoster(Actor a,UUID cmd,RosterRequest q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  code(q.reportCode(),"reportCode");code(q.orgUnit(),"orgUnit");
  boolean weekly=q.periodStart()!=null&&q.periodStart().plusDays(7).equals(q.periodEnd());
  if(!weekly)need(q.dueAt(),"dueAt");
  ZoneId zone=q.dueAt()!=null?null:zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("invalid_field",List.of("dueAt")));
  if(!need(q.periodEnd(),"periodEnd").isAfter(need(q.periodStart(),"periodStart"))||q.periodStart().plusDays(366).isBefore(q.periodEnd()))throw new Violation("invalid_field",List.of("periodEnd"));
  var conditions=refs(q.conditions(),"conditions",60);String why=reason(q.reason());
  return db.command(a,cmd,"SUR_ROSTER",q,()->{
   for(String c:conditions)condition(c);
   if(q.routeId()!=null){
    var r=db.one("SELECT * FROM "+S+"report_routes WHERE id=?",q.routeId());
    if(!"ACTIVE".equals(r.get("status"))||!q.orgUnit().equals(r.get("orgUnit")))throw new Violation("report_route_required");
   }
   if(!db.rows("SELECT id FROM "+S+"sur_report_roster WHERE report_code=? AND org_unit=? AND period_start=?",q.reportCode(),q.orgUnit(),q.periodStart()).isEmpty())throw new Violation("roster_exists");
   Instant dueAt=q.dueAt()!=null?q.dueAt():weeklyDueAt(q.periodEnd(),FacilitySettings.current(db).get("surveillance_weekly_report_day").intValue(),zone);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"sur_report_roster(id,cell_id,facility_id,report_code,org_unit,period_start,period_end,due_at,conditions,route_id,created_by,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),q.reportCode(),q.orgUnit(),q.periodStart(),q.periodEnd(),Timestamp.from(dueAt),array(conditions),q.routeId(),a.id(),why);
   db.audit(a,cmd,"SUR_ROSTER",id,"EXPECTED",null,"DUE",1,m("report",q.reportCode(),"period",q.periodStart().toString()));
   return new Reply(201,db.one("SELECT * FROM "+S+"sur_report_roster WHERE id=?",id));
  });
 }
 /** Count and newest change of the cases in a report. Another value later means that the source has changed. */
 @SuppressWarnings("unchecked")
 private String watermark(Map<String,Object> roster){
  return db.jdbc.queryForObject("SELECT 'cases:'||count(*)||':'||coalesce(max(v.recorded_at)::text,'none') FROM "+S+"sur_case_revisions v JOIN "+S+"sur_cases c ON c.id=v.case_id "+
   "WHERE c.condition_code=ANY(?) AND c.first_observed_at>=?::date AND c.first_observed_at<?::date",String.class,array((List<String>)roster.get("conditions")),roster.get("periodStart"),roster.get("periodEnd"));
 }
 /**
  * Counts every case of the period by condition and classification. The report is COMPLETE only when no signal of the period waits for review, no case waits
  * for classification and every listed condition is still approved; an explicit zero is possible only then and only when the person attests it.
  * A complete period without a case needs that attestation unless the hospital switched surveillance_zero_report_required off.
  */
 @SuppressWarnings("unchecked")
 public Reply draftReport(Actor a,UUID cmd,DraftRequest q){
  a.require(Perm.SURVEILLANCE_COMMAND);
  need(q.rosterId(),"rosterId");String why=reason(q.reason());
  return db.command(a,cmd,"SUR_REPORT_DRAFT",q,()->{
   var r=db.one("SELECT * FROM "+S+"sur_report_roster WHERE id=? FOR UPDATE",q.rosterId());
   if(!db.rows("SELECT id FROM "+S+"sur_report_revisions WHERE roster_id=? AND status='DRAFT'",q.rosterId()).isEmpty())throw new Violation("draft_exists");
   List<String> conditions=(List<String>)r.get("conditions");List<String> gaps=new ArrayList<>();
   for(String c:conditions)if(db.rows("SELECT id FROM "+S+"sur_conditions WHERE code=? AND status='ACTIVE'",c).isEmpty())gaps.add("condition_not_approved:"+c);
   Object[] period={array(conditions),r.get("periodStart"),r.get("periodEnd")};
   long open=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_signals WHERE status='OPEN' AND condition_code=ANY(?) AND observed_at>=?::date AND observed_at<?::date",Long.class,period);
   long review=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"sur_cases WHERE state='under_review' AND condition_code=ANY(?) AND first_observed_at>=?::date AND first_observed_at<?::date",Long.class,period);
   if(open>0)gaps.add("signals_waiting_review:"+open);
   if(review>0)gaps.add("cases_waiting_classification:"+review);
   String completeness=gaps.stream().anyMatch(g->g.startsWith("condition_not_approved"))?"MISSING":gaps.isEmpty()?"COMPLETE":"INCOMPLETE";
   Map<String,Object> cells=new TreeMap<>();int total=0;
   for(String c:conditions)cells.put(c,new TreeMap<String,Object>());
   for(var row:db.rows("SELECT condition_code,classification,count(*)::int AS n FROM "+S+"sur_cases WHERE state NOT IN('discarded','retracted','under_review') AND condition_code=ANY(?) "+
    "AND first_observed_at>=?::date AND first_observed_at<?::date GROUP BY 1,2",period)){
    ((Map<String,Object>)cells.get(row.get("conditionCode"))).put((String)row.get("classification"),row.get("n"));total+=integer(row,"n");
   }
   Boolean zero=q.zeroAttestation();
   if(Boolean.TRUE.equals(zero)&&(!"COMPLETE".equals(completeness)||total>0))throw new Violation("zero_not_allowed",gaps);
   if(total==0&&"COMPLETE".equals(completeness)&&zero==null&&FacilitySettings.current(db).get("surveillance_zero_report_required")==1L)throw new Violation("zero_attestation_required");
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"sur_report_revisions WHERE roster_id=?",Integer.class,q.rosterId());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"sur_report_revisions(id,cell_id,facility_id,roster_id,revision,status,completeness,zero_attestation,cells,total,watermark,gaps,reason,created_by) VALUES(?,?,?,?,?,'DRAFT',?,?,?::jsonb,?,?,?,?,?)",
    id,a.cell(),a.facility(),q.rosterId(),rev,completeness,zero,canonical(cells),total,watermark(r),array(gaps),why,a.id());
   db.audit(a,cmd,"SUR_REPORT",id,"DRAFTED",null,"DRAFT",1,m("revision",rev,"completeness",completeness,"total",total));
   return new Reply(201,db.one("SELECT * FROM "+S+"sur_report_revisions WHERE id=?",id));
  });
 }
 /** A second person submits. A late or corrected report supersedes the earlier one; the route decides whether the snapshot leaves through OHN. */
 @SuppressWarnings("unchecked")
 public Reply decideReport(Actor a,UUID cmd,UUID id,ReportDecision d){
  a.require(Perm.SURVEILLANCE_APPROVE);
  boolean yes=need(d.approve(),"approve");String why=reason(d.reason());if(yes)code(d.approvalRef(),"approvalRef");
  return db.command(a,cmd,"SUR_REPORT_DECISION|"+id,d,()->{
   var v=db.one("SELECT * FROM "+S+"sur_report_revisions WHERE id=? FOR UPDATE",id);
   at(v,d.expectedVersion());
   if(!"DRAFT".equals(v.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(v.get("createdBy")))throw new Violation("second_person_required");
   var r=db.one("SELECT * FROM "+S+"sur_report_roster WHERE id=?",v.get("rosterId"));
   if(yes&&!v.get("watermark").equals(watermark(r)))throw new Violation("source_changed");
   if(!yes){
    db.jdbc.update("UPDATE "+S+"sur_report_revisions SET status='REJECTED',approved_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
    db.audit(a,cmd,"SUR_REPORT",id,"REJECTED","DRAFT","REJECTED",version(v)+1,m("reason",why));
    return new Reply(200,db.one("SELECT * FROM "+S+"sur_report_revisions WHERE id=?",id));
   }
   var before=db.rows("SELECT * FROM "+S+"sur_report_revisions WHERE roster_id=? AND status='SUBMITTED' FOR UPDATE",r.get("id"));
   for(var old:before){
    db.jdbc.update("UPDATE "+S+"sur_report_revisions SET status='SUPERSEDED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,"SUR_REPORT",(UUID)old.get("id"),"SUPERSEDED","SUBMITTED","SUPERSEDED",version(old)+1,m("by",id.toString()));
   }
   UUID event=null;
   if(r.get("routeId")!=null){
    var route=db.one("SELECT * FROM "+S+"report_routes WHERE id=?",r.get("routeId"));
    if(!"ACTIVE".equals(route.get("status")))throw new Violation("authority_epoch_conflict");
    if("OHN_PROXY".equals(route.get("publisher"))){
     boolean revised=!before.isEmpty();UUID previous=revised?(UUID)before.getFirst().get("eventId"):null;
     // The route names the dataset it carries; a later revision is the same dataset as a correction that supersedes the earlier event.
     String dataset=(String)route.get("dataset");
     Map<String,Object> p=new TreeMap<>();
     p.put("dataset",r.get("reportCode"));p.put("org_unit",r.get("orgUnit"));p.put("period",r.get("periodStart")+"/"+r.get("periodEnd"));p.put("report_key",r.get("id").toString());
     p.put("revision",v.get("revision"));p.put("indicator_definitions",(List<String>)r.get("conditions"));p.put("cells",v.get("cells"));p.put("completeness",v.get("completeness"));
     p.put("suppression","none");p.put("watermark",v.get("watermark"));p.put("approval_ref",d.approvalRef());
     if(previous!=null&&dataset.endsWith("revised.v1"))p.put("supersedes",previous.toString());
     event=UUID.randomUUID();
     int aggregateVersion=db.jdbc.queryForObject("SELECT count(*)::int+1 FROM "+S+"sur_report_revisions WHERE roster_id=? AND event_id IS NOT NULL",Integer.class,r.get("id"));
     exchange.enqueue(a,cmd,new Exchange.Event(event,dataset,"1.0.0","SUR",id.toString(),"surveillance_report",r.get("id").toString(),aggregateVersion,previous,previous==null?"upsert":"correct",
      Instant.parse(r.get("periodEnd")+"T00:00:00Z"),db.clock.instant(),(UUID)r.get("id"),null,Boolean.TRUE.equals(cellsSynthetic(r)),null,(UUID)route.get("id"),integer(route,"epoch"),p));
    }
   }
   db.jdbc.update("UPDATE "+S+"sur_report_revisions SET status='SUBMITTED',approved_by=?,approval_ref=?,decided_at=clock_timestamp(),event_id=?,version=version+1 WHERE id=?",a.id(),d.approvalRef(),event,id);
   db.audit(a,cmd,"SUR_REPORT",id,"SUBMITTED","DRAFT","SUBMITTED",version(v)+1,m("event",event==null?null:event.toString(),"approval",d.approvalRef()));
   return new Reply(200,db.one("SELECT * FROM "+S+"sur_report_revisions WHERE id=?",id));
  });
 }
 /** A report is synthetic when every case it counts is synthetic or it counts none; one real case makes it real data. */
 @SuppressWarnings("unchecked")
 private Boolean cellsSynthetic(Map<String,Object> r){
  return db.jdbc.queryForObject("SELECT coalesce(bool_and(synthetic),true) FROM "+S+"sur_cases WHERE condition_code=ANY(?) AND first_observed_at>=?::date AND first_observed_at<?::date",Boolean.class,
   array((List<String>)r.get("conditions")),r.get("periodStart"),r.get("periodEnd"));
 }
}
