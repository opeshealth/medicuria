package org.medicuria.auditcore;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import static org.medicuria.auditcore.Rules.*;

/**
 * The activity log (V009): every record of the store and the store's own actions, newest first. A reader with m34:activity_all sees the
 * facility; a reader with m34:activity_department sees the departments they head, worked out here from the department snapshot and never from the
 * request. Every page and every export is itself recorded, in the transaction that read it.
 */
@Component
public class ActivityStore{
 public static final String ALL="m34:activity_all",DEPARTMENT="m34:activity_department",INGEST="m34:ingest";
 /** Aggregate id of a reading of the whole log: the log is one thing per facility, so it has one fixed identity. */
 static final UUID LOG=UUID.fromString("4d333400-0000-4000-8000-000000000002");
 static final int EXPORT_ROWS=10_000,MAX_STAFF=20_000,MAX_PEOPLE=200;
 private static final String OWN_SOURCE="m34.audit";

 /** Codes that say by themselves that a setting, a rule or a configuration was changed or proposed; reading one is not a change. */
 static final String SETTING_ACTION="(^|_)(SETTINGS?|CONFIG|CONFIGURE|POLICY|RULES?)(_|$)",ONLY_READ="_(READ|VIEWED|OPENED)$";
 /** Settings whose code says less ("CHANGE"), named with their source: the whole source, or only these codes of it. */
 private static final String WHOLE_SOURCE="^(m29[.]facility-profile|m37[.]settings|ops[.]facility-settings|m23[.]procurement-policy|m21[.]procurement-codes)[|]";
 private static final String SETTING_SOURCE="("+WHOLE_SOURCE+"|^("+
  "(m24[.]hr|m26[.]nutrition|m28[.]analytics|m30[.]content|m35[.]integration|m38[.]offline|m40[.]reliability|programmes[.]exchange)[|]CHANGED?$"+
  "|m32[.]privacy[|]SET$|m18[.]portal[|]APPLY$|m33[.]signin[|]MODULE_SWITCHED$|m07[.]safety-command[|]AUTHORITY_WORK_BY_JOB_CHANGE$"+
  "|m02[.]schedule[|](TIME_ZONE_SET$|RECEPTION_PUBLISH_|DOCTOR_APPOINTMENTS_)))";
 /** Every code named in SETTING_SOURCE. V011 holds an index with exactly these words, and one with those of SETTING_ACTION and ONLY_READ. */
 static final String SETTING_CODE="^((CHANGED?|SET|APPLY|MODULE_SWITCHED|AUTHORITY_WORK_BY_JOB_CHANGE|TIME_ZONE_SET)$|RECEPTION_PUBLISH_|DOCTOR_APPOINTMENTS_)";
 private static final String BY_NAME="(e.action ~ '"+SETTING_ACTION+"' AND e.action !~ '"+ONLY_READ+"')";
 /** The three ways a record is a change of settings; each is read by its own index. No record is found by two of them. */
 private enum Settings{BY_CODE,WHOLE,NAMED}

 /** settings: only the changes of settings and of the modules switched on or off. */
 public record Query(Instant from,Instant to,UUID staff,UUID patient,String department,String action,String outcome,String source,boolean settings){
  public Query(Instant from,Instant to,UUID staff,UUID patient,String department,String action,String outcome,String source){this(from,to,staff,patient,department,action,outcome,source,false);}
  public Query{
   if(from!=null&&to!=null&&!to.isAfter(from))throw new Problem("invalid_period");
   if(department!=null&&!department.matches("[A-Z0-9][A-Z0-9_-]{0,63}"))throw new Problem("invalid_department");
   if(action!=null)action=code(action);
   if(outcome!=null&&!Set.of("SUCCESS","DENIED","ERROR").contains(outcome))throw new Problem("invalid_outcome");
   if(source!=null&&!source.matches("[a-z0-9][a-z0-9.-]{1,79}"))throw new Problem("invalid_source");
  }
 }
 public record PeopleAsked(List<UUID> refs){}
 public record StaffDepartment(UUID staffRef,String departmentCode,Instant from,Instant to){}
 public record Head(UUID staffRef,String departmentCode){}
 public record Departments(List<StaffDepartment> staff,List<Head> heads){}
 public record SourceState(UUID sourceId,String source,Instant lastEventAt,long waiting,boolean blocked,String lastError,Instant lastPolledAt){}
 public record SourceReport(List<SourceState> sources){}
 private record Cursor(Instant at,UUID id){}
 /** What the reader may see: codes null = the whole facility. */
 private record View(UUID snapshot,List<String> codes,boolean departmentsCurrent){}

