/**
 * Directed nursing tasks and handover carry-over (M10, V496/V497). Pure rules shared by TaskAssignment, MyNursingTasks and
 * HandoverCarryOver, tested by tests/m10_task_direction.test.mjs. Nothing clinical is built in: categories come from the governed
 * task policies, reasons from lib/nursing/reason-codes, the wording of a task from the person who assigns it.
 * No tenant, facility, actor or status is ever put in a request body; the clinical cell takes them from the verified bearer.
 */
export type Locale="en"|"fr";
type Json=Record<string,unknown>;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const isId=(v:unknown):v is string=>typeof v==="string"&&UUID.test(v);
const s=(v:unknown)=>typeof v==="string"?v:"";

/** HL7 FHIR request-priority codes (the server's closed list). The labels are wording only; no clinical meaning is attached. */
export const PRIORITIES=[
 {code:"ROUTINE",en:"Routine",fr:"Routine"},
 {code:"URGENT",en:"Urgent",fr:"Urgente"},
 {code:"ASAP",en:"As soon as possible",fr:"Dès que possible"},
 {code:"STAT",en:"Immediately",fr:"Immédiate"},
] as const;
export const priorityLabel=(code:string,lang:Locale)=>{const p=PRIORITIES.find(x=>x.code===code);return p?p[lang]:code;};

export type DirectedForm={
 scope:"patient"|"ward";
 ward:string;encounter:string;patient:string;
 /** An ACTIVE governed task policy (categorySystem + categoryCode). */
 policy:{categorySystem:string;categoryCode:string}|null;
 categoryDisplay:string;description:string;instructions:string;priority:string;
 /** ISO instant from the facility date-time input, "" when not set. */
 dueAt:string;
 repeatInterval?:string;repeatTotal?:number;
 assignee:string;
};
export type DirectedRequest={ok:true;route:string;body:Json}|{ok:false;missing:(keyof DirectedForm)[]};

/** The create-and-assign request for one directed task, or the list of fields still missing. Patient task or ward task, never both. */
/** V519 daily/weekly and V600 rounds (every 2 / 4 / 8 hours, twice a day); the same list as NursingTaskJdbc.REPEAT_INTERVALS. */
export const REPEAT_INTERVALS:readonly string[]=["EVERY_2H","EVERY_4H","EVERY_8H","TWICE_DAILY","DAILY","WEEKLY"];
/** Builds the request to give a task to a nurse for a ward or a patient, or lists the fields that are missing or wrong. */
export function directedTaskRequest(f:DirectedForm):DirectedRequest{
 const missing:(keyof DirectedForm)[]=[];
 if(f.scope==="ward"){if(!isId(f.ward))missing.push("ward");}
 else{if(!isId(f.encounter)||!isId(f.patient))missing.push("patient");}
 if(!f.policy||!f.policy.categorySystem||!f.policy.categoryCode)missing.push("policy");
 if(!f.categoryDisplay.trim()||f.categoryDisplay.trim().length>200)missing.push("categoryDisplay");
 if(!f.description.trim()||f.description.trim().length>500)missing.push("description");
 if(f.instructions.trim().length>2000)missing.push("instructions");
 if(!PRIORITIES.some(p=>p.code===f.priority))missing.push("priority");
 if(!f.dueAt||Number.isNaN(Date.parse(f.dueAt)))missing.push("dueAt");
 if(!isId(f.assignee))missing.push("assignee");
 if(f.repeatInterval!==undefined||f.repeatTotal!==undefined){
  if(!REPEAT_INTERVALS.includes(f.repeatInterval??""))missing.push("repeatInterval");
  if(!Number.isInteger(f.repeatTotal)||(f.repeatTotal as number)<2||(f.repeatTotal as number)>366)missing.push("repeatTotal");
 }
 if(missing.length)return {ok:false,missing};
 const body:Json={categorySystem:f.policy!.categorySystem,categoryCode:f.policy!.categoryCode,categoryDisplay:f.categoryDisplay.trim(),
  description:f.description.trim(),priority:f.priority,dueAt:new Date(f.dueAt).toISOString(),assigneeId:f.assignee.toLowerCase()};
 if(f.instructions.trim())body.instructions=f.instructions.trim();
 if(f.repeatInterval){body.repeatInterval=f.repeatInterval;body.repeatTotal=f.repeatTotal;}
 if(f.scope==="ward")return {ok:true,route:"wards/"+f.ward.toLowerCase()+"/tasks",body};
 body.patientId=f.patient.toLowerCase();
 return {ok:true,route:"encounters/"+f.encounter.toLowerCase()+"/tasks",body};
}

