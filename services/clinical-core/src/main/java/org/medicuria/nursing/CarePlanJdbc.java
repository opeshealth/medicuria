package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.nursing.NursingDb.Coding;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 nursing care plans (V081) in the shape of an HL7 FHIR R4 CarePlan: title, category, addresses (problem references), goals, activities,
 * review date. The system authors NO needs, goals or interventions and ships NO vocabulary: every coding is a terminology REFERENCE
 * (system+code+display) whose meaning belongs to the M30 service. Header lifecycle DRAFT -> ACTIVE -> REVISED (a revision awaits review) -> ACTIVE
 * ... -> COMPLETED | CANCELLED. Content exists only in append-only revisions; a published plan is changed by proposing a new revision that a
 * DIFFERENT person approves (maker-checker, also enforced in the database). That includes the FIRST publication: the author never publishes or approves their own plan (relaxing this is a reviewer-owned governance decision).
 * Idempotent by command id; optimistic by plan version; each command row and outbox event carries the module authorization reference.
 */
public final class CarePlanJdbc {
 public record Result(UUID planId,int revision,long version,String status,boolean replayed){}
 private static final int MAX_GOALS=20,MAX_ACTIVITIES=40,MAX_ADDRESSES=20;
 private final BedOccupancyJdbc.Connections connections;private final NursingContext context;private final String authRef;
 public CarePlanJdbc(BedOccupancyJdbc.Connections connections,NursingContext context,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.context=Objects.requireNonNull(context);this.authRef=NursingDb.authRef(authorizationRef);
 }

 // ---- content (FHIR CarePlan shape), validated for SHAPE only ----
 private static String str(Object o,int max,boolean required){
  if(o==null){if(required)throw new Refused("invalid_content");return null;}
  if(!(o instanceof String s)||s.isBlank()||s.length()>max)throw new Refused("invalid_content");return s.strip();
 }
 private static Map<String,Object> coding(Object o){
  if(!(o instanceof Map<?,?> m)||!Set.of("system","code","display").containsAll(m.keySet()))throw new Refused("invalid_content");
  try{return new Coding(str(m.get("system"),180,true),str(m.get("code"),64,true),str(m.get("display"),200,true)).toMap();}
  catch(Refused r){throw new Refused("invalid_content");}
 }
 private static void only(Map<?,?> m,Set<String> keys){if(!keys.containsAll(m.keySet().stream().map(String::valueOf).toList()))throw new Refused("invalid_content");}
 private static String date(Object o){String s=str(o,10,true);if(!NursingDb.DATE.matcher(s).matches())throw new Refused("invalid_content");try{java.time.LocalDate.parse(s);}catch(RuntimeException e){throw new Refused("invalid_content");}return s;}
 private static List<?> list(Object o,int max){if(o==null)return List.of();if(!(o instanceof List<?> l)||l.size()>max)throw new Refused("invalid_content");return l;}
 /** Checks the content of a plan and returns a clean copy. Unknown fields are refused. An activity's responsible person and a problem's diagnosis are ids; codes are references only. */
 @SuppressWarnings("unchecked") public static Map<String,Object> validate(Object raw){
  if(!(raw instanceof Map<?,?> in))throw new Refused("invalid_content");
  only(in,Set.of("title","category","addresses","goals","activities","reviewDate"));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("title",str(in.get("title"),200,true));
  if(in.get("category")!=null)out.put("category",coding(in.get("category")));
  List<Object> addresses=new ArrayList<>();
  for(Object e:list(in.get("addresses"),MAX_ADDRESSES)){
   if(!(e instanceof Map<?,?> m))throw new Refused("invalid_content");only(m,Set.of("system","code","display","diagnosisRef"));
   Map<String,Object> x=new LinkedHashMap<>();
   if(m.get("diagnosisRef")!=null){
    String id=str(m.get("diagnosisRef"),36,true);try{x.put("diagnosisRef",UUID.fromString(id).toString());}catch(IllegalArgumentException ex){throw new Refused("invalid_content");}
    if(m.size()!=1)throw new Refused("invalid_content");
   }else x.putAll(coding(m));
   addresses.add(x);
  }
  if(!addresses.isEmpty())out.put("addresses",addresses);
  List<Object> goals=new ArrayList<>();
  for(Object e:list(in.get("goals"),MAX_GOALS)){
   if(!(e instanceof Map<?,?> m))throw new Refused("invalid_content");only(m,Set.of("description","code","targetDate"));
   Map<String,Object> x=new LinkedHashMap<>();x.put("description",str(m.get("description"),500,true));
   if(m.get("code")!=null)x.put("code",coding(m.get("code")));
   if(m.get("targetDate")!=null)x.put("targetDate",date(m.get("targetDate")));
   goals.add(x);
  }
  if(!goals.isEmpty())out.put("goals",goals);
  List<Object> acts=new ArrayList<>();
  for(Object e:list(in.get("activities"),MAX_ACTIVITIES)){
   if(!(e instanceof Map<?,?> m))throw new Refused("invalid_content");only(m,Set.of("description","code","frequencyText","responsibleActorId"));
   Map<String,Object> x=new LinkedHashMap<>();x.put("description",str(m.get("description"),500,true));
   if(m.get("code")!=null)x.put("code",coding(m.get("code")));
   if(m.get("frequencyText")!=null)x.put("frequencyText",str(m.get("frequencyText"),100,true));
   if(m.get("responsibleActorId")!=null){try{x.put("responsibleActorId",UUID.fromString(str(m.get("responsibleActorId"),36,true)).toString());}catch(IllegalArgumentException ex){throw new Refused("invalid_content");}}
   acts.add(x);
  }
  if(!acts.isEmpty())out.put("activities",acts);
  if(in.get("reviewDate")!=null)out.put("reviewDate",date(in.get("reviewDate")));
  return out;
 }

