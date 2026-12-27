package org.medicuria.analytics;

import static org.medicuria.analytics.Db.m;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.domain.Domain.*;

/**
 * The hospital statistician's workflow: a report is a snapshot of aggregate figures for one report type and period. One person prepares it, a different
 * person signs it, and from the signature on its figures and their SHA-256 never change. A correction is a new revision linked to the signed copy, which
 * stays retrievable and becomes SUPERSEDED only when the revision is signed. Submission and acknowledgement are recorded statements; nothing is transmitted
 * from here. Totals copied from a paper register and correction requests are kept beside the reports. No name of a patient or member of staff is stored.
 */
@Service
public class StatReportService {
 private static final int MAX_CONTENT_BYTES=2*1024*1024,MAX_CHANGES=500,MAX_LIST=500;
 private static final String T="medicuria_analytics.";
 private final Db db;
 public StatReportService(Db db){this.db=db;}

 // ---------------------------------------------------------------- fixed catalogue of report types
 enum Freq{DAILY,WEEKLY,MONTHLY,QUARTERLY,ANNUAL}
 /** {@code submissionExpected}: the report leaves the hospital, so a period is met only once a submission is recorded; otherwise the signature meets it. */
 record Type(String key,String en,String fr,List<Freq> frequencies,boolean submissionExpected){}
 static final List<Type> TYPES=List.of(
  new Type("DAILY_CENSUS","Daily census","Recensement quotidien",List.of(Freq.DAILY),false),
  new Type("DEPARTMENT_STATEMENT","Department statement","Relevé de service",List.of(Freq.DAILY,Freq.WEEKLY,Freq.MONTHLY),false),
  new Type("RMA_MONTHLY","Monthly activity report (RMA)","Rapport mensuel d'activités (RMA)",List.of(Freq.MONTHLY),true),
  new Type("MAPE_WEEKLY","Weekly report of epidemic-prone diseases (MAPE)","Rapport hebdomadaire des maladies à potentiel épidémique (MAPE)",List.of(Freq.WEEKLY),true),
  new Type("MANAGEMENT_MONTHLY","Monthly management report","Rapport mensuel de gestion",List.of(Freq.MONTHLY),false),
  new Type("DATA_QUALITY","Data quality report","Rapport sur la qualité des données",List.of(Freq.MONTHLY),false),
  new Type("QUARTERLY","Quarterly report","Rapport trimestriel",List.of(Freq.QUARTERLY),false),
  new Type("ANNUAL","Annual report","Rapport annuel",List.of(Freq.ANNUAL),false),
  new Type("PROGRAMME_RETURN","Programme return","Rapport de programme",List.of(),true));
 private static final Set<String> STATUSES=Set.of("DRAFT","READY","APPROVED","SUBMITTED","ACKNOWLEDGED","RETURNED","SUPERSEDED"),SIGNED=Set.of("APPROVED","SUBMITTED","ACKNOWLEDGED"),
  ROUTES=Set.of("DHIS2_ENTRY","DISTRICT_HANDOVER","EMAIL","PAPER","OTHER"),
  BREAKDOWN_KEYS=Set.of("service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem","modality","priority","product","unit","currency","payer","facility","status","date","rank");

 /** {@code templateId}: the assigned form version in force for the period; without it the report uses the flat table and names its template itself. */
 public record CreateRequest(String reportType,LocalDate periodStart,LocalDate periodEnd,String templateKey,Object templateVersion,String cutoffAt,Object content,UUID templateId){
  public CreateRequest(String reportType,LocalDate periodStart,LocalDate periodEnd,String templateKey,Object templateVersion,String cutoffAt,Object content){
   this(reportType,periodStart,periodEnd,templateKey,templateVersion,cutoffAt,content,null);
  }
 }
 public record TemplateRequest(String reportType,String formName,String revision,Object layout){}
 public record ActivationRequest(String effectiveFrom){}
 public record TransmissionRequest(String payloadSha256){}
 /** What DHIS2 answered, in the submitter's words, with the import counts. Counts are whole numbers. */
 public record OutcomeRequest(String status,String responseSummary,Object imported,Object updated,Object ignored,Object deleted){}
 public record ContentRequest(Long expectedVersion,String cutoffAt,Object content){}
 public record ReadyRequest(Long expectedVersion){}
 public record Decision(Long expectedVersion,Boolean approve,String note){}
 public record Submission(Long expectedVersion,String route,String recipient,String receiptRef){}
 public record Acknowledgement(Long expectedVersion,String receiptRef){}
 public record RevisionRequest(Long expectedVersion,String reason,Object content,String cutoffAt){}
 public record ManualEntryRequest(String area,String indicatorKey,Map<String,Object> breakdown,LocalDate periodStart,LocalDate periodEnd,String registerName,String service,Object value,String coverage,String note){}
 public record Review(Boolean approve,String note){}
 public record CorrectionRequest(String area,String indicatorKey,String sourceRef,String issue,String ownerService,String reportingNote,UUID reportId){}
 public record Resolution(Long expectedVersion,String resolution,Boolean withdraw){}
 public record CorrectionAsk(Long expectedVersion,String reason){}
 public record Retirement(String reason){}

 private static Type typeOf(String key){return TYPES.stream().filter(t->t.key().equals(key)).findFirst().orElseThrow(()->new Violation("invalid_report_type"));}
 /** Is this exactly one day, ISO week, month, quarter or year? */
 private static boolean fits(Freq f,LocalDate s,LocalDate e){
  return switch(f){
   case DAILY->s.equals(e);
   case WEEKLY->s.getDayOfWeek()==DayOfWeek.MONDAY&&e.equals(s.plusDays(6));                      // ISO week
   case MONTHLY->s.getDayOfMonth()==1&&e.equals(s.plusMonths(1).minusDays(1));
   case QUARTERLY->s.getDayOfMonth()==1&&(s.getMonthValue()-1)%3==0&&e.equals(s.plusMonths(3).minusDays(1));
   case ANNUAL->s.getDayOfYear()==1&&e.equals(s.plusYears(1).minusDays(1));
  };
 }
 private static boolean validPeriod(Type t,LocalDate s,LocalDate e){
  if(s==null||e==null||e.isBefore(s)||e.toEpochDay()-s.toEpochDay()>365)return false;
  return t.frequencies().isEmpty()||t.frequencies().stream().anyMatch(f->fits(f,s,e));
 }
 /** The statistical reports the hospital can make, with their frequency. */
 public List<Map<String,Object>> types(Actor a){
  a.require(Perm.STAT_READ);
  List<Map<String,Object>> out=new ArrayList<>();
  for(Type t:TYPES)out.add(m("key",t.key(),"en",t.en(),"fr",t.fr(),"frequency",t.frequencies().isEmpty()?"AD_HOC":t.frequencies().getLast().name(),
   "frequencies",t.frequencies().stream().map(Enum::name).toList(),"submissionExpected",t.submissionExpected()));
  return out;
 }

 // ---------------------------------------------------------------- small helpers
 private static String nb(String s){return s==null||s.isBlank()?null:s.strip();}
 /** Stripped text, null when blank; refused when too long or carrying control characters. */
 private static String text(String s,int max,String code){
  String t=nb(s);
  if(t!=null&&(t.length()>max||t.chars().anyMatch(c->c<32&&c!='\n')))throw new Violation(code);
  return t;
 }
 private static long ver(Map<String,Object> x){return ((Number)x.get("version")).longValue();}
 /** Sorts the keys, so that the same content always gives the same text and the same hash. */
 private static Object canon(Object o){
  if(o instanceof Map<?,?> map){TreeMap<String,Object> t=new TreeMap<>();for(var e:map.entrySet())t.put(String.valueOf(e.getKey()),canon(e.getValue()));return t;}
  if(o instanceof List<?> l){List<Object> out=new ArrayList<>(l.size());for(Object x:l)out.add(canon(x));return out;}
  return o;
 }
 /** Canonical JSON of the figures: object keys sorted at every level, arrays in the given order, no insignificant white space. The SHA-256 is taken over this text. */
 private String canonical(Object content){
  if(!(content instanceof Map<?,?> map)||map.isEmpty())throw new Violation("invalid_content");
  String text=db.encode(canon(content));
  if(text.contains("\\u0000"))throw new Violation("invalid_content");
  if(text.getBytes(StandardCharsets.UTF_8).length>MAX_CONTENT_BYTES)throw new Violation("content_too_large");
  return text;
 }
 /** The moment the figures were read: now when nothing is given, and at most five minutes ahead because clocks differ. */
 private Instant cutoff(String s){
  Instant now=db.clock.instant();
  if(s==null||s.isBlank())return now;
  try{
   Instant t=Instant.parse(s.strip());
   if(t.isAfter(now.plusSeconds(300)))throw new Violation("invalid_cutoff");
   return t;
  }catch(java.time.format.DateTimeParseException e){throw new Violation("invalid_cutoff");}
 }
 private static String templateVersion(Object v){
  String s=v instanceof String x?x.strip():v instanceof Integer||v instanceof Long?String.valueOf(v):null;
  return s!=null&&s.matches("[A-Za-z0-9][A-Za-z0-9_.-]{0,19}")?s:null;
 }

 /** The figures that differ between two snapshots of the shape {"rows":[{"indicator","breakdown","value"}]}, matched by indicator and breakdown. */
 private record Diff(String json,Integer total){}
 /** The figures of a report under a key made of indicator and breakdown. Null when the content does not have the expected form. */
 private Map<String,Object[]> figures(Object content){
  if(!(content instanceof Map<?,?> c)||!(c.get("rows") instanceof List<?> rows))return null;
  Map<String,Object[]> out=new LinkedHashMap<>();
  for(Object o:rows){
   if(!(o instanceof Map<?,?> row)||!(row.get("indicator") instanceof String indicator))return null;
   Object breakdown=row.get("breakdown")==null?Map.of():row.get("breakdown");
   // The stable key wins over the label, so the same figure saved in another language is not reported as a change.
   String identity=row.get("indicatorKey") instanceof String k&&!k.isBlank()?(row.get("area") instanceof String ar?ar:"")+"\u0001"+k:indicator;
   out.put(identity+"\u0000"+db.encode(canon(breakdown)),new Object[]{indicator,breakdown,row.get("value")});
  }
  return out;
 }
 /** What changed between two versions of a report. The total counts every change, the list stops at MAX_CHANGES. */
 private Diff diff(Object before,Object after){
  Map<String,Object[]> b=figures(before),a=figures(after);
  if(b==null||a==null)return new Diff(null,null);
  List<Map<String,Object>> out=new ArrayList<>();int total=0;
  LinkedHashSet<String> keys=new LinkedHashSet<>(a.keySet());keys.addAll(b.keySet());
  for(String key:keys){
   Object[] x=b.get(key),y=a.get(key);
   Object was=x==null?null:x[2],is=y==null?null:y[2];
   if(x!=null&&y!=null&&Objects.equals(was==null?null:String.valueOf(was),is==null?null:String.valueOf(is)))continue;
   total++;
   if(out.size()<MAX_CHANGES)out.add(m("indicator",(y==null?x:y)[0],"breakdown",(y==null?x:y)[1],"before",was,"after",is));
  }
  return new Diff(db.encode(out),total);
 }