 private final AuditStore store;private final JdbcTemplate jdbc;private final int maxAgeHours;
 public ActivityStore(AuditStore store,JdbcTemplate jdbc,@Value("${medicuria.audit.department-max-age-hours:24}")int maxAgeHours){
  if(maxAgeHours<1||maxAgeHours>720)throw new IllegalStateException("audit_department_max_age_hours_out_of_range");
  this.store=store;this.jdbc=jdbc;this.maxAgeHours=maxAgeHours;
 }

 // ---------------------------------------------------------------- the hospital's own setting (V010)
 public record SettingsChange(Integer departmentMaxAgeHours,Integer expectedVersion,String reason){}
 /** The hours in force: the newest choice of the hospital, otherwise the number of the installation. Called inside a scoped transaction. */
 private Map<String,Object> inForce(Actor actor){
  var rows=jdbc.queryForList("SELECT version,department_max_age_hours AS hours FROM medicuria_audit.activity_settings WHERE cell_id=? AND facility_id=? "+
   "ORDER BY version DESC LIMIT 1",actor.cell(),actor.facility());
  int hours=rows.isEmpty()?maxAgeHours:((Number)rows.getFirst().get("hours")).intValue(),version=rows.isEmpty()?0:((Number)rows.getFirst().get("version")).intValue();
  return Map.of("departmentMaxAgeHours",hours,"version",version);
 }
 /** The value and its version, for the settings page. */
 public Map<String,Object> settings(Actor actor){
  actor.require(ALL);
  return store.scoped(actor,()->inForce(actor));
 }
 /**
  * Changes the hours, with a reason. Only people who read the whole log may: the hours decide what a head of department still sees, so a head cannot
  * keep their own view open with it.
  */
 public AuditStore.Reply changeSettings(Actor actor,UUID key,SettingsChange change){
  actor.require(ALL);
  if(change==null||change.departmentMaxAgeHours()==null||change.departmentMaxAgeHours()<1||change.departmentMaxAgeHours()>720)throw new Problem("invalid_department_max_age_hours");
  String reason=change.reason()==null?"":change.reason().strip();
  if(reason.length()<5||reason.length()>300)throw new Problem("reason_required");
  return store.command(actor,key,"ACTIVITY_SETTINGS",change,()->{
   int version=(Integer)inForce(actor).get("version");
   if(change.expectedVersion()==null||change.expectedVersion()!=version)throw new Problem("stale_version");
   if(jdbc.update("INSERT INTO medicuria_audit.activity_settings(cell_id,facility_id,version,department_max_age_hours,changed_by,reason) VALUES(?,?,?,?,?,?) "+
     "ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),version+1,change.departmentMaxAgeHours(),actor.id(),reason)!=1)throw new Problem("stale_version");
   store.log(actor,key,"activity",LOG,"SETTINGS_CHANGED",version+1);
   return new AuditStore.Reply(200,inForce(actor));
  });
 }

 // ---------------------------------------------------------------- reading
 static String cursor(Instant at,UUID id){
  Instant t=at.truncatedTo(ChronoUnit.MICROS);
  return Base64.getUrlEncoder().withoutPadding().encodeToString((t+"|"+id).getBytes(StandardCharsets.UTF_8));
 }
 /** Reads the position to go on from, as given by the page before. Anything unreadable is refused. */
 private static Cursor parse(String cursor){
  if(cursor==null||cursor.isBlank())return null;
  try{
   if(cursor.length()>200)throw new Problem("invalid_cursor");
   String[] p=new String(Base64.getUrlDecoder().decode(cursor),StandardCharsets.UTF_8).split("\\|",-1);
   if(p.length!=2)throw new Problem("invalid_cursor");
   return new Cursor(Instant.parse(p[0]),UUID.fromString(p[1]));
  }catch(IllegalArgumentException|java.time.DateTimeException e){throw new Problem("invalid_cursor");}
 }
 private static void mayRead(Actor actor){
  if(!actor.permissions().contains(ALL)&&!actor.permissions().contains(DEPARTMENT))throw new Problem("permission_denied");
 }
 /**
  * What this person may see: everyone's activity with the "all" right, otherwise only the departments they head. The list of heads comes from the latest
  * staff report.
  */
 private View view(Actor actor,Query q){
  var snapshots=jdbc.queryForList("SELECT id,confirmed_at>clock_timestamp()-make_interval(hours=>?) AS current FROM medicuria_audit.department_snapshots "+
   "WHERE cell_id=? AND facility_id=? ORDER BY received_at DESC,id DESC LIMIT 1",inForce(actor).get("departmentMaxAgeHours"),actor.cell(),actor.facility());
  UUID snapshot=snapshots.isEmpty()?null:(UUID)snapshots.getFirst().get("id");
  boolean current=!snapshots.isEmpty()&&Boolean.TRUE.equals(snapshots.getFirst().get("current"));
  if(actor.permissions().contains(ALL))return new View(snapshot,q.department()==null?null:List.of(q.department()),current);
  // A head sees nothing on a snapshot that is out of date, so somebody who stopped being head does not keep the view.
  List<String> own=current?jdbc.queryForList("SELECT department_code FROM medicuria_audit.department_heads WHERE cell_id=? AND facility_id=? "+
   "AND snapshot_id=? AND staff_ref=? ORDER BY department_code",String.class,actor.cell(),actor.facility(),snapshot,actor.id()):List.of();
  if(q.department()!=null){
   if(!own.contains(q.department()))throw new Problem("permission_denied");
   own=List.of(q.department());
  }
  return new View(snapshot,own,current);
 }
 /** The columns of the two places a record can be in. */
 private record Place(String table,String at,String id,String actor,String action,String outcome,String subject,String source,String sourceEvent,String only){}
 private static final Place EVENTS=new Place("medicuria_audit.evidence_events","occurred_at","id","source_actor","e.action","e.outcome","e.subject_ref",
  "COALESCE((SELECT r.source_key FROM medicuria_audit.relay_sources r WHERE r.cell_id=e.cell_id AND r.facility_id=e.facility_id AND r.source_id=e.source_id),e.source_id::text)",
  "e.source_event_id","");
 private static final Place OWN=new Place("medicuria_audit.audit_actions","created_at","event_id","actor_id","(upper(e.aggregate_type)||'_'||e.action)","'SUCCESS'","NULL::uuid",
  "'"+OWN_SOURCE+"'","e.event_id"," AND e.action<>'INGEST'");
 /**
  * Builds the query for one of the two sources (events of all modules, and the audit service's own). With departments, a record counts only for the time
  * its author belonged to that department.
  */
 private String part(Place p,Actor actor,View v,Query q,Cursor after,int rows,List<Object> args){return part(p,actor,v,q,after,rows,args,null);}
 private String part(Place p,Actor actor,View v,Query q,Cursor after,int rows,List<Object> args,Settings only){
  String at="e."+p.at(),id="e."+p.id(),by="e."+p.actor();
  StringBuilder w=new StringBuilder(" WHERE e.cell_id=? AND e.facility_id=?").append(p.only());
  List<Object> a=new ArrayList<>(List.of(actor.cell(),actor.facility()));
  if(q.from()!=null){w.append(" AND ").append(at).append(">=?");a.add(Timestamp.from(q.from()));}
  if(q.to()!=null){w.append(" AND ").append(at).append("<?");a.add(Timestamp.from(q.to()));}
  if(after!=null){w.append(" AND (").append(at).append(',').append(id).append(")<(?,?)");a.add(Timestamp.from(after.at()));a.add(after.id());}
  if(q.staff()!=null){w.append(" AND ").append(by).append("=?");a.add(q.staff());}
  if(q.patient()!=null){w.append(" AND ").append(p.subject()).append("=?");a.add(q.patient());}
  if(q.action()!=null){w.append(" AND ").append(p.action()).append("=?");a.add(q.action());}
  if(q.outcome()!=null){w.append(" AND ").append(p.outcome()).append("=?");a.add(q.outcome());}
  if(q.source()!=null&&p==EVENTS){
   w.append(" AND e.source_id=(SELECT r.source_id FROM medicuria_audit.relay_sources r WHERE r.cell_id=? AND r.facility_id=? AND r.source_key=?)");
   a.add(actor.cell());a.add(actor.facility());a.add(q.source());
  }
  if(only==Settings.BY_CODE)w.append(" AND ").append(BY_NAME);
  else if(only==Settings.WHOLE)w.append(" AND NOT ").append(BY_NAME).append(" AND e.source_id=r.source_id");
  else if(only==Settings.NAMED){
   w.append(" AND NOT ").append(BY_NAME).append(" AND e.source_id=r.source_id AND e.action ~ '").append(SETTING_CODE).append("' AND r.source_key||'|'||e.action ~ ?");
   a.add(SETTING_SOURCE);
  }else if(q.settings()&&p==EVENTS){
   w.append(" AND (").append(BY_NAME).append(" OR EXISTS(SELECT 1 FROM medicuria_audit.relay_sources r WHERE r.cell_id=e.cell_id AND r.facility_id=e.facility_id "+
    "AND r.source_id=e.source_id AND r.source_key||'|'||e.action ~ ?))");
   a.add(SETTING_SOURCE);
  }
  String columns=id+" AS event_id,"+at+" AS at,"+by+" AS actor_ref,"+p.action()+"::text AS action,"+p.outcome()+"::text AS outcome,"+p.subject()+" AS subject_ref,"+
   p.source()+" AS source,"+p.sourceEvent()+" AS source_event_id";
  String order=" ORDER BY "+at+" DESC,"+id+" DESC LIMIT "+rows;
  if(v.codes()==null){
   // The whole facility: the department is shown where it is known, and an unknown one stays empty.
   args.add(v.snapshot());args.addAll(a);
   return "(SELECT "+columns+",(SELECT d.department_code FROM medicuria_audit.staff_departments d WHERE d.cell_id=e.cell_id AND d.facility_id=e.facility_id AND d.snapshot_id=?::uuid "+
    "AND d.staff_ref="+by+" AND (d.valid_from IS NULL OR d.valid_from<="+at+") AND (d.valid_to IS NULL OR "+at+"<d.valid_to) LIMIT 1) AS department_code FROM "+p.table()+" e"+w+order+")";
  }
  // Departments: walk the periods of their staff. Periods of one person never overlap (departments() refuses that), so no record appears twice.
  args.add(actor.cell());args.add(actor.facility());args.add(v.snapshot());args.add(String.join(",",v.codes()));args.addAll(a);
  return "(SELECT x.*,d.department_code FROM (SELECT staff_ref,department_code,valid_from,valid_to FROM medicuria_audit.staff_departments WHERE cell_id=? AND facility_id=? AND snapshot_id=? "+
   "AND department_code=ANY(string_to_array(?,','))) d CROSS JOIN LATERAL (SELECT "+columns+" FROM "+p.table()+" e"+w+" AND "+by+"=d.staff_ref AND (d.valid_from IS NULL OR "+at+">=d.valid_from) "+
   "AND (d.valid_to IS NULL OR "+at+"<d.valid_to)"+order+") x ORDER BY x.at DESC,x.event_id DESC LIMIT "+rows+")";
 }
 /** Reads both sources as one list, newest first. The audit service's own records name no patient, so they are left out when a patient or the settings are searched. */
 private List<Map<String,Object>> rows(Actor actor,View v,Query q,Cursor after,int rows){
  if(v.codes()!=null&&(v.codes().isEmpty()||v.snapshot()==null))return List.of();
  List<Object> args=new ArrayList<>();List<String> parts=new ArrayList<>();
  if(OWN_SOURCE.equals(q.source())){/* none of the events */}
  else if(q.settings()&&v.codes()==null){
   parts.add(part(EVENTS,actor,v,q,after,rows,args,Settings.BY_CODE));
   for(var only:List.of(Settings.WHOLE,Settings.NAMED)){
    // The newest of each source on its own, then the newest of them all (rows() sorts and cuts).
    parts.add("(SELECT x.* FROM medicuria_audit.relay_sources r CROSS JOIN LATERAL "+part(EVENTS,actor,v,q,after,rows,args,only)+" x WHERE r.cell_id=? AND r.facility_id=? "+
     "AND (r.source_key||'|' ~ ?)=?)");
    args.add(actor.cell());args.add(actor.facility());args.add(WHOLE_SOURCE);args.add(only==Settings.WHOLE);
   }
  }else parts.add(part(EVENTS,actor,v,q,after,rows,args));
  if((q.source()==null||OWN_SOURCE.equals(q.source()))&&q.patient()==null&&!q.settings())parts.add(part(OWN,actor,v,q,after,rows,args));
  if(parts.isEmpty())return List.of();
  return jdbc.query("SELECT * FROM ("+String.join(" UNION ALL ",parts)+") z ORDER BY z.at DESC,z.event_id DESC LIMIT "+rows,(r,n)->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("eventId",r.getObject("event_id",UUID.class).toString());
   m.put("occurredAt",r.getTimestamp("at").toInstant().toString());
   m.put("actorRef",r.getObject("actor_ref",UUID.class).toString());
   m.put("departmentCode",r.getString("department_code"));
   m.put("action",r.getString("action"));m.put("outcome",r.getString("outcome"));
   UUID subject=r.getObject("subject_ref",UUID.class);m.put("subjectRef",subject==null?null:subject.toString());
   m.put("source",r.getString("source"));m.put("sourceEventId",r.getObject("source_event_id",UUID.class).toString());
   return m;
  },args.toArray());
 }
 private Map<String,Object> envelope(View v,List<Map<String,Object>> items){
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("items",items);out.put("departments",v.codes());out.put("departmentsCurrent",v.departmentsCurrent());
  return out;
 }
 /** One page. departments is null when the reader sees the whole facility, and an empty list when a head has no department on record. */
 public Map<String,Object> activity(Actor actor,Query q,String cursor,int limit){
  mayRead(actor);
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  Cursor after=parse(cursor);
  return store.scoped(actor,()->{
   View v=view(actor,q);
   var found=rows(actor,v,q,after,limit+1);
   boolean more=found.size()>limit;
   var items=more?new ArrayList<>(found.subList(0,limit)):found;
   store.log(actor,UUID.randomUUID(),"activity",LOG,"READ",1);
   var out=envelope(v,items);
   var last=more?items.getLast():null;
   out.put("nextCursor",last==null?null:cursor(Instant.parse((String)last.get("occurredAt")),UUID.fromString((String)last.get("eventId"))));
   return out;
  });
 }
 /** The same rows for a file or a printout, up to EXPORT_ROWS; truncated says that older rows were left out. */
 public Map<String,Object> export(Actor actor,Query q){
  mayRead(actor);
  return store.scoped(actor,()->{
   View v=view(actor,q);
   var found=rows(actor,v,q,null,EXPORT_ROWS+1);
   boolean more=found.size()>EXPORT_ROWS;
   store.log(actor,UUID.randomUUID(),"activity",LOG,"EXPORT",1);
   var out=envelope(v,more?new ArrayList<>(found.subList(0,EXPORT_ROWS)):found);
   out.put("truncated",more);
   return out;
  });
 }
 /**
  * Which of these members of staff stand on a line this reader may see: as the person who acted, or as the person an account or staff-file line is
  * about. The web server then asks the sign-in service for the names of exactly these people, in the facility answered here. Changes nothing and
  * gives no line; the reading of the lines themselves is recorded by activity() and export().
  */
 public Map<String,Object> people(Actor actor,PeopleAsked asked){
  mayRead(actor);
  if(asked==null||asked.refs()==null||asked.refs().isEmpty()||asked.refs().size()>MAX_PEOPLE||asked.refs().stream().anyMatch(Objects::isNull))throw new Problem("invalid_people");
  return store.scoped(actor,()->{
   View v=view(actor,new Query(null,null,null,null,null,null,null,null));
   List<String> refs=List.of();
   if(v.codes()==null||!v.codes().isEmpty()&&v.snapshot()!=null){
    List<Object> args=new ArrayList<>(List.of(String.join(",",new LinkedHashSet<>(asked.refs().stream().map(UUID::toString).toList()))));
    String acted=seen("medicuria_audit.evidence_events","source_actor","occurred_at","e.source_actor=a.ref",actor,v,args),
     own=seen("medicuria_audit.audit_actions","actor_id","created_at","e.actor_id=a.ref AND e.action<>'INGEST'",actor,v,args),
     about=seen("medicuria_audit.evidence_events","source_actor","occurred_at","e.subject_ref=a.ref AND EXISTS(SELECT 1 FROM medicuria_audit.relay_sources r "+
      "WHERE r.cell_id=e.cell_id AND r.facility_id=e.facility_id AND r.source_id=e.source_id AND r.source_key ~ '^m(24|33)[.]')",actor,v,args);
    refs=jdbc.queryForList("SELECT a.ref::text FROM (SELECT unnest(string_to_array(?,',')::uuid[]) AS ref) a WHERE "+acted+" OR "+own+" OR "+about+" ORDER BY 1",String.class,args.toArray());
   }
   return Map.of("facilityId",actor.facility().toString(),"refs",refs);
  });
 }
 /** Is there such a line? For a head of department only a line whose author belonged, at that time, to a department they head. */
 private static String seen(String table,String by,String at,String which,Actor actor,View v,List<Object> args){
  args.add(actor.cell());args.add(actor.facility());
  String line="EXISTS(SELECT 1 FROM "+table+" e WHERE e.cell_id=? AND e.facility_id=? AND "+which;
  if(v.codes()==null)return line+")";
  args.add(v.snapshot());args.add(String.join(",",v.codes()));
  return line+" AND EXISTS(SELECT 1 FROM medicuria_audit.staff_departments d WHERE d.cell_id=e.cell_id AND d.facility_id=e.facility_id AND d.snapshot_id=? AND d.staff_ref=e."+by+
   " AND d.department_code=ANY(string_to_array(?,',')) AND (d.valid_from IS NULL OR d.valid_from<=e."+at+") AND (d.valid_to IS NULL OR e."+at+"<d.valid_to)))";
 }
 /** Technical health for IT: the state of each source as the relay last reported it. No reference to a person or a patient. */
 public List<Map<String,Object>> health(Actor actor){
  actor.require(ALL);
  Function<Timestamp,String> time=t->t==null?null:t.toInstant().toString();
  return store.scoped(actor,()->{
   var out=jdbc.query("SELECT source_key,last_event_at,waiting,blocked,last_error,last_polled_at,reported_at FROM medicuria_audit.relay_sources "+
    "WHERE cell_id=? AND facility_id=? ORDER BY source_key",(r,n)->{
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("source",r.getString(1));m.put("lastEventAt",time.apply(r.getTimestamp(2)));m.put("waiting",r.getLong(3));m.put("blocked",r.getBoolean(4));
     m.put("lastError",r.getString(5));m.put("lastPolledAt",time.apply(r.getTimestamp(6)));m.put("reportedAt",time.apply(r.getTimestamp(7)));
     return m;
    },actor.cell(),actor.facility());
   store.log(actor,UUID.randomUUID(),"activity",LOG,"HEALTH_READ",1);
   return out;
  });
 }

 // ---------------------------------------------------------------- what the relay reports
 private static List<StaffDepartment> checked(Departments d){
  if(d==null||d.staff()==null||d.heads()==null||d.staff().size()>MAX_STAFF*4||d.heads().size()>MAX_STAFF)throw new Problem("invalid_departments");
  for(var h:d.heads())if(h==null||h.staffRef()==null||h.departmentCode()==null||!h.departmentCode().matches("[A-Z0-9][A-Z0-9_-]{0,63}"))throw new Problem("invalid_departments");
  List<StaffDepartment> staff=new ArrayList<>();
  for(var s:d.staff()){
   if(s==null||s.staffRef()==null||s.departmentCode()==null||!s.departmentCode().matches("[A-Z0-9][A-Z0-9_-]{0,63}")||
      s.from()!=null&&s.to()!=null&&!s.to().isAfter(s.from()))throw new Problem("invalid_departments");
   staff.add(s);
  }
  staff.sort(Comparator.comparing(StaffDepartment::staffRef).thenComparing(s->s.from()==null?Instant.MIN:s.from()));
  for(int i=1;i<staff.size();i++){
   var before=staff.get(i-1);var next=staff.get(i);
   if(before.staffRef().equals(next.staffRef())&&(before.to()==null||next.from()==null||before.to().isAfter(next.from())))throw new Problem("invalid_departments");
  }
  return staff;
 }
 private static Timestamp stamp(Instant i){return i==null?null:Timestamp.from(i);}
 /** The same content only confirms the snapshot in force; a difference is a new snapshot. Safe to repeat. */
 public Map<String,Object> departments(Actor actor,UUID key,Departments d){
  actor.require(INGEST);
  if(key==null)throw new Problem("idempotency_key_required");
  List<StaffDepartment> staff=checked(d);
  List<Head> heads=new ArrayList<>(new LinkedHashSet<>(d.heads()));
  heads.sort(Comparator.comparing(Head::staffRef).thenComparing(Head::departmentCode));
  String digest=AuditStore.sha("M34-DEPARTMENTS|"+staff+"|"+heads);
  return store.scoped(actor,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,35))",actor.cell()+"|"+actor.facility());
   var newest=jdbc.queryForList("SELECT id,content_sha256 FROM medicuria_audit.department_snapshots WHERE cell_id=? AND facility_id=? ORDER BY received_at DESC,id DESC LIMIT 1",
    actor.cell(),actor.facility());
   if(!newest.isEmpty()&&digest.equals(newest.getFirst().get("content_sha256"))){
    jdbc.update("UPDATE medicuria_audit.department_snapshots SET confirmed_at=GREATEST(confirmed_at,clock_timestamp()) WHERE cell_id=? AND facility_id=? AND id=?",
     actor.cell(),actor.facility(),newest.getFirst().get("id"));
    return Map.of("changed",false);
   }
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_audit.department_snapshots(id,cell_id,facility_id,content_sha256) VALUES(?,?,?,?)",id,actor.cell(),actor.facility(),digest);
   List<Object[]> rows=new ArrayList<>();
   for(int i=0;i<staff.size();i++){var s=staff.get(i);rows.add(new Object[]{actor.cell(),actor.facility(),id,i+1,s.staffRef(),s.departmentCode(),stamp(s.from()),stamp(s.to())});}
   jdbc.batchUpdate("INSERT INTO medicuria_audit.staff_departments(cell_id,facility_id,snapshot_id,entry,staff_ref,department_code,valid_from,valid_to) "+
    "VALUES(?,?,?,?,?,?,?::timestamptz,?::timestamptz)",rows);
   jdbc.batchUpdate("INSERT INTO medicuria_audit.department_heads(cell_id,facility_id,snapshot_id,staff_ref,department_code) VALUES(?,?,?,?,?)",
    heads.stream().map(h->new Object[]{actor.cell(),actor.facility(),id,h.staffRef(),h.departmentCode()}).toList());
   store.log(actor,key,"departments",id,"SNAPSHOT",1);
   return Map.of("changed",true);
  });
 }
 /**
  * Takes the relay's report on each source: last event, how many wait, blocked or not. Needs the ingest right. Shown on the activity screen, so a silent
  * source is seen.
  */
 public Map<String,Object> sources(Actor actor,UUID key,SourceReport report){
  actor.require(INGEST);
  if(key==null)throw new Problem("idempotency_key_required");
  if(report==null||report.sources()==null||report.sources().size()>500)throw new Problem("invalid_sources");
  for(var s:report.sources())
   if(s==null||s.sourceId()==null||s.source()==null||!s.source().matches("[a-z0-9][a-z0-9.-]{1,79}")||s.waiting()<0||
      s.lastError()!=null&&!s.lastError().matches("[A-Za-z0-9_]{1,64}"))throw new Problem("invalid_sources");
  return store.scoped(actor,()->{
   jdbc.batchUpdate("INSERT INTO medicuria_audit.relay_sources(cell_id,facility_id,source_id,source_key,last_event_at,waiting,blocked,last_error,last_polled_at) "+
    "VALUES(?,?,?,?,?::timestamptz,?,?,?,?::timestamptz) ON CONFLICT(cell_id,facility_id,source_id) DO UPDATE SET source_key=EXCLUDED.source_key,last_event_at=EXCLUDED.last_event_at,"+
    "waiting=EXCLUDED.waiting,blocked=EXCLUDED.blocked,last_error=EXCLUDED.last_error,last_polled_at=EXCLUDED.last_polled_at,reported_at=clock_timestamp()",
    report.sources().stream().map(s->new Object[]{actor.cell(),actor.facility(),s.sourceId(),s.source(),stamp(s.lastEventAt()),s.waiting(),s.blocked(),s.lastError(),stamp(s.lastPolledAt())}).toList());
   return Map.of("received",report.sources().size());
  });
 }
}