/**
 * One idempotency key per user intent: the same intent (same kind, same inputs) reuses its command id on every retry, so a lost
 * response replays instead of acting twice; a changed input is a new intent; after the server confirms, the id is dropped.
 */
export function commandIds(make:()=>string){
 const pending=new Map<string,string>();
 const key=(kind:string,inputs:unknown)=>kind+"|"+JSON.stringify(inputs);
 return {
  id(kind:string,inputs:unknown){const k=key(kind,inputs);let v=pending.get(k);if(!v){v=make();pending.set(k,v);}return v;},
  done(kind:string,inputs:unknown){pending.delete(key(kind,inputs));},
  size(){return pending.size;},
 };
}

export type Progress="unassigned"|"awaiting_acceptance"|"accepted"|"done"|"verified"|"not_done"|"cancelled";
/** What the assigner sees for a task: derived only from the server's row, never from a local guess. */
export function taskProgress(t:Json):Progress{
 switch(s(t.status)){
  case "PLANNED":return "unassigned";
  case "ASSIGNED":return isId(t.acceptedBy)?"accepted":"awaiting_acceptance";
  case "PERFORMED":return "done";
  case "REVIEWED":return "verified";
  case "NOT_DONE":return "not_done";
  case "CANCELLED":return "cancelled";
  default:return "unassigned";
 }
}
/** Accept, done and not done belong to the assigned nurse while the task is open. Accepting is offered once; the outcome may be recorded either way. */
export function nurseActions(t:Json,me:string|null){
 const open=s(t.status)==="ASSIGNED";
 const mine=!me||s(t.assignedTo).toLowerCase()===me.toLowerCase();
 const accepted=isId(t.acceptedBy);
 return {accept:open&&mine&&!accepted,done:open&&mine,notDone:open&&mine};
}
/** Reassignment is possible while the task is open and only to somebody else. */
export const canReassign=(t:Json,to:string)=>["PLANNED","ASSIGNED"].includes(s(t.status))&&isId(to)&&to.toLowerCase()!==s(t.assignedTo).toLowerCase();

export type DueDose={doseId:string;medicationDisplay:string|null;scheduledAt:string|null;status:string};
/**
 * Handover carry-over for one stay: the sender's own open tasks of that stay (from my-tasks) and the doses the medication chart lists
 * as due (DUE or CHECKED). Everything is preselected; the nurse can untick. Tasks of other nurses never appear.
 */
export function carryOver(myTasks:Json[],encounter:string,doses:DueDose[]){
 const tasks=myTasks.filter(t=>isId(t.taskId)&&s(t.encounterId).toLowerCase()===encounter.toLowerCase()&&s(t.status)==="ASSIGNED");
 const due=doses.filter(d=>isId(d.doseId)&&(d.status==="DUE"||d.status==="CHECKED"));
 return {tasks,doses:due,taskIds:tasks.map(t=>s(t.taskId).toLowerCase()),doseIds:due.map(d=>d.doseId.toLowerCase())};
}

