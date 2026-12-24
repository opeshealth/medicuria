package org.medicuria.nursing;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * V507 shared ward round (nurse and doctor), part of the M10 GATED BUILD (Issue #71).
 *  - checks(): what a patient on a bed needs checked today, assembled from what is RECORDED for the stay: the approved revision of an active
 *    care plan (activities coded {@link WardCheckRules#CODE_SYSTEM}), open nursing tasks with that category (the directed orders of V496),
 *    the hospital's per-diagnosis defaults applied to the stay's active diagnoses (setting; install default: vital signs for every patient),
 *    and checks staff added with a reason. The admission reason is the stay's active PRIMARY diagnosis (M05), or null.
 *  - addCheck(): appends a check with its reason; optimistic on the list version, idempotent by command id, audited and outboxed.
 *  - record(): appends a wound, drip line, falls/skin or incident entry (never updated or deleted). Whether it is worrying comes from the
 *    hospital's settings in force; the setting version is stamped on the row and the database recomputes the evaluation on insert.
 *    There is no observation-alert path for these entries (V160 alerts belong to a measured observation and its governed policy), so a
 *    worrying entry answers worrying=true with alertId=null and nothing is invented.
 *  - settings()/changeSettings(): the hospital's ward-round settings (append-only versions, administrators with clinical:workflow_rules).
 * Tenant, facility and actor come from the verified bearer and the row-level security of the restricted runtime role.
 */
public final class WardRoundJdbc {
 static final String READ="nursing_task:read",WRITE="nursing_task:write",SETTINGS="clinical:workflow_rules";
 /** Technical bound on device clock drift for recordedAt (not a hospital choice; see registers/hardcoded-settings-allowlist.json). */
 static final long CLOCK_DRIFT_SECONDS=120;
 public record Result(Map<String,Object> body,boolean replayed){}
 private final BedOccupancyJdbc.Connections connections;private final BedOccupancyJdbc beds;private final String authRef;
 public WardRoundJdbc(BedOccupancyJdbc.Connections connections,BedOccupancyJdbc beds,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.beds=Objects.requireNonNull(beds);this.authRef=NursingDb.authRef(authorizationRef);
 }

 private record Stay(UUID patient,Instant since){}
 /** The stay must currently hold a bed (M04 read contract, bed:read); M10 never reads the M04 tables itself. */
 private Stay stay(TrustedAccessContext a,UUID encounter){
  Map<String,Object> p;
  try{p=beds.placementOf(a,encounter);}
  catch(BedOccupancyJdbc.Refused r){throw new Refused(switch(r.code()){case "permission_denied"->"permission_denied";case "not_found"->"encounter_not_in_bed";default->"unavailable";});}
  return new Stay(UUID.fromString(String.valueOf(p.get("patientId"))),Instant.parse(String.valueOf(p.get("assignedAt"))));
 }
 private static void lock(Connection c,String key) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,key);s.execute();}
 }

 // ---------------------------------------------------------------- settings
 record Settings(long version,Map<String,List<String>> diagnosisChecks,List<WardCheckRules.Rule> rules,String diagnosisJson,String rulesJson){}
 /** The settings in force, or the installation defaults, as the database function decides. */
 static Settings settings(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT version,diagnosis_checks::text,worrying_rules::text FROM nursing_ward_round_settings_current(?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("unavailable");
    String dc=r.getString(2),wr=r.getString(3);
    try{
     return new Settings(r.getLong(1),WardCheckRules.diagnosisChecks(parse(dc)),WardCheckRules.rules(parse(wr)),dc,wr);
    }catch(Refused e){throw new Refused("unavailable");}
   }
  }
 }
 private static Object parse(String json){return NursingJson.parse(json.getBytes(StandardCharsets.UTF_8),NursingJson.MAX_BYTES,NursingJson.RICH_NODES,NursingJson.RICH_KEYS,true);}

 public Map<String,Object> settings(TrustedAccessContext a){
  if(!a.capabilities().contains(READ)&&!a.capabilities().contains(SETTINGS))throw new Refused("permission_denied");
  return NursingDb.tx(connections,c->settingsBody(c,a));
 }
 /** The settings for the administrator's page, with who changed them and why. */
 private static Map<String,Object> settingsBody(Connection c,TrustedAccessContext a) throws SQLException {
  Settings s=settings(c,a);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",s.version());m.put("diagnosisChecks",parse(s.diagnosisJson()));m.put("worryingRules",parse(s.rulesJson()));
  m.put("changedBy",null);m.put("changedAt",null);m.put("reasonCode",null);
  if(s.version()>0){
   try(PreparedStatement p=c.prepareStatement("SELECT changed_by,changed_at,reason_code FROM nursing_ward_round_settings WHERE version=?")){
    p.setQueryTimeout(5);p.setLong(1,s.version());
    try(ResultSet r=p.executeQuery()){if(r.next()){m.put("changedBy",r.getString(1));m.put("changedAt",NursingDb.iso(r,2));m.put("reasonCode",r.getString(3));}}
   }
  }
  return m;
 }

 /** Writes the next version of the ward-round settings. Refuses a version the caller did not see. */
 public Result changeSettings(TrustedAccessContext a,UUID command,long expectedVersion,Object diagnosisChecks,Object worryingRules,String reasonCode,Instant now){
  NursingDb.need(a,SETTINGS);NursingDb.reason(reasonCode);
  if(command==null)throw new Refused("invalid_request");
  WardCheckRules.diagnosisChecks(diagnosisChecks);WardCheckRules.rules(worryingRules);
  String dc=NursingJson.canonical(diagnosisChecks),wr=NursingJson.canonical(worryingRules);
  String digest=NursingJson.sha256(dc+"\n"+wr+"\n"+reasonCode);
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT content_digest FROM nursing_ward_round_settings WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){if(!digest.equals(r.getString(1)))throw new Refused("command_id_reused");return new Result(settingsBody(c,a),true);}}
   }
   lock(c,"nursing_ward_round_settings:"+a.tenantId()+":"+a.facilityId());
   long current=settings(c,a).version();
   if(current!=expectedVersion)throw new Refused("version_conflict");
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_ward_round_settings (tenant_id,facility_id,settings_id,version,command_id,diagnosis_checks,worrying_rules,content_digest,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?::jsonb,?::jsonb,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,current+1,command,dc,wr,digest,reasonCode,authRef,a.actorId(),now);
   NursingDb.outbox(c,a,"nursing_ward_round_settings",id,current+1,"nursing_ward_round_settings.changed",command,authRef,"\"version\":"+(current+1));
   return new Result(settingsBody(c,a),false);
  });
 }

 // ---------------------------------------------------------------- the checks of one stay
 public Map<String,Object> checks(TrustedAccessContext a,UUID encounter){
  NursingDb.need(a,READ);
  Stay stay=stay(a,encounter);
  return NursingDb.tx(connections,c->list(c,a,encounter,stay));
 }
 /**
  * The checks of several stays, each read exactly as {@link #checks} reads one. A stay whose checks may not or cannot be read keeps its place
  * with the refusal as its code, so a list never shows it as having nothing to do. A caller without the right is refused as a whole.
  */
 public List<Map<String,Object>> checksTogether(TrustedAccessContext a,List<UUID> encounters){
  NursingDb.need(a,READ);
  List<Map<String,Object>> out=new ArrayList<>();
  for(UUID encounter:encounters){
   Map<String,Object> m=new LinkedHashMap<>();m.put("encounterId",encounter.toString());
   try{m.put("wardChecks",checks(a,encounter));m.put("code",null);}
   catch(Refused r){if(r.code().equals("permission_denied"))throw r;m.put("wardChecks",null);m.put("code",r.code());}
   out.add(m);
  }
  return out;
 }
 private static final List<String> SOURCES=List.of("CARE_PLAN","ORDER","DIAGNOSIS_DEFAULT","ADDED");
 private static Map<String,Object> check(String kind,String source,String dueAt,String reason,String addedBy,String addedAt){
  Map<String,Object> m=new LinkedHashMap<>();m.put("kind",kind);m.put("source",source);m.put("dueAt",dueAt);m.put("reason",reason);m.put("addedBy",addedBy);m.put("addedAt",addedAt);return m;
 }
 /** The checks of one stay today, from its four sources. The same check may appear once for each source. */
 private Map<String,Object> list(Connection c,TrustedAccessContext a,UUID encounter,Stay stay) throws SQLException {
  // one entry per (kind, source); the first found keeps its reason
  Map<String,Map<String,Object>> found=new LinkedHashMap<>();
  // 1. care plan: the APPROVED revision of an active plan of this stay
  try(PreparedStatement s=c.prepareStatement("SELECT a.value->'code'->>'code',a.value->>'description' FROM nursing_care_plans p JOIN nursing_care_plan_revisions r ON r.tenant_id=p.tenant_id AND r.facility_id=p.facility_id AND r.plan_id=p.plan_id AND r.revision_no=p.approved_revision "
    +"CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.content->'activities','[]'::jsonb)) WITH ORDINALITY AS a(value,n) "
    +"WHERE p.encounter_id=? AND p.patient_id=? AND p.status IN ('ACTIVE','REVISED') AND a.value->'code'->>'system'=? ORDER BY p.created_at,a.n")){
   s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,stay.patient());s.setString(3,WardCheckRules.CODE_SYSTEM);
   try(ResultSet r=s.executeQuery()){while(r.next())if(WardCheckRules.isKind(r.getString(1)))found.putIfAbsent(r.getString(1)+"|CARE_PLAN",check(r.getString(1),"CARE_PLAN",null,r.getString(2),null,null));}
  }
  // 2. orders: open nursing tasks of this stay in the ward-check category (earliest due first)
  try(PreparedStatement s=c.prepareStatement("SELECT category_code,description,due_at FROM nursing_tasks WHERE encounter_id=? AND patient_id=? AND status IN ('PLANNED','ASSIGNED') AND category_system=? ORDER BY due_at,task_id")){
   s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,stay.patient());s.setString(3,WardCheckRules.CODE_SYSTEM);
   try(ResultSet r=s.executeQuery()){while(r.next())if(WardCheckRules.isKind(r.getString(1)))found.putIfAbsent(r.getString(1)+"|ORDER",check(r.getString(1),"ORDER",NursingDb.iso(r,3),r.getString(2),null,null));}
  }
  // 3. per-diagnosis defaults (hospital setting) over the stay's active diagnoses; "*" applies to every patient on the round
  Settings settings=settings(c,a);
  String admissionReason=null;
  List<String[]> diagnoses=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT code_system,code,display,diagnosis_role FROM encounter_diagnoses WHERE encounter_id=? AND patient_id=? AND status='ACTIVE' AND certainty<>'RULED_OUT' ORDER BY (diagnosis_role='PRIMARY') DESC,recorded_at,diagnosis_id")){
   s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,stay.patient());
   try(ResultSet r=s.executeQuery()){while(r.next()){diagnoses.add(new String[]{r.getString(1),r.getString(2),r.getString(3)});if(admissionReason==null&&"PRIMARY".equals(r.getString(4)))admissionReason=r.getString(3);}}
  }
  for(var e:settings.diagnosisChecks().entrySet()){
   String key=e.getKey();String reason=null;boolean applies=key.equals("*");
   if(!applies){
    int colon=key.indexOf(':');String system=key.substring(0,colon),prefix=key.substring(colon+1).toUpperCase(Locale.ROOT);
    for(String[] d:diagnoses)if(d[0].equals(system)&&d[1].toUpperCase(Locale.ROOT).startsWith(prefix)){applies=true;reason=d[2];break;}
   }
   if(applies)for(String kind:e.getValue())found.putIfAbsent(kind+"|DIAGNOSIS_DEFAULT",check(kind,"DIAGNOSIS_DEFAULT",null,reason,null,null));
  }
  // 4. checks added by staff, with their reason
  long version=0;
  try(PreparedStatement s=c.prepareStatement("SELECT kind,reason,added_by,added_at,list_version FROM nursing_ward_checks WHERE encounter_id=? AND patient_id=? ORDER BY list_version")){
   s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,stay.patient());
   try(ResultSet r=s.executeQuery()){while(r.next()){found.putIfAbsent(r.getString(1)+"|ADDED",check(r.getString(1),"ADDED",null,r.getString(2),r.getString(3),NursingDb.iso(r,4)));version=Math.max(version,r.getLong(5));}}
  }
  List<Map<String,Object>> checks=new ArrayList<>(found.values());
  checks.sort(Comparator.<Map<String,Object>>comparingInt(m->WardCheckRules.KINDS.indexOf((String)m.get("kind"))).thenComparingInt(m->SOURCES.indexOf((String)m.get("source"))));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("encounterId",encounter.toString());out.put("version",version);out.put("admissionReason",admissionReason);out.put("checks",checks);
  return out;
 }

 /** Adds a check with its reason. Refuses a check that staff already added, and a list the caller did not see. */
 public Result addCheck(TrustedAccessContext a,UUID command,UUID encounter,long expectedVersion,String kind,String reason,Instant now){
  NursingDb.need(a,WRITE);
  if(command==null||encounter==null)throw new Refused("invalid_request");
  if(!WardCheckRules.isKind(kind))throw new Refused("invalid_kind");
  if(reason==null||reason.strip().length()<3||reason.strip().length()>300||reason.strip().chars().anyMatch(ch->ch<0x20||ch==0x7f))throw new Refused("invalid_reason");
  final String why=reason.strip();
  Stay stay=stay(a,encounter);
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id,kind,reason FROM nursing_ward_checks WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(1,UUID.class))||!kind.equals(r.getString(2))||!why.equals(r.getString(3)))throw new Refused("command_id_reused");
     return new Result(list(c,a,encounter,stay),true);
    }}
   }
   NursingDb.checkPatient(c,a,stay.patient());
   lock(c,"nursing_ward_checks:"+encounter);
   long current=0;boolean listed=false;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(list_version),0),COALESCE(bool_or(kind=?),false) FROM nursing_ward_checks WHERE encounter_id=?")){
    s.setQueryTimeout(5);s.setString(1,kind);s.setObject(2,encounter);
    try(ResultSet r=s.executeQuery()){r.next();current=r.getLong(1);listed=r.getBoolean(2);}
   }
   if(current!=expectedVersion)throw new Refused("version_conflict");
   if(listed)throw new Refused("already_listed");
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_ward_checks (tenant_id,facility_id,check_id,command_id,encounter_id,patient_id,list_version,kind,reason,authorization_ref,added_by,added_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,encounter,stay.patient(),current+1,kind,why,authRef,a.actorId(),now);
   NursingDb.outbox(c,a,"nursing_ward_check",id,current+1,"nursing_ward_check.added",command,authRef,"\"kind\":"+NursingJson.quote(kind));
   return new Result(list(c,a,encounter,stay),false);
  });
 }

 // ---------------------------------------------------------------- recorded entries (append-only)
 public Result record(TrustedAccessContext a,UUID command,UUID encounter,String kind,Instant recordedAt,Object rawAnswers,Instant now){
  NursingDb.need(a,WRITE);
  if(command==null||encounter==null)throw new Refused("invalid_request");
  if(!WardCheckRules.isEntryKind(kind))throw new Refused("invalid_kind");
  Map<String,Object> answers=WardCheckRules.answers(kind,rawAnswers);
  if(recordedAt==null||recordedAt.isAfter(now.plusSeconds(CLOCK_DRIFT_SECONDS)))throw new Refused("invalid_recorded_at");
  final Instant at=recordedAt.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  final String json=NursingJson.canonical(answers);
  final String digest=NursingJson.sha256(encounter+"\n"+kind+"\n"+at+"\n"+json);
  Stay stay=stay(a,encounter);
  if(at.isBefore(stay.since()))throw new Refused("invalid_recorded_at");
  return NursingDb.tx(connections,c->{
   Map<String,Object> prior=entry(c,"command_id",command);
   if(prior!=null){if(!digest.equals(prior.remove("digest")))throw new Refused("command_id_reused");return new Result(prior,true);}
   NursingDb.checkPatient(c,a,stay.patient());
   Settings settings=settings(c,a);
   WardCheckRules.Evaluation ev=WardCheckRules.evaluate(settings.rules(),kind,answers);
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_ward_check_entries (tenant_id,facility_id,entry_id,command_id,encounter_id,patient_id,kind,recorded_at,answers,answers_digest,settings_version,worrying,reasons,authorization_ref,recorded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,encounter,stay.patient(),kind,at,json,digest,settings.version(),ev.worrying(),c.createArrayOf("text",ev.reasons().toArray()),authRef,a.actorId(),now);
   NursingDb.outbox(c,a,"nursing_ward_check_entry",id,1,"nursing_ward_check.entry_recorded",command,authRef,"\"kind\":"+NursingJson.quote(kind)+",\"worrying\":"+ev.worrying());
   Map<String,Object> out=entry(c,"entry_id",id);out.remove("digest");
   return new Result(out,false);
  });
 }
 /** The entries saved on one stay, newest first, at most 100; truncated says when older ones were left out. */
 public Map<String,Object> entries(TrustedAccessContext a,UUID encounter){
  NursingDb.need(a,READ);
  Stay stay=stay(a,encounter);
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> items=new ArrayList<>();boolean truncated=false;
   try(PreparedStatement s=c.prepareStatement("SELECT entry_id,kind,recorded_at,recorded_by,answers::text,worrying,reasons FROM nursing_ward_check_entries WHERE encounter_id=? AND patient_id=? ORDER BY recorded_at DESC,entry_id LIMIT 101")){
    s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,stay.patient());
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(items.size()==100){truncated=true;break;}
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("entryId",r.getString(1));m.put("kind",r.getString(2));m.put("recordedAt",NursingDb.iso(r,3));m.put("recordedBy",r.getString(4));m.put("answers",parse(r.getString(5)));m.put("worrying",r.getBoolean(6));
     m.put("reasons",List.of((String[])r.getArray(7).getArray()));
     items.add(m);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("encounterId",encounter.toString());out.put("items",items);out.put("truncated",truncated);
   return out;
  });
 }
 /** One saved entry by its id or by its command id, or null. */
 private static Map<String,Object> entry(Connection c,String column,UUID value) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT entry_id,recorded_at,recorded_by,worrying,reasons,answers_digest FROM nursing_ward_check_entries WHERE "+(column.equals("entry_id")?"entry_id":"command_id")+"=?")){
   s.setQueryTimeout(5);s.setObject(1,value);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("entryId",r.getString(1));m.put("recordedAt",NursingDb.iso(r,2));m.put("recordedBy",r.getString(3));m.put("worrying",r.getBoolean(4));
    Array reasons=r.getArray(5);m.put("reasons",reasons==null?List.of():List.of((String[])reasons.getArray()));
    // no observation-alert path exists for a ward-check entry: nothing is invented
    m.put("alertId",null);m.put("digest",r.getString(6));
    return m;
   }
  }
 }
}
