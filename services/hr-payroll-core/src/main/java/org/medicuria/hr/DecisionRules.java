package org.medicuria.hr;

import java.util.Collection;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.medicuria.hr.DecisionNotices.Job;
import org.medicuria.hr.domain.Domain.*;

/**
 * Who decides recruitment (vacancies, posts, staffing plan, offers) and leave: the head of the department, the hospital director or Human
 * Resources (registers/facility-settings.d/hr-who-decides.json). Nobody ever decides their own matter: that rule stays in each
 * command and in the database, and no setting opens it.
 */
final class DecisionRules {
 private DecisionRules(){}
 private static final String CHOICE="DIRECTOR|HR|EITHER";
 static final SettingSpec RECRUITMENT=SettingSpec.text("recruitment_approver","Who decides vacancies, posts, the staffing plan and job offers",
  "Qui décide des offres d’emploi, des postes, du plan d’effectifs et des propositions d’embauche","DIRECTOR",2,8,CHOICE);
 /** EITHER is shipped: a director who is also a head would otherwise have nobody to decide their own leave. */
 static final SettingSpec HEAD_LEAVE=SettingSpec.text("head_leave_approver","Who decides the leave of a head of department or assistant",
  "Qui décide du congé d’un chef de service ou de son adjoint","EITHER",2,8,CHOICE);
 /** HEAD is shipped: the person who plans the week answers. Without a head, or while the head is away, the director does, so a request never waits for nobody. */
 static final SettingSpec STAFF_LEAVE=SettingSpec.text("staff_leave_approver","Who decides the leave of staff",
  "Qui décide des congés du personnel","HEAD",2,8,"HEAD|HR");
 /** Who reads and treats a blood exposure report: a colleague's health matter, so the medical director is shipped and a change needs two people. */
 static final SettingSpec EXPOSURE=SettingSpec.governedChoice("exposure_report_reader","Who reads and treats blood exposure reports of staff",
  "Qui lit et prend en charge les déclarations d’exposition au sang du personnel","MEDICAL_DIRECTOR","MEDICAL_DIRECTOR|HR|EITHER");
 private static final String LEADER="(DIRECTOR|HR|ADMINISTRATOR|MEDICAL_DIRECTOR)";
 /**
  * The leaders who decide staff changes: dated changes of a file, a new staff record, the removal of a record, a resignation or a transfer asked for.
  * The hospital picks one or more (owner, 28 December 2026). The director and the HR manager are shipped: they hold the approval today.
  */
 static final SettingSpec STAFF_CHANGES=SettingSpec.text("staff_change_approvers","Leaders who approve staff changes and new staff records",
  "Responsables qui approuvent les changements de personnel et les nouvelles fiches","DIRECTOR,HR",2,44,LEADER+"(,"+LEADER+"){0,3}");
 /** The tiles at the top of the director's home, in the order they stand. It opens no figure: a tile the person has no right for stays away. */
 private static final String TILE="(WAITING|CASH_YESTERDAY|BEDS|SAFETY)";
 static final SettingSpec DIRECTOR_TILES=SettingSpec.text("director_home_tiles","Figures at the top of the director's home, in order",
  "Chiffres en haut de l’accueil du directeur, dans l’ordre","WAITING,CASH_YESTERDAY,BEDS,SAFETY",4,34,TILE+"(,"+TILE+"){0,3}");
 static final List<SettingSpec> SPECS=List.of(RECRUITMENT,HEAD_LEAVE,STAFF_LEAVE,EXPOSURE,STAFF_CHANGES,DIRECTOR_TILES);

 private static boolean treats(String choice,Actor a){
  boolean medical=a.has(Perm.EXPOSURE_TREAT)&&!"HR".equals(choice),hr=a.approvesAsHr()&&!"MEDICAL_DIRECTOR".equals(choice);
  return medical||hr;
 }
 /** The job the hospital chose for blood exposure reports, or the health service's own right. Inside the scope. */
 static boolean treatsExposures(Db db,Actor a){return a.has(Perm.CONFIDENTIAL_READ)||treats(choice(db,EXPOSURE),a);}
 static Collection<Job> exposureJobs(Db db){
  return switch(choice(db,EXPOSURE)){case "HR"->EnumSet.of(Job.HR);case "EITHER"->EnumSet.of(Job.MEDICAL_DIRECTOR,Job.HR);default->EnumSet.of(Job.MEDICAL_DIRECTOR);};
 }
 /**
  * Nobody opens these files for themselves: a person who would read them under the new value, and does not now, neither proposes nor approves it. Holds for
  * the blood exposure reports and for the confidential staff files that hr_occupational_health_visible_to_hr opens to Human Resources.
  */
 static void noOwnGain(Db db,Actor a,SettingSpec s,Object value){
  if(s==EXPOSURE&&treats((String)value,a)&&!treatsExposures(db,a))throw new Violation("own_access_forbidden");
  if(s==STAFF_CHANGES&&picked((String)value).stream().anyMatch(a.leaderJobs()::contains)&&staffChangeJob(db,a).isEmpty())throw new Violation("own_access_forbidden");
  if("hr_occupational_health_visible_to_hr".equals(s.key())&&value instanceof Number n&&n.longValue()!=0&&a.humanResources()&&!db.confidentialAllowed(a))throw new Violation("own_access_forbidden");
 }

