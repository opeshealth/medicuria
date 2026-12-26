/**
 * The clinical part of a referral letter: the signed summary note, the allergies and the medicines, read from the patient's record when the
 * letter is opened. The next hospital treats the patient from this paper: a part that could not be read says so, it is never "none".
 */
import {parseDosage,parseMeds,parseNote,parseNoteIndex,parseVisits,str} from "../../components/encounters/record-data";
import type {PaperSection} from "../../components/drawn-support/print-html";
import {allergyName,allergyWords,readAllergySummary} from "../allergies/allergy-reading.mjs";
import {stateLabel} from "../clinical/server-message";
import {everyPage} from "../clinical/vitals-line.mjs";

type Lang="en"|"fr";
export type LetterReferral={id:string;patientId:string|null;/** A drawn referral form carries these two in its own words. */form?:{summary:string;treatment:string}|null};
export type Read=(url:string)=>Promise<{ok:boolean;body:unknown}>;
const TEXT={
 en:{summary:"Clinical summary",note:"Summary",treatment:"Current treatment",allergies:"Allergies",medicines:"Medicines",unread:"Not read",noDose:"Dose not read",none:"No medicine prescribed on the record",more:"More medicines",moreText:"See the patient’s record"},
 fr:{summary:"Résumé clinique",note:"Résumé",treatment:"Traitement en cours",allergies:"Allergies",medicines:"Médicaments",unread:"Non lu",noDose:"Dose non lue",none:"Aucun médicament prescrit au dossier",more:"Autres médicaments",moreText:"Voir le dossier du patient"},
} as const;
/** Visits searched for the note, and medicines written with their dose: enough for a letter, without reading a whole life. */
const VISITS=20,MEDICINES=30;
/** A completed order may still be taken at home; a draft, a stopped or a cancelled one is no treatment. */
const TAKEN=["AUTHORIZED","HELD","COMPLETED"];

export const readJson:Read=async url=>{
 try{
  const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  return {ok:r.status===200,body:r.status===200?await r.json():null};
 }catch{return {ok:false,body:null};}
};

/** The text of the note the referral was sent with. The referral keeps the note's number; its visit is found in the patient's record. */
async function summaryOf(id:string,patient:string,read:Read):Promise<{title:string;text:string}|null>{
 const [detail,chart]=await Promise.all([read("/api/referrals/proxy/detail/"+id),read("/api/beds/proxy/encounter-worklist-chart/"+patient)]);
 const papers=(detail.body as {attachments?:{document_ref?:unknown;kind_code?:unknown}[]}|null)?.attachments;
 const note=Array.isArray(papers)?str(papers.find(p=>p.kind_code==="CLINICAL_SUMMARY")?.document_ref):"";
 const visits=chart.ok?parseVisits(chart.body,patient):null;
 if(!note||!visits)return null;
 const base="/api/clinical/longitudinal/"+patient+"/";
 for(const visit of visits.slice(0,VISITS)){
  // Every page of the visit's notes: the note of the referral may be the sixtieth.
  const notes=await everyPage(base+visit.encounterId+"/note-index",async address=>{const page=await read(address);return page.ok?page.body:null;});
  if(!notes||!parseNoteIndex({data:{notes}})?.some(n=>n.id===note))continue;
  const found=await read(base+visit.encounterId+"/notes/"+note),text=found.ok?parseNote(found.body):null;
  if(!text)return null;
  const parts=Object.entries(text.sections).map(([k,v])=>k.replace(/[_-]+/g," ").replace(/^./,c=>c.toUpperCase())+": "+v);
  return {title:text.title,text:(parts.length?parts.join("\n"):text.body).trim()};
 }
 return null;
}
async function allergiesOf(patient:string,lang:Lang,read:Read):Promise<string|null>{
 const r=await read("/api/allergies/proxy/summary/"+patient),a=r.ok?readAllergySummary(r.body,patient):null;
 if(!a||(a.status==="unknown"&&a.why==="unread"))return null;
 if(a.status!=="present")return allergyWords(a,lang);
 const names=[...new Set(a.active.map(e=>allergyName(e)+(allergyName(e)&&e.criticality==="high"?" (!)":"")).filter(Boolean))];
 return allergyWords({status:"present",summary:names.join(", ")},lang);
}
async function medicinesOf(patient:string,lang:Lang,read:Read):Promise<[string,string][]|null>{
 const t=TEXT[lang],r=await read("/api/medication/proxy/patientOrders/"+patient),all=r.ok?parseMeds(r.body):null;
 if(!all)return null;
 const taken=all.filter(m=>TAKEN.includes(m.status.toUpperCase()));
 if(!taken.length)return [[t.medicines,t.none]];
 const lines=await Promise.all(taken.slice(0,MEDICINES).map(async(m):Promise<[string,string]>=>{
  const d=await read("/api/medication/proxy/detail/"+m.orderId),how=d.ok?parseDosage(d.body):null;
  const dose=[how?.dose,how?.frequency,how?.route].filter(Boolean).join(" · ")||t.noDose;
  return [m.medication,m.status.toUpperCase()==="AUTHORIZED"?dose:dose+" ("+stateLabel(m.status,lang)+")"];
 }));
 return taken.length>MEDICINES?[...lines,[t.more,t.moreText]]:lines;
}

/** The three clinical sections of the letter, in the order the next doctor needs them. */
export async function letterSections(r:LetterReferral,lang:Lang,read:Read=readJson):Promise<PaperSection[]>{
 const t=TEXT[lang],p=r.patientId;
 const [summary,allergies,medicines]=await Promise.all([p&&!r.form?summaryOf(r.id,p,read):null,p?allergiesOf(p,lang,read):null,p?medicinesOf(p,lang,read):null]);
 return [
  {heading:t.summary,rows:r.form?[[t.note,r.form.summary||t.unread],[t.treatment,r.form.treatment||t.unread]]:[[summary?.title||t.note,summary?.text||t.unread]]},
  {heading:t.allergies,rows:[[t.allergies,allergies??t.unread]]},
  {heading:t.medicines,rows:medicines??[[t.medicines,t.unread]]},
 ];
}
