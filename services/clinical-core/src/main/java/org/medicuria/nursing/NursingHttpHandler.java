package org.medicuria.nursing;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.nursing.NursingDb.Coding;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 nursing HTTP adapter - GATED BUILD (Issue #71), DISABLED BY DEFAULT. Every request, on every path and method, is refused with
 * 503 module_not_authorized unless MEDICURIA_M10_ENABLED=true AND a well-formed MEDICURIA_M10_AUTHORIZATION_REF are configured (NursingModuleGate).
 * Scope (tenant, facility, actor, capabilities) comes only from the verified bearer; bodies are closed JSON; no scope header or field is read.
 * All routes live under /api/v1/clinical/nursing (see contracts/openapi/medicuria-m10-nursing-v1.json).
 */
public final class NursingHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 @FunctionalInterface public interface ScopedShifts { ShiftAuthority forActor(TrustedAccessContext caller); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String B="/api/v1/clinical/nursing";
 private record Route(String method,Pattern pattern,String kind){}
 private static Route r(String method,String path,String kind){return new Route(method,Pattern.compile("^"+B+path+"$"),kind);}
 private static final List<Route> ROUTES=List.of(
  r("GET","/policies","policy.list"),r("POST","/policies","policy.propose"),
  r("POST","/policies/("+U+")/review","policy.review"),r("POST","/policies/("+U+")/retire","policy.retire"),
  r("GET","/encounters/("+U+")/care-plans","plan.list"),r("POST","/encounters/("+U+")/care-plans","plan.create"),
  r("GET","/care-plans-to-review","plan.reviewQueue"),r("GET","/care-plan-counts","plan.counts"),r("GET","/care-plans/("+U+")","plan.get"),r("POST","/care-plans/("+U+")/draft-revision","plan.draft"),r("POST","/care-plans/("+U+")/publish","plan.publish"),
  r("POST","/care-plans/("+U+")/revisions","plan.revise"),r("POST","/care-plans/("+U+")/revisions/([1-9][0-9]{0,5})/decision","plan.decide"),r("POST","/care-plans/("+U+")/close","plan.close"),
  r("GET","/wards/("+U+")/tasks","task.ward"),r("GET","/encounters/("+U+")/tasks","task.encounter"),r("GET","/my-tasks","task.mine"),r("GET","/tasks-to-verify","task.verifyList"),
  r("GET","/tasks-assigned-by-me","task.assignedByMe"),r("GET","/tasks-created-by-me","task.createdByMe"),r("GET","/desk-tasks","task.desk"),r("GET","/my-completed-tasks","task.completedByMe"),r("POST","/wards/("+U+")/tasks","task.createWard"),r("POST","/tasks/("+U+")/accept","task.accept"),
  r("POST","/encounters/("+U+")/tasks","task.create"),r("GET","/tasks/("+U+")","task.get"),r("POST","/tasks/escalation-sweep","task.sweep"),
  r("POST","/tasks/("+U+")/assign","task.assign"),r("POST","/tasks/("+U+")/perform","task.perform"),r("POST","/tasks/("+U+")/not-done","task.notDone"),
  r("POST","/tasks/("+U+")/verify","task.verify"),r("POST","/tasks/("+U+")/cancel","task.cancel"),r("POST","/tasks/("+U+")/reopen","task.reopen"),r("GET","/tasks/("+U+")/comments","task.comments"),r("POST","/tasks/("+U+")/comments","task.addComment"),r("POST","/tasks/("+U+")/stop-repeating","task.stopRepeating"),
  // V600 rounds, V601 effect check after a dose, V602 nurse death report
  r("POST","/tasks/("+U+")/skip-round","task.skipRound"),r("GET","/tasks/("+U+")/rounds","task.rounds"),
  // V1209: the tasks of any hospital department, directed by its head or assistant (DepartmentTaskJdbc)
  r("GET","/departments/("+U+")/tasks","dept.tasks"),r("POST","/departments/("+U+")/tasks","dept.create"),r("GET","/my-department-tasks","dept.mine"),
  r("POST","/department-tasks/("+U+")/assign","dept.assign"),r("POST","/department-tasks/("+U+")/start","dept.start"),r("POST","/department-tasks/("+U+")/complete","dept.complete"),
  r("POST","/department-tasks/("+U+")/cancel","dept.cancel"),r("POST","/department-tasks/("+U+")/stop-repeating","dept.stopRepeating"),
  r("GET","/doses/("+U+")/effect-checks","effect.list"),r("POST","/doses/("+U+")/effect-checks","effect.record"),r("POST","/death-reports","death.report"),
  // V1165/V1166: what a nurse reports to the doctor, the report behind an M37 message, and who receives it
  r("POST","/doctor-reports","report.send"),r("GET","/doctor-reports/("+U+")","report.get"),r("GET","/doctor-reports/by-message/("+U+")","report.byMessage"),
  r("GET","/doctor-report-settings","report.settings"),r("POST","/doctor-report-settings","report.changeSettings"),
  r("GET","/encounters/("+U+")/handovers","ho.list"),r("POST","/encounters/("+U+")/handovers","ho.submit"),r("GET","/my-handovers","ho.inbox"),r("GET","/handovers/("+U+")","ho.get"),
  r("POST","/handovers/("+U+")/acknowledge","ho.ack"),r("POST","/handovers/("+U+")/reject","ho.reject"),r("POST","/handovers/("+U+")/withdraw","ho.withdraw"),
   r("GET","/handovers","ho.listScoped"),r("POST","/handovers/ward","ho.submitWard"),r("POST","/handovers/ward/("+U+")/acknowledge","ho.ackWard"),
   // V1175: the draft of the handover the signed-in person is writing (NursingHandoverDrafts)
   r("GET","/handover-draft","hoDraft.get"),r("POST","/handover-draft","hoDraft.save"),r("POST","/handover-draft/clear","hoDraft.clear"),
   r("GET","/handover-notes","hoNote.list"),r("POST","/handover-notes","hoNote.create"),r("POST","/handover-notes/("+U+")/acknowledge","hoNote.ack"),
   r("GET","/handover-settings","hoSettings.get"),r("POST","/handover-settings","hoSettings.change"),
   // V610-V612 handover to-do items, questions and stability per shift (NursingHandoverExtrasJdbc)
   r("GET","/handovers/("+U+")/todos","hoTodo.list"),r("POST","/handovers/("+U+")/todos","hoTodo.add"),r("POST","/handovers/("+U+")/todos/("+U+")/done","hoTodo.done"),
   r("GET","/handovers/("+U+")/questions","hoQ.list"),r("POST","/handovers/("+U+")/questions","hoQ.ask"),r("POST","/handovers/("+U+")/questions/("+U+")/answer","hoQ.answer"),
   r("GET","/handovers/("+U+")/stability","hoStab.list"),r("POST","/handovers/("+U+")/stability","hoStab.record"),r("GET","/unstable-patients","hoStab.unstable"),
  // V507 shared ward round (WardRoundJdbc)
  r("GET","/encounters/("+U+")/ward-checks","ward.checks"),r("POST","/encounters/("+U+")/ward-checks","ward.addCheck"),
  // The Inpatients page: the same two reads for every stay it lists, in one request each
  r("GET","/ward-checks","ward.checksTogether"),r("GET","/care-plans","plan.listTogether"),
  r("POST","/encounters/("+U+")/ward-check-entries","ward.entry"),r("GET","/encounters/("+U+")/ward-check-entries","ward.entries"),r("GET","/ward-round-settings","ward.settings"),r("POST","/ward-round-settings","ward.changeSettings"),
  // V613 task reminders (lead time setting, sweep) and V614 the signed-in person's own activity
  r("GET","/task-reminder-settings","remind.settings"),r("POST","/task-reminder-settings","remind.changeSettings"),r("POST","/tasks/reminder-sweep","remind.sweep"),
  // V1153: who may reopen a performed task (facility setting m10.taskReopen.allowedBy)
  r("GET","/task-reopen-settings","reopen.settings"),r("POST","/task-reopen-settings","reopen.changeSettings"),
  // V1240: whether a care plan waits for another person (facility setting m10.carePlan.secondPerson)
  r("GET","/care-plan-settings","planRule.settings"),r("POST","/care-plan-settings","planRule.changeSettings"),
  // V1177: the review target and the "By when" words of the doctor's own report (DoctorReportSettings)
  r("GET","/doctor-own-report-settings","ownReport.settings"),r("POST","/doctor-own-report-settings","ownReport.changeSettings"),
  r("GET","/my-activity","activity.mine"),
  // 19 Dec: the signed-in clinician's own work totals for a period (MyWorkTotalsJdbc), My reports
  r("GET","/my-work-totals","totals.mine"),
  // 22 Dec: how many tasks one named person was given and finished in a period (StaffTaskTotalsJdbc), staff file
  r("GET","/staff-task-totals","totals.staffTasks"),
  // 28 Dec: the open work one named person still holds (StaffOpenWorkJdbc), the Leaving page of Human Resources. Counts only.
  r("GET","/staff-open-work","totals.staffOpenWork"));
 /** Bodies that carry measured values (decimals) or the hospital's ward-round settings (more keys per object). */
 private static final Set<String> RICH_BODIES=Set.of("ward.entry","ward.changeSettings");
 private final BearerAdmission bearer;private final ScopedConnections connections;private final ScopedShifts scopedShifts;private final DepartmentLeads departments;private final NursingModuleGate gate;private final Clock clock;
 public NursingHttpHandler(BearerAdmission bearer,ScopedConnections connections,ShiftAuthority shifts,NursingModuleGate gate,Clock clock){
  this(bearer,connections,caller->shifts,gate,clock);
  Objects.requireNonNull(shifts);
 }
 /** Without the HR reading of who leads a department, directing department tasks is refused. */
 public NursingHttpHandler(BearerAdmission bearer,ScopedConnections connections,ScopedShifts shifts,NursingModuleGate gate,Clock clock){this(bearer,connections,shifts,DepartmentLeads.UNAVAILABLE,gate,clock);}
 public NursingHttpHandler(BearerAdmission bearer,ScopedConnections connections,ScopedShifts shifts,DepartmentLeads departments,NursingModuleGate gate,Clock clock){
  this.departments=Objects.requireNonNull(departments);this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.scopedShifts=Objects.requireNonNull(shifts);this.gate=Objects.requireNonNull(gate);this.clock=Objects.requireNonNull(clock);
 }

 /** A UTC instant from the query. Browsers and proxies send the colons encoded (%3A), so it is decoded first. */
 private static Instant instant(String v){return Instant.parse(java.net.URLDecoder.decode(v.replace("+","%2B"),java.nio.charset.StandardCharsets.UTF_8));}
 /** The stays of one list: 1 to 50 different canonical ids, separated by commas; browsers and proxies send the comma encoded (%2C). */
 static final int STAYS_PER_READ=50;
 static List<UUID> stays(String v){
  String[] ids=v.replace("%2C",",").replace("%2c",",").split(",",-1);
  if(ids.length>STAYS_PER_READ)throw new IllegalArgumentException("encounters");
  var out=new LinkedHashSet<UUID>();
  for(String id:ids)if(!out.add(uuid(id)))throw new IllegalArgumentException("encounters");
  return List.copyOf(out);
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static UUID optUuid(Map<String,Object> b,String k){return b.get(k)==null?null:uuid(b.get(k));}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static Integer optInt(Map<String,Object> b,String k){return b.get(k)==null?null:(int)num(b,k);}
 private static List<String> strList(Map<String,Object> b,String k){if(b.get(k)==null)return List.of();if(!(b.get(k) instanceof List<?> l))throw new IllegalArgumentException(k);List<String> out=new ArrayList<>();for(Object o:l){if(!(o instanceof String s))throw new IllegalArgumentException(k);out.add(s);}return out;}
 private static long num(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n)||n<0)throw new IllegalArgumentException(k);return n;}
 private static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 /** An optional true/false field: absent = null. */
 private static Boolean optBool(Map<String,Object> b,String k){return b.get(k)==null?null:bool(b,k);}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 /** HTTP status of a refusal code. An unknown code answers 503, so a new code never reads as success. */
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","not_on_shift","handover_needs_shift","withheld_by_hr","assignee_not_on_shift","not_assignee","not_desk_task","not_department_lead","not_designated_receiver","not_on_ward_shift","not_sender","maker_checker_violation","independent_verification_required","forbidden","reopen_disabled"->403;
   case "not_found"->404;
   case "version_conflict","conflict","command_id_reused","task_state","plan_not_draft","plan_not_active","plan_state","revision_pending","revision_not_pending","stale_base_revision","already_decided","handover_open_exists",
        "not_repeating","dose_not_administered","already_accepted","already_listed","proposal_pending","active_policy_exists","policy_not_proposed","policy_not_active","open_tasks_exist","patient_merged","verification_not_required","encounter_not_in_bed","encounter_patient_mismatch"->409;
   case "invalid_request","invalid_content","invalid_coding","invalid_policy","invalid_task","invalid_note","invalid_reason","invalid_handover","invalid_task_reference","invalid_care_plan","invalid_filter","invalid_limit","filter_required","invalid_ward","invalid_instructions","invalid_dose_reference",
        "invalid_effect","invalid_report","no_active_policy","plan_empty","constraint_violation","invalid_kind","invalid_answers","invalid_recorded_at","invalid_settings","invalid_period","assignee_not_in_department","assignee_without_account"->422;
   default->503;
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String ok(Object o){return NursingJson.render(o);}

 /**
  * One request: gate, route, query, headers, bearer, body, then the service of the route's kind.
  * A new route needs a line in ROUTES and a case here; a query is refused unless the kind is in the list below.
  */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   // 1. the module gate comes first, for EVERY request: disabled and unauthorized means a stable refusal and nothing else is evaluated
   Optional<String> authRef=gate.authorizationRef();
   if(authRef.isEmpty()){send(x,503,ClinicalResponse.problem(503,NursingModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Route route=null;Matcher m=null;boolean pathMatched=false;
   for(Route rt:ROUTES){Matcher mm=rt.pattern().matcher(uri.getRawPath());if(mm.matches()){pathMatched=true;if(rt.method().equals(x.getRequestMethod())){route=rt;m=mm;break;}}}
   if(route==null){send(x,pathMatched?405:404,ClinicalResponse.problem(pathMatched?405:404,pathMatched?"method_not_allowed":"not_found"),rid);return;}
   String kind=route.kind();boolean read=route.method().equals("GET");
   // a query string is allowed only on the keyset-paged task lists, and only limit/after
   int limit=50;UUID after=null;String scopeQ=null;UUID wardQ=null,staffQ=null,accountQ=null;Instant fromQ=null,toQ=null;String zoneQ=null;List<UUID> staysQ=null;
   String q=uri.getRawQuery();
   if(q!=null){
    if(!Set.of("task.ward","task.encounter","task.mine","task.verifyList","task.assignedByMe","task.createdByMe","task.desk","task.completedByMe","task.comments","dept.tasks","dept.mine","ho.listScoped","hoNote.list","hoStab.unstable","activity.mine","totals.mine","totals.staffTasks","ward.checksTogether","plan.listTogether").contains(kind)){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
    boolean together=kind.equals("ward.checksTogether")||kind.equals("plan.listTogether");
    Set<String> seen=new HashSet<>();
    for(String kv:q.split("&",-1)){
     String[] p=kv.split("=",2);
     if(p.length!=2||!seen.add(p[0])){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
     try{
      if(together&&p[0].equals("encounters"))staysQ=stays(p[1]);
      else if(together)throw new IllegalArgumentException("query");
      else if(p[0].equals("limit")&&p[1].matches("[1-9][0-9]{0,2}"))limit=Integer.parseInt(p[1]);
      else if(p[0].equals("after")&&p[1].matches(U))after=UUID.fromString(p[1]);
       else if(p[0].equals("scope")&&p[1].matches("[a-zA-Z]+"))scopeQ=p[1];
       else if(p[0].equals("wardId")&&p[1].matches(U))wardQ=UUID.fromString(p[1]);
       else if(p[0].equals("staffId")&&kind.startsWith("totals.staff")&&p[1].matches(U))staffQ=UUID.fromString(p[1]);
       else if(p[0].equals("accountRef")&&kind.startsWith("totals.staff")&&p[1].matches(U))accountQ=UUID.fromString(p[1]);
       else if(p[0].equals("from"))fromQ=instant(p[1]);
       else if(p[0].equals("to"))toQ=instant(p[1]);
       else if(p[0].equals("before")&&kind.equals("activity.mine"))fromQ=instant(p[1]);
       else if(p[0].equals("zone")&&kind.equals("totals.mine")&&p[1].matches("[A-Za-z][A-Za-z0-9_%+-]{0,80}"))zoneQ=java.net.URLDecoder.decode(p[1].replace("+","%2B"),java.nio.charset.StandardCharsets.UTF_8);
      else{send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
     }catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    }
    if(limit>100){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")||Integer.parseInt(len.get(0))>NursingJson.MAX_BYTES){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(NursingJson.MAX_BYTES+1);
    if(raw.length>NursingJson.MAX_BYTES||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=RICH_BODIES.contains(kind)?NursingJson.parseRichObject(raw):NursingJson.parseObject(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   String ref=authRef.get();
   var conn=connections.forActor(a);var beds=new BedOccupancyJdbc(conn);var ctx=new NursingContext.Placement(beds);
   try{
    ShiftAuthority shifts=scopedShifts.forActor(a);
    UUID id=m.groupCount()>=1&&m.group(1)!=null&&m.group(1).matches(U)?UUID.fromString(m.group(1)):null;
    switch(kind){
     // ---- governed policy ----
     case "policy.list"->send(x,200,ok(Map.of("policies",new NursingPolicyJdbc(conn,ref).list(a))),rid);
     case "policy.propose"->{
      allow(body,Set.of("commandId","categorySystem","categoryCode","graceSeconds","critical","requiresVerification","sourceRef"),Set.of("escalateAfterSeconds"));
      Integer esc=body.get("escalateAfterSeconds")==null?null:(int)Math.min(Integer.MAX_VALUE,num(body,"escalateAfterSeconds"));
      var res=new NursingPolicyJdbc(conn,ref).propose(a,uuid(body.get("commandId")),new NursingPolicyJdbc.Proposal(text(body,"categorySystem"),text(body,"categoryCode"),(int)Math.min(Integer.MAX_VALUE,num(body,"graceSeconds")),bool(body,"critical"),bool(body,"requiresVerification"),esc,text(body,"sourceRef")),now);
      send(x,res.replayed()?200:201,ok(Map.of("policyId",res.policyId().toString(),"replay",res.replayed())),rid);}
     case "policy.review"->{
      allow(body,Set.of("decision"),Set.of("note"));
      String d=text(body,"decision");if(!d.equals("ACTIVATE")&&!d.equals("REJECT"))throw new IllegalArgumentException("decision");
      new NursingPolicyJdbc(conn,ref).review(a,id,d.equals("ACTIVATE"),optText(body,"note"),now);
      send(x,200,ok(Map.of("status",d.equals("ACTIVATE")?"ACTIVE":"REJECTED")),rid);}
     case "policy.retire"->{allow(body,Set.of(),Set.of());new NursingPolicyJdbc(conn,ref).retire(a,id,now);send(x,200,ok(Map.of("status","RETIRED")),rid);}
     // ---- care plans ----
     case "plan.list"->send(x,200,ok(Map.of("carePlans",new CarePlanJdbc(conn,ctx,ref).forEncounter(a,id))),rid);
     case "plan.counts"->send(x,200,ok(Map.of("counts",new CarePlanJdbc(conn,ctx,ref).statusCounts(a))),rid);
     case "plan.reviewQueue"->send(x,200,ok(Map.of("carePlans",new CarePlanJdbc(conn,ctx,ref).awaitingDecision(a))),rid);
     case "plan.get"->send(x,200,ok(new CarePlanJdbc(conn,ctx,ref).get(a,id)),rid);
     case "plan.create"->{
      allow(body,Set.of("commandId","patientId","content"),Set.of());
      send2(x,new CarePlanJdbc(conn,ctx,ref).createDraft(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),body.get("content"),now),rid);}
     case "plan.draft"->{
      allow(body,Set.of("commandId","expectedVersion","content"),Set.of());
      send2(x,new CarePlanJdbc(conn,ctx,ref).reviseDraft(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),body.get("content"),now),rid);}
     case "plan.publish"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of());
      send2(x,new CarePlanJdbc(conn,ctx,ref).publish(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),now),rid);}
     case "plan.revise"->{
      allow(body,Set.of("commandId","expectedVersion","baseRevision","content"),Set.of());
      send2(x,new CarePlanJdbc(conn,ctx,ref).proposeRevision(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),(int)num(body,"baseRevision"),body.get("content"),now),rid);}
     case "plan.decide"->{
      allow(body,Set.of("commandId","expectedVersion","decision"),Set.of("reasonCode"));
      String d=text(body,"decision");if(!d.equals("APPROVE")&&!d.equals("REJECT"))throw new IllegalArgumentException("decision");
      send2(x,new CarePlanJdbc(conn,ctx,ref).review(a,uuid(body.get("commandId")),id,Integer.parseInt(m.group(2)),num(body,"expectedVersion"),d.equals("APPROVE"),optText(body,"reasonCode"),now),rid);}
     case "plan.close"->{
      allow(body,Set.of("commandId","expectedVersion","outcome","reasonCode"),Set.of());
      String o=text(body,"outcome");if(!o.equals("COMPLETE")&&!o.equals("CANCEL"))throw new IllegalArgumentException("outcome");
      send2(x,new CarePlanJdbc(conn,ctx,ref).close(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),o.equals("COMPLETE"),text(body,"reasonCode"),now),rid);}
     // ---- department tasks (V1209) ----
     case "dept.tasks"->send(x,200,ok(departmentTasks(conn,ctx,shifts,beds,ref).ofDepartment(a,id,scopeQ==null?"open":scopeQ,after,limit)),rid);
     case "dept.mine"->send(x,200,ok(departmentTasks(conn,ctx,shifts,beds,ref).mine(a,scopeQ==null?"open":scopeQ,after,limit)),rid);
     case "dept.create"->{
      allow(body,Set.of("commandId","description","priority","dueAt"),Set.of("instructions","assigneeStaffId","repeatInterval","repeatTotal"));
      Instant due;try{due=Instant.parse(text(body,"dueAt"));}catch(RuntimeException e){throw new IllegalArgumentException("dueAt");}
      send3(x,departmentTasks(conn,ctx,shifts,beds,ref).create(a,uuid(body.get("commandId")),id,new DepartmentTaskJdbc.Create(text(body,"description"),optText(body,"instructions"),text(body,"priority"),due,optUuid(body,"assigneeStaffId"),optText(body,"repeatInterval"),optInt(body,"repeatTotal")),now),rid);}
     case "dept.assign"->{
      allow(body,Set.of("commandId","expectedVersion","assigneeStaffId"),Set.of());
      send3(x,departmentTasks(conn,ctx,shifts,beds,ref).assign(a,uuid(body.get("commandId")),id,uuid(body.get("assigneeStaffId")),num(body,"expectedVersion"),now),rid);}
     case "dept.start"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of());
      send3(x,departmentTasks(conn,ctx,shifts,beds,ref).start(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),now),rid);}
     case "dept.complete"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of("note"));
      send3(x,departmentTasks(conn,ctx,shifts,beds,ref).complete(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),optText(body,"note"),now),rid);}
     case "dept.cancel"->{
      allow(body,Set.of("commandId","expectedVersion","reasonCode"),Set.of());
      send3(x,departmentTasks(conn,ctx,shifts,beds,ref).cancel(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),text(body,"reasonCode"),now),rid);}
     case "dept.stopRepeating"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of());
      send3(x,departmentTasks(conn,ctx,shifts,beds,ref).stopRepeating(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),now),rid);}
     // ---- tasks ----
     case "task.ward"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).worklist(a,"open",id,null,null,after,limit)),rid);
     case "task.encounter"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).worklist(a,"all",null,id,null,after,limit)),rid);
     case "task.mine"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).worklist(a,"open",null,null,a.actorId(),after,limit)),rid);
     case "task.verifyList"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).worklist(a,"verify",null,null,null,after,limit)),rid);
     case "task.assignedByMe"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).assignedByMe(a,after,limit)),rid);
     case "task.createdByMe"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).createdByMe(a,after,limit)),rid);
     case "task.desk"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).deskTasks(a,after,limit)),rid);
     case "task.completedByMe"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).completedByMe(a,after,limit)),rid);
     case "task.get"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).get(a,id)),rid);
     case "task.create"->{
      allow(body,Set.of("commandId","patientId","categorySystem","categoryCode","categoryDisplay","description","priority","dueAt"),Set.of("carePlanId","instructions","assigneeId","repeatInterval","repeatTotal"));
      Instant due;try{due=Instant.parse(text(body,"dueAt"));}catch(RuntimeException e){throw new IllegalArgumentException("dueAt");}
      var in=new NursingTaskJdbc.Create(id,uuid(body.get("patientId")),optUuid(body,"carePlanId"),new Coding(text(body,"categorySystem"),text(body,"categoryCode"),text(body,"categoryDisplay")),text(body,"description"),text(body,"priority"),due,null,optText(body,"instructions"),optUuid(body,"assigneeId"),optText(body,"repeatInterval"),optInt(body,"repeatTotal"));
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).create(a,uuid(body.get("commandId")),in,now),rid);}
     case "task.createWard"->{
      allow(body,Set.of("commandId","categorySystem","categoryCode","categoryDisplay","description","priority","dueAt"),Set.of("instructions","assigneeId","repeatInterval","repeatTotal"));
      Instant due;try{due=Instant.parse(text(body,"dueAt"));}catch(RuntimeException e){throw new IllegalArgumentException("dueAt");}
      var in=new NursingTaskJdbc.Create(null,null,null,new Coding(text(body,"categorySystem"),text(body,"categoryCode"),text(body,"categoryDisplay")),text(body,"description"),text(body,"priority"),due,id,optText(body,"instructions"),optUuid(body,"assigneeId"),optText(body,"repeatInterval"),optInt(body,"repeatTotal"));
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).create(a,uuid(body.get("commandId")),in,now),rid);}
     case "task.accept"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).accept(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),now),rid);}
     case "task.sweep"->{
      allow(body,Set.of("limit"),Set.of());
      var ids=new NursingTaskJdbc(conn,ctx,shifts,beds,ref).escalateOverdue(a,(int)Math.min(1000,num(body,"limit")),now);
      send(x,200,ok(Map.of("escalated",ids.stream().map(UUID::toString).toList())),rid);}
     case "task.assign"->{
      allow(body,Set.of("commandId","expectedVersion","assigneeId"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).assign(a,uuid(body.get("commandId")),id,uuid(body.get("assigneeId")),num(body,"expectedVersion"),now),rid);}
     case "task.perform"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of("note"));
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).perform(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),optText(body,"note"),now),rid);}
     case "task.notDone"->{
      allow(body,Set.of("commandId","expectedVersion","reasonCode"),Set.of("note"));
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).notDone(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),text(body,"reasonCode"),optText(body,"note"),now),rid);}
     case "task.verify"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).verify(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),now),rid);}
     case "task.cancel"->{
      allow(body,Set.of("commandId","expectedVersion","reasonCode"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).cancel(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),text(body,"reasonCode"),now),rid);}
     case "task.reopen"->{ // V1147: PERFORMED -> ASSIGNED with a required reason
      allow(body,Set.of("commandId","expectedVersion","reason"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).reopen(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),text(body,"reason"),now),rid);}
     case "task.comments"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).comments(a,id)),rid);
     case "task.addComment"->{
      allow(body,Set.of("commandId","body"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).addComment(a,uuid(body.get("commandId")),id,text(body,"body"),now),rid);}
     case "task.stopRepeating"->{
      allow(body,Set.of("commandId","expectedVersion"),Set.of());
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).stopRepeating(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),now),rid);}
     case "task.skipRound"->{
      allow(body,Set.of("commandId","expectedVersion","reasonCode"),Set.of("note"));
      send3(x,new NursingTaskJdbc(conn,ctx,shifts,beds,ref).skipRound(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),text(body,"reasonCode"),optText(body,"note"),now),rid);}
     case "task.rounds"->send(x,200,ok(new NursingTaskJdbc(conn,ctx,shifts,beds,ref).rounds(a,id)),rid);
     // ---- V601 effect check after a dose ----
     case "effect.list"->send(x,200,ok(new DoseEffectCheckJdbc(conn::open,ref).list(a,id)),rid);
     case "effect.record"->{
      allow(body,Set.of("commandId","effect"),Set.of("note"));
      var res=new DoseEffectCheckJdbc(conn::open,ref).record(a,uuid(body.get("commandId")),id,text(body,"effect"),optText(body,"note"),now);
      send(x,res.replayed()?200:201,ok(Map.of("effectCheckId",res.effectCheckId().toString(),"replay",res.replayed())),rid);}
     // ---- V602 nurse death report ----
     case "death.report"->{
      allow(body,Set.of("commandId","patientId","foundAt","observations","colleaguePresent"),Set.of());
      Instant found;try{found=Instant.parse(text(body,"foundAt"));}catch(RuntimeException e){throw new IllegalArgumentException("foundAt");}
      var res=new NurseDeathReportJdbc(conn::open,ref).report(a,uuid(body.get("commandId")),new NurseDeathReportJdbc.Report(uuid(body.get("patientId")),found,text(body,"observations"),text(body,"colleaguePresent")),now);
      send(x,res.replayed()?200:201,ok(Map.of("reportId",res.reportId().toString(),"replay",res.replayed())),rid);}
     // ---- V1165 reports to the doctor ----
     case "report.send"->{
      allow(body,Set.of("commandId","patientId","kind"),Set.of("encounterId","orderId","reasonCode","subject","note"));
      var res=new NurseDoctorReportJdbc(conn::open,ref).report(a,uuid(body.get("commandId")),new NurseDoctorReportJdbc.Input(text(body,"kind"),uuid(body.get("patientId")),optUuid(body,"encounterId"),optUuid(body,"orderId"),optText(body,"reasonCode"),optText(body,"subject"),optText(body,"note")),now);
      send(x,res.replayed()?200:201,ok(Map.of("reportId",res.reportId().toString(),"replay",res.replayed())),rid);}
     case "report.get"->send(x,200,ok(new NurseDoctorReportJdbc(conn::open,ref).get(a,id)),rid);
     case "report.byMessage"->send(x,200,ok(new NurseDoctorReportJdbc(conn::open,ref).byMessage(a,id)),rid);
     case "report.settings"->send(x,200,ok(new NurseDoctorReportSettings(conn::open,ref).settings(a)),rid);
     case "report.changeSettings"->{
      // V1202: the three nurse screen extras are optional; one not sent keeps its value in force
      allow(body,Set.of("commandId","expectedVersion","receiver","doseNotGiven","lateLimit","reasonCode"),Set.of("homeExtras","dayChooser","rowExtras"));
      var extras=new NurseDoctorReportSettings.Extras(optBool(body,"homeExtras"),optBool(body,"dayChooser"),optBool(body,"rowExtras"));
      var res=new NurseDoctorReportSettings(conn::open,ref).change(a,uuid(body.get("commandId")),num(body,"expectedVersion"),text(body,"receiver"),text(body,"doseNotGiven"),num(body,"lateLimit"),extras,text(body,"reasonCode"),now);
      send(x,res.replayed()?200:201,ok(Map.of("version",res.version(),"replay",res.replayed())),rid);}
     // ---- handovers ----
     case "ho.list"->send(x,200,ok(Map.of("handovers",new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).forEncounter(a,id))),rid);
     case "ho.inbox"->send(x,200,ok(Map.of("handovers",new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).inbox(a,now))),rid);
     case "ho.get"->send(x,200,ok(new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).get(a,id)),rid);
     case "ho.submit"->{
      // V1642: receiverId (one person) or receiverWardId (the next shift of that ward), never both and never neither
      allow(body,Set.of("commandId","patientId","situation","background","assessment","recommendation"),Set.of("receiverId","receiverWardId","outstandingTaskIds","dueDoseIds","sendId","shiftLabel","generalMessage","wardId","waitingFor"));
      if((body.get("receiverId")==null)==(body.get("receiverWardId")==null))throw new IllegalArgumentException("receiver");
      // No list is not an empty list: without one the sender's open tasks of the stay, and the doses still to be given, are handed over.
      List<UUID> tasks=body.get("outstandingTaskIds")==null?null:new ArrayList<>(),doses=body.get("dueDoseIds")==null?null:new ArrayList<>();
      if(tasks!=null){if(!(body.get("outstandingTaskIds") instanceof List<?> l))throw new IllegalArgumentException("outstandingTaskIds");for(Object o:l)tasks.add(uuid(o));}
      if(doses!=null){if(!(body.get("dueDoseIds") instanceof List<?> l))throw new IllegalArgumentException("dueDoseIds");for(Object o:l)doses.add(uuid(o));}
      var sbar=new NursingHandoverJdbc.Sbar(text(body,"situation"),text(body,"background"),text(body,"assessment"),text(body,"recommendation"));
      var envelope=new NursingHandoverJdbc.Envelope(optUuid(body,"sendId"),optText(body,"shiftLabel"),optText(body,"generalMessage"),optUuid(body,"wardId"),optText(body,"waitingFor"));
      var handovers=new NursingHandoverJdbc(conn,ctx,shifts,beds,ref);
      var res=body.get("receiverWardId")!=null?handovers.submitToWard(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),uuid(body.get("receiverWardId")),sbar,tasks,doses,envelope,now)
       :handovers.submit(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),uuid(body.get("receiverId")),sbar,tasks,doses,envelope,now);
      send(x,res.replayed()?200:201,ok(Map.of("handoverId",res.handoverId().toString(),"status",res.status(),"replay",res.replayed())),rid);}
     case "ho.ack"->{allow(body,Set.of("commandId"),Set.of());send4(x,new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).acknowledge(a,uuid(body.get("commandId")),id,now),rid);}
     case "ho.reject"->{allow(body,Set.of("commandId","reasonCode"),Set.of());send4(x,new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).reject(a,uuid(body.get("commandId")),id,text(body,"reasonCode"),now),rid);}
     case "ho.withdraw"->{allow(body,Set.of("commandId","reasonCode"),Set.of());send4(x,new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).withdraw(a,uuid(body.get("commandId")),id,text(body,"reasonCode"),now),rid);}
     case "ho.listScoped"->send(x,200,ok(Map.of("handovers",new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).listScoped(a,scopeQ,wardQ,fromQ,toQ,limit))),rid);
     case "ho.submitWard"->{
      allow(body,Set.of("commandId","wardId","receiverId"),Set.of("shiftLabel","generalMessage","situation","background","assessment","recommendation","stability","todos","waitingFor","questions","patients"));
      List<NursingHandoverJdbc.WardPatient> patients=new ArrayList<>();
      if(body.get("patients")!=null){
       if(!(body.get("patients") instanceof List<?> l)||l.size()>100)throw new IllegalArgumentException("patients");
       for(Object o:l){
        if(!(o instanceof Map<?,?>))throw new IllegalArgumentException("patients");
        @SuppressWarnings("unchecked") Map<String,Object> pb=(Map<String,Object>)o;
        allow(pb,Set.of(),Set.of("encounterId","patientId","stability","situation","background","assessment","recommendation","todos","waitingFor","outstandingTaskIds"));
        List<UUID> ptasks=pb.get("outstandingTaskIds")==null?null:new ArrayList<>();
        if(ptasks!=null){if(!(pb.get("outstandingTaskIds") instanceof List<?> tl))throw new IllegalArgumentException("outstandingTaskIds");for(Object t:tl)ptasks.add(uuid(t));}
        patients.add(new NursingHandoverJdbc.WardPatient(pb.get("encounterId")==null?null:uuid(pb.get("encounterId")),pb.get("patientId")==null?null:uuid(pb.get("patientId")),optText(pb,"stability"),optText(pb,"situation"),optText(pb,"background"),optText(pb,"assessment"),optText(pb,"recommendation"),strList(pb,"todos"),optText(pb,"waitingFor"),ptasks));
       }
      }
      var res=new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).submitWard(a,uuid(body.get("commandId")),uuid(body.get("wardId")),uuid(body.get("receiverId")),optText(body,"shiftLabel"),optText(body,"generalMessage"),
       new NursingHandoverJdbc.Sbar(optText(body,"situation"),optText(body,"background"),optText(body,"assessment"),optText(body,"recommendation")),optText(body,"stability"),strList(body,"todos"),optText(body,"waitingFor"),strList(body,"questions"),patients,now);
      send(x,res.replayed()?200:201,ok(Map.of("batchId",res.batchId().toString(),"status",res.status(),"replay",res.replayed(),"patientCount",res.patientCount(),"leftOut",res.leftOut().stream().map(l->Map.of("encounterId",l.encounterId().toString(),"patientId",l.patientId().toString(),"reason",l.reason())).toList())),rid);}
     case "ho.ackWard"->{
      allow(body,Set.of("commandId"),Set.of());
      var res=new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).ackWard(a,uuid(body.get("commandId")),id,now);
      send(x,200,ok(Map.of("batchId",res.batchId().toString(),"status",res.status(),"replay",res.replayed(),"patientCount",res.patientCount())),rid);}
     case "hoDraft.get"->send(x,200,ok(new NursingHandoverDrafts(conn::open,ref).mine(a)),rid);
     case "hoDraft.save"->{
      allow(body,Set.of("commandId","expectedRevision","content"),Set.of());
      if(!(body.get("content") instanceof Map<?,?>))throw new IllegalArgumentException("content");
      @SuppressWarnings("unchecked") Map<String,Object> content=(Map<String,Object>)body.get("content");
      sendDraft(x,new NursingHandoverDrafts(conn::open,ref).save(a,uuid(body.get("commandId")),num(body,"expectedRevision"),content,now),rid);}
     case "hoDraft.clear"->{
      allow(body,Set.of("commandId","expectedRevision"),Set.of());
      sendDraft(x,new NursingHandoverDrafts(conn::open,ref).clear(a,uuid(body.get("commandId")),num(body,"expectedRevision"),now),rid);}
     case "hoNote.list"->send(x,200,ok(Map.of("notes",new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).listNotes(a,scopeQ,limit))),rid);
     case "hoNote.create"->{
      allow(body,Set.of("commandId","toRole","body"),Set.of("toUserId","wardId"));
      send(x,201,ok(new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).createNote(a,uuid(body.get("commandId")),text(body,"toRole"),optUuid(body,"toUserId"),optUuid(body,"wardId"),text(body,"body"),now)),rid);}
     case "hoNote.ack"->{
      allow(body,Set.of("commandId"),Set.of());
      send(x,200,ok(new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).ackNote(a,uuid(body.get("commandId")),id,now)),rid);}
     case "hoSettings.get"->send(x,200,ok(new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).settingsView(a)),rid);
     case "hoSettings.change"->{
      // V1642: either value may be left out and then stays as it is
      allow(body,Set.of("commandId","expectedVersion","reasonCode"),Set.of("unacceptedEscalationHours","wardUnacceptedMinutes"));
      Integer hours=body.get("unacceptedEscalationHours")==null?null:(int)num(body,"unacceptedEscalationHours"),wardMinutes=body.get("wardUnacceptedMinutes")==null?null:(int)num(body,"wardUnacceptedMinutes");
      send(x,200,ok(new NursingHandoverJdbc(conn,ctx,shifts,beds,ref).changeSettings(a,uuid(body.get("commandId")),num(body,"expectedVersion"),hours,wardMinutes,text(body,"reasonCode"),now)),rid);}
     // ---- V610-V612 handover to-do items, questions, stability ----
     case "hoTodo.list"->send(x,200,ok(Map.of("todos",new NursingHandoverExtrasJdbc(conn::open,ref).todos(a,id))),rid);
     case "hoTodo.add"->{allow(body,Set.of("commandId","text"),Set.of());send5(x,new NursingHandoverExtrasJdbc(conn::open,ref).addTodo(a,uuid(body.get("commandId")),id,text(body,"text"),now),rid);}
     case "hoTodo.done"->{allow(body,Set.of("commandId"),Set.of());send5(x,new NursingHandoverExtrasJdbc(conn::open,ref).tickTodo(a,uuid(body.get("commandId")),id,UUID.fromString(m.group(2)),now),rid);}
     case "hoQ.list"->send(x,200,ok(Map.of("questions",new NursingHandoverExtrasJdbc(conn::open,ref).questions(a,id))),rid);
     case "hoQ.ask"->{allow(body,Set.of("commandId","question"),Set.of());send5(x,new NursingHandoverExtrasJdbc(conn::open,ref).ask(a,uuid(body.get("commandId")),id,text(body,"question"),now),rid);}
     case "hoQ.answer"->{allow(body,Set.of("commandId","answer"),Set.of());send5(x,new NursingHandoverExtrasJdbc(conn::open,ref).answer(a,uuid(body.get("commandId")),id,UUID.fromString(m.group(2)),text(body,"answer"),now),rid);}
     case "hoStab.list"->send(x,200,ok(Map.of("marks",new NursingHandoverExtrasJdbc(conn::open,ref).stability(a,id))),rid);
     case "hoStab.record"->{allow(body,Set.of("commandId","stability"),Set.of("shiftLabel","note"));send5(x,new NursingHandoverExtrasJdbc(conn::open,ref).recordStability(a,uuid(body.get("commandId")),id,text(body,"stability"),optText(body,"shiftLabel"),optText(body,"note"),now),rid);}
     case "hoStab.unstable"->send(x,200,ok(Map.of("patients",new NursingHandoverExtrasJdbc(conn::open,ref).unstable(a,scopeQ))),rid);
     // ---- V507 shared ward round ----
     case "ward.checksTogether"->{
      if(staysQ==null)throw new IllegalArgumentException("encounters");
      send(x,200,ok(Map.of("items",new WardRoundJdbc(conn,beds,ref).checksTogether(a,staysQ))),rid);}
     case "plan.listTogether"->{
      if(staysQ==null)throw new IllegalArgumentException("encounters");
      send(x,200,ok(Map.of("carePlans",new CarePlanJdbc(conn,ctx,ref).openOf(a,staysQ))),rid);}
     case "ward.checks"->send(x,200,ok(new WardRoundJdbc(conn,beds,ref).checks(a,id)),rid);
     case "ward.addCheck"->{
      allow(body,Set.of("commandId","expectedVersion","kind","reason"),Set.of());
      var res=new WardRoundJdbc(conn,beds,ref).addCheck(a,uuid(body.get("commandId")),id,num(body,"expectedVersion"),text(body,"kind"),text(body,"reason"),now);
      send(x,res.replayed()?200:201,ok(res.body()),rid);}
     case "ward.entries"->send(x,200,ok(new WardRoundJdbc(conn,beds,ref).entries(a,id)),rid);
     case "ward.entry"->{
      allow(body,Set.of("commandId","kind","recordedAt","answers"),Set.of());
      Instant at;try{at=Instant.parse(text(body,"recordedAt"));}catch(RuntimeException e){throw new IllegalArgumentException("recordedAt");}
      var res=new WardRoundJdbc(conn,beds,ref).record(a,uuid(body.get("commandId")),id,text(body,"kind"),at,body.get("answers"),now);
      send(x,res.replayed()?200:201,ok(res.body()),rid);}
     case "ward.settings"->send(x,200,ok(new WardRoundJdbc(conn,beds,ref).settings(a)),rid);
     case "ward.changeSettings"->{
      allow(body,Set.of("commandId","expectedVersion","diagnosisChecks","worryingRules","reasonCode"),Set.of());
      var res=new WardRoundJdbc(conn,beds,ref).changeSettings(a,uuid(body.get("commandId")),num(body,"expectedVersion"),body.get("diagnosisChecks"),body.get("worryingRules"),text(body,"reasonCode"),now);
      send(x,res.replayed()?200:201,ok(res.body()),rid);}
     // ---- V613 task reminders, V614 own activity ----
     case "remind.settings"->send(x,200,ok(new NursingTaskReminders(conn::open,ref).settings(a)),rid);
     case "remind.changeSettings"->{
      allow(body,Set.of("commandId","expectedVersion","leadMinutes","reasonCode"),Set.of("overdueAlertHours"));
      // overdueAlertHours (V1502) is optional: left out, the value in force is kept. The bound comes before the cast, so a huge number never wraps into an allowed one.
      long alert=body.containsKey("overdueAlertHours")?num(body,"overdueAlertHours"):0;
      if(alert>NursingTaskReminders.MAX_ALERT_HOURS)throw new NursingDb.Refused("invalid_settings");
      Integer alertHours=body.containsKey("overdueAlertHours")?(int)alert:null;
      var res=new NursingTaskReminders(conn::open,ref).change(a,uuid(body.get("commandId")),num(body,"expectedVersion"),(int)num(body,"leadMinutes"),alertHours,text(body,"reasonCode"),now);
      send(x,res.replayed()?200:201,ok(Map.of("version",res.version(),"replay",res.replayed())),rid);}
     case "ownReport.settings"->send(x,200,ok(new DoctorReportSettings(conn::open,ref).settings(a)),rid);
     case "ownReport.changeSettings"->{
      allow(body,Set.of("commandId","expectedVersion","reviewTargetMinutes","criticalResultBy","overdueTaskBy","unsignedDocumentBy","openConsultationBy","incidentBy","reasonCode"),Set.of());
      long minutes=num(body,"reviewTargetMinutes");
      if(minutes>DoctorReportSettings.MAX_MINUTES)throw new IllegalArgumentException("reviewTargetMinutes");
      var res=new DoctorReportSettings(conn::open,ref).change(a,uuid(body.get("commandId")),num(body,"expectedVersion"),new DoctorReportSettings.Values((int)minutes,
       text(body,"criticalResultBy"),text(body,"overdueTaskBy"),text(body,"unsignedDocumentBy"),text(body,"openConsultationBy"),text(body,"incidentBy")),text(body,"reasonCode"),now);
      send(x,res.replayed()?200:201,ok(Map.of("version",res.version(),"replay",res.replayed())),rid);}
     case "reopen.settings"->send(x,200,ok(new NursingTaskReopenSettings(conn::open,ref).settings(a)),rid);
     case "reopen.changeSettings"->{
      allow(body,Set.of("commandId","expectedVersion","allowedBy","reasonCode"),Set.of());
      var res=new NursingTaskReopenSettings(conn::open,ref).change(a,uuid(body.get("commandId")),num(body,"expectedVersion"),text(body,"allowedBy"),text(body,"reasonCode"),now);
      send(x,res.replayed()?200:201,ok(Map.of("version",res.version(),"replay",res.replayed())),rid);}
     case "planRule.settings"->send(x,200,ok(new CarePlanSettings(conn,ref).settings(a)),rid);
     case "planRule.changeSettings"->{
      allow(body,Set.of("commandId","expectedVersion","secondPerson","reasonCode"),Set.of());
      var res=new CarePlanSettings(conn,ref).change(a,uuid(body.get("commandId")),num(body,"expectedVersion"),bool(body,"secondPerson"),text(body,"reasonCode"),now);
      send(x,res.waiting()?202:res.replayed()?200:201,ok(Map.of("version",res.version(),"replay",res.replayed(),"waiting",res.waiting())),rid);}
     case "remind.sweep"->{
      allow(body,Set.of("limit"),Set.of());
      var ids=new NursingTaskReminders(conn::open,ref).remindDue(a,(int)Math.min(1000,num(body,"limit")),now);
      send(x,200,ok(Map.of("reminded",ids.stream().map(UUID::toString).toList())),rid);}
     case "activity.mine"->send(x,200,ok(new org.medicuria.audit.OwnActivityJdbc(conn::open).mine(a,fromQ,limit)),rid);
     case "totals.mine"->send(x,200,ok(new MyWorkTotalsJdbc(conn::open).mine(a,fromQ,toQ,zoneQ)),rid);
     case "totals.staffTasks"->send(x,200,ok(new StaffTaskTotalsJdbc(conn::open).of(a,staffQ,accountQ,fromQ,toQ,now)),rid);
     case "totals.staffOpenWork"->send(x,200,ok(new StaffOpenWorkJdbc(conn::open).of(a,staffQ,accountQ,now)),rid);
     default->throw new IllegalStateException("unrouted");
    }
   }catch(Refused rf){
    int st=statusFor(rf.code());send(x,st,ClinicalResponse.problem(st,rf.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(org.medicuria.persistence.RecordReasonRequired ask){send(x,409,ask.problem(),rid);
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
 private DepartmentTaskJdbc departmentTasks(BedOccupancyJdbc.Connections conn,NursingContext ctx,ShiftAuthority shifts,BedOccupancyJdbc beds,String ref){
  return new DepartmentTaskJdbc(conn::open,departments,new NursingTaskJdbc(conn,ctx,shifts,beds,ref),ref);
 }
 private static void send2(HttpExchange x,CarePlanJdbc.Result r,UUID rid)throws IOException{
  Map<String,Object> m=new LinkedHashMap<>();m.put("planId",r.planId().toString());m.put("revision",r.revision());m.put("version",r.version());m.put("status",r.status());m.put("replay",r.replayed());
  send(x,r.replayed()?200:201,ok(m),rid);
 }
 private static void send3(HttpExchange x,NursingTaskJdbc.Result r,UUID rid)throws IOException{
  Map<String,Object> m=new LinkedHashMap<>();m.put("taskId",r.taskId().toString());m.put("status",r.status());m.put("version",r.version());m.put("replay",r.replayed());
  send(x,r.replayed()?200:201,ok(m),rid);
 }
 private static void sendDraft(HttpExchange x,NursingHandoverDrafts.Saved s,UUID rid)throws IOException{
  send(x,s.replayed()?200:201,ok(Map.of("revision",s.revision(),"savedAt",s.savedAt().toString(),"replay",s.replayed())),rid);
 }
 private static void send5(HttpExchange x,NursingHandoverExtrasJdbc.Written w,UUID rid)throws IOException{
  Map<String,Object> m=new LinkedHashMap<>(w.row());m.put("replay",w.replayed());
  send(x,w.replayed()?200:201,ok(m),rid);
 }
 private static void send4(HttpExchange x,NursingHandoverJdbc.Result r,UUID rid)throws IOException{
  Map<String,Object> m=new LinkedHashMap<>();m.put("handoverId",r.handoverId().toString());m.put("status",r.status());m.put("replay",r.replayed());m.put("transferredTaskIds",r.transferredTaskIds());
  send(x,200,ok(m),rid);
 }
}
