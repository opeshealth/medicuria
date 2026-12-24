package org.medicuria.operations;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M29 read models: the configuration hierarchy (M29-S01) and the dependency impact of a change (M29-S04).
 * A node's key is its service code, or otherwise its location reference: the same key publications are recorded under.
 * Read-only and RLS scoped. The publish gates stay in the transition itself; publishBlockers only predicts them.
 */
@Service
public final class M29HierarchyService {
 public record Node(UUID id,String key,String recordType,String status,long version,String title,String parentRef,
  String parentKey,String departmentRef,String effectiveAt,int versions,boolean parentMissing,boolean inCycle,List<String> children,
  String owner,String deliveredBy,Long amountMinor,String currency,String rollbackPlan,String description,String areaKind){}
 public record Hierarchy(List<Node> nodes,List<String> roots,boolean truncated){}
 public record Change(String field,String inForce,String proposed){}
 public record Dependent(String module,String recordType,String status,String relation,long count){}
 public record Publication(UUID publicationId,UUID itemId,String schemaVersion,long itemVersion,String effectiveAt,
  String publishedAt,String supersededAt,String kind){}
 /** byPublisher: the hospital lets the person who puts the change in force confirm its impact, so no issued evidence is awaited. */
 public record Approval(String action,boolean present,String validUntil,boolean byPublisher){}
 public record Impact(UUID itemId,String key,String recordType,String status,long version,String proposedEffectiveAt,
  List<Change> changes,Publication inForce,List<Dependent> dependents,List<String> descendantKeys,
  List<Publication> history,Approval approval,List<String> publishBlockers,boolean rollbackAvailable){}

 static final int MAX_NODES=500;
 private static final Set<String> PUBLISHED=Set.of("PUBLISHED","SERVICE_PUBLISHED");
 private static final Set<String> RETIRED=Set.of("SUPERSEDED","SERVICE_RETIRED");
 private static final List<String> DIFF_FIELDS=List.of("title","locationRef","departmentRef","serviceCode","schemaVersion",
  "changeImpact","parentRef","effectiveAt","description","owner","deliveredBy","amountMinor","currency","rollbackPlan","areaKind");
 private static final String COLUMNS="id,record_type,status,version,"+
  "fields->>'title' title,fields->>'locationRef' location_ref,fields->>'departmentRef' department_ref,"+
  "fields->>'serviceCode' service_code,fields->>'schemaVersion' schema_version,fields->>'changeImpact' change_impact,"+
  "fields->>'parentRef' parent_ref,fields->>'effectiveAt' effective_at,fields->>'description' description,"+
  "fields->>'owner' owner,fields->>'deliveredBy' delivered_by,fields->>'amountMinor' amount_minor,fields->>'currency' currency,"+
  "fields->>'rollbackPlan' rollback_plan,fields->>'areaKind' area_kind";
 private static final String TERMINAL="('RETIRED','SUPERSEDED','SERVICE_RETIRED','COMPLETED','CANCELLED','CLOSED',"+
  "'FACILITY_CLOSED','FACILITY_CANCELLED','WORK_VERIFIED')";

 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public M29HierarchyService(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}

 private static String text(Map<String,Object> row,String column){return row.get(column)==null?"":String.valueOf(row.get(column));}
 static String key(Map<String,Object> row){
  String service=text(row,"service_code");
  if(!service.isBlank())return service;
  String location=text(row,"location_ref");
  return location.isBlank()?String.valueOf(row.get("id")):location;
 }
 /** A fee as whole minor units, or null when the record has none. */
 private static Long amount(Map<String,Object> row){
  String text=text(row,"amount_minor");
  try{return text.isBlank()?null:new java.math.BigDecimal(text).longValueExact();}catch(ArithmeticException|NumberFormatException e){return null;}
 }
 private static String iso(Object value){return value instanceof Timestamp t?t.toInstant().toString():null;}

