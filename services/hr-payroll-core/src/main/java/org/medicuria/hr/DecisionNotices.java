package org.medicuria.hr;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.ChangeKind;

/**
 * Tells the person who asked that their request is decided, and whoever may decide it that it waits. The notice is a row written in the
 * transaction of the step (V1547, V1548) and sent later by {@link DecisionNoticeWorker}. It names the matter and the answer; the amount, the
 * reason and the names of people are read on the page itself.
 */
final class DecisionNotices {
 private DecisionNotices(){}
 private static final DateTimeFormatter DAY=DateTimeFormatter.ofPattern("dd/MM/yyyy");
 /** What was decided, in both languages, as it stands in front of "approved" or "refused"; {@code feminine} is for the French ending. */
 record Matter(String en,String fr,boolean feminine){}
 static final Matter HEADCOUNT=new Matter("Number of posts","Effectif d’un poste",false),RUN=new Matter("Payroll run","Paie",true),
  HELD_PAY=new Matter("Pay held for another approver","Paie en attente d’un autre approbateur",true),
  HEAD=new Matter("Head of department","Chef de service",false),ASSISTANT=new Matter("Assistant head of department","Adjoint au chef de service",false),
 CONTRACT=new Matter("Contract","Contrat",false),
  REMOVAL=new Matter("Staff record to delete","Fiche du personnel à supprimer",true),
  CONTRACT_END=new Matter("End of contract","Fin de contrat",true),UNIT_CLOSE=new Matter("Closing of a unit","Fermeture d’un service",true);
 /** The dated changes of a staff file that a second person decides: each kind by its own name. */
 static final Map<ChangeKind,Matter> CHANGE=Map.of(ChangeKind.ACTIVATE,new Matter("Start of work","Prise de service",true),ChangeKind.SUSPEND,new Matter("Suspension","Suspension",true),ChangeKind.REINSTATE,new Matter("Return from suspension","Retour de suspension",false),
  ChangeKind.TRANSFER,new Matter("Transfer","Mutation",true),ChangeKind.TERMINATE,new Matter("End of employment","Fin d’emploi",true),ChangeKind.REHIRE,new Matter("Rehire","Réembauche",true));
 /** What a person asked about themselves (SelfRequestService). */
 static final Map<String,Matter> OWN=Map.of("CARD_LOST",new Matter("Card reported lost","Badge déclaré perdu",false),"ATTENDANCE_CORRECTION",new Matter("Clock correction","Correction de pointage",true),
  "PAY_QUERY",new Matter("Question about pay","Question sur la paie",true),"RESIGNATION",new Matter("Resignation","Démission",true),"TRANSFER",new Matter("Transfer asked by the person","Mutation demandée par la personne",true),
  "OVERTIME",new Matter("Overtime","Heures supplémentaires",true),"BADGE_NEW",new Matter("New badge","Nouveau badge",false));
 /** The jobs that hold the deciding rights. The notification service finds who holds a job now, and a hospital can name other jobs there. */
 enum Job{
  DIRECTOR("JOB_HOSPITAL_DIRECTOR"),HR("JOB_HR_OFFICER"),PAYROLL("JOB_PAYROLL_OFFICER"),ADMINISTRATOR("JOB_IT_ADMINISTRATOR"),MEDICAL_DIRECTOR("JOB_MEDICAL_DIRECTOR");
  final String code;Job(String code){this.code=code;}
 }
 /** The records of the register that the hospital decides through a request (DecisionRules); the other lists show their own state. */
 static final Map<String,Matter> RECORDS=Map.of("vacancies",new Matter("Vacancy","Offre d’emploi",true),"establishment",new Matter("Request for posts","Demande de postes",true),
  "workforce-plan",new Matter("Staffing plan","Plan d’effectifs",false),"offers",new Matter("Job offer","Proposition d’embauche",true));
 /** Names the matter only: who was exposed and to what is read on the page, by the job the hospital chose. */
 static final Matter EXPOSURE=new Matter("Blood exposure report","Déclaration d’exposition au sang",true);
 static Matter leave(Object from,Object to){
  String a=DAY.format(LocalDate.parse(String.valueOf(from))),b=DAY.format(LocalDate.parse(String.valueOf(to)));
  return new Matter("Leave from "+a+" to "+b,"Congé du "+a+" au "+b,false);
 }

