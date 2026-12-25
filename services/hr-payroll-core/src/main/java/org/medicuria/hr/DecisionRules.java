package org.medicuria.hr;

import java.util.Collection;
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
 static final SettingSpec RECRUITMENT=SettingSpec.text("recruitment_approver","Who decides vacancies, posts, the staffing plan and job offers: DIRECTOR (hospital director), HR (human resources) or EITHER",
  "Qui décide des offres d’emploi, des postes, du plan d’effectifs et des propositions d’embauche : DIRECTOR (directeur de l’hôpital), HR (ressources humaines) ou EITHER (l’un ou l’autre)","DIRECTOR",2,8,CHOICE);
 /** EITHER is shipped: a director who is also a head would otherwise have nobody to decide their own leave. */
 static final SettingSpec HEAD_LEAVE=SettingSpec.text("head_leave_approver","Who decides the leave of a head of department or assistant: DIRECTOR (hospital director), HR (human resources) or EITHER",
  "Qui décide du congé d’un chef de service ou de son adjoint : DIRECTOR (directeur de l’hôpital), HR (ressources humaines) ou EITHER (l’un ou l’autre)","EITHER",2,8,CHOICE);
 /** HEAD is shipped: the person who plans the week answers. Without a head, or while the head is away, the director does, so a request never waits for nobody. */
 static final SettingSpec STAFF_LEAVE=SettingSpec.text("staff_leave_approver","Who decides the leave of staff: HEAD (head of the department; the hospital director where there is no head; human resources always can) or HR (human resources only)",
  "Qui décide des congés du personnel : HEAD (chef du service ; le directeur de l’hôpital s’il n’y a pas de chef ; les ressources humaines le peuvent toujours) ou HR (ressources humaines seulement)","HEAD",2,8,"HEAD|HR");
 /** Who reads and treats a blood exposure report: a colleague's health matter, so the medical director is shipped and a change needs two people. */
 static final SettingSpec EXPOSURE=SettingSpec.governedChoice("exposure_report_reader","Who reads and treats blood exposure reports of staff: MEDICAL_DIRECTOR (medical director), HR (human resources) or EITHER",
  "Qui lit et prend en charge les déclarations d’exposition au sang du personnel : MEDICAL_DIRECTOR (directeur médical), HR (ressources humaines) ou EITHER (l’un ou l’autre)","MEDICAL_DIRECTOR","MEDICAL_DIRECTOR|HR|EITHER");
 static final List<SettingSpec> SPECS=List.of(RECRUITMENT,HEAD_LEAVE,STAFF_LEAVE,EXPOSURE);

 private static boolean treats(String choice,Actor a){
  boolean medical=a.has(Perm.EXPOSURE_TREAT)&&!"HR".equals(choice),hr=a.has(Perm.STAFF_APPROVE)&&!"MEDICAL_DIRECTOR".equals(choice);
  return medical||hr;
 }
 /** The job the hospital chose for blood exposure reports, or the health service's own right. Inside the scope. */
 static boolean treatsExposures(Db db,Actor a){return a.has(Perm.CONFIDENTIAL_READ)||treats(choice(db,EXPOSURE),a);}
 static Collection<Job> exposureJobs(Db db){
  return switch(choice(db,EXPOSURE)){case "HR"->EnumSet.of(Job.HR);case "EITHER"->EnumSet.of(Job.MEDICAL_DIRECTOR,Job.HR);default->EnumSet.of(Job.MEDICAL_DIRECTOR);};
 }
 /** Nobody opens these reports for themselves: a person who would read them under the new choice, and does not now, neither proposes nor approves it. */
 static void noOwnGain(Db db,Actor a,SettingSpec s,Object value){
  if(s==EXPOSURE&&treats((String)value,a)&&!treatsExposures(db,a))throw new Violation("own_access_forbidden");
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
  if(DepartmentService.posts(db,a).containsKey(String.valueOf(staff))){DecisionNotices.ask(db,a,cmd,what,request,link,jobs(choice(db,HEAD_LEAVE)));return;}
  if(!"HEAD".equals(choice(db,STAFF_LEAVE))){DecisionNotices.ask(db,a,cmd,what,request,link,EnumSet.of(Job.HR));return;}
  Optional<UUID> head=DepartmentService.leadAccount(db,department);
  if(head.isPresent()&&!head.get().equals(a.id()))DecisionNotices.askPerson(db,a,cmd,what,head.get(),link);
  else DecisionNotices.ask(db,a,cmd,what,request,link,head.isPresent()?EnumSet.of(Job.HR):EnumSet.of(Job.DIRECTOR,Job.HR));
 }
 /** The director's side is the narrow right m24:recruitment_decide; the side of Human Resources is m24:staff_approve. */
 static boolean decidesRecruitment(Db db,Actor a){return allowed(choice(db,RECRUITMENT),a.has(Perm.RECRUITMENT_DECIDE),a.has(Perm.STAFF_APPROVE));}
 static void requireRecruitment(Db db,Actor a){
  // the detail tells the refused person whom the hospital has chosen
  if(!decidesRecruitment(db,a))throw new Violation("permission_denied",List.of("RECRUITMENT_APPROVER_"+choice(db,RECRUITMENT)));
 }
 /** The director's side is m24:department_head_manage. Over the leave of other staff it counts only where no head can answer (leaveRight). */
 static boolean decidesHeadLeave(Db db,Actor a){return allowed(choice(db,HEAD_LEAVE),a.has(Perm.DEPARTMENT_HEAD_MANAGE),a.has(Perm.LEAVE_DECIDE));}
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
  boolean byHead="HEAD".equals(choice(db,STAFF_LEAVE));
  return new LeaveRight(DepartmentService.posts(db,a),decidesHeadLeave(db,a),a.has(Perm.LEAVE_DECIDE),byHead&&a.has(Perm.DEPARTMENT_HEAD_MANAGE),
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
