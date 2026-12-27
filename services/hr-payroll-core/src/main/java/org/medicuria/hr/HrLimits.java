package org.medicuria.hr;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.medicuria.hr.domain.Domain.*;

/**
 * Two groups of hospital settings (registers/facility-settings.d/hr-second-person.json and hr-limits.json). Every default is the value that was
 * fixed in code before.
 * Second person: the database reads the setting and stamps the choice on each row (V1563); the services here read only that stamp. Nobody decides
 * about themselves, whatever the setting says, and changing one of these settings itself takes a second person. Account links and overtime have no such setting.
 */
final class HrLimits {
 private HrLimits(){}
 private static SettingSpec second(String key,String en,String fr){return SettingSpec.governedYes(key,en,fr);}
 static final List<SettingSpec> SPECS=List.of(
  second("start_work_second_person_required","A second person must approve that somebody starts work or comes back","Une seconde personne doit approuver un début ou une reprise de travail"),
  second("transfer_second_person_required","A second person must approve a move to another department or post","Une seconde personne doit approuver un changement de service ou de poste"),
  second("suspension_second_person_required","A second person must approve a suspension and its end","Une seconde personne doit approuver une suspension et sa fin"),
  second("contract_second_person_required","A second person must approve a contract","Une seconde personne doit approuver un contrat"),
  // V1565: three groups, so that a hospital answers three questions and not twelve.
  second("people_second_person_required","A second person must approve a planned headcount, the end of a contract, the closing of a department and a finished onboarding checklist","Une seconde personne doit approuver un effectif prévu, la fin d’un contrat, la fermeture d’un service et une intégration terminée"),
  second("roster_second_person_required","A second person must approve rosters and worked hours","Une seconde personne doit approuver les plannings et les heures travaillées"),
  second("pay_second_person_required","A second person must approve salary grades, allowance types, overtime rates and bank file layouts, and confirm that salaries were paid","Une seconde personne doit approuver les grades de salaire, les types de prime, les taux d’heures supplémentaires et les formats de fichier bancaire, et confirmer que les salaires sont payés"),
  second("qualification_second_person_required","A second person must check a licence or qualification that Human Resources entered","Une seconde personne doit vérifier une autorisation ou un diplôme saisi par les Ressources humaines"),
  SettingSpec.number("attendance_late_tolerance_minutes","Minutes after the start of a shift before an arrival counts as late","Minutes après le début du poste avant qu’une arrivée compte comme un retard",0,0,120),
  SettingSpec.number("staff_date_max_days_ahead","How far ahead a hire date or a change of employment may be, in days","Avance maximale d’une date d’embauche ou d’un changement d’emploi, en jours",366,1,1095),
  SettingSpec.number("visitor_pass_max_days_ahead","How far ahead a visitor pass may start, in days","Avance maximale du début d’un laissez-passer visiteur, en jours",30,0,365),
  SettingSpec.number("visitor_pass_max_hours_back","How far back a visitor pass may start, in hours","Recul maximal du début d’un laissez-passer visiteur, en heures",24,0,168),
  SettingSpec.number("roster_max_days","Longest roster, in days","Durée maximale d’un planning, en jours",63,7,186),
  SettingSpec.number("shift_min_minutes","Shortest shift, in minutes","Durée minimale d’un poste, en minutes",30,15,240),
  SettingSpec.number("shift_max_minutes","Longest shift, in minutes","Durée maximale d’un poste, en minutes",960,240,1440),
  SettingSpec.number("on_duty_window_hours","Hours after which somebody who never clocked out is no longer counted as on duty","Heures après lesquelles une personne sans pointage de sortie n’est plus comptée en service",24,1,72),
  SettingSpec.number("shift_clock_in_window_hours","How long before a shift an arrival still counts for that shift, in hours","Combien d’heures avant un poste une arrivée compte encore pour ce poste",12,1,24));

 /** The number in force. Call inside the scoped transaction that uses it. */
 static int number(Db db,String key){return (int)FacilitySettings.number(FacilitySettings.current(db),key);}
 /** Whether the one who asked for this change may also decide it. The leaving has its own path (LeavingService). */
 static boolean askerMayDecide(Map<String,Object> change){return oneIsEnough(change)&&!ChangeKind.TERMINATE.name().equals(change.get("kind"));}
 /**
  * The one who asked decides alone, as the stamp allows. Both files need a linked account, or nobody can tell whether it is their own (V1563): then a
  * second person decides, and the refusal says why.
  */
 static void alone(Db db,boolean stampAllows,Object staffId){
  if(!stampAllows)throw new Violation("approver_must_be_independent");
  if(!mayBeAlone(db,staffId))throw new Violation("second_person_no_account");
 }
 static boolean mayBeAlone(Db db,Object staffId){return Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.one_person_may_decide(?)",Boolean.class,(UUID)staffId));}
 /**
  * V1565, the three groups: true when the one who made this row decides it alone. Refused with the caller's own code when the stamp asks for a second
  * person, and always when the row concerns the decider or nobody can tell. The database gives the same answer (alone_refused) and checks it again.
  * The table name is a constant of the caller, never input.
  */
 static boolean alone(Db db,Actor a,String table,Map<String,Object> row,Object maker,String code){
  if(!a.id().equals(maker))return false;
  if(!oneIsEnough(row))throw new Violation(code);
  String why=aloneRefused(db,table,row.get("id"));
  if(why!=null)throw new Violation("OWN".equals(why)?"decider_is_subject":"second_person_no_account");
  return true;
 }
 /** For a list: whether this reader may decide the row, as far as the second person goes. */
 static boolean mayDecide(Db db,Actor a,String table,Map<String,Object> row,Object maker){
  return !a.id().equals(maker)||oneIsEnough(row)&&aloneRefused(db,table,row.get("id"))==null;
 }
 private static String aloneRefused(Db db,String table,Object id){
  return db.jdbc.queryForObject("SELECT medicuria_hr.alone_refused(?::text,to_jsonb(t)) FROM medicuria_hr."+table+" t WHERE t.id=?",String.class,table,id);
 }
 /** The choice stamped on a contract or a qualification when it was made. */
 static boolean oneIsEnough(Map<String,Object> row){return Boolean.TRUE.equals(row.get("singlePersonAllowed"));}
}