 /** Pure tree construction: one node per key, the published version wins, else the most recently updated row. */
 static Hierarchy build(List<Map<String,Object>> newestFirst,boolean truncated){
  Map<String,Map<String,Object>> chosen=new LinkedHashMap<>();
  Map<String,Integer> versions=new HashMap<>();
  Map<String,String> byId=new HashMap<>();
  for(var row:newestFirst){
   String key=key(row);
   byId.put(String.valueOf(row.get("id")),key);
   versions.merge(key,1,Integer::sum);
   var current=chosen.get(key);
   if(current==null||(PUBLISHED.contains(text(row,"status"))&&!PUBLISHED.contains(text(current,"status"))))chosen.put(key,row);
  }
  Map<String,String> parents=new HashMap<>();
  Set<String> missing=new HashSet<>();
  chosen.forEach((key,row)->{
   String ref=text(row,"parent_ref");
   if(ref.isBlank())return;
   String parent=chosen.containsKey(ref)?ref:byId.get(ref);
   if(parent==null)missing.add(key);
   else parents.put(key,parent);
  });
  // Areas that name each other as parent must not disappear: they are shown as roots and marked.
  Set<String> cycle=new HashSet<>();
  for(String start:chosen.keySet()){
   Set<String> seen=new LinkedHashSet<>();
   String at=start;
   while(at!=null&&seen.add(at))at=parents.get(at);
   if(start.equals(at))cycle.add(start);
  }
  Map<String,List<String>> children=new TreeMap<>();
  parents.forEach((child,parent)->{if(!cycle.contains(child))children.computeIfAbsent(parent,x->new ArrayList<>()).add(child);});
  children.values().forEach(Collections::sort);
  List<Node> nodes=new ArrayList<>();
  List<String> roots=new ArrayList<>();
  chosen.forEach((key,row)->{
   boolean inCycle=cycle.contains(key);
   String parent=inCycle?null:parents.get(key);
   if(parent==null)roots.add(key);
   nodes.add(new Node((UUID)row.get("id"),key,text(row,"record_type"),text(row,"status"),((Number)row.get("version")).longValue(),
    text(row,"title"),text(row,"parent_ref"),parent,text(row,"department_ref"),text(row,"effective_at"),
    versions.get(key),missing.contains(key),inCycle,children.getOrDefault(key,List.of()),
    text(row,"owner"),text(row,"delivered_by"),amount(row),text(row,"currency"),text(row,"rollback_plan"),text(row,"description"),text(row,"area_kind")));
  });
  nodes.sort(Comparator.comparing(Node::key));
  Collections.sort(roots);
  return new Hierarchy(List.copyOf(nodes),List.copyOf(roots),truncated);
 }

 private List<Map<String,Object>> items(OperationWorkflow.Actor actor){
  return jdbc.queryForList("SELECT "+COLUMNS+" FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M29' "+
   "ORDER BY updated_at DESC,id LIMIT ?",actor.cell(),actor.facility(),MAX_NODES+1);
 }
 private static Hierarchy hierarchyOf(List<Map<String,Object>> rows){
  boolean truncated=rows.size()>MAX_NODES;
  return build(truncated?rows.subList(0,MAX_NODES):rows,truncated);
 }
 /** The tree of areas and services, one node per key. Needs m29:read. */
 public Hierarchy hierarchy(OperationWorkflow.Actor actor){
  actor.require("m29:read");
  return store.scoped(actor,()->hierarchyOf(items(actor)));
 }

