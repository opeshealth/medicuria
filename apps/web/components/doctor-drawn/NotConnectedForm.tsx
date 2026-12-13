"use client";
/**
 * A drawn side form (2-doctor.html DIALOG: title, the drawn fields, one main button) for a doctor action that has no hospital service yet.
 * Every field works on screen. The final button never claims a save: it shows the plain bilingual notice "nothing was saved".
 * No invented data: fields start empty (the patient field shows the patient on screen, read-only).
 */
import {useEffect,useId,useState} from "react";
import {Check} from "lucide-react";
import d from "./drawing.module.css";
import {DrawnSidePanel} from "./DrawnSidePanel";

export type NcLang="en"|"fr";
export const NOT_CONNECTED={
 en:"Not connected to the hospital system yet: nothing was saved.",
 fr:"Pas encore relié au système de l'hôpital : rien n'a été enregistré.",
} as const;
export const NOT_CONNECTED_LIST={
 en:"Not connected to the hospital system yet: there is nothing to show.",
 fr:"Pas encore relié au système de l'hôpital : rien à afficher.",
} as const;

export type NcField={label:string;kind?:"text"|"date"|"time"|"area"|"number"|"select";options?:string[];required?:boolean};
export type NcForm={title:string;fields:NcField[];submit:string};

const W={en:{close:"Close",patient:"Patient",choose:"Choose",need:"Fill in: {x}"},fr:{close:"Fermer",patient:"Patient",choose:"Choisir",need:"À remplir : {x}"}};

/** The drawn forms that have no service yet, in English and French, keyed by action. */
export function ncForms(lang:NcLang):Record<string,NcForm>{
 const fr=lang==="fr";
 const BLOOD=fr?["Culot globulaire","Sang total","Plaquettes","Plasma frais congelé","Cryoprécipité","Groupage et compatibilité"]
  :["Packed red cells","Whole blood","Platelets","Fresh frozen plasma","Cryoprecipitate","Blood group and cross-match"];
 const URG=fr?["Routine","Urgent"]:["Routine","Urgent"];
 return {
  followUp:{title:fr?"Programmer un suivi":"Book follow-up",submit:fr?"Programmer":"Book",
   fields:[{label:fr?"Date":"Date",kind:"date",required:true},{label:fr?"Motif":"Purpose",required:true}]},
  blood:{title:fr?"Commander du sang":"Order blood",submit:fr?"Envoyer la demande":"Send request",
   fields:[{label:fr?"Produit":"Product",kind:"select",options:BLOOD,required:true},{label:fr?"Unités":"Units",kind:"number",required:true},{label:fr?"Urgence":"Urgency",kind:"select",options:URG},{label:fr?"Motif":"Reason",kind:"area",required:true}]},
  allergy:{title:fr?"Ajouter une allergie":"Add allergy",submit:fr?"Enregistrer l’allergie":"Save allergy",
   fields:[{label:fr?"Substance":"Substance",required:true},{label:fr?"Réaction":"Reaction",required:true},{label:fr?"Gravité":"Severity",kind:"select",options:fr?["Légère","Modérée","Sévère"]:["Mild","Moderate","Severe"]}]},
  retriage:{title:fr?"Refaire le triage":"Repeat triage",submit:fr?"Envoyer au triage":"Send to triage",
   fields:[{label:fr?"Motif":"Reason",kind:"area",required:true}]},
  round:{title:fr?"Visite de service":"Ward round",submit:fr?"Signer la note":"Sign note",
   fields:[{label:fr?"Note":"Note",kind:"area",required:true}]},
  transfer:{title:fr?"Transférer":"Transfer",submit:fr?"Confirmer":"Confirm",
   fields:[{label:fr?"Service":"Ward",required:true},{label:fr?"Motif":"Reason",kind:"area",required:true}]},
  discharge:{title:fr?"Préparer la sortie":"Plan the way home",submit:fr?"Enregistrer le plan":"Save plan",
   fields:[{label:fr?"Date prévue":"Expected date",kind:"date",required:true},{label:fr?"Besoins à domicile":"Needs at home",kind:"area"},{label:fr?"Visite de suivi":"Follow-up visit",kind:"date"},{label:fr?"Médicaments à emporter":"Medicines to take home",kind:"area"}]},
  remind:{title:fr?"Relancer":"Remind",submit:fr?"Envoyer le rappel":"Send reminder",
   fields:[{label:fr?"Message":"Message",kind:"area",required:true}]},
  cancelRef:{title:fr?"Annuler la référence":"Cancel referral",submit:fr?"Confirmer":"Confirm",
   fields:[{label:fr?"Motif":"Reason",kind:"area",required:true}]},
  sendPatient:{title:fr?"Envoyer au patient":"Send to the patient",submit:fr?"Envoyer":"Send",
   fields:[{label:fr?"Message":"Message",kind:"area"}]},
  vitals:{title:fr?"Saisir les constantes":"Record vital signs",submit:fr?"Enregistrer les constantes":"Save vital signs",
   fields:[{label:fr?"Température (°C)":"Temperature (°C)",kind:"number"},{label:fr?"Tension artérielle":"Blood pressure"},{label:fr?"Pouls":"Pulse",kind:"number"},{label:fr?"Fréquence respiratoire":"Breathing rate",kind:"number"},{label:"SpO₂ (%)",kind:"number"},{label:fr?"Poids (kg)":"Weight (kg)",kind:"number"}]},
  admit:{title:fr?"Hospitaliser le patient":"Admit patient",submit:fr?"Hospitaliser":"Admit",
   fields:[{label:fr?"Service":"Ward"},{label:fr?"Motif":"Reason",kind:"area",required:true}]},
  statement:{title:fr?"Imprimer le relevé":"Print statement",submit:fr?"Imprimer":"Print",fields:[]},
 };
}

