/**
 * What a member of staff can ask about themselves, from "My profile" or their own staff file: leave the hospital, move to another department,
 * overtime, a shift swap, a badge, corrected times, a letter from Human Resources, a question about their pay. One list for every page, so the words and the addresses are the same everywhere.
 * The HR service takes the person from the sign-in, tells whoever decides, and carries the request out when somebody else approves it
 * (POST /me/requests, contract medicuria-m24-hr-v1.yaml; a swap goes to POST /roster-swaps, a letter to POST /me/staff-records and a
 * question about pay to POST /pay-questions, which payroll answers). No rule is held here.
 */
import {call,type Result} from "./client";
import {departmentName,jobTitle} from "../service-names.ts";

export type Choices={linked:boolean;staffId?:string;departments?:{id:string;name:string}[];positions?:{id:string;title:string;departmentId:string}[];
 shifts?:{id:string;startsAt:string;endsAt:string;templateCode:string}[];colleagues?:{id:string;givenName:string;familyName:string}[]};
export type OwnKind="OVERTIME"|"SWAP"|"TRANSFER"|"RESIGNATION"|"BADGE_NEW"|"CARD_LOST"|"ATTENDANCE_CORRECTION"|"LETTER"|"PAY_QUESTION";
export type OwnFieldKey="date"|"post"|"in"|"out"|"shift"|"with"|"reason"|"letter"|"for"|"month";
type Pair=readonly [string,string];

/** The words of every kind, also of the pay question that the pay page sends. */
export const OWN_LABEL:Record<string,Pair>={OVERTIME:["Overtime","Heures supplémentaires"],SWAP:["Shift swap","Échange de garde"],TRANSFER:["Transfer","Mutation"],RESIGNATION:["Resignation","Démission"],
 BADGE_NEW:["New badge","Nouveau badge"],CARD_LOST:["Badge lost","Badge perdu"],ATTENDANCE_CORRECTION:["Clock correction","Correction de pointage"],PAY_QUERY:["Question about pay","Question sur la paie"],
 LETTER:["Letter or attestation","Attestation ou certificat"],PAY_QUESTION:["Question about pay","Question sur la paie"]};
/** The letters Human Resources issues; the same codes as the HR list "Letters and attestations". */
export const OWN_LETTERS:Record<string,Pair>={EMP:["Employment attestation","Attestation d’emploi"],SAL:["Salary attestation","Attestation de salaire"],WORK:["Work certificate","Certificat de travail"],
 CNPS:["CNPS attestation","Attestation CNPS"],LEAVE:["Leave attestation","Attestation de congé"],REF:["Reference","Lettre de référence"]};
export const OWN_KINDS=["OVERTIME","SWAP","TRANSFER","RESIGNATION","BADGE_NEW","CARD_LOST","ATTENDANCE_CORRECTION","LETTER","PAY_QUESTION"] as const satisfies readonly OwnKind[];
export const ownWord=(kind:string,fr:boolean)=>OWN_LABEL[kind]?.[fr?1:0]??kind;

export const OWN_FIELDS:Record<OwnKind,readonly {k:OwnFieldKey;l:Pair;type:"date"|"time"|"select"|"area"|"text";optional?:boolean}[]>={
 OVERTIME:[{k:"date",l:["Day","Jour"],type:"date"},{k:"in",l:["From","De"],type:"time"},{k:"out",l:["To","À"],type:"time"},{k:"reason",l:["Why","Motif"],type:"area"}],
 SWAP:[{k:"shift",l:["My shift","Ma garde"],type:"select"},{k:"with",l:["Colleague who takes it","Collègue qui la prend"],type:"select"},{k:"reason",l:["Why","Motif"],type:"area"}],
 TRANSFER:[{k:"post",l:["Post and department","Poste et service"],type:"select"},{k:"date",l:["First day","Premier jour"],type:"date"},{k:"reason",l:["Why","Motif"],type:"area"}],
 RESIGNATION:[{k:"date",l:["Last working day","Dernier jour travaillé"],type:"date"},{k:"reason",l:["Why","Motif"],type:"area"}],
 BADGE_NEW:[{k:"reason",l:["Why","Motif"],type:"area"}],
 CARD_LOST:[{k:"reason",l:["What happened","Ce qui s’est passé"],type:"area"}],
 ATTENDANCE_CORRECTION:[{k:"date",l:["Day","Jour"],type:"date"},{k:"in",l:["Time in","Entrée"],type:"time",optional:true},{k:"out",l:["Time out","Sortie"],type:"time",optional:true},{k:"reason",l:["What is wrong","Ce qui est faux"],type:"area"}],
 LETTER:[{k:"letter",l:["Letter","Document"],type:"select"},{k:"for",l:["For whom","Destinataire"],type:"text"}],
 PAY_QUESTION:[{k:"month",l:["Month","Mois"],type:"select"},{k:"reason",l:["Your question","Votre question"],type:"area"}]};

