/** Visitor passes, for the gate and the reception: the one command that gives a pass, and its paper. The HR service decides who may give one, for how
 * long, and who is not allowed in. */
import {call,newKey,type Failure} from "../../lib/hr/client";
import {showTime} from "../../lib/facility-profile";
import type {Sheet} from "../dashboards/office/ReceptionOutputs";

export type Pass={id:string;code:string;visitorName:string;phone:string|null;wardLabel:string|null;validFrom:string;validUntil:string;status:"ISSUED"|"CHECKED_IN"|"CHECKED_OUT"|"REVOKED";checkedInAt?:string|null;gateStatus?:string};
export type PassForm={name:string;phone:string;going:string;hours:string};
/** The key and the start of the pass being written: sending the same form again after a lost answer makes no second pass. */
export type Writing={current:{form:string;key:string;at:number}|null};

export async function givePass(v:PassForm,writing:Writing):Promise<{ok:true;pass:Pass}|{ok:false;failure:Failure}>{
 const form=JSON.stringify(v);if(writing.current?.form!==form)writing.current={form,key:newKey(),at:Date.now()};
 const {key,at}=writing.current,until=new Date(at+Number(v.hours)*3_600_000).toISOString();
 const r=await call<Pass>("POST","visitors/passes",{key,body:{visitorName:v.name,phone:v.phone||null,patientRef:null,wardLabel:v.going||null,validFrom:null,validUntil:until}});
 if(!r.ok){if(r.status>=400&&r.status<500&&r.status!==401)writing.current=null;return {ok:false,failure:r};}
 writing.current=null;return {ok:true,pass:r.data};
}
/** The paper the visitor carries: the code first, because the gate asks for it. */
export const passSheet=(p:Pass)=>(l:"en"|"fr"):Sheet=>{const fr=l==="fr";return {title:fr?"Laissez-passer visiteur":"Visitor pass",file:"visitor-pass-"+p.code,number:p.code,head:[],
 rows:[[fr?"Code":"Code",p.code],[fr?"Visiteur":"Visitor",p.visitorName],[fr?"Se rend à":"Going to",p.wardLabel??""],[fr?"Valable à partir du":"Valid from",showTime(p.validFrom)],[fr?"Valable jusqu’à":"Valid until",showTime(p.validUntil)]],
 note:fr?"Montrez ce papier à l’entrée et à la sortie.":"Show this paper when you come in and when you leave."};};
