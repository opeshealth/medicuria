"use client";
/**
 * Drawn forms and documents of 14-wards-maternity.html that no ward service saves yet: Write handover, New stock request, Action taken,
 * New order, Send, Attach, Request an admission, Propose a rule, Retire the rule, and the Print list paper (HÔPITAL PADRE PIO).
 * Each opens with the drawing's fields (DrawnKit FormDialog / ConfirmSheet / DualPreview) and states "Not connected: <reason>"; nothing is invented.
 */
import {useState} from "react";
import {nursingCall} from "../../lib/nursing/client";
import {bff} from "../../lib/clinical-bff";
import {createRequest,failure,getCatalogue,getRequestUnits} from "../../lib/stock-requests/api";
import {Archive,Check,ClipboardPlus,Paperclip,Plus,Printer,Send,UserPlus,type LucideIcon} from "lucide-react";
import {ConfirmSheet,FormDialog,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {DualPreview} from "../drawn-support/DualPreview";

type Bi=[string,string];
const tr=(l:L,x:Bi)=>l==="fr"?x[1]:x[0];
const WARDS:[string,Bi][]=[["medicine",["Medicine","Médecine"]],["surgery",["Surgery","Chirurgie"]],["paediatrics",["Paediatrics","Pédiatrie"]],["maternity",["Maternity","Maternité"]]];
type F={name:string;label:Bi;type?:FieldSpec["type"];required?:boolean;options?:[string,Bi][]};
type Spec={title:Bi;ok:Bi;icon:LucideIcon;button:Bi;fields:F[];why:Bi;primary?:boolean;
 /** Saves through a real service; the command id is fixed per open dialog so a retry after a lost reply makes no duplicate. */
 save?:(v:Record<string,string>,commandId:string,l:L)=>Promise<string|null>};

export const WARD_DIALOGS={
 handover:{title:["Ward handover","Transmission du service"],ok:["Save","Enregistrer"],icon:Plus,button:["Write handover","Écrire la transmission"],primary:true,
  fields:[{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},{name:"text",label:["Risks, pending work and changes","Risques, travail en attente et changements"],type:"textarea",required:true}],
  why:["no service stores ward handovers yet.","aucun service n’enregistre encore les transmissions."],
  // V515 handover note to the ward's nurses (POST nursing/handover-notes, nursing_handover:submit or nursing_handover_note:write on the server).
  save:async(v,commandId,l)=>{
   const ward=WARDS.find(([k])=>k===v.ward);const text=((ward?tr(l,ward[1])+": ":"")+(v.text??"").trim()).slice(0,1000);
   if(!(v.text??"").trim())return tr(l,["Write the handover first.","Écrivez d’abord la transmission."]);
   const r=await nursingCall("POST","handover-notes",{commandId,toRole:"NURSE",body:text});
   return r.ok?null:r.status===401||r.status===403?tr(l,["Your role may not leave ward handovers.","Votre rôle ne peut pas laisser de transmissions."]):tr(l,["The handover was not saved; try again.","La transmission n’a pas été enregistrée ; réessayez."]);
  }},
 stock:{title:["New stock request","Nouvelle demande de stock"],ok:["Send","Envoyer"],icon:Plus,button:["New request","Nouvelle demande"],primary:true,
  fields:[{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},{name:"item",label:["Item","Article"],required:true},{name:"qty",label:["Quantity","Quantité"],type:"number",required:true},{name:"reason",label:["Reason","Motif"],type:"textarea",required:true}],
  why:["ward stock requests are not yet sent to the stock office service from this page.","les demandes de stock du service ne sont pas encore envoyées au magasin depuis cette page."],
  // M22 department request (m22:request and unit membership checked by the server): the ward's request unit, the stock list item named, submitted at once.
  save:async(v,commandId,l)=>{
   const qty=Number(v.qty);if(!Number.isInteger(qty)||qty<1)return tr(l,["Enter a whole quantity.","Saisissez une quantité entière."]);
   const item=(v.item??"").trim();const reason=(v.reason??"").trim();if(!item||!reason)return tr(l,["Fill in every field.","Remplissez tous les champs."]);
   try{
    const ward=WARDS.find(([k])=>k===v.ward);
    const units=(await getRequestUnits()).filter(u=>u.roles.includes("REQUESTER"));
    const unit=units.find(u=>ward&&[u.en,u.fr,u.unitCode].some(x=>x.toLowerCase().includes(ward[1][0].toLowerCase())||x.toLowerCase().includes(ward[1][1].toLowerCase())))??(units.length===1?units[0]:undefined);
    if(!unit)return tr(l,["You may not request stock for this ward.","Vous ne pouvez pas demander de stock pour ce service."]);
    const found=await getCatalogue(item);const low=item.toLowerCase();
    const exact=found.filter(c=>c.title.toLowerCase()===low||c.sku.toLowerCase()===low);const pick=exact.length===1?exact[0]:found.length===1?found[0]:undefined;
    if(!pick)return found.length?tr(l,["Several items match; type the exact name or code from the stock list.","Plusieurs articles correspondent ; saisissez le nom ou le code exact."]):tr(l,["No item of the stock list has this name.","Aucun article de la liste de stock ne porte ce nom."]);
    await createRequest({unitCode:unit.unitCode,neededBy:new Date().toISOString().slice(0,10),priority:"ROUTINE",reason,lines:[{stockItemId:pick.stockItemId,quantity:qty}],submit:true,commandId});
    return null;
   }catch(e){const f=failure(e);return f.kind==="denied"||f.kind==="login"?tr(l,["Your role may not request stock.","Votre rôle ne peut pas demander de stock."]):f.kind==="refused"?tr(l,["The stock office refused the request","Le magasin a refusé la demande"])+" ("+f.code+").":tr(l,["Not sent; try again.","Non envoyée ; réessayez."]);}
  }},
 action:{title:["Action taken","Action menée"],ok:["Save","Enregistrer"],icon:Check,button:["Record action","Noter l’action"],
  fields:[{name:"done",label:["What was done","Ce qui a été fait"],type:"textarea",required:true}],
  why:["no inpatient-stay service stores ward actions yet.","aucun service de séjour n’enregistre encore les actions du service."]},
 order:{title:["New order","Nouvelle demande"],ok:["Save","Enregistrer"],icon:Plus,button:["New order","Nouvelle demande"],primary:true,
  fields:[{name:"record",label:["Patient record","Dossier du patient"],required:true},
   {name:"kind",label:["Kind","Type"],type:"select",required:true,options:[["lab",["Laboratory test","Analyse de laboratoire"]],["imaging",["Imaging","Imagerie"]],["blood",["Blood","Sang"]]]},
   {name:"what",label:["What is asked","Ce qui est demandé"],type:"textarea",required:true},
   {name:"urgency",label:["Urgency","Urgence"],type:"select",required:true,options:[["routine",["Routine","Routine"]],["urgent",["Urgent","Urgent"]]]},
   {name:"result",label:["Result","Résultat"],type:"textarea"}],
  why:["the ward cannot place laboratory, imaging or blood orders from this page yet.","le service ne peut pas encore passer ces demandes depuis cette page."]},
 send:{title:["Send","Envoyer"],ok:["Send","Envoyer"],icon:Send,button:["Send","Envoyer"],
  fields:[{name:"checked",label:["I have checked this","J’ai vérifié"],type:"checkbox"}],
  why:["no ward order service exists yet.","aucun service de demandes du service n’existe encore."]},
 attach:{title:["Attach a file","Joindre un fichier"],ok:["Attach","Joindre"],icon:Paperclip,button:["Attach","Joindre"],
  fields:[{name:"file",label:["File","Fichier"],type:"file",required:true}],
  why:["no ward order service stores files yet.","aucun service de demandes du service ne stocke encore de fichiers."]},
 admission:{title:["Request an admission","Demander une admission"],ok:["Send request","Envoyer la demande"],icon:UserPlus,button:["Request an admission","Demander une admission"],
  fields:[{name:"name",label:["Patient name","Nom du patient"],required:true},{name:"record",label:["Record number","Numéro de dossier"],required:true},
   {name:"sex",label:["Sex","Sexe"],type:"select",required:true,options:[["male",["Male","Masculin"]],["female",["Female","Féminin"]]]},
   {name:"age",label:["Age","Âge"],type:"number",required:true},{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},
   {name:"doctor",label:["Doctor","Médecin"],required:true},{name:"reason",label:["Reason","Motif"],type:"textarea",required:true}],
  why:["no admission-request service exists yet; admit through the bed board.","aucun service de demande d’admission n’existe encore ; admettez par le tableau des lits."]},
 rule:{title:["Propose a rule","Proposer une règle"],ok:["Send for approval","Envoyer pour approbation"],icon:ClipboardPlus,button:["Propose a rule","Proposer une règle"],
  fields:[{name:"code",label:["Category code","Code de catégorie"],required:true},{name:"minutes",label:["Minutes before overdue","Minutes avant retard"],type:"number",required:true},
   {name:"critical",label:["Critical task (escalates)","Tâche critique (alerte)"],type:"checkbox"},{name:"escalate",label:["Minutes overdue before escalation","Minutes de retard avant alerte"],type:"number"},
   {name:"second",label:["A second nurse must verify","Un second infirmier vérifie"],type:"checkbox"},{name:"policy",label:["Hospital policy document","Document de politique de l’hôpital"],required:true}],
  why:["ward task rules are not yet stored in the facility settings service.","les règles de tâches ne sont pas encore enregistrées dans le service des paramètres."],
  // V661: proposed here, applied only once a different person approves it (Ward settings › Task rules).
  save:async(v,commandId,l)=>{
   const code=(v.code??"").trim().toUpperCase();const minutes=Number(v.minutes);const critical=v.critical==="1";
   const esc=v.escalate?Number(v.escalate):null;
   if(!/^[A-Z][A-Z0-9_]{1,39}$/.test(code))return tr(l,["Use capital letters, digits and _ for the category code.","Utilisez majuscules, chiffres et _ pour le code."]);
   if(!Number.isInteger(minutes)||minutes<1||minutes>10080||(esc!==null&&(!Number.isInteger(esc)||esc<1||esc>10080)))return tr(l,["Minutes must be whole numbers from 1 to 10080.","Les minutes vont de 1 à 10080."]);
   if(critical&&esc===null)return tr(l,["A critical task needs the minutes before escalation.","Une tâche critique demande les minutes avant alerte."]);
   const r=await bff("beds","POST","ward-task-rules",{body:{commandId,categoryCode:code,minutesBeforeOverdue:minutes,critical,escalateAfterMinutes:esc,secondNurseVerifies:v.second==="1",policyReference:(v.policy??"").trim()}});
   if(r.ok){if(typeof window!=="undefined")window.dispatchEvent(new Event("ward-task-rules-changed"));return null;}
   return r.status===401||r.status===403?tr(l,["Only an administrator may propose a rule.","Seul un administrateur peut proposer une règle."]):tr(l,["Not sent; try again.","Non envoyée ; réessayez."]);
  }},
} satisfies Record<string,Spec>;
export type WardDialogKey=keyof typeof WARD_DIALOGS;

/** A drawn button that opens one of the forms above, with its Not connected notice. */
export function WardFormButton({k,l}:{k:WardDialogKey;l:L}){
 const [open,setOpen]=useState(false);const s:Spec=WARD_DIALOGS[k];const I=s.icon;
 const [cmd,setCmd]=useState("");
 return <>
  <button type="button" className={s.primary?"button-primary b":"button-secondary b"} aria-haspopup="dialog" data-ward-form={k} onClick={()=>{setCmd(crypto.randomUUID());setOpen(true);}}><I aria-hidden="true"/>{tr(l,s.button)}</button>
  {open&&<FormDialog title={tr(l,s.title)} ok={tr(l,s.ok)} close={tr(l,["Close","Fermer"])} lang={l} notConnected={s.save?undefined:tr(l,s.why)} onClose={()=>setOpen(false)}
   onSubmit={s.save?async v=>{const e=await s.save!(v,cmd,l);if(e===null)setOpen(false);return e;}:undefined}
   fields={s.fields.map(f=>({name:f.name,label:tr(l,f.label),type:f.type,required:f.required,options:f.options?.map(([v,b])=>[v,tr(l,b)] as [string,string])}))}/>}
 </>;
}

/** Ward settings › Retire: the drawn confirmation (Close, Retire). */
export function RetireRuleButton({l,rule,onDone}:{l:L;rule?:{ruleId:string;version:number};onDone?:()=>void}){
 const [open,setOpen]=useState(false);const [cmd,setCmd]=useState("");const [busy,setBusy]=useState(false);const [err,setErr]=useState<string|null>(null);
 const retire=async()=>{if(!rule)return;setBusy(true);setErr(null);
  const r=await bff("beds","POST","ward-task-rules/"+rule.ruleId+"/retire",{body:{commandId:cmd,version:rule.version,reason:tr(l,["Retired from the ward settings","Retirée depuis les paramètres du service"])}});
  setBusy(false);if(r.ok){setOpen(false);onDone?.();return;}
  setErr(r.status===403||r.status===401?tr(l,["Only an administrator may retire a rule.","Seul un administrateur peut retirer une règle."]):r.status===409?tr(l,["The rule changed meanwhile; reload the page.","La règle a changé ; rechargez la page."]):tr(l,["Not retired; try again.","Non retirée ; réessayez."]));};
 return <>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setCmd(crypto.randomUUID());setErr(null);setOpen(true);}}><Archive aria-hidden="true"/>{tr(l,["Retire","Retirer"])}</button>
  {open&&<ConfirmSheet title={tr(l,["Retire the rule","Retirer la règle"])} body={tr(l,["The rule stops applying to new tasks. Tasks already open keep it.","La règle ne s’applique plus aux nouvelles tâches. Les tâches ouvertes la gardent."])}
   ok={tr(l,["Retire","Retirer"])} close={tr(l,["Close","Fermer"])} onOk={()=>void retire()} onClose={()=>setOpen(false)} busy={busy}
   off={err??(rule?undefined:tr(l,["Choose an active rule in the Task rules list to retire it.","Choisissez une règle active dans la liste des règles de tâches."]))}/>}
 </>;
}

/** Print list: the drawn paper (hospital letterhead, list columns). Rows come only from the page's service reads; without them the paper says so. */
export function PrintListButton({l,title,cols,rows}:{l:L;title:Bi;cols:Bi[];rows?:string[][]}){
 const [open,setOpen]=useState(false);
 return <>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Printer aria-hidden="true"/>{tr(l,["Print list","Imprimer la liste"])}</button>
  <DualPreview lang={l} onClose={()=>setOpen(false)} content={open?{title:tr(l,title),table:{columns:cols.map(c=>tr(l,c)),rows:rows??[]},
   warning:rows?undefined:tr(l,["Not connected: no service lists inpatient stays yet, so the list is empty.","Non connecté : aucun service ne liste encore les séjours ; la liste est vide."])}:null}/>
 </>;
}
