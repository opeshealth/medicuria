package org.medicuria.operations.mortuary;

import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.api.SystemMessages;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The drawn mortuary registers (M27, drawing 16, V940): intake, the register (identification, police notice), storage and custody moves,
 * release review and the handover record. Contract: contracts/openapi/medicuria-m27-mortuary-registers-v1.yaml.
 * Second person (setting body_release_needs_second_person, ships 1): a release is authorised by someone else than who asked for it and who
 * checked the documents, and refused by someone else than who asked. The rule is stamped on the release and checked by the database (V1760).
 * A handover needs an authorised release, once.
 * Settings (M27): cold_places (intake refused when every cold place is taken), daily_storage_fee (stamped on a release),
 * custody_move_second_person (1: a move is confirmed by someone else than who recorded it; stamped on the move and checked by the database, V1401).
 * release_by_director (1: when nobody but the asker and the checker holds m27:authorize, the hospital director authorises or refuses; stamped on the release and
 * checked by the database, V1650). The director is bound by the second-person setting like everyone.
 * The body (V1425): a release names one body held here and needs its identity. A body nobody could identify leaves only by its own route: the release
 * carries unidentifiedReason. Who may authorise is told once the documents are checked.
 * One transaction writes the record, an append-only event and an outbox row with opaque ids only. One command id per intent.
 */
@Service
public final class MortuaryRegisterStore {
 private static final String ROLE="medicuria_operations_runtime";
 /** The hospital director by office. The acting director reads the register and decides no release. */
 private static final String DIRECTOR="gov:director";
 public record NewRecord(UUID commandId,String kind,Map<String,String> fields,UUID deathConfirmationRef){}
 public record Step(UUID commandId,long expectedVersion,String action,String reason,
  /** IDENTIFY only: who the body is, and what proves it. */ String name,String identityEvidence){
  Step(UUID commandId,long expectedVersion,String action,String reason){this(commandId,expectedVersion,action,reason,null,null);}
 }
 public record RecordView(UUID recordId,String recordRef,String kind,Map<String,Object> fields,String status,String identification,
  Instant policeNotifiedAt,UUID releaseRecordId,UUID deathConfirmationRef,Long dailyStorageFee,UUID createdBy,UUID checkedBy,UUID decidedBy,
  String decisionReason,long version,Instant createdAt,Instant updatedAt,UUID intakeRecordId,String storagePlace,Long daysHeld,Long feesOwed,Boolean secondPersonRequired,
  String identifiedName,String identityEvidence,Instant handedOverAt,String intakeRef,
  /** RELEASE still to decide: the hospital director decides it, since nobody else may (setting release_by_director). Null for every other record. */ Boolean directorDecides){}
 public record EventView(String action,UUID actorId,long version,Instant occurredAt){}

