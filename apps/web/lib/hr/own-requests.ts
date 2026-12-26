/**
 * What a member of staff can ask about themselves, from "My profile" or their own staff file: leave the hospital, move to another department,
 * overtime, a shift swap, a badge, corrected times. One list for every page, so the words and the addresses are the same everywhere.
 * The HR service takes the person from the sign-in, tells whoever decides, and carries the request out when somebody else approves it
 * (POST /me/requests, contract medicuria-m24-hr-v1.yaml; a swap goes to POST /roster-swaps). No rule is held here.
 */
import {call,type Result} from "./client";

export type Choices={linked:boolean;staffId?:string;departments?:{id:string;name:string}[];positions?:{id:string;title:string;departmentId:string}[];
 shifts?:{id:string;startsAt:string;endsAt:string;templateCode:string}[];colleagues?:{id:string;givenName:string;familyName:string}[]};
export type OwnKind="OVERTIME"|"SWAP"|"TRANSFER"|"RESIGNATION"|"BADGE_NEW"|"CARD_LOST"|"ATTENDANCE_CORRECTION";
export type OwnFieldKey="date"|"post"|"in"|"out"|"shift"|"with"|"reason";
type Pair=readonly [string,string];

/** The words of every kind, also of the pay question that the pay page sends. */
export const OWN_LABEL:Record<string,Pair>={OVERTIME:["Overtime","Heures supplémentaires"],SWAP:["Shift swap","Échange de garde"],TRANSFER:["Transfer","Mutation"],RESIGNATION:["Resignation","Démission"],
 BADGE_NEW:["New badge","Nouveau badge"],CARD_LOST:["Badge lost","Badge perdu"],ATTENDANCE_CORRECTION:["Clock correction","Correction de pointage"],PAY_QUERY:["Question about pay","Question sur la paie"]};
export const OWN_KINDS=["OVERTIME","SWAP","TRANSFER","RESIGNATION","BADGE_NEW","CARD_LOST","ATTENDANCE_CORRECTION"] as const satisfies readonly OwnKind[];
export const ownWord=(kind:string,fr:boolean)=>OWN_LABEL[kind]?.[fr?1:0]??kind;

export const OWN_FIELDS:Record<OwnKind,readonly {k:OwnFieldKey;l:Pair;type:"date"|"time"|"select"|"area";optional?:boolean}[]>={
 OVERTIME:[{k:"date",l:["Day","Jour"],type:"date"},{k:"in",l:["From","De"],type:"time"},{k:"out",l:["To","À"],type:"time"},{k:"reason",l:["Why","Motif"],type:"area"}],
 SWAP:[{k:"shift",l:["My shift","Ma garde"],type:"select"},{k:"with",l:["Colleague who takes it","Collègue qui la prend"],type:"select"},{k:"reason",l:["Why","Motif"],type:"area"}],
 TRANSFER:[{k:"post",l:["Post and department","Poste et service"],type:"select"},{k:"date",l:["First day","Premier jour"],type:"date"},{k:"reason",l:["Why","Motif"],type:"area"}],
 RESIGNATION:[{k:"date",l:["Last working day","Dernier jour travaillé"],type:"date"},{k:"reason",l:["Why","Motif"],type:"area"}],
 BADGE_NEW:[{k:"reason",l:["Why","Motif"],type:"area"}],
 CARD_LOST:[{k:"reason",l:["What happened","Ce qui s’est passé"],type:"area"}],
 ATTENDANCE_CORRECTION:[{k:"date",l:["Day","Jour"],type:"date"},{k:"in",l:["Time in","Entrée"],type:"time",optional:true},{k:"out",l:["Time out","Sortie"],type:"time",optional:true},{k:"reason",l:["What is wrong","Ce qui est faux"],type:"area"}]};

/** The choices of a select. `when` writes the time of a shift in the hospital's own format. */
export function ownOptions(k:OwnFieldKey,c:Choices,when:(iso:string)=>string):[string,string][]{
 if(k==="shift")return (c.shifts??[]).map(s=>[s.id,`${when(s.startsAt)} · ${s.templateCode}`]);
 if(k==="with")return (c.colleagues??[]).map(x=>[x.id,`${x.familyName} ${x.givenName}`]);
 if(k==="post")return (c.positions??[]).map(p=>[p.id,`${p.title} · ${(c.departments??[]).find(d=>d.id===p.departmentId)?.name??""}`]);
 return [];
}
export type OwnSend={ok:true;path:string;body:Record<string,unknown>}|{ok:false;message:Pair};
/** The address and the body of a request, or what is still missing. Times are the hospital's, as typed; the service adds the time zone. */
export function ownRequest(kind:OwnKind,v:Record<string,string|undefined>,c:Choices):OwnSend{
 const at=(k:string)=>(v[k]??"").trim();
 const missing=OWN_FIELDS[kind].find(f=>!f.optional&&!at(f.k));
 if(missing)return {ok:false,message:[`Fill in: ${missing.l[0]}`,`À remplir : ${missing.l[1]}`]};
 const least=kind==="SWAP"?5:3;   // the shortest reason each address takes
 if(at("reason").length<least)return {ok:false,message:["Write the reason in a few words.","Indiquez le motif en quelques mots."]};
 if(kind==="SWAP")return {ok:true,path:"roster-swaps",body:{staffId:c.staffId,shiftId:at("shift"),colleagueStaffId:at("with"),reason:at("reason")}};
 const body:Record<string,unknown>={kind,reason:at("reason")};
 if(at("date"))body.workDate=at("date");
 if(at("in"))body.clockIn=at("in");
 if(at("out"))body.clockOut=at("out");
 if(kind==="TRANSFER"){body.toPositionId=at("post");body.toDepartmentId=(c.positions??[]).find(p=>p.id===at("post"))?.departmentId;}
 return {ok:true,path:"me/requests",body};
}
export const readChoices=(signal?:AbortSignal):Promise<Result<Choices>>=>call<Choices>("GET","me/request-choices",{signal});
