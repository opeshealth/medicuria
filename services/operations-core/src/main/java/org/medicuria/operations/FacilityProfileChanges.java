package org.medicuria.operations;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.ManagementNotices;
import org.medicuria.operations.api.SystemMessages;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Changes of the hospital profile that wait for another person: proposed, then approved, refused or taken back. One change waits at a time.
 * Who may propose or save is a hospital setting (M29Approvals). Nobody decides their own change; the database refuses it as well (V1421).
 * An approved change becomes the next version of the profile in the same transaction, made by the person who proposed it.
 */
@Service
public final class FacilityProfileChanges {
 private static final int DECIDED_SHOWN=20;
 /** was and now are null for the logo and the seal: the page draws those pictures from the profile and from values. */
 public record FieldChange(String field,Object was,Object now){}
 /** outdated: the profile was changed after this was proposed, so it can only be refused or taken back. */
 public record Waiting(UUID proposalId,long baseVersion,boolean outdated,String reason,List<FieldChange> changes,FacilityProfileService.Values values,
  UUID proposedBy,String proposedAt,boolean mine,boolean mayDecide){}
 public record Decided(UUID proposalId,String state,List<String> changedFields,String reason,UUID proposedBy,String proposedAt,
  UUID decidedBy,String decidedAt,String note,Long appliedVersion){}
 /** What the caller may do with the profile now, the change that waits (or null), and the last decided ones, newest first. */
 public record Changes(boolean canSave,boolean canPropose,boolean canDecide,boolean secondPerson,long directorMayChange,Waiting waiting,List<Decided> decided){}
 public record Decision(String decision,String note,UUID commandId){}
 private record Row(UUID id,long base,String values,List<String> fields,String reason,UUID command,String digest,UUID by,String at,String state,
  UUID decidedBy,String decidedAt,UUID decisionCommand,String note,Long applied){}
 private static final Map<String,String> STATE=Map.of("APPROVE","APPROVED","REFUSE","REFUSED","WITHDRAW","WITHDRAWN");
 private static final Set<String> PICTURES=Set.of("logo","seal");

 private final OperationsStore store;private final JdbcTemplate jdbc;private final FacilityProfileService profile;private final JsonMapper json;
 private final ManagementNotices notices;private final SystemMessages messages;
 public FacilityProfileChanges(OperationsStore store,JdbcTemplate jdbc,FacilityProfileService profile,JsonMapper json,ManagementNotices notices,SystemMessages messages){
  this.store=store;this.jdbc=jdbc;this.profile=profile;this.json=json;this.notices=notices;this.messages=messages;
 }

 public Changes changes(OperationWorkflow.Actor actor){
  actor.require("m29:read");
  return store.scoped(actor,()->view(actor));
 }

