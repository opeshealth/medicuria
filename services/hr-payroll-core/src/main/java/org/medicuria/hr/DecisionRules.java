package org.medicuria.hr;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.medicuria.hr.DecisionNotices.Job;
import org.medicuria.hr.domain.Domain.*;

/**
 * Who decides recruitment (vacancies, posts, staffing plan, offers) and the leave of a head or assistant: the hospital director, Human
 * Resources or either (registers/facility-settings.d/hr-who-decides.json). Nobody ever decides their own matter: that rule stays in each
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
 /** Who reads and treats a blood exposure report: a colleague's health matter, so the medical director is shipped and a change needs two people. */
 static final SettingSpec EXPOSURE=SettingSpec.governedChoice("exposure_report_reader","Who reads and treats blood exposure reports of staff: MEDICAL_DIRECTOR (medical director), HR (human resources) or EITHER",
  "Qui lit et prend en charge les déclarations d’exposition au sang du personnel : MEDICAL_DIRECTOR (directeur médical), HR (ressources humaines) ou EITHER (l’un ou l’autre)","MEDICAL_DIRECTOR","MEDICAL_DIRECTOR|HR|EITHER");
 static final List<SettingSpec> SPECS=List.of(RECRUITMENT,HEAD_LEAVE,EXPOSURE);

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
 static Collection<Job> leaveJobs(Db db,boolean leads){return leads?jobs(choice(db,HEAD_LEAVE)):EnumSet.of(Job.HR);}
 /** The director's side is the narrow right m24:recruitment_decide; the side of Human Resources is m24:staff_approve. */
 static boolean decidesRecruitment(Db db,Actor a){return allowed(choice(db,RECRUITMENT),a.has(Perm.RECRUITMENT_DECIDE),a.has(Perm.STAFF_APPROVE));}
 static void requireRecruitment(Db db,Actor a){
  // the detail tells the refused person whom the hospital has chosen
  if(!decidesRecruitment(db,a))throw new Violation("permission_denied",List.of("RECRUITMENT_APPROVER_"+choice(db,RECRUITMENT)));
 }
 /** The director's side is m24:department_head_manage, which gives no right over the leave of anybody else. */
 static boolean decidesHeadLeave(Db db,Actor a){return allowed(choice(db,HEAD_LEAVE),a.has(Perm.DEPARTMENT_HEAD_MANAGE),a.has(Perm.LEAVE_DECIDE));}
 static void requireLeave(Db db,Actor a,boolean leads){
  if(!leads)a.require(Perm.LEAVE_DECIDE);
  else if(!decidesHeadLeave(db,a))throw new Violation("permission_denied",List.of("HEAD_LEAVE_APPROVER_"+choice(db,HEAD_LEAVE)));
 }
}
