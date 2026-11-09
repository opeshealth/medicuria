"use client";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import {useRef,useState} from "react";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {csrfHeader} from "../../lib/clinical-bff";
type Locale="en"|"fr";
export type TriageCommandScreen="M03-S03"|"M03-S04"|"M03-S05";
type Info={caseId:string;stage:string;revision:number;arrivedAt:string;waitSeconds:number|null;priority:null|{code:string;rank:number|null;labelEn:string|null;labelFr:string|null};reassessmentDueAt:string|null;overdue:boolean};
type Label={code:string;rank:number;labelEn:string;labelFr:string};
type Step={action:string;extra?:Record<string,unknown>};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const dict={
 en:{language:"Language",patient:"Patient identifier for commands",kase:"Case identifier for commands",load:"Load case",reload:"Refresh",
  hint:"Explicit patient and case identifiers only; there is no unrestricted patient search. Every command is checked again by the server (stage, role, revision).",
  state:"Case state",stage:"Stage",revision:"Revision",wait:"Wait since arrival",priority:"Recorded priority",due:"Reassessment due",overdue:"Reassessment overdue",none:"Not recorded",
  notSet:"Not governed",seconds:"s",yes:"Yes",no:"No",busy:"Working…",
  e401:"Hospital sign-in required.",e404:"Your role or scope cannot perform this step, or the case is not visible.",e409:"The case is not in a state that allows this step.",e412:"The case changed since it was loaded. Refresh and review before retrying.",e422:"The server refused the values entered (for example no active acuity policy, or a label outside it).",e503:"The clinical service is not connected or is unavailable. Nothing was recorded.",
  invalid:"Check the entered values.",done:"Recorded. Revision",replay:"Already processed; the original result stands.",
  needCase:"Load a case first.",
  s03:{title:"Triage assessment",begin:"Start assessment",symptoms:"Symptoms (clinician free text)",addSymptoms:"Record symptoms",obsHeading:"Observation with unit",obsCode:"Observation name",obsValue:"Value",obsUnit:"Unit",obsTime:"Assessment time (leave empty for now)",addObs:"Record observation",
   scores:"Red flags and approved score inputs: no structured red-flag list or approved score is installed. No score is calculated and none is suggested; record clinical findings as free text.",
   submit:"Submit triage assessment",priorityHeading:"Priority from the facility's approved acuity policy",priorityLabel:"Approved priority label",setPriority:"Record priority",noPolicy:"No acuity policy is active for this facility, so no priority can be recorded. A governance proposal must be reviewed and activated by two different people first.",loadingLabels:"Loading approved labels…"},
  s04:{title:"Triage reassessment",previous:"Previous assessment",reason:"Reason for reassessment",request:"Request reassessment",start:"Start reassessment",changed:"Changed observations and findings (clinician free text)",record:"Record reassessment",
   newPriority:"New approved priority",reviseReason:"Reason for the change of priority",revise:"Revise priority",hint:"Recording documents the findings and completes the reassessment, which restarts the governed interval."},
  s05:{title:"Queue assignment and handover",clinician:"Receiving clinician UUID",destination:"Destination",note:"Handover note",assign:"Assign and request handover",
   receiverHeading:"Receiving clinician",accept:"Accept handover",ack:"Document acknowledgement",finalize:"Finalize handover",hint:"Acceptance and acknowledgement can only be done by the assigned receiving clinician; the requester cannot accept their own handover."},
  notCertified:"Not clinically certified; engineering evidence only."},
 fr:{language:"Langue",patient:"Identifiant du patient pour les commandes",kase:"Identifiant du dossier pour les commandes",load:"Charger le dossier",reload:"Actualiser",
  hint:"Identifiants explicites du patient et du dossier uniquement ; aucune recherche libre de patients. Chaque commande est revérifiée par le serveur (étape, rôle, révision).",
  state:"État du dossier",stage:"Étape",revision:"Révision",wait:"Attente depuis l'arrivée",priority:"Priorité enregistrée",due:"Réévaluation due",overdue:"Réévaluation en retard",none:"Non enregistrée",
  notSet:"Non définie",seconds:"s",yes:"Oui",no:"Non",busy:"En cours…",
  e401:"Connexion hospitalière requise.",e404:"Votre rôle ou périmètre ne permet pas cette étape, ou le dossier n'est pas visible.",e409:"Le dossier n'est pas dans un état qui permet cette étape.",e412:"Le dossier a changé depuis son chargement. Actualisez et vérifiez avant de réessayer.",e422:"Le serveur a refusé les valeurs saisies (par exemple aucune politique d'acuité active, ou une étiquette hors politique).",e503:"Le service clinique n'est pas connecté ou est indisponible. Rien n'a été enregistré.",
  invalid:"Vérifiez les valeurs saisies.",done:"Enregistré. Révision",replay:"Déjà traité ; le résultat initial est conservé.",
  needCase:"Chargez d'abord un dossier.",
  s03:{title:"Évaluation de triage",begin:"Commencer l'évaluation",symptoms:"Symptômes (texte libre du clinicien)",addSymptoms:"Enregistrer les symptômes",obsHeading:"Observation avec unité",obsCode:"Nom de l'observation",obsValue:"Valeur",obsUnit:"Unité",obsTime:"Heure de l'évaluation (vide = maintenant)",addObs:"Enregistrer l'observation",
   scores:"Signes d'alerte et entrées de score approuvées : aucune liste structurée de signes d'alerte ni score approuvé n'est installé. Aucun score n'est calculé ni suggéré ; consignez les constats cliniques en texte libre.",
   submit:"Soumettre l'évaluation de triage",priorityHeading:"Priorité issue de la politique d'acuité approuvée de l'établissement",priorityLabel:"Étiquette de priorité approuvée",setPriority:"Enregistrer la priorité",noPolicy:"Aucune politique d'acuité n'est active pour cet établissement ; aucune priorité ne peut donc être enregistrée. Une proposition de gouvernance doit d'abord être revue et activée par deux personnes différentes.",loadingLabels:"Chargement des étiquettes approuvées…"},
  s04:{title:"Réévaluation de triage",previous:"Évaluation précédente",reason:"Motif de la réévaluation",request:"Demander la réévaluation",start:"Commencer la réévaluation",changed:"Observations et constats modifiés (texte libre du clinicien)",record:"Enregistrer la réévaluation",
   newPriority:"Nouvelle priorité approuvée",reviseReason:"Motif du changement de priorité",revise:"Réviser la priorité",hint:"L'enregistrement documente les constats et termine la réévaluation, ce qui relance l'intervalle défini."},
  s05:{title:"Affectation et transmission en file",clinician:"UUID du clinicien destinataire",destination:"Destination",note:"Note de transmission",assign:"Affecter et demander la transmission",
   receiverHeading:"Clinicien destinataire",accept:"Accepter la transmission",ack:"Documenter l'accusé de réception",finalize:"Finaliser la transmission",hint:"L'acceptation et l'accusé de réception ne peuvent être faits que par le clinicien destinataire affecté ; le demandeur ne peut pas accepter sa propre transmission."},
  notCertified:"Non certifié cliniquement ; preuves d'ingénierie uniquement."}
} as const;
export function TriageCommandPanel({screen}:{screen:TriageCommandScreen}){
 const [lang,setLang]=useState<Locale>("en");useShellLangSync(setLang);const t=dict[lang];
 const [patient,setPatient]=useState(""),[kase,setKase]=useState("");
 const [info,setInfo]=useState<Info|null>(null),[labels,setLabels]=useState<Label[]|null|undefined>(undefined);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [f,setF]=useState({symptoms:"",obsCode:"",obsValue:"",obsUnit:"",obsTime:"",priority:"",reason:"",findings:"",reviseReason:"",clinician:"",destination:"",note:""});
 const ids=useRef(new Map<string,string>());
 const set=(k:keyof typeof f)=>(v:string)=>setF(s=>({...s,[k]:v}));
 const fail=(s:number)=>s===401?t.e401:s===404||s===403?t.e404:s===409?t.e409:s===412?t.e412:s===422?t.e422:t.e503;
 async function post(url:string,body:unknown){
  const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:JSON.stringify(body)});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  return {status:res.status,value};
 }
 async function refresh():Promise<Info|null>{
  if(!UUID.test(patient)||!UUID.test(kase)){setNotice(t.invalid);return null;}
  const r=await post("/api/clinical/triage/annotations/"+patient,{caseIds:[kase]});
  const rows=(r.value as {cases?:Info[]}|null)?.cases;
  if(r.status!==200||!Array.isArray(rows)){setNotice(fail(r.status));setInfo(null);return null;}
  const row=rows[0]??null;setInfo(row);if(!row)setNotice(t.e404);
  return row;
 }
 async function loadLabels(){
  if(labels!==undefined)return;
  try{
   const res=await fetch("/api/clinical/triage/acuity-labels",{cache:"no-store",credentials:"same-origin",redirect:"error",headers:{Accept:"application/json"}});
   const v=res.status===200?await res.json():null;
   setLabels(v&&v.active?v.active.labels as Label[]:null);
  }catch{setLabels(null);}
 }
 async function load(){
  if(busy)return;setBusy(true);setNotice("");
  try{const row=await refresh();if(row&&(screen==="M03-S03"||screen==="M03-S04"))await loadLabels();}finally{setBusy(false);}
 }
 /** Runs commands in order; each uses the revision returned by the previous one. A retry of an identical step reuses its commandId (idempotent replay). */
 async function run(steps:Step[]){
  if(busy)return;
  if(!info){setNotice(t.needCase);return;}
  setBusy(true);setNotice("");
  let rev=info.revision,replayed=true;
  try{
   for(const s of steps){
    const body:Record<string,unknown>={screen,expectedRevision:rev,action:s.action,...(s.extra??{})};
    const key=JSON.stringify([patient,kase,body]);
    const commandId=ids.current.get(key)??crypto.randomUUID();ids.current.set(key,commandId);
    const r=await post("/api/clinical/triage/commands/"+patient+"/"+kase,{commandId,...body});
    const v=r.value as {revision?:number;replay?:boolean}|null;
    if(r.status!==200||!v||typeof v.revision!=="number"){setNotice(fail(r.status));await refresh();return;}
    ids.current.delete(key);rev=v.revision;replayed=replayed&&v.replay===true;
   }
   await refresh();
   setNotice((replayed?t.replay+" ":"")+t.done+" "+rev);
  }catch{setNotice(t.e503);}
  finally{setBusy(false);}
 }
 const need=(...v:string[])=>v.every(x=>x.trim().length>0);
 const isoOrNow=(v:string)=>{if(!v.trim())return new Date().toISOString();const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():"";};
 const priorityLabel=info?.priority?(lang==="fr"?info.priority.labelFr:info.priority.labelEn)??info.priority.code:null;
 const labelSelect=(id:string,value:string,onChange:(v:string)=>void)=>labels===undefined?<p>{t.s03.loadingLabels}</p>:labels===null?<p role="note" className={styles.warning}>{t.s03.noPolicy}</p>:
  <label className={styles.field} htmlFor={id}>{screen==="M03-S04"?t.s04.newPriority:t.s03.priorityLabel}<select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">-</option>{labels.map(l=><option key={l.code} value={l.code}>{lang==="fr"?l.labelFr:l.labelEn}</option>)}</select></label>;
 const title=screen==="M03-S03"?t.s03.title:screen==="M03-S04"?t.s04.title:t.s05.title;
 const stage=info?.stage??"";
 return <section className={styles.root} lang={lang} aria-label={title} data-m03-command-screen={screen}>
  <div className={styles.head}><div><p className={styles.eyebrow}>SYNQORIA · M03 · {screen}</p><h2>{title}</h2></div>
   <label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></div>
  <p className={styles.warning} role="note">{t.hint}</p>
  <form className={styles.panel} onSubmit={e=>{e.preventDefault();void load();}} noValidate>
   <div className={styles.grid}>
    <label className={styles.field} htmlFor={screen+"-patient"}>{t.patient}<input id={screen+"-patient"} value={patient} maxLength={36} autoComplete="off" spellCheck={false} onChange={e=>{setPatient(e.target.value.trim().toLowerCase());setInfo(null);}}/></label>
    <label className={styles.field} htmlFor={screen+"-case"}>{t.kase}<input id={screen+"-case"} value={kase} maxLength={36} autoComplete="off" spellCheck={false} onChange={e=>{setKase(e.target.value.trim().toLowerCase());setInfo(null);}}/></label>
   </div>
   <div className={styles.actions}><button type="submit" disabled={busy}>{info?t.reload:t.load}</button></div>
  </form>
  <div aria-live="polite">{busy&&<p className={styles.notice}>{t.busy}</p>}{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {info&&<div className={styles.panel}><h3>{t.state}</h3><dl>
   <dt>{t.stage}</dt><dd>{info.stage}</dd><dt>{t.revision}</dt><dd>{info.revision}</dd>
   <dt>{t.wait}</dt><dd>{info.waitSeconds===null?"—":info.waitSeconds+" "+t.seconds}</dd>
   <dt>{t.priority}</dt><dd>{priorityLabel??t.none}</dd>
   <dt>{t.due}</dt><dd>{info.reassessmentDueAt??t.notSet}</dd>
   <dt>{t.overdue}</dt><dd>{info.overdue?t.yes:t.no}</dd></dl></div>}
  {info&&screen==="M03-S03"&&<div className={styles.panel}>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="CALLED"} onClick={()=>void run([{action:"ASSESSMENT_BEGIN"}])}>{t.s03.begin}</button></div>
   <label className={styles.field} htmlFor="s03-sym">{t.s03.symptoms}<textarea id="s03-sym" rows={3} maxLength={2000} value={f.symptoms} onChange={e=>set("symptoms")(e.target.value)}/></label>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSING"||!need(f.symptoms)} onClick={()=>void run([{action:"ASSESSMENT_NARRATIVE",extra:{text:f.symptoms}}])}>{t.s03.addSymptoms}</button></div>
   <h3>{t.s03.obsHeading}</h3>
   <div className={styles.grid}>
    <label className={styles.field} htmlFor="s03-oc">{t.s03.obsCode}<input id="s03-oc" value={f.obsCode} maxLength={64} autoComplete="off" onChange={e=>set("obsCode")(e.target.value)}/></label>
    <label className={styles.field} htmlFor="s03-ov">{t.s03.obsValue}<input id="s03-ov" value={f.obsValue} maxLength={256} autoComplete="off" onChange={e=>set("obsValue")(e.target.value)}/></label>
    <label className={styles.field} htmlFor="s03-ou">{t.s03.obsUnit}<input id="s03-ou" value={f.obsUnit} maxLength={48} autoComplete="off" onChange={e=>set("obsUnit")(e.target.value)}/></label>
    <label className={styles.field} htmlFor="s03-ot">{t.s03.obsTime}<input id="s03-ot" type="datetime-local" value={f.obsTime} onChange={e=>set("obsTime")(e.target.value)}/></label>
   </div>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSING"||!need(f.obsCode,f.obsValue,f.obsUnit)} onClick={()=>{const at=isoOrNow(f.obsTime);if(!at){setNotice(t.invalid);return;}void run([{action:"OBSERVATION_RECORD",extra:{observation:{id:crypto.randomUUID(),code:f.obsCode,value:f.obsValue,unit:f.obsUnit,takenAt:at}}}]);}}>{t.s03.addObs}</button></div>
   <p className={styles.footer}>{t.s03.scores}</p>
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSING"} onClick={()=>void run([{action:"ASSESSMENT_ATTEST"}])}>{t.s03.submit}</button></div>
   <h3>{t.s03.priorityHeading}</h3>
   {labelSelect("s03-pr",f.priority,set("priority"))}
   <div className={styles.actions}><button type="button" disabled={busy||stage!=="ASSESSED"||!f.priority} onClick={()=>void run([{action:"CLINICIAN_PRIORITY_SET",extra:{text:f.priority}}])}>{t.s03.setPriority}</button></div>
  </div>}
  {info&&screen==="M03-S04"&&<div className={styles.panel}>
   <p className={styles.footer}>{t.s04.hint}</p>
   <label className={styles.field} htmlFor="s04-reason">{t.s04.reason}<textarea id="s04-reason" rows={2} maxLength={500} value={f.reason} onChange={e=>set("reason")(e.target.value)}/></label>
   <div className={styles.actions}>
    <button type="button" disabled={busy||!need(f.reason)} onClick={()=>void run([{action:"REASSESSMENT_REQUESTED",extra:{rationale:f.reason}}])}>{t.s04.request}</button>
    <button type="button" disabled={busy} onClick={()=>void run([{action:"REASSESSMENT_STARTED"}])}>{t.s04.start}</button></div>
   <label className={styles.field} htmlFor="s04-find">{t.s04.changed}<textarea id="s04-find" rows={3} maxLength={2000} value={f.findings} onChange={e=>set("findings")(e.target.value)}/></label>
   <div className={styles.actions}><button type="button" disabled={busy||!need(f.findings)} onClick={()=>void run([{action:"REASSESSMENT_DOCUMENTED",extra:{text:f.findings}},{action:"REASSESSMENT_COMPLETED"}])}>{t.s04.record}</button></div>
   {labelSelect("s04-pr",f.priority,set("priority"))}
   <label className={styles.field} htmlFor="s04-rr">{t.s04.reviseReason}<input id="s04-rr" value={f.reviseReason} maxLength={500} autoComplete="off" onChange={e=>set("reviseReason")(e.target.value)}/></label>
   <div className={styles.actions}><button type="button" disabled={busy||!f.priority||!need(f.reviseReason)} onClick={()=>void run([{action:"CLINICIAN_PRIORITY_REVISED",extra:{text:f.priority,rationale:f.reviseReason}}])}>{t.s04.revise}</button></div>
  </div>}
  {info&&screen==="M03-S05"&&<div className={styles.panel}>
   <p className={styles.footer}>{t.s05.hint}</p>
   <div className={styles.grid}>
    <label className={styles.field} htmlFor="s05-cl">{t.s05.clinician}<input id="s05-cl" value={f.clinician} maxLength={36} autoComplete="off" spellCheck={false} onChange={e=>set("clinician")(e.target.value.trim().toLowerCase())}/></label>
    <label className={styles.field} htmlFor="s05-dest">{t.s05.destination}<input id="s05-dest" value={f.destination} maxLength={128} autoComplete="off" onChange={e=>set("destination")(e.target.value)}/></label>
    <label className={styles.field} htmlFor="s05-note">{t.s05.note}<input id="s05-note" value={f.note} maxLength={2000} autoComplete="off" onChange={e=>set("note")(e.target.value)}/></label>
   </div>
   <div className={styles.actions}><button type="button" disabled={busy||!UUID.test(f.clinician)} onClick={()=>{
    const steps:Step[]=[];
    if(stage==="PRIORITIZED")steps.push({action:"CLINICIAN_ASSIGNMENT",extra:{reference:f.clinician}});
    if(need(f.destination))steps.push({action:"HANDOVER_DESTINATION",extra:{text:f.destination}});
    steps.push({action:"HANDOVER_REQUEST"});
    if(need(f.note))steps.push({action:"HANDOVER_NOTE",extra:{text:f.note}});
    void run(steps);}}>{t.s05.assign}</button></div>
   <h3>{t.s05.receiverHeading}</h3>
   <div className={styles.actions}>
    <button type="button" disabled={busy} onClick={()=>void run([{action:"HANDOVER_ACCEPT"}])}>{t.s05.accept}</button>
    <button type="button" disabled={busy} onClick={()=>void run([{action:"RECEIVER_ACKNOWLEDGEMENT"}])}>{t.s05.ack}</button>
    <button type="button" disabled={busy} onClick={()=>void run([{action:"HANDOVER_FINALIZED"}])}>{t.s05.finalize}</button></div>
  </div>}
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
