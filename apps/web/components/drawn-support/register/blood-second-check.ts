/** The second check of a blood group or a cross-match: what the checker answers, and the patient's group a cross-match is read with. */
import type {Field,Input} from "./types";

type Lab={kind:string;patientRef:string;sampleRef:string;groupCode:string|null;status:string};

export const SECOND_CHECK:Field[]=[
 {k:"answer",l:{en:"Is this result right?",fr:"Ce résultat est-il juste ?"},t:"select",r:true,o:[{v:"RIGHT",l:{en:"Yes, it is right",fr:"Oui, il est juste"}},{v:"WRONG",l:{en:"No, refuse it",fr:"Non, le refuser"}}]},
 {k:"note",l:{en:"What is wrong (only when you refuse it)",fr:"Ce qui est faux (seulement en cas de refus)"},t:"text",r:false},
];

/** The decision for the service, or null when a refusal has no reason (3 letters or more, as the service asks) or nothing was answered. */
export function decisionOf(input:Input):{decision:"VERIFY"}|{decision:"REJECT";note:string}|null{
 if(input.answer==="RIGHT")return {decision:"VERIFY"};
 const note=String(input.note??"").trim().slice(0,300);
 return input.answer==="WRONG"&&note.length>=3?{decision:"REJECT",note}:null;
}

/** The patient's group: the result's own, or for a cross-match the group recorded from the same sample. Empty when there is none or they differ. */
export function patientGroupOf(x:Lab,all:Lab[]):string{
 if(x.kind==="GROUPING")return x.groupCode??"";
 const groups=new Set(all.filter(g=>g.kind==="GROUPING"&&g.patientRef===x.patientRef&&g.sampleRef===x.sampleRef&&(g.status==="RECORDED"||g.status==="VERIFIED")).map(g=>g.groupCode??""));
 return groups.size===1?[...groups][0]:"";
}
