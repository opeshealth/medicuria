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

 private List<Map<String,Object>> requisitions(Actor a){
  long limit=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M21","two_signatures_above_minor");
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList(
   "SELECT i.id,i.fields->>'title' AS title,i.fields->>'amountMinor' AS amount,i.fields->>'currency' AS currency,i.updated_at,i.version,s.signer "+
   "FROM medicuria_operations.items i LEFT JOIN medicuria_operations.m21_requisition_signatures s ON s.cell_id=i.cell_id AND s.facility_id=i.facility_id AND s.item_id=i.id "+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION' AND i.status='SUBMITTED' AND i.created_by<>? "+
   "AND (s.signer IS NULL OR s.signer<>?) AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_conflict_declarations d "+
   "WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.item_id=i.id AND d.declarant=? AND d.conflict) "+
   "ORDER BY i.updated_at,i.id LIMIT ?",a.cell(),a.facility(),a.actor(),a.actor(),a.actor(),LIMIT)){
   long amount;try{amount=Long.parseLong(String.valueOf(r.get("amount")));}catch(NumberFormatException e){amount=-1;}
   boolean two=limit>0&&amount>limit;
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M21");m.put("kind","REQUISITION");m.put("id",String.valueOf(r.get("id")));
   m.put("title",r.get("title")==null?"Purchase requisition":r.get("title"));
   if(amount>=0)m.put("amountMinor",amount);m.put("currency",r.get("currency"));
   m.put("since",String.valueOf(r.get("updated_at")));m.put("version",r.get("version"));
   m.put("stage",!two?"APPROVE":r.get("signer")==null?"FIRST_SIGNATURE":"SECOND_SIGNATURE");
   m.put("twoSignatures",two);m.put("decidePermission","m21:approve");
   out.add(m);
  }
  return out;
 }

 private List<Map<String,Object>> stockRequests(Actor a){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:jdbc.queryForList(
   "SELECT r.request_no,r.unit_code,r.priority,r.needed_by,r.submitted_at,r.version FROM medicuria_operations.stock_requests r "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.status='SUBMITTED' AND r.requested_by<>? ORDER BY r.submitted_at NULLS LAST,r.request_no LIMIT ?",
   a.cell(),a.facility(),a.actor(),LIMIT)){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M22");m.put("kind","STOCK_REQUEST");m.put("id",r.get("request_no"));
   m.put("title","Stock request "+r.get("request_no")+" ("+r.get("unit_code")+")");m.put("priority",r.get("priority"));
   m.put("neededBy",String.valueOf(r.get("needed_by")));m.put("since",String.valueOf(r.get("submitted_at")));m.put("version",r.get("version"));
   m.put("decidePermission","m22:approve");
   out.add(m);
  }
  return out;
 }
}
