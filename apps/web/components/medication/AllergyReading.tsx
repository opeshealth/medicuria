"use client";
/**
 * The patient's recorded allergies in words, read by the prescriber before signing. The system compares names and families only (AllergyMatchNotice), and
 * this panel says so: the prescriber checks the medicine too, and ticks that the list was read. The tick is sent as the digest of the list shown, so an allergy
 * added in the meantime asks for a new reading. When nobody ever assessed the allergies, the panel says so and the same prescriber answers with one tick. Whether the tick is required is the hospital's setting, answered by the service.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {Info,RotateCw,ShieldAlert} from "lucide-react";
import {pregnancyWords} from "../../lib/pharmacy/dose-line.mjs";
import {medicationCall} from "../../lib/medication/client";
import {allergyCall} from "../../lib/allergies/client";
import {allergyChoice,allergyQuestion} from "../../lib/medication/allergy-choice.mjs";
import {matchLines,matchReasonReady,notChecked,notCheckedWords,REASON_MAX,type AllergyMatch} from "../../lib/medication/allergy-match.mjs";
import {uuidV4} from "../../lib/uuid";
import {refusedWith,serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {Badge,StateMessage} from "../dashboards/kit/Kit";
import {CheckField} from "../dashboards/kit/Form";
import {refusalText,type Lang} from "./medication-i18n";
import actions from "../shared-pickers/actions.module.css";

export type RecordedAllergy={allergyId:string;version:number;substance:string|null;type:string|null;criticality:string|null;verificationStatus:string|null;coded:boolean};
type AllergyCheck={patientId:string;allergies:RecordedAllergy[];confirmationRequired:boolean;allergyListDigest:string|null;
 /** NOT_ASSESSED, UNKNOWN, NO_KNOWN_ALLERGIES or HAS_ALLERGIES; an empty list means "none" only with NO_KNOWN_ALLERGIES. */
 allergyStatus?:string;
 /** The hospital's safety rules refuse an order without an allergy status. */
 statusMustBeRecorded?:boolean;
 /** Age, sex and pregnancy as recorded; null inside is "not recorded". */
 patientState?:unknown};
/** What is stored on the order when it is signed. */
export type StoredReading={orderVersion:number;allergies:RecordedAllergy[];confirmed:boolean;confirmationRequired:boolean;readBy:string;readAt:string;allergyStatus?:string|null;matchedAllergies?:AllergyMatch[];matchReason?:string|null};
/** `digest` is present only when the prescriber ticked; `ready` false means the order cannot be signed yet. */
export type AllergyChoice={digest?:string;ready:boolean};

const T={
 en:{title:"Recorded allergies",loading:"Reading the patient's allergies…",failed:"The patient's allergies could not be read. This does not mean there are none; the prescription cannot be signed until they are read.",retry:"Try again",
  none:"No active allergy is recorded for this patient. Ask the patient before prescribing.",
  never:"Nobody has recorded this patient's allergies. This does not mean there are none. Ask the patient or family, then tick.",
  asked:"I asked the patient or family: no known allergies (saved in the patient's record)",
  cannot:"The allergies cannot be known now; I prescribe knowing this",
  has:"If there is an allergy, record it in Allergies, then return here.",
  saving:"Saving in the patient's record…",notSaved:"The answer was not saved. Tick again.",storedNever:"Allergies had never been assessed",
  you:"The system compares names and families only and can miss an allergy. Check the medicine yourself before signing.",
  tick:"I have read these allergies and checked the medicine against them",unnamed:"Substance not named in the record",
  readBy:"Allergies read before signing",confirmed:"confirmed by",notConfirmed:"not confirmed (the hospital's setting did not require it), signed by"},
 fr:{title:"Allergies enregistrées",loading:"Lecture des allergies du patient…",failed:"Les allergies du patient n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a pas ; la prescription ne peut pas être signée avant leur lecture.",retry:"Réessayer",
  none:"Aucune allergie active n’est enregistrée pour ce patient. Interrogez le patient avant de prescrire.",
  never:"Personne n’a enregistré les allergies de ce patient. Cela ne signifie pas qu’il n’y en a pas. Interrogez le patient ou la famille, puis cochez.",
  asked:"J’ai interrogé le patient ou la famille : aucune allergie connue (enregistré dans le dossier du patient)",
  cannot:"Les allergies ne peuvent pas être connues maintenant ; je prescris en le sachant",
  has:"S’il y a une allergie, enregistrez-la dans Allergies, puis revenez ici.",
  saving:"Enregistrement dans le dossier du patient…",notSaved:"La réponse n’a pas été enregistrée. Cochez de nouveau.",storedNever:"Les allergies n’avaient jamais été évaluées",
  you:"Le système compare seulement les noms et les familles et peut manquer une allergie. Vérifiez vous-même le médicament avant de signer.",
  tick:"J’ai lu ces allergies et vérifié le médicament au regard de celles-ci",unnamed:"Substance non nommée dans le dossier",
  readBy:"Allergies lues avant la signature",confirmed:"confirmé par",notConfirmed:"non confirmé (le paramètre de l’hôpital ne l’exigeait pas), signé par"},
} as const;