export const TEXT={
 en:{
  assignTitle:"Assign a nursing task",assignOpen:"Assign a task",assignHint:"The nurse sees the task on the nurse home and in My tasks, and can accept it.",
  scope:"Task for",scopePatient:"A patient",scopeWard:"The whole ward",ward:"Ward",patient:"Patient",category:"Task category",categoryName:"Task name",
  description:"Task",instructions:"Instructions for the nurse",priority:"Priority",dueAt:"Due",nurse:"Nurse",assign:"Assign task",
  noPolicy:"No task category is active yet. Task categories are set on the Care plan review screen.",policyDown:"Task categories could not be loaded.",
  saving:"Saving…",saved:"Saved. The task is assigned to {nurse}.",missing:"Complete the marked fields.",
  assignedByMe:"Tasks I assigned",noneAssigned:"You have not assigned any task yet.",reassign:"Reassign",reassignTitle:"Reassign this task",newNurse:"New nurse",
  reassigned:"Saved. The task is now with {nurse}.",myTasks:"My tasks",noMyTasks:"No task is assigned to you.",accept:"Accept",done:"Done",notDone:"Not done",
  notDoneTitle:"Record that the task was not done",reason:"Reason",note:"Note (optional)",record:"Record",accepted:"Saved. You accepted the task.",
  recordedDone:"Saved. The task is recorded as done.",recordedNotDone:"Saved. The task is recorded as not done.",
  progress:{unassigned:"Not assigned",awaiting_acceptance:"Waiting for the nurse to accept",accepted:"Accepted",done:"Done",verified:"Done and checked",not_done:"Not done",cancelled:"Cancelled"},
  wardLevel:"Whole ward",assignedTo:"Nurse",due:"Due",overdue:"Overdue",retry:"Try again",refresh:"Refresh",loading:"Loading…",staffDown:"The staff list could not be loaded, so a nurse cannot be chosen now. Nothing is lost; try again.",
  noStaff:"No nurse with a sign-in is listed in the staff directory.",chooseNurse:"Choose a nurse",select:"Choose",readFailed:"This list could not be loaded.",
  carryTitle:"Carried over to the receiving nurse",carryTasks:"My open tasks for this patient",carryDoses:"Doses due",noCarryTasks:"You have no open task for this patient.",
  noDueDoses:"The medication chart lists no dose due for this patient.",dosesDown:"The medication chart could not be loaded; doses due cannot be listed. Try again before handing over.",
  carryNote:"When the receiving nurse acknowledges, the ticked tasks move to her.",inboxCarry:"Open tasks listed: {n}. Those still with the sending nurse move to you when you acknowledge. Doses named as due: {d}.",
  instructionsShown:"Instructions",reasonFirst:"Choose a reason first.",refused:"Not saved: ",chooseWard:"Choose a ward first.",noInpatient:"No patient holds a bed on this ward.",bed:"Bed",
 },
 fr:{
  assignTitle:"Attribuer une tâche infirmière",assignOpen:"Attribuer une tâche",assignHint:"L’infirmier voit la tâche sur son accueil et dans Mes tâches, et peut l’accepter.",
  scope:"Tâche pour",scopePatient:"Un patient",scopeWard:"Tout le service",ward:"Service",patient:"Patient",category:"Catégorie de tâche",categoryName:"Nom de la tâche",
  description:"Tâche",instructions:"Consignes pour l’infirmier",priority:"Priorité",dueAt:"Échéance",nurse:"Infirmier",assign:"Attribuer la tâche",
  noPolicy:"Aucune catégorie de tâche n’est active. Les catégories se règlent sur l’écran Revue du plan de soins.",policyDown:"Les catégories de tâches n’ont pas pu être chargées.",
  saving:"Enregistrement…",saved:"Enregistré. La tâche est attribuée à {nurse}.",missing:"Complétez les champs signalés.",
  assignedByMe:"Tâches que j’ai attribuées",noneAssigned:"Vous n’avez encore attribué aucune tâche.",reassign:"Réattribuer",reassignTitle:"Réattribuer cette tâche",newNurse:"Nouvel infirmier",
  reassigned:"Enregistré. La tâche est maintenant confiée à {nurse}.",myTasks:"Mes tâches",noMyTasks:"Aucune tâche ne vous est attribuée.",accept:"Accepter",done:"Faite",notDone:"Non faite",
  notDoneTitle:"Indiquer que la tâche n’a pas été faite",reason:"Motif",note:"Remarque (facultative)",record:"Enregistrer",accepted:"Enregistré. Vous avez accepté la tâche.",
  recordedDone:"Enregistré. La tâche est notée comme faite.",recordedNotDone:"Enregistré. La tâche est notée comme non faite.",
  progress:{unassigned:"Non attribuée",awaiting_acceptance:"En attente d’acceptation",accepted:"Acceptée",done:"Faite",verified:"Faite et vérifiée",not_done:"Non faite",cancelled:"Annulée"},
  wardLevel:"Tout le service",assignedTo:"Infirmier",due:"Échéance",overdue:"En retard",retry:"Réessayer",refresh:"Actualiser",loading:"Chargement…",staffDown:"La liste du personnel n’a pas pu être chargée ; aucun infirmier ne peut être choisi pour l’instant. Rien n’est perdu ; réessayez.",
  noStaff:"Aucun infirmier disposant d’un compte n’est inscrit dans l’annuaire du personnel.",chooseNurse:"Choisir un infirmier",select:"Choisir",readFailed:"Cette liste n’a pas pu être chargée.",
  carryTitle:"Transmis à l’infirmier qui prend le relais",carryTasks:"Mes tâches en cours pour ce patient",carryDoses:"Doses à donner",noCarryTasks:"Vous n’avez aucune tâche en cours pour ce patient.",
  noDueDoses:"Le plan d’administration n’indique aucune dose à donner pour ce patient.",dosesDown:"Le plan d’administration n’a pas pu être chargé ; les doses à donner ne peuvent pas être listées. Réessayez avant la transmission.",
  carryNote:"Lorsque l’infirmier destinataire accuse réception, les tâches cochées lui sont transférées.",inboxCarry:"Tâches en cours listées : {n}. Celles encore confiées à l’infirmier qui transmet vous sont transférées à l’accusé de réception. Doses signalées à donner : {d}.",
  instructionsShown:"Consignes",reasonFirst:"Choisissez d’abord un motif.",refused:"Non enregistré : ",chooseWard:"Choisissez d’abord un service.",noInpatient:"Aucun patient n’occupe de lit dans ce service.",bed:"Lit",
 },
} as const;
export const fill=(template:string,values:Record<string,string|number>)=>template.replace(/\{(\w+)\}/g,(_,k)=>String(values[k]??""));

