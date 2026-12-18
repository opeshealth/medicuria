"use client";
/**
 * Drawn forms and documents of 14-wards-maternity.html that no ward service saves yet: Write handover, New stock request, Action taken,
 * New order, Send, Attach, Request an admission, Propose a rule, Retire the rule, and the Print list paper (HÔPITAL PADRE PIO).
 * Each opens with the drawing's fields (DrawnKit FormDialog / ConfirmSheet / DualPreview) and states "Not connected: <reason>"; nothing is invented.
 */
import {useState} from "react";
import {Archive,Check,ClipboardPlus,Paperclip,Plus,Printer,Send,UserPlus,type LucideIcon} from "lucide-react";
import {ConfirmSheet,FormDialog,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {DualPreview} from "../drawn-support/DualPreview";

type Bi=[string,string];
const tr=(l:L,x:Bi)=>l==="fr"?x[1]:x[0];
const WARDS:[string,Bi][]=[["medicine",["Medicine","Médecine"]],["surgery",["Surgery","Chirurgie"]],["paediatrics",["Paediatrics","Pédiatrie"]],["maternity",["Maternity","Maternité"]]];
type F={name:string;label:Bi;type?:FieldSpec["type"];required?:boolean;options?:[string,Bi][]};
type Spec={title:Bi;ok:Bi;icon:LucideIcon;button:Bi;fields:F[];why:Bi;primary?:boolean};

export const WARD_DIALOGS={
 handover:{title:["Ward handover","Transmission du service"],ok:["Save","Enregistrer"],icon:Plus,button:["Write handover","Écrire la transmission"],primary:true,
  fields:[{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},{name:"text",label:["Risks, pending work and changes","Risques, travail en attente et changements"],type:"textarea",required:true}],
  why:["no service stores ward handovers yet.","aucun service n’enregistre encore les transmissions."]},
 stock:{title:["New stock request","Nouvelle demande de stock"],ok:["Send","Envoyer"],icon:Plus,button:["New request","Nouvelle demande"],primary:true,
  fields:[{name:"ward",label:["Ward","Service"],type:"select",required:true,options:WARDS},{name:"item",label:["Item","Article"],required:true},{name:"qty",label:["Quantity","Quantité"],type:"number",required:true},{name:"reason",label:["Reason","Motif"],type:"textarea",required:true}],
  why:["ward stock requests are not yet sent to the stock office service from this page.","les demandes de stock du service ne sont pas encore envoyées au magasin depuis cette page."]},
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
  why:["ward task rules are not yet stored in the facility settings service.","les règles de tâches ne sont pas encore enregistrées dans le service des paramètres."]},
} satisfies Record<string,Spec>;
export type WardDialogKey=keyof typeof WARD_DIALOGS;

/** A drawn button that opens one of the forms above, with its Not connected notice. */
export function WardFormButton({k,l}:{k:WardDialogKey;l:L}){
 const [open,setOpen]=useState(false);const s:Spec=WARD_DIALOGS[k];const I=s.icon;
 return <>
  <button type="button" className={s.primary?"button-primary b":"button-secondary b"} aria-haspopup="dialog" data-ward-form={k} onClick={()=>setOpen(true)}><I aria-hidden="true"/>{tr(l,s.button)}</button>
  {open&&<FormDialog title={tr(l,s.title)} ok={tr(l,s.ok)} close={tr(l,["Close","Fermer"])} lang={l} notConnected={tr(l,s.why)} onClose={()=>setOpen(false)}
   fields={s.fields.map(f=>({name:f.name,label:tr(l,f.label),type:f.type,required:f.required,options:f.options?.map(([v,b])=>[v,tr(l,b)] as [string,string])}))}/>}
 </>;
}

/** Ward settings › Retire: the drawn confirmation (Close, Retire). */
export function RetireRuleButton({l}:{l:L}){
 const [open,setOpen]=useState(false);
 return <>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Archive aria-hidden="true"/>{tr(l,["Retire","Retirer"])}</button>
  {open&&<ConfirmSheet title={tr(l,["Retire the rule","Retirer la règle"])} body={tr(l,["The rule stops applying to new tasks. Tasks already open keep it.","La règle ne s’applique plus aux nouvelles tâches. Les tâches ouvertes la gardent."])}
   ok={tr(l,["Retire","Retirer"])} close={tr(l,["Close","Fermer"])} onOk={()=>setOpen(false)} onClose={()=>setOpen(false)}
   off={tr(l,["Not connected: ward task rules are not yet stored in the facility settings service.","Non connecté : les règles de tâches ne sont pas encore enregistrées dans le service des paramètres."])}/>}
 </>;
}

/** Print list: the drawn paper (hospital letterhead, list columns). Rows come only from a service; none lists ward stays yet, so the paper says so. */
export function PrintListButton({l,title,cols}:{l:L;title:Bi;cols:Bi[]}){
 const [open,setOpen]=useState(false);
 return <>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Printer aria-hidden="true"/>{tr(l,["Print list","Imprimer la liste"])}</button>
  <DualPreview lang={l} onClose={()=>setOpen(false)} content={open?{title:tr(l,title),table:{columns:cols.map(c=>tr(l,c)),rows:[]},
   warning:tr(l,["Not connected: no service lists inpatient stays yet, so the list is empty.","Non connecté : aucun service ne liste encore les séjours ; la liste est vide."])}:null}/>
 </>;
}
