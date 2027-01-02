package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.api.ApprovalsSource;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * The combined approvals inbox ("Waiting for you", contract medicuria-director-governance-v1.yaml, GET /approvals-inbox). Read-only.
 * Lists what waits for a decision the viewer may make: M21 requisitions (m21:approve: first signature or approval, two signatures above
 * the hospital limit; m21:second_signature sees only those that wait for the second one), M22 stock requests (m22:approve) and stock to destroy
 * (m22:disposal_approve, or a job picked in stock_decision_approvers), reports that leave the hospital (gov:actions_manage), each module's own ApprovalsSource (M19 discounts and refunds) and HR leave and
 * payroll runs (hr-payroll-core, read with the viewer's own HR token). Never an item the viewer created, asked for or already signed.
 * A source that cannot be read is named in "unavailable", so the screen never shows "nothing waiting" when it does not know.
 */
@Service
public final class ApprovalsInbox {
 private static final int LIMIT=100;
 private final OperationsStore store;private final JdbcTemplate jdbc;private final List<ApprovalsSource> sources;private final HrPendingDecisions hr;
 public ApprovalsInbox(OperationsStore store,JdbcTemplate jdbc,List<ApprovalsSource> sources,HrPendingDecisions hr){
  this.store=store;this.jdbc=jdbc;this.sources=List.copyOf(sources);this.hr=hr;
 }

 /**
  * Everything waiting for this person's decision, oldest first. Each source is asked only for what the person may decide. A source that fails
  * is named in "unavailable" and the others are still listed.
  */
 public Map<String,Object> inbox(Actor a,String hrToken){
  List<Map<String,Object>> items=new ArrayList<>();List<String> unavailable=new ArrayList<>();
  items.addAll(store.scoped(a,()->{
   List<Map<String,Object>> own=new ArrayList<>();
   if(a.permissions().contains("m21:approve")||a.permissions().contains(ProcurementDecisions.SECOND_ONLY))own.addAll(requisitions(a));
   if(a.permissions().contains("m22:approve"))own.addAll(stockRequests(a));
   if(a.permissions().contains("m22:disposal_approve")||StockApprovers.job(jdbc,a,StockApprovers.DECISION)!=null)own.addAll(disposals(a));   // the same rule as StockOfficeService.decideDisposal
   if(a.permissions().contains("gov:actions_manage"))own.addAll(reports(a));
   return own;
  }));
  for(ApprovalsSource s:sources){
   try{items.addAll(s.pendingFor(a));}catch(RuntimeException e){unavailable.add(s.module());}
  }
  if(hrToken!=null&&!hrToken.isBlank()){
   var h=hr.pending(hrToken);
   if(h.isPresent())items.addAll(h.get());else unavailable.add("M24");
  }
  if(a.permissions().contains("gov:read"))store.scoped(a,()->{addQuestions(a,items);return Boolean.TRUE;});
  items.sort(Comparator.comparing(m->String.valueOf(m.getOrDefault("since",""))));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("items",items);out.put("count",items.size());out.put("unavailable",unavailable);out.put("viewer",a.actor().toString());
  return out;
 }

 /**
  * Submitted requisitions the viewer may sign: not their own and not already signed by them (unless the hospital lets one person do both), and with no conflict of interest declared by them.
  * "stage" says whether one approval is enough or which of the two signatures is due.
  */
 private List<Map<String,Object>> requisitions(Actor a){
  long limit=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M21","two_signatures_above_minor");
  boolean secondOnly=!a.permissions().contains("m21:approve");
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList(
   "SELECT i.id,i.created_by,i.fields->>'title' AS title,i.fields->>'description' AS reason,i.fields->>'costCentre' AS cost_centre,i.fields->>'amountMinor' AS amount,i.fields->>'currency' AS currency,i.updated_at,i.version,s.signer,"+
   // The supplier picked among the quotations; before a pick, the one the request itself names.
   "(SELECT p.fields->>'title' FROM medicuria_operations.items p WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.record_type='SUPPLIER' AND p.id::text=COALESCE("+CHOSEN+",i.fields->>'supplierRef')) AS supplier,"+
   "(SELECT b.limit_minor-b.committed_minor+b.released_minor FROM medicuria_operations.procurement_budgets b WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id "+
   "AND b.cost_centre=i.fields->>'costCentre' AND b.currency=i.fields->>'currency') AS budget_left "+
   "FROM medicuria_operations.items i LEFT JOIN medicuria_operations.m21_requisition_signatures s ON s.cell_id=i.cell_id AND s.facility_id=i.facility_id AND s.item_id=i.id "+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION' AND i.status='SUBMITTED' AND (i.created_by<>? OR medicuria_operations.hospital_setting(i.cell_id,i.facility_id,'M21','"+SecondPerson.APPROVAL+"',1)=0) "+
   "AND (s.signer IS NULL OR s.signer<>? OR medicuria_operations.hospital_setting(i.cell_id,i.facility_id,'M21','"+SecondPerson.SIGNATURES+"',1)=0) AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_conflict_declarations d "+
   "WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.item_id=i.id AND d.declarant=? AND d.conflict) "+
   (secondOnly?"AND s.signer IS NOT NULL ":"")+"ORDER BY i.updated_at,i.id LIMIT ?",a.cell(),a.facility(),a.actor(),a.actor(),a.actor(),LIMIT)){
   long amount;try{amount=Long.parseLong(String.valueOf(r.get("amount")));}catch(NumberFormatException e){amount=-1;}
   boolean two=limit>0&&amount>limit;
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M21");m.put("kind","REQUISITION");m.put("id",String.valueOf(r.get("id")));m.put("requestedBy",String.valueOf(r.get("created_by")));
   m.put("title",r.get("title")==null?"Purchase requisition":r.get("title"));
   if(amount>=0)m.put("amountMinor",amount);m.put("currency",r.get("currency"));
   m.put("since",ApprovalsSource.moment(r.get("updated_at")));m.put("version",r.get("version"));
   m.put("stage",!two?"APPROVE":r.get("signer")==null?"FIRST_SIGNATURE":"SECOND_SIGNATURE");
   m.put("twoSignatures",two);m.put("decidePermission",secondOnly?ProcurementDecisions.SECOND_ONLY:"m21:approve");
   // What the approver decides on: why it is asked, which department pays, and the quotations received so far.
   m.put("reason",r.get("reason"));m.put("costCentre",r.get("cost_centre"));m.put("quotes",quotes(a,(UUID)r.get("id")));
   m.put("chosenSupplier",r.get("supplier"));m.put("budgetLeftMinor",r.get("budget_left"));
   out.add(m);
  }
  return out;
 }

 /** The supplier chosen among the quotations of requisition i: the latest choice counts. */
 private static final String CHOSEN="(SELECT f.fields->>'supplierId' FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id "+
  "AND f.subject_id=i.id AND f.form_kind='QUOTATION_CHOICE' ORDER BY f.recorded_at DESC LIMIT 1)";

 /** The quotations of one requisition, cheapest first; an expired one stays in the list and says so. */
 private List<Map<String,Object>> quotes(Actor a,UUID item){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var q:jdbc.queryForList("SELECT q.quote_ref,q.amount_minor,q.currency,(q.valid_until<medicuria_operations.hospital_today()) AS expired,p.fields->>'title' AS supplier,"+
   "COALESCE(q.supplier_ref::text="+CHOSEN+",false) AS chosen FROM medicuria_operations.procurement_quotations q JOIN medicuria_operations.items i ON i.cell_id=q.cell_id AND i.facility_id=q.facility_id AND i.id=q.item_id "+
   "LEFT JOIN medicuria_operations.items p ON p.cell_id=q.cell_id AND p.facility_id=q.facility_id AND p.id=q.supplier_ref "+
   "WHERE q.cell_id=? AND q.facility_id=? AND q.item_id=? ORDER BY q.amount_minor,q.quote_ref LIMIT 20",a.cell(),a.facility(),item)){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("quoteRef",q.get("quote_ref"));m.put("amountMinor",q.get("amount_minor"));m.put("currency",String.valueOf(q.get("currency")).trim());m.put("expired",q.get("expired"));
   m.put("supplier",q.get("supplier"));m.put("chosen",q.get("chosen"));
   out.add(m);
  }
  return out;
 }

 /** Submitted department stock requests that somebody else asked for. */
 private List<Map<String,Object>> stockRequests(Actor a){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList(
   "SELECT r.request_no,r.requested_by,r.unit_code,r.priority,r.reason,r.needed_by,r.submitted_at,r.version FROM medicuria_operations.stock_requests r "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.status='SUBMITTED' AND r.requested_by<>? ORDER BY r.submitted_at NULLS LAST,r.request_no LIMIT ?",
   a.cell(),a.facility(),a.actor(),LIMIT)){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M22");m.put("kind","STOCK_REQUEST");m.put("id",r.get("request_no"));m.put("requestedBy",String.valueOf(r.get("requested_by")));
   m.put("title","Stock request "+r.get("request_no")+" ("+r.get("unit_code")+")");m.put("priority",r.get("priority"));
   m.put("neededBy",String.valueOf(r.get("needed_by")));m.put("since",ApprovalsSource.moment(r.get("submitted_at")));m.put("version",r.get("version"));
   m.put("reason",r.get("reason"));m.put("decidePermission","m22:approve");
   out.add(m);
  }
  return out;
 }

 /** Stock that somebody else asked to destroy, with its value: the batch cost, else the average cost of the item, or none when neither is known. */
 private List<Map<String,Object>> disposals(Actor a){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList("SELECT d.disposal_id,d.requested_by,i.fields->>'title' AS title,d.lot_code,d.quantity,d.reason,d.created_at,"+DISPOSAL_VALUE+
   "WHERE d.cell_id=? AND d.facility_id=? AND d.status='REQUESTED' AND d.requested_by<>? ORDER BY d.created_at,d.disposal_id LIMIT ?",a.cell(),a.facility(),a.actor(),LIMIT)){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M22");m.put("kind","STOCK_DISPOSAL");m.put("id",String.valueOf(r.get("disposal_id")));m.put("requestedBy",String.valueOf(r.get("requested_by")));
   m.put("title",r.get("title")+", "+r.get("lot_code")+", "+r.get("quantity"));
   if(r.get("value_minor")!=null){m.put("amountMinor",r.get("value_minor"));m.put("currency",r.get("currency"));}
   m.put("since",ApprovalsSource.moment(r.get("created_at")));m.put("reason",r.get("reason"));
   m.put("decidePermission",a.permissions().contains("m22:disposal_approve")?"m22:disposal_approve":"m22:adjust");
   out.add(m);
  }
  return out;
 }
 private static final String DISPOSAL_VALUE="round(d.quantity*COALESCE(l.unit_cost_minor::numeric,c.weighted_avg_minor))::bigint AS value_minor,trim(COALESCE(l.currency,c.currency)) AS currency "+
  "FROM medicuria_operations.stock_disposals d JOIN medicuria_operations.items i ON i.cell_id=d.cell_id AND i.facility_id=d.facility_id AND i.id=d.item_id "+
  "LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=d.cell_id AND l.facility_id=d.facility_id AND l.item_id=d.item_id AND l.lot_code=d.lot_code "+
  "LEFT JOIN medicuria_operations.stock_item_costs c ON c.cell_id=d.cell_id AND c.facility_id=d.facility_id AND c.item_id=d.item_id ";

 /** Reports that somebody else wrote and that wait for approval before they leave the hospital. */
 private List<Map<String,Object>> reports(Actor a){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList("SELECT report_id,created_by,title,destination,created_at,version FROM medicuria_operations.gov_reports "+
   "WHERE cell_id=? AND facility_id=? AND state='WAITING' AND created_by<>? ORDER BY created_at,report_id LIMIT ?",a.cell(),a.facility(),a.actor(),LIMIT)){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","GOV");m.put("kind","OUTGOING_REPORT");m.put("id",String.valueOf(r.get("report_id")));m.put("requestedBy",String.valueOf(r.get("created_by")));
   m.put("title",r.get("title"));m.put("reason",r.get("destination"));m.put("since",ApprovalsSource.moment(r.get("created_at")));m.put("version",r.get("version"));
   m.put("decidePermission","gov:actions_manage");
   out.add(m);
  }
  return out;
 }

 /** Puts on each item the question the director asked about it: the one still open, and the last one answered. The item stays in the list meanwhile. */
 private void addQuestions(Actor a,List<Map<String,Object>> items){
  if(items.isEmpty())return;
  Map<String,Map<String,Object>> byRef=new HashMap<>();
  for(var m:items)byRef.put(m.get("source")+":"+m.get("kind")+":"+m.get("id"),m);
  for(var q:jdbc.queryForList("SELECT DISTINCT ON(subject_ref,state) subject_ref,state,action_id::text AS id,COALESCE(question,title) AS question,due_on,done_note,done_at FROM medicuria_operations.gov_actions "+
   "WHERE cell_id=? AND facility_id=? AND subject_ref=ANY(?) ORDER BY subject_ref,state,created_at DESC",a.cell(),a.facility(),byRef.keySet().toArray(String[]::new))){
   Map<String,Object> m=new LinkedHashMap<>();m.put("actionId",q.get("id"));m.put("question",q.get("question"));
   if("OPEN".equals(q.get("state")))m.put("dueOn",String.valueOf(q.get("due_on")));
   else{m.put("answer",q.get("done_note"));m.put("answeredAt",ApprovalsSource.moment(q.get("done_at")));}
   byRef.get(q.get("subject_ref")).put("OPEN".equals(q.get("state"))?"openQuestion":"lastAnswer",m);
  }
 }

 /**
  * The register of decisions (drawing 12): what the viewer decided in [from,to): M21 approvals, refusals and first signatures, M22 stock request
  * and disposal decisions, each module's ApprovalsSource.decidedBy, and the governance decisions (reports, account confirmations,
  * delegations, requests for information) from gov_audit_events. HR decisions stay in hr-payroll-core. Read-only, gov:read.
  */
 public Map<String,Object> decisions(Actor a,java.time.Instant from,java.time.Instant to){
  a.require("gov:read");
  if(from==null||to==null||!to.isAfter(from))throw new org.medicuria.operations.domain.WorkflowViolation("invalid_range");
  java.sql.Timestamp f=java.sql.Timestamp.from(from),t=java.sql.Timestamp.from(to);
  List<Map<String,Object>> items=new ArrayList<>();List<String> unavailable=new ArrayList<>();
  items.addAll(store.scoped(a,()->{
   List<Map<String,Object>> own=new ArrayList<>();
   for(var r:jdbc.queryForList("SELECT s.item_id,i.fields->>'title' AS title,s.approved_at,"+ASKED+" FROM medicuria_operations.m21_approval_stamps s JOIN medicuria_operations.items i ON i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.id=s.item_id "+
     "WHERE s.cell_id=? AND s.facility_id=? AND s.approver=? AND s.approved_at>=? AND s.approved_at<? LIMIT 500",a.cell(),a.facility(),a.actor(),f,t))
    own.add(asked(row("M21","REQUISITION",r.get("item_id"),r.get("title"),"APPROVED",r.get("approved_at")),r));
   // A refusal has no stamp of its own; the audit record of the step says who refused and when.
   for(var r:jdbc.queryForList("SELECT e.item_id,i.fields->>'title' AS title,e.occurred_at,"+ASKED+" FROM medicuria_operations.audit_events e JOIN medicuria_operations.items i ON i.cell_id=e.cell_id AND i.facility_id=e.facility_id AND i.id=e.item_id "+
     "WHERE e.cell_id=? AND e.facility_id=? AND e.module_id='M21' AND e.action='REJECT' AND e.to_status='REJECTED' AND i.record_type='REQUISITION' AND e.actor_id=? AND e.occurred_at>=? AND e.occurred_at<? LIMIT 500",a.cell(),a.facility(),a.actor(),f,t))
    own.add(asked(row("M21","REQUISITION",r.get("item_id"),r.get("title"),"REJECTED",r.get("occurred_at")),r));
   for(var r:jdbc.queryForList("SELECT s.item_id,i.fields->>'title' AS title,s.signed_at,"+ASKED+" FROM medicuria_operations.m21_requisition_signatures s JOIN medicuria_operations.items i ON i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.id=s.item_id "+
     "WHERE s.cell_id=? AND s.facility_id=? AND s.signer=? AND s.signed_at>=? AND s.signed_at<? LIMIT 500",a.cell(),a.facility(),a.actor(),f,t))
    own.add(asked(row("M21","REQUISITION",r.get("item_id"),r.get("title"),"SIGNED",r.get("signed_at")),r));
   for(var r:jdbc.queryForList("SELECT request_no,unit_code,requested_by::text AS asked_by,CASE WHEN approved_by=? THEN approval_note ELSE rejection_reason END AS note,CASE WHEN approved_by=? THEN 'APPROVED' ELSE 'REJECTED' END AS d,COALESCE(CASE WHEN approved_by=? THEN approved_at END,rejected_at) AS at "+
     "FROM medicuria_operations.stock_requests WHERE cell_id=? AND facility_id=? AND ((approved_by=? AND approved_at>=? AND approved_at<?) OR (rejected_by=? AND rejected_at>=? AND rejected_at<?)) LIMIT 500",
     a.actor(),a.actor(),a.actor(),a.cell(),a.facility(),a.actor(),f,t,a.actor(),f,t))
    own.add(asked(row("M22","STOCK_REQUEST",r.get("request_no"),"Stock request "+r.get("request_no")+" ("+r.get("unit_code")+")",r.get("d"),r.get("at")),r));
   for(var r:jdbc.queryForList("SELECT d.disposal_id,i.fields->>'title' AS title,d.lot_code,d.quantity,CASE WHEN d.status='REJECTED' THEN 'REJECTED' ELSE 'APPROVED' END AS d,d.decided_at,d.requested_by::text AS asked_by,"+
     "d.decision_note AS note,"+DISPOSAL_VALUE+"WHERE d.cell_id=? AND d.facility_id=? AND d.approved_by=? AND d.decided_at>=? AND d.decided_at<? LIMIT 500",a.cell(),a.facility(),a.actor(),f,t))
    own.add(asked(row("M22","STOCK_DISPOSAL",r.get("disposal_id"),r.get("title")+", "+r.get("lot_code")+", "+r.get("quantity"),r.get("d"),r.get("decided_at")),r));
   for(var r:jdbc.queryForList("SELECT subject,action,to_state,occurred_at FROM medicuria_operations.gov_audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND occurred_at>=? AND occurred_at<? "+
     "AND action IN('REPORT_APPROVE','REPORT_REFUSE','ACCOUNT_ENTRY_CONFIRMED','DELEGATION_NAMED','DELEGATION_ENDED','INFO_REQUESTED','COMPLAINT_CLOSE') ORDER BY occurred_at LIMIT 500",a.cell(),a.facility(),a.actor(),f,t)){
    String subject=String.valueOf(r.get("subject"));
    own.add(row("GOV",String.valueOf(r.get("action")),subject.substring(subject.indexOf(':')+1),subject,String.valueOf(r.get("to_state")),r.get("occurred_at")));
   }
   return own;
  }));
  for(ApprovalsSource s:sources){try{items.addAll(s.decidedBy(a,from,to));}catch(RuntimeException e){unavailable.add(s.module());}}
  items.sort(Comparator.comparing(m->String.valueOf(m.getOrDefault("decidedAt",""))));
  Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);out.put("unavailable",unavailable);return out;
 }
 /** Who asked, how much and the written reason of an M21 requisition i, for the register of decisions. */
 private static final String ASKED="i.created_by::text AS asked_by,i.fields->>'amountMinor' AS value_minor,i.fields->>'currency' AS currency,i.fields->>'decisionNote' AS note";
 private static Map<String,Object> asked(Map<String,Object> m,Map<String,Object> r){
  if(r.get("asked_by")!=null)m.put("requestedBy",r.get("asked_by"));
  if(r.get("value_minor")!=null)m.put("amountMinor",Long.valueOf(String.valueOf(r.get("value_minor"))));
  if(r.get("currency")!=null)m.put("currency",r.get("currency"));
  if(r.get("note")!=null)m.put("note",r.get("note"));
  return m;
 }
 private static Map<String,Object> row(String source,String kind,Object id,Object title,Object decision,Object at){
  Map<String,Object> m=new LinkedHashMap<>();m.put("source",source);m.put("kind",kind);m.put("id",String.valueOf(id));m.put("title",title==null?"":String.valueOf(title));
  m.put("decision",String.valueOf(decision));m.put("decidedAt",ApprovalsSource.moment(at));return m;
 }
}