 // ---------------------------------------------------------------- staff changes, and who stands in for the director (V1571)
 private static Set<String> picked(String value){return new java.util.LinkedHashSet<>(Arrays.asList(value.split(",")));}
 /** The caller stands in for the director now: by the mark of their sign-in, or by an earlier record of this service that still runs (V1572). Asked at every decision, so the right ends with the period. */
 private static boolean standsIn(Db db,String decision){
  return Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.stands_in_for_director(?)",Boolean.class,decision));
 }
 /** For which of the jobs the hospital picked the caller decides a staff change; empty when for none. Inside the scope. The database works it out again. */
 static Optional<String> staffChangeJob(Db db,Actor a){
  Set<String> picked=picked(choice(db,STAFF_CHANGES)),held=a.leaderJobs();
  Optional<String> own=picked.stream().filter(held::contains).findFirst();
  return own.isPresent()||!picked.contains("DIRECTOR")||!standsIn(db,"STAFF_CHANGES")?own:Optional.of("STAND_IN");
 }
 static boolean decidesStaffChanges(Db db,Actor a){return staffChangeJob(db,a).isPresent();}
 /** Returns the job the decision is taken for, for its audit record; refuses with a detail that says that the hospital picks the leaders. */
 static String requireStaffChanges(Db db,Actor a){
  return staffChangeJob(db,a).orElseThrow(()->new Violation("permission_denied",List.of("STAFF_CHANGE_APPROVERS")));
 }
 /** Where a leader without the pages of Human Resources reads and decides what waits for them. */
 static final String WAITING_PAGE="/workforce/hr/waiting";
 /** Tells the leaders the hospital picked that a staff change waits, and whoever stands in for the director. {@code link} is the page of Human Resources. */
 static void askForStaffChange(Db db,Actor a,UUID cmd,DecisionNotices.Matter what,UUID request,String link){
  Set<String> picked=picked(choice(db,STAFF_CHANGES));
  for(String j:picked){Job job=Job.valueOf(j);DecisionNotices.ask(db,a,cmd,what,request,job==Job.HR||job==Job.DIRECTOR?link:WAITING_PAGE,EnumSet.of(job),DecisionNotices.STAFF_CHANGES);}
  if(picked.contains("DIRECTOR"))askStandIns(db,a,cmd,what,"STAFF_CHANGES");
 }
 /** The people of the earlier records. Whoever was named in the one step is told with the director: the notice carries the decision, and the notification service knows them (stand_in_holders). */
 private static void askStandIns(Db db,Actor a,UUID cmd,DecisionNotices.Matter what,String decision){
  for(var r:db.rows("SELECT user_ref FROM medicuria_hr.director_stand_ins WHERE ended_at IS NULL AND clock_timestamp()>=begins_at AND clock_timestamp()<ends_at AND ?=ANY(decisions)",decision))
   if(!a.id().equals(r.get("userRef")))DecisionNotices.askPerson(db,a,cmd,what,(UUID)r.get("userRef"),WAITING_PAGE);
 }

 /** The steps of the staff records register that are decisions about recruitment; every other step keeps its own right. */
 private static final Map<String,Set<String>> RECRUITMENT_STEPS=Map.of("vacancies",Set.of("approve","reject"),"establishment",Set.of("approve","freeze","thaw"),
  "workforce-plan",Set.of("approve","reject"),"offers",Set.of("approve"));
 static boolean recruitmentStep(String kind,String action){return RECRUITMENT_STEPS.getOrDefault(kind,Set.of()).contains(action);}

