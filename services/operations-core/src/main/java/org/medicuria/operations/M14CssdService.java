package org.medicuria.operations;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Theatre sterilisation (CSSD) of the drawing 13-theatre.html, inside M14 (V538, contract medicuria-m14-cssd-v1.json): instrument sets from use
 * back to sterile, steriliser cycles, release by a second person, failure, recall to the patients who received a set, sterilisers with their daily
 * and biological tests, and the reservation of a sterile set for a theatre case.
 *
 * Every write is one idempotent command of M14Service.cmd (scoped transaction, row-level security, m14_commands replay) and writes its
 * m14_audit_events row and m14_outbox event in the same transaction. Permissions reuse the M14 grants that the theatre jobs already hold:
 * reading needs m14:read; recording needs m14:readiness (sterilisation technician) or m14:intraop (theatre nurse); adding a steriliser needs
 * m14:configure. The database refuses a release by the person who started the cycle whatever the caller is.
 */
@Service
public final class M14CssdService {
 static final String MODULE="M14";
 private static final String S="medicuria_operations.";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final M14Service theatre;
 /** Direct construction (tests): the deployment zone is MEDICURIA_OPERATIONS_FACILITY_ZONE when set. */
 public M14CssdService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre){this(store,jdbc,theatre,System.getenv().getOrDefault("MEDICURIA_OPERATIONS_FACILITY_ZONE",""));}
 /** Spring: the install default of the facility time zone comes from application.yml (medicuria.ops.facility-zone), never from a Java constant. */
 @org.springframework.beans.factory.annotation.Autowired
 public M14CssdService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre,@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){
  this.store=store;this.jdbc=jdbc;this.theatre=theatre;this.zones=FacilityZones.operations(facilityZone);}

 private static void requireRecorder(Actor a){
  if(!a.permissions().contains("m14:readiness"))a.require("m14:intraop");
 }
 private static Object out(Object v){
  if(v instanceof java.sql.Timestamp t)return t.toInstant().toString();
  if(v instanceof java.sql.Date d)return d.toLocalDate().toString();
  if(v instanceof UUID u)return u.toString();
  if(v instanceof BigDecimal b)return b.stripTrailingZeros().toPlainString();
  return v;
 }
 private List<Map<String,Object>> rows(String sql,Object...args){
  return jdbc.queryForList(sql,args).stream().map(r->{Map<String,Object> m=new LinkedHashMap<>();r.forEach((k,v)->m.put(k,out(v)));return m;}).toList();
 }
 /** The facility time zone: M02's setting, else medicuria.ops.facility-zone. */
 private final FacilityZones zones;
 private java.time.ZoneId zone(Actor a){return zones.read(a.cell(),a.facility()).orElseThrow(()->new IllegalStateException("facility_zone_not_configured"));}
 /** Asked before a transaction opens, so that no database connection waits for the scheduling service; {@link #today} then finds the answer kept. */
 private void readZone(Actor a){zones.read(a.cell(),a.facility());}
 /** Today in the hospital's time zone; also binds it for the database checks (m14_cssd_today) of this transaction. */
 private LocalDate today(Actor a){
  java.time.ZoneId z=zone(a);
  jdbc.queryForObject("SELECT set_config('medicuria.facility_zone',?,true)",String.class,z.getId());
  return LocalDate.now(z);
 }
 private void bindActor(Actor a){jdbc.queryForObject("SELECT set_config('medicuria.m14_actor',?,true)",String.class,a.actor().toString());}
 private String nextCode(Actor a,String table,String prefix){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text","m14-cssd|"+table+"|"+a.cell()+"|"+a.facility());
  long n=jdbc.queryForObject("SELECT count(*) FROM "+S+table+" WHERE cell_id=? AND facility_id=?",Long.class,a.cell(),a.facility())+1;
  return prefix+String.format(Locale.ROOT,"%04d",n);
 }
 private void setEvent(Actor a,UUID setId,String action,String from,String to,UUID caseId,UUID cycleId,String note){setEvent(a,setId,action,from,to,caseId,cycleId,note,M14CssdRules.StepDetails.NONE,null);}
 /** The step details (V1075) ride on the add-only event row: clean method and dry, pieces counted and indicator placed. */
 private void setEvent(Actor a,UUID setId,String action,String from,String to,UUID caseId,UUID cycleId,String note,M14CssdRules.StepDetails d,String emergencyReason){
  jdbc.update("INSERT INTO "+S+"m14_cssd_set_events(cell_id,facility_id,event_id,set_id,action,from_state,to_state,case_id,cycle_id,note,actor_id,clean_method,clean_dry_confirmed,pieces_counted,indicator_placed,return_condition,emergency_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),UUID.randomUUID(),setId,action,from,to,caseId,cycleId,note,a.actor(),d.method(),d.cleanDry(),d.pieces(),d.indicator(),d.condition(),emergencyReason);
 }
 private void machineEvent(Actor a,UUID machine,String kind,String result,String note){
  jdbc.update("INSERT INTO "+S+"m14_cssd_steriliser_events(cell_id,facility_id,event_id,sterilizer_id,kind,result,note,actor_id) VALUES(?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),UUID.randomUUID(),machine,kind,result,note,a.actor());
 }
 private Map<String,Object> lockSet(Actor a,UUID id){
  var r=jdbc.queryForList("SELECT * FROM "+S+"m14_cssd_sets WHERE cell_id=? AND facility_id=? AND set_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.size()!=1)throw new WorkflowViolation("not_found");return r.getFirst();
 }
 private Map<String,Object> lockCycle(Actor a,UUID id){
  var r=jdbc.queryForList("SELECT * FROM "+S+"m14_cssd_cycles WHERE cell_id=? AND facility_id=? AND cycle_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.size()!=1)throw new WorkflowViolation("not_found");return r.getFirst();
 }
 private Map<String,Object> lockMachine(Actor a,UUID id){
  var r=jdbc.queryForList("SELECT * FROM "+S+"m14_cssd_sterilisers WHERE cell_id=? AND facility_id=? AND sterilizer_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.size()!=1)throw new WorkflowViolation("not_found");return r.getFirst();
 }
 private static LocalDate date(Object v){return v==null?null:v instanceof java.sql.Date d?d.toLocalDate():(LocalDate)v;}
 private static long ver(Map<String,Object> r){return ((Number)r.get("version")).longValue();}

 /**
  * A released load (alias c) run between the last passing biological test of its steriliser and a failed one: the first test after its start failed.
  * It stays "to check again" after the machine passes again, until the load is recalled; the setting does not change this list.
  */
 private static final String LOAD_TO_CHECK="c.state='RELEASED' AND (SELECT t.result FROM "+S+"m14_cssd_steriliser_events t WHERE t.cell_id=c.cell_id AND t.facility_id=c.facility_id "+
  "AND t.sterilizer_id=c.sterilizer_id AND t.kind='BIOLOGICAL_TEST' AND t.occurred_at>c.started_at ORDER BY t.occurred_at,t.event_id LIMIT 1)='FAIL'";
 /** A reservation held by a cancelled case is shown as none (reserveSet gives it back), so the set is offered again. */
 private static final String SET_COLS="set_id AS \"setId\",code,name,pieces,state,last_cycle_id AS \"lastCycleId\",sterile_until AS \"sterileUntil\",(SELECT h.case_id FROM "+S+"m14_cases h WHERE h.cell_id=m14_cssd_sets.cell_id "+
  "AND h.facility_id=m14_cssd_sets.facility_id AND h.case_id=m14_cssd_sets.reserved_case_id AND h.state<>'CANCELLED') AS \"reservedCaseId\","+
  "(m14_cssd_sets.state IN('STERILE','ISSUED') AND EXISTS(SELECT 1 FROM "+S+"m14_cssd_cycles c WHERE c.cell_id=m14_cssd_sets.cell_id AND c.facility_id=m14_cssd_sets.facility_id "+
  "AND c.cycle_id=m14_cssd_sets.last_cycle_id AND "+LOAD_TO_CHECK+")) AS \"checkAgain\",version";
 private static final String CYCLE_COLS="c.cycle_id AS \"cycleId\",c.code,c.sterilizer_id AS \"sterilizerId\",m.name AS \"sterilizerName\",c.programme_code AS \"programme\",c.state,"+
  "c.started_at AS \"startedAt\",c.started_by AS \"startedBy\",c.temperature_c AS \"temperatureC\",c.pressure_bar AS \"pressureBar\",c.holding_minutes AS \"holdingMinutes\","+
  "c.indicator,c.values_by AS \"valuesBy\",c.values_at AS \"valuesAt\",c.decided_by AS \"decidedBy\",c.decided_at AS \"decidedAt\",c.decision_note AS \"decisionNote\","+
  "c.recalled_by AS \"recalledBy\",c.recalled_at AS \"recalledAt\",c.recall_reason AS \"recallReason\",c.version,"+
  "(SELECT COALESCE(string_agg(x.set_id::text,',' ORDER BY x.set_id),'') FROM "+S+"m14_cssd_cycle_sets x WHERE x.cell_id=c.cell_id AND x.facility_id=c.facility_id AND x.cycle_id=c.cycle_id) AS \"setIds\"";
 private static final String CYCLE_FROM=" FROM "+S+"m14_cssd_cycles c JOIN "+S+"m14_cssd_sterilisers m ON m.cell_id=c.cell_id AND m.facility_id=c.facility_id AND m.sterilizer_id=c.sterilizer_id ";
 /**
  * The set events that tie a patient to a set (alias e, case alias k): every issue for a case, and every reservation. A reservation is left out
  * only when it surely ended without use: the case was cancelled, it was given back (UNRESERVED), or the same load of the set was issued to another case while this case never
  * entered theatre. When in doubt the patient is named: a recall must never miss one.
  */
 private static final String RECEIVED="(e.action='ISSUED' OR (e.action='RESERVED' AND k.state<>'CANCELLED' AND (k.state IN('IN_PROCEDURE','RECOVERY','COMPLETED') OR NOT EXISTS(SELECT 1 FROM "+S+"m14_cssd_set_events z "+
  "WHERE z.cell_id=e.cell_id AND z.facility_id=e.facility_id AND z.set_id=e.set_id AND z.cycle_id=e.cycle_id AND z.occurred_at>=e.occurred_at "+
  "AND ((z.action='UNRESERVED' AND z.case_id=e.case_id) OR (z.action='ISSUED' AND z.case_id IS NOT NULL AND z.case_id<>e.case_id)))))) ";
 private static Map<String,Object> arrays(Map<String,Object> r){
  Object ids=r.get("setIds");
  r.put("setIds",ids==null||ids.toString().isEmpty()?List.of():List.of(ids.toString().split(",")));
  return r;
 }

 // ---------------------------------------------------------------- reads
 public Map<String,Object> listSets(Actor a,String state,Integer limit){return listSets(a,state,limit,null);}
 /** offset pages past the first page, so a packed or sterile set is never missing from a choice (invalid_offset otherwise). */
 public Map<String,Object> listSets(Actor a,String state,Integer limit,Integer offset){
  a.require("m14:read");int o=M14CssdRules.offset(offset);
  if(state!=null&&!M14CssdRules.SET_STATES.contains(state))throw new WorkflowViolation("invalid_state");
  int n=M14CssdRules.limit(limit);
  readZone(a);
  return store.scoped(a,()->{
   var items=state==null?rows("SELECT "+SET_COLS+" FROM "+S+"m14_cssd_sets WHERE cell_id=? AND facility_id=? ORDER BY code,set_id LIMIT ? OFFSET ?",a.cell(),a.facility(),n,o)
    :rows("SELECT "+SET_COLS+" FROM "+S+"m14_cssd_sets WHERE cell_id=? AND facility_id=? AND state=? ORDER BY code,set_id LIMIT ? OFFSET ?",a.cell(),a.facility(),state,n,o);
   return Map.of("items",items,"today",today(a).toString());
  });
 }
 public Map<String,Object> setDetails(Actor a,UUID id){
  a.require("m14:read");
  readZone(a);
  return store.scoped(a,()->{
   var set=rows("SELECT "+SET_COLS+" FROM "+S+"m14_cssd_sets WHERE cell_id=? AND facility_id=? AND set_id=?",a.cell(),a.facility(),id);
   if(set.isEmpty())throw new WorkflowViolation("not_found");
   Object cycleId=set.getFirst().get("lastCycleId");
   Map<String,Object> cycle=null;
   if(cycleId!=null){var c=rows("SELECT "+CYCLE_COLS+CYCLE_FROM+"WHERE c.cell_id=? AND c.facility_id=? AND c.cycle_id=?",a.cell(),a.facility(),UUID.fromString((String)cycleId));
    cycle=c.isEmpty()?null:arrays(new LinkedHashMap<>(c.getFirst()));}
   // One line per case and load; "action" says whether the set was issued to the case or only reserved for it.
   var used=rows("SELECT * FROM (SELECT DISTINCT ON (e.case_id,e.cycle_id) e.case_id AS \"caseId\",e.cycle_id AS \"cycleId\",e.action,e.occurred_at AS \"reservedAt\",k.scheduled_start AS \"scheduledStart\",k.patient_ref AS \"patientRef\","+
    "k.procedure_code AS \"procedureCode\",k.room_code AS \"roomCode\",k.state FROM "+S+"m14_cssd_set_events e JOIN "+S+"m14_cases k ON k.cell_id=e.cell_id AND k.facility_id=e.facility_id AND k.case_id=e.case_id "+
    "WHERE e.cell_id=? AND e.facility_id=? AND e.set_id=? AND "+RECEIVED+"ORDER BY e.case_id,e.cycle_id,(e.action='ISSUED') DESC,e.occurred_at DESC) q ORDER BY q.\"reservedAt\" DESC LIMIT 200",a.cell(),a.facility(),id);
   var history=rows("SELECT occurred_at AS \"at\",actor_id AS \"by\",action,from_state AS \"fromState\",to_state AS \"toState\",cycle_id AS \"cycleId\",case_id AS \"caseId\",COALESCE(emergency_reason,note) AS note FROM "+S+
    "m14_cssd_set_events WHERE cell_id=? AND facility_id=? AND set_id=? ORDER BY occurred_at DESC,event_id LIMIT 500",a.cell(),a.facility(),id);
   var m=new LinkedHashMap<String,Object>();
   m.put("set",set.getFirst());m.put("cycle",cycle);m.put("usedFor",used);m.put("history",history);m.put("today",today(a).toString());
   return m;
  });
 }
 public Map<String,Object> listCycles(Actor a,String state,Integer limit){return listCycles(a,state,limit,null);}
 /** offset pages past the first page, so the sterilisation register is never cut at the first page (invalid_offset otherwise). */
 public Map<String,Object> listCycles(Actor a,String state,Integer limit,Integer offset){
  a.require("m14:read");int o=M14CssdRules.offset(offset);
  if(state!=null&&!M14CssdRules.CYCLE_STATES.contains(state))throw new WorkflowViolation("invalid_state");
  int n=M14CssdRules.limit(limit);
  return store.scoped(a,()->{
   var items=(state==null?rows("SELECT "+CYCLE_COLS+CYCLE_FROM+"WHERE c.cell_id=? AND c.facility_id=? ORDER BY c.started_at DESC,c.cycle_id LIMIT ? OFFSET ?",a.cell(),a.facility(),n,o)
    :rows("SELECT "+CYCLE_COLS+CYCLE_FROM+"WHERE c.cell_id=? AND c.facility_id=? AND c.state=? ORDER BY c.started_at DESC,c.cycle_id LIMIT ? OFFSET ?",a.cell(),a.facility(),state,n,o))
    .stream().map(r->arrays(new LinkedHashMap<>(r))).toList();
   var m=new LinkedHashMap<String,Object>();m.put("items",items);
   Object programmes=FacilitySettings.stored(jdbc,a.cell(),a.facility(),MODULE,"cssd_programmes");
   m.put("programmes",programmes==null?programmesFallback():programmes);
   return m;
  });
 }
 private static Object programmesFallback(){
  return FacilitySettings.SPECS.get(MODULE).stream().filter(s->s.key().equals("cssd_programmes")).findFirst().orElseThrow().fallback();
 }
 public Map<String,Object> cycleDetails(Actor a,UUID id){
  a.require("m14:read");
  return store.scoped(a,()->{
   var c=rows("SELECT "+CYCLE_COLS+CYCLE_FROM+"WHERE c.cell_id=? AND c.facility_id=? AND c.cycle_id=?",a.cell(),a.facility(),id);
   if(c.isEmpty())throw new WorkflowViolation("not_found");
   var load=rows("SELECT s.set_id AS \"setId\",s.code,s.name,s.state,s.last_cycle_id=x.cycle_id AS \"fromThisCycle\" FROM "+S+"m14_cssd_cycle_sets x JOIN "+S+"m14_cssd_sets s "+
    "ON s.cell_id=x.cell_id AND s.facility_id=x.facility_id AND s.set_id=x.set_id WHERE x.cell_id=? AND x.facility_id=? AND x.cycle_id=? ORDER BY s.code",a.cell(),a.facility(),id);
   var m=new LinkedHashMap<String,Object>();
   m.put("cycle",arrays(new LinkedHashMap<>(c.getFirst())));m.put("load",load);m.put("patients",patients(a,id));
   m.put("history",rows("SELECT occurred_at AS \"at\",actor_id AS \"by\",action,to_state AS \"toState\",case_id AS \"caseId\" FROM "+S+"m14_audit_events WHERE cell_id=? AND facility_id=? AND subject=? ORDER BY occurred_at DESC LIMIT 200",
    a.cell(),a.facility(),"cycle:"+id));
   return m;
  });
 }
 private List<Map<String,Object>> patients(Actor a,UUID cycleId){
  // Every case that received, or is still to receive, a set of this load: issued sets as well as reserved ones, the issue shown first.
  return rows("SELECT DISTINCT ON (e.case_id) e.case_id AS \"caseId\",e.set_id AS \"setId\",e.action,k.scheduled_start AS \"scheduledStart\",k.patient_ref AS \"patientRef\",k.procedure_code AS \"procedureCode\","+
   "k.room_code AS \"roomCode\",k.state FROM "+S+"m14_cssd_set_events e JOIN "+S+"m14_cases k ON k.cell_id=e.cell_id AND k.facility_id=e.facility_id AND k.case_id=e.case_id "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.cycle_id=? AND "+RECEIVED+"ORDER BY e.case_id,(e.action='ISSUED') DESC,e.occurred_at DESC",a.cell(),a.facility(),cycleId);
 }
 /** The result of the newest biological test of a steriliser, or null when it never had one. */
 private String lastBiologicalTest(Actor a,UUID machine){
  var r=jdbc.queryForList("SELECT result FROM "+S+"m14_cssd_steriliser_events WHERE cell_id=? AND facility_id=? AND sterilizer_id=? AND kind='BIOLOGICAL_TEST' ORDER BY occurred_at DESC,event_id DESC LIMIT 1",
   String.class,a.cell(),a.facility(),machine);
  return r.isEmpty()?null:r.getFirst();
 }
 /** Is this load one to check again ({@link #LOAD_TO_CHECK})? */
 private boolean toCheckAgain(Actor a,UUID cycleId){
  return cycleId!=null&&jdbc.queryForObject("SELECT count(*) FROM "+S+"m14_cssd_cycles c WHERE c.cell_id=? AND c.facility_id=? AND c.cycle_id=? AND "+LOAD_TO_CHECK,Long.class,a.cell(),a.facility(),cycleId)>0;
 }
 private boolean failedTestStops(Actor a){return FacilitySettings.number(jdbc,a.cell(),a.facility(),MODULE,"cssd_failed_biological_test_stops_steriliser")==1;}
 /**
  * The sets of the loads to check again, newest load first: still sterile or at theatre from that load, or already given to an operation. Each names
  * its operations ("used" once the patient was in theatre). A set that came back unused and was cleaned again is not listed.
  */
 private List<Map<String,Object>> setsToCheck(Actor a,UUID machine){
  var found=rows("SELECT c.cycle_id AS \"cycleId\",c.code AS \"cycleCode\",c.started_at AS \"startedAt\",c.sterilizer_id AS \"sterilizerId\",m.name AS \"sterilizerName\",s.set_id AS \"setId\",s.code AS \"setCode\",s.name,"+
   "CASE WHEN s.last_cycle_id=c.cycle_id THEN s.state END AS \"setState\",u.case_id AS \"caseId\",u.patient_ref AS \"patientRef\",u.procedure_code AS \"procedureCode\",u.room_code AS \"roomCode\","+
   "u.scheduled_start AS \"scheduledStart\",u.state AS \"caseState\" "+CYCLE_FROM+"JOIN "+S+"m14_cssd_cycle_sets l ON l.cell_id=c.cell_id AND l.facility_id=c.facility_id AND l.cycle_id=c.cycle_id "+
   "JOIN "+S+"m14_cssd_sets s ON s.cell_id=l.cell_id AND s.facility_id=l.facility_id AND s.set_id=l.set_id "+
   "LEFT JOIN LATERAL (SELECT DISTINCT e.set_id,k.case_id,k.patient_ref,k.procedure_code,k.room_code,k.scheduled_start,k.state FROM "+S+"m14_cssd_set_events e LEFT JOIN "+S+"m14_cases k "+
   "ON k.cell_id=e.cell_id AND k.facility_id=e.facility_id AND k.case_id=e.case_id WHERE e.cell_id=c.cell_id AND e.facility_id=c.facility_id AND e.cycle_id=c.cycle_id AND e.set_id=s.set_id AND "+RECEIVED+") u ON true "+
   "WHERE c.cell_id=? AND c.facility_id=? AND (?::uuid IS NULL OR c.sterilizer_id=?::uuid) AND "+LOAD_TO_CHECK+" AND ((s.last_cycle_id=c.cycle_id AND s.state IN('STERILE','ISSUED')) OR u.set_id IS NOT NULL) "+
   "ORDER BY c.started_at DESC,c.cycle_id,s.code,s.set_id,u.scheduled_start,u.case_id",a.cell(),a.facility(),machine,machine);
  var sets=new LinkedHashMap<String,Map<String,Object>>();
  for(var r:found){
   var one=sets.computeIfAbsent(r.get("cycleId")+"|"+r.get("setId"),k->{
    var m=new LinkedHashMap<String,Object>();
    for(String f:List.of("setId","setCode","name","setState","cycleId","cycleCode","startedAt","sterilizerId","sterilizerName"))m.put(f,r.get(f));
    m.put("operations",new ArrayList<Map<String,Object>>());return m;
   });
   if(r.get("caseId")==null)continue;
   var o=new LinkedHashMap<String,Object>();
   for(String f:List.of("caseId","patientRef","procedureCode","roomCode","scheduledStart"))o.put(f,r.get(f));
   o.put("state",r.get("caseState"));o.put("used",Set.of("IN_PROCEDURE","RECOVERY","COMPLETED").contains(String.valueOf(r.get("caseState"))));
   operations(one).add(o);
  }
  return new ArrayList<>(sets.values());
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> operations(Map<String,Object> set){return (List<Map<String,Object>>)set.get("operations");}
 public Map<String,Object> listSterilisers(Actor a){
  a.require("m14:read");
  readZone(a);
  return store.scoped(a,()->{
   var m=new LinkedHashMap<String,Object>();
   // What maintenance holds is read from M23 at that moment, never copied: a hold only shows on the machine, it refuses nothing here.
   var held=org.medicuria.operations.api.AssetHolds.held(jdbc,a.cell(),a.facility());
   var machines=rows("SELECT sterilizer_id AS \"sterilizerId\",name,state,daily_test_on AS \"dailyTestOn\",daily_test_result AS \"dailyTestResult\",maintenance_due AS \"maintenanceDue\",asset_ref AS \"assetRef\",version FROM "+S+
    "m14_cssd_sterilisers WHERE cell_id=? AND facility_id=? ORDER BY name",a.cell(),a.facility());
   for(var machine:machines){
    String kind=machine.get("assetRef")==null?null:held.get(UUID.fromString((String)machine.get("assetRef")));
    machine.put("heldByMaintenance",kind!=null);machine.put("heldKind",kind);
    machine.put("lastBiologicalTest",lastBiologicalTest(a,UUID.fromString((String)machine.get("sterilizerId"))));
   }
   m.put("failedBiologicalTestStops",failedTestStops(a));
   m.put("toCheckAgain",setsToCheck(a,null));
   m.put("items",machines);
   m.put("history",rows("SELECT e.occurred_at AS \"at\",e.actor_id AS \"by\",e.kind,e.result,e.note,e.sterilizer_id AS \"sterilizerId\",m.name AS \"sterilizerName\" FROM "+S+"m14_cssd_steriliser_events e JOIN "+S+
    "m14_cssd_sterilisers m ON m.cell_id=e.cell_id AND m.facility_id=e.facility_id AND m.sterilizer_id=e.sterilizer_id WHERE e.cell_id=? AND e.facility_id=? ORDER BY e.occurred_at DESC LIMIT 200",a.cell(),a.facility()));
   m.put("dailyTestRequired",FacilitySettings.number(jdbc,a.cell(),a.facility(),MODULE,"cssd_daily_test_required")==1);
   m.put("today",today(a).toString());
   return m;
  });
 }
 public Map<String,Object> listBiologicalTests(Actor a){
  a.require("m14:read");
  return store.scoped(a,()->Map.of("items",rows("SELECT e.event_id AS \"testId\",e.occurred_at AS \"at\",e.result,e.actor_id AS \"by\",e.sterilizer_id AS \"sterilizerId\",m.name AS \"sterilizerName\" FROM "+S+
   "m14_cssd_steriliser_events e JOIN "+S+"m14_cssd_sterilisers m ON m.cell_id=e.cell_id AND m.facility_id=e.facility_id AND m.sterilizer_id=e.sterilizer_id "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.kind='BIOLOGICAL_TEST' ORDER BY e.occurred_at DESC LIMIT 200",a.cell(),a.facility())));
 }

 // ---------------------------------------------------------------- sets
 public Map<String,Object> createSet(Actor a,Map<String,Object> b){
  requireRecorder(a);
  String name=M14CssdRules.text(b.get("name"),"invalid_name",1,120);int pieces=M14CssdRules.whole(b.get("pieces"),"invalid_pieces",1,500);
  // the hospital's ceiling (setting cssd_set_max_pieces, default 500); the database keeps 500 as the hard limit
  long maxPieces=store.scoped(a,()->FacilitySettings.number(jdbc,a.cell(),a.facility(),MODULE,"cssd_set_max_pieces"));
  if(pieces>maxPieces)throw new WorkflowViolation("invalid_pieces");
  var req=new TreeMap<String,Object>(Map.of("name",name,"pieces",pieces));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"CSSD_SET_CREATE",req,()->{
   String code=nextCode(a,"m14_cssd_sets","SET-");
   jdbc.update("INSERT INTO "+S+"m14_cssd_sets(cell_id,facility_id,set_id,code,name,pieces,state,created_by) VALUES(?,?,?,?,?,?,'DIRTY',?)",a.cell(),a.facility(),id,code,name,pieces,a.actor());
   setEvent(a,id,"CREATED",null,"DIRTY",null,null,null);
   theatre.audit(a,b.get("commandId"),null,"set:"+id,"CSSD_SET_CREATED",null,"DIRTY",1L,req);
   return Map.of("setId",id.toString(),"code",code,"state","DIRTY","version",1);
  });
 }
 public Map<String,Object> advanceSet(Actor a,UUID setId,Map<String,Object> b){
  // A set to check again leaves for theatre only in a true emergency: the theatre lead writes why (V1991).
  String emergency=b.get("emergencyReason")==null?null:M14CssdRules.text(b.get("emergencyReason"),"invalid_emergency_reason",8,500).strip();
  if(emergency==null)requireRecorder(a);
  else{
   a.require("m14:configure");
   if(emergency.length()<8||!"ISSUED".equals(b.get("to")))throw new WorkflowViolation("invalid_emergency_reason");
  }
  String to=M14CssdRules.oneOf(b.get("to"),M14CssdRules.ADVANCE_TARGETS,"invalid_target_state");long expected=M14CssdRules.expectedVersion(b.get("expectedVersion"));
  Boolean countOk=b.get("countOk") instanceof Boolean x?x:null;String note=M14CssdRules.optionalText(b.get("note"),"invalid_note",500);
  var details=M14CssdRules.StepDetails.of(b);
  // "For case" when issued, and the "Condition" of a returned set with "Say which piece." (V1077).
  UUID forCase=b.get("caseId")==null?null:M14CssdRules.uuid(b.get("caseId"),"invalid_case");
  String condition=details.condition();
  M14CssdRules.requireConditionNote(condition,note);
  var req=new TreeMap<String,Object>();req.put("set",setId.toString());req.put("to",to);req.put("v",expected);req.put("count",String.valueOf(countOk));req.put("note",note==null?"":note);req.put("details",details.toString());req.put("case",String.valueOf(forCase));req.put("cond",String.valueOf(condition));
  if(emergency!=null)req.put("emergency",emergency);
  readZone(a);
  return theatre.cmd(a,b.get("commandId"),"CSSD_SET_ADVANCE",req,()->{
   var s=lockSet(a,setId);
   if(ver(s)!=expected)throw new WorkflowViolation("stale_version");
   String from=(String)s.get("state");
   String action=M14CssdRules.advanceAction(from,to,date(s.get("sterile_until")),today(a),countOk);
   M14CssdRules.requireStepDetails(action,details,((Number)s.get("pieces")).intValue());
   boolean back="DIRTY".equals(to),toCheck="ISSUED".equals(to)&&failedTestStops(a)&&toCheckAgain(a,(UUID)s.get("last_cycle_id"));
   if("ISSUED".equals(to))M14CssdRules.requireNotToCheckAgain(toCheck,true,emergency);
   // The reason opens this one door only: any other issue keeps its own right.
   if(!toCheck)requireRecorder(a);
   // A reason written for a set that needs none is not kept.
   String why=toCheck?emergency:null;
   bindActor(a);
   jdbc.update("UPDATE "+S+"m14_cssd_sets SET state=?,emergency_reason=?,emergency_by=?,version=version+1"+(back?",reserved_case_id=NULL,sterile_until=NULL":"")+" WHERE cell_id=? AND facility_id=? AND set_id=?",
    to,why,why==null?null:a.actor(),a.cell(),a.facility(),setId);
   UUID issuedFor=null;
   if("ISSUED".equals(to)){
    issuedFor=forCase!=null?forCase:(UUID)s.get("reserved_case_id");
    if(issuedFor==null)throw new WorkflowViolation("m14_cssd_issue_case_required");
    var c=theatre.lockCase(a,issuedFor,false);
    if(!Set.of("BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE").contains(c.get("state")))throw new WorkflowViolation("invalid_case_state");
   }
   setEvent(a,setId,action,from,to,issuedFor,(UUID)s.get("last_cycle_id"),note,details,why);
   theatre.audit(a,b.get("commandId"),issuedFor,"set:"+setId,"CSSD_SET_"+action,from,to,expected+1,req);
   if(why!=null){
    theatre.audit(a,b.get("commandId"),issuedFor,"set:"+setId,"CSSD_SET_ISSUED_IN_EMERGENCY",from,to,expected+1,req);
    theatre.tell(a,theatre.caseTeamAnd(a,issuedFor,"m14:intraop"),"Set issued in an emergency / Boîte remise en urgence",
     "Set "+s.get("code")+" is to check again: the biological test of its steriliser failed. It was issued in an emergency; the reason is on the case. / La boîte "+s.get("code")+
     " est à revérifier : le test biologique de son stérilisateur a échoué. Elle est remise en urgence ; le motif est dans le dossier.");
   }
   // Issued to another case than the one it was kept for: that case is told, because it now has no sterile set.
   UUID keptFor=(UUID)s.get("reserved_case_id");
   if(issuedFor!=null&&keptFor!=null&&!keptFor.equals(issuedFor)&&!"CANCELLED".equals(theatre.lockCase(a,keptFor,false).get("state")))
    theatre.tell(a,theatre.caseTeamAnd(a,keptFor,"m14:intraop"),"A reserved sterile set went to another case / Une boîte réservée est partie pour une autre intervention",
     "Set "+s.get("code")+" was issued to another case. Reserve another set. / La boîte "+s.get("code")+" est partie pour une autre intervention. Réservez-en une autre.");
   return Map.of("setId",setId.toString(),"state",to,"version",expected+1);
  });
 }
 /** Reserve a STERILE, in-date set for one theatre case (Case Summary, "Reserve a sterile set"). */
 public Map<String,Object> reserveSet(Actor a,UUID caseId,Map<String,Object> b){
  requireRecorder(a);
  UUID setId=M14CssdRules.uuid(b.get("setId"),"invalid_set");long expected=M14CssdRules.expectedVersion(b.get("expectedVersion"));
  var req=new TreeMap<String,Object>(Map.of("case",caseId.toString(),"set",setId.toString(),"v",expected));
  readZone(a);
  return theatre.cmd(a,b.get("commandId"),"CSSD_SET_RESERVE",req,()->{
   var c=theatre.lockCase(a,caseId,true);
   if(Set.of("COMPLETED","CANCELLED").contains(c.get("state")))throw new WorkflowViolation("invalid_case_state");
   var s=lockSet(a,setId);
   if(ver(s)!=expected)throw new WorkflowViolation("stale_version");
   long held=expected;
   if(s.get("reserved_case_id")!=null){
    // A set still held by a case that was cancelled (before V1290 cancelling did not give it back) is given back now and reserved here.
    UUID holder=(UUID)s.get("reserved_case_id");
    if(!"STERILE".equals(s.get("state"))||!"CANCELLED".equals(theatre.lockCase(a,holder,false).get("state")))throw new WorkflowViolation("m14_cssd_set_already_reserved");
    theatre.releaseSet(a,b.get("commandId"),s,holder);held++;
   }
   long next=held+1;
   LocalDate until=date(s.get("sterile_until"));
   if(!"STERILE".equals(s.get("state"))||until==null)throw new WorkflowViolation("m14_cssd_set_not_sterile");
   if(until.isBefore(today(a)))throw new WorkflowViolation("m14_cssd_set_expired");
   M14CssdRules.requireNotToCheckAgain(toCheckAgain(a,(UUID)s.get("last_cycle_id")),failedTestStops(a),null);
   jdbc.update("UPDATE "+S+"m14_cssd_sets SET reserved_case_id=?,version=version+1 WHERE cell_id=? AND facility_id=? AND set_id=?",caseId,a.cell(),a.facility(),setId);
   setEvent(a,setId,"RESERVED","STERILE","STERILE",caseId,(UUID)s.get("last_cycle_id"),null);
   theatre.audit(a,b.get("commandId"),caseId,"set:"+setId,"CSSD_SET_RESERVED","STERILE","STERILE",next,req);
   return Map.of("setId",setId.toString(),"caseId",caseId.toString(),"version",next);
  });
 }
 /** Sets reserved for or issued to one case, for the case card "Sterile sets" (Set / Cycle / State / Trace). */
 public List<Map<String,Object>> caseSets(Actor a,UUID caseId){
  a.require("m14:read");
  return store.scoped(a,()->{
   theatre.lockCase(a,caseId,false);
   return rows("SELECT DISTINCT ON (s.set_id) s.set_id AS \"setId\",s.code,s.name,s.state,s.sterile_until AS \"sterileUntil\",e.cycle_id AS \"cycleId\",c.code AS \"cycleCode\",c.state AS \"cycleState\",e.action,e.emergency_reason AS \"emergencyReason\","+
    "CASE WHEN e.emergency_reason IS NOT NULL THEN e.actor_id END AS \"emergencyBy\",CASE WHEN e.emergency_reason IS NOT NULL THEN e.occurred_at END AS \"emergencyAt\","+
    "COALESCE(s.state IN('STERILE','ISSUED') AND s.last_cycle_id=e.cycle_id AND "+LOAD_TO_CHECK+",false) AS \"checkAgain\" FROM "+S+
    "m14_cssd_set_events e JOIN "+S+"m14_cases k ON k.cell_id=e.cell_id AND k.facility_id=e.facility_id AND k.case_id=e.case_id JOIN "+S+"m14_cssd_sets s ON s.cell_id=e.cell_id AND s.facility_id=e.facility_id AND s.set_id=e.set_id LEFT JOIN "+S+"m14_cssd_cycles c ON c.cell_id=e.cell_id AND c.facility_id=e.facility_id "+
    "AND c.cycle_id=e.cycle_id WHERE e.cell_id=? AND e.facility_id=? AND e.case_id=? AND "+RECEIVED+"ORDER BY s.set_id,(e.action='ISSUED') DESC,e.occurred_at DESC",a.cell(),a.facility(),caseId);
  });
 }

 // ---------------------------------------------------------------- cycles
 public Map<String,Object> startCycle(Actor a,Map<String,Object> b){
  requireRecorder(a);
  UUID machine=M14CssdRules.uuid(b.get("sterilizerId"),"invalid_steriliser");String programme=M14CssdRules.code(b.get("programmeCode"),"invalid_programme");
  List<UUID> sets=M14CssdRules.setIds(b.get("setIds"));
  var req=new TreeMap<String,Object>(Map.of("machine",machine.toString(),"programme",programme,"sets",sets.stream().map(UUID::toString).sorted().toList()));
  UUID id=UUID.randomUUID();
  readZone(a);
  return theatre.cmd(a,b.get("commandId"),"CSSD_CYCLE_START",req,()->{
   FacilitySettings.requireCode(jdbc,a.cell(),a.facility(),MODULE,"cssd_programmes",programme,"m14_cssd_programme_not_configured");
   var m=lockMachine(a,machine);LocalDate today=today(a);
   M14CssdRules.requireUsable((String)m.get("state"),date(m.get("maintenance_due")),date(m.get("daily_test_on")),(String)m.get("daily_test_result"),today,
    FacilitySettings.number(jdbc,a.cell(),a.facility(),MODULE,"cssd_daily_test_required")==1);
   // PostgreSQL stamps the same setting and the same test on the cycle and checks them (V1991).
   M14CssdRules.requireBiologicalTest(lastBiologicalTest(a,machine),failedTestStops(a));
   // "A cycle is already running in it." (V1075 repeats this in the database.)
   if(jdbc.queryForObject("SELECT count(*) FROM "+S+"m14_cssd_cycles WHERE cell_id=? AND facility_id=? AND sterilizer_id=? AND state='RUNNING'",Long.class,a.cell(),a.facility(),machine)>0)
    throw new WorkflowViolation("m14_cssd_steriliser_busy");
   String code=nextCode(a,"m14_cssd_cycles","C-");
   jdbc.update("INSERT INTO "+S+"m14_cssd_cycles(cell_id,facility_id,cycle_id,code,sterilizer_id,programme_code,started_by) VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),id,code,machine,programme,a.actor());
   for(UUID setId:sets){
    var s=lockSet(a,setId);
    if(!"PACKED".equals(s.get("state")))throw new WorkflowViolation("m14_cssd_set_not_packed");
    jdbc.update("INSERT INTO "+S+"m14_cssd_cycle_sets(cell_id,facility_id,cycle_id,set_id) VALUES(?,?,?,?)",a.cell(),a.facility(),id,setId);
    jdbc.update("UPDATE "+S+"m14_cssd_sets SET state='LOADED',last_cycle_id=?,version=version+1 WHERE cell_id=? AND facility_id=? AND set_id=?",id,a.cell(),a.facility(),setId);
    setEvent(a,setId,"LOADED","PACKED","LOADED",null,id,null);
   }
   theatre.audit(a,b.get("commandId"),null,"cycle:"+id,"CSSD_CYCLE_STARTED",null,"RUNNING",1L,req);
   return Map.of("cycleId",id.toString(),"code",code,"state","RUNNING","version",1);
  });
 }
 public Map<String,Object> recordValues(Actor a,UUID cycleId,Map<String,Object> b){
  requireRecorder(a);
  BigDecimal t=M14CssdRules.measure(b.get("temperatureC"),"invalid_temperature",0,200),p=M14CssdRules.measure(b.get("pressureBar"),"invalid_pressure",0,10),
   h=M14CssdRules.measure(b.get("holdingMinutes"),"invalid_holding_time",0,600);
  String ind=M14CssdRules.oneOf(b.get("indicator"),M14CssdRules.PASS_FAIL,"invalid_indicator");
  var req=new TreeMap<String,Object>(Map.of("cycle",cycleId.toString(),"t",t.toPlainString(),"p",p.toPlainString(),"h",h.toPlainString(),"ind",ind));
  return theatre.cmd(a,b.get("commandId"),"CSSD_CYCLE_VALUES",req,()->{
   var c=lockCycle(a,cycleId);
   if(!"RUNNING".equals(c.get("state")))throw new WorkflowViolation("m14_cssd_invalid_cycle_transition");
   jdbc.update("UPDATE "+S+"m14_cssd_cycles SET state='CHECK',temperature_c=?,pressure_bar=?,holding_minutes=?,indicator=?,values_by=?,values_at=clock_timestamp(),version=version+1 "+
    "WHERE cell_id=? AND facility_id=? AND cycle_id=?",t,p,h,ind,a.actor(),a.cell(),a.facility(),cycleId);
   theatre.audit(a,b.get("commandId"),null,"cycle:"+cycleId,"CSSD_CYCLE_VALUES_RECORDED","RUNNING","CHECK",ver(c)+1,req);
   theatre.tell(a,theatre.onShift(a,"m14:intraop","m14:readiness"),"Load waiting for release / Charge à libérer",oneMayRelease(a)?"Cycle "+c.get("code")+" waits to be released. / Cycle "+c.get("code")+" : à libérer."
    :"Cycle "+c.get("code")+": another person releases it. / Cycle "+c.get("code")+" : une autre personne le libère.");
   return Map.of("cycleId",cycleId.toString(),"state","CHECK","version",ver(c)+1);
  });
 }
 /** The hospital's choice (cssd_release_needs_second_person = 0): the person who started the cycle may also decide. PostgreSQL reads the same setting (V1673). */
 private boolean oneMayRelease(Actor a){return FacilitySettings.number(jdbc,a.cell(),a.facility(),MODULE,"cssd_release_needs_second_person")==0;}
 /** Release or fail, by a person other than the one who started the cycle unless the hospital lets one person do both. FAIL holds every set of the load and sends it back to cleaning. */
 public Map<String,Object> decideCycle(Actor a,UUID cycleId,Map<String,Object> b){
  requireRecorder(a);
  String decision=M14CssdRules.oneOf(b.get("decision"),Set.of("RELEASE","FAIL"),"invalid_decision");
  String note="FAIL".equals(decision)?M14CssdRules.text(b.get("note"),"note_required",3,500):M14CssdRules.optionalText(b.get("note"),"invalid_note",500);
  var req=new TreeMap<String,Object>();req.put("cycle",cycleId.toString());req.put("decision",decision);req.put("note",note==null?"":note);
  readZone(a);
  return theatre.cmd(a,b.get("commandId"),"CSSD_CYCLE_DECIDE",req,()->{
   bindActor(a);
   var c=lockCycle(a,cycleId);
   if(!"CHECK".equals(c.get("state")))throw new WorkflowViolation("m14_cssd_invalid_cycle_transition");
   boolean alone=a.actor().equals(c.get("started_by"));
   if(alone&&!oneMayRelease(a))throw new WorkflowViolation("m14_cssd_second_person_required");
   boolean release="RELEASE".equals(decision);
   if(release&&!"PASS".equals(c.get("indicator")))throw new WorkflowViolation("m14_cssd_indicator_failed");
   if(release){
    // The machine is held, so a test recorded at the same moment is either seen here or comes after this release and lists the load. Failing the load stays possible.
    UUID machine=(UUID)c.get("sterilizer_id");lockMachine(a,machine);
    M14CssdRules.requireBiologicalTest(lastBiologicalTest(a,machine),failedTestStops(a));
   }
   String to=release?"RELEASED":"FAILED";
   int days=(int)FacilitySettings.number(jdbc,a.cell(),a.facility(),MODULE,"cssd_sterile_shelf_life_days");LocalDate today=today(a);
   jdbc.update("UPDATE "+S+"m14_cssd_cycles SET state=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,shelf_life_days=?,version=version+1 WHERE cell_id=? AND facility_id=? AND cycle_id=?",
    to,a.actor(),note,release?days:null,a.cell(),a.facility(),cycleId);
   for(var s:jdbc.queryForList("SELECT set_id FROM "+S+"m14_cssd_sets WHERE cell_id=? AND facility_id=? AND last_cycle_id=? AND state='LOADED' FOR UPDATE",UUID.class,a.cell(),a.facility(),cycleId)){
    if(release)jdbc.update("UPDATE "+S+"m14_cssd_sets SET state='STERILE',sterile_until=?,version=version+1 WHERE cell_id=? AND facility_id=? AND set_id=?",today.plusDays(days),a.cell(),a.facility(),s);
    else jdbc.update("UPDATE "+S+"m14_cssd_sets SET state='DIRTY',version=version+1 WHERE cell_id=? AND facility_id=? AND set_id=?",a.cell(),a.facility(),s);
    setEvent(a,s,release?"STERILE":"FAILED","LOADED",release?"STERILE":"DIRTY",null,cycleId,note);
   }
   theatre.audit(a,b.get("commandId"),null,"cycle:"+cycleId,release?"CSSD_CYCLE_RELEASED":"CSSD_CYCLE_FAILED","CHECK",to,ver(c)+1,req);
   if(alone)theatre.audit(a,b.get("commandId"),null,"cycle:"+cycleId,"CSSD_CYCLE_DECIDED_WITHOUT_SECOND_PERSON","CHECK",to,ver(c)+1,req);
   return Map.of("cycleId",cycleId.toString(),"state",to,"version",ver(c)+1);
  });
 }
 /** Recall a released load: every set of it still sterile or issued goes to quarantine; each case that received one is named and notified. */
 public Map<String,Object> recallCycle(Actor a,UUID cycleId,Map<String,Object> b){
  requireRecorder(a);
  String reason=M14CssdRules.text(b.get("reason"),"invalid_reason",8,500);
  var req=new TreeMap<String,Object>(Map.of("cycle",cycleId.toString(),"reason",reason));
  return theatre.cmd(a,b.get("commandId"),"CSSD_CYCLE_RECALL",req,()->{
   bindActor(a);
   var c=lockCycle(a,cycleId);
   if(!"RELEASED".equals(c.get("state")))throw new WorkflowViolation("m14_cssd_invalid_cycle_transition");
   jdbc.update("UPDATE "+S+"m14_cssd_cycles SET state='RECALLED',recalled_by=?,recalled_at=clock_timestamp(),recall_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND cycle_id=?",
    a.actor(),reason,a.cell(),a.facility(),cycleId);
   for(var s:jdbc.queryForList("SELECT set_id,state FROM "+S+"m14_cssd_sets WHERE cell_id=? AND facility_id=? AND last_cycle_id=? AND state IN('STERILE','ISSUED') FOR UPDATE",a.cell(),a.facility(),cycleId)){
    UUID setId=(UUID)s.get("set_id");
    jdbc.update("UPDATE "+S+"m14_cssd_sets SET state='QUARANTINE',version=version+1 WHERE cell_id=? AND facility_id=? AND set_id=?",a.cell(),a.facility(),setId);
    setEvent(a,setId,"QUARANTINED",(String)s.get("state"),"QUARANTINE",null,cycleId,reason);
   }
   var affected=patients(a,cycleId);
   theatre.audit(a,b.get("commandId"),null,"cycle:"+cycleId,"CSSD_CYCLE_RECALLED","RELEASED","RECALLED",ver(c)+1,req);
   // One event per case that received a set of this load, so the outbox consumer reaches its surgeon and theatre nurse.
   for(var p:affected)theatre.audit(a,b.get("commandId"),UUID.fromString((String)p.get("caseId")),"cycle:"+cycleId,"CSSD_RECALL_CASE_AFFECTED",null,null,null,Map.of("cycle",cycleId.toString()));
   // PATIENT SAFETY: the surgeon and the team of every affected case are told, on shift or not, with the theatre nurses and sterilisation on shift.
   var people=new ArrayList<UUID>(theatre.onShift(a,"m14:intraop","m14:readiness"));
   for(var p:affected)people.addAll(theatre.caseTeam(a,UUID.fromString((String)p.get("caseId"))));
   theatre.tell(a,people,"STERILISATION RECALL / RAPPEL DE STÉRILISATION","Cycle "+c.get("code")+" was recalled. Do not use its sets. Patients to check: "+affected.size()+
    ". Open the cycle to see them. / Le cycle "+c.get("code")+" est rappelé. N’utilisez pas ses boîtes. Patients à vérifier : "+affected.size()+". Ouvrez le cycle pour les voir.");
   var out=new LinkedHashMap<String,Object>();
   out.put("cycleId",cycleId.toString());out.put("state","RECALLED");out.put("version",ver(c)+1);
   out.put("affectedCases",affected.stream().map(p->Map.of("caseId",p.get("caseId"),"patientRef",String.valueOf(p.get("patientRef")),"procedureCode",String.valueOf(p.get("procedureCode")))).toList());
   return out;
  });
 }

 // ---------------------------------------------------------------- sterilisers
 public Map<String,Object> addSteriliser(Actor a,Map<String,Object> b){
  a.require("m14:configure");
  String name=M14CssdRules.text(b.get("name"),"invalid_name",1,120);
  LocalDate due;
  try{due=LocalDate.parse(M14CssdRules.text(b.get("maintenanceDue"),"invalid_maintenance_due",10,10));}catch(java.time.format.DateTimeParseException e){throw new WorkflowViolation("invalid_maintenance_due");}
  var req=new TreeMap<String,Object>(Map.of("name",name,"due",due.toString()));
  UUID id=UUID.randomUUID();
  return theatre.cmd(a,b.get("commandId"),"CSSD_STERILISER_ADD",req,()->{
   if(jdbc.queryForObject("SELECT count(*) FROM "+S+"m14_cssd_sterilisers WHERE cell_id=? AND facility_id=? AND name=?",Long.class,a.cell(),a.facility(),name)>0)throw new WorkflowViolation("m14_cssd_steriliser_name_taken");
   jdbc.update("INSERT INTO "+S+"m14_cssd_sterilisers(cell_id,facility_id,sterilizer_id,name,maintenance_due,created_by) VALUES(?,?,?,?,?,?)",a.cell(),a.facility(),id,name,due,a.actor());
   machineEvent(a,id,"ADDED",null,null);
   theatre.audit(a,b.get("commandId"),null,"steriliser:"+id,"CSSD_STERILISER_ADDED",null,"IN_SERVICE",1L,req);
   return Map.of("sterilizerId",id.toString(),"state","IN_SERVICE","version",1);
  });
 }
 /** The equipment records a steriliser can be linked to, for the people who may set the link: name only. */
 public Map<String,Object> equipmentRecords(Actor a){
  requireRecorder(a);
  return store.scoped(a,()->Map.of("items",org.medicuria.operations.api.AssetHolds.records(jdbc,a.cell(),a.facility())));
 }
 /** Links a steriliser to its equipment record, or takes the link away (assetRef null). The state of the machine is not touched. */
 public Map<String,Object> linkAsset(Actor a,UUID machine,Map<String,Object> b){
  requireRecorder(a);
  if(!b.containsKey("assetRef"))throw new WorkflowViolation("invalid_asset_ref");
  UUID asset=b.get("assetRef")==null?null:M14CssdRules.uuid(b.get("assetRef"),"invalid_asset_ref");
  String to=asset==null?"none":asset.toString();
  var req=new TreeMap<String,Object>(Map.of("machine",machine.toString(),"asset",to));
  return theatre.cmd(a,b.get("commandId"),"CSSD_STERILISER_ASSET",req,()->{
   var m=lockMachine(a,machine);
   if(asset!=null&&!org.medicuria.operations.api.AssetHolds.exists(jdbc,a.cell(),a.facility(),asset))throw new WorkflowViolation("invalid_asset_ref");
   try{jdbc.update("UPDATE "+S+"m14_cssd_sterilisers SET asset_ref=?::uuid,version=version+1 WHERE cell_id=? AND facility_id=? AND sterilizer_id=?",
     asset==null?null:asset.toString(),a.cell(),a.facility(),machine);}
   // The unique index of V1830: this record already describes another steriliser.
   catch(org.springframework.dao.DuplicateKeyException e){throw new WorkflowViolation("asset_already_linked");}
   theatre.audit(a,b.get("commandId"),null,"steriliser:"+machine,asset==null?"CSSD_STERILISER_ASSET_UNLINKED":"CSSD_STERILISER_ASSET_LINKED",null,null,ver(m)+1,req);
   return Map.of("sterilizerId",machine.toString(),"linked",asset!=null,"version",ver(m)+1);
  });
 }
 public Map<String,Object> dailyTest(Actor a,UUID machine,Map<String,Object> b){
  requireRecorder(a);
  String result=M14CssdRules.oneOf(b.get("result"),M14CssdRules.PASS_FAIL,"invalid_result");
  var req=new TreeMap<String,Object>(Map.of("machine",machine.toString(),"result",result));
  readZone(a);
  return theatre.cmd(a,b.get("commandId"),"CSSD_DAILY_TEST",req,()->{
   var m=lockMachine(a,machine);
   jdbc.update("UPDATE "+S+"m14_cssd_sterilisers SET daily_test_on=?,daily_test_result=?,version=version+1 WHERE cell_id=? AND facility_id=? AND sterilizer_id=?",today(a),result,a.cell(),a.facility(),machine);
   machineEvent(a,machine,"DAILY_TEST",result,null);
   theatre.audit(a,b.get("commandId"),null,"steriliser:"+machine,"CSSD_DAILY_TEST_RECORDED",null,result,ver(m)+1,req);
   return Map.of("sterilizerId",machine.toString(),"result",result,"version",ver(m)+1);
  });
 }
 public Map<String,Object> changeService(Actor a,UUID machine,Map<String,Object> b){
  requireRecorder(a);
  if(!(b.get("inService") instanceof Boolean in))throw new WorkflowViolation("invalid_service_state");
  String note=M14CssdRules.text(b.get("note"),"note_required",3,500);
  var req=new TreeMap<String,Object>(Map.of("machine",machine.toString(),"in",in,"note",note));
  return theatre.cmd(a,b.get("commandId"),"CSSD_STERILISER_SERVICE",req,()->{
   var m=lockMachine(a,machine);String to=in?"IN_SERVICE":"OUT_OF_SERVICE";
   if(to.equals(m.get("state")))throw new WorkflowViolation("m14_cssd_steriliser_already_"+to.toLowerCase(Locale.ROOT));
   jdbc.update("UPDATE "+S+"m14_cssd_sterilisers SET state=?,version=version+1 WHERE cell_id=? AND facility_id=? AND sterilizer_id=?",to,a.cell(),a.facility(),machine);
   machineEvent(a,machine,to,null,note);
   // The machine's name only; the note stays on the machine's own page.
   if(!in)theatre.tell(a,theatre.onShiftOrAll(a,"m23:maintenance"),"Steriliser out of service / Stérilisateur hors service",
    m.get("name")+": repair needed. / "+m.get("name")+" : réparation demandée.");
   theatre.audit(a,b.get("commandId"),null,"steriliser:"+machine,"CSSD_STERILISER_"+to,(String)m.get("state"),to,ver(m)+1,req);
   return Map.of("sterilizerId",machine.toString(),"state",to,"version",ver(m)+1);
  });
 }
 public Map<String,Object> biologicalTest(Actor a,Map<String,Object> b){
  requireRecorder(a);
  UUID machine=M14CssdRules.uuid(b.get("sterilizerId"),"invalid_steriliser");String result=M14CssdRules.oneOf(b.get("result"),M14CssdRules.PASS_FAIL,"invalid_result");
  var req=new TreeMap<String,Object>(Map.of("machine",machine.toString(),"result",result));
  readZone(a);
  return theatre.cmd(a,b.get("commandId"),"CSSD_BIOLOGICAL_TEST",req,()->{
   var m=lockMachine(a,machine);
   machineEvent(a,machine,"BIOLOGICAL_TEST",result,null);
   theatre.audit(a,b.get("commandId"),null,"steriliser:"+machine,"CSSD_BIOLOGICAL_TEST_RECORDED",null,result,null,req);
   // Nobody on shift at night or on Sunday: everybody who holds the right is told, so a failed test is never silent.
   if("FAIL".equals(result))theatre.tell(a,theatre.onShiftOrAll(a,"m14:intraop","m14:readiness","m14:perform"),"Biological test failed: recall the loads / Test biologique échoué : rappeler",
    "Open the steriliser cycles and recall the loads of this machine. / Ouvrez les cycles et rappelez les charges de cet appareil.");
   var check="FAIL".equals(result)?setsToCheck(a,machine):List.<Map<String,Object>>of();
   // The theatre lead learns which sets to check and which of them were already used in an operation. Never a patient's name: the page shows it.
   if(!check.isEmpty())theatre.tell(a,theatre.onShiftOrAll(a,"m14:configure"),"Instrument sets to check again / Boîtes à revérifier",checkMessage(String.valueOf(m.get("name")),check,zone(a)));
   return Map.of("sterilizerId",machine.toString(),"result",result,"setsToCheck",check.size());
  });
 }
 /** What the theatre lead reads: the number of sets, then each used set with its operations (day and room), at most 10 of them. */
 static String checkMessage(String machine,List<Map<String,Object>> check,java.time.ZoneId zone){
  var used=check.stream().filter(x->operations(x).stream().anyMatch(o->Boolean.TRUE.equals(o.get("used")))).toList();
  String names=used.stream().limit(10).map(x->x.get("setCode")+" ("+operations(x).stream().filter(o->Boolean.TRUE.equals(o.get("used"))).limit(3).map(o->day(o,zone)).collect(java.util.stream.Collectors.joining(", "))+")")
   .collect(java.util.stream.Collectors.joining(", "))+(used.size()>10?" +"+(used.size()-10):"");
  return machine+": "+check.size()+" to check again. "+(used.isEmpty()?"None was used in an operation.":"Already used in an operation: "+names+".")+" Open the page Sterilisers. / "+
   machine+" : "+check.size()+" à revérifier. "+(used.isEmpty()?"Aucune n’a servi à une intervention.":"Déjà utilisées dans une intervention : "+names+".")+" Ouvrez la page Stérilisateurs.";
 }
 private static String day(Map<String,Object> operation,java.time.ZoneId zone){
  Object at=operation.get("scheduledStart"),room=operation.get("roomCode");
  return (at==null?"—":java.time.Instant.parse(at.toString()).atZone(zone).toLocalDate().toString())+(room==null?"":" "+room);
 }
}