 private List<Publication> publications(OperationWorkflow.Actor actor,String key){
  return jdbc.queryForList("SELECT publication_id,item_id,schema_version,item_version,effective_at,published_at,superseded_at,publication_kind "+
   "FROM medicuria_operations.facility_publications WHERE cell_id=? AND facility_id=? AND config_key=? "+
   "ORDER BY published_at DESC,publication_id DESC LIMIT 20",actor.cell(),actor.facility(),key).stream()
   .map(r->new Publication((UUID)r.get("publication_id"),(UUID)r.get("item_id"),text(r,"schema_version"),
    ((Number)r.get("item_version")).longValue(),iso(r.get("effective_at")),iso(r.get("published_at")),
    iso(r.get("superseded_at")),text(r,"publication_kind"))).toList();
 }
 /** The review uses the entire facility graph. The 500-row page is only a browsing projection.
  * Choose the same published-first version per key as build(), resolving either a key or any version's UUID.
  * A cycle member is a root in the browse tree: exclude its ancestors before walking its other branches.
  * Only reachable descendant keys are returned to the application.
  */
 private List<String> descendantKeys(OperationWorkflow.Actor actor,String root){
  return jdbc.queryForList("""
   WITH RECURSIVE versions AS (
    SELECT id,updated_at,status,fields->>'parentRef' AS parent_ref,
      COALESCE(NULLIF(fields->>'serviceCode',''),NULLIF(fields->>'locationRef',''),id::text) AS node_key
    FROM medicuria_operations.items
    WHERE cell_id=? AND facility_id=? AND module_id='M29'
   ), chosen AS (
    SELECT DISTINCT ON (node_key) node_key,parent_ref FROM versions
    ORDER BY node_key,(status IN ('PUBLISHED','SERVICE_PUBLISHED')) DESC,updated_at DESC,id
   ), edges AS (
    SELECT child.node_key AS child_key,COALESCE(by_key.node_key,by_id.node_key) AS parent_key
    FROM chosen child
    LEFT JOIN chosen by_key ON by_key.node_key=child.parent_ref
    LEFT JOIN versions by_id ON by_key.node_key IS NULL AND by_id.id::text=child.parent_ref
    WHERE child.parent_ref IS NOT NULL
   ), ancestors(node_key) AS (
    SELECT CAST(? AS text)
    UNION
    SELECT edges.parent_key FROM edges JOIN ancestors ON edges.child_key=ancestors.node_key
    WHERE edges.parent_key IS NOT NULL
   ), descendants(node_key) AS (
    SELECT child_key FROM edges WHERE parent_key=? AND child_key NOT IN (SELECT node_key FROM ancestors)
    UNION ALL
    SELECT edges.child_key FROM edges JOIN descendants ON edges.parent_key=descendants.node_key
   )
   SELECT node_key FROM descendants ORDER BY node_key COLLATE "C"
   """,String.class,actor.cell(),actor.facility(),root,root);
 }
 /**
  * What a change would touch: the fields that differ from the version in force, the records that point at it, its descendants, and what would
  * stop its publication. Needs m29:read. Changes nothing.
  */
 public Impact impact(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m29:read");
  return store.scoped(actor,()->{
   var found=jdbc.queryForList("SELECT "+COLUMNS+",updated_at FROM medicuria_operations.items "+
    "WHERE cell_id=? AND facility_id=? AND module_id='M29' AND id=?",actor.cell(),actor.facility(),itemId);
   if(found.isEmpty())throw new WorkflowViolation("not_found");
   var item=found.getFirst();
   String key=key(item),status=text(item,"status");
   long version=((Number)item.get("version")).longValue();
   var history=publications(actor,key);
   Publication inForce=history.stream().filter(p->p.supersededAt()==null).findFirst().orElse(null);
   Map<String,Object> baseline=null;
   if(inForce!=null){
    var rows=jdbc.queryForList("SELECT "+COLUMNS+" FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M29' AND id=?",
     actor.cell(),actor.facility(),inForce.itemId());
    if(!rows.isEmpty())baseline=rows.getFirst();
   }
   List<Change> changes=new ArrayList<>();
   for(String field:DIFF_FIELDS){
    String column=field.replaceAll("([A-Z])","_$1").toLowerCase(Locale.ROOT);
    String was=baseline==null?"":text(baseline,column),now=text(item,column);
    if(!was.equals(now))changes.add(new Change(field,was,now));
   }
   List<Dependent> dependents=new ArrayList<>();
   addDependents(actor,dependents,"parent","M29","fields->>'parentRef'",key,itemId);
   addDependents(actor,dependents,"department","M29","fields->>'departmentRef'",key,itemId);
   addDependents(actor,dependents,"location","M29","fields->>'locationRef'",key,itemId);
   addDependents(actor,dependents,"location","M23","fields->>'locationRef'",key,itemId);
   addDependents(actor,dependents,"origin","M25","fields->>'originRef'",key,itemId);
   addDependents(actor,dependents,"destination","M25","fields->>'destinationRef'",key,itemId);
   List<String> descendants=descendantKeys(actor,key);
   String action=switch(status){case "REVIEWED"->"PUBLISH";case "SERVICE_REVIEWED"->"PUBLISH_SERVICE";case "SUPERSEDED"->"ROLLBACK";default->null;};
   Approval approval=null;
   List<String> blockers=new ArrayList<>();
   if(action!=null){
    var valid=jdbc.queryForList("SELECT valid_until FROM medicuria_operations.external_evidence WHERE cell_id=? AND facility_id=? "+
     "AND item_id=? AND for_action=? AND expected_version=? AND evidence_kind='impact_approved' AND revoked_at IS NULL "+
     "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() ORDER BY valid_until DESC LIMIT 1",
     actor.cell(),actor.facility(),itemId,action,version);
    boolean byPublisher=M29Approvals.approvalCoversImpact(jdbc,actor.cell(),actor.facility());
    approval=new Approval(action,!valid.isEmpty(),valid.isEmpty()?null:iso(valid.getFirst().get("valid_until")),byPublisher);
    if(valid.isEmpty()&&!byPublisher)blockers.add("impact_approval_missing");
   }
   if(text(item,"change_impact").isBlank())blockers.add("change_impact_required");
   String effective=text(item,"effective_at");
   if(!effective.isBlank()&&!"ROLLBACK".equals(action)){
    try{
     Instant proposed=Instant.parse(effective);
     history.stream().map(Publication::effectiveAt).filter(Objects::nonNull).map(Instant::parse).max(Comparator.naturalOrder())
      .filter(proposed::isBefore).ifPresent(x->blockers.add("effective_date_precedes_prior_publication"));
    }catch(RuntimeException e){blockers.add("invalid_effective_at");}
   }
   boolean rollback=RETIRED.contains(status)&&history.stream().anyMatch(p->itemId.equals(p.itemId())&&p.supersededAt()!=null);
   return new Impact(itemId,key,text(item,"record_type"),status,version,effective,List.copyOf(changes),inForce,
    List.copyOf(dependents),List.copyOf(descendants),history,approval,List.copyOf(blockers),rollback);
  });
 }
 private void addDependents(OperationWorkflow.Actor actor,List<Dependent> out,String relation,String module,String expression,String key,UUID self){
  jdbc.queryForList("SELECT record_type,status,count(*) n FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
   "AND module_id=? AND "+expression+"=? AND id<>? AND status NOT IN "+TERMINAL+" GROUP BY record_type,status ORDER BY record_type,status",
   actor.cell(),actor.facility(),module,key,self)
   .forEach(r->out.add(new Dependent(module,text(r,"record_type"),text(r,"status"),relation,((Number)r.get("n")).longValue())));
 }
}