 // ---------------------------------------------------------------- report instances
 private static final String COLS="id,report_type,period_start,period_end,revision_no,supersedes_id,status,template_id,template_key,template_version,content_sha256,changes_total,cutoff_at,"+
  "prepared_by,ready_at,approved_by,approved_at,approval_note,submitted_by,submitted_at,submission_route,recipient,receipt_ref,acknowledged_at,reopen_reason,created_by,created_at,version";
 /** How many figure rows are stored; null when the content has no list of rows. */
 private static final String ROWS="CASE WHEN jsonb_typeof(content->'rows')='array' THEN jsonb_array_length(content->'rows') END AS total_rows";
 /** The row without its figures: what lists and command replies carry. */
 private Map<String,Object> summary(UUID id){return db.one("SELECT "+COLS+" FROM "+T+"stat_reports WHERE id=?",id);}
 /** Locks a report and refuses a version that has moved on since the screen was opened. */
 private Map<String,Object> locked(UUID id,Long expectedVersion){
  if(expectedVersion==null)throw new Violation("malformed_request");
  List<Map<String,Object>> rows=db.rows("SELECT "+COLS+" FROM "+T+"stat_reports WHERE id=? FOR UPDATE",id);
  if(rows.isEmpty())throw new Violation("not_found");
  if(ver(rows.getFirst())!=expectedVersion)throw new Violation("stale_version");
  return rows.getFirst();
 }
 private Object contentOf(UUID id){return db.one("SELECT content FROM "+T+"stat_reports WHERE id=?",id).get("content");}
 private static Map<String,Object> facts(Map<String,Object> x,String sha){
  return m("reportType",x.get("reportType"),"periodStart",x.get("periodStart"),"periodEnd",x.get("periodEnd"),"revisionNo",x.get("revisionNo"),"sha256",sha);
 }