 /** The two languages of a text stand side by side with " / ": the notification service keeps a text on one line, so a line break would be lost. */
 static final String OR=" / ";
 /** One notice for each person, never for the one who decided. A person without a sign-in (null) is left out. */
 static void tell(Db db,Actor a,UUID cmd,Matter what,boolean approved,String link,Object... people){
  String title=what.en()+(approved?": approved":": refused")+" / "+what.fr()+(approved?" : approuvé":" : refusé")+(what.feminine()?"e":"");
  String body=(approved?"Your request was approved.":"Your request was refused. Open the page to read the reason.")+OR+
   (approved?"Votre demande a été approuvée.":"Votre demande a été refusée. Ouvrez la page pour lire le motif.");
  for(Object p:new LinkedHashSet<>(Arrays.asList(people)))if(p!=null&&!p.equals(a.id()))write(db,a,cmd,(UUID)p,null,title,body,link);
 }
 /**
  * Where a job reads and decides the request. The director has every kind of request on the Approvals page, which opens the one with this id; everybody
  * else has the given page. The id is the one of GET /pending-decisions; null for a matter that this list does not hold: then the list opens.
  * The id stands in the path, because the database takes no "?" in an address (V1547).
  */
 static String pageOf(Job job,UUID request,String link){
  return job!=Job.DIRECTOR?link:"/workforce/hr/approval"+(request==null?"":"/"+request);
 }
 /** The director's decisions that Human Resources ask for, by the codes of who stands in for the director (services/identity/db/director_stand_in_v1.sql). */
 static final String STAFF_CHANGES="STAFF_CHANGES",LEAVE="LEAVE",RECRUITMENT="RECRUITMENT",PAYROLL="PAYROLL";
 /** Tells the jobs that may decide it that the request waits. Whoever stands in for the director is not told: it is not one of the decisions they can be given. */
 static void ask(Db db,Actor a,UUID cmd,Matter what,UUID request,String link,Collection<Job> jobs){ask(db,a,cmd,what,request,link,jobs,null);}
 /** The same; {@code decision}: whoever stands in for the director for exactly this decision is told with them. */
 static void ask(Db db,Actor a,UUID cmd,Matter what,UUID request,String link,Collection<Job> jobs,String decision){
  for(Job j:jobs)write(db,a,cmd,null,j,j==Job.DIRECTOR?decision:null,ASK_EN+what.en()+" / "+ASK_FR+what.fr(),ASK_BODY,pageOf(j,request,link));
 }
 /** What payroll prepares in numbers: one notice a day for each kind, however many are asked, or fifty bonuses would be fifty messages. */
 static final Matter PAY_CHANGES=new Matter("Pay changes","Changements de paie",false),PAY_GRADES=new Matter("Salary grades","Grades de salaire",false),
  GRADES_OF_PEOPLE=new Matter("Grades of staff","Grades du personnel",false),BANK_FORMATS=new Matter("Bank file formats","Formats de fichier bancaire",false),
  ALLOWANCES=new Matter("Allowances","Indemnités",true),OVERTIME_RATES=new Matter("Overtime rates","Taux des heures supplémentaires",false);
 /** Tells the director once a day that something of this kind waits; the page lists them all. The day is the hospital's. */
 static void askOnceADay(Db db,Actor a,Matter kind,String decision){
  UUID id=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+LocalDate.ofInstant(db.clock.instant(),db.zone())+"|waits|"+kind.en()).getBytes(StandardCharsets.UTF_8));
  db.jdbc.update("INSERT INTO medicuria_hr.decision_notices(id,cell_id,facility_id,recipient,recipient_job,decision,decided_by,title,body,link) VALUES (?,?,?,NULL,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
   id,a.cell(),a.facility(),Job.DIRECTOR.code,decision,a.id(),ASK_EN+kind.en()+" / "+ASK_FR+kind.fr(),
   "Open the page to read what waits and decide. You get this message once a day."+OR+"Ouvrez la page pour lire ce qui attend et décider. Vous recevez ce message une fois par jour.",pageOf(Job.DIRECTOR,null,null));
 }
 static final Matter RUN_CHECK=new Matter("Payroll run to check before its approval","Paie à contrôler avant son approbation",true);
 /** The check of a 3-step run. It opens the run itself: the approvals list holds a run only after its check. The words say what the check costs. */
 static void askCheck(Db db,Actor a,UUID cmd,UUID run){
  for(Job j:List.of(Job.HR,Job.DIRECTOR))write(db,a,cmd,null,j,j==Job.DIRECTOR?PAYROLL:null,ASK_EN+RUN_CHECK.en()+" / "+ASK_FR+RUN_CHECK.fr(),
   "Whoever checks it cannot approve it afterwards: another person does."+OR+"La personne qui la contrôle ne peut pas l’approuver ensuite : une autre personne le fait.","/workforce/hr/payroll/runs/"+run);
 }
 /** The pay day comes near and no pay of the month was sent for approval. The id names the pay day, so the month has one message however often this runs. */
 static int payDay(Db db,Actor a,LocalDate day){
  UUID id=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+day+"|pay-day").getBytes(StandardCharsets.UTF_8));
  return db.jdbc.update("INSERT INTO medicuria_hr.decision_notices(id,cell_id,facility_id,recipient,recipient_job,decision,decided_by,title,body,link) VALUES (?,?,?,NULL,?,NULL,?,?,?,?) ON CONFLICT DO NOTHING",
   id,a.cell(),a.facility(),Job.PAYROLL.code,a.id(),"Salaries are planned for "+DAY.format(day)+" / Les salaires sont prévus pour le "+DAY.format(day),
   "The pay of this month is not sent for approval yet. Open the page to prepare it."+OR+"La paie de ce mois n’est pas encore soumise à approbation. Ouvrez la page pour la préparer.","/workforce/hr/payroll");
 }
 /** The same for one person: the head of the department, whose post is a relationship and not a job. */
 static void askPerson(Db db,Actor a,UUID cmd,Matter what,UUID person,String link){
  write(db,a,cmd,person,null,ASK_EN+what.en()+" / "+ASK_FR+what.fr(),ASK_BODY,link);
 }
 private static final String ASK_EN="Waits for your decision: ",ASK_FR="Attend votre décision : ",
  ASK_BODY="Somebody asked for this. Open the page to read it and decide."+OR+"Quelqu’un a fait cette demande. Ouvrez la page pour la lire et décider.";
 /** After a transfer: what the person may open is decided in Administration, never by HR, so the administrators are asked to look at it. */
 static void checkJob(Db db,Actor a,UUID cmd,Object staffNumber){
  write(db,a,cmd,null,Job.ADMINISTRATOR,"Check this person’s job: "+staffNumber+" / Vérifiez la fonction de cette personne : "+staffNumber,
   "This person moved to another department or post. Their sign-in still has the rights of the earlier job. Check the job on Staff accounts."+OR
   +"Cette personne a changé de service ou de poste. Sa connexion garde les droits de l’ancienne fonction. Vérifiez la fonction dans Comptes du personnel.","/workforce/access/workforce-accounts");
 }
 /** Tells the person that their approved leave was ended early; lastDay is null when the whole leave was cancelled. */
 static void leaveEnded(Db db,Actor a,UUID cmd,Object from,Object to,LocalDate lastDay,Object person){
  if(person==null||person.equals(a.id()))return;
  Matter leave=leave(from,to);
  write(db,a,cmd,(UUID)person,null,leave.en()+(lastDay==null?": cancelled":": ends on "+DAY.format(lastDay))+" / "+leave.fr()+(lastDay==null?" : annulé":" : se termine le "+DAY.format(lastDay)),
   "The days you did not take are yours again. Open the page to read the reason."+OR+"Les jours non pris vous sont rendus. Ouvrez la page pour lire le motif.","/workforce/my-profile");
 }
 /** Tells the person that an earlier record of this service was ended early. Whoever is named now gets the message of the sign-in service. */
 static void standInEnded(Db db,Actor a,UUID cmd,UUID person){
  write(db,a,cmd,person,null,"You no longer stand in for the director / Vous ne remplacez plus le directeur",
   "Requests that wait are decided by the director again."+OR+"Les demandes en attente sont de nouveau décidées par le directeur.","/workforce/my-profile");
 }
 private static void write(Db db,Actor a,UUID cmd,UUID person,Job job,String title,String body,String link){write(db,a,cmd,person,job,null,title,body,link);}
 private static void write(Db db,Actor a,UUID cmd,UUID person,Job job,String decision,String title,String body,String link){
  // the same command, receiver and matter always give the same id, which is also the command id at the notification service
  UUID id=UUID.nameUUIDFromBytes((cmd+"|notice|"+(person==null?job.code:person)+"|"+title).getBytes(StandardCharsets.UTF_8));
  db.jdbc.update("INSERT INTO medicuria_hr.decision_notices(id,cell_id,facility_id,recipient,recipient_job,decision,decided_by,title,body,link) VALUES (?,?,?,?,?,?,?,?,?,?)",
   id,a.cell(),a.facility(),person,job==null?null:job.code,decision,a.id(),title,body,link);
 }
}
