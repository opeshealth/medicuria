package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * The drawn steps on MAL programme records that another aggregate of this service already holds (care links of MAL-F-P03/P04/P07/P08 and the
 * antenatal, vaccination and campaign interventions), and "Correct with a reason" on signed records. The source record is never changed: the drawn
 * workflow state is one row of programme_signoffs (V100), made by the first step. Only the drawn transitions are taken (the database refuses any
 * other), a second-person step needs the approve permission and another person than the maker and the source author unless the hospital set
 * register_single_person_verify (stamped on the row), every step writes its audit and outbox event in the same transaction and a row of
 * programme_register_steps. Corrections are append-only notes (programme_corrections) and never edit the record.
 */
@Service
public class DrawnSteps {
 static final String S="medicuria_programmes.";
 record Step(String id,Set<String> from,String to,boolean reason,boolean second){}
 /**
  * Where a drawn screen's records live: the source table, the filter that makes a row one of this screen's records (with its arguments), the column
  * naming the person who made the source record, the column it is listed by, and the drawn start state.
  */
 /** Source tables whose rows never change (forbid_mutation trigger), read without a row lock. */
 static final Set<String> APPEND_ONLY_SOURCES=Set.of("uhc_adapter_calls");
 record Source(String screen,String table,String filter,List<Object> args,String authorColumn,String orderColumn,String start,Map<String,Step> steps){}
 private static Map<String,Step> steps(Step... s){Map<String,Step> o=new LinkedHashMap<>();for(Step x:s)o.put(x.id(),x);return Map.copyOf(o);}
 private static Step st(String id,String from,String to,boolean reason,boolean second){return new Step(id,Set.of(from.split(",")),to,reason,second);}
 private static Source src(String screen,String table,String filter,Object arg,Step... s){return new Source(screen,table,filter,List.of(arg),"created_by","created_at","NEW",steps(s));}