 /** Drawn fields per register: key, required. */
 private static final Map<String,Map<String,Boolean>> FIELDS=Map.of(
  "INTAKE",ordered("name",false,"sex",true,"from",true,"authorisingDocument",true,"belongings",true,"identityEvidence",false,"timeReceived",true,
   // Launch test MO1: the day the body came, and what the death paper says (day, time and cause of death). Optional: a body can arrive before its paper.
   "dateReceived",false,"dateOfDeath",false,"timeOfDeath",false,"causeOfDeath",false),
  "MOVE",ordered("name",true,"from",true,"to",true,"sealNumber",true,"condition",true),
  "RELEASE",ordered("name",true,"claimant",true,"relationship",true,"claimantDocument",true,"deathCertificateNumber",true,"policeClearance",false,"feesReceipt",false,"unidentifiedReason",false),
  "HANDOVER",ordered("name",true,"releaseReference",true,"recipient",true,"belongingsReturned",true,"witness",true,"time",true));
 private static final Map<String,String> PREFIX=Map.of("INTAKE","MIN","MOVE","CUS","RELEASE","REL","HANDOVER","HND");
 private static final Map<String,String> CREATE_PERMISSION=Map.of("INTAKE","m27:intake","MOVE","m27:transfer","RELEASE","m27:review","HANDOVER","m27:handover");
 private static Map<String,Boolean> ordered(Object...kv){
  var m=new LinkedHashMap<String,Boolean>();
  for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],(Boolean)kv[i+1]);
  return Collections.unmodifiableMap(m);
 }

 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 private final DeathConfirmationGate deaths;
 private final SystemMessages messages;
 /** Joins the transaction with a savepoint: a message that fails is undone alone, the release is still saved. */
 private final TransactionTemplate nested;
 private static final System.Logger LOG=System.getLogger(MortuaryRegisterStore.class.getName());
 public MortuaryRegisterStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role,DeathConfirmationGate deaths,SystemMessages messages){
  if(!ROLE.equals(role))throw new IllegalStateException("mortuary_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;this.deaths=Objects.requireNonNull(deaths);
  this.messages=messages;this.nested=new TransactionTemplate(manager);this.nested.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
 }
 private <T> T scoped(OperationWorkflow.Actor a,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,a.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,a.facility().toString());
   return op.get();
  }));
 }
 /** When the body of intake x was handed over; null while it is still here. */
 private static final String LEFT_AT="(SELECT max(h.updated_at) FROM medicuria_operations.mortuary_register_records h JOIN medicuria_operations.mortuary_register_records rl"
  +" ON rl.cell_id=h.cell_id AND rl.facility_id=h.facility_id AND rl.record_id=h.release_record_id"
  +" WHERE h.cell_id=x.cell_id AND h.facility_id=x.facility_id AND h.kind='HANDOVER' AND h.status='DONE' AND rl.intake_record_id=x.record_id)";
 private static final String COLS="record_id,record_ref,kind,fields::text AS fields,status,identification,police_notified_at,release_record_id,death_confirmation_ref,"
  +"daily_storage_fee,created_by,checked_by,decided_by,decision_reason,version,created_at,updated_at,intake_record_id,"
  // V941: the storage place is the destination of the latest confirmed move of the intake; a release owes days held x its stamped daily fee.
  +"(SELECT m.fields->>'to' FROM medicuria_operations.mortuary_register_records m WHERE m.cell_id=x.cell_id AND m.facility_id=x.facility_id AND m.kind='MOVE'"
  +" AND m.status='DONE' AND m.intake_record_id=(CASE WHEN x.kind='INTAKE' THEN x.record_id ELSE x.intake_record_id END) ORDER BY m.updated_at DESC,m.record_id LIMIT 1) AS storage_place,"
  +"(SELECT GREATEST(1,CEIL(EXTRACT(EPOCH FROM ((CASE WHEN x.status IN('OK','REJECTED') THEN x.updated_at ELSE clock_timestamp() END)-e.occurred_at))/86400.0))::bigint"
  +" FROM medicuria_operations.mortuary_register_events e WHERE x.kind='RELEASE' AND e.cell_id=x.cell_id AND e.facility_id=x.facility_id"
  +" AND e.record_id=x.intake_record_id AND e.action='RECEIVE' LIMIT 1) AS days_held,"
  // V1401: a confirmed move keeps the rule it was confirmed under; one still to confirm shows the hospital's setting in force.
  +"(CASE WHEN (x.kind='MOVE' AND x.status='DONE') OR (x.kind='RELEASE' AND x.status IN('OK','REJECTED')) THEN NOT x.single_person_allowed"
  // V1760: a release does the same.
  +" WHEN x.kind='RELEASE' THEN medicuria_operations.hospital_setting(x.cell_id,x.facility_id,'M27','body_release_needs_second_person',1)=1"
  +" WHEN x.kind='MOVE' THEN medicuria_operations.hospital_setting(x.cell_id,x.facility_id,'M27','custody_move_second_person',0)=1 END) AS second_person_required,"
  // V1425: who an identified body is, when it left, and the body a move or release is about.
  +"identified_name,identity_evidence,(CASE WHEN x.kind='INTAKE' THEN "+LEFT_AT+" END) AS handed_over_at,"
  +"(SELECT i.record_ref FROM medicuria_operations.mortuary_register_records i WHERE i.cell_id=x.cell_id AND i.facility_id=x.facility_id AND i.record_id=x.intake_record_id) AS intake_ref,"
  // V1650: nobody but the asker and the checker holds the right to authorise, and the hospital lets the director do it.
  +"(CASE WHEN x.kind='RELEASE' AND x.status IN('PENDING','PROGRESS') THEN medicuria_operations.hospital_setting(x.cell_id,x.facility_id,'M27','release_by_director',1)=1"
  +" AND NOT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=x.cell_id AND g.facility_id=x.facility_id AND g.active AND g.valid_until>clock_timestamp()"
  +" AND 'm27:authorize'=ANY(g.permissions) AND g.actor_id<>x.created_by AND g.actor_id IS DISTINCT FROM x.checked_by) END) AS director_decides";
 @SuppressWarnings("unchecked")
 private RecordView row(ResultSet rs,int n)throws SQLException{
  var p=rs.getTimestamp("police_notified_at");var left=rs.getTimestamp("handed_over_at");
  return new RecordView(rs.getObject("record_id",UUID.class),rs.getString("record_ref"),rs.getString("kind"),
   (Map<String,Object>)json.readValue(rs.getString("fields"),Map.class),rs.getString("status"),rs.getString("identification"),
   p==null?null:p.toInstant(),rs.getObject("release_record_id",UUID.class),rs.getObject("death_confirmation_ref",UUID.class),
   (Long)rs.getObject("daily_storage_fee"),rs.getObject("created_by",UUID.class),rs.getObject("checked_by",UUID.class),
   rs.getObject("decided_by",UUID.class),rs.getString("decision_reason"),rs.getLong("version"),
   rs.getTimestamp("created_at").toInstant(),rs.getTimestamp("updated_at").toInstant(),rs.getObject("intake_record_id",UUID.class),rs.getString("storage_place"),
   (Long)rs.getObject("days_held"),rs.getObject("days_held")==null||rs.getObject("daily_storage_fee")==null?null:rs.getLong("days_held")*rs.getLong("daily_storage_fee"),
   (Boolean)rs.getObject("second_person_required"),
   rs.getString("identified_name"),rs.getString("identity_evidence"),left==null?null:left.toInstant(),rs.getString("intake_ref"),(Boolean)rs.getObject("director_decides"));
 }
 private RecordView one(OperationWorkflow.Actor a,UUID id){
  var l=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.mortuary_register_records x WHERE cell_id=? AND facility_id=? AND record_id=?",this::row,a.cell(),a.facility(),id);
  if(l.isEmpty())throw new WorkflowViolation("not_found");
  return l.getFirst();
 }
 private void event(OperationWorkflow.Actor a,UUID id,String kind,long version,String action,UUID cmd){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.mortuary_register_events(event_id,cell_id,facility_id,record_id,record_version,action,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   evt,a.cell(),a.facility(),id,version,action,a.actor(),cmd);
  // Opaque ids and fixed codes only: no name, claimant or belongings.
  String payload=json.writeValueAsString(Map.of("recordId",id.toString(),"module","M27","kind",kind,"version",version,"action",action));
  jdbc.update("INSERT INTO medicuria_operations.mortuary_register_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),"MORTUARY_"+kind+"_"+action,payload);
 }
 /** A day written as YYYY-MM-DD that exists in the calendar; null otherwise. */
 private static java.time.LocalDate day(String v){
  if(v==null||!v.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))return null;
  try{return java.time.LocalDate.parse(v);}catch(java.time.DateTimeException e){return null;}
 }
 private static String text(String v,int min,int max){
  String s=v==null?"":v.strip();
  if(s.length()<min||s.length()>max||s.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation("invalid_mortuary_record");
  return s;
 }
 private static String kindOf(String k){
  String s=k==null?"":k.strip().toUpperCase(Locale.ROOT);
  if(!FIELDS.containsKey(s))throw new WorkflowViolation("invalid_mortuary_record");
  return s;
 }
 /** Only the drawn fields of the register, each within its length; days are real calendar days, and a death is never after the day the body came. */
 static Map<String,String> clean(String kind,Map<String,String> in){
  var spec=FIELDS.get(kind);
  Map<String,String> given=in==null?Map.of():in;
  for(String k:given.keySet())if(!spec.containsKey(k))throw new WorkflowViolation("invalid_mortuary_record");
  var out=new LinkedHashMap<String,String>();
  spec.forEach((k,req)->{
   String v=given.get(k);
   if(v==null||v.isBlank()){if(req)throw new WorkflowViolation("invalid_mortuary_record");return;}
   out.put(k,text(v,"unidentifiedReason".equals(k)?3:1,"belongings".equals(k)||"belongingsReturned".equals(k)||"condition".equals(k)?2000:300));
  });
  if("INTAKE".equals(kind)){
   String sex=out.get("sex").toUpperCase(Locale.ROOT);
   if(!Set.of("MALE","FEMALE").contains(sex))throw new WorkflowViolation("invalid_mortuary_record");
   out.put("sex",sex);
  }
  for(String t:List.of("timeReceived","time","timeOfDeath"))
   if(out.containsKey(t)&&!out.get(t).matches("([01][0-9]|2[0-3]):[0-5][0-9]"))throw new WorkflowViolation("invalid_mortuary_record");
  for(String d:List.of("dateReceived","dateOfDeath"))
   if(out.containsKey(d)&&day(out.get(d))==null)throw new WorkflowViolation("invalid_mortuary_record");
  // A time of death stands with its day; nobody is received before they died.
  if(out.containsKey("timeOfDeath")&&!out.containsKey("dateOfDeath"))throw new WorkflowViolation("invalid_mortuary_record");
  if(out.containsKey("dateOfDeath")&&out.containsKey("dateReceived")&&day(out.get("dateOfDeath")).isAfter(day(out.get("dateReceived"))))throw new WorkflowViolation("invalid_mortuary_record");
  return out;
 }

 public List<RecordView> list(OperationWorkflow.Actor a,String kind,int limit){
  a.require("m27:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  String k=kind==null||kind.isBlank()?null:kindOf(kind);
  return scoped(a,()->jdbc.query("SELECT "+COLS+" FROM medicuria_operations.mortuary_register_records x WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR kind=?::text)"
   // Work still to do first (asked, checked or authorised releases, moves to confirm), so an old open record is never pushed off the page by newer finished ones.
   +" ORDER BY ((status='DONE' AND kind<>'INTAKE') OR status='REJECTED' OR (kind='RELEASE' AND status='OK' AND EXISTS(SELECT 1 FROM medicuria_operations.mortuary_register_records h"
   +" WHERE h.cell_id=x.cell_id AND h.facility_id=x.facility_id AND h.kind='HANDOVER' AND h.release_record_id=x.record_id))"
   // A body still here comes before the bodies that left.
   +" OR (kind='INTAKE' AND "+LEFT_AT+" IS NOT NULL)),created_at DESC,record_id DESC LIMIT ?",this::row,a.cell(),a.facility(),k,k,limit));
 }
 public RecordView get(OperationWorkflow.Actor a,UUID id){
  a.require("m27:read");
  return scoped(a,()->one(a,id));
 }
 public List<EventView> history(OperationWorkflow.Actor a,UUID id){
  a.require("m27:read");
  return scoped(a,()->{one(a,id);
   return jdbc.query("SELECT action,actor_id,record_version,occurred_at FROM medicuria_operations.mortuary_register_events WHERE cell_id=? AND facility_id=? AND record_id=? ORDER BY record_version",
    (rs,n)->new EventView(rs.getString(1),rs.getObject(2,UUID.class),rs.getLong(3),rs.getTimestamp(4).toInstant()),a.cell(),a.facility(),id);});
 }

 public RecordView create(OperationWorkflow.Actor a,NewRecord r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String kind=kindOf(r.kind());
  a.require(CREATE_PERMISSION.get(kind));
  var fields=clean(kind,r.fields());
  if(r.deathConfirmationRef()!=null){
   if(!"RELEASE".equals(kind))throw new WorkflowViolation("invalid_mortuary_record");
   // Checked with clinical-core before the transaction (no remote call while rows are held); fail closed.
   switch(deaths.check(r.deathConfirmationRef())){
    case CONFIRMED->{}
    case ABSENT->throw new WorkflowViolation("death_confirmation_not_found");
    default->throw new WorkflowViolation("death_confirmation_unavailable");
   }
  }
  return scoped(a,()->{
   var prior=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.mortuary_register_records x WHERE cell_id=? AND facility_id=? AND created_by=? AND command_id=?",
    this::row,a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   UUID release=null;Long fee=null;String ident=null;String status=switch(kind){case "INTAKE","HANDOVER"->"NEW";default->"PENDING";};
   switch(kind){
    case "INTAKE"->ident=fields.containsKey("name")&&fields.containsKey("identityEvidence")?"IDENTIFIED":"UNIDENTIFIED";
    case "RELEASE"->fee=FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M27","daily_storage_fee");
    case "HANDOVER"->{
     var rel=jdbc.queryForList("SELECT record_id FROM medicuria_operations.mortuary_register_records WHERE cell_id=? AND facility_id=? AND kind='RELEASE' AND record_ref=? AND status='OK'",
      UUID.class,a.cell(),a.facility(),fields.get("releaseReference").toUpperCase(Locale.ROOT));
     if(rel.isEmpty())throw new WorkflowViolation("mortuary_release_not_authorised");
     release=rel.getFirst();
     if(!jdbc.queryForList("SELECT 1 FROM medicuria_operations.mortuary_register_records WHERE cell_id=? AND facility_id=? AND kind='HANDOVER' AND release_record_id=?",
       a.cell(),a.facility(),release).isEmpty())throw new WorkflowViolation("mortuary_handover_exists");
     // Two releases may name the same body: it leaves once.
     if(leftAlready(a,release))throw new WorkflowViolation("mortuary_handover_exists");
     policeCleared(a,release);
    }
    default->{}
   }
   UUID intake=Set.of("MOVE","RELEASE").contains(kind)?intakeOf(a,fields.get("name")):null;
   if("RELEASE".equals(kind)){releasable(a,intake,fields.get("unidentifiedReason"));policeCleared(a,intake,fields.get("policeClearance"));}
   UUID id=UUID.randomUUID();
   String ref=PREFIX.get(kind)+"-"+id.toString().substring(0,8).toUpperCase(Locale.ROOT);
   jdbc.update("INSERT INTO medicuria_operations.mortuary_register_records(record_id,cell_id,facility_id,kind,record_ref,fields,status,identification,release_record_id,"
    +"death_confirmation_ref,daily_storage_fee,created_by,command_id,intake_record_id) VALUES(?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),kind,ref,json.writeValueAsString(fields),status,ident,release,r.deathConfirmationRef(),fee,a.actor(),r.commandId(),intake);
   event(a,id,kind,1,"RECORDED",r.commandId());
   return one(a,id);
  });
 }

 /**
  * INTAKE: RECEIVE, REFUSE (reason). Register: IDENTIFY (note), POLICE_NOTIFIED. MOVE: CONFIRM (another person when the hospital asks for it). RELEASE: CHECK,
  * AUTHORISE (another person than the asker and the checker), REFUSE (reason, not the asker). HANDOVER: SIGN.
  */
 public RecordView step(OperationWorkflow.Actor a,UUID id,Step s){
  if(s==null||s.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String act=s.action()==null?"":s.action().strip().toUpperCase(Locale.ROOT);
  return scoped(a,()->{
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_operations.mortuary_register_events WHERE cell_id=? AND facility_id=? AND record_id=? AND actor_id=? AND command_id=?",
     a.cell(),a.facility(),id,a.actor(),s.commandId()).isEmpty())return one(a,id);
   var cur=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.mortuary_register_records x WHERE cell_id=? AND facility_id=? AND record_id=? FOR UPDATE",
    this::row,a.cell(),a.facility(),id);
   if(cur.isEmpty())throw new WorkflowViolation("not_found");
   RecordView r=cur.getFirst();
   if(r.version()!=s.expectedVersion())throw new WorkflowViolation("stale_version");
   long v=r.version()+1;
   String k=r.kind(),st=r.status();
   String sql;Object[] args;
   boolean alone=false;
   switch(k+":"+act){
    case "INTAKE:RECEIVE"->{
     a.require("m27:intake");need(st,"NEW");
     long places=FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M27","cold_places");
     Long held=jdbc.queryForObject("SELECT (SELECT count(*) FROM medicuria_operations.mortuary_register_records WHERE cell_id=? AND facility_id=? AND kind='INTAKE' AND status='DONE')"
      +"-(SELECT count(*) FROM medicuria_operations.mortuary_register_records WHERE cell_id=? AND facility_id=? AND kind='HANDOVER' AND status='DONE')",
      Long.class,a.cell(),a.facility(),a.cell(),a.facility());
     if(held!=null&&held>=places)throw new WorkflowViolation("mortuary_full");
     sql="status='DONE',decided_by=?";args=new Object[]{a.actor()};
    }
    case "INTAKE:REFUSE"->{a.require("m27:intake");need(st,"NEW");sql="status='REJECTED',decided_by=?,decision_reason=?";args=new Object[]{a.actor(),text(s.reason(),3,500)};}
    case "INTAKE:IDENTIFY"->{
     a.require("m27:identify");need(st,"DONE");
     if(!"UNIDENTIFIED".equals(r.identification()))throw new WorkflowViolation("invalid_state_transition");
     String note=s.reason()==null||s.reason().isBlank()?null:text(s.reason(),3,500);
     // Both are asked by the page; an older page sends only the note, which is then the evidence kept.
     String who=s.name()==null||s.name().isBlank()?null:text(s.name(),2,300),proof=s.identityEvidence()==null||s.identityEvidence().isBlank()?null:text(s.identityEvidence(),3,300);
     if((who==null)!=(proof==null))throw new WorkflowViolation("invalid_mortuary_record");
     // The police note may already stand here and is never overwritten (V940): a note given now would be lost, so it is refused instead of dropped.
     if(note!=null&&r.decisionReason()!=null&&who==null)throw new WorkflowViolation("invalid_mortuary_record");
     sql="identification='IDENTIFIED',checked_by=?,decision_reason=COALESCE(decision_reason,?),identified_name=?,identity_evidence=?";args=new Object[]{a.actor(),note,who,proof};
    }
    case "INTAKE:POLICE_NOTIFIED"->{
     a.require("m27:review");need(st,"DONE");
     if(r.policeNotifiedAt()!=null)throw new WorkflowViolation("invalid_state_transition");
     String note=s.reason()==null||s.reason().isBlank()?null:text(s.reason(),3,500);
     sql="police_notified_at=clock_timestamp(),police_notified_by=?,decision_reason=COALESCE(decision_reason,?)";args=new Object[]{a.actor(),note};
    }
    case "MOVE:CONFIRM"->{
     a.require("m27:custody_receive");need(st,"PENDING");
     if(a.actor().equals(r.createdBy())&&FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M27","custody_move_second_person")==1)throw new WorkflowViolation("second_person_required");
     sql="status='DONE',decided_by=?";args=new Object[]{a.actor()};
    }
    case "RELEASE:CHECK"->{a.require("m27:review");need(st,"PENDING");sql="status='PROGRESS',checked_by=?";args=new Object[]{a.actor()};}
    case "RELEASE:AUTHORISE"->{
     boolean director=decidesAsDirector(a,r);need(st,"PROGRESS");
     alone=a.actor().equals(r.createdBy())||a.actor().equals(r.checkedBy());
     if(alone&&releaseNeedsSecondPerson(a))throw new WorkflowViolation("second_person_required");
     releasable(a,r.intakeRecordId(),(String)r.fields().get("unidentifiedReason"));
     policeCleared(a,r.intakeRecordId(),(String)r.fields().get("policeClearance"));
     sql="status='OK',decided_by=?,authorised_as_director=?";args=new Object[]{a.actor(),director};
    }
    case "RELEASE:REFUSE"->{
     boolean director=decidesAsDirector(a,r);
     if(!Set.of("PENDING","PROGRESS").contains(st))throw new WorkflowViolation("invalid_state_transition");
     alone=a.actor().equals(r.createdBy());
     if(alone&&releaseNeedsSecondPerson(a))throw new WorkflowViolation("second_person_required");
     sql="status='REJECTED',decided_by=?,decision_reason=?,authorised_as_director=?";args=new Object[]{a.actor(),text(s.reason(),3,500),director};
    }
    case "HANDOVER:SIGN"->{a.require("m27:handover");need(st,"NEW");policeCleared(a,r.releaseRecordId());sql="status='DONE',decided_by=?";args=new Object[]{a.actor()};}
    default->throw new WorkflowViolation("invalid_mortuary_action");
   }
   var all=new ArrayList<Object>(Arrays.asList(args));
   all.addAll(List.of(v,a.cell(),a.facility(),id));
   jdbc.update("UPDATE medicuria_operations.mortuary_register_records SET "+sql+",version=? WHERE cell_id=? AND facility_id=? AND record_id=?",all.toArray());
   // The register's history names a release that one person asked for (or checked) and decided.
   event(a,id,k,v,alone?act+"_ALONE":act,s.commandId());
   if("RELEASE:CHECK".equals(k+":"+act))tellAuthorisers(a,r,s.commandId());
   return one(a,id);
  });
 }
 /**
  * Who decides a release: a person with m27:authorize, or the hospital director while nobody else could (setting release_by_director). True when it is the
  * director for want of another person. The second-person checks after this call bind both.
  */
 private static boolean decidesAsDirector(OperationWorkflow.Actor a,RecordView r){
  if(a.permissions().contains("m27:authorize"))return false;
  if(!a.permissions().contains(DIRECTOR))a.require("m27:authorize");
  // null: the release is already decided, and the state check says so.
  if(Boolean.FALSE.equals(r.directorDecides()))throw new WorkflowViolation("mortuary_head_doctor_authorises");
  return true;
 }
 /** The hospital's rule in force; the database stamps the same setting on the release (V1760). */
 private boolean releaseNeedsSecondPerson(OperationWorkflow.Actor a){
  return FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M27","body_release_needs_second_person")==1;
 }
 /** The body a release is about must be one body held here, and identified; without an identity the release must say why the body leaves. */
 private void releasable(OperationWorkflow.Actor a,UUID intake,String unidentifiedReason){
  if(intake==null)throw new WorkflowViolation("mortuary_body_not_matched");
  boolean known="IDENTIFIED".equals(jdbc.queryForObject("SELECT identification FROM medicuria_operations.mortuary_register_records WHERE cell_id=? AND facility_id=? AND record_id=?",
   String.class,a.cell(),a.facility(),intake));
  if(!known&&unidentifiedReason==null)throw new WorkflowViolation("mortuary_identity_required");
 }
 /**
  * A body of a police case leaves only with the clearance of the police or the court written on its release (setting police_clearance_before_release). What a
  * police case is stands in PostgreSQL alone (V1995): the police notice on the intake, or a written cause of death that is unknown or violent.
  */
 private void policeCleared(OperationWorkflow.Actor a,UUID intake,String clearance){
  if(Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.m27_police_clearance_missing(?,?,?,?)",Boolean.class,a.cell(),a.facility(),intake,clearance)))
   throw new WorkflowViolation("mortuary_police_clearance_required");
 }
 /** The same at the handover: the police may have been told after the release was authorised. */
 private void policeCleared(OperationWorkflow.Actor a,UUID release){
  var r=one(a,release);policeCleared(a,r.intakeRecordId(),(String)r.fields().get("policeClearance"));
 }
 private boolean leftAlready(OperationWorkflow.Actor a,UUID release){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.mortuary_register_records x JOIN medicuria_operations.mortuary_register_records r"
   +" ON r.cell_id=x.cell_id AND r.facility_id=x.facility_id AND r.intake_record_id=x.record_id WHERE r.cell_id=? AND r.facility_id=? AND r.record_id=? AND "+LEFT_AT+" IS NOT NULL)",
   Boolean.class,a.cell(),a.facility(),release));
 }
 /** Everyone who may authorise this release is told once its documents are checked, on shift or not: the family waits. The text names the release, never the body. */
 private void tellAuthorisers(OperationWorkflow.Actor a,RecordView r,UUID cmd){
  if(messages==null)return;
  // Nobody holds the right to authorise: the director is told instead, when the hospital lets the director decide.
  String right=Boolean.TRUE.equals(one(a,r.recordId()).directorDecides())?DIRECTOR:"m27:authorize";
  var to=jdbc.queryForList("SELECT DISTINCT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active AND valid_until>clock_timestamp()"
   +" AND ?=ANY(permissions)",UUID.class,a.cell(),a.facility(),right);
  for(UUID who:to){
   if(who.equals(a.actor())||who.equals(r.createdBy()))continue;
   try{
    nested.executeWithoutResult(x->messages.sendToStaff(a,"M27",UUID.nameUUIDFromBytes((cmd+"|"+who+"|release").getBytes(StandardCharsets.UTF_8)),who,
     "Release of a body: your authorisation / Sortie d’un corps : votre autorisation",
     "The documents of release "+r.recordRef()+" are checked. Open Mortuary > Release review. / Les pièces de la sortie "+r.recordRef()+" sont vérifiées. Ouvrez Morgue > Autorisation de sortie.","en"));
   }catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"mortuary_release_message_not_delivered command="+cmd+" "+e.getClass().getSimpleName());}
  }
 }
 /**
  * The received intake a move or release is about (V941): the drawn "Name" holds the intake reference (MIN-…) for an unidentified body,
  * or the name of exactly one received intake; a body already handed over is never meant. Anything else is not linked, and a release is then refused.
  */
 private UUID intakeOf(OperationWorkflow.Actor a,String name){
  String n=name==null?"":name.strip();
  if(n.isEmpty())return null;
  List<UUID> l;
  if(n.toUpperCase(Locale.ROOT).matches("MIN-[0-9A-F]{8}"))
   l=jdbc.queryForList("SELECT record_id FROM medicuria_operations.mortuary_register_records x WHERE cell_id=? AND facility_id=? AND kind='INTAKE' AND status='DONE' AND record_ref=? AND "+LEFT_AT+" IS NULL",
    UUID.class,a.cell(),a.facility(),n.toUpperCase(Locale.ROOT));
  else l=jdbc.queryForList("SELECT record_id FROM medicuria_operations.mortuary_register_records x WHERE cell_id=? AND facility_id=? AND kind='INTAKE' AND status='DONE'"
   +" AND lower(btrim(COALESCE(identified_name,fields->>'name')))=lower(?) AND "+LEFT_AT+" IS NULL",UUID.class,a.cell(),a.facility(),n);
  return l.size()==1?l.getFirst():null;
 }
 private static void need(String status,String expected){if(!expected.equals(status))throw new WorkflowViolation("invalid_state_transition");}
}