/** `unchecked`: the allergies the service could not compare; each one says so. */
function AllergyList({items,lang,unchecked}:{items:RecordedAllergy[];lang:Lang;unchecked:readonly RecordedAllergy[]}){
 return <ul>{items.map(a=><li key={a.allergyId} style={{overflowWrap:"anywhere"}}><strong>{a.substance||T[lang].unnamed}</strong>
  {a.criticality&&<>{" "}<Badge tone={a.criticality==="high"?"urgent":"warning"}>{stateLabel(a.criticality,lang)}</Badge></>}
  {[a.type,a.verificationStatus].filter(Boolean).map(v=>" · "+stateLabel(v as string,lang)).join("")}
  {unchecked.includes(a)&&<p data-allergy-unchecked=""><Info className="icon-md" aria-hidden="true"/> {notCheckedWords(lang==="fr")}</p>}</li>)}</ul>;
}

/** `reloadKey`: raised by the form after a signing, so the next prescription asks for its own reading. `onRecorded`: the allergy status was saved, so the patient's safety data moved on. */
/** `matches`: what the service already found for the medicine of this form; those allergies are not called unchecked. */
export function AllergyReading({id,patientId,lang,matches,reloadKey=0,onChoice,onRecorded}:{id:string;patientId:string;lang:Lang;matches?:readonly AllergyMatch[]|null;reloadKey?:number;onChoice:(c:AllergyChoice)=>void;onRecorded?:()=>void}){
 const pregnancy=(c:AllergyCheck|null)=>pregnancyWords(c?.patientState,lang);
 const t=T[lang];
 const [check,setCheck]=useState<AllergyCheck|null>(null);
 const [fail,setFail]=useState("");const [ticked,setTicked]=useState(false);const [again,setAgain]=useState(0);
 const [saving,setSaving]=useState(false);const [saveFail,setSaveFail]=useState("");
 // One command per answer: a tick repeated after a lost reply is the same command. Cleared with the patient.
 const command=useRef("");
 useEffect(()=>{command.current="";},[patientId]);
 useEffect(()=>{
  let live=true;
  setCheck(null);setFail("");setTicked(false);setSaveFail("");
  void medicationCall<AllergyCheck>("GET","allergyCheck/"+patientId.toLowerCase()).then(r=>{
   if(!live)return;
   if(r.ok&&Array.isArray(r.data?.allergies))setCheck(r.data);else setFail(r.ok?"invalid_response":r.error);
  });
  return()=>{live=false;};
 },[patientId,reloadKey,again]);
 useEffect(()=>{
  if(!check)onChoice({ready:false});
  else onChoice(allergyChoice(check,ticked));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[check,ticked]);
 /** "No known allergies" is the prescriber's own answer, saved in the allergy record at once so nobody has to ask again. */
 const noneKnown=async()=>{
  if(saving)return;
  if(!command.current)command.current=uuidV4();
  setSaving(true);setSaveFail("");
  const r=await allergyCall<unknown>("POST","assess/"+patientId.toLowerCase(),{body:{commandId:command.current,kind:"NO_KNOWN_ALLERGIES",sourceType:"PATIENT"}});
  setSaving(false);
  if(!r.ok){if(r.status!==0&&r.status!==503)command.current="";setSaveFail(r.error);return;}
  command.current="";setAgain(n=>n+1);onRecorded?.();
 };
 const question=check?allergyQuestion(check):null;
 const retry=useCallback(()=>setAgain(n=>n+1),[]);
 return <section className="form-stack" aria-labelledby={id+"-h"}>
  <h3 id={id+"-h"}>{t.title}</h3>
  {!check&&!fail&&<StateMessage kind="loading" message={t.loading}/>}
  {fail&&<StateMessage kind="error" message={t.failed+" "+refusalText(lang,fail,serverMessage)} action={<button type="button" className={actions.secondary} onClick={retry}><RotateCw aria-hidden="true"/>{t.retry}</button>}/>}
  {pregnancy(check)&&<p role="note" data-pregnancy=""><Info className="icon-md" aria-hidden="true"/> {pregnancy(check)}</p>}
  {question==="none"&&<p role="status">{t.none}</p>}
  {check&&question==="unassessed"&&<>
   <p role="alert"><ShieldAlert className="icon-md" aria-hidden="true"/> {t.never}</p>
   <CheckField id={id+"-none"} lang={lang} label={t.asked} checked={saving} onChange={v=>{if(v)void noneKnown();}}/>
   {!check.statusMustBeRecorded&&<CheckField id={id+"-cannot"} lang={lang} label={t.cannot} checked={ticked} onChange={setTicked}/>}
   <p>{t.has}</p>
   {saving&&<p role="status">{t.saving}</p>}
   {saveFail&&<p role="alert">{refusedWith(t.notSaved+" ",saveFail,refusalText(lang,saveFail,serverMessage))}</p>}
  </>}
  {check&&question==="list"&&<>
   <AllergyList items={check.allergies} lang={lang} unchecked={notChecked(check.allergies,matches)}/>
   <p><ShieldAlert className="icon-md" aria-hidden="true"/> {t.you}</p>
   <CheckField id={id+"-read"} lang={lang} label={t.tick} checked={ticked} required={check.confirmationRequired} onChange={setTicked}/>
  </>}
 </section>;
}

/** "This medicine matches a recorded allergy": the prescriber decides and writes why; the service keeps the reason with the signing.
 * `plain`: the form already says the match in its critical alert (the consultation), so only the question is drawn here. `error`: said under the field. */
export function AllergyMatchNotice({id,matches,lang,reason,onReason,required=true,plain,error}:{id:string;matches:readonly AllergyMatch[];lang:Lang;reason:string;onReason:(v:string)=>void;required?:boolean;plain?:boolean;error?:string}){
 const fr=lang==="fr",lines=matchLines(matches,fr);
 if(!lines.length)return null;
 return <section className="form-stack" aria-labelledby={plain?undefined:id+"-h"} data-allergy-match="">
  {!plain&&<><p id={id+"-h"} role="alert"><ShieldAlert className="icon-md" aria-hidden="true"/> <strong>{fr?"Ce médicament correspond à une allergie enregistrée":"This medicine matches a recorded allergy"}</strong></p>
  <ul>{lines.map(x=><li key={x} style={{overflowWrap:"anywhere"}}>{x}</li>)}</ul></>}
  <label htmlFor={id}>{fr?"Pourquoi le prescrire quand même":"Why prescribe it anyway"}{required&&<span aria-hidden="true"> *</span>}
   <input id={id} type="text" value={reason} maxLength={REASON_MAX} required={required} aria-required={required} aria-invalid={!!error||reason!==""&&!matchReasonReady(reason)||undefined} aria-describedby={error?id+"-error":undefined} autoComplete="off" onChange={e=>onReason(e.target.value)}/></label>
  {error&&<span id={id+"-error"} className="field-error" role="alert">{error}</span>}
 </section>;
}

/** The reading kept on a signed order: which allergies were shown, who signed and when. */
export function StoredAllergyReading({reading,lang,who}:{reading:StoredReading;lang:Lang;who:(id:string)=>string}){
 const t=T[lang];
 return <div><h3>{t.readBy}</h3>{reading.allergies.length?<AllergyList items={reading.allergies} lang={lang} unchecked={notChecked(reading.allergies,reading.matchedAllergies)}/>:<p>{t.storedNever}</p>}
  <p>{reading.confirmed?t.confirmed:t.notConfirmed} {who(reading.readBy)} · <time dateTime={reading.readAt}>{showTime(reading.readAt)}</time></p>
  {matchLines(reading.matchedAllergies,lang==="fr").length>0&&<p style={{overflowWrap:"anywhere"}}><ShieldAlert className="icon-md" aria-hidden="true"/> {lang==="fr"?"Correspondance avec une allergie":"Matched a recorded allergy"}: {matchLines(reading.matchedAllergies,lang==="fr").join("; ")}{reading.matchReason?". "+(lang==="fr"?"Motif":"Reason")+": "+reading.matchReason:""}</p>}</div>;
}