 static final String INTERVENTIONS="interventions",LINKS="care_links",CASES="sur_cases";
 static final String OPEN_CASE="state NOT IN('discarded','retracted') AND ?::text IS NOT NULL";
 /** A malaria-programme case: its condition is an active condition of the MAL programme (as sur/cases?programme=MAL lists them). */
 static final String MAL_CASE="state NOT IN('discarded','retracted') AND condition_code IN(SELECT code FROM medicuria_programmes.sur_conditions WHERE status='ACTIVE' AND ?=ANY(programmes))";
 /** Verified and ready to send (the stored name is older than the rule). Nothing leaves by itself: SENT needs a person's own words (SentByHand). */
 static final String HELD="PENDING_OWNER_APPROVAL";
 /** Source with no person who made it (a message received from outside): the nil id, never a staff member, so any second person qualifies. */
 static final String NIL_AUTHOR="coalesce(decided_by,'00000000-0000-0000-0000-000000000000'::uuid)";
 static final String MAL_ROSTER="EXISTS(SELECT 1 FROM medicuria_programmes.sur_conditions d WHERE d.status='ACTIVE' AND d.code=ANY(conditions) AND ?=ANY(d.programmes))";
 /** The drawn steps per screen, as in lib/programmes/drawn/spec.generated.ts. Ids are the drawing's step ids. */
 static final Map<String,Source> SOURCES=Map.ofEntries(
  Map.entry("pregnancy",src("pregnancy",INTERVENTIONS,"kind=? AND status='RECORDED'","ANTENATAL",st("a0","NEW","DONE",false,false))),
  Map.entry("vaccine",src("vaccine",INTERVENTIONS,"kind=? AND status='RECORDED'","VACCINATION",st("a0","NEW","DONE",false,false))),
  Map.entry("delivery",src("delivery",INTERVENTIONS,"kind=? AND status='RECORDED'","CAMPAIGN",st("a0","NEW","PENDING",true,false),st("a1","PENDING","DONE",false,true))),
  Map.entry("plan",src("plan",LINKS,"page_id=? AND status='ACTIVE'","MAL-F-P07",st("a0","NEW","DONE",false,false))),
  Map.entry("severe",src("severe",LINKS,"page_id=? AND status='ACTIVE'","MAL-F-P08",st("a0","NEW","DONE",false,false))),
  Map.entry("mtest",src("mtest",LINKS,"page_id=? AND status='ACTIVE'","MAL-F-P03",st("a0","NEW","PENDING",true,false),st("a1","PENDING","DONE",false,true))),
  Map.entry("labreview",src("labreview",LINKS,"page_id=? AND status='ACTIVE'","MAL-F-P04",st("a0","NEW","DONE",false,false),st("a1","NEW","REJECTED",true,false))),
  // Surveillance cases: the classification review, the closure of a programme episode and of a case on the list. The case itself (state,
  // classification, notification) keeps its own commands (sur/cases/{id}/revision and /notification).
  Map.entry("classify",src("classify",CASES,MAL_CASE,"MAL",st("a0","NEW","PENDING",false,false),st("a1","PENDING","OK",false,true),st("a2","PENDING","NEW",true,false))),
  Map.entry("mcase",new Source("mcase",CASES,MAL_CASE,List.of("MAL"),"created_by","created_at","OPEN",steps(st("a0","OPEN","CLOSED",true,false)))),
  Map.entry("caselist",new Source("caselist",CASES,OPEN_CASE,List.of("cases"),"created_by","created_at","OPEN",steps(st("a1","OPEN","CLOSED",true,false)))),
  // UHC: a contribution renewal recorded against the approved contribution request, and the confirmation of a stored eligibility answer.
  Map.entry("renew",src("renew","applications","kind=?","CONTRIBUTION",st("a0","ALERT,NEW","DONE",true,false))),
  Map.entry("check",new Source("check","uhc_adapter_calls","kind=?",List.of("ELIGIBILITY"),"actor_id","recorded_at","NEW",steps(st("a0","NEW","DONE",false,false)))),
  // V102 (parity 2026-12-19). Health ID requests: "Link to the record" / "No match" confirm or refuse the request on the lookup list; the request and the
  // Health ID OHN issued are never changed here (Medicuria never makes a Health ID).
  Map.entry("lookup",new Source("lookup","health_id_requests","?::text IS NOT NULL",List.of("lookup"),"requested_by","created_at","NEW",steps(st("a0","NEW","DONE",false,false),st("a1","NEW","REJECTED",true,false)))),
  // UHC enrolment and subsidy applications: the drawn tracking of the request; the application keeps its own review and decision commands.
  Map.entry("enrol",src("enrol","applications","kind=?","ENROLMENT",st("a0","NEW","SENT",false,false),st("a1","SENT","OK",true,false),st("a2","SENT","REJECTED",true,false))),
  Map.entry("support",new Source("support","applications","kind=?",List.of("SUBSIDY"),"created_by","created_at","PENDING",steps(st("a0","PENDING","OK",false,true),st("a1","PENDING","REJECTED",true,false)))),
  // Exchange: reconciliation runs (explain a difference, close) and district decisions received (acknowledge, applied).
  Map.entry("recon",new Source("recon","reconciliation_runs","?::text IS NOT NULL",List.of("recon"),"created_by","created_at","OPEN",steps(st("a0","OPEN","OPEN",true,false),st("a1","OPEN","CLOSED",false,false)))),
  Map.entry("decisions",new Source("decisions","inbox_messages","?::text IS NOT NULL",List.of("decisions"),NIL_AUTHOR,"received_at","NEW",steps(st("a0","NEW","PROGRESS",false,false),st("a1","PROGRESS","DONE",true,false)))),
  // Reports to an outside body (district IDSR, malaria monthly report, case notification, expenditure report). Nothing is transmitted: the second
  // person makes the report ready to send, and "sent" is written by the person who knows who took it, when and by which way.
  Map.entry("idsr",outside("idsr","sur_report_roster","?::text IS NOT NULL","idsr",st("a4","ALERT","PENDING",true,false))),
  Map.entry("mreport",outside("mreport","sur_report_roster",MAL_ROSTER,"MAL")),
  Map.entry("notify",outside("notify",CASES,OPEN_CASE,"notify")),
  Map.entry("expend",new Source("expend","financial_closes","?::text IS NOT NULL",List.of("expend"),"proposed_by","created_at","NEW",outsideSteps())));
 private static Map<String,Step> outsideSteps(Step... extra){
  List<Step> l=new ArrayList<>(List.of(st("a0","NEW","PENDING",false,false),st("a1","PENDING",HELD,false,true),st(SentByHand.STEP,HELD,"SENT",false,false),st("a2","SENT","DONE",true,false),st("a3","SENT","NEW",true,false)));
  l.addAll(List.of(extra));return steps(l.toArray(Step[]::new));
 }
 private static Source outside(String screen,String table,String filter,Object arg,Step... extra){return new Source(screen,table,filter,List.of(arg),"created_by","created_at","NEW",outsideSteps(extra));}
 /** Screens with "Correct with a reason": the table holding the signed record and the state in which a correction is allowed. */
 record Correctable(String table,String signedWhen){}
 static final Map<String,Correctable> CORRECTABLE=Map.of(
  "caselist",new Correctable("sur_cases","state NOT IN('discarded','retracted')"),
  "fever",new Correctable("sur_fever_screens","status='DONE'"),
  "events",new Correctable("sur_community_visits","status='DONE'"),
  "outcome",new Correctable("episode_outcomes","status='REVIEWED'"),
  "outcomes",new Correctable("episode_outcomes","status='REVIEWED'"),
  "plan",new Correctable(null,null),"pregnancy",new Correctable(null,null),"vaccine",new Correctable(null,null));

