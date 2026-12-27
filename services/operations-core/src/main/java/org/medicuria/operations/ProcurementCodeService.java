package org.medicuria.operations;

import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M21 governed code references: urgency, department, delivery need and payment terms (V045). The vocabularies are hospital
 * decisions: nothing is seeded. A proposal takes effect only when a different actor activates it, and a later activated
 * version can retire a code. Everything runs in OperationsStore.scoped (restricted non-owner role, FORCE RLS, scope from the
 * verified workforce grant only). {@link #requireCodes} is the fail-closed reference check used by the workflow guards.
 */
@Service
public final class ProcurementCodeService {
 /** Set name to the requisition field that references it. */
 static final Map<String,String> SETS;
 static{
  Map<String,String> m=new LinkedHashMap<>();
  m.put("URGENCY","urgencyCode");m.put("DEPARTMENT","departmentCode");m.put("DELIVERY_NEED","deliveryNeedCode");m.put("PAYMENT_TERMS","paymentTermsCode");
  SETS=Collections.unmodifiableMap(m);
 }
 private static final String CODE="[A-Za-z0-9][A-Za-z0-9_.-]{0,63}";
 private static final String ACTIVE="SELECT code,version,label_en,label_fr FROM (SELECT DISTINCT ON (p.code) p.code,p.version,p.active,p.label_en,p.label_fr "+
  "FROM medicuria_operations.procurement_code_proposals p JOIN medicuria_operations.procurement_code_activations a "+
  "ON a.proposal_id=p.proposal_id AND a.cell_id=p.cell_id AND a.facility_id=p.facility_id "+
  "WHERE p.cell_id=? AND p.facility_id=? AND p.code_set=? ORDER BY p.code,p.version DESC) e WHERE active ORDER BY code";
 public record ProposalRequest(String code,Boolean active,String labelEn,String labelFr,String reason,UUID commandId){}
 public record ActivationRequest(String reason,UUID commandId){}
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public ProcurementCodeService(OperationsStore store,JdbcTemplate jdbc){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);
 }
 private static String text(String value,int max,boolean required){
  String s=value==null?"":value.trim();
  if((required&&s.isEmpty())||s.length()>max||s.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_code_proposal");
  return s.isEmpty()?null:s;
 }
 private static void set(String codeSet){if(codeSet==null||!SETS.containsKey(codeSet))throw new WorkflowViolation("not_found");}

 /** The code sets, their versions and their history. Needs m21:read, or m21:configure to change them. */
 public Map<String,Object> view(OperationWorkflow.Actor actor){
  actor.requireAny("m21:read","m21:configure","m21:settings_manage");
  return store.scoped(actor,()->viewOf(actor));
 }
 /** The hospital's choice (purchasing_rules_need_second_person = 0): who proposes may also put it in force. PostgreSQL reads the same setting (V1725). */
 private boolean one(OperationWorkflow.Actor a){return SecondPerson.oneMay(jdbc,a,"M21",SecondPerson.RULES);}
 /** The same view inside a running transaction, returned after every change. */
 private Map<String,Object> viewOf(OperationWorkflow.Actor a){
  List<Map<String,Object>> sets=new ArrayList<>();
  for(var e:SETS.entrySet()){
   var active=jdbc.queryForList(ACTIVE,a.cell(),a.facility(),e.getKey());
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("codeSet",e.getKey());s.put("field",e.getValue());s.put("configured",!active.isEmpty());s.put("active",active);
   sets.add(s);
  }
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("sets",sets);
  boolean own=one(a);
  out.put("ownDecisionAllowed",own);
  out.put("note","Code sets are hospital configuration and ship empty. An empty set leaves its field optional; a code takes effect only after "+(own?"it is activated; the hospital lets the person who proposed it do so.":"a different actor activates it."));
  out.put("versions",jdbc.queryForList("SELECT p.code_set,p.code,p.version,p.active,p.label_en,p.label_fr,p.reason,p.proposed_by,p.proposed_at,"+
   "a.activated_by,a.activated_at,(a.proposal_id IS NOT NULL) AS activated FROM medicuria_operations.procurement_code_proposals p "+
   "LEFT JOIN medicuria_operations.procurement_code_activations a ON a.proposal_id=p.proposal_id AND a.cell_id=p.cell_id AND a.facility_id=p.facility_id "+
   "WHERE p.cell_id=? AND p.facility_id=? ORDER BY p.proposed_at DESC,p.code_set,p.code LIMIT 200",a.cell(),a.facility()));
  out.put("audit",jdbc.queryForList("SELECT code_set,code,version,event,active,reason,actor_id,occurred_at FROM medicuria_operations.procurement_code_audit "+
   "WHERE cell_id=? AND facility_id=? ORDER BY occurred_at DESC,event LIMIT 200",a.cell(),a.facility()));
  return out;
 }

 /** Maker step: records a proposed version of one code. It changes nothing in force. active=false proposes retirement. */
 public Map<String,Object> propose(OperationWorkflow.Actor actor,String codeSet,ProposalRequest r){
  try{return proposeOnce(actor,codeSet,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 /** Proposes a code, or the retirement of an active one. Needs m21:configure or m21:settings_manage. The same proposal sent again by the same person changes nothing. */
 private Map<String,Object> proposeOnce(OperationWorkflow.Actor actor,String codeSet,ProposalRequest r){
  actor.requireAny("m21:configure","m21:settings_manage");
  set(codeSet);
  if(r==null||r.active()==null||r.code()==null||!r.code().matches(CODE))throw new WorkflowViolation("invalid_code_proposal");
  String reason=text(r.reason(),500,true),en=text(r.labelEn(),160,r.active()),fr=text(r.labelFr(),160,r.active());
  return store.scoped(actor,()->{
   var last=jdbc.queryForList("SELECT version,active,label_en,label_fr,reason,proposed_by FROM medicuria_operations.procurement_code_proposals "+
    "WHERE cell_id=? AND facility_id=? AND code_set=? AND code=? ORDER BY version DESC LIMIT 1",actor.cell(),actor.facility(),codeSet,r.code());
   int next=1;
   if(!last.isEmpty()){
    var l=last.getFirst();
    if(r.active().equals(l.get("active"))&&Objects.equals(en,l.get("label_en"))&&Objects.equals(fr,l.get("label_fr"))&&
      reason.equals(l.get("reason"))&&actor.actor().equals(l.get("proposed_by")))return viewOf(actor); // idempotent replay
    next=((Number)l.get("version")).intValue()+1;
   }
   if(!r.active()&&jdbc.queryForList(ACTIVE,actor.cell(),actor.facility(),codeSet).stream().noneMatch(c->r.code().equals(c.get("code"))))
    throw new WorkflowViolation("code_not_active");
   jdbc.update("INSERT INTO medicuria_operations.procurement_code_proposals (proposal_id,cell_id,facility_id,code_set,code,version,active,label_en,label_fr,reason,proposed_by) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),actor.cell(),actor.facility(),codeSet,r.code(),next,r.active(),en,fr,reason,actor.actor());
   return viewOf(actor);
  });
 }

 /** Checker step: a DIFFERENT actor activates a proposed version, or the same one where the hospital allows it (purchasing_rules_need_second_person = 0; also enforced by trigger m21_code_activation_check). */
 public Map<String,Object> activate(OperationWorkflow.Actor actor,String codeSet,String code,int version,ActivationRequest r){
  try{return activateOnce(actor,codeSet,code,version,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 /**
  * Puts a proposed version in force. Needs m21:configure or m21:settings_manage and a person other than the proposer, unless the hospital lets one person do both. A version older than one already activated is
  * refused.
  */
 private Map<String,Object> activateOnce(OperationWorkflow.Actor actor,String codeSet,String code,int version,ActivationRequest r){
  actor.requireAny("m21:configure","m21:settings_manage");
  set(codeSet);
  if(code==null||!code.matches(CODE))throw new WorkflowViolation("not_found");
  String reason=text(r==null?null:r.reason(),500,true);
  return store.scoped(actor,()->{
   var p=jdbc.queryForList("SELECT proposal_id,proposed_by FROM medicuria_operations.procurement_code_proposals WHERE cell_id=? AND facility_id=? AND code_set=? AND code=? AND version=?",
    actor.cell(),actor.facility(),codeSet,code,version);
   if(p.isEmpty())throw new WorkflowViolation("not_found");
   UUID id=(UUID)p.getFirst().get("proposal_id");
   var done=jdbc.queryForList("SELECT activated_by FROM medicuria_operations.procurement_code_activations WHERE proposal_id=?",id);
   if(!done.isEmpty()){
    if(actor.actor().equals(done.getFirst().get("activated_by")))return viewOf(actor); // idempotent replay
    throw new WorkflowViolation("code_already_activated");
   }
   boolean alone=actor.actor().equals(p.getFirst().get("proposed_by"));
   if(alone&&!one(actor))throw new WorkflowViolation("maker_checker_denied");
   Long newer=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_code_activations WHERE cell_id=? AND facility_id=? AND code_set=? AND code=? AND version>=?",
    Long.class,actor.cell(),actor.facility(),codeSet,code,version);
   if(newer!=null&&newer>0)throw new WorkflowViolation("code_version_superseded");
   jdbc.update("INSERT INTO medicuria_operations.procurement_code_activations (proposal_id,cell_id,facility_id,code_set,code,version,activated_by,reason) VALUES (?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),codeSet,code,version,actor.actor(),reason);
   // A second audit row says that the person who proposed it also put it in force.
   if(alone)SecondPerson.audit(jdbc,actor,"M21",null,"PURCHASING_CODE_ACTIVATED_WITHOUT_SECOND_PERSON",r.commandId(),codeSet+"|"+code+"|"+version);
   return viewOf(actor);
  });
 }

 /**
  * Fail-closed reference check inside the transition transaction. A referenced code must be active in this facility, including
  * when the set is empty. An absent reference is accepted only while the set has no active code, as an unset policy is.
  */
 static void requireCodes(JdbcTemplate jdbc,OperationWorkflow.Item item,List<String> sets){
  for(String set:sets){
   Object raw=item.fields().get(SETS.get(set));
   List<String> active=jdbc.queryForList(ACTIVE,item.cell(),item.facility(),set).stream().map(r->(String)r.get("code")).toList();
   if(raw==null){
    if(!active.isEmpty())throw new WorkflowViolation("governed_code_required");
   }else if(!(raw instanceof String s)||!active.contains(s))throw new WorkflowViolation("code_not_active");
  }
 }
}