/** The present month and the eleven before it, newest first, from the hospital's own day ("YYYY-MM-DD"). */
export function lastMonths(today:string):string[]{
 const n=Number(today.slice(0,4))*12+Number(today.slice(5,7))-1;
 return Array.from({length:12},(_,i)=>`${Math.floor((n-i)/12)}-${String((n-i)%12+1).padStart(2,"0")}`);
}
/** The choices of a select. `when` writes the time of a shift in the hospital's own format; `more` is needed for letters and months only. */
export function ownOptions(k:OwnFieldKey,c:Choices,when:(iso:string)=>string,more:{fr?:boolean;today?:string}={}):[string,string][]{
 if(k==="letter")return Object.entries(OWN_LETTERS).map(([code,l])=>[code,l[more.fr?1:0]]);
 if(k==="month")return more.today?lastMonths(more.today).map(m=>[m,m]):[];
 if(k==="shift")return (c.shifts??[]).map(s=>[s.id,`${when(s.startsAt)} · ${s.templateCode}`]);
 if(k==="with")return (c.colleagues??[]).map(x=>[x.id,`${x.familyName} ${x.givenName}`]);
 if(k==="post"){const lang=more.fr?"fr":"en";return (c.positions??[]).map(p=>[p.id,[jobTitle(p.title,lang),departmentName((c.departments??[]).find(d=>d.id===p.departmentId)?.name,lang)].filter(Boolean).join(" · ")]);}
 return [];
}
export type OwnSend={ok:true;path:string;body:Record<string,unknown>}|{ok:false;message:Pair};
/** The address and the body of a request, or what is still missing. Times are the hospital's, as typed; the service adds the time zone. */
export function ownRequest(kind:OwnKind,v:Record<string,string|undefined>,c:Choices):OwnSend{
 const at=(k:string)=>(v[k]??"").trim();
 const missing=OWN_FIELDS[kind].find(f=>!f.optional&&!at(f.k));
 if(missing)return {ok:false,message:[`Fill in: ${missing.l[0]}`,`À remplir : ${missing.l[1]}`]};
 const least=kind==="SWAP"?5:3;   // the shortest reason each address takes
 if(kind==="LETTER")return {ok:true,path:"me/staff-records",body:{kind:"letters",fields:{kind:at("letter"),for:at("for")}}};
 if(at("reason").length<least)return {ok:false,message:["Write the reason in a few words.","Indiquez le motif en quelques mots."]};
 if(kind==="SWAP")return {ok:true,path:"roster-swaps",body:{staffId:c.staffId,shiftId:at("shift"),colleagueStaffId:at("with"),reason:at("reason")}};
 if(kind==="PAY_QUESTION")return {ok:true,path:"pay-questions",body:{month:at("month")+"-01",question:at("reason")}};
 const body:Record<string,unknown>={kind,reason:at("reason")};
 if(at("date"))body.workDate=at("date");
 if(at("in"))body.clockIn=at("in");
 if(at("out"))body.clockOut=at("out");
 if(kind==="TRANSFER"){body.toPositionId=at("post");body.toDepartmentId=(c.positions??[]).find(p=>p.id===at("post"))?.departmentId;}
 return {ok:true,path:"me/requests",body};
}
export const readChoices=(signal?:AbortSignal):Promise<Result<Choices>>=>call<Choices>("GET","me/request-choices",{signal});