 /** sentBy, sentOn (yyyy-mm-dd) and sentWay belong to the step "sent" only. */
 public record DrawnStep(Long expectedVersion,String reason,String sentBy,String sentOn,String sentWay,String condition){
  DrawnStep(Long expectedVersion,String reason){this(expectedVersion,reason,null,null,null,null);}
  DrawnStep(Long expectedVersion,String reason,String sentBy,String sentOn,String sentWay){this(expectedVersion,reason,sentBy,sentOn,sentWay,null);}
 }
 public record Correction(String reason){}

 private final Db db;
 public DrawnSteps(Db db){this.db=db;}
 static final Set<String> COVERAGE=Set.of("renew","check","enrol","support");
 /** Screens outside surveillance and coverage: read, command and approve permissions of the owning area. */
 static final Map<String,String[]> AREA_PERMS=Map.of(
  "lookup",new String[]{Perm.IDENTITY_READ,Perm.IDENTITY_COMMAND,Perm.IDENTITY_APPROVE},
  "recon",new String[]{Perm.RECONCILIATION_READ,Perm.RECONCILIATION_COMMAND,Perm.RECONCILIATION_APPROVE},
  "decisions",new String[]{Perm.INBOX_READ,Perm.EXCEPTIONS_COMMAND,Perm.EXCEPTIONS_APPROVE},
  "expend",new String[]{Perm.FINANCE_READ,Perm.FINANCE_COMMAND,Perm.FINANCE_APPROVE});
 static String readPerm(String screen){var p=AREA_PERMS.get(screen);return p!=null?p[0]:COVERAGE.contains(screen)?Perm.COVERAGE_READ:Perm.SURVEILLANCE_READ;}
 static String commandPerm(String screen){var p=AREA_PERMS.get(screen);return p!=null?p[1]:COVERAGE.contains(screen)?Perm.COVERAGE_COMMAND:Perm.SURVEILLANCE_COMMAND;}
 static String approvePerm(String screen){var p=AREA_PERMS.get(screen);return p!=null?p[2]:COVERAGE.contains(screen)?Perm.COVERAGE_APPROVE:Perm.SURVEILLANCE_APPROVE;}
 static Source source(String screen){Source s=SOURCES.get(screen);if(s==null)throw new Violation("not_found");return s;}

