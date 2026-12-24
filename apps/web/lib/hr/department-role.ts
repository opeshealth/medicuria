/**
 * The step "which department, and is this person its head or assistant?" (POST staff/{id}/department-role), shared by the HR staff form,
 * the staff file and the account form. Pure functions: what to send, what still has to be answered, and what the reply really means.
 * The HR service decides everything; a post that waits for the director is always said to be waiting, never "done".
 */
export type DepartmentPost="MEMBER"|"HEAD"|"ASSISTANT";
export type DepartmentChoice={departmentId:string;positionId:string;role:DepartmentPost;replace:boolean};
export const NO_CHOICE:DepartmentChoice={departmentId:"",positionId:"",role:"MEMBER",replace:false};

/** One row of GET departments/heads (only the parts these forms show). */
export type DepartmentLeads={id:string;code:string;name:string;headStaffId:string|null;headName:string|null;assistantStaffId?:string|null;assistantName?:string|null;
 pendingId?:string|null;pendingHeadName?:string|null;assistantPendingId?:string|null;assistantPendingName?:string|null};
export type DepartmentRoleReply={staffId:string;version:number;
 department:{id:string;status:"UNCHANGED"|"CHANGED"|"WAITING_APPROVAL";changeId:string|null};
 role:null|{role:"HEAD"|"ASSISTANT";status:"UNCHANGED"|"APPLIED"|"WAITING_APPROVAL";changeId:string|null;takesEffect:"NOW"|"ON_ACTIVATION"|"ON_APPROVAL";replacesStaffId:string|null}};
export type Say=(en:string,fr:string)=>string;

export const postName=(role:DepartmentPost,t:Say)=>role==="HEAD"?t("Head of department","Chef de service"):role==="ASSISTANT"?t("Assistant head","Adjoint au chef de service"):t("Member","Membre");

/** Who holds the chosen post today, when it is somebody else. */
export function presentHolder(choice:DepartmentChoice,leads:DepartmentLeads|undefined,staffId?:string|null):{id:string;name:string|null}|null{
 if(!leads||choice.role==="MEMBER")return null;
 const id=choice.role==="HEAD"?leads.headStaffId:leads.assistantStaffId??null;
 if(!id||id===staffId)return null;
 return {id,name:(choice.role==="HEAD"?leads.headName:leads.assistantName)??null};
}

/** The one thing still to do before the step can be sent, or null. `starting`: the person's employment has not begun, so nobody can be replaced yet. */
export function choiceProblem(choice:DepartmentChoice,o:{holder:{name:string|null}|null;positionNeeded:boolean;starting?:boolean},t:Say):string|null{
 if(!choice.departmentId)return t("Choose the department.","Choisissez le service.");
 if(o.positionNeeded&&!choice.positionId)return t("Choose the position.","Choisissez le poste.");
 if(o.holder&&o.starting)return t("This post is held. A person who has not started yet cannot replace the holder: choose Member now, and name them once they are active.",
  "Cette fonction est occupée. Une personne qui n’a pas encore commencé ne peut pas remplacer le titulaire : choisissez Membre maintenant, puis nommez-la une fois active.");
 if(o.holder&&!choice.replace)return t("Confirm the replacement.","Confirmez le remplacement.");
 return null;
}

export function departmentRoleBody(choice:DepartmentChoice,expectedVersion?:number|null){
 return {departmentId:choice.departmentId,positionId:choice.positionId||null,role:choice.role==="MEMBER"?null:choice.role,replaceExisting:choice.replace,
  ...(expectedVersion==null?{}:{expectedVersion})};
}

export type OutcomeLine={text:string;tone:"ok"|"warn"};
/** One sentence per part of the reply. "warn" marks a part that is not in force yet. */
export function outcomeLines(r:DepartmentRoleReply,t:Say):OutcomeLine[]{
 const out:OutcomeLine[]=[];
 out.push(r.department.status==="WAITING_APPROVAL"
  ?{tone:"warn",text:t("The change of department is asked for. It waits for a second person to approve it.","Le changement de service est demandé. Il attend l’approbation d’une seconde personne.")}
  :{tone:"ok",text:r.department.status==="CHANGED"?t("The department is saved.","Le service est enregistré."):t("The department is already the one chosen.","Le service est déjà celui choisi.")});
 if(r.role){
  const post=postName(r.role.role,t);
  if(r.role.status==="WAITING_APPROVAL")out.push({tone:"warn",text:post+t(": asked for, not in force. It waits for the approval of the person who names heads of department."," : demandé, pas encore en vigueur. Cela attend l’approbation de la personne qui nomme les chefs de service.")});
  else if(r.role.takesEffect==="ON_ACTIVATION")out.push({tone:"warn",text:post+t(": recorded. It takes effect when the person becomes active."," : enregistré. Cela prend effet quand la personne devient active.")});
  else out.push({tone:"ok",text:post+(r.role.status==="UNCHANGED"?t(": this person already holds the post."," : cette personne occupe déjà la fonction."):t(": in force now."," : en vigueur maintenant."))});
 }
 return out;
}

/** The same request keeps its key when it is sent again, so a lost reply never makes a second record; a changed request gets a new key. */
export function stableKey(make:()=>string){
 let last="",key="";
 return (body:unknown)=>{const s=JSON.stringify(body);if(s!==last||!key){last=s;key=make();}return key;};
}
