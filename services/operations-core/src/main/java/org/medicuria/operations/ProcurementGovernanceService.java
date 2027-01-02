package org.medicuria.operations;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M21 governance evidence: hospital procurement policy (minimum quotation count as governed
 * configuration), RFQ quotation comparison, supplier contract register, budget commitment report,
 * supplier performance facts and the fail-closed e-invoicing / ERP / credit-note seams.
 * Everything runs in OperationsStore.scoped (restricted non-owner role, FORCE RLS, cell/facility from
 * the verified workforce grant only). Reports are read-only aggregates over authoritative rows: they
 * apply no threshold, rank suppliers by no invented score and never award an order.
 * No external system is contacted.
 */
@Service
public final class ProcurementGovernanceService {
 /** External seams that are intentionally NOT connected. Dispatch always fails closed. */
 static final Set<String> SEAMS=new LinkedHashSet<>(List.of("E_INVOICE","ERP","CREDIT_NOTE"));
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final ProcurementService base;
 public ProcurementGovernanceService(OperationsStore store,JdbcTemplate jdbc,ProcurementService base){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);this.base=Objects.requireNonNull(base);
 }
 /** minQuotes null = "not enforced". Allowed range when set is 1..20; the value is a hospital decision. */
 public record PolicyRequest(Integer minQuotes,String reason,UUID commandId){}
 public record ContractRequest(String contractRef,String currency,Long ceilingMinor,String validFrom,String validUntil,UUID commandId){}

 private static LocalDate date(String s){
  try{return LocalDate.parse(s);}catch(RuntimeException e){throw new WorkflowViolation("invalid_date");}
 }

 // ---- governed policy (maker-checker) ----------------------------------------------------------
 private static final String EFFECTIVE="SELECT p.version,p.min_quotes FROM medicuria_operations.procurement_policy p "+
  "JOIN medicuria_operations.procurement_policy_activations a ON a.policy_id=p.policy_id AND a.cell_id=p.cell_id "+
  "AND a.facility_id=p.facility_id WHERE p.cell_id=? AND p.facility_id=? ORDER BY p.version DESC LIMIT 1";
 /** The buying policy in force, its versions and its history. Needs m21:read, or m21:configure to change it. */
 public Map<String,Object> policy(OperationWorkflow.Actor actor){
  actor.requireAny("m21:read","m21:configure","m21:settings_manage");
  return store.scoped(actor,()->policyView(actor));
 }
 /** The hospital's choice (purchasing_rules_need_second_person = 0): who proposes may also put it in force. PostgreSQL reads the same setting (V1725). */
 private boolean one(OperationWorkflow.Actor a){return SecondPerson.oneMay(jdbc,a,"M21",SecondPerson.RULES);}
 /** The same view inside a running transaction, returned after every change. */
 private Map<String,Object> policyView(OperationWorkflow.Actor a){
  var eff=jdbc.queryForList(EFFECTIVE,a.cell(),a.facility());
  Map<String,Object> out=new LinkedHashMap<>();
  Object min=eff.isEmpty()?null:eff.getFirst().get("min_quotes");
  out.put("minQuotes",min);
  out.put("activeVersion",eff.isEmpty()?null:eff.getFirst().get("version"));
  out.put("minQuotesEnforced",min!=null);
  boolean own=one(a);
  out.put("ownDecisionAllowed",own);
  out.put("note","Minimum quotation count is a hospital policy. Empty means not enforced; no default is shipped. A proposal takes effect only after "+(own?"it is activated; the hospital lets the person who proposed it do so.":"a different actor activates it."));
  out.put("versions",jdbc.queryForList("SELECT p.version,p.min_quotes,p.reason,p.set_by AS proposed_by,p.set_at AS proposed_at,"+
   "a.activated_by,a.activated_at,(a.policy_id IS NOT NULL) AS activated FROM medicuria_operations.procurement_policy p "+
   "LEFT JOIN medicuria_operations.procurement_policy_activations a ON a.policy_id=p.policy_id AND a.cell_id=p.cell_id AND a.facility_id=p.facility_id "+
   "WHERE p.cell_id=? AND p.facility_id=? ORDER BY p.version DESC LIMIT 50",a.cell(),a.facility()));
  out.put("audit",jdbc.queryForList("SELECT version,event,min_quotes,reason,actor_id,occurred_at FROM medicuria_operations.procurement_policy_audit "+
   "WHERE cell_id=? AND facility_id=? ORDER BY occurred_at DESC,event LIMIT 100",a.cell(),a.facility()));
  return out;
 }
 /** Maker step: records a PROPOSED version. It does not change the rule in force. */
 public Map<String,Object> setPolicy(OperationWorkflow.Actor actor,PolicyRequest r){
  try{return setPolicyOnce(actor,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 /**
  * Proposes a minimum number of quotations; empty means none is asked. Needs m21:configure or m21:settings_manage. The same proposal sent again by the same person
  * changes nothing.
  */
 private Map<String,Object> setPolicyOnce(OperationWorkflow.Actor actor,PolicyRequest r){
  actor.requireAny("m21:configure","m21:settings_manage");
  String reason=r==null||r.reason()==null?"":r.reason().trim();
  if(r==null||reason.isEmpty()||reason.length()>500||reason.chars().anyMatch(c->c<32)||
    (r.minQuotes()!=null&&(r.minQuotes()<1||r.minQuotes()>20)))
   throw new WorkflowViolation("invalid_policy");
  return store.scoped(actor,()->{
   var last=jdbc.queryForList("SELECT version,min_quotes,reason,set_by FROM medicuria_operations.procurement_policy "+
    "WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",actor.cell(),actor.facility());
   int next=1;
   if(!last.isEmpty()){
    var l=last.getFirst();
    Object lm=l.get("min_quotes");
    boolean same=Objects.equals(lm==null?null:((Number)lm).intValue(),r.minQuotes())&&reason.equals(l.get("reason"))&&
     actor.actor().equals(l.get("set_by"));
    if(same)return policyView(actor); // idempotent replay
    next=((Number)l.get("version")).intValue()+1;
   }
   jdbc.update("INSERT INTO medicuria_operations.procurement_policy (policy_id,cell_id,facility_id,version,min_quotes,reason,set_by) "+
    "VALUES (?,?,?,?,?,?,?)",UUID.randomUUID(),actor.cell(),actor.facility(),next,r.minQuotes(),reason,actor.actor());
   return policyView(actor);
  });
 }
 public record ActivationRequest(String reason,UUID commandId){}
 /** Checker step: a DIFFERENT actor activates a proposed version, or the same one where the hospital allows it (purchasing_rules_need_second_person = 0; also enforced by trigger m21_policy_activation_check). */
 public Map<String,Object> activatePolicy(OperationWorkflow.Actor actor,int version,ActivationRequest r){
  try{return activateOnce(actor,version,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 /**
  * Puts a proposed policy in force. Needs m21:configure or m21:settings_manage and a person other than the proposer, unless the hospital lets one person do both. A version older than one already activated is
  * refused.
  */
 private Map<String,Object> activateOnce(OperationWorkflow.Actor actor,int version,ActivationRequest r){
  actor.requireAny("m21:configure","m21:settings_manage");
  String reason=r==null||r.reason()==null?"":r.reason().trim();
  if(reason.isEmpty()||reason.length()>500||reason.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_policy");
  return store.scoped(actor,()->{
   var p=jdbc.queryForList("SELECT policy_id,set_by FROM medicuria_operations.procurement_policy WHERE cell_id=? AND facility_id=? AND version=?",
    actor.cell(),actor.facility(),version);
   if(p.isEmpty())throw new WorkflowViolation("not_found");
   UUID policyId=(UUID)p.getFirst().get("policy_id");
   var done=jdbc.queryForList("SELECT activated_by FROM medicuria_operations.procurement_policy_activations WHERE policy_id=?",policyId);
   if(!done.isEmpty()){
    if(actor.actor().equals(done.getFirst().get("activated_by")))return policyView(actor); // idempotent replay
    throw new WorkflowViolation("policy_already_activated");
   }
   boolean alone=actor.actor().equals(p.getFirst().get("set_by"));
   if(alone&&!one(actor))throw new WorkflowViolation("maker_checker_denied");
   Long newer=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_policy_activations WHERE cell_id=? AND facility_id=? AND version>=?",
    Long.class,actor.cell(),actor.facility(),version);
   if(newer!=null&&newer>0)throw new WorkflowViolation("policy_version_superseded");
   jdbc.update("INSERT INTO medicuria_operations.procurement_policy_activations (policy_id,cell_id,facility_id,version,activated_by,reason) VALUES (?,?,?,?,?,?)",
    policyId,actor.cell(),actor.facility(),version,actor.actor(),reason);
   // A second audit row says that the person who proposed it also put it in force.
   if(alone)SecondPerson.audit(jdbc,actor,"M21",null,"PURCHASING_POLICY_ACTIVATED_WITHOUT_SECOND_PERSON",r.commandId(),"policy|"+version);
   return policyView(actor);
  });
 }

 // ---- RFQ comparison ---------------------------------------------------------------------------
 /** Side-by-side quotation facts. It recommends nothing: choosing the supplier remains an approver decision. */
 public Map<String,Object> compare(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m21:read");
  return store.scoped(actor,()->{
   base.requisition(actor,itemId);
   var item=jdbc.queryForMap("SELECT fields->>'currency' AS cur,fields->>'amountMinor' AS amt,fields->>'supplierRef' AS sup "+
    "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),itemId);
   String cur=(String)item.get("cur");
   var quotes=jdbc.queryForList("SELECT supplier_ref,quote_ref,amount_minor,currency,valid_until,(valid_until<medicuria_operations.hospital_today()) AS expired "+
    "FROM medicuria_operations.procurement_quotations WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY amount_minor,quote_ref",
    actor.cell(),actor.facility(),itemId);
   List<Map<String,Object>> rows=new ArrayList<>();
   long validCount=0,rank=0,prev=-1,seen=0;
   for(var q:quotes){
    boolean sameCur=cur!=null&&cur.equals(((String)q.get("currency")).trim());
    boolean expired=(Boolean)q.get("expired");
    boolean comparable=sameCur&&!expired;
    long amount=((Number)q.get("amount_minor")).longValue();
    Map<String,Object> row=new LinkedHashMap<>();
    row.put("supplierRef",q.get("supplier_ref").toString());
    row.put("quoteRef",q.get("quote_ref"));
    row.put("amountMinor",amount);
    row.put("currency",((String)q.get("currency")).trim());
    row.put("validUntil",q.get("valid_until").toString());
    row.put("expired",expired);
    row.put("sameCurrencyAsRequisition",sameCur);
    row.put("comparable",comparable);
    if(comparable){
     validCount++;seen++;
     if(amount!=prev){rank=seen;prev=amount;}
     row.put("rank",rank);
    }else row.put("rank",null);
    row.put("isRequisitionSupplier",q.get("supplier_ref").toString().equals(item.get("sup")));
    rows.add(row);
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("itemId",itemId.toString());
   out.put("requisitionCurrency",cur);
   out.put("requisitionAmountMinor",item.get("amt"));
   out.put("quotations",rows);
   out.put("comparableQuotationCount",validCount);
   var pol=jdbc.queryForList(EFFECTIVE,actor.cell(),actor.facility());
   Object min=pol.isEmpty()?null:pol.getFirst().get("min_quotes");
   out.put("policyMinQuotes",min);
   out.put("policyEnforced",min!=null);
   out.put("policySatisfied",min==null?null:validCount>=((Number)min).longValue());
   out.put("awardDecision","APPROVER_DECISION_NOT_AUTOMATED");
   return out;
  });
 }

 // ---- supplier contracts -----------------------------------------------------------------------
 private void requireSupplier(OperationWorkflow.Actor actor,UUID supplierId){
  Long sup=supplierId==null?0L:jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
   "AND id=? AND module_id='M21' AND record_type='SUPPLIER'",Long.class,actor.cell(),actor.facility(),supplierId);
  if(sup==null||sup!=1)throw new WorkflowViolation("not_found");
 }
 /** Records a supplier contract. Two people saving at the same time get a clean refusal, not a database error. */
 public List<Map<String,Object>> recordContract(OperationWorkflow.Actor actor,UUID supplierId,ContractRequest r){
  try{return contract(actor,supplierId,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 /** Needs m21:qualify. The ceiling is in minor units and may be left empty; the same contract reference with other details is refused. */
 private List<Map<String,Object>> contract(OperationWorkflow.Actor actor,UUID supplierId,ContractRequest r){
  actor.require("m21:qualify");
  if(r==null||r.currency()==null||!r.currency().matches("[A-Z]{3}")||
    (r.ceilingMinor()!=null&&(r.ceilingMinor()<0||r.ceilingMinor()>1_000_000_000_000L)))
   throw new WorkflowViolation("invalid_contract");
  ProcurementService.code(r.contractRef());
  LocalDate from=date(r.validFrom()),until=date(r.validUntil());
  if(until.isBefore(from))throw new WorkflowViolation("invalid_contract");
  return store.scoped(actor,()->{
   requireSupplier(actor,supplierId);
   var prior=jdbc.queryForList("SELECT supplier_id,currency,ceiling_minor,valid_from,valid_until FROM medicuria_operations.procurement_supplier_contracts "+
    "WHERE cell_id=? AND facility_id=? AND contract_ref=?",actor.cell(),actor.facility(),r.contractRef());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    Object c=p.get("ceiling_minor");
    if(supplierId.equals(p.get("supplier_id"))&&r.currency().equals(((String)p.get("currency")).trim())&&
      Objects.equals(r.ceilingMinor(),c==null?null:((Number)c).longValue())&&from.toString().equals(p.get("valid_from").toString())&&
      until.toString().equals(p.get("valid_until").toString()))
     return contracts(actor,supplierId);
    throw new WorkflowViolation("contract_conflict");
   }
   jdbc.update("INSERT INTO medicuria_operations.procurement_supplier_contracts (contract_id,cell_id,facility_id,supplier_id,contract_ref,"+
    "currency,ceiling_minor,valid_from,valid_until,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),actor.cell(),
    actor.facility(),supplierId,r.contractRef(),r.currency(),r.ceilingMinor(),java.sql.Date.valueOf(from),java.sql.Date.valueOf(until),actor.actor());
   var s=jdbc.queryForMap("SELECT status,version FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",
    actor.cell(),actor.facility(),supplierId);
   jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,"+
    "to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21','SUPPLIER_CONTRACT_RECORDED',?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),supplierId,s.get("status"),s.get("status"),s.get("version"),actor.actor(),
    r.commandId()==null?UUID.randomUUID():r.commandId(),ProcurementService.sha(supplierId+"|"+r.contractRef()+"|"+r.currency()+"|"+
     r.ceilingMinor()+"|"+from+"|"+until));
   return contracts(actor,supplierId);
  });
 }
 private List<Map<String,Object>> contracts(OperationWorkflow.Actor a,UUID supplierId){
  return jdbc.queryForList("SELECT contract_ref,currency,ceiling_minor,valid_from,valid_until,"+
   "(valid_until<medicuria_operations.hospital_today()) AS expired,(valid_from>medicuria_operations.hospital_today()) AS not_yet_valid FROM medicuria_operations.procurement_supplier_contracts "+
   "WHERE cell_id=? AND facility_id=? AND supplier_id=? ORDER BY valid_from,contract_ref",a.cell(),a.facility(),supplierId);
 }
 /** The contracts of a supplier. Needs m21:read. */
 public List<Map<String,Object>> listContracts(OperationWorkflow.Actor actor,UUID supplierId){
  actor.require("m21:read");
  return store.scoped(actor,()->{requireSupplier(actor,supplierId);return contracts(actor,supplierId);});
 }

 // ---- reports ----------------------------------------------------------------------------------
 /** Per cost centre: limit, committed, remaining and the commitment rows that make up the committed total. */
 public Map<String,Object> budgetCommitments(OperationWorkflow.Actor actor){
  actor.require("m21:read");
  return store.scoped(actor,()->{
   var budgets=jdbc.queryForList("SELECT b.cost_centre,b.currency,b.limit_minor,b.committed_minor,(b.limit_minor-b.committed_minor) AS remaining_minor,"+
    "coalesce(c.n,0) AS commitments,coalesce(c.total,0) AS commitments_total_minor,(coalesce(c.total,0)=b.committed_minor) AS reconciled "+
    "FROM medicuria_operations.procurement_budgets b LEFT JOIN (SELECT cell_id,facility_id,cost_centre,currency,count(*) AS n,sum(amount_minor) AS total "+
    "FROM medicuria_operations.procurement_budget_commitments GROUP BY cell_id,facility_id,cost_centre,currency) c "+
    "ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.cost_centre=b.cost_centre AND c.currency=b.currency "+
    "WHERE b.cell_id=? AND b.facility_id=? ORDER BY b.cost_centre,b.currency LIMIT 500",actor.cell(),actor.facility());
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("budgets",budgets);
   out.put("commitments",jdbc.queryForList("SELECT cost_centre,currency,item_id,amount_minor,committed_by,committed_at "+
    "FROM medicuria_operations.procurement_budget_commitments WHERE cell_id=? AND facility_id=? "+
    "ORDER BY committed_at DESC,item_id LIMIT 500",actor.cell(),actor.facility()));
   out.put("externalFinance","NOT_CONNECTED_FAIL_CLOSED");
   return out;
  });
 }
 /** Raw delivery and return facts per supplier. No score, rating or threshold is computed or implied. */
 public Map<String,Object> supplierPerformance(OperationWorkflow.Actor actor){
  actor.require("m21:read");
  return store.scoped(actor,()->{
   var rows=jdbc.queryForList("SELECT o.supplier_ref,o.currency,count(*) AS orders,sum(o.amount_minor) AS total_minor,"+
    "coalesce(sum(r.recv),0) AS quantity_received,coalesce(sum(r.acc),0) AS quantity_accepted,coalesce(sum(t.ret),0) AS quantity_returned "+
    "FROM medicuria_operations.procurement_orders o "+
    "LEFT JOIN (SELECT cell_id,facility_id,item_id,sum(quantity_received) AS recv,sum(medicuria_operations.m21_receipt_line_accepted(cell_id,facility_id,receipt_id,line_no,quantity_accepted)) AS acc "+
    "FROM medicuria_operations.procurement_receipt_lines GROUP BY cell_id,facility_id,item_id) r "+
    "ON r.cell_id=o.cell_id AND r.facility_id=o.facility_id AND r.item_id=o.item_id "+
    "LEFT JOIN (SELECT cell_id,facility_id,item_id,sum(quantity) AS ret FROM medicuria_operations.procurement_returns "+
    "GROUP BY cell_id,facility_id,item_id) t ON t.cell_id=o.cell_id AND t.facility_id=o.facility_id AND t.item_id=o.item_id "+
    "WHERE o.cell_id=? AND o.facility_id=? GROUP BY o.supplier_ref,o.currency ORDER BY total_minor DESC,o.supplier_ref LIMIT 200",
    actor.cell(),actor.facility());
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:rows){
    Map<String,Object> m=new LinkedHashMap<>(r);
    BigDecimal recv=new BigDecimal(r.get("quantity_received").toString());
    BigDecimal acc=new BigDecimal(r.get("quantity_accepted").toString());
    m.put("acceptedShare",recv.signum()==0?null:acc.divide(recv,4,RoundingMode.HALF_UP).toPlainString());
    out.add(m);
   }
   Map<String,Object> res=new LinkedHashMap<>();
   res.put("suppliers",out);
   res.put("note","Facts only: no score, ranking or threshold. On-time delivery is not reported because no promised delivery date is recorded.");
   return res;
  });
 }

 // ---- fail-closed external seams ---------------------------------------------------------------
 public Map<String,Object> integrationStatus(OperationWorkflow.Actor actor){
  actor.require("m21:read");
  Map<String,Object> out=new LinkedHashMap<>();
  for(String s:SEAMS)out.put(s,"NOT_CONNECTED_FAIL_CLOSED");
  return out;
 }
 /** No adapter exists. The request is authorised, then refused; nothing is written, queued or sent. */
 public Map<String,Object> dispatch(OperationWorkflow.Actor actor,String seam){
  actor.require("m21:close");
  if(seam==null||!SEAMS.contains(seam))throw new WorkflowViolation("not_found");
  throw new WorkflowViolation("external_integration_not_connected");
 }
}