 /** The screen's source records with their drawn state: NEW and version 0 until the first step is taken. */
 public Map<String,Object> list(Actor a,String screen,int page,int size){
  Source s=source(screen);a.require(readPerm(screen)); // Perm.SURVEILLANCE_READ or Perm.COVERAGE_READ, by screen
  if(page<0||page>10000||size<1||size>100)throw new Violation("invalid_field",List.of("page"));
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();args.add(screen);args.addAll(s.args());args.add(size);args.add((long)page*size);
   var rows=db.rows("SELECT r.*,coalesce(o.status,?) AS drawn_status,coalesce(o.version,0) AS drawn_version,o.last_step AS drawn_last_step,o.last_by AS drawn_last_by,o.sent_by AS drawn_sent_by,o.sent_on AS drawn_sent_on,o.sent_way AS drawn_sent_way,o.verified_by AS drawn_verified_by "+
    "FROM (SELECT * FROM "+S+s.table()+" WHERE "+s.filter()+") r LEFT JOIN "+S+"programme_signoffs o ON o.screen=? AND o.record_id=r.id ORDER BY r."+s.orderColumn()+" DESC,r.id LIMIT ? OFFSET ?",
    prepend(s.start(),args));
   // Report roster pages show the latest revision (total, zero attestation) as sur/reports does.
   if("sur_report_roster".equals(s.table()))for(var r:rows)r.put("revisions",db.rows("SELECT * FROM "+S+"sur_report_revisions WHERE roster_id=? ORDER BY revision DESC",r.get("id")));
   // IDSR: a report past its due time with no submitted revision starts in Alert (drawn "Missing: send now").
   if("idsr".equals(screen))for(var r:rows)if(((Number)r.get("drawnVersion")).longValue()==0L&&missing(UUID.fromString(String.valueOf(r.get("id")))))r.put("drawnStatus","ALERT");
   long total=db.jdbc.queryForObject("SELECT count(*) FROM "+S+s.table()+" WHERE "+s.filter(),Long.class,s.args().toArray());
   return db.pageOf(rows,page,size,total);
  });
 }

 /** The start state first, then the filter arguments, then the screen of the join and the page: the order of the placeholders above. */
 private static Object[] prepend(String start,List<Object> args){
  // args = [screen, filter args..., size, offset]; the SQL order is start, filter args, screen, size, offset.
  List<Object> out=new ArrayList<>();out.add(start);out.addAll(args.subList(1,args.size()-2));out.add(args.get(0));out.addAll(args.subList(args.size()-2,args.size()));
  return out.toArray();
 }

 /** Takes one step of a programme record. A second-person step needs the approval right. The record itself is not changed: the step is kept beside it. */
 public Reply step(Actor a,UUID cmd,String screen,UUID id,String stepId,DrawnStep q){
  Source s=source(screen);Step st=s.steps().get(stepId);
  if(st==null)throw new Violation("not_found");
  a.require(st.second()?approvePerm(screen):commandPerm(screen)); // Perm.SURVEILLANCE_COMMAND, Perm.COVERAGE_COMMAND; second person: Perm.SURVEILLANCE_APPROVE, Perm.COVERAGE_APPROVE
  if(q==null)throw new Violation("invalid_field",List.of("expectedVersion"));
  String why=st.reason()?reason(q.reason()):q.reason()==null||q.reason().isBlank()?null:reason(q.reason());
  SentByHand sent=SentByHand.of(stepId,q.sentBy(),q.sentOn(),q.sentWay());
  return db.command(a,cmd,"DRAWN_STEP|"+screen+"|"+id+"|"+stepId,q,()->{
   List<Object> sa=new ArrayList<>();sa.add(id);sa.addAll(s.args());
   // An append-only source (UPDATE and DELETE refused by its trigger, V011) cannot change, so it is not locked: the runtime role holds
   // no UPDATE on it, and FOR SHARE would need one.
   String lock=APPEND_ONLY_SOURCES.contains(s.table())?"":" FOR SHARE";
   var src=db.rows("SELECT id,"+s.authorColumn()+" AS source_author FROM "+S+s.table()+" WHERE id=? AND "+s.filter()+lock,sa.toArray());
   if(src.isEmpty())throw new Violation("not_found");
   UUID author=UUID.fromString(String.valueOf(src.getFirst().get("sourceAuthor")));
   var cur=db.rows("SELECT * FROM "+S+"programme_signoffs WHERE screen=? AND record_id=? FOR UPDATE",screen,id);
   long version=cur.isEmpty()?0L:((Number)cur.getFirst().get("version")).longValue();
   if(q.expectedVersion()==null||q.expectedVersion()!=version)throw new Violation("stale_version");
   String start="idsr".equals(screen)&&missing(id)?"ALERT":s.start();
   String from=cur.isEmpty()?start:(String)cur.getFirst().get("status");
   if(!st.from().contains(from))throw new Violation("invalid_transition");
   UUID signoff;
   if(cur.isEmpty()){
    if(st.second())throw new Violation("invalid_transition");
    boolean single=FacilitySettings.current(db).getOrDefault("register_single_person_verify",0L)==1L;
    signoff=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"programme_signoffs(id,cell_id,facility_id,screen,record_id,source_author,status,start_status,single_person_allowed,maker_by,last_step,last_reason,last_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
     signoff,a.cell(),a.facility(),screen,id,author,st.to(),start,single,a.id(),stepId,why,a.id());
   }else{
    var row=cur.getFirst();signoff=UUID.fromString(String.valueOf(row.get("id")));
    boolean single=Boolean.TRUE.equals(row.get("singlePersonAllowed"));
    if(st.second()&&!single&&(a.id().toString().equals(String.valueOf(row.get("makerBy")))||a.id().equals(author)))throw new Violation("second_person_required");
    db.jdbc.update("UPDATE "+S+"programme_signoffs SET status=?,verified_by=COALESCE(?,verified_by),last_step=?,last_reason=?,last_by=?,last_at=clock_timestamp(),version=version+1"+SentByHand.COLUMNS+" WHERE id=?",
     args(Arrays.asList(st.to(),st.second()?a.id():null,stepId,why,a.id()),SentByHand.columns(sent,st.to()),signoff));
   }
   db.jdbc.update("INSERT INTO "+S+"programme_register_steps(id,cell_id,facility_id,register,record_id,step,from_status,to_status,reason,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),screen,id,stepId,from,st.to(),why,a.id(),cmd);
   db.audit(a,cmd,"DRAWN_SIGNOFF",id,"STEP_"+stepId.toUpperCase(Locale.ROOT),from,st.to(),version+1,SentByHand.details(sent,m("screen",screen)));
   var out=db.one("SELECT * FROM "+S+"programme_signoffs WHERE id=?",signoff);
   if("labreview".equals(screen)&&"a0".equals(stepId))out.put("caseId",labCase(a,cmd,id,q.condition(),why).toString());
   return new Reply(200,out);
  });
 }

 /** "Review and notify" on a laboratory result: the case the result already belongs to, or the one made for it now, in the same transaction. */
 private UUID labCase(Actor a,UUID cmd,UUID link,String condition,String why){
  var l=db.one("SELECT case_id,patient_ref,created_at FROM "+S+LINKS+" WHERE id=?",link);
  if(l.get("caseId")!=null)return (UUID)l.get("caseId");
  return new Surveillance(db,null,"").caseFrom(a,cmd,"LAB_REVIEW:"+link,condition,(UUID)l.get("patientRef"),java.time.Instant.parse(String.valueOf(l.get("createdAt"))),
   why==null?"Case made from the laboratory review":why);
 }

 /** The arguments of an update in order: the step's own, the three sent facts, then the row. */
 static Object[] args(List<Object> step,List<Object> sent,UUID row){var l=new ArrayList<>(step);l.addAll(sent);l.add(row);return l.toArray();}

 /** A roster report past its due time with no submitted revision (the database checks the same in the transition trigger, V103). */
 private boolean missing(UUID roster){
  return !db.rows("SELECT 1 FROM "+S+"sur_report_roster r WHERE r.id=? AND r.due_at<clock_timestamp() AND NOT EXISTS(SELECT 1 FROM "+S+"sur_report_revisions v WHERE v.roster_id=r.id AND v.status='SUBMITTED')",roster).isEmpty();
 }

 /** "Correct with a reason" on a signed record: an append-only note, a step row (DONE to DONE) and its audit and outbox event. */
 public Reply correct(Actor a,UUID cmd,String screen,UUID id,Correction q){
  Correctable c=CORRECTABLE.get(screen);
  if(c==null)throw new Violation("not_found");
  a.require(Perm.SURVEILLANCE_COMMAND);
  String why=reason(q==null?null:q.reason());
  return db.command(a,cmd,"DRAWN_CORRECT|"+screen+"|"+id,q,()->{
   boolean signed=c.table()==null
    ?!db.rows("SELECT id FROM "+S+"programme_signoffs WHERE screen=? AND record_id=? AND status='DONE'",screen,id).isEmpty()
    :!db.rows("SELECT id FROM "+S+c.table()+" WHERE id=? AND "+c.signedWhen(),id).isEmpty();
   if(!signed){
    boolean exists=c.table()==null?SOURCES.containsKey(screen)&&!db.rows("SELECT id FROM "+S+source(screen).table()+" WHERE id=?",id).isEmpty()
     :!db.rows("SELECT id FROM "+S+c.table()+" WHERE id=?",id).isEmpty();
    throw new Violation(exists?"invalid_transition":"not_found");
   }
   UUID cid=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"programme_corrections(id,cell_id,facility_id,screen,record_id,reason,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",cid,a.cell(),a.facility(),screen,id,why,a.id(),cmd);
   db.jdbc.update("INSERT INTO "+S+"programme_register_steps(id,cell_id,facility_id,register,record_id,step,from_status,to_status,reason,actor_id,command_id) VALUES(?,?,?,?,?,'correct','DONE','DONE',?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),screen,id,why,a.id(),cmd);
   long n=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"programme_corrections WHERE screen=? AND record_id=?",Long.class,screen,id);
   db.audit(a,cmd,"DRAWN_CORRECTION",id,"CORRECTED","DONE","DONE",n,m("screen",screen,"correctionId",cid.toString()));
   return new Reply(201,db.one("SELECT * FROM "+S+"programme_corrections WHERE id=?",cid));
  });
 }

 /** The step and correction history of one record of a screen. */
 public Map<String,Object> history(Actor a,String screen,UUID id){
  if(!SOURCES.containsKey(screen)&&!CORRECTABLE.containsKey(screen))throw new Violation("not_found");
  a.require(readPerm(screen)); // Perm.SURVEILLANCE_READ or Perm.COVERAGE_READ, by screen
  return db.scoped(a,()->m("steps",db.rows("SELECT step,from_status,to_status,reason,actor_id,recorded_at FROM "+S+"programme_register_steps WHERE register=? AND record_id=? ORDER BY recorded_at,id",screen,id),
   "corrections",db.rows("SELECT id,reason,actor_id,recorded_at FROM "+S+"programme_corrections WHERE screen=? AND record_id=? ORDER BY recorded_at,id",screen,id)));
 }
}
