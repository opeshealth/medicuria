/**
 * The malaria doses on a child's own vaccine record (maternity service, V1300). The programme page shows them beside its form and puts the new dose there
 * first, so a dose is not given twice and is not missing from the child's card. Pure, so it is tested without a browser.
 */
import type {ChildVaccine,ChildVaccines} from "../../maternity/client.ts";

const MALARIA=/MALARIA|PALU|RTS|R21|MOSQUIRIX/;
export const isMalaria=(vaccine:string)=>MALARIA.test(vaccine.toUpperCase());
/** The malaria doses on the card, the last one first. A line entered in error is not a dose. */
export const malariaDoses=(card:Pick<ChildVaccines,"items">):ChildVaccine[]=>card.items.filter(v=>!v.errorReason&&isMalaria(v.vaccine)).sort((a,b)=>b.givenOn.localeCompare(a.givenOn)||b.doseNumber-a.doseNumber);
/** The name the hospital gives this vaccine: as on the child's earlier dose, else as in its own calendar. */
export const malariaName=(card:ChildVaccines|null):string=>(card?malariaDoses(card)[0]?.vaccine:undefined)??card?.calendar.find(d=>isMalaria(d.vaccine))?.vaccine??"MALARIA";
export const onCard=(card:ChildVaccines|null,dose:string):ChildVaccine|null=>card&&dose.trim()!==""?malariaDoses(card).find(v=>v.doseNumber===Number(dose))??null:null;

/** The dose of the drawn form as the child's record takes it. Null: the form is not complete. */
export function doseBody(v:Record<string,string>,card:ChildVaccines|null):Record<string,unknown>|null{
 const dose=Number(v.f1);
 if(!v.f0||!(v.f1??"").trim()||!Number.isInteger(dose)||dose<0||dose>20||!(v.f2??"").trim()||!v.f3)return null;
 return {vaccine:malariaName(card),doseNumber:dose,givenOn:v.f3,lot:v.f2.trim(),givenElsewhere:false,nextDueOn:v.f4||null,note:v.f5?.trim()||null};
}
/**
 * The dose is on the child's card already. Same day: it is this very dose (the nurse wrote it there, or the first try got that far), so only the programme
 * line is still to be made. Another day, or a programme line that is there too: the dose would be recorded twice.
 */
export function already(card:ChildVaccines|null,v:Record<string,string>,lines:readonly {patientRef?:string|null;v:Record<string,unknown>}[]):"new"|"line"|"twice"{
 const dose=Number(v.f1),same=onCard(card,v.f1??"");
 if(lines.some(x=>x.patientRef===v.f0&&String(x.v.f1??"")!==""&&Number(x.v.f1)===dose))return "twice";
 return !same?"new":same.givenOn.slice(0,10)===v.f3?"line":"twice";
}
/**
 * What the answer of the child's record means for the programme line. saved: go on. twice: the dose is there already, nothing more is written. apart: this
 * job or hospital does not write on that record, so the line is kept in the programme and the person is told. failed: nothing was saved, try again.
 */
export type CardAnswer="saved"|"twice"|"apart"|"failed";
export const cardAnswer=(r:{ok:boolean;status:number;error?:string}):CardAnswer=>r.ok?"saved":r.error==="already_recorded"?"twice":r.status===403||r.error==="module_not_authorized"?"apart":"failed";
