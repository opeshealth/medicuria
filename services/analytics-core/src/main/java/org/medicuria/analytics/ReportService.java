package org.medicuria.analytics;

import static org.medicuria.analytics.Db.m;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.domain.Domain;
import org.medicuria.analytics.domain.Domain.*;

/** M28-B07/B08: approved report definitions, asynchronous runs over stored metric values only, schedules, governed CSV exports. */
@Service
public class ReportService {
 private static final int MAX_EXPORT_BYTES=5*1024*1024;
 private final Db db;
 public ReportService(Db db){
  this.db=db;
 }

 public record ReportRequest(String reportKey,String nameEn,String nameFr,List<String> metricKeys,int maxPeriodDays,String requiredPermission){}
 public record Decision(long expectedVersion,boolean approve,String note){}
 public record RunRequest(LocalDate periodStart,LocalDate periodEnd){}
 public record ScheduleRequest(int everyMinutes,int lookbackDays){}
 public record ExportRequest(String format,String purpose){}
 /** A sheet printed or saved straight from a screen. Only fixed words and a row count are accepted: no title, no free text. */
 public record OutputRequest(String kind,String subject,UUID runId,String domain,LocalDate periodStart,LocalDate periodEnd,int rows,String area,UUID reportId){
  public OutputRequest(String kind,String subject,UUID runId,String domain,LocalDate periodStart,LocalDate periodEnd,int rows){this(kind,subject,runId,domain,periodStart,periodEnd,rows,null,null);}
 }
 // EXPORT_DHIS2: the DHIS2 data value set of a statistical report, downloaded or sent; it belongs to a report and to nothing else
 private static final Set<String> OUTPUT_KINDS=Set.of("PRINT","EXPORT_CSV","EXPORT_XLSX","EXPORT_PDF","EXPORT_DHIS2"),OUTPUT_SUBJECTS=Set.of("DASHBOARD","METRIC_VALUES","RUN","STAT_AREA","STAT_REPORT");
 public record ExportDecision(long expectedVersion,boolean approve,String note){}

 private Map<String,Object> report(UUID id){return db.one("SELECT * FROM medicuria_analytics.report_definitions WHERE id=?",id);}