 private static String choice(Db db,SettingSpec s){return FacilitySettings.text(FacilitySettings.current(db),s.key());}
 private static boolean allowed(String choice,boolean director,boolean hr){
  return switch(choice){case "HR"->hr;case "EITHER"->director||hr;default->director;};
 }
 /** Whom a notice about a waiting request goes to, by the same choice. */
 private static Collection<Job> jobs(String choice){return switch(choice){case "HR"->EnumSet.of(Job.HR);case "EITHER"->EnumSet.of(Job.DIRECTOR,Job.HR);default->EnumSet.of(Job.DIRECTOR);};}
 static Collection<Job> recruitmentJobs(Db db){return jobs(choice(db,RECRUITMENT));}
 /** Tells whoever decides this leave that it waits: the head by name, else the director and Human Resources. {@code asker} never decides and is not told. */
 static void askForLeave(Db db,Actor a,UUID cmd,DecisionNotices.Matter what,UUID request,Object staff,Object department){
  String link="/workforce/hr/list/leave/"+request;
  if(DepartmentService.posts(db,a).containsKey(String.valueOf(staff))){askLeave(db,a,cmd,what,request,link,jobs(choice(db,HEAD_LEAVE)));return;}
  if(!"HEAD".equals(choice(db,STAFF_LEAVE))){DecisionNotices.ask(db,a,cmd,what,request,link,EnumSet.of(Job.HR));return;}
  Optional<UUID> head=DepartmentService.leadAccount(db,department);
  if(head.isPresent()&&!head.get().equals(a.id()))DecisionNotices.askPerson(db,a,cmd,what,head.get(),link);
  else askLeave(db,a,cmd,what,request,link,head.isPresent()?EnumSet.of(Job.HR):EnumSet.of(Job.DIRECTOR,Job.HR));
 }
 /** Where the director is asked about leave, whoever stands in for them is asked too. */
 private static void askLeave(Db db,Actor a,UUID cmd,DecisionNotices.Matter what,UUID request,String link,Collection<Job> jobs){
  DecisionNotices.ask(db,a,cmd,what,request,link,jobs,DecisionNotices.LEAVE);
  if(jobs.contains(Job.DIRECTOR))askStandIns(db,a,cmd,what,"LEAVE");
 }
 /** The director's side is the narrow right m24:recruitment_decide; the side of Human Resources is m24:staff_approve. */
 static boolean decidesRecruitment(Db db,Actor a){return allowed(choice(db,RECRUITMENT),a.has(Perm.RECRUITMENT_DECIDE),a.approvesAsHr());}
 static void requireRecruitment(Db db,Actor a){
  // the detail tells the refused person whom the hospital has chosen
  if(!decidesRecruitment(db,a))throw new Violation("permission_denied",List.of("RECRUITMENT_APPROVER_"+choice(db,RECRUITMENT)));
 }
 /** The director's side is m24:department_head_manage, or standing in for the director. Over the leave of other staff it counts only where no head can answer (leaveRight). */
 private static boolean directorForLeave(Db db,Actor a){return a.has(Perm.DEPARTMENT_HEAD_MANAGE)||standsIn(db,"LEAVE");}
 /**
  * Whose leave the caller decides, worked out once for a whole list. Leading a department is a relationship to that department only, so it opens
  * no other leave. Whether the leave is the caller's own, or was asked by the caller, is checked beside it and is never a setting.
  */
 record LeaveRight(Map<String,String> posts,boolean heads,boolean all,boolean director,DepartmentService.LeaveDesks desks){
  boolean over(Object staff,Object department){
   if(posts.containsKey(String.valueOf(staff)))return heads;
   String d=String.valueOf(department);
   return all||desks.mine().contains(d)||director&&desks.withoutHead().contains(d);
  }
  boolean none(){return !heads&&!all&&desks.mine().isEmpty()&&!(director&&!desks.withoutHead().isEmpty());}
 }
 static LeaveRight leaveRight(Db db,Actor a){
  boolean byHead="HEAD".equals(choice(db,STAFF_LEAVE)),director=directorForLeave(db,a);
  return new LeaveRight(DepartmentService.posts(db,a),allowed(choice(db,HEAD_LEAVE),director,a.has(Perm.LEAVE_DECIDE)),a.has(Perm.LEAVE_DECIDE),byHead&&director,
   byHead?DepartmentService.leaveDesks(db,a):new DepartmentService.LeaveDesks(Set.of(),Set.of()));
 }
 /** Refuses with a detail that says whom the hospital has chosen. A file the caller cannot see gives no department, so only Human Resources passes. */
 static void requireLeave(Db db,Actor a,Object staff){
  var file=db.rows("SELECT department_id FROM medicuria_hr.staff WHERE id=?",staff);
  LeaveRight right=leaveRight(db,a);
  if(right.over(staff,file.isEmpty()?null:file.getFirst().get("departmentId")))return;
  boolean leads=right.posts().containsKey(String.valueOf(staff));
  throw new Violation("permission_denied",List.of(leads?"HEAD_LEAVE_APPROVER_"+choice(db,HEAD_LEAVE):"STAFF_LEAVE_APPROVER_"+choice(db,STAFF_LEAVE)));
 }
}
