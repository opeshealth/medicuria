/**
 * Tasks of a hospital department (V1209): words and pure rules shared by the DepartmentTasks list, tested by tests/department_tasks.test.mjs.
 * The clinical service decides who may do what (it asks HR who leads the department); nothing here grants a right, and no person's account,
 * hospital or status is ever put in a request: a colleague is named by the HR staff id only.
 */
import {PRIORITIES,isId,type Locale} from "./task-direction.ts";

export type DepartmentTask={taskId:string;departmentId:string;description:string;instructions:string|null;priority:string;status:"PLANNED"|"ASSIGNED"|"PERFORMED"|"CANCELLED";
 dueAt:string;overdue:boolean;assignedStaffId:string|null;mine:boolean;startedAt:string|null;doneAt:string|null;doneNote:string|null;
 repeatInterval:"DAILY"|"WEEKLY"|null;repeatTotal:number|null;repeatIndex:number;repeatStopped:boolean;version:number};
export type Colleague={id:string;name:string};

/** Whom a task can be given to: working here now and holding an account (without one, nobody could see or finish it). */
export function assignable(items:unknown):Colleague[]{
 return (Array.isArray(items)?items:[]).filter(p=>p&&p.status==="ACTIVE"&&p.hasAccount===true&&isId(p.id))
  .map(p=>({id:String(p.id),name:`${p.givenName??""} ${p.familyName??""}`.trim()||String(p.staffNumber??"")}));
}

export type TaskForm={description:string;instructions:string;priority:string;dueAt:string;assignee:string;repeat:""|"DAILY"|"WEEKLY";times:string};
export const EMPTY_FORM:TaskForm={description:"",instructions:"",priority:"ROUTINE",dueAt:"",assignee:"",repeat:"",times:"7"};
/** The body of a new task, or the fields still to complete. */
export function createBody(f:TaskForm):{ok:true;body:Record<string,unknown>}|{ok:false;missing:(keyof TaskForm)[]}{
 const missing:(keyof TaskForm)[]=[];const what=f.description.trim(),how=f.instructions.trim(),times=Number(f.times);
 if(!what||what.length>500)missing.push("description");
 if(how.length>2000)missing.push("instructions");
 if(!PRIORITIES.some(p=>p.code===f.priority))missing.push("priority");
 if(!f.dueAt||Number.isNaN(Date.parse(f.dueAt)))missing.push("dueAt");
 if(f.assignee&&!isId(f.assignee))missing.push("assignee");
 if(f.repeat&&(!Number.isInteger(times)||times<2||times>366))missing.push("times");
 if(missing.length)return {ok:false,missing};
 return {ok:true,body:{description:what,priority:f.priority,dueAt:new Date(f.dueAt).toISOString(),...(how?{instructions:how}:{}),...(f.assignee?{assigneeStaffId:f.assignee.toLowerCase()}:{}),
  ...(f.repeat?{repeatInterval:f.repeat,repeatTotal:times}:{})}};
}

export type Step="unassigned"|"todo"|"started"|"done"|"cancelled";
export const stepOf=(t:Pick<DepartmentTask,"status"|"startedAt">):Step=>t.status==="PLANNED"?"unassigned":t.status==="PERFORMED"?"done":t.status==="CANCELLED"?"cancelled":t.startedAt?"started":"todo";
/** Which buttons a task offers. The person who holds it does the work; the head or assistant directs it. */
export function actionsOf(t:DepartmentTask,leads:boolean){
 const open=t.status==="PLANNED"||t.status==="ASSIGNED",held=t.status==="ASSIGNED"&&t.mine;
 return {start:held&&!t.startedAt,complete:held,assign:leads&&open,cancel:leads&&open,stopRepeating:leads&&open&&t.repeatInterval!==null&&!t.repeatStopped&&t.repeatIndex<(t.repeatTotal??0)};
}
/** Administrative reasons for withdrawing a task; the codes are those of the nursing reason list. */
export const CANCEL_REASONS=["ORDER_CHANGED","RESOURCE_UNAVAILABLE","DUPLICATE_TASK","ENTERED_IN_ERROR"] as const;