/** Plain-language refusals for the codes these screens add (V496/V497); every other code goes through lib/clinical/server-message. */
export const REFUSALS:Record<string,{en:string;fr:string}>={
 already_accepted:{en:"This task was already accepted.",fr:"Cette tâche a déjà été acceptée."},
 assignee_not_on_shift:{en:"This nurse is not on a published shift now or at the due time, or may not work now. Choose another nurse.",fr:"Cet infirmier n’est pas de service maintenant ni à l’échéance, ou ne peut pas travailler en ce moment. Choisissez un autre infirmier."},
 not_assignee:{en:"Only the nurse the task is assigned to can do this.",fr:"Seul l’infirmier à qui la tâche est attribuée peut le faire."},
 not_desk_task:{en:"Reception can only work on its own department tasks, not on nursing care.",fr:"L’accueil ne peut traiter que les tâches de son propre service, pas les soins infirmiers."},
 reopen_disabled:{en:"This hospital does not reopen a task that is marked done. Add a new task instead.",fr:"Cet hôpital ne rouvre pas une tâche marquée comme faite. Ajoutez plutôt une nouvelle tâche."},
 not_on_shift:{en:"You are not on a published shift now, so the task was not changed. Ask for your shift to be published.",fr:"Vous n’êtes pas de service au planning publié en ce moment ; la tâche n’a pas été modifiée. Demandez la publication de votre garde."},
 handover_needs_shift:{en:"This hospital asks for a published shift before a handover, and none covers you now. Nothing was saved; ask for your shift to be published.",fr:"Cet hôpital exige un service publié pour une transmission, et aucun ne vous couvre en ce moment. Rien n’a été enregistré ; demandez la publication de votre service."},
 withheld_by_hr:{en:"Human Resources has recorded that you may not work now, so you cannot take or finish a task, hand over or receive patients. Contact Human Resources.",fr:"Les ressources humaines ont indiqué que vous ne pouvez pas travailler en ce moment ; vous ne pouvez ni prendre ni terminer une tâche, ni transmettre ni recevoir des patients. Contactez les ressources humaines."},
 no_active_policy:{en:"This task category is not active. Choose another category.",fr:"Cette catégorie de tâche n’est pas active. Choisissez-en une autre."},
 invalid_ward:{en:"This ward is not known to the hospital.",fr:"Ce service n’est pas connu de l’hôpital."},
 invalid_dose_reference:{en:"A listed dose does not belong to this patient. Reload the medication chart.",fr:"Une dose listée n’appartient pas à ce patient. Rechargez le plan d’administration."},
 version_conflict:{en:"Someone changed this task meanwhile. The list was reloaded; check it and try again.",fr:"Quelqu’un a modifié cette tâche entre-temps. La liste a été rechargée ; vérifiez-la et réessayez."},
 shift_authority_unavailable:{en:"The roster cannot be read now, so nobody can be confirmed on shift. Nothing was saved; try again.",fr:"Le planning est illisible pour l’instant ; personne ne peut être confirmé de service. Rien n’a été enregistré ; réessayez."},
};
export const refusal=(code:string,lang:Locale,fallback:(c:string,l:Locale)=>string)=>REFUSALS[code]?.[lang]??fallback(code,lang);