 /** Proposes a change. It takes effect only when another person approves it. */
 public Changes propose(OperationWorkflow.Actor actor,FacilityProfileService.ChangeRequest request){
  if(!administers(actor)&&!approves(actor))actor.require("m29:settings_manage");
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(request.expectedVersion()==null||request.expectedVersion()<0)throw new WorkflowViolation("invalid_facility_profile");
  String reason=FacilityProfileService.text(request.reason(),3,200,true);
  var next=FacilityProfileService.validate(request.values());
  String digest=store.sha(store.encode(List.of(request.expectedVersion(),reason,next)));
  return store.scoped(actor,()->{
   profile.lock(actor);
   if(!mayPropose(actor))throw new WorkflowViolation("permission_denied");
   var replay=jdbc.queryForList("SELECT request_digest FROM medicuria_operations.facility_profile_proposals WHERE cell_id=? AND facility_id=? AND proposed_by=? AND command_id=?",
    String.class,actor.cell(),actor.facility(),actor.actor(),request.commandId());
   if(!replay.isEmpty()){
    if(!digest.equals(replay.getFirst()))throw new WorkflowViolation("idempotency_collision");
    return view(actor);
   }
   if(!waitingRows(actor).isEmpty())throw new WorkflowViolation("change_waiting_confirmation");
   List<String> changed=FacilityProfileService.changedSince(profile.load(actor),request.expectedVersion(),next);
   // the audit row is written by a trigger in this transaction
   jdbc.update(c->{
    var s=c.prepareStatement("INSERT INTO medicuria_operations.facility_profile_proposals(cell_id,facility_id,proposal_id,base_version,proposed_values,reason,command_id,request_digest,proposed_by,changed_fields) VALUES(?,?,?,?,?::jsonb,?,?,?,?,?)");
    Object[] v={actor.cell(),actor.facility(),UUID.randomUUID(),request.expectedVersion(),store.encode(next),reason,request.commandId(),digest,actor.actor()};
    for(int i=0;i<v.length;i++)s.setObject(i+1,v[i]);
    s.setArray(v.length+1,c.createArrayOf("text",changed.toArray()));
    return s;
   });
   notices.tellManagement(actor,"M29",request.commandId(),"A change of the hospital profile waits for approval / Une modification du profil de l’hôpital attend une approbation",
    "Open the hospital profile to read the change, then approve or refuse it. / Ouvrez le profil de l’hôpital pour lire la modification, puis approuvez-la ou refusez-la.");
   return view(actor);
  });
 }

 /** Approves or refuses another person's change, or takes back one's own. A refusal needs a reason of 3 to 200 characters. */
 public Changes decide(OperationWorkflow.Actor actor,UUID proposalId,Decision request){
  if(!administers(actor)&&!approves(actor))actor.require("m29:publish");
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String state=request.decision()==null?null:STATE.get(request.decision());
  if(state==null)throw new WorkflowViolation("invalid_facility_profile");
  String note=FacilityProfileService.text(request.note(),3,200,false);
  if(note==null&&"REFUSED".equals(state))throw new WorkflowViolation("reason_required");
  return store.scoped(actor,()->{
   profile.lock(actor);
   Row p=rows(actor,"p.proposal_id=?",proposalId).stream().findFirst().orElseThrow(()->new WorkflowViolation("not_found"));
   if(!"WAITING".equals(p.state())){
    if(!request.commandId().equals(p.decisionCommand())||!actor.actor().equals(p.decidedBy()))throw new WorkflowViolation("decision_already_made");
    if(!state.equals(p.state())||!Objects.equals(note,p.note()))throw new WorkflowViolation("idempotency_collision");
    return view(actor);
   }
   boolean mine=actor.actor().equals(p.by()),takesBack="WITHDRAWN".equals(state);
   if(mine&&!takesBack)throw new WorkflowViolation("maker_checker_denied");
   if(!mine&&takesBack)throw new WorkflowViolation("permission_denied");
   var before=profile.load(actor);
   if("APPROVED".equals(state)&&before.version()!=p.base())throw new WorkflowViolation("stale_version");
   jdbc.update("UPDATE medicuria_operations.facility_profile_proposals SET state=?,decided_by=?,decided_at=clock_timestamp(),decision_command=?,decision_note=? "+
    "WHERE cell_id=? AND facility_id=? AND proposal_id=?",state,actor.actor(),request.commandId(),note,actor.cell(),actor.facility(),p.id());
   if("APPROVED".equals(state))
    profile.insert(actor,new FacilityProfileService.Accepted(p.base()+1,values(p),p.fields(),p.reason(),p.command(),p.digest(),p.by(),p.id(),actor.actor()));
   if(!takesBack){
    boolean yes="APPROVED".equals(state);
    messages.sendToStaff(actor,"M29",request.commandId(),p.by(),
     yes?"Your change of the hospital profile was approved / Votre modification du profil de l’hôpital a été approuvée"
        :"Your change of the hospital profile was refused / Votre modification du profil de l’hôpital a été refusée",
     yes?"The new hospital profile is in force. / Le nouveau profil de l’hôpital est en vigueur."
        :"The profile did not change. Open the hospital profile to read the reason. / Le profil n’a pas changé. Ouvrez le profil de l’hôpital pour lire le motif.","en");
   }
   return view(actor);
  });
 }