 /** Starts a report draft for a period. An official form is accepted only in the version that is in force for that period. */
 public Reply create(Actor a,UUID cmd,CreateRequest r){
  a.require(Perm.STAT_PREPARE);
  return db.command(a,cmd,"STAT_REPORT_CREATE",r,()->{
   Type t=typeOf(r.reportType());
   if(!validPeriod(t,r.periodStart(),r.periodEnd()))throw new Violation("invalid_period");
   String templateKey,version;
   if(r.templateId()!=null){
    // the assigned form: it must be the version in force for the period, and the report keeps it for good
    Map<String,Object> tpl=db.one("SELECT id,report_type,template_key,revision FROM "+T+"stat_templates WHERE id=?",r.templateId());
    Map<String,Object> force=inForce(t.key(),r.periodStart().withDayOfMonth(1));
    UUID forced=force==null?null:(UUID)force.get("templateId");
    if(!t.key().equals(tpl.get("reportType"))||!r.templateId().equals(forced))throw new Violation("template_not_in_force",forced==null?List.of():List.of(forced.toString()));
    templateKey=(String)tpl.get("templateKey");version=(String)tpl.get("revision");
    if((r.templateKey()!=null&&!r.templateKey().equals(templateKey))||(r.templateVersion()!=null&&!version.equals(templateVersion(r.templateVersion()))))throw new Violation("invalid_template");
   }else{
    templateKey=r.templateKey();version=templateVersion(r.templateVersion());
    if(templateKey==null||!templateKey.matches("[A-Za-z][A-Za-z0-9_.-]{1,63}")||version==null)throw new Violation("invalid_template");
   }
   String content=canonical(r.content()),sha=Db.sha(content);Instant cut=cutoff(r.cutoffAt());
   // one chain per type and period: two people starting the same report at once are put in line, and the second is told it exists
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,28))::text","stat-report|"+a.cell()+"|"+a.facility()+"|"+t.key()+"|"+r.periodStart()+"|"+r.periodEnd());
   List<Map<String,Object>> existing=db.rows("SELECT id FROM "+T+"stat_reports WHERE report_type=? AND period_start=? AND period_end=? ORDER BY revision_no DESC LIMIT 1",
    t.key(),Date.valueOf(r.periodStart()),Date.valueOf(r.periodEnd()));
   if(!existing.isEmpty())throw new Violation("report_exists",List.of(existing.getFirst().get("id").toString()));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+T+"stat_reports(id,cell_id,facility_id,report_type,period_start,period_end,revision_no,status,template_id,template_key,template_version,content,content_sha256,cutoff_at,prepared_by,created_by,version) "+
    "VALUES (?,?,?,?,?,?,1,'DRAFT',?,?,?,?::jsonb,?,?,?,?,1)",id,a.cell(),a.facility(),t.key(),Date.valueOf(r.periodStart()),Date.valueOf(r.periodEnd()),r.templateId(),templateKey,version,content,sha,Timestamp.from(cut),a.id(),a.id());
   Map<String,Object> x=summary(id);
   db.audit(a,cmd,"STAT_REPORT",id,"CREATE",null,"DRAFT",1,facts(x,sha));
   return new Reply(201,x);
  });
 }
 /** Replaces the figures of a draft. A returned report goes back to DRAFT. On a revision the list of changed figures is worked out again. */
 public Reply replaceContent(Actor a,UUID cmd,UUID id,ContentRequest r){
  a.require(Perm.STAT_PREPARE);
  return db.command(a,cmd,"STAT_REPORT_CONTENT|"+id,r,()->{
   Map<String,Object> x=locked(id,r.expectedVersion());
   String from=(String)x.get("status");
   if(!"DRAFT".equals(from)&&!"RETURNED".equals(from))throw new Violation("invalid_transition");
   String content=canonical(r.content()),sha=Db.sha(content);Instant cut=cutoff(r.cutoffAt());
   Diff d=x.get("supersedesId")==null?new Diff(null,null):diff(contentOf((UUID)x.get("supersedesId")),r.content());
   db.jdbc.update("UPDATE "+T+"stat_reports SET content=?::jsonb,content_sha256=?,changes=?::jsonb,changes_total=?,cutoff_at=?,prepared_by=?,status='DRAFT',version=version+1 WHERE id=?",
    content,sha,d.json(),d.total(),Timestamp.from(cut),a.id(),id);
   db.audit(a,cmd,"STAT_REPORT",id,"CONTENT",from,"DRAFT",r.expectedVersion()+1,facts(x,sha));
   return new Reply(200,summary(id));
  });
 }
 /** Marks a draft as ready to be signed. A report without a single figure is refused: it would be signed and sent as an official "nothing". */
 public Reply ready(Actor a,UUID cmd,UUID id,ReadyRequest r){
  a.require(Perm.STAT_PREPARE);
  return db.command(a,cmd,"STAT_REPORT_READY|"+id,r,()->{
   Map<String,Object> x=locked(id,r.expectedVersion());
   if(!"DRAFT".equals(x.get("status")))throw new Violation("invalid_transition");
   if(Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT content->'rows'='[]'::jsonb FROM "+T+"stat_reports WHERE id=?",Boolean.class,id)))throw new Violation("report_empty");
   db.jdbc.update("UPDATE "+T+"stat_reports SET status='READY',ready_at=?,version=version+1 WHERE id=?",Timestamp.from(db.clock.instant()),id);
   db.audit(a,cmd,"STAT_REPORT",id,"READY","DRAFT","READY",r.expectedVersion()+1,facts(x,(String)x.get("contentSha256")));
   return new Reply(200,summary(id));
  });
 }
 /** How the patients of a report were counted: what is stored with its figures. A report without it was counted by exact time, the only way there was. */
 private static String countedBy(Object content){return content instanceof Map<?,?> c&&"MIDNIGHT".equals(c.get("censusMethod"))?"MIDNIGHT":"EXACT_TIME";}
 /** The signature. The signer is not the person who last wrote the figures, unless the hospital allows it (stat_report_needs_second_person). Signing a revision is the moment the copy it replaces becomes SUPERSEDED. */
 public Reply decide(Actor a,UUID cmd,UUID id,Decision r){
  a.require(Perm.STAT_APPROVE);
  return db.command(a,cmd,"STAT_REPORT_DECIDE|"+id,r,()->{
   Map<String,Object> x=locked(id,r.expectedVersion());
   if(r.approve()==null)throw new Violation("malformed_request");
   if(!"READY".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("preparedBy"))&&!FacilitySettings.onePersonAllowed(db,"stat_report_needs_second_person"))throw new Violation("approver_must_be_independent");
   String note=text(r.note(),500,"invalid_note");
   Map<String,Object> facts=facts(x,(String)x.get("contentSha256"));
   if(!r.approve()){
    if(note==null)throw new Violation("reason_required");
    db.jdbc.update("UPDATE "+T+"stat_reports SET status='RETURNED',approval_note=?,version=version+1 WHERE id=?",note,id);
    db.audit(a,cmd,"STAT_REPORT",id,"RETURN","READY","RETURNED",r.expectedVersion()+1,facts);
    if(a.id().equals(x.get("preparedBy")))db.auditAlone(a,cmd,"STAT_REPORT",id,"READY","RETURNED",r.expectedVersion()+1);
    return new Reply(200,summary(id));
   }
   // the facility identity in force at the signature is written into the report once; a later change of a setting never alters it
   Instant signedAt=db.clock.instant();
   Map<String,Object> identity=FacilitySettings.identity(FacilitySettings.current(db));identity.put("censusMethod",countedBy(contentOf(id)));identity.put("snapshotAt",signedAt.toString());
   db.jdbc.update("UPDATE "+T+"stat_reports SET status='APPROVED',approved_by=?,approved_at=?,approval_note=?,identity=?::jsonb,version=version+1 WHERE id=?",
    a.id(),Timestamp.from(signedAt),note,db.encode(identity),id);
   db.audit(a,cmd,"STAT_REPORT",id,"APPROVE","READY","APPROVED",r.expectedVersion()+1,facts);
   if(a.id().equals(x.get("preparedBy")))db.auditAlone(a,cmd,"STAT_REPORT",id,"READY","APPROVED",r.expectedVersion()+1);
   if(x.get("supersedesId") instanceof UUID oldId){
    Map<String,Object> old=db.one("SELECT id,status,version FROM "+T+"stat_reports WHERE id=? FOR UPDATE",oldId);
    db.jdbc.update("UPDATE "+T+"stat_reports SET status='SUPERSEDED',version=version+1 WHERE id=?",oldId);
    db.audit(a,cmd,"STAT_REPORT",oldId,"SUPERSEDE",(String)old.get("status"),"SUPERSEDED",ver(old)+1,m("supersededBy",id.toString()));
   }
   return new Reply(200,summary(id));
  });
 }
 /** A statement that the signed report was transmitted or handed over, by which route and to whom. This service sends nothing. */
 public Reply submit(Actor a,UUID cmd,UUID id,Submission r){
  a.require(Perm.STAT_SUBMIT);
  return db.command(a,cmd,"STAT_REPORT_SUBMIT|"+id,r,()->{
   Map<String,Object> x=locked(id,r.expectedVersion());
   if(!"APPROVED".equals(x.get("status")))throw new Violation("invalid_transition");
   String recipient=text(r.recipient(),200,"invalid_submission"),receipt=text(r.receiptRef(),200,"invalid_submission");
   if(r.route()==null||!ROUTES.contains(r.route())||recipient==null)throw new Violation("invalid_submission");
   db.jdbc.update("UPDATE "+T+"stat_reports SET status='SUBMITTED',submitted_by=?,submitted_at=?,submission_route=?,recipient=?,receipt_ref=?,version=version+1 WHERE id=?",
    a.id(),Timestamp.from(db.clock.instant()),r.route(),recipient,receipt,id);
   Map<String,Object> facts=facts(x,(String)x.get("contentSha256"));facts.put("route",r.route());
   db.audit(a,cmd,"STAT_REPORT",id,"SUBMIT","APPROVED","SUBMITTED",r.expectedVersion()+1,facts);
   return new Reply(200,summary(id));
  });
 }
 /** Records that the authority confirmed receipt of a submitted report. */
 public Reply acknowledge(Actor a,UUID cmd,UUID id,Acknowledgement r){
  a.require(Perm.STAT_SUBMIT);
  return db.command(a,cmd,"STAT_REPORT_ACKNOWLEDGE|"+id,r,()->{
   Map<String,Object> x=locked(id,r.expectedVersion());
   if(!"SUBMITTED".equals(x.get("status")))throw new Violation("invalid_transition");
   String receipt=text(r.receiptRef(),200,"invalid_submission");
   db.jdbc.update("UPDATE "+T+"stat_reports SET status='ACKNOWLEDGED',acknowledged_at=?,receipt_ref=coalesce(?,receipt_ref),version=version+1 WHERE id=?",Timestamp.from(db.clock.instant()),receipt,id);
   db.audit(a,cmd,"STAT_REPORT",id,"ACKNOWLEDGE","SUBMITTED","ACKNOWLEDGED",r.expectedVersion()+1,facts(x,(String)x.get("contentSha256")));
   return new Reply(200,summary(id));
  });
 }
 /**
  * Opens a revision of a signed report. The signed row is not touched: a new DRAFT row carries the next revision number, the link, the reason and the
  * figures that changed. Without new figures the revision starts as a copy, to be corrected through the content command.
  */
 public Reply revise(Actor a,UUID cmd,UUID id,RevisionRequest r){
  a.require(Perm.STAT_REOPEN);
  return db.command(a,cmd,"STAT_REPORT_REVISE|"+id,r,()->{
   Map<String,Object> x=locked(id,r.expectedVersion());
   if(!SIGNED.contains((String)x.get("status")))throw new Violation("invalid_transition");
   String reason=text(r.reason(),500,"reason_required");
   if(reason==null||reason.length()<10)throw new Violation("reason_required");
   List<Map<String,Object>> open=db.rows("SELECT id FROM "+T+"stat_reports WHERE supersedes_id=?",id);
   if(!open.isEmpty())throw new Violation("revision_open",List.of(open.getFirst().get("id").toString()));
   Object before=contentOf(id),after=r.content()==null?before:r.content();
   String content=canonical(after),sha=Db.sha(content);
   Instant cut=r.content()==null&&nb(r.cutoffAt())==null?Instant.parse((String)x.get("cutoffAt")):cutoff(r.cutoffAt());
   Diff d=diff(before,after);
   int revision=((Number)x.get("revisionNo")).intValue()+1;
   UUID next=UUID.randomUUID();
   // a revision keeps the form version of the signed report it corrects, even when a newer one is in force
   db.jdbc.update("INSERT INTO "+T+"stat_reports(id,cell_id,facility_id,report_type,period_start,period_end,revision_no,supersedes_id,status,template_id,template_key,template_version,content,content_sha256,changes,changes_total,cutoff_at,prepared_by,reopen_reason,created_by,version) "+
    "SELECT ?::uuid,cell_id,facility_id,report_type,period_start,period_end,?::int,id,'DRAFT',template_id,template_key,template_version,?::jsonb,?::char(64),?::jsonb,?::int,?::timestamptz,?::uuid,?::varchar,?::uuid,1 FROM "+T+"stat_reports WHERE id=?",
    next,revision,content,sha,d.json(),d.total(),Timestamp.from(cut),a.id(),reason,a.id(),id);
   Map<String,Object> created=summary(next);
   Map<String,Object> facts=facts(created,sha);facts.put("supersedes",id.toString());facts.put("changes",d.total());
   db.audit(a,cmd,"STAT_REPORT",next,"REVISE",null,"DRAFT",1,facts);
   db.audit(a,cmd,"STAT_REPORT",id,"REOPEN",(String)x.get("status"),(String)x.get("status"),ver(x),m("revision",next.toString(),"revisionNo",revision));
   return new Reply(201,created);
  });
 }
 /** The statistical reports, by type, state and period. */
 public Map<String,Object> list(Actor a,String type,String status,LocalDate from,LocalDate to,int page,int size){
  a.require(Perm.STAT_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  String t=nb(type),s=nb(status);
  if(t!=null)typeOf(t);
  if(s!=null&&!STATUSES.contains(s))throw new Violation("invalid_status");
  if(from!=null&&to!=null&&to.isBefore(from))throw new Violation("invalid_period");
  return db.scoped(a,()->{
   StringBuilder w=new StringBuilder(" WHERE true");List<Object> args=new ArrayList<>();
   if(t!=null){w.append(" AND report_type=?");args.add(t);}
   if(s!=null){w.append(" AND status=?");args.add(s);}
   if(from!=null){w.append(" AND period_end>=?");args.add(Date.valueOf(from));}
   if(to!=null){w.append(" AND period_start<=?");args.add(Date.valueOf(to));}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM "+T+"stat_reports"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT "+COLS+","+ROWS+" FROM "+T+"stat_reports"+w+" ORDER BY period_end DESC,report_type,revision_no DESC,id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /** The full row: figures, their SHA-256, the changed figures of a revision, every revision of the same report and period, and the delivery events. */
 public Map<String,Object> get(Actor a,UUID id){return get(a,id,true);}
 /**
  * Without content the reply carries everything but the figures, so a large report can be read in pages through {@link #content}. {@code identity} is the
  * facility identity written at the signature (null before), {@code totalRows} the number of stored figure rows (null when the content has no list of rows).
  */
 public Map<String,Object> get(Actor a,UUID id,boolean withContent){
  a.require(Perm.STAT_READ);
  return db.scoped(a,()->{
   Map<String,Object> x=db.one("SELECT "+COLS+",identity,"+ROWS+","+
    (withContent?"content,":"")+"changes FROM "+T+"stat_reports WHERE id=?",id);
   x.put("revisions",db.rows("SELECT id,revision_no,status,supersedes_id,content_sha256,reopen_reason,prepared_by,approved_by,approved_at,submitted_at,acknowledged_at,created_at FROM "+T+"stat_reports "+
    "WHERE report_type=? AND period_start=? AND period_end=? ORDER BY revision_no",x.get("reportType"),Date.valueOf((String)x.get("periodStart")),Date.valueOf((String)x.get("periodEnd"))));
   x.put("outputs",db.one("SELECT count(*) FILTER (WHERE kind='PRINT') AS printed,count(*) FILTER (WHERE kind<>'PRINT') AS exported,"+
    "max(occurred_at) FILTER (WHERE kind='PRINT') AS last_printed_at,max(occurred_at) FILTER (WHERE kind<>'PRINT') AS last_exported_at FROM "+T+"stat_report_outputs WHERE report_id=?",id));
   return x;
  });
 }

 // ---------------------------------------------------------------- calendar
 private static List<LocalDate[]> periods(Freq f,LocalDate from,LocalDate to){
  List<LocalDate[]> out=new ArrayList<>();
  switch(f){
   case DAILY->{for(LocalDate d=from;!d.isAfter(to);d=d.plusDays(1))out.add(new LocalDate[]{d,d});}
   case WEEKLY->{for(LocalDate e=from.with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY));!e.isAfter(to);e=e.plusDays(7))out.add(new LocalDate[]{e.minusDays(6),e});}
   default->{
    for(LocalDate e=from.with(TemporalAdjusters.lastDayOfMonth());!e.isAfter(to);e=e.plusDays(1).with(TemporalAdjusters.lastDayOfMonth())){
     if(f==Freq.MONTHLY)out.add(new LocalDate[]{e.withDayOfMonth(1),e});
     else if(f==Freq.QUARTERLY&&e.getMonthValue()%3==0)out.add(new LocalDate[]{e.minusMonths(2).withDayOfMonth(1),e});
     else if(f==Freq.ANNUAL&&e.getMonthValue()==12)out.add(new LocalDate[]{e.withDayOfYear(1),e});
    }
   }
  }
  return out;
 }
 /**
  * What is due: one entry per report type with a single fixed frequency and per period ending in [from,to]. Periods are local dates of the facility and the
  * due instant is taken in the facility zone. A daily report is due at the configured hour of the next day. A weekly one is due by the end of the configured
  * weekday after its ISO week; a monthly, quarterly or annual one by the end of its configured day of the following month (0 for the last two: the day
  * of the monthly report).
  */
 public Map<String,Object> calendar(Actor a,LocalDate from,LocalDate to){
  a.require(Perm.STAT_READ);
  if(from==null||to==null||to.isBefore(from)||to.toEpochDay()-from.toEpochDay()>366)throw new Violation("invalid_period");
  return db.scoped(a,()->{
   ZoneId zone=db.zone();Instant now=db.clock.instant();
   Map<String,Object> settings=FacilitySettings.current(db);
   int day=(int)FacilitySettings.number(settings,"stat_rma_due_day"),weekday=(int)FacilitySettings.number(settings,"stat_mape_due_weekday"),hour=(int)FacilitySettings.number(settings,"stat_daily_due_hour");
   int quarterly=(int)FacilitySettings.number(settings,"stat_quarterly_due_day"),annual=(int)FacilitySettings.number(settings,"stat_annual_due_day");
   Map<String,List<Map<String,Object>>> chains=new HashMap<>();
   for(Map<String,Object> r:db.rows("SELECT id,report_type,period_start,period_end,revision_no,status,approved_at,submitted_at FROM "+T+"stat_reports WHERE period_end BETWEEN ? AND ? ORDER BY revision_no",Date.valueOf(from),Date.valueOf(to)))
    chains.computeIfAbsent(r.get("reportType")+"|"+r.get("periodStart")+"|"+r.get("periodEnd"),k->new ArrayList<>()).add(r);
   List<Map<String,Object>> items=new ArrayList<>();
   for(Type t:TYPES){
    if(t.frequencies().size()!=1)continue;
    Freq f=t.frequencies().getFirst();
    for(LocalDate[] p:periods(f,from,to)){
     LocalDateTime due=switch(f){
      case DAILY->p[1].plusDays(1).atTime(hour,0);
      case WEEKLY->p[1].plusDays(weekday+1L).atStartOfDay();
      default->p[1].plusDays(1).withDayOfMonth(f==Freq.QUARTERLY&&quarterly>0?quarterly:f==Freq.ANNUAL&&annual>0?annual:day).plusDays(1).atStartOfDay();
     };
     Instant dueAt=due.atZone(zone).toInstant();
     List<Map<String,Object>> chain=chains.getOrDefault(t.key()+"|"+p[0]+"|"+p[1],List.of());
     boolean met=chain.stream().anyMatch(r->r.get(t.submissionExpected()?"submittedAt":"approvedAt")!=null);
     Map<String,Object> latest=chain.isEmpty()?null:chain.getLast();
     items.add(m("reportType",t.key(),"periodStart",p[0].toString(),"periodEnd",p[1].toString(),"frequency",f.name(),"dueAt",dueAt.toString(),
      "status",latest==null?"NOT_STARTED":latest.get("status"),"reportId",latest==null?null:latest.get("id").toString(),
      "revisionNo",latest==null?null:latest.get("revisionNo"),"overdue",!met&&now.isAfter(dueAt)));
    }
   }
   items.sort(Comparator.comparing((Map<String,Object> i)->(String)i.get("periodEnd")).thenComparing(i->(String)i.get("reportType")));
   return m("from",from.toString(),"to",to.toString(),"zone",zone.getId(),"asOf",now.toString(),"items",items);
  });
 }

 // ---------------------------------------------------------------- totals from a paper register
 private static final String MANUAL="id,area,indicator_key,breakdown,period_start,period_end,register_name,service,trim_scale(value)::text AS value,coverage,note,entered_by,entered_at,status,reviewed_by,reviewed_at,review_note";
 private Map<String,Object> manual(UUID id){return db.one("SELECT "+MANUAL+" FROM "+T+"stat_manual_entries WHERE id=?",id);}
 private static boolean validIndicator(String area,String key){return key.matches("[a-z]{3,20}\\.[a-z][a-z0-9_]{0,59}")&&key.startsWith(area+".");}
 private static boolean validBreakdown(Map<String,Object> b){
  if(b==null)return true;
  if(b.size()>6)return false;
  for(var e:b.entrySet())
   if(!BREAKDOWN_KEYS.contains(e.getKey())||!(e.getValue() instanceof String v)||v.isBlank()||v.length()>80||v.chars().anyMatch(c->c<32))return false;
  return true;
 }
 /** A count or amount as an exact decimal: a whole number or a decimal string. A floating-point number is refused, never rounded. */
 private static BigDecimal amount(Object o){
  if(o instanceof Integer||o instanceof Long){long v=((Number)o).longValue();return v<0||v>999_999_999_999_999L?null:BigDecimal.valueOf(v);}
  if(o instanceof String s&&s.strip().matches("\\d{1,15}(\\.\\d{1,6})?"))return new BigDecimal(s.strip());
  return null;
 }
 /** Enters a figure counted by hand in a paper register. A partial count needs a note. It is only a proposal until another person reviews it. */
 public Reply enterManual(Actor a,UUID cmd,ManualEntryRequest r){
  a.require(Perm.STAT_MANUAL_ENTRY);
  return db.command(a,cmd,"STAT_MANUAL_ENTER",r,()->{
   String register=text(r.registerName(),160,"invalid_manual_entry"),service=text(r.service(),80,"invalid_manual_entry"),note=text(r.note(),500,"invalid_manual_entry");
   BigDecimal value=amount(r.value());
   if(r.area()==null||!r.area().matches("[a-z]{3,20}")||r.indicatorKey()==null||!validIndicator(r.area(),r.indicatorKey())||!validBreakdown(r.breakdown())||
      r.periodStart()==null||r.periodEnd()==null||r.periodEnd().isBefore(r.periodStart())||r.periodEnd().toEpochDay()-r.periodStart().toEpochDay()>365||
      register==null||value==null||!("FULL".equals(r.coverage())||"PARTIAL".equals(r.coverage()))||("PARTIAL".equals(r.coverage())&&note==null))throw new Violation("invalid_manual_entry");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+T+"stat_manual_entries(id,cell_id,facility_id,area,indicator_key,breakdown,period_start,period_end,register_name,service,value,coverage,note,entered_by,entered_at,status) "+
    "VALUES (?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?,?,'ENTERED')",id,a.cell(),a.facility(),r.area(),r.indicatorKey(),db.encode(canon(r.breakdown()==null?Map.of():r.breakdown())),
    Date.valueOf(r.periodStart()),Date.valueOf(r.periodEnd()),register,service,value,r.coverage(),note,a.id(),Timestamp.from(db.clock.instant()));
   db.audit(a,cmd,"STAT_MANUAL_ENTRY",id,"ENTER",null,"ENTERED",1,m("area",r.area(),"indicatorKey",r.indicatorKey(),"periodStart",r.periodStart().toString(),"periodEnd",r.periodEnd().toString(),"coverage",r.coverage()));
   return new Reply(201,manual(id));
  });
 }
 /** Another person accepts or refuses a figure counted by hand, or the same one where the hospital allows it. A refusal needs a note. */
 public Reply reviewManual(Actor a,UUID cmd,UUID id,Review r){
  a.require(Perm.STAT_MANUAL_REVIEW);
  return db.command(a,cmd,"STAT_MANUAL_REVIEW|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT id,status,entered_by FROM "+T+"stat_manual_entries WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   if(r.approve()==null)throw new Violation("malformed_request");
   if(!"ENTERED".equals(rows.getFirst().get("status")))throw new Violation("invalid_transition");
   boolean alone=a.id().equals(rows.getFirst().get("enteredBy"));
   if(alone&&!FacilitySettings.onePersonAllowed(db,"paper_total_needs_second_person"))throw new Violation("reviewer_must_be_independent");
   String note=text(r.note(),500,"invalid_note");
   if(!r.approve()&&note==null)throw new Violation("reason_required");
   String to=r.approve()?"REVIEWED":"REJECTED";
   db.jdbc.update("UPDATE "+T+"stat_manual_entries SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=?",to,a.id(),Timestamp.from(db.clock.instant()),note,id);
   db.audit(a,cmd,"STAT_MANUAL_ENTRY",id,r.approve()?"REVIEW":"REJECT","ENTERED",to,2,m());
   if(alone)db.auditAlone(a,cmd,"STAT_MANUAL_ENTRY",id,"ENTERED",to,2);
   return new Reply(200,manual(id));
  });
 }
 /** The figures entered by hand, by area, period and state. */
 public Map<String,Object> listManual(Actor a,String area,LocalDate from,LocalDate to,String status){
  a.require(Perm.STAT_READ);
  String ar=nb(area),s=nb(status);
  if(ar!=null&&!ar.matches("[a-z]{3,20}"))throw new Violation("invalid_area");
  if(s!=null&&!Set.of("ENTERED","REVIEWED","REJECTED").contains(s))throw new Violation("invalid_status");
  if(from!=null&&to!=null&&to.isBefore(from))throw new Violation("invalid_period");
  return db.scoped(a,()->{
   StringBuilder w=new StringBuilder(" WHERE true");List<Object> args=new ArrayList<>();
   if(ar!=null){w.append(" AND area=?");args.add(ar);}
   if(s!=null){w.append(" AND status=?");args.add(s);}
   if(from!=null){w.append(" AND period_end>=?");args.add(Date.valueOf(from));}
   if(to!=null){w.append(" AND period_start<=?");args.add(Date.valueOf(to));}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM "+T+"stat_manual_entries"+w,Long.class,args.toArray());
   args.add(MAX_LIST);
   return m("items",db.rows("SELECT "+MANUAL+" FROM "+T+"stat_manual_entries"+w+" ORDER BY entered_at DESC,id LIMIT ?",args.toArray()),"total",total);
  });
 }

 // ---------------------------------------------------------------- correction requests
 private static final String CORRECTION="id,area,indicator_key,source_ref,issue,owner_service,reporting_note,status,raised_by,raised_at,resolved_by,resolved_at,resolution,report_id,sent_by,sent_at,sent_reason,version";
 private Map<String,Object> correction(UUID id){return db.one("SELECT "+CORRECTION+" FROM "+T+"stat_corrections WHERE id=?",id);}
 /** Asks the service that owns a record to look at a figure. The reference names a report line or register page: it has no spaces, so it cannot carry a name. */
 public Reply raiseCorrection(Actor a,UUID cmd,CorrectionRequest r){
  a.require(Perm.STAT_CORRECTION);
  return db.command(a,cmd,"STAT_CORRECTION_RAISE",r,()->{
   String issue=text(r.issue(),500,"invalid_correction"),owner=text(r.ownerService(),80,"invalid_correction"),note=text(r.reportingNote(),500,"invalid_correction"),key=nb(r.indicatorKey());
   if(r.area()==null||!r.area().matches("[a-z]{3,20}")||(key!=null&&!validIndicator(r.area(),key))||r.sourceRef()==null||!r.sourceRef().matches("[A-Za-z0-9][A-Za-z0-9._:/#-]{0,119}")||
      issue==null||owner==null)throw new Violation("invalid_correction");
   if(r.reportId()!=null&&db.rows("SELECT id FROM "+T+"stat_reports WHERE id=?",r.reportId()).isEmpty())throw new Violation("not_found");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+T+"stat_corrections(id,cell_id,facility_id,area,indicator_key,source_ref,issue,owner_service,reporting_note,status,raised_by,raised_at,report_id,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,'OPEN',?,?,?,1)",id,a.cell(),a.facility(),r.area(),key,r.sourceRef(),issue,owner,note,a.id(),Timestamp.from(db.clock.instant()),r.reportId());
   Map<String,Object> details=m("area",r.area(),"ownerService",owner);
   if(r.reportId()!=null)details.put("reportId",r.reportId().toString());
   db.audit(a,cmd,"STAT_CORRECTION",id,"RAISE",null,"OPEN",1,details);
   return new Reply(201,correction(id));
  });
 }
 /** Closes a request to correct data, as resolved or withdrawn, and says how. */
 public Reply resolveCorrection(Actor a,UUID cmd,UUID id,Resolution r){
  a.require(Perm.STAT_CORRECTION);
  return db.command(a,cmd,"STAT_CORRECTION_RESOLVE|"+id,r,()->{
   if(r.expectedVersion()==null)throw new Violation("malformed_request");
   List<Map<String,Object>> rows=db.rows("SELECT id,status,version FROM "+T+"stat_corrections WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   if(ver(rows.getFirst())!=r.expectedVersion())throw new Violation("stale_version");
   String from=(String)rows.getFirst().get("status");
   if(!"OPEN".equals(from)&&!"SENT".equals(from))throw new Violation("invalid_transition");
   String resolution=text(r.resolution(),500,"invalid_correction");
   if(resolution==null)throw new Violation("reason_required");
   String to=Boolean.TRUE.equals(r.withdraw())?"WITHDRAWN":"RESOLVED";
   db.jdbc.update("UPDATE "+T+"stat_corrections SET status=?,resolved_by=?,resolved_at=?,resolution=?,version=version+1 WHERE id=?",to,a.id(),Timestamp.from(db.clock.instant()),resolution,id);
   db.audit(a,cmd,"STAT_CORRECTION",id,"WITHDRAWN".equals(to)?"WITHDRAW":"RESOLVE",from,to,r.expectedVersion()+1,m());
   return new Reply(200,correction(id));
  });
 }
 /** Ask for correction: the check is sent to the owning service with the reason (OPEN to SENT). */
 public Reply requestCorrection(Actor a,UUID cmd,UUID id,CorrectionAsk r){
  a.require(Perm.STAT_CORRECTION);
  return db.command(a,cmd,"STAT_CORRECTION_SEND|"+id,r,()->{
   if(r.expectedVersion()==null)throw new Violation("malformed_request");
   List<Map<String,Object>> rows=db.rows("SELECT id,status,version FROM "+T+"stat_corrections WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   if(ver(rows.getFirst())!=r.expectedVersion())throw new Violation("stale_version");
   if(!"OPEN".equals(rows.getFirst().get("status")))throw new Violation("invalid_transition");
   String reason=text(r.reason(),500,"invalid_correction");
   if(reason==null)throw new Violation("reason_required");
   db.jdbc.update("UPDATE "+T+"stat_corrections SET status='SENT',sent_by=?,sent_at=?,sent_reason=?,version=version+1 WHERE id=?",a.id(),Timestamp.from(db.clock.instant()),reason,id);
   db.audit(a,cmd,"STAT_CORRECTION",id,"SEND","OPEN","SENT",r.expectedVersion()+1,m());
   return new Reply(200,correction(id));
  });
 }
 /** The requests to correct a figure at its source. */
 public Map<String,Object> listCorrections(Actor a,String status,String area){
  a.require(Perm.STAT_READ);
  String ar=nb(area),s=nb(status);
  if(ar!=null&&!ar.matches("[a-z]{3,20}"))throw new Violation("invalid_area");
  if(s!=null&&!Set.of("OPEN","SENT","RESOLVED","WITHDRAWN").contains(s))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   StringBuilder w=new StringBuilder(" WHERE true");List<Object> args=new ArrayList<>();
   if(ar!=null){w.append(" AND area=?");args.add(ar);}
   if(s!=null){w.append(" AND status=?");args.add(s);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM "+T+"stat_corrections"+w,Long.class,args.toArray());
   args.add(MAX_LIST);
   return m("items",db.rows("SELECT "+CORRECTION+" FROM "+T+"stat_corrections"+w+" ORDER BY raised_at DESC,id LIMIT ?",args.toArray()),"total",total);
  });
 }

 // ---------------------------------------------------------------- the layout of an assigned form (docs/statistics/REPORT_SUBMISSION_CONTRACT.md)
 private static final Set<String> LAYOUT_KEYS=Set.of("key","version","title","official","note","facilityFields","sections","signatures"),DHIS2_KEYS=Set.of("dataElement","categoryOptionCombo");
 private static final Pattern LAYOUT_KEY=Pattern.compile("[a-z][a-z0-9_.-]{1,59}"),LAYOUT_ID=Pattern.compile("[a-z][a-z0-9_]{0,59}"),AREA=Pattern.compile("[a-z]{3,20}"),
  INDICATOR=Pattern.compile("[a-z]+\\.[a-z][a-z0-9_]{0,79}"),UID=Pattern.compile("[A-Za-z][A-Za-z0-9]{10}"),REVISION=Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.-]{0,19}");
 /**
  * One cell of a form: one row and one column (a row without columns has the single column {@code value}). Its figure is the saved row of {@code indicator}
  * with exactly {@code breakdown} (the source breakdown merged with the column's). {@code dataElement} is null when the cell has no DHIS2 mapping.
  */
 record Cell(String section,String row,String column,boolean sourced,String area,String indicator,Map<String,String> breakdown,String dataElement,String categoryOptionCombo){}
 private static boolean filled(Object o){return o instanceof String s&&!s.isBlank()&&s.length()<=300;}
 private static boolean bilingual(Object o){return o instanceof Map<?,?> m&&filled(m.get("en"))&&filled(m.get("fr"));}
 private static String layoutId(Object o){return o instanceof String s&&LAYOUT_ID.matcher(s).matches()?s:null;}
 private static void breakdown(Object b,String at,List<String> errors,Map<String,String> into){
  if(!(b instanceof Map<?,?> map)){errors.add(at+": breakdown must be an object");return;}
  for(var e:map.entrySet()){
   String k=String.valueOf(e.getKey());
   if(!BREAKDOWN_KEYS.contains(k)||!(e.getValue() instanceof String v)||v.isBlank()||v.length()>80||v.chars().anyMatch(c->c<32))errors.add(at+": breakdown key or value not allowed: "+k);
   else into.put(k,v);
  }
 }
 /** The DHIS2 mapping of one cell, or {null,null}. No other cell of the layout may send to the same data element and category option combination. */
 private static String[] dhis2(Object d,String at,List<String> errors,Map<String,String> seen){
  String[] none=new String[2];
  if(!(d instanceof Map<?,?> map)){errors.add(at+".dhis2: must be an object");return none;}
  if(map.keySet().stream().anyMatch(k->!DHIS2_KEYS.contains(String.valueOf(k))))errors.add(at+".dhis2: only dataElement and categoryOptionCombo are allowed");
  if(!(map.get("dataElement") instanceof String element)||!UID.matcher(element).matches()){errors.add(at+".dhis2: dataElement must be a DHIS2 identifier of 11 letters and digits");return none;}
  Object combo=map.get("categoryOptionCombo");
  if(combo!=null&&!(combo instanceof String c&&UID.matcher(c).matches())){errors.add(at+".dhis2: categoryOptionCombo must be a DHIS2 identifier of 11 letters and digits");return none;}
  String first=seen.putIfAbsent(element+"/"+(combo==null?"":combo),at);
  if(first!=null)errors.add(at+".dhis2: the same DHIS2 data element and category option combination is given twice, also at "+first);
  return new String[]{element,(String)combo};
 }
 /**
  * Checks a layout against the shape the web app draws (apps/web/lib/statistics/rma.mjs) and returns its cells. Every error names where it is. Keys below the top
  * level that are not part of the shape are kept and not checked. Pure.
  */
 static List<Cell> cells(Object layout,String revision,List<String> errors){
  List<Cell> out=new ArrayList<>();
  if(!(layout instanceof Map<?,?> t)){errors.add("layout: must be an object");return out;}
  for(Object k:t.keySet())if(!LAYOUT_KEYS.contains(String.valueOf(k)))errors.add(k+": key not allowed at the top level");
  if(!(t.get("key") instanceof String key)||!LAYOUT_KEY.matcher(key).matches())errors.add("key: 2 to 60 lower-case letters, digits, dots, hyphens or underscores, starting with a letter");
  if(!(t.get("version") instanceof String v)||!v.equals(revision))errors.add("version: must be the revision of the template ("+revision+")");
  if(!bilingual(t.get("title")))errors.add("title: English and French text required");
  if(!(t.get("official") instanceof Boolean))errors.add("official: true or false required");
  boolean official=Boolean.TRUE.equals(t.get("official"));
  if(!official&&!bilingual(t.get("note")))errors.add("note: a form that is not the official one must say so in English and French");
  if(official&&t.get("note")!=null&&!bilingual(t.get("note")))errors.add("note: English and French text required");
  if(!(t.get("facilityFields") instanceof List<?> fields))errors.add("facilityFields: a list required");
  else{
   Set<String> seen=new HashSet<>();
   for(int i=0;i<fields.size();i++){
    String fid=fields.get(i) instanceof Map<?,?> f&&bilingual(f.get("label"))?layoutId(f.get("id")):null;
    if(fid==null)errors.add("facilityFields["+i+"]: id and English and French label required");
    else if(!seen.add(fid))errors.add("facilityFields["+i+"]: duplicate id "+fid);
   }
  }
  if(!(t.get("sections") instanceof List<?> sections)||sections.isEmpty()||sections.size()>60)errors.add("sections: 1 to 60 sections required");
  else{
   Set<String> sectionIds=new HashSet<>(),rowIds=new HashSet<>();Map<String,String> targets=new HashMap<>();
   for(int i=0;i<sections.size();i++){
    String at="sections["+i+"]";
    if(!(sections.get(i) instanceof Map<?,?> s)){errors.add(at+": must be an object");continue;}
    String sid=layoutId(s.get("id"));
    if(sid==null)errors.add(at+": id required, lower-case letters, digits and underscores");
    else if(!sectionIds.add(sid))errors.add(at+": duplicate section id "+sid);
    if(!bilingual(s.get("title")))errors.add(at+": title in English and French required");
    if(!(s.get("rows") instanceof List<?> rows)||rows.isEmpty()||rows.size()>200){errors.add(at+": 1 to 200 rows required");continue;}
    for(int j=0;j<rows.size();j++){
     String where=at+".rows["+j+"]";
     if(!(rows.get(j) instanceof Map<?,?> r)){errors.add(where+": must be an object");continue;}
     String rid=layoutId(r.get("id"));
     if(rid==null)errors.add(where+": id required, lower-case letters, digits and underscores");
     else if(!rowIds.add(rid))errors.add(where+": duplicate row id "+rid);
     if(!bilingual(r.get("label")))errors.add(where+": label in English and French required");
     String area=null,indicator=null;Map<String,String> base=new TreeMap<>();
     Object source=r.get("source");
     if(source!=null){
      if(!(source instanceof Map<?,?> so))errors.add(where+": source must be null or an object");
      else{
       if(!(so.get("area") instanceof String ar)||!AREA.matcher(ar).matches())errors.add(where+": source area required, 3 to 20 lower-case letters");
       else if(!(so.get("indicator") instanceof String ind)||!INDICATOR.matcher(ind).matches()||!ind.startsWith(ar+"."))errors.add(where+": source indicator must be "+ar+".<name>");
       else{area=ar;indicator=ind;}
       if(so.get("breakdown")!=null)breakdown(so.get("breakdown"),where+".source",errors,base);
      }
     }
     boolean sourced=indicator!=null;
     Object columns=r.get("columns");
     if(columns==null){
      String[] map=r.get("dhis2")==null?new String[2]:dhis2(r.get("dhis2"),where,errors,targets);
      out.add(new Cell(sid,rid,"value",sourced,area,indicator,Collections.unmodifiableMap(base),map[0],map[1]));
      continue;
     }
     if(r.get("dhis2")!=null)errors.add(where+".dhis2: a row with columns carries the DHIS2 mapping on each column");
     if(!(columns instanceof List<?> cl)||cl.isEmpty()||cl.size()>40){errors.add(where+": columns must be a list of 1 to 40");continue;}
     Set<String> columnIds=new HashSet<>();
     for(int k=0;k<cl.size();k++){
      String here=where+".columns["+k+"]";
      if(!(cl.get(k) instanceof Map<?,?> c)||!bilingual(c.get("label"))||layoutId(c.get("id"))==null){errors.add(here+": id and English and French label required");continue;}
      String cid=layoutId(c.get("id"));
      if(!columnIds.add(cid))errors.add(here+": duplicate column id "+cid);
      Map<String,String> merged=new TreeMap<>(base);
      breakdown(c.get("breakdown"),here,errors,merged);
      String[] map=c.get("dhis2")==null?new String[2]:dhis2(c.get("dhis2"),here,errors,targets);
      out.add(new Cell(sid,rid,cid,sourced,area,indicator,Collections.unmodifiableMap(merged),map[0],map[1]));
     }
    }
   }
  }
  if(!(t.get("signatures") instanceof List<?> signatures)||signatures.isEmpty()||signatures.size()>10)errors.add("signatures: 1 to 10 signatures required");
  else for(int i=0;i<signatures.size();i++)if(!(signatures.get(i) instanceof Map<?,?> s&&bilingual(s.get("role"))))errors.add("signatures["+i+"]: role in English and French required");
  return out;
 }

 // ---------------------------------------------------------------- assigned templates: append-only versions and activations
 private static final int MAX_LAYOUT_BYTES=512*1024;
 private static final String TEMPLATE="id,report_type,form_name,revision,template_key,layout_sha256,layout_bytes,cells,mapped_cells,created_by,created_at";
 /** The activation in force for the month that starts on {@code month}: the latest effective month on or before it, and of two for one month the later. */
 private Map<String,Object> inForce(String type,LocalDate month){
  List<Map<String,Object>> r=db.rows("SELECT template_id,effective_from FROM "+T+"stat_template_activations WHERE report_type=? AND effective_from<=? ORDER BY effective_from DESC,seq DESC LIMIT 1",
   type,Date.valueOf(month.withDayOfMonth(1)));
  return r.isEmpty()?null:r.getFirst();
 }
 /** A form with its state, worked out from its activations and the present month in the hospital's time zone. */
 private Map<String,Object> template(UUID id,boolean withLayout){
  Map<String,Object> x=db.one("SELECT "+TEMPLATE+(withLayout?",layout":"")+" FROM "+T+"stat_templates WHERE id=?",id);
  Object layout=x.remove("layout");
  List<Map<String,Object>> activations=db.rows("SELECT id,effective_from,activated_by,activated_at FROM "+T+"stat_template_activations WHERE template_id=? ORDER BY seq",id);
  LocalDate month=LocalDate.ofInstant(db.clock.instant(),db.zone()).withDayOfMonth(1);
  Map<String,Object> force=activations.isEmpty()?null:inForce((String)x.get("reportType"),month);
  String status=activations.isEmpty()?"DRAFT":force!=null&&id.equals(force.get("templateId"))?"ACTIVE":
   activations.stream().anyMatch(v->LocalDate.parse((String)v.get("effectiveFrom")).isAfter(month))?"SCHEDULED":"SUPERSEDED";
  for(Map<String,Object> v:activations)v.put("effectiveFrom",((String)v.get("effectiveFrom")).substring(0,7));
  List<Map<String,Object>> retired=db.rows("SELECT reason,retired_by,retired_at FROM "+T+"stat_template_retirements WHERE template_id=?",id);
  if(!retired.isEmpty()){status="RETIRED";x.put("retirement",retired.getFirst());}
  x.put("status",status);x.put("activations",activations);
  if(withLayout)x.put("layout",layout);
  return x;
 }
 /** Reads "yyyy-MM" or a day, and gives the first day of that month. */
 private static LocalDate monthOf(String p,String code){
  String s=nb(p);
  if(s!=null)try{
   if(s.matches("\\d{4}-\\d{2}"))return YearMonth.parse(s).atDay(1);
   if(s.matches("\\d{4}-\\d{2}-\\d{2}"))return LocalDate.parse(s).withDayOfMonth(1);
  }catch(DateTimeParseException e){/* refused below */}
  throw new Violation(code);
 }
 private static String requiredType(String reportType){
  String t=nb(reportType);
  if(t==null)throw new Violation("invalid_report_type");
  return typeOf(t).key();
 }
 /** The report templates of one report type. */
 public Map<String,Object> listTemplates(Actor a,String reportType){
  a.require(Perm.STAT_READ);
  String type=requiredType(reportType);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=new ArrayList<>();
   for(Map<String,Object> r:db.rows("SELECT id FROM "+T+"stat_templates WHERE report_type=? ORDER BY created_at DESC,id LIMIT ?",type,MAX_LIST))items.add(template((UUID)r.get("id"),false));
   return m("items",items,"total",db.jdbc.queryForObject("SELECT count(*) FROM "+T+"stat_templates WHERE report_type=?",Long.class,type));
  });
 }
 public Map<String,Object> getTemplate(Actor a,UUID id){
  a.require(Perm.STAT_READ);
  return db.scoped(a,()->template(id,true));
 }
 /** The version in force for the period whose first day (or month) is {@code period}, with its layout and the month its activation took effect. */
 public Map<String,Object> activeTemplate(Actor a,String reportType,String period){
  a.require(Perm.STAT_READ);
  String type=requiredType(reportType);LocalDate month=monthOf(period,"invalid_period");
  return db.scoped(a,()->{
   Map<String,Object> force=inForce(type,month);
   if(force==null)throw new Violation("no_active_template");
   Map<String,Object> x=template((UUID)force.get("templateId"),true);
   x.put("effectiveFrom",((String)force.get("effectiveFrom")).substring(0,7));
   return x;
  });
 }
 /** A new version of a form, as a DRAFT. A version is never edited or deleted: a change is another version with another revision. */
 public Reply createTemplate(Actor a,UUID cmd,TemplateRequest r){
  a.require(Perm.STAT_TEMPLATE_MANAGE);
  return db.command(a,cmd,"STAT_TEMPLATE_CREATE",r,()->{
   String type=requiredType(r.reportType());
   String form=r.formName()==null?null:r.formName().strip();
   if(form==null||form.isEmpty()||form.length()>160||form.chars().anyMatch(c->c<32||c==127)||r.revision()==null||!REVISION.matcher(r.revision()).matches())throw new Violation("invalid_template");
   if(!(r.layout() instanceof Map<?,?>))throw new Violation("invalid_template_layout",List.of("layout: must be an object"));
   String text=db.encode(canon(r.layout()));
   int bytes=text.getBytes(StandardCharsets.UTF_8).length;
   if(bytes>MAX_LAYOUT_BYTES)throw new Violation("template_too_large");
   if(text.contains("\\u0000"))throw new Violation("invalid_template_layout",List.of("layout: a text holds a null character"));
   List<String> errors=new ArrayList<>();
   List<Cell> cells=cells(r.layout(),r.revision(),errors);
   if(!errors.isEmpty())throw new Violation("invalid_template_layout",errors.subList(0,Math.min(20,errors.size())));
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,28))::text","stat-template|"+a.cell()+"|"+a.facility()+"|"+type);
   List<Map<String,Object>> existing=db.rows("SELECT id FROM "+T+"stat_templates WHERE report_type=? AND revision=?",type,r.revision());
   if(!existing.isEmpty())throw new Violation("template_exists",List.of(existing.getFirst().get("id").toString()));
   UUID id=UUID.randomUUID();String sha=Db.sha(text);
   long mapped=cells.stream().filter(c->c.dataElement()!=null).count();
   db.jdbc.update("INSERT INTO "+T+"stat_templates(id,cell_id,facility_id,report_type,form_name,revision,template_key,layout,layout_sha256,layout_bytes,cells,mapped_cells,created_by) "+
    "VALUES (?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?)",id,a.cell(),a.facility(),type,form,r.revision(),((Map<?,?>)r.layout()).get("key"),text,sha,bytes,cells.size(),(int)mapped,a.id());
   db.audit(a,cmd,"STAT_TEMPLATE",id,"CREATE",null,"DRAFT",1,m("reportType",type,"revision",r.revision(),"sha256",sha,"cells",cells.size(),"mappedCells",mapped));
   return new Reply(201,template(id,false));
  });
 }
 /** Puts a version in force from a month. Append-only: earlier versions stay readable, and reports keep the version they were prepared with. */
 public Reply activate(Actor a,UUID cmd,UUID id,ActivationRequest r){
  a.require(Perm.STAT_TEMPLATE_MANAGE);
  return db.command(a,cmd,"STAT_TEMPLATE_ACTIVATE|"+id,r,()->{
   LocalDate from=r.effectiveFrom()!=null&&r.effectiveFrom().strip().matches("\\d{4}-\\d{2}")?monthOf(r.effectiveFrom(),"invalid_effective_from"):null;
   if(from==null||from.getYear()<2000||from.getYear()>2100)throw new Violation("invalid_effective_from");
   Map<String,Object> tpl=db.one("SELECT id,report_type FROM "+T+"stat_templates WHERE id=?",id);
   String type=(String)tpl.get("reportType");
   if(!db.rows("SELECT id FROM "+T+"stat_template_retirements WHERE template_id=?",id).isEmpty())throw new Violation("invalid_transition");
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,28))::text","stat-template|"+a.cell()+"|"+a.facility()+"|"+type);
   db.jdbc.update("INSERT INTO "+T+"stat_template_activations(id,cell_id,facility_id,template_id,report_type,effective_from,activated_by) VALUES (?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,type,Date.valueOf(from),a.id());
   long n=db.jdbc.queryForObject("SELECT count(*) FROM "+T+"stat_template_activations WHERE template_id=?",Long.class,id);
   db.audit(a,cmd,"STAT_TEMPLATE",id,"ACTIVATE",null,"ACTIVATED",n+1,m("reportType",type,"effectiveFrom",from.toString().substring(0,7)));
   return new Reply(201,template(id,false));
  });
 }

 /** Retire: the form version is taken out of use with its reason. The version is never changed; the retirement is its own row. */
 public Reply retireTemplate(Actor a,UUID cmd,UUID id,Retirement r){
  a.require(Perm.STAT_TEMPLATE_MANAGE);
  return db.command(a,cmd,"STAT_TEMPLATE_RETIRE|"+id,r,()->{
   String reason=text(r.reason(),500,"invalid_retirement");
   if(reason==null)throw new Violation("reason_required");
   db.one("SELECT id FROM "+T+"stat_templates WHERE id=?",id);
   if(!db.rows("SELECT id FROM "+T+"stat_template_retirements WHERE template_id=?",id).isEmpty())throw new Violation("invalid_transition");
   db.jdbc.update("INSERT INTO "+T+"stat_template_retirements(id,cell_id,facility_id,template_id,reason,retired_by) VALUES (?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,reason,a.id());
   db.audit(a,cmd,"STAT_TEMPLATE",id,"RETIRE",null,"RETIRED",1,m());
   return new Reply(200,template(id,false));
  });
 }

 // ---------------------------------------------------------------- figures of a large report, page by page
 private static final int CONTENT_PAGE=500,MAX_CONTENT_PAGE=2000;
 /**
  * {@code rows} is a slice of {@code content.rows} in the saved order; {@code content} is every other key. Without offset and limit every row is returned.
  * The hash is that of the whole saved content: a reader checks that every page carries the same {@code version}.
  */
 public Map<String,Object> content(Actor a,UUID id,Integer offset,Integer limit){
  a.require(Perm.STAT_READ);
  boolean paged=offset!=null||limit!=null;
  int from=offset==null?0:offset,size=limit==null?CONTENT_PAGE:limit;
  if(paged&&(from<0||size<1||size>MAX_CONTENT_PAGE))throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   Map<String,Object> x=db.one("SELECT id,revision_no,status,version,content_sha256,content FROM "+T+"stat_reports WHERE id=?",id);
   Map<String,Object> rest=new LinkedHashMap<>();List<?> rows=List.of();
   if(x.get("content") instanceof Map<?,?> c){
    boolean listed=c.get("rows") instanceof List<?>;
    if(listed)rows=(List<?>)c.get("rows");
    for(var e:c.entrySet())if(!listed||!"rows".equals(e.getKey()))rest.put(String.valueOf(e.getKey()),e.getValue());
   }
   int total=rows.size(),lim=paged?size:total;
   List<?> page=from>=total?List.of():rows.subList(from,(int)Math.min((long)from+lim,total));
   return m("reportId",id.toString(),"revisionNo",x.get("revisionNo"),"status",x.get("status"),"version",x.get("version"),"contentSha256",x.get("contentSha256"),
    "totalRows",total,"offset",from,"limit",lim,"rows",page,"content",rest);
  });
 }

 // ---------------------------------------------------------------- DHIS2 data value set of a signed report (manual upload)
 private static final Set<String> UNSIGNED=Set.of("DRAFT","READY","RETURNED"),NOT_A_FIGURE=Set.of("MISSING","NOT_APPLICABLE","UNDEFINED","NOT_CAPTURED"),
  OUTCOMES=Set.of("SENT","ACCEPTED","REJECTED","FAILED");
 /** The DHIS2 period of a report period: a day, an ISO week (week-based year, no leading zero), a month, a quarter or a year; null for any other period. */
 static String dhis2Period(LocalDate s,LocalDate e){
  if(s.equals(e))return String.format("%04d%02d%02d",s.getYear(),s.getMonthValue(),s.getDayOfMonth());
  if(s.getDayOfWeek()==DayOfWeek.MONDAY&&e.equals(s.plusDays(6)))return s.get(IsoFields.WEEK_BASED_YEAR)+"W"+s.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
  if(s.getDayOfMonth()==1&&e.equals(s.plusMonths(1).minusDays(1)))return String.format("%04d%02d",s.getYear(),s.getMonthValue());
  if(s.getDayOfMonth()==1&&(s.getMonthValue()-1)%3==0&&e.equals(s.plusMonths(3).minusDays(1)))return s.getYear()+"Q"+((s.getMonthValue()-1)/3+1);
  if(s.getDayOfYear()==1&&e.equals(s.plusYears(1).minusDays(1)))return String.valueOf(s.getYear());
  return null;
 }
 /** An exact decimal text of a saved value, never rounded; null when the value is empty or not a number. */
 private static String decimal(Object v){
  if(v instanceof String s){String t=s.strip();return t.length()<=40&&t.matches("-?\\d+(\\.\\d+)?")?t:null;}
  if(v instanceof Integer||v instanceof Long||v instanceof java.math.BigInteger)return v.toString();
  if(v instanceof BigDecimal b)return b.toPlainString();
  if(v instanceof Double d&&Double.isFinite(d))return BigDecimal.valueOf(d).toPlainString();
  return null;
 }
 /** The saved rows by indicator and breakdown: the web app saves {@code indicatorKey} and {@code dims}; older content {@code indicator} and {@code breakdown}. */
 private Map<String,Object[]> savedFigures(Object content){
  Map<String,Object[]> out=new HashMap<>();
  if(!(content instanceof Map<?,?> c)||!(c.get("rows") instanceof List<?> rows))return out;
  for(Object o:rows){
   if(!(o instanceof Map<?,?> r))continue;
   String indicator=r.get("indicatorKey") instanceof String k&&!k.isBlank()?k:r.get("indicator") instanceof String i?i:null;
   if(indicator==null)continue;
   Object b=r.get("dims") instanceof Map<?,?> d?d:r.get("breakdown") instanceof Map<?,?> bd?bd:Map.of();
   TreeMap<String,String> key=new TreeMap<>();
   for(var e:((Map<?,?>)b).entrySet())if(e.getValue()!=null)key.put(String.valueOf(e.getKey()),String.valueOf(e.getValue()));
   out.putIfAbsent(indicator+"\u0000"+db.encode(key),new Object[]{r.get("status"),r.get("value")});
  }
  return out;
 }
 private record Payload(Map<String,Object> view,String sha,int sent){}
 /** The setting that names the DHIS2 data set of each type of report. A type that is not here is never sent. */
 private static final Map<String,String> DATA_SETS=Map.of("RMA_MONTHLY","stat_dhis2_dataset_rma","MAPE_WEEKLY","stat_dhis2_dataset_mape",
  "QUARTERLY","stat_dhis2_dataset_quarterly","ANNUAL","stat_dhis2_dataset_annual");
 /** Builds the data value set from the saved figures and the cell mappings of the report's own template. Nothing missing is ever sent as zero. */
 private Payload payload(Map<String,Object> x){
  String status=(String)x.get("status"),type=(String)x.get("reportType");
  if(UNSIGNED.contains(status))throw new Violation("report_not_signed",List.of("The report is not signed: only a signed report is sent to DHIS2."));
  if(!(x.get("templateId") instanceof UUID templateId))
   throw new Violation("dhis2_template_missing",List.of("The report was prepared without an assigned form, so none of its cells carries a DHIS2 element."));
  Map<String,Object> settings=FacilitySettings.current(db);
  String orgUnit=FacilitySettings.text(settings,"stat_dhis2_org_unit");
  if(orgUnit==null)throw new Violation("dhis2_org_unit_missing",List.of("The DHIS2 organisation unit of the facility is not set in the hospital settings."));
  String setKey=DATA_SETS.get(type),dataSet=setKey==null?null:FacilitySettings.text(settings,setKey);
  if(dataSet==null)throw new Violation("dhis2_data_set_missing",List.of("RMA_MONTHLY".equals(type)?"The DHIS2 data set of the monthly activity report is not set in the hospital settings."
   :"No DHIS2 data set is set for this type of report."));
  String period=dhis2Period(LocalDate.parse((String)x.get("periodStart")),LocalDate.parse((String)x.get("periodEnd")));
  if(period==null)throw new Violation("dhis2_period_unsupported",List.of("The period of the report is not a day, an ISO week, a month, a quarter or a year."));
  Map<String,Object> tpl=db.one("SELECT revision,layout FROM "+T+"stat_templates WHERE id=?",templateId);
  Map<String,Object[]> figures=savedFigures(x.get("content"));
  List<Map<String,Object>> values=new ArrayList<>(),unmapped=new ArrayList<>(),omitted=new ArrayList<>();
  for(Cell c:cells(tpl.get("layout"),(String)tpl.get("revision"),new ArrayList<>())){
   if(c.dataElement()==null){unmapped.add(m("sectionId",c.section(),"rowId",c.row(),"columnId",c.column()));continue;}
   String reason=null,value=null;
   if(!c.sourced())reason="NO_SOURCE";
   else{
    Object[] f=figures.get(c.indicator()+"\u0000"+db.encode(new TreeMap<>(c.breakdown())));
    if(f==null)reason="NO_FIGURE";
    else{
     String st=f[0] instanceof String z&&!z.isBlank()?z:"OBSERVED";
     if(!"OBSERVED".equals(st))reason=NOT_A_FIGURE.contains(st)?st:"NOT_CAPTURED";
     else if((value=decimal(f[1]))==null)reason="NOT_A_NUMBER";
    }
   }
   if(reason!=null){
    omitted.add(m("sectionId",c.section(),"rowId",c.row(),"columnId",c.column(),"dataElement",c.dataElement(),"categoryOptionCombo",c.categoryOptionCombo(),"reason",reason));
    continue;
   }
   Map<String,Object> dv=new LinkedHashMap<>();
   dv.put("dataElement",c.dataElement());if(c.categoryOptionCombo()!=null)dv.put("categoryOptionCombo",c.categoryOptionCombo());dv.put("value",value);
   values.add(dv);
  }
  String completeDate=LocalDate.ofInstant(Instant.parse((String)x.get("approvedAt")),db.zone()).toString();
  Map<String,Object> set=m("dataSet",dataSet,"completeDate",completeDate,"period",period,"orgUnit",orgUnit,"dataValues",values);
  String sha=Db.sha(db.encode(canon(set)));
  return new Payload(m("reportId",x.get("id").toString(),"reportType",type,"revisionNo",x.get("revisionNo"),"status",status,"contentSha256",x.get("contentSha256"),
   "templateId",templateId.toString(),"templateRevision",tpl.get("revision"),"dataValueSet",set,"payloadSha256",sha,"sent",values.size(),"unmapped",unmapped,"omitted",omitted),sha,values.size());
 }
 /** The report as it would be sent to DHIS2. Nothing is sent here. */
 public Map<String,Object> dhis2(Actor a,UUID id){
  a.require(Perm.STAT_READ);
  return db.scoped(a,()->payload(db.one("SELECT "+COLS+",content FROM "+T+"stat_reports WHERE id=?",id)).view());
 }

 // ---------------------------------------------------------------- transmissions: append-only events about one payload
 private static final String TRANSMISSION="id,report_id,attempt_id,seq,revision_no,payload_sha256,channel,status,data_values,response_summary,imported,updated,ignored,deleted,actor_id,occurred_at";
 /** One attempt to send, put together from its events: who began it and how it stands now. */
 private static Map<String,Object> transmissionOf(List<Map<String,Object>> events){
  Map<String,Object> first=events.getFirst(),last=events.getLast();
  List<Map<String,Object>> list=new ArrayList<>();
  for(Map<String,Object> e:events)list.add(m("status",e.get("status"),"responseSummary",e.get("responseSummary"),"imported",e.get("imported"),"updated",e.get("updated"),
   "ignored",e.get("ignored"),"deleted",e.get("deleted"),"actorId",e.get("actorId"),"occurredAt",e.get("occurredAt")));
  return m("id",first.get("id"),"reportId",first.get("reportId"),"revisionNo",first.get("revisionNo"),"payloadSha256",first.get("payloadSha256"),"channel",first.get("channel"),
   "status",last.get("status"),"dataValues",first.get("dataValues"),"responseSummary",last.get("responseSummary"),"imported",last.get("imported"),"updated",last.get("updated"),
   "ignored",last.get("ignored"),"deleted",last.get("deleted"),"createdBy",first.get("actorId"),"createdAt",first.get("occurredAt"),"updatedAt",last.get("occurredAt"),"events",list);
 }
 private List<Map<String,Object>> events(UUID report,UUID attempt){
  return db.rows("SELECT "+TRANSMISSION+" FROM "+T+"stat_report_transmissions WHERE report_id=? AND attempt_id=? ORDER BY seq",report,attempt);
 }
 /**
  * Records that the submitter took this exact payload to upload in DHIS2 (channel MANUAL_UPLOAD, status QUEUED). This service has no governed outbound
  * channel to DHIS2, so nothing is sent from here and no DHIS2 credential is held. The status of the report does not change.
  */
 public Reply transmit(Actor a,UUID cmd,UUID id,TransmissionRequest r){
  a.require(Perm.STAT_SUBMIT);
  return db.command(a,cmd,"STAT_TRANSMISSION|"+id,r,()->{
   if(r.payloadSha256()==null||!r.payloadSha256().matches("[0-9a-f]{64}"))throw new Violation("invalid_transmission");
   List<Map<String,Object>> found=db.rows("SELECT "+COLS+",content FROM "+T+"stat_reports WHERE id=? FOR UPDATE",id);
   if(found.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=found.getFirst();
   if("SUPERSEDED".equals(x.get("status")))throw new Violation("report_superseded",List.of("A newer signed revision replaced this report: send that one instead."));
   Payload p=payload(x);
   if(!p.sha().equals(r.payloadSha256()))throw new Violation("payload_changed",List.of(p.sha()));
   if(p.sent()==0)throw new Violation("nothing_to_send",List.of("No cell of the form has both a DHIS2 element and a figure."));
   UUID tid=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+T+"stat_report_transmissions(id,cell_id,facility_id,report_id,attempt_id,seq,revision_no,payload_sha256,channel,status,data_values,actor_id,occurred_at) "+
    "VALUES (?,?,?,?,?,1,?,?,'MANUAL_UPLOAD','QUEUED',?,?,?)",tid,a.cell(),a.facility(),id,tid,x.get("revisionNo"),p.sha(),p.sent(),a.id(),Timestamp.from(db.clock.instant()));
   db.audit(a,cmd,"STAT_TRANSMISSION",tid,"QUEUE",null,"QUEUED",1,m("reportId",id.toString(),"revisionNo",x.get("revisionNo"),"payloadSha256",p.sha(),"dataValues",p.sent(),"channel","MANUAL_UPLOAD"));
   return new Reply(201,transmissionOf(events(id,tid)));
  });
 }
 private static Integer importCount(Object o){
  if(o==null)return null;
  if(!(o instanceof Integer||o instanceof Long)||((Number)o).longValue()<0||((Number)o).longValue()>1_000_000)throw new Violation("invalid_outcome");
  return ((Number)o).intValue();
 }
 /** What happened to a queued payload. QUEUED may become any outcome, SENT a final one; ACCEPTED, REJECTED and FAILED are final. Each outcome is a new event. */
 public Reply outcome(Actor a,UUID cmd,UUID id,UUID tid,OutcomeRequest r){
  a.require(Perm.STAT_SUBMIT);
  return db.command(a,cmd,"STAT_TRANSMISSION_OUTCOME|"+tid,r,()->{
   String to=r.status();
   if(to==null||!OUTCOMES.contains(to))throw new Violation("invalid_outcome");
   String summary=text(r.responseSummary(),1000,"invalid_outcome");
   if(summary==null&&("REJECTED".equals(to)||"FAILED".equals(to)))throw new Violation("invalid_outcome");
   Integer imported=importCount(r.imported()),updated=importCount(r.updated()),ignored=importCount(r.ignored()),deleted=importCount(r.deleted());
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,28))::text","stat-transmission|"+a.cell()+"|"+a.facility()+"|"+tid);
   List<Map<String,Object>> events=events(id,tid);
   if(events.isEmpty())throw new Violation("not_found");
   Map<String,Object> last=events.getLast();String from=(String)last.get("status");
   if(!("QUEUED".equals(from)||("SENT".equals(from)&&!"SENT".equals(to))))throw new Violation("invalid_transition");
   int seq=((Number)last.get("seq")).intValue()+1;
   db.jdbc.update("INSERT INTO "+T+"stat_report_transmissions(id,cell_id,facility_id,report_id,attempt_id,seq,revision_no,payload_sha256,channel,status,data_values,response_summary,imported,updated,ignored,deleted,actor_id,occurred_at) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,tid,seq,last.get("revisionNo"),last.get("payloadSha256"),last.get("channel"),to,last.get("dataValues"),
    summary,imported,updated,ignored,deleted,a.id(),Timestamp.from(db.clock.instant()));
   db.audit(a,cmd,"STAT_TRANSMISSION",tid,"OUTCOME",from,to,seq,m("reportId",id.toString(),"revisionNo",last.get("revisionNo")));
   return new Reply(200,transmissionOf(events(id,tid)));
  });
 }
 /** The attempts to send a report, newest first. */
 public Map<String,Object> listTransmissions(Actor a,UUID id){
  a.require(Perm.STAT_READ);
  return db.scoped(a,()->{
   db.one("SELECT id FROM "+T+"stat_reports WHERE id=?",id);
   Map<Object,List<Map<String,Object>>> attempts=new LinkedHashMap<>();
   for(Map<String,Object> e:db.rows("SELECT "+TRANSMISSION+" FROM "+T+"stat_report_transmissions WHERE report_id=? ORDER BY ord",id))
    attempts.computeIfAbsent(e.get("attemptId"),k->new ArrayList<>()).add(e);
   List<Map<String,Object>> items=new ArrayList<>();
   for(List<Map<String,Object>> events:attempts.values())items.add(transmissionOf(events));
   Collections.reverse(items);
   return m("items",items.size()>200?items.subList(0,200):items,"total",items.size());
  });
 }
}