 /** Drafts a report from named figures. It names the right that its readers need. */
 public Reply createReport(Actor a,UUID cmd,ReportRequest r){
  a.require(Perm.REPORT_MANAGE);
  return db.command(a,cmd,"REPORT_CREATE",r,()->{
   if(r==null||r.reportKey()==null||!r.reportKey().matches("[a-z][a-z0-9_.]{1,63}")||r.nameEn()==null||r.nameEn().isBlank()||r.nameFr()==null||r.nameFr().isBlank()||
      r.metricKeys()==null||r.metricKeys().isEmpty()||r.metricKeys().size()>20||r.metricKeys().stream().anyMatch(k->k==null||!k.matches("[a-z][a-z0-9_.]{1,63}"))||
      r.maxPeriodDays()<1||r.maxPeriodDays()>800||r.requiredPermission()==null||!Perm.ALL.contains(r.requiredPermission()))throw new Violation("invalid_report");
   int next=db.jdbc.queryForObject("SELECT coalesce(max(version_no),0)+1 FROM medicuria_analytics.report_definitions WHERE report_key=?",Integer.class,r.reportKey());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_analytics.report_definitions(id,cell_id,facility_id,report_key,version_no,name_en,name_fr,metric_keys,max_period_days,required_permission,status,created_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,'DRAFT',?,1)",
    id,a.cell(),a.facility(),r.reportKey(),next,r.nameEn().strip(),r.nameFr().strip(),new TreeSet<>(r.metricKeys()).toArray(new String[0]),r.maxPeriodDays(),r.requiredPermission(),a.id());
   db.audit(a,cmd,"REPORT",id,"CREATE",null,"DRAFT",1,m("key",r.reportKey(),"versionNo",next));
   return new Reply(201,report(id));
  });
 }
 /** Another person approves or refuses. Approval retires the version in force in the same transaction. */
 public Reply decideReport(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.REPORT_APPROVE);
  return db.command(a,cmd,"REPORT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_analytics.report_definitions WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"DRAFT".equals(x.get("status")))throw new Violation("invalid_transition");
   boolean alone=a.id().equals(x.get("createdBy"));
   if(alone&&!FacilitySettings.onePersonAllowed(db,"report_definition_needs_second_person"))throw new Violation("approver_must_be_independent");
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve())
    for(Map<String,Object> old:db.rows("SELECT id,version FROM medicuria_analytics.report_definitions WHERE report_key=? AND status='APPROVED' FOR UPDATE",x.get("reportKey"))){
     db.jdbc.update("UPDATE medicuria_analytics.report_definitions SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
     db.audit(a,cmd,"REPORT",(UUID)old.get("id"),"RETIRE","APPROVED","RETIRED",((Number)old.get("version")).longValue()+1,m());
    }
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_analytics.report_definitions SET status=?,approved_by=?,approved_at=clock_timestamp(),version=version+1 WHERE id=?",to,a.id(),id);
   db.audit(a,cmd,"REPORT",id,d.approve()?"APPROVE":"REJECT","DRAFT",to,d.expectedVersion()+1,m());
   if(alone)db.auditAlone(a,cmd,"REPORT",id,"DRAFT",to,d.expectedVersion()+1);
   return new Reply(200,report(id));
  });
 }
 /** Drawing 18 (Report catalogue, Stop offering): an approved report is no longer offered; its schedule stops with it. Runs already made stay. */
 public record Retirement(long expectedVersion,String reason){}
 /** Takes a report out of use, with a reason, and stops its schedules. */
 public Reply retireReport(Actor a,UUID cmd,UUID id,Retirement r){
  a.require(Perm.REPORT_MANAGE);
  return db.command(a,cmd,"REPORT_RETIRE|"+id,r,()->{
   if(r==null||r.reason()==null||r.reason().isBlank()||r.reason().length()>500)throw new Violation("reason_required");
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_analytics.report_definitions WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(x.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_analytics.report_definitions SET status='RETIRED',version=version+1 WHERE id=?",id);
   db.jdbc.update("UPDATE medicuria_analytics.schedules SET enabled=false WHERE report_id=?",id);
   db.audit(a,cmd,"REPORT",id,"RETIRE","APPROVED","RETIRED",r.expectedVersion()+1,m("reason",r.reason().strip()));
   return new Reply(200,report(id));
  });
 }
 /** Drawing 18 (Report schedules, Stop / Start again). Stopping needs a reason; starting again runs one interval from now, on an approved report only. */
 public record ScheduleSwitch(boolean enabled,String reason){}
 /** Stops or starts a schedule. Stopping needs a reason; starting needs a report that is still approved. */
 public Reply switchSchedule(Actor a,UUID cmd,UUID scheduleId,ScheduleSwitch r){
  a.require(Perm.SCHEDULE_MANAGE);
  return db.command(a,cmd,"SCHEDULE_SWITCH|"+scheduleId,r,()->{
   if(r==null)throw new Violation("invalid_schedule");
   String reason=r.reason()==null?"":r.reason().strip();
   if(!r.enabled()&&(reason.isEmpty()||reason.length()>500))throw new Violation("reason_required");
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_analytics.schedules WHERE id=? FOR UPDATE",scheduleId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> s=rows.getFirst();
   Map<String,Object> rep=report((UUID)s.get("reportId"));
   a.require((String)rep.get("requiredPermission"));
   boolean on=Boolean.TRUE.equals(s.get("enabled"));
   if(on==r.enabled())throw new Violation("invalid_transition");
   if(r.enabled()&&!"APPROVED".equals(rep.get("status")))throw new Violation("report_not_approved");
   if(r.enabled())db.jdbc.update("UPDATE medicuria_analytics.schedules SET enabled=true,next_run_at=? WHERE id=?",
    Timestamp.from(db.clock.instant().plus(Duration.ofMinutes(((Number)s.get("everyMinutes")).longValue()))),scheduleId);
   else db.jdbc.update("UPDATE medicuria_analytics.schedules SET enabled=false WHERE id=?",scheduleId);
   db.audit(a,cmd,"SCHEDULE",scheduleId,r.enabled()?"START":"STOP",on?"ENABLED":"DISABLED",r.enabled()?"ENABLED":"DISABLED",1,m("reason",reason,"reportId",s.get("reportId").toString()));
   return new Reply(200,m("id",scheduleId.toString(),"enabled",r.enabled()));
  });
 }
 /** The report definitions, page by page. */
 public Map<String,Object> listReports(Actor a,String status,int page,int size){
  a.require(Perm.REPORT_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   String w=status==null?"":" WHERE status=?";Object[] base=status==null?new Object[0]:new Object[]{status};
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_analytics.report_definitions"+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   return db.pageOf(db.rows("SELECT id,report_key,version_no,name_en,name_fr,metric_keys,max_period_days,required_permission,status,created_by,approved_by,version FROM medicuria_analytics.report_definitions"+w+" ORDER BY report_key,version_no DESC LIMIT ? OFFSET ?",args),page,size,total);
  });
 }

 // ---------------------------------------------------------------- runs
 public Reply requestRun(Actor a,UUID cmd,UUID reportId,RunRequest r){
  a.require(Perm.REPORT_RUN);
  return db.command(a,cmd,"RUN_REQUEST|"+reportId,r,()->{
   Map<String,Object> rep=db.rows("SELECT * FROM medicuria_analytics.report_definitions WHERE id=?",reportId).stream().findFirst().orElseThrow(()->new Violation("not_found"));
   if(!"APPROVED".equals(rep.get("status")))throw new Violation("report_not_approved");
   a.require((String)rep.get("requiredPermission"));                              // the report decides who may run it
   if(r==null||r.periodStart()==null||r.periodEnd()==null||r.periodEnd().isBefore(r.periodStart()))throw new Violation("invalid_period");
   if(r.periodEnd().toEpochDay()-r.periodStart().toEpochDay()+1>((Number)rep.get("maxPeriodDays")).longValue())throw new Violation("invalid_period",List.of("EXCEEDS_MAX_PERIOD"));
   Map<String,Object> queued=runView(enqueue(a,reportId,r.periodStart(),r.periodEnd(),"MANUAL"));
   queued.remove("requiredPermission");
   return new Reply(202,queued);
  });
 }
 /** Queues a run and copies the present values into it, so later changes do not alter this run. */
 private UUID enqueue(Actor a,UUID reportId,LocalDate from,LocalDate to,String trigger){
  UUID id=UUID.randomUUID();
  db.jdbc.update("""
   INSERT INTO medicuria_analytics.report_runs
    (id,cell_id,facility_id,report_id,period_start,period_end,trigger,status,requested_by,version,input_snapshot)
   SELECT ?,?,?,?,?,?,?,'QUEUED',?,1,
    jsonb_build_object('reportKey',r.report_key,'reportVersion',r.version_no,
     'periodStart',?::date,'periodEnd',?::date,'inputCapturedAt',statement_timestamp(),
     'sections',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
       'metricKey',k.key,'metricVersion',d.version_no,'definitionHash',trim(d.definition_hash),'domain',d.domain,
       'state',CASE WHEN d.id IS NULL THEN 'NOT_AVAILABLE'
                    WHEN v.rows IS NULL THEN 'NOT_COMPUTED' ELSE 'AVAILABLE' END,
       'rows',coalesce(v.rows,'[]'::jsonb)) ORDER BY k.key)
      FROM unnest(r.metric_keys) AS k(key)
      LEFT JOIN medicuria_analytics.metric_definitions d
       ON d.cell_id=r.cell_id AND d.facility_id=r.facility_id AND d.metric_key=k.key AND d.status='APPROVED'
      LEFT JOIN LATERAL (
       SELECT jsonb_agg(to_jsonb(x) ORDER BY x."dimensionKey",x.currency NULLS FIRST) AS rows
       FROM (
        SELECT dimension_key AS "dimensionKey",trim(currency) AS currency,state,
         numerator::text AS numerator,denominator::text AS denominator,value::text AS value,
         CASE WHEN state <> 'SUPPRESSED' THEN cohort_size END AS "cohortSize",
         CASE WHEN state <> 'SUPPRESSED' THEN unknown_count END AS "unknownCount",
         CASE WHEN state <> 'SUPPRESSED' THEN source_watermark END AS "sourceWatermark",
         stale,computed_at AS "computedAt"
        FROM medicuria_analytics.metric_values
        WHERE cell_id=r.cell_id AND facility_id=r.facility_id AND metric_id=d.id AND period_start=? AND period_end=?
        ORDER BY dimension_key,currency NULLS FIRST LIMIT 501
       ) x
      ) v ON true
     ),'[]'::jsonb))
   FROM medicuria_analytics.report_definitions r WHERE r.id=?
   """,id,a.cell(),a.facility(),reportId,Date.valueOf(from),Date.valueOf(to),trigger,a.id(),
   Date.valueOf(from),Date.valueOf(to),Date.valueOf(from),Date.valueOf(to),reportId);
  db.audit(a,UUID.randomUUID(),"RUN",id,"QUEUE",null,"QUEUED",1,m("trigger",trigger));
  return id;
 }
 /** One run with its result. The size of groups that are too small to show is removed again here. */
 @SuppressWarnings("unchecked")
 Map<String,Object> runView(UUID id){
  Map<String,Object> run=db.one("SELECT r.id,r.report_id,d.report_key,d.version_no AS report_version,d.name_en,d.name_fr,r.period_start,r.period_end,r.trigger,r.status,r.requested_by,r.result,r.error_code,r.created_at,r.started_at,r.finished_at,r.version,d.required_permission "+
   "FROM medicuria_analytics.report_runs r JOIN medicuria_analytics.report_definitions d ON d.id=r.report_id WHERE r.id=?",id);
  if(run.get("result") instanceof Map<?,?> result)
   for(Map<String,Object> section:(List<Map<String,Object>>)result.get("sections"))
    for(Map<String,Object> row:(List<Map<String,Object>>)section.get("rows"))
     Db.redactSuppressed(row);
  return run;
 }
 /** Worker tick: executes queued runs. Reads ONLY stored, already-disclosure-controlled metric values; no ad-hoc queries. */
 public Reply processQueued(Actor a,UUID cmd,int limit){
  a.require(Perm.REPORT_RUN);
  return db.command(a,cmd,"RUN_PROCESS",m("limit",limit),()->{
   if(limit<1||limit>50)throw new Violation("invalid_batch");
   int ok=0,failed=0;
   for(Map<String,Object> q:db.rows("SELECT r.id,r.input_snapshot,r.version FROM medicuria_analytics.report_runs r WHERE r.status='QUEUED' ORDER BY r.created_at,r.id LIMIT ? FOR UPDATE SKIP LOCKED",limit)){
    UUID id=(UUID)q.get("id");
    db.jdbc.update("UPDATE medicuria_analytics.report_runs SET status='RUNNING',started_at=clock_timestamp(),version=version+1 WHERE id=?",id);
    try{
     @SuppressWarnings("unchecked") Map<String,Object> snapshot=(Map<String,Object>)q.get("inputSnapshot");
     if(snapshot==null)throw new Violation("report_snapshot_missing");
     @SuppressWarnings("unchecked") List<Map<String,Object>> sections=(List<Map<String,Object>>)snapshot.get("sections");
     if(sections.stream().anyMatch(section->((List<?>)section.get("rows")).size()>500))
      throw new Violation("report_snapshot_too_large");
     Map<String,Object> result=new LinkedHashMap<>(snapshot);
     result.put("generatedAt",db.clock.instant().toString());
     db.jdbc.update("UPDATE medicuria_analytics.report_runs SET status='SUCCEEDED',result=?::jsonb,finished_at=clock_timestamp(),version=version+1 WHERE id=?",db.encode(result),id);
     db.audit(a,cmd,"RUN",id,"SUCCEED","RUNNING","SUCCEEDED",((Number)q.get("version")).longValue()+2,m());ok++;
    }catch(Violation v){
     db.jdbc.update("UPDATE medicuria_analytics.report_runs SET status='FAILED',error_code=?,finished_at=clock_timestamp(),version=version+1 WHERE id=?",v.code(),id);
     db.audit(a,cmd,"RUN",id,"FAIL","RUNNING","FAILED",((Number)q.get("version")).longValue()+2,m("code",v.code()));failed++;
    }
   }
   return new Reply(200,m("succeeded",ok,"failed",failed));
  });
 }
 /** One report run. The reader also needs the right for the data in that run. */
 public Map<String,Object> getRun(Actor a,UUID id){
  a.require(Perm.REPORT_READ);
  return db.scoped(a,()->{
   Map<String,Object> run=runView(id);
   requireRunAccess(a,run);
   run.remove("requiredPermission");
   return run;
  });
 }
 /** The reader needs the report's own right and the right of every area in it. */
 private void requireRunAccess(Actor a,Map<String,Object> run){
  a.require((String)run.get("requiredPermission"));
  if(run.get("result") instanceof Map<?,?> result&&result.get("sections") instanceof List<?> sections)
   for(Object item:sections)
    if(item instanceof Map<?,?> section&&section.get("domain") instanceof String domain)
     a.require(Perm.readFor(domain));
 }
 /** The runs of the reports whose right the caller holds. */
 public Map<String,Object> listRuns(Actor a,String status,int page,int size){
  a.require(Perm.REPORT_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   String w=" WHERE d.required_permission=ANY(?)"+(status==null?"":" AND r.status=?");
   String[] grants=a.grants().toArray(String[]::new);
   Object[] base=status==null?new Object[]{grants}:new Object[]{grants,status};
   String f=" FROM medicuria_analytics.report_runs r JOIN medicuria_analytics.report_definitions d ON d.id=r.report_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   return db.pageOf(db.rows("SELECT r.id,d.report_key,d.version_no AS report_version,d.name_en,d.name_fr,r.period_start,r.period_end,r.trigger,r.status,r.requested_by,r.error_code,r.created_at,r.finished_at,r.version"+f+w+" ORDER BY r.created_at DESC,r.id LIMIT ? OFFSET ?",args),page,size,total);
  });
 }

 // ---------------------------------------------------------------- schedules
 public Reply schedule(Actor a,UUID cmd,UUID reportId,ScheduleRequest r){
  a.require(Perm.SCHEDULE_MANAGE);
  return db.command(a,cmd,"SCHEDULE|"+reportId,r,()->{
   Map<String,Object> rep=report(reportId);
   if(!"APPROVED".equals(rep.get("status")))throw new Violation("report_not_approved");
   a.require((String)rep.get("requiredPermission"));
   if(r==null||r.everyMinutes()<15||r.everyMinutes()>44640||r.lookbackDays()<1||r.lookbackDays()>800)throw new Violation("invalid_schedule");
   db.jdbc.update("INSERT INTO medicuria_analytics.schedules(id,cell_id,facility_id,report_id,every_minutes,lookback_days,next_run_at,enabled,created_by) VALUES (?,?,?,?,?,?,?,true,?) "+
    "ON CONFLICT (cell_id,facility_id,report_id) DO UPDATE SET every_minutes=EXCLUDED.every_minutes,lookback_days=EXCLUDED.lookback_days,next_run_at=EXCLUDED.next_run_at,enabled=true",
    UUID.randomUUID(),a.cell(),a.facility(),reportId,r.everyMinutes(),r.lookbackDays(),Timestamp.from(db.clock.instant().plus(Duration.ofMinutes(r.everyMinutes()))),a.id());
   db.audit(a,cmd,"REPORT",reportId,"SCHEDULE","APPROVED","APPROVED",1,m("everyMinutes",r.everyMinutes()));
   return new Reply(200,m("reportId",reportId.toString(),"everyMinutes",r.everyMinutes(),"lookbackDays",r.lookbackDays()));
  });
 }
 /** Report schedules the caller may see (only reports whose required permission the caller holds), soonest next run first. */
 public Map<String,Object> listSchedules(Actor a,int page,int size){
  a.require(Perm.REPORT_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   String[] grants=a.grants().toArray(String[]::new);
   String f=" FROM medicuria_analytics.schedules s JOIN medicuria_analytics.report_definitions d ON d.id=s.report_id AND d.cell_id=s.cell_id AND d.facility_id=s.facility_id WHERE d.required_permission=ANY(?)";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f,Long.class,(Object)grants);
   return db.pageOf(db.rows("SELECT s.id,s.report_id,d.report_key,d.name_en,d.name_fr,s.every_minutes,s.lookback_days,s.next_run_at,s.enabled,s.created_by"+f
    +" ORDER BY s.enabled DESC,s.next_run_at,s.id LIMIT ? OFFSET ?",grants,size,(long)page*size),page,size,total);
  });
 }
 /** Enqueues a run for each due schedule (idempotent per due slot) and advances it. */
 public Reply runDue(Actor a,UUID cmd){
  a.require(Perm.SCHEDULE_MANAGE);
  return db.command(a,cmd,"SCHEDULE_DUE",m(),()->{
   Instant now=db.clock.instant();int n=0;
   String[] grants=a.grants().toArray(String[]::new);
   for(Map<String,Object> s:db.rows("""
    SELECT s.* FROM medicuria_analytics.schedules s
    JOIN medicuria_analytics.report_definitions d
     ON d.id=s.report_id AND d.cell_id=s.cell_id AND d.facility_id=s.facility_id
    WHERE s.enabled AND s.next_run_at<=? AND d.required_permission=ANY(?)
    ORDER BY s.next_run_at,s.id LIMIT 50 FOR UPDATE OF s SKIP LOCKED
    """,Timestamp.from(now),grants)){
    Map<String,Object> rep=report((UUID)s.get("reportId"));
    if(!"APPROVED".equals(rep.get("status"))){
     db.jdbc.update("UPDATE medicuria_analytics.schedules SET enabled=false WHERE id=?",s.get("id"));
     db.audit(a,cmd,"SCHEDULE",(UUID)s.get("id"),"STOP","ENABLED","DISABLED",1,m("reason","report_not_approved","reportId",s.get("reportId").toString()));
     continue;
    }
    LocalDate to=LocalDate.ofInstant(now,db.zone()).minusDays(1),from=to.minusDays(((Number)s.get("lookbackDays")).longValue()-1);
    if(to.toEpochDay()-from.toEpochDay()+1>((Number)rep.get("maxPeriodDays")).longValue())from=to.minusDays(((Number)rep.get("maxPeriodDays")).longValue()-1);
    enqueue(a,(UUID)s.get("reportId"),from,to,"SCHEDULE");n++;
    db.jdbc.update("UPDATE medicuria_analytics.schedules SET next_run_at=? WHERE id=?",Timestamp.from(now.plus(Duration.ofMinutes(((Number)s.get("everyMinutes")).longValue()))),s.get("id"));
   }
   return new Reply(200,m("enqueued",n));
  });
 }

 /** A facility with report work to do, and which (ids only, V018). */
 record Due(UUID cell,UUID facility,boolean schedules,boolean runs,boolean exports){}
 List<Due> due(int max){
  return db.jdbc.query("SELECT cell_id,facility_id,schedules_due,runs_queued,exports_expired FROM medicuria_analytics.m28_report_work(?,?)",
   (r,i)->new Due(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getBoolean(3),r.getBoolean(4),r.getBoolean(5)),Timestamp.from(db.clock.instant()),max);
 }

 // ---------------------------------------------------------------- exports
 public Reply requestExport(Actor a,UUID cmd,UUID runId,ExportRequest r){
  a.require(Perm.EXPORT_REQUEST);
  return db.command(a,cmd,"EXPORT_REQUEST|"+runId,r,()->{
   if(r==null||r.purpose()==null||r.purpose().isBlank()||r.purpose().length()>300)throw new Violation("invalid_export");
   if(!"CSV".equals(r.format()))throw new Violation("unsupported_format",List.of("ONLY_CSV_IS_IMPLEMENTED"));
   Map<String,Object> run=runView(runId);
   if(!"SUCCEEDED".equals(run.get("status")))throw new Violation("invalid_transition");
   requireRunAccess(a,run);
   if(!db.rows("SELECT 1 FROM medicuria_analytics.exports WHERE run_id=? AND requested_by=? AND status='REQUESTED'",runId,a.id()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_analytics.exports(id,cell_id,facility_id,run_id,format,status,purpose,requested_by,version) VALUES (?,?,?,?,'CSV','REQUESTED',?,?,1)",id,a.cell(),a.facility(),runId,r.purpose().strip(),a.id());
   db.audit(a,cmd,"EXPORT",id,"REQUEST",null,"REQUESTED",1,m("runId",runId.toString()));
   return new Reply(201,exportView(id));
  });
 }
 Map<String,Object> exportView(UUID id){
  return db.one("SELECT id,run_id,format,status,purpose,requested_by,approved_by,approved_at,artifact_sha256,artifact_bytes,expires_at,watermark,version,created_at FROM medicuria_analytics.exports WHERE id=?",id);
 }
 /** Approval generates the artifact: CSV with formula-injection defence, a provenance watermark, a SHA-256 and an expiry. */
 @SuppressWarnings("unchecked")
 public Reply decideExport(Actor a,UUID cmd,UUID id,ExportDecision d){
  a.require(Perm.EXPORT_APPROVE);
  return db.command(a,cmd,"EXPORT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_analytics.exports WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy"))&&!FacilitySettings.onePersonAllowed(db,"export_needs_second_person"))throw new Violation("approver_must_be_independent");
   if(!d.approve()){
    if(d.note()==null||d.note().isBlank())throw new Violation("reason_required");
    db.jdbc.update("UPDATE medicuria_analytics.exports SET status='REJECTED',version=version+1 WHERE id=?",id);
    db.audit(a,cmd,"EXPORT",id,"REJECT","REQUESTED","REJECTED",d.expectedVersion()+1,m());
    if(a.id().equals(x.get("requestedBy")))db.auditAlone(a,cmd,"EXPORT",id,"REQUESTED","REJECTED",d.expectedVersion()+1);
    return new Reply(200,exportView(id));
   }
   Map<String,Object> run=runView((UUID)x.get("runId"));
   Map<String,Object> result=(Map<String,Object>)run.get("result");
   Instant now=db.clock.instant();
   String watermark="Medicuria reporting export | run "+x.get("runId")+" | report "+run.get("reportKey")+" v"+run.get("reportVersion")+" | requested by "+x.get("requestedBy")+" | approved by "+a.id()+" | "+now+" | purpose: "+x.get("purpose");
   ByteArrayOutputStream csv=new ByteArrayOutputStream();
   appendCsv(csv,"\uFEFF"+Domain.csvCell("# "+watermark.replace("\r"," ").replace("\n"," ")));
   appendCsv(csv,"metric_key,metric_version,domain,period_start,period_end,dimension,currency,state,numerator,denominator,value,cohort_size,unknown_count,source_watermark,stale");
   for(Map<String,Object> sec:(List<Map<String,Object>>)result.get("sections"))
    for(Map<String,Object> v:(List<Map<String,Object>>)sec.getOrDefault("rows",List.of()))
     appendCsv(csv,String.join(",",Domain.csvCell((String)sec.get("metricKey")),String.valueOf(sec.get("metricVersion")),Domain.csvCell((String)sec.get("domain")),(String)result.get("periodStart"),(String)result.get("periodEnd"),
      Domain.csvCell((String)v.get("dimensionKey")),Domain.csvCell(v.get("currency")==null?"":String.valueOf(v.get("currency")).trim()),Domain.csvCell((String)v.get("state")),
      v.get("numerator")==null?"":String.valueOf(v.get("numerator")),v.get("denominator")==null?"":String.valueOf(v.get("denominator")),v.get("value")==null?"":String.valueOf(v.get("value")),
      Objects.toString(v.get("cohortSize"),""),Objects.toString(v.get("unknownCount"),""),v.get("sourceWatermark")==null?"":String.valueOf(v.get("sourceWatermark")),String.valueOf(v.get("stale"))));
   byte[] bytes=csv.toByteArray();
   db.jdbc.update("UPDATE medicuria_analytics.exports SET status='READY',approved_by=?,approved_at=?,artifact=?,artifact_sha256=?,artifact_bytes=?,expires_at=?,watermark=?,version=version+1 WHERE id=?",
    a.id(),Timestamp.from(now),bytes,Domain.sha256(bytes),bytes.length,Timestamp.from(now.plus(Duration.ofHours(FacilitySettings.number(FacilitySettings.current(db),"export_ttl_hours")))),watermark.length()>300?watermark.substring(0,300):watermark,id);
   db.audit(a,cmd,"EXPORT",id,"APPROVE","REQUESTED","READY",d.expectedVersion()+1,m("bytes",bytes.length));
   if(a.id().equals(x.get("requestedBy")))db.auditAlone(a,cmd,"EXPORT",id,"REQUESTED","READY",d.expectedVersion()+1);
   return new Reply(200,exportView(id));
  });
 }
 /** Adds a line; refuses a file above the size limit instead of cutting it. */
 private static void appendCsv(ByteArrayOutputStream csv,String line){
  byte[] bytes=(line+"\r\n").getBytes(StandardCharsets.UTF_8);
  if(bytes.length>MAX_EXPORT_BYTES-csv.size())throw new Violation("export_too_large");
  csv.writeBytes(bytes);
 }

 /** Audited download. Only the requester or an export approver, only while READY and unexpired. */
 public Reply download(Actor a,UUID cmd,UUID id){
  a.require(Perm.EXPORT_DOWNLOAD);
  return db.scoped(a,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_analytics.exports WHERE id=?",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(!a.id().equals(x.get("requestedBy"))&&!a.has(Perm.EXPORT_APPROVE))throw new Violation("permission_denied");
   requireRunAccess(a,runView((UUID)x.get("runId")));
   if(!"READY".equals(x.get("status")))throw new Violation("export_not_ready");
   if(!Instant.parse((String)x.get("expiresAt")).isAfter(db.clock.instant()))throw new Violation("export_expired");
   byte[] bytes=(byte[])x.get("artifact");
   String content=new String(bytes,StandardCharsets.UTF_8);
   String sha=x.get("artifactSha256").toString().trim();
   if(!Domain.sha256(bytes).equals(sha))throw new Violation("evidence_mismatch");
   // Record the download once per command, while enforcing the live export checks on every request.
   db.command(a,cmd,"EXPORT_DOWNLOAD|"+id,m("id",id.toString()),()->{
    db.jdbc.update("INSERT INTO medicuria_analytics.export_downloads(id,cell_id,facility_id,export_id,actor_id,artifact_sha256) VALUES (?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,a.id(),sha);
    db.audit(a,cmd,"EXPORT",id,"DOWNLOAD","READY","READY",((Number)x.get("version")).longValue(),m("sha256",sha));
    return new Reply(200,m("sha256",sha));
   });
   if(!Instant.parse((String)x.get("expiresAt")).isAfter(db.clock.instant()))throw new Violation("export_expired");
   return new Reply(200,m("filename","m28-export-"+id.toString().substring(0,8)+".csv","sha256",sha,"watermark",x.get("watermark"),"content",content));
  });
 }
 /** Purges expired artifacts (evidence of the export is kept; the bytes are not). */
 public Reply expireDue(Actor a,UUID cmd){
  a.require(Perm.EXPORT_APPROVE);
  return db.command(a,cmd,"EXPORT_EXPIRE",m("t",db.clock.instant().truncatedTo(java.time.temporal.ChronoUnit.MINUTES).toString()),()->{
   List<Map<String,Object>> gone=db.rows("UPDATE medicuria_analytics.exports SET status='EXPIRED',artifact=NULL,artifact_bytes=NULL,version=version+1 WHERE status='READY' AND expires_at<=? RETURNING id,version",Timestamp.from(db.clock.instant()));
   for(Map<String,Object> x:gone)db.audit(a,cmd,"EXPORT",(UUID)x.get("id"),"EXPIRE","READY","EXPIRED",((Number)x.get("version")).longValue(),m());
   return new Reply(200,m("expired",gone.size()));
  });
 }
 /** The caller's own exports; an approver sees all. */
 public Map<String,Object> listExports(Actor a,String status,int page,int size){
  a.require(Perm.REPORT_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   String w=" WHERE (e.requested_by=? OR ?)"+(status==null?"":" AND e.status=?");
   Object[] base=status==null?new Object[]{a.id(),a.has(Perm.EXPORT_APPROVE)}
    :new Object[]{a.id(),a.has(Perm.EXPORT_APPROVE),status};
   String f=" FROM medicuria_analytics.exports e JOIN medicuria_analytics.report_runs r ON r.id=e.run_id JOIN medicuria_analytics.report_definitions d ON d.id=r.report_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   return db.pageOf(db.rows("SELECT e.id,e.run_id,d.report_key,r.period_start,r.period_end,e.format,e.status,e.purpose,e.requested_by,e.approved_by,e.artifact_sha256,e.artifact_bytes,e.expires_at,e.version,e.created_at,"+
    "(SELECT count(*) FROM medicuria_analytics.export_downloads x WHERE x.export_id=e.id) AS downloads"+f+w+" ORDER BY e.created_at DESC,e.id LIMIT ? OFFSET ?",args),page,size,total);
  });
 }
 /**
  * Records that a person printed or saved figures they were already allowed to read. The screen asks for this before it hands anything over.
  * It is evidence of who took what out and when, not an approval: the governed export above stays the controlled route.
  */
 public Reply recordOutput(Actor a,UUID cmd,OutputRequest r){
  if(r==null||r.kind()==null||!OUTPUT_KINDS.contains(r.kind())||r.subject()==null||!OUTPUT_SUBJECTS.contains(r.subject())||r.rows()<0||r.rows()>100000)throw new Violation("invalid_output");
  boolean run="RUN".equals(r.subject()),values="METRIC_VALUES".equals(r.subject()),statArea="STAT_AREA".equals(r.subject()),statReport="STAT_REPORT".equals(r.subject()),period=values||statArea;
  if(run!=(r.runId()!=null)||values!=(r.domain()!=null)||statArea!=(r.area()!=null)||statReport!=(r.reportId()!=null)||(!period&&(r.periodStart()!=null||r.periodEnd()!=null))||
     (period&&(r.periodStart()==null)!=(r.periodEnd()==null))||(r.periodStart()!=null&&r.periodEnd().isBefore(r.periodStart()))||
     ("EXPORT_DHIS2".equals(r.kind())&&!statReport))throw new Violation("invalid_output");
  if(values&&!Set.of("OPERATIONS","CLINICAL","FINANCIAL").contains(r.domain()))throw new Violation("invalid_output");
  if(statArea&&!r.area().matches("[a-z]{3,20}"))throw new Violation("invalid_output");
  if(statArea||statReport)a.require(Perm.STAT_READ);else if(run)a.require(Perm.REPORT_READ);else a.require(values?Perm.readFor(r.domain()):Perm.READ_OPERATIONS);
  return db.command(a,cmd,"OUTPUT_RECORD",r,()->{
   Map<String,Object> details=m("subject",r.subject(),"rows",r.rows());
   UUID id;
   if(statReport){
    // a delivery event of one revision of a statistical report: kept beside the report, never a status of it
    List<Map<String,Object>> found=db.rows("SELECT id,status,revision_no,content_sha256,version FROM medicuria_analytics.stat_reports WHERE id=?",r.reportId());
    if(found.isEmpty())throw new Violation("not_found");
    Map<String,Object> report=found.getFirst();
    String status=(String)report.get("status"),sha=(String)report.get("contentSha256");
    db.jdbc.update("INSERT INTO medicuria_analytics.stat_report_outputs(id,cell_id,facility_id,report_id,kind,revision_no,content_sha256,row_count,actor_id,occurred_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),r.reportId(),r.kind(),report.get("revisionNo"),sha,r.rows(),a.id(),Timestamp.from(db.clock.instant()));
    details.put("revisionNo",report.get("revisionNo"));details.put("sha256",sha);
    db.audit(a,cmd,"STAT_REPORT",r.reportId(),r.kind(),status,status,((Number)report.get("version")).longValue(),details);
    id=r.reportId();
   }else if(statArea){
    details.put("area",r.area());
    if(r.periodStart()!=null){details.put("periodStart",r.periodStart().toString());details.put("periodEnd",r.periodEnd().toString());}
    id=UUID.randomUUID();
    db.audit(a,cmd,"OUTPUT",id,r.kind(),null,"RECORDED",1,details);
   }else if(run){
    Map<String,Object> view=runView(r.runId());
    requireRunAccess(a,view);
    String status=(String)view.get("status");
    db.audit(a,cmd,"RUN",r.runId(),r.kind(),status,status,((Number)view.get("version")).longValue(),details);
    id=r.runId();
   }else{
    if(values){details.put("domain",r.domain());if(r.periodStart()!=null){details.put("periodStart",r.periodStart().toString());details.put("periodEnd",r.periodEnd().toString());}}
    id=UUID.randomUUID();
    db.audit(a,cmd,"OUTPUT",id,r.kind(),null,"RECORDED",1,details);
   }
   return new Reply(201,m("recorded",true,"kind",r.kind(),"subject",r.subject(),"aggregateId",id.toString()));
  });
 }
}
