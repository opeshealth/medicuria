package org.medicuria.fleet;

import static org.medicuria.fleet.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.fleet.Db.Reply;
import org.medicuria.fleet.domain.Domain.*;

/**
 * Carries the M39 placement to the databases of a hospital cell: one order per database, fetched and applied by the epoch worker of that cell, and closed only by
 * the receipt of the committed change. A database that does not answer keeps its order pending, and the migration waits.
 */
@Service
public class CellFenceService {
 final Db db;
 public CellFenceService(Db db){this.db=db;}
 /** Every service database that carries the cell write fence. tests/test_m39_cell_write_fence.py compares it with tools/m39_cell_write_fence/generate.py. */
 static final List<String> DATABASES=List.of("analytics-core","analytics-feed","audit-core","audit-relay","clinical-content-core","clinical-core","hr-payroll-core","insurance-core",
  "integration-management-core","nutrition-core","offline-sync-core","operations-core","pharmacy-core","portal-core","privacy-core","programmes-core","referrals-core","scheduling-core","specialty-core");
 static final String DATABASES_KEY="fence.databases";
 public record FenceReceipt(long orderNo,String routeKey,UUID cellId,long placementEpoch,long directoryVersion,String appliedState,int coveredTables,String appliedBy,String appliedAt){}

 static final String ORDER="SELECT o.id,o.order_no,o.migration_id,o.route_key,o.target_cell,o.database_name,o.placement_epoch,o.directory_version,o.desired_state,o.status,o.issued_by,o.issued_at,o.confirmed_by,o.confirmed_at,o.receipt,o.tenant_id "+
  "FROM medicuria_fleet.cell_fence_orders o";

 /** The databases that must confirm: the approved cell configuration, or every fenced database when it names none. An unknown name or an empty list is refused. */
 List<String> databases(UUID cell){
  List<Map<String,Object>> approved=db.rows("SELECT config FROM medicuria_fleet.cell_configs WHERE target_cell=? AND status='APPROVED'",cell);
  Object named=approved.isEmpty()?null:((Map<?,?>)approved.getFirst().get("config")).get(DATABASES_KEY);
  if(named==null)return DATABASES;
  TreeSet<String> out=new TreeSet<>();
  for(String d:named.toString().split(",",-1))out.add(d.strip());
  if(!out.contains("clinical-core")||!DATABASES.containsAll(out))throw new Violation("cell_databases_invalid",List.copyOf(out));
  return List.copyOf(out);
 }
 /** Runs inside the migration command. A newer order for the same database withdraws the one that was never confirmed. */
 void issue(Actor a,UUID cmd,Map<String,Object> migration,String routeKey,UUID cell,long epoch,long directory,String state){
  db.jdbc.update("UPDATE medicuria_fleet.cell_fence_orders SET status='WITHDRAWN' WHERE target_cell=? AND route_key=? AND status='PENDING'",cell,routeKey);
  List<String> names=databases(cell);
  for(String name:names)
   db.jdbc.update("INSERT INTO medicuria_fleet.cell_fence_orders(id,cell_id,facility_id,tenant_id,migration_id,route_key,target_cell,database_name,placement_epoch,directory_version,desired_state,status,issued_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',?)",
    UUID.randomUUID(),a.cell(),a.facility(),migration.get("tenantId"),migration.get("id"),routeKey,cell,name,epoch,directory,state,a.id());
  db.audit(a,cmd,"MIGRATION",(UUID)migration.get("id"),"CELL_"+state+"_ORDERED",null,state,((Number)migration.get("version")).longValue(),
   m("cell",cell.toString(),"databases",names,"placementEpoch",epoch));
 }
 boolean ordered(UUID migration){
  return db.jdbc.queryForObject("SELECT count(*) FROM medicuria_fleet.cell_fence_orders WHERE migration_id=?",Long.class,migration)>0;
 }
 void requireConfirmed(UUID migration){
  List<String> waiting=db.jdbc.queryForList("SELECT database_name FROM medicuria_fleet.cell_fence_orders WHERE migration_id=? AND status='PENDING' ORDER BY order_no",String.class,migration);
  if(!waiting.isEmpty()||!ordered(migration))throw new Violation("cell_fence_pending",waiting);
 }

 /** What the epoch worker of one cell has to apply, oldest first. An activation waits until every other cell of the route confirmed its fence. */
 public Map<String,Object> orders(Actor a,UUID cell){
  a.require(Perm.FENCE_REPORT);a.requireFenceCell(cell);
  return db.scoped(a,()->m("items",db.rows(ORDER+" WHERE o.target_cell=? AND o.status='PENDING' AND NOT (o.desired_state='ACTIVE' AND EXISTS("+
   "SELECT 1 FROM medicuria_fleet.cell_fence_orders f WHERE f.route_key=o.route_key AND f.target_cell<>o.target_cell AND f.desired_state='FENCED' AND f.status='PENDING' AND f.order_no<o.order_no)) ORDER BY o.order_no",cell)));
 }
 /**
  * Records that a hospital database carried out the order to stop or accept writes. Needs the fence right for that installation, never the person who
  * gave the order, and the receipt must match the order exactly. The same receipt sent again changes nothing.
  */
 public Reply confirm(Actor a,UUID cmd,UUID id,FenceReceipt r){
  a.require(Perm.FENCE_REPORT);FleetService.req(r);
  return db.command(a,cmd,"FENCE_CONFIRM|"+id,r,()->{
   Map<String,Object> o=db.rows(ORDER+" WHERE o.id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   a.requireTenant((UUID)o.get("tenantId"));a.requireFenceCell((UUID)o.get("targetCell"));
   if(a.id().equals(o.get("issuedBy")))throw new Violation("completer_must_be_independent");
   if("WITHDRAWN".equals(o.get("status")))throw new Violation("invalid_transition");
   if(r.orderNo()!=((Number)o.get("orderNo")).longValue()||!o.get("routeKey").equals(r.routeKey())||!o.get("targetCell").equals(r.cellId())
     ||r.placementEpoch()!=((Number)o.get("placementEpoch")).longValue()||r.directoryVersion()!=((Number)o.get("directoryVersion")).longValue()
     ||!o.get("desiredState").equals(r.appliedState())||r.coveredTables()<1||r.appliedBy()==null||r.appliedBy().isBlank()||r.appliedBy().length()>63||r.appliedAt()==null||r.appliedAt().length()>40)
    throw new Violation("evidence_mismatch");
   Map<String,Object> receipt=m("coveredTables",r.coveredTables(),"appliedBy",r.appliedBy(),"appliedAt",r.appliedAt());
   if("CONFIRMED".equals(o.get("status"))){
    if(!db.decode(db.encode(receipt)).equals(o.get("receipt")))throw new Violation("evidence_mismatch");
    return new Reply(200,view(id));
   }
   db.jdbc.update("UPDATE medicuria_fleet.cell_fence_orders SET status='CONFIRMED',confirmed_by=?,confirmed_at=clock_timestamp(),receipt=?::jsonb WHERE id=?",a.id(),db.encode(receipt),id);
   db.audit(a,cmd,"CELL_FENCE_ORDER",id,"CONFIRM","PENDING","CONFIRMED",2,m("database",o.get("databaseName"),"migration",o.get("migrationId").toString(),"state",r.appliedState()));
   return new Reply(200,view(id));
  });
 }
 Map<String,Object> view(UUID id){return db.one(ORDER+" WHERE o.id=?",id);}
}
