"use client";
import {Check,Clock,PencilLine,Send,Undo2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {Field,FormSection} from "../dashboards/kit/Form";
import {bff,newIntentKey} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {answerLostText} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";

/**
 * M04-S04 ward setup (V482): ward number, floor and wing (bed:manage), and the nursing round frequency, which is clinical and two-person:
 * one person proposes it, a different person with bed:round_frequency:approve confirms it, and only then does it apply. Nothing is filled in
 * for the hospital: a field that was not set up shows "Not set up", and the round frequency has no default.
 */
type Locale="en"|"fr";
export type WardSetupView={wardId:string;revision:number;wardNumber:string|null;floor:string|null;wing:string|null;roundingHours:number|null;
 proposals:{proposalId:string;hours:number;reason:string;status:string;proposedAt:string;confirmedAt:string|null}[];canPropose:boolean;canApprove:boolean};
type Phase="lost"|"idle"|"saving"|"saved"|"proposed"|"confirmed"|"withdrawn"|"self"|"open"|"stale"|"signin"|"denied"|"invalid"|"unavailable";

export const WARD_SETUP_TEXT={
 en:{title:"Ward setup",number:"Ward number",floor:"Floor / Level",wing:"Wing / Block",notSet:"Not set up",saveDetails:"Save ward details",
  frequency:"Nursing round frequency",every:"Every {h} h (approved)",proposedEvery:"every {h} h",noFrequency:"Round frequency not set up",hours:"Hours between rounds (1 to 24)",
  reason:"Reason for the change",propose:"Propose frequency",pending:"Waiting to be confirmed",confirm:"Confirm",withdraw:"Withdraw",
  proposedAt:"Proposed",twoPerson:"A round frequency applies once it is confirmed, by a different person unless your hospital lets one person do both.",
  needHours:"Enter a whole number of hours from 1 to 24.",needReason:"Give a reason of at least 3 characters.",loading:"Loading ward setup…",
  idle:"",saving:"Submitting…",saved:"Ward details saved.",proposed:"Proposed. It applies once it is confirmed.",confirmed:"Confirmed. The new round frequency applies now.",
  withdrawn:"Proposal withdrawn. The ward keeps its current frequency.",self:"You proposed this value: a different person must confirm it.",
  open:"Another proposal for this ward is already waiting. Confirm or withdraw it first.",stale:"Someone else changed this ward. The latest values are shown; check them and save again.",
  signin:"Hospital sign-in required.",denied:"Your role cannot change this ward's setup.",invalid:"Check the entered values.",unavailable:"Ward service unavailable. Nothing was changed.",lost:answerLostText("en")},
 fr:{title:"Paramétrage du service",number:"Numéro du service",floor:"Étage / Niveau",wing:"Aile / Bâtiment",notSet:"Non configuré",saveDetails:"Enregistrer le service",
  frequency:"Fréquence des tournées infirmières",every:"Toutes les {h} h (approuvée)",proposedEvery:"toutes les {h} h",noFrequency:"Fréquence des tournées non configurée",hours:"Heures entre deux tournées (1 à 24)",
  reason:"Motif du changement",propose:"Proposer la fréquence",pending:"En attente de confirmation",confirm:"Confirmer",withdraw:"Retirer",
  proposedAt:"Proposée",twoPerson:"Une fréquence des tournées s'applique une fois confirmée, par une autre personne sauf si votre hôpital laisse une seule personne faire les deux.",
  needHours:"Saisissez un nombre entier d'heures entre 1 et 24.",needReason:"Indiquez un motif d'au moins 3 caractères.",loading:"Chargement du paramétrage…",
  idle:"",saving:"Envoi…",saved:"Service enregistré.",proposed:"Proposée. Elle s'appliquera une fois confirmée.",confirmed:"Confirmée. La nouvelle fréquence s'applique maintenant.",
  withdrawn:"Proposition retirée. Le service garde sa fréquence actuelle.",self:"Vous avez proposé cette valeur : une autre personne doit la confirmer.",
  open:"Une autre proposition attend déjà pour ce service. Confirmez-la ou retirez-la d'abord.",stale:"Quelqu'un a modifié ce service. Les dernières valeurs sont affichées ; vérifiez-les puis enregistrez.",
  signin:"Connexion hospitalière requise.",denied:"Votre rôle ne permet pas de modifier le paramétrage de ce service.",invalid:"Vérifiez les valeurs saisies.",unavailable:"Service indisponible. Rien n'a été modifié.",lost:answerLostText("fr")},
} as const;

/** What the server's refusal means for the person. Exported for tests. */
export function setupPhase(status:number,code?:string):Phase{
 if(code==="second_person_required")return "self";
 if(code==="proposal_open")return "open";
 if(code==="stale_revision")return "stale";
 return status===401?"signin":status===403||status===404?"denied":status===409?"stale":status===400||status===422?"invalid":"unavailable";
}
/** The same for a save that was sent: without a usable answer it may be saved (lib/answer-lost.ts), so "Nothing was changed" is not said. */
const savePhase=(status:number,code:string):Phase=>mayBeSaved({status,code})?"lost":setupPhase(status,code);
/** The body of a ward-details save: blank fields are sent as null ("not set up"), never replaced by a made-up value. Exported for tests. */
export function detailsBody(revision:number,v:{wardNumber:string;floor:string;wing:string}){
 const clean=(s:string)=>s.trim()||null;
 return {expectedRevision:revision,wardNumber:clean(v.wardNumber),floor:clean(v.floor),wing:clean(v.wing)};
}
/** A proposal body, or null while the inputs are not acceptable. Exported for tests. */
export function proposalBody(commandId:string,hours:string,reason:string){
 const h=Number(hours);
 if(!/^\d{1,2}$/.test(hours.trim())||!Number.isInteger(h)||h<1||h>24||reason.trim().length<3)return null;
 return {commandId,hours:h,reason:reason.trim()};
}

export function WardSetupPanel({lang,ward,onChanged}:{lang:Locale;ward:string;onChanged:()=>Promise<void>}){
 const t=WARD_SETUP_TEXT[lang];
 const [view,setView]=useState<WardSetupView|null>(null),[failed,setFailed]=useState(false);
 const [number,setNumber]=useState(""),[floor,setFloor]=useState(""),[wing,setWing]=useState("");
 const [hours,setHours]=useState(""),[reason,setReason]=useState("");
 const [phase,setPhase]=useState<Phase>("idle");
 // One command id per intent: kept while the person retries the same values, renewed after a success or when the values change.
 const intent=useRef<{key:string;inputs:string}|null>(null);
 const commandFor=(inputs:string)=>{if(!intent.current||intent.current.inputs!==inputs)intent.current={key:newIntentKey(),inputs};return intent.current.key;};

 const load=useCallback(async()=>{
  if(!ward){setView(null);return;}
  const r=await bff<WardSetupView>("beds","GET","ward-setup/"+ward);
  if(!r.ok){setFailed(true);setView(null);return;}
  setFailed(false);setView(r.data);
  setNumber(r.data.wardNumber??"");setFloor(r.data.floor??"");setWing(r.data.wing??"");
 },[ward]);
 useEffect(()=>{void load();},[load]);

 const busy=phase==="saving";
 const pending=view?.proposals.find(p=>p.status==="PROPOSED")??null;
 const proposeWhy=!/^\d{1,2}$/.test(hours.trim())||Number(hours)<1||Number(hours)>24?t.needHours:reason.trim().length<3?t.needReason:"";

 const saveDetails=async()=>{
  if(busy||!view)return;setPhase("saving");
  const r=await bff<{revision:number}>("beds","POST","ward-details/"+ward,{body:detailsBody(view.revision,{wardNumber:number,floor,wing})});
  if(!r.ok){setPhase(savePhase(r.status,r.error));if(r.status===409)await load();return;}
  setPhase("saved");await load();await onChanged();
 };
 const propose=async()=>{
  if(busy||proposeWhy)return;
  const inputs=JSON.stringify(["propose",ward,hours.trim(),reason.trim()]);
  const body=proposalBody(commandFor(inputs),hours,reason);if(!body)return;
  setPhase("saving");
  const r=await bff("beds","POST","round-frequency/"+ward,{body,idempotencyKey:body.commandId});
  if(!r.ok){setPhase(savePhase(r.status,r.error));if(r.status===409)await load();return;}
  intent.current=null;setHours("");setReason("");setPhase("proposed");await load();
 };
 const decide=async(proposalId:string,verb:"confirm"|"withdraw")=>{
  if(busy)return;
  const commandId=commandFor(JSON.stringify([verb,proposalId]));
  setPhase("saving");
  const r=await bff("beds","POST","round-frequency-"+verb+"/"+proposalId,{body:{commandId},idempotencyKey:commandId});
  if(!r.ok){setPhase(savePhase(r.status,r.error));if(r.status===409)await load();return;}
  intent.current=null;setPhase(verb==="confirm"?"confirmed":"withdrawn");await load();await onChanged();
 };

 if(!ward)return null;
 if(failed)return <p className="fnote" role="status">{t.unavailable}</p>;
 if(!view)return <p className="fnote" role="status">{t.loading}</p>;
 const shown=(v:string|null)=>v??t.notSet;
 return <div className={bb.grantsBlock} data-ward-setup>
  <h3 className={bb.subHeading}>{t.title}</h3>
  <dl className="cx-kv" data-ward-setup-values>
   <dt>{t.number}</dt><dd>{shown(view.wardNumber)}</dd>
   <dt>{t.floor}</dt><dd>{shown(view.floor)}</dd>
   <dt>{t.wing}</dt><dd>{shown(view.wing)}</dd>
   <dt>{t.frequency}</dt><dd data-round-frequency={view.roundingHours??"not-set-up"}>{view.roundingHours?t.every.replace("{h}",String(view.roundingHours)):t.noFrequency}</dd>
  </dl>

  {view.canPropose&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void saveDetails();}}>
   <FormSection legend={t.title} columns={3}>
    <Field label={t.number} lang={lang}><input id="ws-number" value={number} maxLength={16} autoComplete="off" onChange={e=>setNumber(e.target.value)}/></Field>
    <Field label={t.floor} lang={lang}><input id="ws-floor" value={floor} maxLength={40} autoComplete="off" onChange={e=>setFloor(e.target.value)}/></Field>
    <Field label={t.wing} lang={lang}><input id="ws-wing" value={wing} maxLength={60} autoComplete="off" onChange={e=>setWing(e.target.value)}/></Field>
   </FormSection>
   <div className="cx-row"><button className={act.secondary+" button"} type="submit" disabled={busy}><PencilLine aria-hidden="true"/>{t.saveDetails}</button></div>
  </form>}

  {pending&&<div data-round-frequency-pending>
   <p><Clock size={14} aria-hidden="true"/> {t.pending}: {t.proposedEvery.replace("{h}",String(pending.hours))} · {t.proposedAt} {showTime(pending.proposedAt)} · {pending.reason}</p>
   <div className="cx-row">
    {view.canApprove&&<button className="button" type="button" disabled={busy} onClick={()=>void decide(pending.proposalId,"confirm")}><Check aria-hidden="true"/>{t.confirm}</button>}
    {(view.canPropose||view.canApprove)&&<button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>void decide(pending.proposalId,"withdraw")}><Undo2 aria-hidden="true"/>{t.withdraw}</button>}
   </div>
  </div>}

  {view.canPropose&&!pending&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose();}}>
   <p className="fnote">{t.twoPerson}</p>
   <FormSection legend={t.frequency} columns={2}>
    <Field label={t.hours} lang={lang} required><input id="ws-hours" inputMode="numeric" value={hours} maxLength={2} autoComplete="off" onChange={e=>setHours(e.target.value)}/></Field>
    <Field label={t.reason} lang={lang} required><input id="ws-reason" value={reason} maxLength={500} autoComplete="off" onChange={e=>setReason(e.target.value)}/></Field>
   </FormSection>
   <div className="cx-row"><button className="button" type="submit" disabled={busy||Boolean(proposeWhy)} aria-describedby={proposeWhy?"ws-propose-why":undefined}><Send aria-hidden="true"/>{t.propose}</button></div>
   {proposeWhy&&<small id="ws-propose-why">{proposeWhy}</small>}
  </form>}

  <div role="status" aria-live="polite" data-ward-setup-status={phase}>{t[phase]}</div>
 </div>;
}