 // ---- row access ----
 private record Plan(UUID patient,UUID encounter,String status,int latest,Integer approved,long version,UUID closeCommand){}
 private static Plan lock(Connection c,UUID planId) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,encounter_id,status,latest_revision,approved_revision,version,close_command_id FROM nursing_care_plans WHERE plan_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,planId);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("not_found");
    return new Plan(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getInt(4),r.getObject(5)==null?null:r.getInt(5),r.getLong(6),r.getObject(7,UUID.class));
   }
  }
 }
 private static Result current(Connection c,UUID planId,boolean replayed) throws SQLException {
  Plan p=lock(c,planId);return new Result(planId,p.latest(),p.version(),p.status(),replayed);
 }
 /** The plan and revision that a command id already created, if any (replay). */
 private static UUID planOfRevisionCommand(Connection c,UUID command,String digest,int[] revisionOut) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT plan_id,revision_no,content_digest FROM nursing_care_plan_revisions WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    if(!digest.equals(r.getString(3)))throw new Refused("command_id_reused");
    revisionOut[0]=r.getInt(2);return r.getObject(1,UUID.class);
   }
  }
 }
 private static void insertRevision(Connection c,TrustedAccessContext a,UUID planId,int no,UUID command,boolean initial,String json,String digest,String authRef,Instant now) throws SQLException {
  NursingDb.exec(c,"INSERT INTO nursing_care_plan_revisions (tenant_id,facility_id,plan_id,revision_no,command_id,is_initial,content,content_digest,status,authorization_ref,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,?::jsonb,?,'PROPOSED',?,?,?)",
   a.tenantId(),a.facilityId(),planId,no,command,initial,json,digest,authRef,a.actorId(),now);
 }
 private static void bump(Connection c,UUID planId,String status,int latest,Integer approved,long expectedVersion) throws SQLException {
  if(NursingDb.exec(c,"UPDATE nursing_care_plans SET status=?,latest_revision=?,approved_revision=?,version=version+1 WHERE plan_id=? AND version=?",status,latest,approved,planId,expectedVersion)!=1)throw new Refused("version_conflict");
 }
 private static void expect(Plan p,long expectedVersion){if(p.version()!=expectedVersion)throw new Refused("version_conflict");}

 /** The right to decide on anyone's plan, or at least the right to write plans, whose own plan needs no second person unless the hospital asks for one. */
 private static boolean decides(TrustedAccessContext a,String right){
  if(a.capabilities().contains(right))return true;
  if(!a.capabilities().contains("nursing_plan:write"))throw new Refused("permission_denied");
  return false;
 }
 private static void mayDecide(Connection c,TrustedAccessContext a,UUID proposer,boolean decides) throws SQLException {
  if(!a.actorId().equals(proposer)){if(!decides)throw new Refused("permission_denied");}
  else if(CarePlanSettings.secondPerson(c,a))throw new Refused("maker_checker_violation");
 }

 // ---- commands ----
 public Result createDraft(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,Object content,Instant now){
  NursingDb.need(a,"nursing_plan:write");
  Map<String,Object> body=validate(content);String json=NursingJson.canonical(body),digest=NursingJson.sha256(json);
  return NursingDb.tx(connections,c->{
   int[] rev={0};UUID existing=null;
   try(PreparedStatement s=c.prepareStatement("SELECT plan_id,patient_id,encounter_id FROM nursing_care_plans WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!patient.equals(r.getObject(2,UUID.class))||!encounter.equals(r.getObject(3,UUID.class)))throw new Refused("command_id_reused");existing=r.getObject(1,UUID.class);
    }}
   }
   if(existing!=null){
    try(PreparedStatement s=c.prepareStatement("SELECT content_digest FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=1")){
     s.setQueryTimeout(5);s.setObject(1,existing);try(ResultSet r=s.executeQuery()){r.next();if(!digest.equals(r.getString(1)))throw new Refused("command_id_reused");}
    }
    return current(c,existing,true);
   }
   context.requireInpatient(a,encounter,patient);
   NursingDb.checkPatient(c,a,patient);
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_care_plans (tenant_id,facility_id,plan_id,command_id,patient_id,encounter_id,status,latest_revision,approved_revision,version,authorization_ref,created_by,created_at) VALUES (?,?,?,?,?,?,'DRAFT',1,NULL,1,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,patient,encounter,authRef,a.actorId(),now);
   UUID revCommand=UUID.randomUUID();
   insertRevision(c,a,id,1,revCommand,true,json,digest,authRef,now);
   NursingDb.outbox(c,a,"nursing_care_plan",id,1,"nursing_care_plan.drafted",command,authRef,null);
   return new Result(id,1,1,"DRAFT",false);
  });
 }

 /** While the plan is still a draft, a new draft revision replaces the pending one (the earlier one is kept, marked SUPERSEDED). */
 public Result reviseDraft(TrustedAccessContext a,UUID command,UUID planId,long expectedVersion,Object content,Instant now){
  NursingDb.need(a,"nursing_plan:write");
  Map<String,Object> body=validate(content);String json=NursingJson.canonical(body),digest=NursingJson.sha256(json);
  return NursingDb.tx(connections,c->{
   Plan p=lock(c,planId);
   int[] rev={0};UUID done=planOfRevisionCommand(c,command,digest,rev);
   if(done!=null){if(!done.equals(planId))throw new Refused("command_id_reused");return current(c,planId,true);}
   if(!"DRAFT".equals(p.status()))throw new Refused("plan_not_draft");
   expect(p,expectedVersion);
   NursingDb.exec(c,"UPDATE nursing_care_plan_revisions SET status='SUPERSEDED',superseded_at=? WHERE plan_id=? AND status='PROPOSED'",now,planId);
   int no=p.latest()+1;insertRevision(c,a,planId,no,command,true,json,digest,authRef,now);
   bump(c,planId,"DRAFT",no,null,expectedVersion);
   NursingDb.outbox(c,a,"nursing_care_plan",planId,expectedVersion+1,"nursing_care_plan.draft_revised",command,authRef,null);
   return new Result(planId,no,expectedVersion+1,"DRAFT",false);
  });
 }

 /** First publication: DRAFT -> ACTIVE by its author, or by another person only when the hospital asks for that (CarePlanSettings; the database CHECK reads the same setting). A plan with no goal and no activity is refused. */
 public Result publish(TrustedAccessContext a,UUID command,UUID planId,long expectedVersion,Instant now){
  boolean decides=decides(a,"nursing_plan:publish");
  return NursingDb.tx(connections,c->{
   Plan p=lock(c,planId);
   try(PreparedStatement s=c.prepareStatement("SELECT revision_no FROM nursing_care_plan_revisions WHERE decision_command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);try(ResultSet r=s.executeQuery()){if(r.next())return current(c,planId,true);}
   }
   if(!"DRAFT".equals(p.status()))throw new Refused("plan_not_draft");
   expect(p,expectedVersion);
   String content;
   try(PreparedStatement s=c.prepareStatement("SELECT content::text FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=? AND status='PROPOSED' FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,planId);s.setInt(2,p.latest());
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("revision_not_pending");content=r.getString(1);}
   }
   Object parsed=NursingJson.parse(content.getBytes(java.nio.charset.StandardCharsets.UTF_8));
   if(!(parsed instanceof Map<?,?> m)||(!m.containsKey("goals")&&!m.containsKey("activities")))throw new Refused("plan_empty");
   try(PreparedStatement s=c.prepareStatement("SELECT proposed_by FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=?")){
    s.setQueryTimeout(5);s.setObject(1,planId);s.setInt(2,p.latest());
    try(ResultSet r=s.executeQuery()){r.next();mayDecide(c,a,r.getObject(1,UUID.class),decides);}
   }
   if(NursingDb.exec(c,"UPDATE nursing_care_plan_revisions SET status='APPROVED',decided_by=?,decided_at=?,decision_command_id=?,decision_authorization_ref=? WHERE plan_id=? AND revision_no=? AND status='PROPOSED'",a.actorId(),now,command,authRef,planId,p.latest())!=1)throw new Refused("revision_not_pending");
   bump(c,planId,"ACTIVE",p.latest(),p.latest(),expectedVersion);
   NursingDb.outbox(c,a,"nursing_care_plan",planId,expectedVersion+1,"nursing_care_plan.published",command,authRef,null);
   return new Result(planId,p.latest(),expectedVersion+1,"ACTIVE",false);
  });
 }

 /** Propose a revision of an ACTIVE plan: the plan becomes REVISED until a different person reviews it. */
 public Result proposeRevision(TrustedAccessContext a,UUID command,UUID planId,long expectedVersion,int baseRevision,Object content,Instant now){
  NursingDb.need(a,"nursing_plan:write");
  Map<String,Object> body=validate(content);String json=NursingJson.canonical(body),digest=NursingJson.sha256(json);
  return NursingDb.tx(connections,c->{
   Plan p=lock(c,planId);
   int[] rev={0};UUID done=planOfRevisionCommand(c,command,digest,rev);
   if(done!=null){if(!done.equals(planId))throw new Refused("command_id_reused");return current(c,planId,true);}
   if("REVISED".equals(p.status()))throw new Refused("revision_pending");
   if(!"ACTIVE".equals(p.status()))throw new Refused("plan_not_active");
   expect(p,expectedVersion);
   if(p.approved()==null||p.approved()!=baseRevision)throw new Refused("stale_base_revision");
   int no=p.latest()+1;insertRevision(c,a,planId,no,command,false,json,digest,authRef,now);
   bump(c,planId,"REVISED",no,p.approved(),expectedVersion);
   NursingDb.outbox(c,a,"nursing_care_plan",planId,expectedVersion+1,"nursing_care_plan.revision_proposed",command,authRef,null);
   return new Result(planId,no,expectedVersion+1,"REVISED",false);
  });
 }

 /** M10-S05: the pending revision is approved or rejected, by a different person when the hospital asks for one. Approval supersedes the previously approved revision atomically. */
 public Result review(TrustedAccessContext a,UUID command,UUID planId,int revisionNo,long expectedVersion,boolean approve,String reasonCode,Instant now){
  boolean decides=decides(a,"nursing_plan:review");
  if(!approve)NursingDb.reason(reasonCode);else if(reasonCode!=null)NursingDb.reason(reasonCode);
  return NursingDb.tx(connections,c->{
   Plan p=lock(c,planId);
   try(PreparedStatement s=c.prepareStatement("SELECT revision_no FROM nursing_care_plan_revisions WHERE decision_command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);try(ResultSet r=s.executeQuery()){if(r.next()){if(r.getInt(1)!=revisionNo)throw new Refused("command_id_reused");return current(c,planId,true);}}
   }
   if(!"REVISED".equals(p.status()))throw new Refused("revision_not_pending");
   expect(p,expectedVersion);
   UUID proposer;
   try(PreparedStatement s=c.prepareStatement("SELECT proposed_by,status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,planId);s.setInt(2,revisionNo);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if(!"PROPOSED".equals(r.getString(2)))throw new Refused("revision_not_pending");proposer=r.getObject(1,UUID.class);}
   }
   mayDecide(c,a,proposer,decides);
   if(approve){
    NursingDb.exec(c,"UPDATE nursing_care_plan_revisions SET status='SUPERSEDED',superseded_at=? WHERE plan_id=? AND status='APPROVED'",now,planId);
    if(NursingDb.exec(c,"UPDATE nursing_care_plan_revisions SET status='APPROVED',decided_by=?,decided_at=?,decision_command_id=?,decision_authorization_ref=?,decision_reason_code=? WHERE plan_id=? AND revision_no=? AND status='PROPOSED'",a.actorId(),now,command,authRef,reasonCode,planId,revisionNo)!=1)throw new Refused("revision_not_pending");
    bump(c,planId,"ACTIVE",p.latest(),revisionNo,expectedVersion);
   }else{
    if(NursingDb.exec(c,"UPDATE nursing_care_plan_revisions SET status='REJECTED',decided_by=?,decided_at=?,decision_command_id=?,decision_authorization_ref=?,decision_reason_code=? WHERE plan_id=? AND revision_no=? AND status='PROPOSED'",a.actorId(),now,command,authRef,reasonCode,planId,revisionNo)!=1)throw new Refused("revision_not_pending");
    bump(c,planId,"ACTIVE",p.latest(),p.approved(),expectedVersion);
   }
   NursingDb.outbox(c,a,"nursing_care_plan",planId,expectedVersion+1,approve?"nursing_care_plan.revision_approved":"nursing_care_plan.revision_rejected",command,authRef,null);
   return new Result(planId,p.latest(),expectedVersion+1,"ACTIVE",false);
  });
 }

 /** Complete (ACTIVE only) or cancel (DRAFT/ACTIVE/REVISED). Refused while tasks of the plan are still open or awaiting verification. */
 public Result close(TrustedAccessContext a,UUID command,UUID planId,long expectedVersion,boolean complete,String reasonCode,Instant now){
  NursingDb.need(a,"nursing_plan:close");NursingDb.reason(reasonCode);
  return NursingDb.tx(connections,c->{
   Plan p=lock(c,planId);
   if(command.equals(p.closeCommand()))return current(c,planId,true);
   if(complete?!"ACTIVE".equals(p.status()):!Set.of("DRAFT","ACTIVE","REVISED").contains(p.status()))throw new Refused("plan_state");
   expect(p,expectedVersion);
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM nursing_tasks WHERE care_plan_id=? AND (status IN ('PLANNED','ASSIGNED') OR (status='PERFORMED' AND requires_verification))")){
    s.setQueryTimeout(5);s.setObject(1,planId);try(ResultSet r=s.executeQuery()){r.next();if(r.getLong(1)>0)throw new Refused("open_tasks_exist");}
   }
   NursingDb.exec(c,"UPDATE nursing_care_plan_revisions SET status='SUPERSEDED',superseded_at=? WHERE plan_id=? AND status='PROPOSED'",now,planId);
   String to=complete?"COMPLETED":"CANCELLED";
   if(NursingDb.exec(c,"UPDATE nursing_care_plans SET status=?,version=version+1,closed_by=?,closed_at=?,close_reason_code=?,close_command_id=? WHERE plan_id=? AND version=?",to,a.actorId(),now,reasonCode,command,planId,expectedVersion)!=1)throw new Refused("version_conflict");
   NursingDb.outbox(c,a,"nursing_care_plan",planId,expectedVersion+1,complete?"nursing_care_plan.completed":"nursing_care_plan.cancelled",command,authRef,null);
   return new Result(planId,p.latest(),expectedVersion+1,to,false);
  });
 }

 // ---- reads ----
 public Map<String,Object> get(TrustedAccessContext a,UUID planId){
  NursingDb.need(a,"nursing_plan:read");
  return NursingDb.tx(connections,c->{
   Map<String,Object> m=new LinkedHashMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT patient_id,encounter_id,status,latest_revision,approved_revision,version,created_by,created_at,closed_by,closed_at,close_reason_code FROM nursing_care_plans WHERE plan_id=?")){
    s.setQueryTimeout(5);s.setObject(1,planId);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     m.put("planId",planId.toString());m.put("resourceType","CarePlan");m.put("patientId",r.getString(1));m.put("encounterId",r.getString(2));m.put("status",r.getString(3));m.put("intent","plan");m.put("latestRevision",r.getInt(4));m.put("approvedRevision",r.getObject(5)==null?null:r.getInt(5));
     m.put("version",r.getLong(6));m.put("createdBy",r.getString(7));m.put("createdAt",NursingDb.iso(r,8));m.put("closedBy",r.getString(9));m.put("closedAt",NursingDb.iso(r,10));m.put("closeReasonCode",r.getString(11));
    }
   }
   List<Object> revs=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT revision_no,status,is_initial,content::text,proposed_by,proposed_at,decided_by,decided_at,decision_reason_code,superseded_at FROM nursing_care_plan_revisions WHERE plan_id=? ORDER BY revision_no")){
    s.setQueryTimeout(5);s.setObject(1,planId);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> v=new LinkedHashMap<>();v.put("revision",r.getInt(1));v.put("status",r.getString(2));v.put("initial",r.getBoolean(3));
     v.put("content",NursingJson.parse(r.getString(4).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
     v.put("proposedBy",r.getString(5));v.put("proposedAt",NursingDb.iso(r,6));v.put("decidedBy",r.getString(7));v.put("decidedAt",NursingDb.iso(r,8));v.put("decisionReasonCode",r.getString(9));v.put("supersededAt",NursingDb.iso(r,10));revs.add(v);
    }}
   }
   m.put("revisions",revs);m.put("secondPerson",CarePlanSettings.secondPerson(c,a));
   return m;
  });
 }

 /** Facility queue of plans waiting for a second person: drafts to publish and proposed revisions (M10-S05). Read only; maker-checker stays on the commands. */
 public List<Map<String,Object>> awaitingDecision(TrustedAccessContext a){
  NursingDb.need(a,"nursing_plan:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT p.plan_id,p.patient_id,p.encounter_id,p.status,p.version,r.content->>'title',r.proposed_at FROM nursing_care_plans p JOIN nursing_care_plan_revisions r ON r.plan_id=p.plan_id AND r.revision_no=p.latest_revision WHERE p.status IN ('DRAFT','REVISED') AND r.status='PROPOSED' ORDER BY r.proposed_at,p.plan_id LIMIT 100")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("planId",r.getString(1));m.put("patientId",r.getString(2));m.put("encounterId",r.getString(3));m.put("status",r.getString(4));m.put("version",r.getLong(5));m.put("title",r.getString(6));m.put("proposedAt",NursingDb.iso(r,7));out.add(m);
    }}
   }
   return out;
  });
 }

 /** 3-nurse.html Reports > Ward "Care plans" ring: how many plans of the caller's facility are in each status. Row-level security scopes
  *  the rows to the session's tenant and facility; nothing about a patient is returned, only counts. */
 public List<Map<String,Object>> statusCounts(TrustedAccessContext a){
  NursingDb.need(a,"nursing_plan:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT status,count(*) FROM nursing_care_plans GROUP BY status ORDER BY status")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("status",r.getString(1));m.put("count",r.getLong(2));out.add(m);}}
   }
   return out;
  });
 }

 /** The open care plans of several stays with the title and review date of the newest revision, oldest plan first (Inpatients page). Row-level security scopes the rows, as for {@link #forEncounter} and {@link #get}. */
 public List<Map<String,Object>> openOf(TrustedAccessContext a,List<UUID> encounters){
  NursingDb.need(a,"nursing_plan:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT p.plan_id,p.patient_id,p.encounter_id,p.status,p.version,r.content->>'title',r.content->>'reviewDate' FROM nursing_care_plans p JOIN nursing_care_plan_revisions r ON r.tenant_id=p.tenant_id AND r.facility_id=p.facility_id AND r.plan_id=p.plan_id AND r.revision_no=p.latest_revision "
     +"WHERE p.encounter_id=ANY(?) AND p.status NOT IN ('COMPLETED','CANCELLED') ORDER BY p.created_at,p.plan_id LIMIT 500")){
    s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("uuid",encounters.toArray()));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("planId",r.getString(1));m.put("patientId",r.getString(2));m.put("encounterId",r.getString(3));m.put("status",r.getString(4));m.put("version",r.getLong(5));m.put("title",r.getString(6));m.put("reviewDate",r.getString(7));out.add(m);
    }}
   }
   return out;
  });
 }

 /** The plans of one stay, oldest first, without their content. Needs nursing_plan:read. */
 public List<Map<String,Object>> forEncounter(TrustedAccessContext a,UUID encounter){
  NursingDb.need(a,"nursing_plan:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT plan_id,status,latest_revision,approved_revision,version,created_at FROM nursing_care_plans WHERE encounter_id=? ORDER BY created_at,plan_id LIMIT 200")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("planId",r.getString(1));m.put("status",r.getString(2));m.put("latestRevision",r.getInt(3));m.put("approvedRevision",r.getObject(4)==null?null:r.getInt(4));m.put("version",r.getLong(5));m.put("createdAt",NursingDb.iso(r,6));out.add(m);
    }}
   }
   return out;
  });
 }
}
