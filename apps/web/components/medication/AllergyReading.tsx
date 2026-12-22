"use client";
/**
 * The patient's recorded allergies in words, read by the prescriber before signing. The system does not compare an allergy with the medicine, and
 * this panel says so: the prescriber does it, and ticks that the list was read. The tick is sent as the digest of the list shown, so an allergy
 * added in the meantime asks for a new reading. Whether the tick is required is the hospital's setting, answered by the service.
 */
import {useCallback,useEffect,useState} from "react";
import {RotateCw,ShieldAlert} from "lucide-react";
import {medicationCall} from "../../lib/medication/client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {Badge,StateMessage} from "../dashboards/kit/Kit";
import {CheckField} from "../dashboards/kit/Form";
import {refusalText,type Lang} from "./medication-i18n";
import actions from "../shared-pickers/actions.module.css";

export type RecordedAllergy={allergyId:string;version:number;substance:string|null;type:string|null;criticality:string|null;verificationStatus:string|null;coded:boolean};
type AllergyCheck={patientId:string;allergies:RecordedAllergy[];confirmationRequired:boolean;allergyListDigest:string|null};
/** What is stored on the order when it is signed. */
export type StoredReading={orderVersion:number;allergies:RecordedAllergy[];confirmed:boolean;confirmationRequired:boolean;readBy:string;readAt:string};
/** `digest` is present only when the prescriber ticked; `ready` false means the order cannot be signed yet. */
export type AllergyChoice={digest?:string;ready:boolean};

const T={
 en:{title:"Recorded allergies",loading:"Reading the patient's allergies…",failed:"The patient's allergies could not be read. This does not mean there are none; the prescription cannot be signed until they are read.",retry:"Try again",
  none:"No active allergy is recorded for this patient. Ask the patient before prescribing.",
  you:"The system does not compare these allergies with the medicine. Check it yourself before signing.",
  tick:"I have read these allergies and checked the medicine against them",unnamed:"Substance not named in the record",
  readBy:"Allergies read before signing",confirmed:"confirmed by",notConfirmed:"not confirmed (the hospital's setting did not require it), signed by"},
 fr:{title:"Allergies enregistrées",loading:"Lecture des allergies du patient…",failed:"Les allergies du patient n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a pas ; la prescription ne peut pas être signée avant leur lecture.",retry:"Réessayer",
  none:"Aucune allergie active n’est enregistrée pour ce patient. Interrogez le patient avant de prescrire.",
  you:"Le système ne compare pas ces allergies avec le médicament. Vérifiez vous-même avant de signer.",
  tick:"J’ai lu ces allergies et vérifié le médicament au regard de celles-ci",unnamed:"Substance non nommée dans le dossier",
  readBy:"Allergies lues avant la signature",confirmed:"confirmé par",notConfirmed:"non confirmé (le paramètre de l’hôpital ne l’exigeait pas), signé par"},
} as const;

function AllergyList({items,lang}:{items:RecordedAllergy[];lang:Lang}){
 return <ul>{items.map(a=><li key={a.allergyId} style={{overflowWrap:"anywhere"}}><strong>{a.substance||T[lang].unnamed}</strong>
  {a.criticality&&<>{" "}<Badge tone={a.criticality==="high"?"urgent":"warning"}>{stateLabel(a.criticality,lang)}</Badge></>}
  {[a.type,a.verificationStatus].filter(Boolean).map(v=>" · "+stateLabel(v as string,lang)).join("")}</li>)}</ul>;
}

/** `reloadKey`: raised by the form after a signing, so the next prescription asks for its own reading. */
export function AllergyReading({id,patientId,lang,reloadKey=0,onChoice}:{id:string;patientId:string;lang:Lang;reloadKey?:number;onChoice:(c:AllergyChoice)=>void}){
 const t=T[lang];
 const [check,setCheck]=useState<AllergyCheck|null>(null);
 const [fail,setFail]=useState("");const [ticked,setTicked]=useState(false);const [again,setAgain]=useState(0);
 useEffect(()=>{
  let live=true;
  setCheck(null);setFail("");setTicked(false);
  void medicationCall<AllergyCheck>("GET","allergyCheck/"+patientId.toLowerCase()).then(r=>{
   if(!live)return;
   if(r.ok&&Array.isArray(r.data?.allergies))setCheck(r.data);else setFail(r.ok?"invalid_response":r.error);
  });
  return()=>{live=false;};
 },[patientId,reloadKey,again]);
 useEffect(()=>{
  if(!check)onChoice({ready:false});
  else if(!check.allergies.length)onChoice({ready:true});
  else onChoice(ticked&&check.allergyListDigest?{digest:check.allergyListDigest,ready:true}:{ready:!check.confirmationRequired});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[check,ticked]);
 const retry=useCallback(()=>setAgain(n=>n+1),[]);
 return <section className="form-stack" aria-labelledby={id+"-h"}>
  <h3 id={id+"-h"}>{t.title}</h3>
  {!check&&!fail&&<StateMessage kind="loading" message={t.loading}/>}
  {fail&&<StateMessage kind="error" message={t.failed+" "+refusalText(lang,fail,serverMessage)} action={<button type="button" className={actions.secondary} onClick={retry}><RotateCw aria-hidden="true"/>{t.retry}</button>}/>}
  {check&&!check.allergies.length&&<p role="status">{t.none}</p>}
  {check&&check.allergies.length>0&&<>
   <AllergyList items={check.allergies} lang={lang}/>
   <p><ShieldAlert className="icon-md" aria-hidden="true"/> {t.you}</p>
   <CheckField id={id+"-read"} lang={lang} label={t.tick} checked={ticked} required={check.confirmationRequired} onChange={setTicked}/>
  </>}
 </section>;
}

/** The reading kept on a signed order: which allergies were shown, who signed and when. */
export function StoredAllergyReading({reading,lang,who}:{reading:StoredReading;lang:Lang;who:(id:string)=>string}){
 const t=T[lang];
 return <div><h3>{t.readBy}</h3><AllergyList items={reading.allergies} lang={lang}/>
  <p>{reading.confirmed?t.confirmed:t.notConfirmed} {who(reading.readBy)} · <time dateTime={reading.readAt}>{showTime(reading.readAt)}</time></p></div>;
}
