/**
 * Who stands on a line of an audit list: the person's name, then the staff ID and the job. Pure: no reads. A line written by the system itself says so,
 * and a reference is never shown in the place of a name.
 */
import {specialActor} from "./activity.ts";
export type ActorName={name:string|null;/** The job title of the staff file. */job:string|null;/** The staff ID the person signs in with. */number:string|null};
export type ActorNames=ReadonlyMap<string,ActorName>;
export type ActorLine={/** False when nobody by this reference is known to this reader. */known:boolean;name:string;detail:string;text:string};
type Lang="en"|"fr";
const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
/** Lines the service writes by itself on a timer: no member of staff is behind them. */
const AUTOMATIC=/(^|_)SWEEP(_|$)/i;

export function actorLine(ref:unknown,action:unknown,names:ActorNames|null,lang:Lang):ActorLine{
 const i=lang==="fr"?1:0,only=(name:string,known=true):ActorLine=>({known,name,detail:"",text:name});
 const id=typeof ref==="string"?ref.trim().toLowerCase():"";
 if(typeof action==="string"&&AUTOMATIC.test(action))return only(["Automatic, by the system","Automatique, par le système"][i]);
 if(!id)return only("—",false);
 const special=specialActor(id,lang);
 if(special)return only(special);
 if(!names)return only("…",false);
 const p=names.get(id);
 if(!p||!p.name&&!p.number&&!p.job)return only(["Name not available","Nom non disponible"][i],false);
 const name=p.name??["Staff member","Membre du personnel"][i];
 // An account named after its job says the job once.
 const detail=[p.number,p.job&&!same(p.job,name)?p.job:null].filter(Boolean).join(" · ");
 return {known:true,name,detail,text:detail?name+" · "+detail:name};
}