/** The drawn side form. `patient` is the name on screen (read-only), or null where the drawing has no patient field. */
export function NotConnectedForm({open,form,patient,lang,onClose}:{open:boolean;form:NcForm;patient:string|null;lang:NcLang;onClose:()=>void}){
 const ids=useId(),w=W[lang];
 const [vals,setVals]=useState<string[]>([]),[said,setSaid]=useState(""),[need,setNeed]=useState("");
 useEffect(()=>{if(open){setVals(form.fields.map(()=>""));setSaid("");setNeed("");}},[open,form]);
 const submit=()=>{
  const miss=form.fields.find((f,i)=>f.required&&!(vals[i]??"").trim());
  if(miss){setNeed(w.need.replace("{x}",miss.label));return;}
  setNeed("");setSaid(NOT_CONNECTED[lang]);
 };
 return <DrawnSidePanel open={open} title={form.title} closeLabel={w.close} onClose={onClose}>
  <form onSubmit={e=>{e.preventDefault();submit();}} noValidate data-not-connected-form>
   {patient!==null&&<><label className={d.label} htmlFor={ids+"p"}>{w.patient}</label><input id={ids+"p"} className={d.in} value={patient} readOnly style={{marginBottom:12}}/></>}
   {form.fields.map((f,i)=>{const id=ids+"f"+i,v=vals[i]??"",set=(x:string)=>setVals(s=>{const n=[...s];n[i]=x;return n;});
    return <div key={f.label} style={{marginBottom:12}}><label className={d.label} htmlFor={id}>{f.label}</label>
     {f.kind==="area"?<textarea id={id} className={d.in} style={{minHeight:80}} maxLength={2048} value={v} onChange={e=>set(e.target.value)} required={f.required}/>
      :f.kind==="select"?<select id={id} className={d.in} value={v} onChange={e=>set(e.target.value)} required={f.required}><option value="">{w.choose}</option>{(f.options??[]).map(o=><option key={o} value={o}>{o}</option>)}</select>
      :<input id={id} className={d.in} type={f.kind==="number"?"text":f.kind??"text"} inputMode={f.kind==="number"?"numeric":undefined} maxLength={512} value={v} onChange={e=>set(e.target.value)} required={f.required}/>}</div>;})}
   {need&&<p className={d.pill+" "+d.warn} role="alert" style={{height:"auto",whiteSpace:"normal",padding:8,marginBottom:12}}>{need}</p>}
   <button type="submit" className={d.sm+" "+d.p} disabled={!!said}><Check aria-hidden="true"/>{form.submit}</button>
   {said&&<p className={d.pill+" "+d.warn} role="status" data-not-connected style={{marginTop:12,height:"auto",whiteSpace:"normal",padding:8}}>{said}</p>}
  </form>
 </DrawnSidePanel>;
}