export const WORDS={
 en:{titleDept:"Department tasks",titleMine:"My department tasks",add:"Add a task",addTitle:"New department task",addHint:"For work of the department. Do not write a patient’s name here.",
  open:"Open",finished:"Finished",show:"Show",counts:"{open} open · {overdue} overdue · {unassigned} not assigned",none:"No open task.",noneFinished:"No finished task yet.",
  task:"Task",instructions:"Instructions",priority:"Priority",due:"Due",assignee:"Give to",nobody:"Nobody yet",repeat:"Repeat",once:"Only once",daily:"Every day",weekly:"Every week",times:"How many times in all",timesHint:"From 2 to 366. The next one appears when the present one is done.",
  save:"Save task",saving:"Saving…",missing:"Complete this field.",heldBy:"With",former:"Someone who has left the department",round:"{n} of {total}, {every}",stopped:"no longer repeats",
  start:"Start",complete:"Done",assign:"Assign",reassign:"Give to somebody else",withdraw:"Cancel task",stop:"Stop repeating",assignTitle:"Give this task to",withdrawTitle:"Cancel this task",reason:"Reason",choose:"Choose",
  completeTitle:"Record the task as done",note:"Note",startedAt:"Started",doneAt:"Done on",overdue:"Overdue",more:"Show more",refresh:"Refresh",retry:"Try again",loading:"Loading…",failed:"The tasks could not be loaded. ",
  staffFailed:"The staff of the department could not be read, so nobody can be chosen now. ",noStaff:"Nobody in this department has an account yet.",refused:"Not saved: ",
  savedAdd:"The task is saved.",savedStart:"You started the task.",savedComplete:"The task is done.",savedAssign:"The task is given to {name}.",savedWithdraw:"The task is cancelled.",savedStop:"The task no longer repeats.",
  steps:{unassigned:"Not assigned",todo:"To do",started:"Started",done:"Done",cancelled:"Cancelled"}},
 fr:{titleDept:"Tâches du département",titleMine:"Mes tâches de département",add:"Ajouter une tâche",addTitle:"Nouvelle tâche du département",addHint:"Pour le travail du département. N’écrivez pas ici le nom d’un patient.",
  open:"En cours",finished:"Terminées",show:"Afficher",counts:"{open} en cours · {overdue} en retard · {unassigned} non attribuées",none:"Aucune tâche en cours.",noneFinished:"Aucune tâche terminée.",
  task:"Tâche",instructions:"Consignes",priority:"Priorité",due:"Échéance",assignee:"Confier à",nobody:"Personne encore",repeat:"Répéter",once:"Une seule fois",daily:"Chaque jour",weekly:"Chaque semaine",times:"Nombre de fois au total",timesHint:"De 2 à 366. La suivante apparaît quand la tâche en cours est faite.",
  save:"Enregistrer la tâche",saving:"Enregistrement…",missing:"Complétez ce champ.",heldBy:"Confiée à",former:"Une personne qui a quitté le département",round:"{n} sur {total}, {every}",stopped:"ne se répète plus",
  start:"Commencer",complete:"Faite",assign:"Attribuer",reassign:"Confier à quelqu’un d’autre",withdraw:"Annuler la tâche",stop:"Ne plus répéter",assignTitle:"Confier cette tâche à",withdrawTitle:"Annuler cette tâche",reason:"Motif",choose:"Choisir",
  completeTitle:"Indiquer que la tâche est faite",note:"Remarque",startedAt:"Commencée",doneAt:"Faite le",overdue:"En retard",more:"Afficher plus",refresh:"Actualiser",retry:"Réessayer",loading:"Chargement…",failed:"Les tâches n’ont pas pu être chargées. ",
  staffFailed:"Le personnel du département n’a pas pu être lu ; personne ne peut être choisi pour l’instant. ",noStaff:"Personne dans ce département n’a encore de compte.",refused:"Non enregistré : ",
  savedAdd:"La tâche est enregistrée.",savedStart:"Vous avez commencé la tâche.",savedComplete:"La tâche est faite.",savedAssign:"La tâche est confiée à {name}.",savedWithdraw:"La tâche est annulée.",savedStop:"La tâche ne se répète plus.",
  steps:{unassigned:"Non attribuée",todo:"À faire",started:"Commencée",done:"Faite",cancelled:"Annulée"}},
} as const;

const REFUSALS:Record<string,Record<Locale,string>>={
 not_department_lead:{en:"Only the head or the assistant of this department can do this.",fr:"Seul le chef ou l’adjoint de ce département peut le faire."},
 department_leads_unavailable:{en:"The staff service does not answer, so your role in the department cannot be confirmed. Nothing was saved; try again.",fr:"Le service du personnel ne répond pas ; votre rôle dans le département ne peut pas être confirmé. Rien n’a été enregistré ; réessayez."},
 assignee_not_in_department:{en:"This person does not belong to this department.",fr:"Cette personne n’appartient pas à ce département."},
 assignee_without_account:{en:"This person has no active account, so they could not see the task.",fr:"Cette personne n’a pas de compte actif ; elle ne pourrait pas voir la tâche."},
 not_assignee:{en:"Only the person the task is given to can do this.",fr:"Seule la personne à qui la tâche est confiée peut le faire."},
 already_accepted:{en:"This task is already started.",fr:"Cette tâche est déjà commencée."},
 task_state:{en:"This task is already finished or cancelled.",fr:"Cette tâche est déjà terminée ou annulée."},
 not_repeating:{en:"This task does not repeat.",fr:"Cette tâche ne se répète pas."},
 version_conflict:{en:"Somebody changed this task meanwhile. Check the list and try again.",fr:"Quelqu’un a modifié cette tâche entre-temps. Vérifiez la liste et réessayez."},
};
export const taskRefusal=(code:string,lang:Locale,fallback:(c:string,l:Locale)=>string)=>REFUSALS[code]?.[lang]??fallback(code,lang);
