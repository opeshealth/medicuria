/** Which steps of a record this person is offered, and in words who decides the others. A hint only: every service checks the right again. */
import {actsFor,type RoleKey,type Row} from "./model.ts";
import type {ActDef,Bi,ScreenDef} from "./spec-types.ts";

export type Rights={
 /** "register.step": false only when the service said that the right is missing (lib/app-shell/work-rights.mjs). */
 may:(step:string)=>boolean;
 /** The steps the identity database allows this person; null while they are not known. */
 authorities:readonly string[]|null;
 /** The signed-in person, when known: nobody decides alone what needs two people. */
 me?:string|null;
};
const HR:Bi=["Human Resources, or a second administrator where the hospital chose so","les ressources humaines, ou un second administrateur si l’hôpital l’a choisi"];
const ANOTHER:Bi=["another person, because you took an earlier step","une autre personne, car vous avez fait une étape précédente"];
const DIRECTOR:Bi=["the hospital director","le directeur de l’hôpital"];
const OTHER:Bi=["a person whose job allows this step","une personne dont le poste permet cette étape"];

/** Steps the identity database decides, and the authority it asks for. */
const AUTHORITY:Record<string,string>={"privileges.ok":"PRIV_APPROVE","privileges.no":"PRIV_APPROVE"};
/** Steps that need the same right as another one: the service has one right for putting hospital structure in force. */
const SAME_RIGHT:Record<string,string>={"facility.use":"publications.ok","facility.back":"publications.ok","locations.use":"publications.ok","locations.back":"publications.ok",
 "services.no":"services.ok","publications.no":"publications.ok"};
const DECIDES:Record<string,Bi>={"requests.ok":HR,"requests.no":HR,"templates.send":DIRECTOR,"templates.ok":DIRECTOR,"templates.no":DIRECTOR,
 "services.ok":DIRECTOR,"publications.ok":DIRECTOR,"recovery.ok":DIRECTOR,"recovery.open":DIRECTOR};

/** Why the identity service lets another person decide (decision_block of its lifecycle answer); undefined when it says nothing. */
export function decisionWords(allowed:unknown,block:unknown):Bi|undefined{
 if(allowed!==false)return undefined;
 return block==="YOU_PREPARED_IT"?["another person, because you prepared it","une autre personne, car vous l’avez préparé"]
  :block==="IT_IS_YOURS"?["another person, because it concerns you","une autre personne, car cela vous concerne"]
  :block==="SECOND_ADMINISTRATOR_DECIDES"?["a second administrator","un second administrateur"]
  :block==="HUMAN_RESOURCES_DECIDES"?["Human Resources","les ressources humaines"]:HR;
}
/** Did this person take an earlier step that bars them from this one? */
export const barred=(row:Row,step:string,me:string|null|undefined)=>!!me&&!!row.notBy?.[step]?.some(id=>id.toLowerCase()===me.toLowerCase());
/** Null when the step is offered; otherwise who takes it. A note kept from an older form has no service, so no right is asked. */
export function whoDecides(page:string,row:Row,step:string,rights:Rights):Bi|null{
 if(row.decides?.[step])return row.decides[step];
 if(row.note)return null;
 const id=page+"."+step,right=SAME_RIGHT[id]??id;
 if(AUTHORITY[id]&&rights.authorities&&!rights.authorities.includes(AUTHORITY[id]))return HR;
 if(!rights.may(right))return DECIDES[right]??OTHER;
 return barred(row,step,rights.me)?ANOTHER:null;
}
/** The drawn steps of a record now: those offered to this person, and the others grouped by who takes them. */
export function stepsFor(page:string,s:ScreenDef,row:Row,role:RoleKey,rights:Rights):{offered:ActDef[];others:{who:Bi;acts:ActDef[]}[]}{
 const offered:ActDef[]=[],others:{who:Bi;acts:ActDef[]}[]=[];
 for(const a of actsFor(s,row,role)){
  const who=whoDecides(page,row,a.id,rights);
  if(!who){offered.push(a);continue;}
  const same=others.find(o=>o.who[0]===who[0]);
  if(same)same.acts.push(a);else others.push({who,acts:[a]});
 }
 return {offered,others};
}