 private static boolean administers(OperationWorkflow.Actor a){return a.permissions().contains("m29:settings_manage");}
 private static boolean approves(OperationWorkflow.Actor a){return a.permissions().contains("m29:publish");}
 private boolean mayPropose(OperationWorkflow.Actor a){
  return administers(a)||approves(a)&&M29Approvals.directorMayChangeProfile(jdbc,a)>=M29Approvals.DIRECTOR_PROPOSES;
 }
 private Changes view(OperationWorkflow.Actor a){
  boolean second=M29Approvals.profileNeedsSecondPerson(jdbc,a),decides=administers(a)||approves(a);
  long director=M29Approvals.directorMayChangeProfile(jdbc,a);
  boolean saves=!second&&(administers(a)||approves(a)&&director==M29Approvals.DIRECTOR_SAVES);
  Waiting waiting=waitingRows(a).stream().findFirst().map(p->waiting(a,p,decides)).orElse(null);
  var decided=rows(a,"p.state<>?","WAITING").stream().map(p->new Decided(p.id(),p.state(),p.fields(),p.reason(),p.by(),p.at(),p.decidedBy(),p.decidedAt(),p.note(),p.applied())).toList();
  return new Changes(saves,mayPropose(a),decides,second,director,waiting,decided);
 }
 private Waiting waiting(OperationWorkflow.Actor a,Row p,boolean decides){
  var now=profile.load(a);boolean mine=a.actor().equals(p.by());
  var next=values(p);
  @SuppressWarnings("unchecked") Map<String,Object> was=json.convertValue(FacilityProfileService.inForce(now),Map.class);
  @SuppressWarnings("unchecked") Map<String,Object> then=json.convertValue(next,Map.class);
  var changes=p.fields().stream().map(f->PICTURES.contains(f)?new FieldChange(f,null,null):new FieldChange(f,was.get(f),then.get(f))).toList();
  return new Waiting(p.id(),p.base(),now.version()!=p.base(),p.reason(),changes,next,p.by(),p.at(),mine,decides&&!mine);
 }
 private FacilityProfileService.Values values(Row p){return json.readValue(p.values(),FacilityProfileService.Values.class);}
 private List<Row> waitingRows(OperationWorkflow.Actor a){return rows(a,"p.state=?","WAITING");}
 /** Newest first. condition is a fixed text of this class with one placeholder. */
 private List<Row> rows(OperationWorkflow.Actor a,String condition,Object value){
  return jdbc.query("SELECT p.*,(SELECT v.version FROM medicuria_operations.facility_profile_versions v WHERE v.cell_id=p.cell_id AND v.facility_id=p.facility_id AND v.proposal_id=p.proposal_id) applied "+
   "FROM medicuria_operations.facility_profile_proposals p WHERE p.cell_id=? AND p.facility_id=? AND "+condition+" ORDER BY p.proposed_at DESC,p.proposal_id LIMIT ?",
   (rs,i)->row(rs),a.cell(),a.facility(),value,DECIDED_SHOWN);
 }
 private static Row row(ResultSet r)throws SQLException{
  var decidedAt=r.getTimestamp("decided_at");var applied=(Number)r.getObject("applied");
  return new Row(r.getObject("proposal_id",UUID.class),r.getLong("base_version"),r.getString("proposed_values"),List.of((String[])r.getArray("changed_fields").getArray()),
   r.getString("reason"),r.getObject("command_id",UUID.class),r.getString("request_digest"),r.getObject("proposed_by",UUID.class),r.getTimestamp("proposed_at").toInstant().toString(),
   r.getString("state"),r.getObject("decided_by",UUID.class),decidedAt==null?null:decidedAt.toInstant().toString(),r.getObject("decision_command",UUID.class),
   r.getString("decision_note"),applied==null?null:applied.longValue());
 }
}
