package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.api.ApprovalsSource;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * The combined approvals inbox ("Waiting for you", contract medicuria-director-governance-v1.yaml, GET /approvals-inbox). Read-only.
 * Lists what waits for a decision the viewer may make: M21 requisitions (m21:approve: first signature or approval, two signatures above
 * the hospital limit), M22 stock requests (m22:approve), each module's own ApprovalsSource (M19 discounts and refunds) and HR leave and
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
   if(a.permissions().contains("m21:approve"))own.addAll(requisitions(a));
   if(a.permissions().contains("m22:approve"))own.addAll(stockRequests(a));
   return own;
  }));
  for(ApprovalsSource s:sources){
   try{items.addAll(s.pendingFor(a));}catch(RuntimeException e){unavailable.add(s.module());}
  }
  if(hrToken!=null&&!hrToken.isBlank()){
   var h=hr.pending(hrToken);
   if(h.isPresent())items.addAll(h.get());else unavailable.add("M24");
  }
  items.sort(Comparator.comparing(m->String.valueOf(m.getOrDefault("since",""))));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("items",items);out.put("count",items.size());out.put("unavailable",unavailable);
  return out;
 }

 /**
  * Submitted requisitions the viewer may sign: not their own, not already signed by them, and with no conflict of interest declared by them.
  * "stage" says whether one approval is enough or which of the two signatures is due.
  */
 private List<Map<String,Object>> requisitions(Actor a){
  long limit=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M21","two_signatures_above_minor");
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList(
   "SELECT i.id,i.created_by,i.fields->>'title' AS title,i.fields->>'description' AS reason,i.fields->>'costCentre' AS cost_centre,i.fields->>'amountMinor' AS amount,i.fields->>'currency' AS currency,i.updated_at,i.version,s.signer "+
   "FROM medicuria_operations.items i LEFT JOIN medicuria_operations.m21_requisition_signatures s ON s.cell_id=i.cell_id AND s.facility_id=i.facility_id AND s.item_id=i.id "+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION' AND i.status='SUBMITTED' AND i.created_by<>? "+
   "AND (s.signer IS NULL OR s.signer<>?) AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_conflict_declarations d "+
   "WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.item_id=i.id AND d.declarant=? AND d.conflict) "+
   "ORDER BY i.updated_at,i.id LIMIT ?",a.cell(),a.facility(),a.actor(),a.actor(),a.actor(),LIMIT)){
   long amount;try{amount=Long.parseLong(String.valueOf(r.get("amount")));}catch(NumberFormatException e){amount=-1;}
   boolean two=limit>0&&amount>limit;
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M21");m.put("kind","REQUISITION");m.put("id",String.valueOf(r.get("id")));m.put("requestedBy",String.valueOf(r.get("created_by")));
   m.put("title",r.get("title")==null?"Purchase requisition":r.get("title"));
   if(amount>=0)m.put("amountMinor",amount);m.put("currency",r.get("currency"));
   m.put("since",String.valueOf(r.get("updated_at")));m.put("version",r.get("version"));
   m.put("stage",!two?"APPROVE":r.get("signer")==null?"FIRST_SIGNATURE":"SECOND_SIGNATURE");
   m.put("twoSignatures",two);m.put("decidePermission","m21:approve");
   // What the approver decides on: why it is asked, which department pays, and the quotations received so far.
   m.put("reason",r.get("reason"));m.put("costCentre",r.get("cost_centre"));m.put("quotes",quotes(a,(UUID)r.get("id")));
   out.add(m);
  }
  return out;
 }

 /** The quotations of one requisition, cheapest first; an expired one stays in the list and says so. */
 private List<Map<String,Object>> quotes(Actor a,UUID item){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var q:jdbc.queryForList("SELECT quote_ref,amount_minor,currency,(valid_until<medicuria_operations.hospital_today()) AS expired FROM medicuria_operations.procurement_quotations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY amount_minor,quote_ref LIMIT 20",a.cell(),a.facility(),item)){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("quoteRef",q.get("quote_ref"));m.put("amountMinor",q.get("amount_minor"));m.put("currency",String.valueOf(q.get("currency")).trim());m.put("expired",q.get("expired"));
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
   m.put("neededBy",String.valueOf(r.get("needed_by")));m.put("since",String.valueOf(r.get("submitted_at")));m.put("version",r.get("version"));
   m.put("reason",r.get("reason"));m.put("decidePermission","m22:approve");
   out.add(m);
  }
  return out;
 }

 /**
  * The register of decisions (drawing 12): what the viewer decided in [from,to): M21 approvals and first signatures, M22 stock request
  * approvals and rejections, each module's ApprovalsSource.decidedBy, and the governance decisions (reports, account confirmations,
  * delegations, requests for information) from gov_audit_events. HR decisions stay in hr-payroll-core. Read-only, gov:read.
  */
 public Map<String,Object> decisions(Actor a,java.time.Instant from,java.time.Instant to){
  a.require("gov:read");
  if(from==null||to==null||!to.isAfter(from))throw new org.medicuria.operations.domain.WorkflowViolation("invalid_range");
  java.sql.Timestamp f=java.sql.Timestamp.from(from),t=java.sql.Timestamp.from(to);
  List<Map<String,Object>> items=new ArrayList<>();List<String> unavailable=new ArrayList<>();
  items.addAll(store.scoped(a,()->{
   List<Map<String,Object>> own=new ArrayList<>();
   for(var r:jdbc.queryForList("SELECT s.item_id,i.fields->>'title' AS title,s.approved_at FROM medicuria_operations.m21_approval_stamps s JOIN medicuria_operations.items i ON i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.id=s.item_id "+
     "WHERE s.cell_id=? AND s.facility_id=? AND s.approver=? AND s.approved_at>=? AND s.approved_at<? LIMIT 500",a.cell(),a.facility(),a.actor(),f,t))
    own.add(row("M21","REQUISITION",r.get("item_id"),r.get("title"),"APPROVED",r.get("approved_at")));
   for(var r:jdbc.queryForList("SELECT s.item_id,i.fields->>'title' AS title,s.signed_at FROM medicuria_operations.m21_requisition_signatures s JOIN medicuria_operations.items i ON i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.id=s.item_id "+
     "WHERE s.cell_id=? AND s.facility_id=? AND s.signer=? AND s.signed_at>=? AND s.signed_at<? LIMIT 500",a.cell(),a.facility(),a.actor(),f,t))
    own.add(row("M21","REQUISITION",r.get("item_id"),r.get("title"),"SIGNED",r.get("signed_at")));
   for(var r:jdbc.queryForList("SELECT request_no,unit_code,CASE WHEN approved_by=? THEN 'APPROVED' ELSE 'REJECTED' END AS d,COALESCE(CASE WHEN approved_by=? THEN approved_at END,rejected_at) AS at "+
     "FROM medicuria_operations.stock_requests WHERE cell_id=? AND facility_id=? AND ((approved_by=? AND approved_at>=? AND approved_at<?) OR (rejected_by=? AND rejected_at>=? AND rejected_at<?)) LIMIT 500",
     a.actor(),a.actor(),a.cell(),a.facility(),a.actor(),f,t,a.actor(),f,t))
    own.add(row("M22","STOCK_REQUEST",r.get("request_no"),"Stock request "+r.get("request_no")+" ("+r.get("unit_code")+")",r.get("d"),r.get("at")));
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
 private static Map<String,Object> row(String source,String kind,Object id,Object title,Object decision,Object at){
  Map<String,Object> m=new LinkedHashMap<>();m.put("source",source);m.put("kind",kind);m.put("id",String.valueOf(id));m.put("title",title==null?"":String.valueOf(title));
  m.put("decision",String.valueOf(decision));m.put("decidedAt",String.valueOf(at));return m;
 }
}
