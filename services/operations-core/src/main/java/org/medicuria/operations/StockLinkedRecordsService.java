package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.api.ProcurementChain;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Stock office "Linked records" (drawing 7, record appendix; parity 7-1472, 7-1508): read only. Lists the records linked to one stock
 * record through keys that already exist: the M21 procurement chain (requisition, order, goods received, supplier return) through the
 * M21 published read {@link ProcurementChain}, and the M22 department request and its issue notes (stock_requests.issue_ref,
 * stock_request_picks.issue_ref). Nothing is written, so there is no audit row or outbox event. Runs in OperationsStore.scoped()
 * (FORCE RLS on cell and facility) and needs m22:read; the M21 part also needs m21:read, otherwise it is left out and said so.
 */
@Service
public class StockLinkedRecordsService {
 static final Set<String> KINDS=Set.of("REQUISITION","ORDER","RECEIPT","RETURN","REQUEST","ISSUE");
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public StockLinkedRecordsService(OperationsStore store,JdbcTemplate jdbc){this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);}

 /** The records linked to one stock or buying record. Needs m22:read; without m21:read the buying part is left out and "buyingHidden" says so. */
 public Map<String,Object> linked(OperationWorkflow.Actor a,String kind,String ref){
  a.require("m22:read");
  String k=kind==null?"":kind.trim().toUpperCase(Locale.ROOT);
  if(!KINDS.contains(k))throw new WorkflowViolation("invalid_kind");
  if(ref==null||!ref.matches("^[A-Za-z0-9_.:/-]{1,160}$"))throw new WorkflowViolation("invalid_reference");
  boolean buying=a.permissions().contains("m21:read");
  return store.scoped(a,()->{
   List<Map<String,Object>> links=new ArrayList<>();
   switch(k){
    case "REQUISITION","ORDER","RECEIPT","RETURN"->{
     if(buying){
      Optional<UUID> req=k.equals("REQUISITION")?uuid(ref):ProcurementChain.requisitionOf(jdbc,a.cell(),a.facility(),k,ref);
      req.ifPresent(id->ProcurementChain.chain(jdbc,a.cell(),a.facility(),id).forEach(l->links.add(link(l.kind(),l.id(),l.reference(),l.status(),l.at()))));
     }
    }
    case "REQUEST"->uuid(ref).ifPresent(id->{
     for(Map<String,Object> r:jdbc.queryForList("SELECT request_id::text AS id,request_no,status,created_at::text AS at,issue_ref,issued_at::text AS issued FROM medicuria_operations.stock_requests WHERE cell_id=? AND facility_id=? AND request_id=?",a.cell(),a.facility(),id)){
      links.add(link("REQUEST",(String)r.get("id"),(String)r.get("request_no"),(String)r.get("status"),(String)r.get("at")));
      issues(a,id,(String)r.get("issue_ref"),(String)r.get("issued")).forEach(links::add);
     }
    });
    case "ISSUE"->{
     for(Map<String,Object> r:jdbc.queryForList("SELECT DISTINCT q.request_id::text AS id,q.request_no,q.status,q.created_at::text AS at FROM medicuria_operations.stock_requests q "
       +"WHERE q.cell_id=? AND q.facility_id=? AND (q.issue_ref=? OR EXISTS(SELECT 1 FROM medicuria_operations.stock_request_picks p WHERE p.cell_id=q.cell_id AND p.facility_id=q.facility_id AND p.request_id=q.request_id AND p.issue_ref=?)) ORDER BY 4",
       a.cell(),a.facility(),ref,ref)){
      links.add(link("REQUEST",(String)r.get("id"),(String)r.get("request_no"),(String)r.get("status"),(String)r.get("at")));
      issues(a,UUID.fromString((String)r.get("id")),null,null).forEach(links::add);
     }
    }
    default->throw new WorkflowViolation("invalid_kind");
   }
   // the record asked about is not its own link
   links.removeIf(l->l.get("kind").equals(k)&&(ref.equals(l.get("reference"))||ref.equals(l.get("id"))));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("kind",k);out.put("reference",ref);out.put("links",links);
   out.put("buyingHidden",!buying&&Set.of("REQUISITION","ORDER","RECEIPT","RETURN").contains(k));
   return out;
  });
 }
 private List<Map<String,Object>> issues(OperationWorkflow.Actor a,UUID request,String headRef,String headAt){
  Map<String,Map<String,Object>> by=new LinkedHashMap<>();
  if(headRef!=null)by.put(headRef,link("ISSUE",request.toString(),headRef,"ISSUED",headAt));
  for(Map<String,Object> p:jdbc.queryForList("SELECT DISTINCT issue_ref FROM medicuria_operations.stock_request_picks WHERE cell_id=? AND facility_id=? AND request_id=? AND issue_ref IS NOT NULL ORDER BY 1",a.cell(),a.facility(),request))
   by.putIfAbsent((String)p.get("issue_ref"),link("ISSUE",request.toString(),(String)p.get("issue_ref"),"ISSUED",null));
  return new ArrayList<>(by.values());
 }
 private static Map<String,Object> link(String kind,String id,String reference,String status,String at){
  Map<String,Object> m=new LinkedHashMap<>();m.put("kind",kind);m.put("id",id);m.put("reference",reference);m.put("status",status);m.put("at",at);return m;
 }
 private static Optional<UUID> uuid(String s){try{return Optional.of(UUID.fromString(s));}catch(IllegalArgumentException e){return Optional.empty();}}
}
